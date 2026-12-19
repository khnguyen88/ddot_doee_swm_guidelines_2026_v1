// src/mappings/general-retention.mjs
// Mapping for DOEE "General Retention Compliance Calculator" (May 4, 2020 blank).
//
// Blank layout investigated against populator/blanks/general-retention.xlsx:
//   Sheet "1. Site Drainage Areas":
//     Project header inputs on row 4:
//       A4 = SWMP Number, B4 = Site Name, C4 = AWDZ (Yes/No),
//       D4 = DOEE sewer system (Tidal / Non-tidal MS4, CSS w/ GI / tunnels).
//     Per-SDA table starts at row 9 (rows 9..25 available):
//       D = SDA Number (integer)      E = In PROW? (Yes/No)
//       Pre-Construction (MLD/PROW)   F = Natural G = Compacted H = Impervious I = BMP
//       Pre-Construction (MSI)        K = Natural L = Compacted M = Impervious N = BMP
//       Post-Construction (MLD/PROW)  P = Natural Q = Compacted R = Impervious
//                                     S = Vehicular Access Area  T = BMP
//       Post-Construction (MSI)       Z = Natural AA = Compacted AB = Impervious
//                                     AC = Vehicular Access Area AD = BMP
//     S / AC are "include in impervious cover area": a SUBSET of R / AB
//     (U = SUM(P:T) − S, AE = SUM(Z:AD) − AC), so R / AB carry ALL impervious.
//     AJ SWRv = 'Site Data'!N19/12·U·Y + 'Site Data'!U19/12·AE·AI, where the
//     hidden 'Site Data' sheet (formulas only, no inputs) derives the depths
//     N19 (MLD/PROW: 1.2″, or 0.8″ / 1″ AWDZ below the 5,000 SF threshold)
//     and U19 (MSI: 0.8″, 1″ AWDZ) from C4 and this table.
//     The project's Trigger Type routes every SDA to one group: MSI → K–N /
//     Z–AD, MLD / PROW (or blank) → F–I / P–T.
//     The blank ships example inputs D9 = 1, E9 = No, L9 = AB9 = 10000: cleared.
//
//   Sheet "2. BMP Data":
//     Per-BMP table starts at row 7 (rows 7..55 available):
//       B = BMP ID (auto = CONCATENATE(C,"-",D))
//       C = SDA Number (integer)      D = BMP Number in SDA
//       E = BMP Name (optional)       F = BMP Group (dropdown from 'BMP Types'!A)
//       G = Disconnection Area        H = Sump Storage Volume (PP Enhanced w/ UD)
//       I = Number of trees
//       J-M = CDA Pre-Construction Land Cover (Natural/Compacted/Impervious/BMP)
//       N = Vehicular Access Area in CDA (subset of L: L carries all impervious)
//       S = Storage Volume Provided by BMP (Sv, CF) — user entry
//       P..W = calculated (P = own-CDA 1.7" runoff, Q = SUMIFS(U, X, B),
//              R = P + Q, T = MIN(Rv, R), U = MAX(R - T, 0))
//       X = Downstream BMP (dropdown of the col B BMP IDs) — treatment train
//
//   Sheet "3. Detention":
//     Per-SDA table starts at row 8 (rows 8..24 available). Columns B-F, H, J, L
//     are auto-formulas pulled from "1. Site Drainage Areas". The user-editable
//     CN inputs are:
//       G = Natural CN   I = Compacted CN   K = Impervious CN   M = BMP CN
//     The blank has no 2yr/15yr Q columns on this sheet — detention compliance
//     flows out of these CNs via the Weighted CN (N) and S (O) cells, which the
//     blank computes with formulas we must preserve.
//
// Signature sheets picked to detect template drift.

import { bmpSv, bmpParamWarnings, DISC_GR_GROUP, discReceivingArea } from './bmp-sv.mjs';
import { bmpRowsWithTreeRows, bmpSuffix, isTreeType } from './tree-rows.mjs';
import { trainWarnings, officialDownstreamId } from './train.mjs';

