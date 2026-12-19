// src/parse.mjs — XLSX → structured JS object. SheetJS workbook comes from caller.

const REQUIRED_SHEETS = ['PROJECT', 'SDA_Existing', 'SDA_Proposed',
                         'CDA_Existing', 'CDA_Proposed', 'BMP', 'PARAMS'];

const LEGACY_SHEETS = ['SDA', 'CDA'];

// Data scan starts at row 4. Rather than a hard-coded last row, we scan
// until EMPTY_ROW_SENTINEL consecutive fully-empty input rows have been
// seen AFTER at least one data row, allowing users to add arbitrary rows
// beyond the template's n_rows. Summary rollups moved off these sheets
// onto Area_Summary (see workbook/builders/area_summary.py), so there is
// no risk of colliding with an "SDA-1"/"CDA-1" summary label.
const DATA_FIRST_ROW = 4;
const EMPTY_ROW_SENTINEL = 5;
// Hard safety ceiling in case someone leaves styled-but-empty cells way
// below the data. Practically no real project reaches this.
const DATA_MAX_ROW = 10000;

function rejectLegacySchema(wb) {
  for (const name of LEGACY_SHEETS) {
    if (wb.SheetNames.includes(name) &&
        !wb.SheetNames.includes(`${name}_Existing`)) {
      throw new Error(
        `This workbook uses the old ${name} pre/post layout. ` +
        `Regenerate from the current blank template ` +
        `(SW_Required_Provided_DOEE_EISA438.xlsx).`);
    }
  }
}

function requireSheet(wb, name) {
  if (!wb.SheetNames.includes(name)) {
    throw new Error(`Missing sheet: ${name}`);
  }
  return wb.Sheets[name];
}

// Returns null when the sheet is absent so workbooks that pre-date a
// schema change still parse instead of throwing.
export function optionalSheet(wb, name) {
  if (!wb.SheetNames.includes(name)) return null;
  return wb.Sheets[name] ?? null;
}