// Land-use groups (PARAMS_Rv names) and the Trigger Type routing.
const NATURAL    = ['Natural (Woods)'];
const COMPACTED  = ['Compacted (Open Space)'];
const IMPERVIOUS = ['Impervious Vehicular', 'Impervious Non-Vehicular'];
const VEHICULAR  = ['Impervious Vehicular'];
const BMP        = ['BMP'];

const _isMsi = (p) => p.project?.trigger === 'MSI';
const _cover = (uses, key) => (row, p) => _sumSdaByLandUse(p.sdas, row.sdaId, uses, key);
const _mld = (fn) => (row, p) => (_isMsi(p) ? null : fn(row, p));
const _msi = (fn) => (row, p) => (_isMsi(p) ? fn(row, p) : null);

// '1. Site Drainage Areas' D4 dropdown ('Saved Values' I2:I6). DOEE's formulas
// (AL9, AX9, AZ9, '2. BMP Data' O7, '3. Detention' AD7) test for "Tidal MS4" /
// "Non-tidal MS4"; any other value behaves as CSS. Keep in sync with
// DROPDOWN_MS4 (src/parse.mjs) and the PROJECT B5 list (workbook/builders/project.py).
const DOEE_MS4 = ['Tidal MS4', 'Non-tidal MS4', 'CSS w/ GI', 'CSS w/ tunnels'];
// Case-insensitive match: guards against hand-built or unparsed input (parse.mjs already canonicalises).
const doeeMs4 = (v) =>
  (typeof v === 'string' ? DOEE_MS4.find(x => x.toLowerCase() === v.toLowerCase()) : undefined) ?? null;

// Project header on "1. Site Drainage Areas". D4 is added by build() only when
// PROJECT Sewer System is one of DOEE's four values (else left blank + warning).
const HEADER_CELLS = [
  { sheet: '1. Site Drainage Areas', ref: 'A4', from: 'project.number' },
  { sheet: '1. Site Drainage Areas', ref: 'B4', from: 'project.name' },
  { sheet: '1. Site Drainage Areas', ref: 'C4', from: 'project.awdz' },
];
// Official table sizes: '1. Site Drainage Areas' rows 9..25, '2. BMP Data'
// rows 7..55, '3. Detention' rows 8..24; O7's SDA VLOOKUP reaches 13 SDAs.
const GR_SDA_ROWS = 17;
const GR_BMP_ROWS = 49;
const VLOOKUP_SDA_ROWS = 13;
// (Top-level consts sit above `target`: build.js turns `export const target =`
// into the IIFE's return, so anything declared below it is never initialized.)

export const target = {
  id: 'general-retention',
  filename: 'General Retention Compliance Calculator.xlsx',
  blankVersion: '2020-05-04',

  // Surface BMPs whose Type / Sub-Type has no PARAMS_BMP row: their Sv cell
  // is left blank (bmpSv → null) because the template gives them no credit.
  build(parsed) {
    const ms4 = doeeMs4(parsed.project?.ms4);
    return { staticCells: [
      ...HEADER_CELLS,
      ...(ms4 ? [{ sheet: '1. Site Drainage Areas', ref: 'D4', value: ms4 }] : []),
    ], warnings: [
      ...bmpParamWarnings(parsed), ...trainWarnings(parsed),
      ...retentionDepthWarnings(parsed), ...ms4Warnings(parsed),
      ...sdaLookupRangeWarnings(parsed, ms4), ...droppedSdaBmpWarnings(parsed),
      ...droppedDownstreamWarnings(parsed),
    ] };
  },
  // DOEE's 'Site Data' N19 / U19 for the cells this mapping writes (tests).
  retentionDepths: (parsed) => doeeRetentionDepths(parsed),

  signatureSheets: [
    'Compliance Check Summary',
    '1. Site Drainage Areas',
    '2. BMP Data',
    '3. Detention',
  ],

  // -------- Project header on "1. Site Drainage Areas" (D4 via build) --------
  staticCells: HEADER_CELLS,

  // Example inputs in the DOEE blank (SDA 1 with a 10,000 SF MSI area).
  clearCells: [
    { sheet: '1. Site Drainage Areas', refs: ['D9', 'E9', 'L9', 'AB9'] },
  ],

  tables: [
    // ---------------- Per-SDA land cover ----------------
    {
      sheet: '1. Site Drainage Areas',
      firstDataRow: 9,
      maxRows: GR_SDA_ROWS,   // rows 9..25
      limitLabel: "General Retention '1. Site Drainage Areas'",
      rowNoun: 'SDAs',
      rowName: (r) => r.sdaId,
      source: _uniqueSdaRows,  // function source — see populate.mjs rowsForTable
      columns: [
        { col: 'D', from: '*derive:sdaNumber' },
        { col: 'E', from: '*derive:inProw' },
        // Pre-Construction (MLD/PROW)
        { col: 'F', from: '*derive:preNaturalSf' },
        { col: 'G', from: '*derive:preCompactedSf' },
        { col: 'H', from: '*derive:preImperviousSf' },
        { col: 'I', from: '*derive:preBmpSf' },
        // Pre-Construction (MSI)
        { col: 'K', from: '*derive:msiPreNaturalSf' },
        { col: 'L', from: '*derive:msiPreCompactedSf' },
        { col: 'M', from: '*derive:msiPreImperviousSf' },
        { col: 'N', from: '*derive:msiPreBmpSf' },
        // Post-Construction (MLD/PROW)
        { col: 'P', from: '*derive:postNaturalSf' },
        { col: 'Q', from: '*derive:postCompactedSf' },
        { col: 'R', from: '*derive:postImperviousSf' },
        { col: 'S', from: '*derive:postVehicularSf' },
        { col: 'T', from: '*derive:postBmpSf' },
        // Post-Construction (MSI)
        { col: 'Z',  from: '*derive:msiPostNaturalSf' },
        { col: 'AA', from: '*derive:msiPostCompactedSf' },
        { col: 'AB', from: '*derive:msiPostImperviousSf' },
        { col: 'AC', from: '*derive:msiPostVehicularSf' },
        { col: 'AD', from: '*derive:msiPostBmpSf' },
      ],
    },

    // ---------------- Per-BMP data ----------------
    // One row per BMP plus one tree row per tree class on any BMP row
    // (tree-rows.mjs): the template credits trees on every BMP row.
    {
      sheet: '2. BMP Data',
      firstDataRow: 7,
      maxRows: GR_BMP_ROWS,   // rows 7..55; each tree class is its own row
      limitLabel: "General Retention '2. BMP Data'",
      rowNoun: 'BMP rows',
      rowName: (r) => r.name,
      source: bmpRowsWithTreeRows,
      columns: [
        { col: 'C', from: '*derive:bmpSdaNumber' },
        { col: 'D', from: '*derive:bmpNumberInSda' },
        { col: 'E', from: 'name' },
        { col: 'F', from: '*derive:bmpGroup' },
        // G = Disconnection Area (Only for Impervious Disconnection BMPs):
        // DOEE's T = MIN(rate·G, R) for the four disconnection groups.
        { col: 'G', from: '*derive:discArea' },
        { col: 'I', from: '*derive:bmpTreeCount' },
        // CDA land cover (within LOD) addressed by this BMP
        { col: 'J', from: '*derive:cdaNaturalSf' },
        { col: 'K', from: '*derive:cdaCompactedSf' },
        { col: 'L', from: '*derive:cdaImperviousSf' },
        { col: 'M', from: '*derive:cdaBmpSf' },
        { col: 'N', from: '*derive:cdaVehicularSf' },
        // Storage volume provided by this BMP
        { col: 'S', from: '*derive:sv' },
        // Treatment train: official BMP ID (col B = C-D) of the downstream
        // BMP's row, only when the template routes this row (Train Check ✓).
        // The official Q/R/T/U formulas then route the same volume.
        { col: 'X', from: '*derive:downstreamBmpId' },
      ],
    },

    // ---------------- Per-SDA detention CNs ----------------
    // G/I/K/M are formula cells in the blank (=70/74/98/98) and the surgical
    // writer preserves formulas, so these writes are no-ops unless DOEE turns
    // them into input cells.
    {
      sheet: '3. Detention',
      firstDataRow: 8,
      maxRows: GR_SDA_ROWS,   // rows 8..24
      limitLabel: "General Retention '3. Detention'",
      rowNoun: 'SDAs',
      rowName: (r) => r.sdaId,
      source: _uniqueSdaRows,
      columns: [
        { col: 'G', from: '*derive:detentionNaturalCn' },
        { col: 'I', from: '*derive:detentionCompactedCn' },
        { col: 'K', from: '*derive:detentionImperviousCn' },
        { col: 'M', from: '*derive:detentionBmpCn' },
      ],
    },
  ],

  derivations: {
    // ---------- SDA table ----------
    sdaNumber:               (row) => _sdaInt(row.sdaId),
    inProw:                  (row) => row.inProw,

    // MLD / PROW columns (blank for an MSI project) ...
    preNaturalSf:            _mld(_cover(NATURAL, 'preIn')),
    preCompactedSf:          _mld(_cover(COMPACTED, 'preIn')),
    preImperviousSf:         _mld(_cover(IMPERVIOUS, 'preIn')),
    preBmpSf:                _mld(_cover(BMP, 'preIn')),
    postNaturalSf:           _mld(_cover(NATURAL, 'postIn')),
    postCompactedSf:         _mld(_cover(COMPACTED, 'postIn')),
    // R = ALL impervious; S = its vehicular subset (DOEE U = SUM(P:T) − S)
    postImperviousSf:        _mld(_cover(IMPERVIOUS, 'postIn')),
    postVehicularSf:         _mld(_cover(VEHICULAR, 'postIn')),
    postBmpSf:               _mld(_cover(BMP, 'postIn')),
    // ... and the same cover in the MSI columns (blank unless MSI).
    msiPreNaturalSf:         _msi(_cover(NATURAL, 'preIn')),
    msiPreCompactedSf:       _msi(_cover(COMPACTED, 'preIn')),
    msiPreImperviousSf:      _msi(_cover(IMPERVIOUS, 'preIn')),
    msiPreBmpSf:             _msi(_cover(BMP, 'preIn')),
    msiPostNaturalSf:        _msi(_cover(NATURAL, 'postIn')),
    msiPostCompactedSf:      _msi(_cover(COMPACTED, 'postIn')),
    msiPostImperviousSf:     _msi(_cover(IMPERVIOUS, 'postIn')),
    msiPostVehicularSf:      _msi(_cover(VEHICULAR, 'postIn')),
    msiPostBmpSf:            _msi(_cover(BMP, 'postIn')),

    // ---------- BMP table ----------
    bmpSdaNumber:            (bmp) => _sdaInt(bmp.sdaId),
    bmpNumberInSda:          (bmp) => bmp.bmpNumber ?? bmpSuffix(bmp.name),
    bmpGroup:                (bmp) => _bmpGroup(bmp),
    bmpTreeCount:            (bmp) => _bmpTreeCount(bmp),
    discArea:                (bmp) => discReceivingArea(bmp),

    cdaNaturalSf:            (bmp, p) => _sumCdaByLandUse(p.cdas, bmp.cdaId, NATURAL),
    cdaCompactedSf:          (bmp, p) => _sumCdaByLandUse(p.cdas, bmp.cdaId, COMPACTED),
    cdaImperviousSf:         (bmp, p) => _sumCdaByLandUse(p.cdas, bmp.cdaId, IMPERVIOUS),
    cdaBmpSf:                (bmp, p) => _sumCdaByLandUse(p.cdas, bmp.cdaId, BMP),
    cdaVehicularSf:          (bmp, p) => _sumCdaByLandUse(p.cdas, bmp.cdaId, VEHICULAR),

    sv:                      (bmp, p) => bmpSv(bmp, p),
    // Blank when the downstream BMP's row was dropped past the table's
    // last row (droppedDownstreamWarnings): DOEE's Q would route to nothing.
    downstreamBmpId:         (bmp, p) => (_droppedDownstreamRoutes(p).some(d => d.up === bmp)
      ? null : officialDownstreamId(bmp, p)),

    // ---------- Detention CNs ----------
    detentionNaturalCn:      (_row, p) => p.params.detentionCn?.Natural ?? 70,
    detentionCompactedCn:    (_row, p) => p.params.detentionCn?.Compacted ?? 74,
    detentionImperviousCn:   (_row, p) => p.params.detentionCn?.Impervious ?? 98,
    detentionBmpCn:          (_row, p) => p.params.detentionCn?.BMP ?? 98,
  },
};