function colToLetters(col) {
  // 1 → 'A', 26 → 'Z', 27 → 'AA', 28 → 'AB', …
  let s = '';
  while (col > 0) {
    const r = (col - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    col = Math.floor((col - 1) / 26);
  }
  return s;
}

function cell(sheet, row, col) {
  const ref = `${colToLetters(col)}${row}`;
  const c = sheet[ref];
  // Stub cells (t 'z', present when read with sheetStubs: true) are blank;
  // an unrecalculated openpyxl formula stub carries v: 0, which is not data.
  return c == null || c.t === 'z' ? null : c.v;
}

// ---------------------------------------------------------------------------
// Text matching the way the template does it.
//
// Excel's =, VLOOKUP, SUMIFS, COUNTIF and MATCH compare text without regard
// to case, so "dry swale", "actual", "y" or "cda-1" give the same template
// result as the dropdown spelling. Excel does NOT trim (" Actual" <> "Actual"
// in a formula) and the template never wraps an input in TRIM, so values are
// case-folded only.
//   - Enumerated fields map to the canonical dropdown / PARAMS spelling; an
//     unknown value is kept as typed (it matches nothing, as in Excel).
//   - SDA / CDA IDs are free text: rows join case-insensitively and every
//     occurrence takes the first-seen spelling (SDA_Existing, SDA_Proposed,
//     CDA_Existing, CDA_Proposed, then BMP order).
// Lists that live on PARAMS (land use = PARAMS_Rv, HSG = PARAMS_Ksat, BMP
// Type / Sub-Type = PARAMS_BMP) are read from the parsed sheet. Only the
// inline dropdown lists the template does not store anywhere are listed here
// (workbook/builders/project.py, sda.py, bmp.py).
// ---------------------------------------------------------------------------
const _fold = (s) => s.toLowerCase();

const DROPDOWN_YES_NO       = ['Yes', 'No'];           // PROJECT AWDZ / EISA, SDA In PROW?
// PROJECT Sewer System = DOEE General Retention '1. Site Drainage Areas' D4.
// Pre-2026-12 workbooks hold "MS4" / "CSS" / "Non-MS4": kept as typed (they
// say neither tidal vs non-tidal nor GI vs tunnels).
const DROPDOWN_MS4          = ['Tidal MS4', 'Non-tidal MS4', 'CSS w/ GI', 'CSS w/ tunnels'];
const DROPDOWN_TRIGGER      = ['MLD', 'MSI', 'PROW'];  // PROJECT Trigger Type
const DROPDOWN_Y_N          = ['Y', 'N'];              // BMP Underdrain
const DROPDOWN_SWALE_METHOD = ['DOEE', 'Actual'];      // BMP Swale Method
const DROPDOWN_TREE_TYPES   = ['Planted Trees', 'Preserve Trees'];  // BMP Type (no PARAMS_BMP row)

function _enumCanon(list) {
  const byKey = new Map();
  for (const v of list) {
    if (typeof v === 'string' && !byKey.has(_fold(v))) byKey.set(_fold(v), v);
  }
  return (v) => (typeof v === 'string' ? (byKey.get(_fold(v)) ?? v) : v);
}

function _idCanon() {
  const firstSeen = new Map();
  return (v) => {
    if (typeof v !== 'string') return v;
    const k = _fold(v);
    if (!firstSeen.has(k)) firstSeen.set(k, v);
    return firstSeen.get(k);
  };
}

function _makeCanon(params) {
  const types = [], subTypes = [];
  for (const key of Object.keys(params.bmpDesign || {})) {
    const i = key.indexOf(' / ');
    if (i < 0) continue;
    types.push(key.slice(0, i));
    subTypes.push(key.slice(i + 3));
  }
  return {
    yesNo:    _enumCanon(DROPDOWN_YES_NO),
    ms4:      _enumCanon(DROPDOWN_MS4),
    trigger:  _enumCanon(DROPDOWN_TRIGGER),
    yN:       _enumCanon(DROPDOWN_Y_N),
    method:   _enumCanon(DROPDOWN_SWALE_METHOD),
    landUse:  _enumCanon(Object.keys(params.rv || {})),
    hsg:      _enumCanon(Object.keys(params.ksatByHsg || {})),
    bmpType:  _enumCanon([...types, ...DROPDOWN_TREE_TYPES]),
    subType:  _enumCanon(subTypes),
    sdaId:    _idCanon(),
    cdaId:    _idCanon(),
  };
}

function _canonProject(project, canon) {
  project.ms4 = canon.ms4(project.ms4);
  project.awdz = canon.yesNo(project.awdz);
  project.trigger = canon.trigger(project.trigger);
  project.eisa438Applies = canon.yesNo(project.eisa438Applies);
  return project;
}

function _canonSdaRows(rows, canon) {
  for (const r of rows) {
    r.sdaId = canon.sdaId(r.sdaId);
    r.inProw = canon.yesNo(r.inProw);
    r.landUse = canon.landUse(r.landUse);
    r.hsg = canon.hsg(r.hsg);
  }
  return rows;
}

function _canonCdaRows(rows, canon) {
  for (const r of rows) {
    r.cdaId = canon.cdaId(r.cdaId);
    r.sdaId = canon.sdaId(r.sdaId);
    r.landUse = canon.landUse(r.landUse);
    r.hsg = canon.hsg(r.hsg);
  }
  return rows;
}

// PROJECT layout (from workbook/builders/project.py):
//   col A = labels; col B = values (rows 3-12):
//   3=name, 4=number, 5=ms4, 6=awdz, 7=doeeReview,
//   8=totalLod, 9=rainfallRetention, 10=rainfallEisa, 11=trigger, 12=eisa438Applies
function parseProject(sheet) {
  const retention = cell(sheet, 9, 2);
  const eisa = cell(sheet, 10, 2);
  if (retention == null || eisa == null) {
    throw new Error('Missing PROJECT!B9 (Retention) or !B10 (EISA)');
  }
  return {
    name: cell(sheet, 3, 2),
    number: cell(sheet, 4, 2),
    ms4: cell(sheet, 5, 2),
    awdz: cell(sheet, 6, 2),
    doeeReview: cell(sheet, 7, 2),
    totalLod: cell(sheet, 8, 2),
    rainfallRetention: retention,
    rainfallEisa: eisa,
    trigger: cell(sheet, 11, 2),
    eisa438Applies: cell(sheet, 12, 2),
  };
}

// SDA layout (10 cols A-J per split sheet):
//   A=sdaId, B=inProw, C=landUse, D=hsg,
//   E=areaIn (Area Within LOD), F=areaOut (Area Outside LOD),
//   G-J = formula cells (Rv, Rainfall, SWRv Within, SWRv Outside) — not parsed.
function parseSdaRow(sheet, row) {
  return {
    sdaId:   cell(sheet, row, 1),
    inProw:  cell(sheet, row, 2),
    landUse: cell(sheet, row, 3),
    hsg:     cell(sheet, row, 4),
    areaIn:  cell(sheet, row, 5),
    areaOut: cell(sheet, row, 6),
  };
}

function _isEmptyInputRow(row) {
  // An "empty" input row has NO value across all 6 user-input cols.
  // Checking all 6 (vs. just A/C) tolerates users who type areas before
  // picking a dropdown, and vice versa.
  return row.sdaId == null && row.inProw == null && row.landUse == null
      && row.hsg == null && row.areaIn == null && row.areaOut == null;
}

function _isEmptyCdaInputRow(row) {
  return row.cdaId == null && row.sdaId == null && row.landUse == null
      && row.hsg == null && row.areaIn == null && row.areaOut == null;
}

function _scanInputRows(sheet, parseRow, isEmpty) {
  // Scan from DATA_FIRST_ROW; stop after EMPTY_ROW_SENTINEL consecutive
  // empty rows seen AFTER at least one data row. Keeps non-empty rows
  // even if interleaved with 1-4 blank separator rows.
  const rows = [];
  let seenData = false;
  let emptyStreak = 0;
  for (let r = DATA_FIRST_ROW; r <= DATA_MAX_ROW; r++) {
    const row = parseRow(sheet, r);
    if (isEmpty(row)) {
      if (seenData) {
        emptyStreak++;
        if (emptyStreak >= EMPTY_ROW_SENTINEL) break;
      }
      continue;
    }
    seenData = true;
    emptyStreak = 0;
    rows.push(row);
  }
  return rows;
}

function parseSdaSheet(sheet) {
  return _scanInputRows(sheet, parseSdaRow, _isEmptyInputRow);
}

// CDA layout (10 cols A-J per split sheet):
//   A=cdaId, B=sdaId, C=landUse, D=hsg,
//   E=areaIn (Area Within LOD), F=areaOut (Area Outside LOD),
//   G-J = formula cells — not parsed.
function parseCdaRow(sheet, row) {
  return {
    cdaId:   cell(sheet, row, 1),
    sdaId:   cell(sheet, row, 2),
    landUse: cell(sheet, row, 3),
    hsg:     cell(sheet, row, 4),
    areaIn:  cell(sheet, row, 5),
    areaOut: cell(sheet, row, 6),
  };
}

function parseCdaSheet(sheet) {
  return _scanInputRows(sheet, parseCdaRow, _isEmptyCdaInputRow);
}

// BMP layout:
//   Old 66-col schema: headers row 3, data starts row 4. Read by the fixed
//     column positions in _parseBmpOldRow (kept only for pre-split workbooks
//     such as tests/fixtures/minnesota-ave-pre-geometry.xlsx).
//   Current 81-col schema: banners row 3, column labels row 4,
//     USER/AUTO/DROPDOWN legend row 5, data starts row 6. Read by row-4
//     header LABEL (see _bmpHeaderMap) so column moves cannot silently
//     shift fields. Only USER-input columns are read: files written by
//     openpyxl carry no cached formula values, so AUTO columns are derived
//     here when needed (e.g. bio dSump mirrors template col "d_grv below UD").
//   Auto-detect by checking whether row 4 col A is the "BMP Name" label.
function _detectBmpFirstRow(sheet) {
  // Row 4 col A is the BMP Name header on the new schema, or the first BMP
  // name on the old schema. Treat a string that looks like a label as the
  // header signal.
  const row4A = cell(sheet, 4, 1);
  if (typeof row4A === 'string' && row4A.trim().toLowerCase() === 'bmp name') {
    return 6;
  }
  return 4;
}

// Row-4 label → array of 1-based columns (labels such as "15-yr head (ft)"
// appear in both the Bioretention and Dry Swale sections).
function _bmpHeaderMap(sheet) {
  const map = new Map();
  const ref = sheet['!ref'];
  let maxCol = 200;
  if (typeof ref === 'string' && ref.includes(':')) {
    const m = /^[A-Z]+\d+:([A-Z]+)\d+$/.exec(ref);
    if (m) {
      maxCol = 0;
      for (const ch of m[1]) maxCol = maxCol * 26 + (ch.charCodeAt(0) - 64);
    }
  }
  for (let c = 1; c <= maxCol; c++) {
    const v = cell(sheet, 4, c);
    if (typeof v !== 'string') continue;
    const label = v.trim();
    if (!map.has(label)) map.set(label, []);
    map.get(label).push(c);
  }
  return map;
}

function _numOrNull(v) {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

// A non-blank value in a typed numeric cell that is not a number (text, a
// boolean or an error value). Excel's arithmetic on it is #VALUE! (or it
// reads 0 under N()), so the engine credits it as 0 and the apps flag it.
export function isInvalidNumber(v) {
  return v != null && typeof v === 'object' && v.invalid === 'text';
}
function _invalidNumber(text) {
  return Object.freeze({ invalid: 'text', text: String(text) });
}

// A number the user typed into an "AUTO + USER OK" cell (Ksat, green roof
// ŋ1 / ŋ2):
//   - cell absent → null: the template default, which the engine recomputes;
//   - holding the template's own default formula (an openpyxl formula stub,
//     or a cached value after an Excel save) → null. `isDefaultFormula(f)`
//     tells the template's formula from one the user typed; without it
//     every formula counts as the default;
//   - holding the user's own formula → its cached value, as below (no
//     cached value: null, the default, as nothing else is known);
//   - blank with no formula (the user cleared it: a stub cell when read
//     with sheetStubs: true, or an empty string) → 0, because Excel reads a
//     blank cell as 0 in the Sv formula;
//   - a number → that number;
//   - anything else (text, boolean, error) → an invalid marker
//     (isInvalidNumber), which the engine treats as Excel does.
// The apps read with { sheetStubs: true }; without it a cleared cell is
// indistinguishable from an absent one and falls back to the default.
function _typedNumOrNull(sheet, r, c, isDefaultFormula = null) {
  if (c == null) return null;
  const x = sheet[`${colToLetters(c)}${r}`];
  if (x == null) return null;
  if (x.f != null) {
    if (!isDefaultFormula || isDefaultFormula(String(x.f))) return null;
    if (x.t !== 'e' && x.v == null) return null;
  }
  if (x.t === 'e') return _invalidNumber(x.w ?? '#ERROR');
  if (x.t === 'z' || x.v == null) return 0;
  if (typeof x.v === 'string') return x.v.trim() === '' ? 0 : _invalidNumber(x.v);
  if (typeof x.v === 'number') return Number.isFinite(x.v) ? x.v : _invalidNumber(x.v);
  return _invalidNumber(x.v);
}

// isDefaultFormula for a template "AUTO + USER OK" default of the form
// IF(D<r>="<type>",<value>,"") (green roof CK / CM), ignoring case, "$",
// surrounding spaces and a leading "=".
function _ifTypeDefault(r, type, value) {
  const want = `IF(D${r}="${type}",${value},"")`.toUpperCase();
  return (f) => f.trim().replace(/^=/, '').replace(/\$/g, '').toUpperCase() === want;
}

// isDefaultFormula for a template default that looks a value up in the
// named range `name` (infiltration CT / CU): any formula mentioning it.
function _mentions(name) {
  const want = name.toUpperCase();
  return (f) => f.toUpperCase().includes(want);
}

const _TREE_LABELS = [
  ['plantedSmall',      '# Planted Small'],
  ['plantedLarge',      '# Planted Large'],
  ['preservedSmall',    '# Preserved Small'],
  ['preservedLarge',    '# Preserved Large'],
  ['preservedSpecial',  '# Preserved Special'],
  ['preservedHeritage', '# Preserved Heritage'],
];

function _parseBmpNewRow(sheet, r, row, hdr, canon) {
  const col = (label, nth = 0) => (hdr.get(label) || [])[nth] ?? null;
  const raw = (c) => (c == null ? null : cell(sheet, r, c));
  const opt = (label, nth) => _numOrNull(raw(col(label, nth)));
  // req(): blank → 0 (Excel reads a blank as 0). The label is recorded in
  // row.blankLabels so a report can print "—" instead of a silent 0.
  row.blankLabels = [];
  const req = (label, nth) => {
    const v = opt(label, nth);
    if (v == null) row.blankLabels.push(label);
    return v ?? 0;
  };
  const typed = (label, isDefaultFormula) => _typedNumOrNull(sheet, r, col(label), isDefaultFormula);
  // The swale's "15-yr head (ft)" is the occurrence AFTER "Swale L_s (ft)".
  const swaleStart = col('Swale L_s (ft)');
  const swaleHeadCol = (hdr.get('15-yr head (ft)') || [])
    .find(c => swaleStart != null && c > swaleStart) ?? null;

  // Treatment train: "Downstream BMP" (template col CD, official General
  // Retention '2. BMP Data'!X). Kept as typed; matched to BMP names
  // case-insensitively, as the template's COUNTIF / MATCH / SUMIFS do.
  // Workbooks without the column have no routing.
  const downRaw = raw(col('Downstream BMP'));
  row.downstream = typeof downRaw === 'number' ? String(downRaw)
    : (typeof downRaw === 'string' && downRaw !== '' ? downRaw : null);

  const type = row.type;
  if (type === 'Permeable Pavement') {
    row.pp = {
      sa:         req('PP SA Aₚ (SF)'),
      dReservoir: req('PP dp (ft)'),
      dSump:      req('PP d_sump (ft)'),
      ksat:       typed('PP Ksat (ft/d)'),
    };
  } else if (type === 'Bioretention') {
    const saTop = req('SA top (SF)');
    const dGravel = req('d_gravel (ft)');
    const udRaw = raw(col('Underdrain'));
    // Case-folded, not trimmed: IF(V="Y",…) is FALSE for " Y" in Excel.
    const underdrain = typeof udRaw === 'string' && udRaw.trim() ? canon.yN(udRaw) : null;
    const udDiameterIn = opt('UD Ø (in)');
    const udHeadspace = opt('UD headspace (ft)');
    // Mirrors template col Y: =IF(V="Y", MAX(0, U - X - W/12), U)
    const dSump = underdrain === 'Y'
      ? Math.max(0, dGravel - (udHeadspace ?? 0) - (udDiameterIn ?? 0) / 12)
      : dGravel;
    row.bio = {
      saTop,
      saBot:        opt('SA bot (SF)') ?? saTop,
      dTopsoil:     req('d_topsoil (ft)'),
      dMedia:       req('d_media (ft)'),
      dChoker:      req('d_choker (ft)'),
      dGravel,
      underdrain,
      udDiameterIn,
      udHeadspace,
      dSump,
      dPond:        req('d_pond (ft)'),
      ksat:         typed('Ksat (ft/d)'),
      // No source column on the 81-col template.
      saPondTop:    null,
      overflowElev: null,
      topElev:      opt('Bio surface elev (ft)'),
      head15:       opt('15-yr head (ft)', 0),
      sidewalkElev: opt('Min sidewalk elev (ft)'),
      curbCutElev:  opt('Min curb-cut elev (ft)'),
      cleanouts:    opt('# obs wells / cleanouts', 0),
    };
  } else if (type === 'Dry Swale') {
    const saTop = req('SA top (SF)');
    const methodRaw = raw(col('Swale Method'));
    const swGravel = req('d_gravel (ft)');
    const swUdRaw = raw(col('Underdrain'));
    const swUnderdrain = typeof swUdRaw === 'string' && swUdRaw.trim() ? canon.yN(swUdRaw) : null;
    const swUdDiameterIn = opt('UD Ø (in)');
    const swUdHeadspace = opt('UD headspace (ft)');
    row.swale = {
      underdrain:      swUnderdrain,
      udDiameterIn:    swUdDiameterIn,
      udHeadspace:     swUdHeadspace,
      // Template col Y applies to every N..AA row: =IF(V="Y",MAX(0,U-X-W/12),U)
      dSump: swUnderdrain === 'Y'
        ? Math.max(0, swGravel - (swUdHeadspace ?? 0) - (swUdDiameterIn ?? 0) / 12)
        : swGravel,
      cleanouts:       opt('# obs wells / cleanouts', 1),
      saTop,
      saBot:           opt('SA bot (SF)') ?? saTop,
      dTopsoil:        req('d_topsoil (ft)'),
      dMedia:          req('d_media (ft)'),
      dChoker:         req('d_choker (ft)'),
      dGravel:         swGravel,
      dPond:           req('d_pond (ft)'),
      length:          opt('Swale L_s (ft)'),
      bottomWidth:     opt('Swale w_s (ft)'),
      sideSlope:       opt('Side slope (H:V)'),
      topBankUs:       opt('Top-bank US (ft)'),
      topBankDs:       opt('Top-bank DS (ft)'),
      topUs:           opt('Top-grade US (ft)'),
      topDs:           opt('Top-grade DS (ft)'),
      curbCutUs:       opt('Curb-cut US (ft)'),
      curbCutDs:       opt('Curb-cut DS (ft)'),
      sidewalkUs:      opt('Sidewalk US (ft)'),
      sidewalkDs:      opt('Sidewalk DS (ft)'),
      invUs:           opt('Invert US (ft)'),
      invDs:           opt('Invert DS (ft)'),
      head15:          _numOrNull(raw(swaleHeadCol)),
      checkDamHeight:  opt('H_cd (ft)'),
      checkDamSpacing: opt('X_cd (ft)'),
      method:          canon.method(methodRaw) === 'Actual' ? 'Actual' : 'DOEE',
    };
  } else if (type === 'Wet Swale') {
    row.wetSwale = {
      poolVol: req('WS Pool Vol (CF)'),
      edVol:   req('WS ED Vol (CF)'),
    };
  } else if (type === 'Grass Channel' && col('GC Design-storm Sv (CF)') != null) {
    // Template col CX: the design-storm volume (official '3.9 O-1' D22).
    // Workbooks without the column get no grassChannel sub-object. Blank
    // (or text) stays null (template AV "✗ GC Sv missing"); the credit reads 0.
    row.grassChannel = { sv: opt('GC Design-storm Sv (CF)') };
  } else if (type === 'Rainwater Harvesting' && col('RWH Sv (CF)') != null) {
    // Template col CO: the Sv from DOEE's Rainwater Harvesting calculator
    // ('Storage Volume Results (in ft3)' row 20). Blank stays null so the
    // deck can flag it (template AV "✗ RWH Sv missing"); the credit reads 0.
    row.rwh = { sv: opt('RWH Sv (CF)') };
  } else if (type === 'Impervious Surface Disconnection' && col('Disc SAp receiving area (SF)') != null) {
    // Template col CP: the receiving area SAp (official '3.4' C26:C29).
    // Blank stays null so the deck can flag it (template AV "✗ Disc SAp
    // missing"); the credit reads 0.
    row.disc = { sap: opt('Disc SAp receiving area (SF)') };
  } else if (type === 'Green Roof' && col('GR SA (SF)') != null) {
    // Template cols CI..CM (official '3.2 Green Roof' C29..C33). SA / d /
    // DL blank stay null (the deck flags a missing SA / d; DL counts 0).
    // ŋ1 / ŋ2 are "AUTO + USER OK": null while the template's DOEE default
    // formula is in place (CK 0.10 / CM 0.0), else the typed value (a
    // user formula's cached value; text → an isInvalidNumber marker).
    row.greenRoof = {
      sa:   opt('GR SA (SF)'),
      d:    opt('GR media d (in)'),
      eta1: typed('GR ŋ1 media MWR', _ifTypeDefault(r, 'Green Roof', '0.1')),
      dl:   opt('GR DL drainage layer (in)'),
      eta2: typed('GR ŋ2 drainage MWR', _ifTypeDefault(r, 'Green Roof', '0')),
    };
  } else if (type === 'Infiltration' && col('Infil SA (SF)') != null) {
    // Template cols CR..CU (official '3.8 Infiltration' C40..C43 / C41).
    // SA / d blank stay null (the deck flags them). Ksat / ηr are "AUTO +
    // USER OK": null while the template's default formula is in place (CT
    // the HSG lookup into PARAMS_Ksat, CU the PARAMS_BMP2 n_reservoir), else
    // the typed value (a user formula's cached value; text → an
    // isInvalidNumber marker).
    row.infiltration = {
      sa:   opt('Infil SA (SF)'),
      d:    opt('Infil depth d (ft)'),
      ksat: typed('Infil Ksat (ft/d)', _mentions('PARAMS_Ksat')),
      etaR: typed('Infil ηr', _mentions('PARAMS_BMP2')),
    };
  }
  // Tree counts: tree rows always; any other row only when it has counts
  // (the template adds col AN tree credit to every row's Rv).
  const trees = Object.fromEntries(_TREE_LABELS.map(([k, label]) => [k, req(label)]));
  const isTreeRow = type === 'Planted Trees' || type === 'Preserve Trees';
  if (isTreeRow || Object.values(trees).some(n => n > 0)) row.trees = trees;
}

// Old 66-col schema: fixed positions. New fields get neutral defaults so
// downstream math for old workbooks is unchanged.
function _parseBmpOldRow(sheet, r, row) {
  row.blankLabels = [];
  const type = row.type;
  if (type === 'Permeable Pavement') {
    row.pp = {
      sa: cell(sheet, r, 6) || 0,
      dReservoir: cell(sheet, r, 7) || 0,
      dSump: 0,
      ksat: 0,
    };
  } else if (type === 'Bioretention') {
    row.bio = {
      saTop:        cell(sheet, r, 14) || 0,
      saBot:        cell(sheet, r, 15) || 0,
      dMedia:       cell(sheet, r, 17) || 0,
      dGravel:      cell(sheet, r, 19) || 0,
      dPond:        cell(sheet, r, 21) || 0,
      dTopsoil:     0,
      dChoker:      0,
      dSump:        0,
      ksat:         0,
      // Optional geometry — null if blank, not 0.
      saPondTop:    cell(sheet, r, 40),
      topElev:      cell(sheet, r, 41),
      overflowElev: cell(sheet, r, 42),
      sidewalkElev: cell(sheet, r, 43),
      curbCutElev:  cell(sheet, r, 44),
    };
  } else if (type === 'Dry Swale') {
    row.swale = {
      saTop:           cell(sheet, r, 14) || 0,
      saBot:           cell(sheet, r, 15) || 0,
      dMedia:          cell(sheet, r, 17) || 0,
      dGravel:         cell(sheet, r, 19) || 0,
      dPond:           cell(sheet, r, 21) || 0,
      dTopsoil:        0,
      dChoker:         0,
      method:          'DOEE',
      // Optional channel geometry — null if blank.
      length:          cell(sheet, r, 46),
      bottomWidth:     cell(sheet, r, 47),
      invUs:           cell(sheet, r, 48),
      invDs:           cell(sheet, r, 49),
      topUs:           cell(sheet, r, 50),
      topDs:           cell(sheet, r, 51),
      checkDamHeight:  cell(sheet, r, 52),
      checkDamSpacing: cell(sheet, r, 53),
    };
  } else if (type === 'Planted Trees' || type === 'Preserve Trees') {
    row.trees = {
      plantedSmall: cell(sheet, r, 28) || 0,
      plantedLarge: cell(sheet, r, 29) || 0,
      preservedSmall: cell(sheet, r, 30) || 0,
      preservedLarge: cell(sheet, r, 31) || 0,
      preservedSpecial: cell(sheet, r, 32) || 0,
      preservedHeritage: cell(sheet, r, 33) || 0,
    };
  }
}

function parseBmp(sheet, canon) {
  const rows = [];
  const firstRow = _detectBmpFirstRow(sheet);
  const hdr = firstRow === 6 ? _bmpHeaderMap(sheet) : null;
  for (let r = firstRow; r <= DATA_MAX_ROW; r++) {
    const name = cell(sheet, r, 1);
    // BMPs are contiguous; first empty name = end of list.
    if (!name) break;
    const row = {
      name,
      sdaId: canon.sdaId(cell(sheet, r, 2)),
      cdaId: canon.cdaId(cell(sheet, r, 3)),
      type: canon.bmpType(cell(sheet, r, 4)),
      subType: canon.subType(cell(sheet, r, 5)),
      downstream: null,
    };
    if (hdr) _parseBmpNewRow(sheet, r, row, hdr, canon);
    else _parseBmpOldRow(sheet, r, row);
    rows.push(row);
  }
  return rows;
}

// PARAMS_BMP rows (template defined name PARAMS_BMP = PARAMS!A36:G43;
// tests/params-range.test.mjs keeps these bounds in step with it).
export const PARAMS_BMP_ROWS = [36, 43];
// PARAMS_BMP2 rows (PARAMS Section 12, defined name PARAMS_BMP2 =
// PARAMS!A95:G106): the newer DOEE types (Green Roof, Rainwater Harvesting,
// Impervious Surface Disconnection, Infiltration, Grass Channel), same seven
// columns as PARAMS_BMP. Empty in older workbooks.
export const PARAMS_BMP2_ROWS = [95, 106];

function parseParams(sheet) {
  // PARAMS layout (from workbook/builders/params.py):
  //   Rv table: rows 7-11 cols A-B
  //   CN table: rows 15-18 cols A-E (A=land use label, B-E = HSG A-D)
  //   BMP design: rows 36-43 cols A-G (A=type, B=subtype, F=ret multiplier).
  //     Row 43 (Permeable Pavement / Standard) is blank in older workbooks.
  //     Rows 95-106 (PARAMS_BMP2, same columns) continue it; blank in older
  //     workbooks.
  //   Tree credits: rows 46-51 cols A-C (A=code, C=credit CF)
  //   Detention storm depths: rows 55-57 cols A-B (A=label, B=inches)
  //   Detention CN defaults: rows 61-64 cols A-B (A=label, B=cn)

  const rv = {};
  for (let r = 7; r <= 11; r++) {
    const label = cell(sheet, r, 1);
    if (label) rv[label] = cell(sheet, r, 2);
  }

  const cn = {};
  for (let r = 15; r <= 18; r++) {
    const label = cell(sheet, r, 1);
    if (!label) continue;
    // The PARAMS table uses "Impervious" (collapsed). Fan out to both vehicular
    // and non-vehicular + BMP so lookups by SDA land use work directly.
    const row = {
      A: cell(sheet, r, 2),
      B: cell(sheet, r, 3),
      C: cell(sheet, r, 4),
      D: cell(sheet, r, 5),
    };
    if (label === 'Impervious') {
      cn['Impervious Vehicular'] = row;
      cn['Impervious Non-Vehicular'] = row;
    } else {
      cn[label] = row;
    }
  }

  const bmpDesign = {};
  const bmpRows = [];
  for (const [r0, r1] of [PARAMS_BMP_ROWS, PARAMS_BMP2_ROWS]) {
    for (let r = r0; r <= r1; r++) bmpRows.push(r);
  }
  for (const r of bmpRows) {
    const type = cell(sheet, r, 1);
    const subType = cell(sheet, r, 2);
    if (!type) continue;
    const key = `${type} / ${subType}`;
    // First row wins, like the template's nested IF (first matching arm).
    if (Object.prototype.hasOwnProperty.call(bmpDesign, key)) continue;
    // Em-dash placeholders ("—") read as null.
    const num = (c) => (typeof cell(sheet, r, c) === 'number' ? cell(sheet, r, c) : null);
    bmpDesign[key] = {
      nMedia:      num(3),
      nGravel:     num(4),
      nReservoir:  num(5),
      retMultiplier: num(6),
      maxDrawdownDays: num(7),
    };
  }

  const treeCredits = {};
  for (let r = 46; r <= 51; r++) {
    const code = cell(sheet, r, 1);
    if (code) treeCredits[code] = cell(sheet, r, 3);
  }

  const detention = {
    p2In: cell(sheet, 55, 2),
    p15In: cell(sheet, 56, 2),
    p100In: cell(sheet, 57, 2),
  };

  const detentionCn = {};
  for (let r = 61; r <= 64; r++) {
    const label = cell(sheet, r, 1);
    if (label) detentionCn[label] = cell(sheet, r, 2);
  }

  // TR-55 Appendix F coefficients: rows 76-81, cols A-D = [Ia/P, C0, C1, C2].
  const tr55 = [];
  for (let r = 76; r <= 81; r++) {
    const iap = cell(sheet, r, 1);
    if (iap == null) continue;
    tr55.push([iap, cell(sheet, r, 2), cell(sheet, r, 3), cell(sheet, r, 4)]);
  }

  // Horton infiltration parameters: rows 22-24, cols B/C = HSG B/C. The
  // template only defines HSGs B and C (no A/D columns). Row 25 (Δt) is
  // intentionally unused because the timestep engine fixes the step at
  // 6 minutes. Row 26 holds the pre-computed 24-hr loss integrals, NOT a
  // k scalar — do not read it here.
  const horton = {};
  for (const [col, hsg] of [[2, 'B'], [3, 'C']]) {
    const fMax = cell(sheet, 22, col);
    const fMin = cell(sheet, 23, col);
    const k    = cell(sheet, 24, col);
    if (fMax != null && fMin != null && k != null) horton[hsg] = { fMax, fMin, k };
  }

  // Default Ksat by HSG (PARAMS_Ksat): rows 68-71, A = HSG, B = ft/day.
  const ksatByHsg = {};
  for (let r = 68; r <= 71; r++) {
    const hsg = cell(sheet, r, 1);
    const k = cell(sheet, r, 2);
    if (typeof hsg === 'string' && typeof k === 'number') ksatByHsg[hsg.trim()] = k;
  }

  return { rv, cn, bmpDesign, treeCredits, detention, detentionCn, tr55, horton, ksatByHsg };
}

/**
 * Parse a SheetJS workbook into the structured object every downstream module
 * consumes. The `bmps` array has a conditional shape — pp/bio/trees sub-objects
 * are only present for matching BMP types.
 *
 * SDA and CDA data are exposed as split existing/proposed arrays; each row has
 * `areaIn` (within LOD) and `areaOut` (outside LOD) rather than pre/post fields.
 *
 * @param {{SheetNames: string[], Sheets: Record<string, object>}} wb
 * @returns {{
 *   project: {name, number, ms4, awdz, doeeReview, totalLod,
 *             rainfallRetention, rainfallEisa, trigger, eisa438Applies},
 *   sdaExisting: Array<{sdaId, inProw, landUse, hsg, areaIn, areaOut}>,
 *   sdaProposed: Array<{sdaId, inProw, landUse, hsg, areaIn, areaOut}>,
 *   cdaExisting: Array<{cdaId, sdaId, landUse, hsg, areaIn, areaOut}>,
 *   cdaProposed: Array<{cdaId, sdaId, landUse, hsg, areaIn, areaOut}>,
 *   bmps:    Array<{name, sdaId, cdaId, type, subType,
 *                   pp?:    {sa, dReservoir, dSump, ksat},
 *                   bio?:   {saTop, saBot, dTopsoil, dMedia, dChoker, dGravel, dSump, dPond, ksat, …},
 *                   swale?: {saTop, saBot, dTopsoil, dMedia, dChoker, dGravel, dPond, length, …, method},
 *                   trees?: {plantedSmall, plantedLarge, preservedSmall, preservedLarge, preservedSpecial, preservedHeritage}}>,
 *   params:  {rv, cn, bmpDesign, treeCredits, detention: {p2In, p15In, p100In},
 *             detentionCn, tr55: Array<[IaP, C0, C1, C2]>}
 * }}
 * @throws if a legacy-schema workbook is detected, if a required sheet is missing,
 *         or if PROJECT!B9/B10 (Retention/EISA rainfall) are empty.
 */
// Merge the Existing + Proposed arrays into the pre-split {preIn, preOut,
// postIn, postOut} shape so downstream consumers (render.mjs, ui.mjs, calc)
// don't need rewiring for the schema change. Rows sharing a key are summed,
// as the template's SUMIFS (Area_Summary) would.
function _mergeSdaCompat(existing, proposed) {
  const key = (r) => `${r.sdaId}|${r.landUse}|${r.hsg || ''}`;
  const byKey = new Map();
  for (const r of existing) {
    const k = key(r);
    const row = byKey.get(k) || {
      sdaId: r.sdaId, inProw: r.inProw, landUse: r.landUse, hsg: r.hsg,
      preIn: 0, preOut: 0, postIn: 0, postOut: 0,
    };
    row.preIn += r.areaIn || 0;
    row.preOut += r.areaOut || 0;
    byKey.set(k, row);
  }
  for (const r of proposed) {
    const k = key(r);
    const row = byKey.get(k) || {
      sdaId: r.sdaId, inProw: r.inProw, landUse: r.landUse, hsg: r.hsg,
      preIn: 0, preOut: 0, postIn: 0, postOut: 0,
    };
    row.postIn += r.areaIn || 0;
    row.postOut += r.areaOut || 0;
    byKey.set(k, row);
  }
  return [...byKey.values()];
}

// Keyed by SDA too: a CDA_ID listed under two SDAs keeps its land cover
// split, as the template's SDA + CDA SUMIFS (BMP col AV footprint) see it.
function _mergeCdaCompat(existing, proposed) {
  const key = (r) => `${r.cdaId}|${r.sdaId ?? ''}|${r.landUse}|${r.hsg || ''}`;
  const byKey = new Map();
  for (const r of existing) {
    const k = key(r);
    const row = byKey.get(k) || {
      cdaId: r.cdaId, sdaId: r.sdaId, landUse: r.landUse, hsg: r.hsg,
      preIn: 0, preOut: 0, postIn: 0, postOut: 0,
    };
    row.preIn += r.areaIn || 0;
    row.preOut += r.areaOut || 0;
    byKey.set(k, row);
  }
  for (const r of proposed) {
    const k = key(r);
    const row = byKey.get(k) || {
      cdaId: r.cdaId, sdaId: r.sdaId, landUse: r.landUse, hsg: r.hsg,
      preIn: 0, preOut: 0, postIn: 0, postOut: 0,
    };
    row.postIn += r.areaIn || 0;
    row.postOut += r.areaOut || 0;
    byKey.set(k, row);
  }
  return [...byKey.values()];
}

// TC_PATH layout (from workbook/builders/tc_path.py):
//   Header row 3; data rows 4..23 (20 paths max).
//   A=ID, B=Name, C=Tc direct (min),
//   D=Sheet n, E=Sheet L, F=Sheet P2, G=Sheet S,
//   I=Shallow surface, J=Shallow L, K=Shallow S,
//   M=Channel 1 L, N=Channel 1 V,
//   P=Channel 2 L, Q=Channel 2 V.
export function parseTcPath(sheet) {
  if (!sheet) return [];
  const rows = [];
  for (let r = 4; r <= 23; r++) {
    const pathId = cell(sheet, r, 1);
    const name   = cell(sheet, r, 2);
    const tcDirectMin = cell(sheet, r, 3);
    const sheetN = cell(sheet, r, 4);
    const sheetL = cell(sheet, r, 5);
    const sheetP = cell(sheet, r, 6);
    const sheetS = cell(sheet, r, 7);
    const shSurf = cell(sheet, r, 9);
    const shL    = cell(sheet, r, 10);
    const shS    = cell(sheet, r, 11);
    const c1L    = cell(sheet, r, 13);
    const c1V    = cell(sheet, r, 14);
    const c2L    = cell(sheet, r, 16);
    const c2V    = cell(sheet, r, 17);
    const empty = [pathId, name, tcDirectMin, sheetL, shL, c1L, c2L].every(v => v == null);
    if (empty) continue;
    const segments = [];
    if (sheetL != null) segments.push({ type: 'sheet', length: sheetL, slope: sheetS, n: sheetN, P2: sheetP });
    if (shL    != null) segments.push({ type: 'shallow', length: shL, slope: shS, surface: shSurf });
    if (c1L    != null) segments.push({ type: 'channel', length: c1L, velocity: c1V });
    if (c2L    != null) segments.push({ type: 'channel', length: c2L, velocity: c2V });
    rows.push({ pathId, name, tcDirectMin, segments });
  }
  return rows;
}

export function parseWorkbook(wb) {
  rejectLegacySchema(wb);
  for (const name of REQUIRED_SHEETS) requireSheet(wb, name);

  // PARAMS first: it supplies the canonical land-use / HSG / BMP spellings.
  // Sheets are canonicalized in this order, which fixes each ID's first-seen
  // display spelling.
  const params = parseParams(requireSheet(wb, 'PARAMS'));
  const canon = _makeCanon(params);
  const project = _canonProject(parseProject(requireSheet(wb, 'PROJECT')), canon);
  const sdaExisting = _canonSdaRows(parseSdaSheet(requireSheet(wb, 'SDA_Existing')), canon);
  const sdaProposed = _canonSdaRows(parseSdaSheet(requireSheet(wb, 'SDA_Proposed')), canon);
  const cdaExisting = _canonCdaRows(parseCdaSheet(requireSheet(wb, 'CDA_Existing')), canon);
  const cdaProposed = _canonCdaRows(parseCdaSheet(requireSheet(wb, 'CDA_Proposed')), canon);

  // rainfallIn alias — downstream rendering uses this name; it maps to the
  // retention target (SWRv storm), not the EISA depth.
  project.rainfallIn = project.rainfallRetention;

  return {
    project,
    sdaExisting,
    sdaProposed,
    cdaExisting,
    cdaProposed,
    sdas: _mergeSdaCompat(sdaExisting, sdaProposed),
    cdas: _mergeCdaCompat(cdaExisting, cdaProposed),
    bmps: parseBmp(requireSheet(wb, 'BMP'), canon),
    // 'current' = header row 4 + data from row 6 (the 81/86/102/104-col layouts);
    // 'legacy' = the old 57/66-col layout (data from row 4).
    bmpSchema: _detectBmpFirstRow(requireSheet(wb, 'BMP')) === 6 ? 'current' : 'legacy',
    params,
    tcPaths: parseTcPath(optionalSheet(wb, 'TC_PATH')),
  };
}