// ---------------- Helpers ----------------


// DOEE's retention depths, 'Site Data' N19 (MLD/PROW) and U19 (MSI), from the
// cells this mapping writes to '1. Site Drainage Areas'. Every MLD/PROW column
// is summed with SUMIF on E = "yes" / "no", so an SDA with In PROW blank adds
// nothing; the MSI columns (Z..AD, K) are summed unfiltered.
//   F19 / M19 = post MLD/PROW total (P+Q+R+T) of PROW / non-PROW SDAs
//   T19 = post MSI total (Z+AA+AB+AD); AA19 = F19 + M19 + T19
//   cond = impervious + BMP (R, AB, T, AD) ≥ 2500 OR pre natural (F, K) > 0
// Checked against real-Excel N19 / U19: tests/mappings/retention-depth-cases.mjs.
//   N19 = M19+F19 ≥ 5000 & cond ? 1.2 : M19 > 0 & AA19 ≥ 5000 & cond ? (AWDZ 1 : 0.8) : 0
//   U19 = T19 > 0 & AA19 ≥ 5000 & cond ? (AWDZ 1 : 0.8) : 0
function doeeRetentionDepths(parsed) {
  const msi = _isMsi(parsed);
  let F19 = 0, M19 = 0, T19 = 0, impBmp = 0, preNat = 0;
  for (const row of _uniqueSdaRows(parsed)) {
    const s = (uses, key) => _sumSdaByLandUse(parsed.sdas, row.sdaId, uses, key);
    const imp = s(IMPERVIOUS, 'postIn'), bmp = s(BMP, 'postIn');
    const post = s(NATURAL, 'postIn') + s(COMPACTED, 'postIn') + imp + bmp;
    const prow = String(row.inProw ?? '').toLowerCase();
    if (msi) T19 += post;
    else if (prow === 'yes') F19 += post;
    else if (prow === 'no') M19 += post;
    else continue;   // In PROW blank: outside every MLD/PROW SUMIF
    impBmp += imp + bmp;
    preNat += s(NATURAL, 'preIn');
  }
  const AA19 = F19 + M19 + T19;
  const cond = impBmp >= 2500 || preNat > 0;
  const awdz = String(parsed.project?.awdz ?? '').toLowerCase() === 'yes';
  const mld = (M19 + F19 >= 5000 && cond) ? 1.2
    : (M19 > 0 && AA19 >= 5000 && cond) ? (awdz ? 1 : 0.8) : 0;
  const msiDepth = (T19 > 0 && AA19 >= 5000 && cond) ? (awdz ? 1 : 0.8) : 0;
  return { mld, msi: msiDepth };
}

// DOEE derives the retention depth itself; the template takes it from
// PROJECT Retention Target. Flag when they differ (DOEE's SWRv then differs).
function retentionDepthWarnings(parsed) {
  const target = Number(parsed.project?.rainfallRetention);
  const msi = _isMsi(parsed);
  const depth = doeeRetentionDepths(parsed)[msi ? 'msi' : 'mld'];
  if (!Number.isFinite(target) || Math.abs(depth - target) < 1e-9) return [];
  const area = msi ? 'Major Substantial Improvement' : 'Major Land Disturbing / PROW';
  const why = depth === 0
    ? ` — the site is below DOEE's area thresholds, so DOEE requires no retention volume` : '';
  return [`DOEE's calculator computes a retention depth ${depth}″ for ${area} areas ` +
    `('Site Data' ${msi ? 'U19' : 'N19'}, from the Trigger Type, AWDZ and the site areas)${why} ` +
    `but PROJECT Retention Target is ${target}″ — DOEE's SWRv will not match the template's`];
}

// PROJECT Sewer System outside DOEE's list (blank, or a pre-2026-12 workbook's
// "MS4" / "CSS" / "Non-MS4", which say neither tidal vs non-tidal nor GI vs
// tunnels): D4 is left blank for the user to pick in the official workbook.
function ms4Warnings(parsed) {
  const v = parsed.project?.ms4;
  if (doeeMs4(v)) return [];
  return [`'1. Site Drainage Areas' D4 left blank: PROJECT B5 "Sewer System (DOEE MS4 / CSS)" = "${v ?? ''}" is not ` +
    `on DOEE's list (${DOEE_MS4.join(', ')}) — choose one in the official workbook; DOEE's ` +
    `vehicular access volume, 50% retention and detention checks depend on it`];
}

// DOEE quirk: '2. BMP Data' O7 (the BMP's ½·0.95·P/12·N minimum-requirement
// volume) finds the BMP's SDA with VLOOKUP(C7,'1. Site Drainage Areas'!$D$5:$E$21,
// 2,FALSE): only SDA rows 9..21 (the first 13 SDAs) are in range, so under an
// MS4 sewer system a BMP in the 14th–17th SDA gets #N/A. Warn only, naming
// the BMP rows (tree rows included) that sit in those SDAs.
function sdaLookupRangeWarnings(parsed, ms4) {
  if (ms4 !== 'Tidal MS4' && ms4 !== 'Non-tidal MS4') return [];
  const late = new Set(_uniqueSdaRows(parsed).slice(VLOOKUP_SDA_ROWS, GR_SDA_ROWS).map(r => r.sdaId));
  const hit = _writtenBmpRows(parsed).filter(r => late.has(r.sdaId));
  if (!hit.length) return [];
  return [`General Retention '2. BMP Data' O7 looks up each BMP's SDA in ` +
    `'1. Site Drainage Areas'!$D$5:$E$21, which reaches only the first ${VLOOKUP_SDA_ROWS} SDAs (rows 9–21): ` +
    `under ${ms4} DOEE's minimum-requirement columns show #N/A for ${_nameList(hit, r => `${r.name} (${r.sdaId})`)} ` +
    `— DOEE calculator limitation, check those BMPs by hand`];
}

// BMP rows written to '2. BMP Data' whose SDA is past the 17 SDA rows of
// '1. Site Drainage Areas' (and so was not written there).
function droppedSdaBmpWarnings(parsed) {
  const dropped = new Set(_uniqueSdaRows(parsed).slice(GR_SDA_ROWS).map(r => r.sdaId));
  const hit = _writtenBmpRows(parsed).filter(r => dropped.has(r.sdaId));
  if (!hit.length) return [];
  return [`${_nameList(hit, r => `${r.name} (${r.sdaId})`)} still listed on '2. BMP Data' ` +
    `but get no SDA credit: their SDA was not written to '1. Site Drainage Areas'`];
}

// The '2. BMP Data' rows that fit the table (populate.mjs drops the rest).
function _writtenBmpRows(parsed) {
  return bmpRowsWithTreeRows(parsed).slice(0, GR_BMP_ROWS);
}

// Written rows the template routes (Train Check ✓) to a downstream BMP whose
// own row was dropped past the table's last row: [{ up, down }]. Names
// match case-insensitively, as the template's MATCH / SUMIFS do.
function _droppedDownstreamRoutes(parsed) {
  const lc = (v) => String(v ?? '').toLowerCase();
  const written = _writtenBmpRows(parsed).filter(r => !r.treeHost);
  const writtenNames = new Set(written.map(r => lc(r.name)));
  return written
    .filter(r => officialDownstreamId(r, parsed) != null && !writtenNames.has(lc(r.downstream)))
    .map(r => ({ up: r, down: (parsed.bmps ?? []).find(b => lc(b.name) === lc(r.downstream)) }));
}

function droppedDownstreamWarnings(parsed) {
  return _droppedDownstreamRoutes(parsed).map(({ up, down }) =>
    `${up.name}: Downstream BMP ${down?.name ?? up.downstream} is past the ${GR_BMP_ROWS} rows of ` +
    `General Retention '2. BMP Data' and was not written — col X left blank, so DOEE routes none of ` +
    `${up.name}'s leftover volume`);
}

// "a, b, c" — at most 10 names, then "… and N more".
function _nameList(rows, nameOf) {
  const names = rows.slice(0, 10).map(nameOf).join(', ');
  return rows.length > 10 ? `${names} … and ${rows.length - 10} more` : names;
}

// Strip "SDA-" prefix and return an integer.  "SDA-7" → 7, "7" → 7.
function _sdaInt(sdaId) {
  if (sdaId == null) return null;
  const m = /(\d+)/.exec(String(sdaId));
  return m ? Number(m[1]) : null;
}

// Compute the dropdown-friendly "BMP Group" string (matches 'BMP Types'!A).
// Fixture uses `type` ∈ {Bioretention, Permeable Pavement, Dry Swale, Planted Trees, Preserve Trees}
// and `subType` ∈ {Standard, Enhanced, Underdrained Enhanced, '—', ...}.
function _bmpGroup(bmp) {
  if (bmp.treeClass) return bmp.treeClass.generalRetention;
  const type = bmp.type;
  const sub = bmp.subType;
  if (!type) return null;
  if (type === 'Bioretention') {
    if (sub === 'Standard') return 'Bioretention - Standard';
    return 'Bioretention - Enhanced';
  }
  if (type === 'Permeable Pavement') {
    if (sub === 'Standard') return 'Permeable Pavement - Standard';
    if (sub === 'Underdrained Enhanced') return 'Permeable Pavement - Enhanced w/ Underdrain';
    return 'Permeable Pavement - Enhanced w/o Underdrain';
  }
  if (type === 'Dry Swale')             return 'Dry Swale';
  if (type === 'Wet Swale')             return 'Wet Swale';
  // 'BMP Types' C:D: Grass Channel 0.1, Grass Channel - Amended Soils 0.3
  // (SWMP-BMP Calc '3.9 O-1' E22). Sub-Type "—" is the not-amended channel.
  if (type === 'Grass Channel') {
    return sub === 'Amended Soils' ? 'Grass Channel - Amended Soils' : 'Grass Channel';
  }
  if (type === 'Filtering System')      return 'Filtering System';
  if (type === 'Infiltration')          return 'Infiltration';
  if (type === 'Green Roof')            return 'Green Roof';
  if (type === 'Rainwater Harvesting')  return 'Rainwater Harvesting';
  // 'BMP Types' A4:A7 by disconnection type. An unknown sub-type (no PARAMS
  // row, no template credit) gets no group, so DOEE's T stays blank too.
  if (type === 'Impervious Surface Disconnection') return DISC_GR_GROUP[sub] ?? null;
  // Tree rows carry exactly one tree class (bmpRowsWithTreeRows); a tree row
  // with no counts falls back to the small-tree group of its type.
  if (isTreeType(type)) {
    return type === 'Planted Trees' ? 'Tree Planting - Small Tree' : 'Tree Preservation - Small Tree';
  }
  return type;
}

// Col I "Number of trees (Only for Tree Planting and Preservation)": the
// row's one tree class count; a tree row with no counts → 0; other BMPs →
// blank (their trees are on their own tree rows).
function _bmpTreeCount(bmp) {
  if (bmp.treeClass) return bmp.treeClass.count;
  return isTreeType(bmp.type) ? 0 : null;
}

// Sum a parsed SDA field across all rows matching an sdaId + landUse list.
function _sumSdaByLandUse(sdas, sdaId, landUses, key) {
  const set = new Set(landUses);
  return sdas
    .filter(s => s.sdaId === sdaId && set.has(s.landUse))
    .reduce((n, s) => n + (s[key] || 0), 0);
}

// Sum a parsed CDA's postIn across rows matching cdaId + landUse list.
function _sumCdaByLandUse(cdas, cdaId, landUses) {
  if (!cdaId) return 0;
  const set = new Set(landUses);
  return cdas
    .filter(c => c.cdaId === cdaId && set.has(c.landUse))
    .reduce((n, c) => n + (c.postIn || 0), 0);
}


// Return the parsed SDAs reduced to one entry per unique sdaId, preserving
// first-seen order (important: SDA #1 → row 9, SDA #2 → row 10, …).
function _uniqueSdaRows(parsed) {
  const seen = new Set();
  const uniq = [];
  for (const s of parsed.sdas) {
    if (seen.has(s.sdaId)) continue;
    seen.add(s.sdaId);
    uniq.push(s);
  }
  // Stable sort by numeric sdaId so SDA-1 is always first, SDA-10 is after SDA-9.
  uniq.sort((a, b) => (_sdaInt(a.sdaId) ?? 0) - (_sdaInt(b.sdaId) ?? 0));
  return uniq;
}
