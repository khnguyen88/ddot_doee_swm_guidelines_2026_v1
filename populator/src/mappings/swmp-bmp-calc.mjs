// src/mappings/swmp-bmp-calc.mjs
// Mapping for DOEE "SWMP-BMP Calc Spreadsheet". The official blank is an .xlsm;
// xlsx-surgical.mjs strips its VBA ("Clear Data" buttons only) and the outputs
// are plain .xlsx so enterprise endpoint protection does not block them.
//
// Each parsed BMP of a supported type (Permeable Pavement, Bioretention,
// Dry Swale, Wet Swale, Grass Channel, Impervious Surface Disconnection,
// Green Roof, Infiltration, Planted Trees, Preserve Trees)
// produces its own output file
// via the orchestrator's fanOut path — one SWMP-BMP Calc .xlsx per BMP.
// Each output has only its one BMP's cells populated on its one type-
// specific sheet; other sheets stay in the blank state.
//
// Blank layout investigated against populator/blanks/swmp-bmp-calc.xlsm with
// openpyxl (keep_vba=True, data_only=False):
//
//   Sheet "3.5 Permeable Pavement" (input block rows 55–68):
//     C56 = Design Type dropdown  ("Enhanced" | "Underdrained Enhanced" | "Standard")
//     C57 = Ap / SA (ft²)
//     C58 = dp / d_reservoir (ft)  [also serves as underdrained total depth]
//     C59 = dsump (ft)  [Underdrained Enhanced only, written when > 0]
//     C60 = ŋr (porosity, default 0.4 — we do not overwrite; blank has it)
//     C61 = Ksat (ft/day) — typed Ksat, else the template's HSG default;
//           written only when > 0 (otherwise the official cell is untouched)
//     C62 = tf (0.083 d, fixed)
//     Official Sv C65 = C57·(C58·C60 + C61·C62); for Standard the official
//     Rv C67 = 5·C57/100 and drawdown C63 reads "Not Applicable"
//
//   Sheet "3.6 Bioretention" (input block rows 56–75):
//     C57 = Type dropdown  ("Enhanced" | "Enhanced with Underdrain" | "Standard")
//     C58 = SAtop (ft²)
//     C59 = SAbottom (ft²)
//     C61 = dmedia (ft)   = d_topsoil + d_media   (DOEE dmedia includes mulch/topsoil)
//     C63 = dgravel (ft)  = d_choker + d_gravel − d_sump
//     C64 = dsump (ft)    = d_sump (gravel below the underdrain)
//       — split only for 'Enhanced w/ Underdrain' with Underdrain = Y;
//         otherwise C63 = d_choker + d_gravel and C64 = 0.
//     C66 = dponding (ft)
//     C68 = Ksat (ft/day) — as for PP; written only when > 0. An HSG default
//           (not a typed value) in C61 / C68 adds a warning to replace it
//           with the field-measured Ksat. Text in the template's Ksat cell
//           (PP col I / Bio col AB): no practice cells and a warning.
//     (C60/C62/C65 are formula or default cells; not overwritten)
//     Official Sv C67 = C59·(C61·0.25 + (C63 + C64)·0.4) + C60·C66
//       = SAbot·((d_topsoil + d_media)·0.25 + (d_choker + d_gravel)·0.4) + SAavg·d_pond
//
//   Sheet "3.9 O-2 Dry Swale" (input block rows 28–39):
//     C29 = SAtop (ft²)
//     C30 = SAbottom (ft²)
//     C32 = dmedia (ft)   = d_topsoil + d_media
//     C34 = dgravel (ft)  = d_choker + d_gravel
//     C36 = dponding (ft)
//     (No sub-type dropdown on this sheet)
//     Official Sv C37 = C30·(C32·0.25 + C34·0.4) + C31·C36 (DOEE Eq. 3.23).
//     A swale with Swale Method = Actual gets a warning: the compliance Sv
//     (bmp-sv.mjs) uses the check-dam wedge instead of SAavg·d_pond.
//
//   Sheet "3.14 Tree Planting Preservation" (input block rows 36–43) —
//   written for tree rows AND for any other BMP row with tree counts (in that
//   BMP's own file, alongside its practice sheet):
//     C37 = T-1 SMALL  → planted small trees
//     C38 = T-1 LARGE  → planted large trees
//     C39 = T-2 SMALL  → preserved small trees
//     C40 = T-2 LARGE  → preserved large trees
//     C41 = T-2 SPECIAL → preserved special trees
//     C42 = T-2 HERITAGE → preserved heritage trees
//     C43 is a SUM formula — not written.
//
//   3.9 O-3 Wet Swale (row 20):
//     C20 = permanent pool Spool (BMP col AE), D20 = 24-hr ED (BMP col AF).
//     E/F/G are formulas (Sv = C + D, Rv = 0.1·Sv) — not written.
//
//   3.9 O-1 Grass Channel (row 22, the first of five channel rows):
//     C22 = Amended? ("Yes" for Sub-Type "Amended Soils", else "No"),
//     D22 = Sv, the design-storm volume (BMP col CX). E22 = IF(C22="Yes",
//     D22*0.3, D22*0.1) and F22 (gal) are formulas — not written. A channel
//     whose Sub-Type has no PARAMS row (template Sv = 0, no credit) gets no
//     file, only the "not in PARAMS" warning; a blank Sv gets no file and a
//     warning.
//
//   3.4 Impervious Surface Discon. (rows 26-29, one per disconnection type):
//     C26 D-1 (A/B) / C27 D-1 (C/D) / C28 D-2 / C29 D-3 = SAp (BMP col CP).
//     D = rate·C/100 (4 / 2 / 6 / 4) and E (gal) are formulas — not written.
//     An unknown Sub-Type (no PARAMS row) gets no file; a blank SAp gets no
//     file and a warning.
//
//   3.2 Green Roof (input block rows 28-37):
//     C29 = SA (BMP col CI), C30 = media depth d in inches (CJ),
//     C31 = ŋ1 (CK; DOEE's 0.10 default when the template default is in place),
//     C32 = DL in inches (CL; 0 when blank, as the sheet's note says for a
//     drainage layer combined with the media), C33 = ŋ2 (CM; default 0.0),
//     C34 = Irrigation, from the list in I4:I5: "Irrigated" for Sub-Type
//     "Intensive Irrigated", else "Non-irrigated". C35 Sv / C36 Rv / C37 are
//     formulas — not written. A blank SA or d, or a ŋ1 / ŋ2 that is not a
//     number, gets no file and a warning;
//     an unknown Sub-Type gets no file. MWR defaults used → an informational
//     warning to replace them with the tested values.
//
//   3.8 Infiltration (input block rows 39-51):
//     C40 = SA (BMP col CR), C41 = ηr (CU; the PARAMS 0.40 when the template
//     default is in place; not written for a basin whose ηr is not a number,
//     as C47 / C49 do not use it there), C42 = d in feet (CS), C43 = Ksat
//     (CT, typed, else the HSG default; written whenever it is a number, a
//     negative or 0 too, so the sheet computes what the template does; with
//     the default-Ksat warning as for PP / Bio), C46 = Type "Trench" / "Basin".
//     C44 tf (0.083) / C45 td (3) keep the blank's values; C47 dmax, C48
//     range, C49 Sv, C50 Rv are formulas. A blank SA or d, a Ksat / trench
//     ηr that is not a number, or a trench ηr ≤ 0 (C47 #DIV/0!) gets no
//     file and a warning; an unknown Sub-Type gets no file. A trench ηr
//     above 1 (likely a percentage) is written, with the template's ⚠.
//
// NOT populated:
//   3.3  Rainwater Harvesting — the official sheet has no inputs; its Sv
//        comes from DOEE's separate RWH calculator (rainwater-harvesting.mjs),
//        so an RWH BMP gets no file here (a tree count on its row still
//        gives it a tree-sheet file).
// NOT populated — the template's BMP sheet has no type or inputs for these:
//   3.10, 3.11  SW Ponds + Wetlands
//
// Sub-type normalization (fixture subType → blank dropdown string):
//   Permeable Pavement:
//     "Enhanced"            → "Enhanced"
//     "Underdrained Enhanced" → "Underdrained Enhanced"
//     "Standard"            → "Standard"
//   Bioretention:
//     "Enhanced"            → "Enhanced"
//     "Enhanced w/ Underdrain" or "Enhanced with Underdrain" → "Enhanced with Underdrain"
//     "Standard"            → "Standard"

import {
  ksatFor, bmpParamWarnings, defaultKsatWarning, bmpSv, BMP_TYPE_SPECS, DISC_SWMP_ROW, discReceivingArea,
  greenRoofInputs, greenRoofMwrWarning, GR_IRRIGATED_SUBTYPE, infiltrationInputs, INF_BASIN_SUBTYPE, INF_TRENCH_SUBTYPE,
  INF_ETA_PCT, ksatInvalid,
} from './bmp-sv.mjs';
import { treeClassesOf } from './tree-rows.mjs';
import { fanOutNamer } from './fan-out.mjs';

const TREE_SHEET = '3.14 Tree Planting Preservation';

export const target = {
  id: 'swmp-bmp-calc',
  filename: 'SWMP-BMP Calc Spreadsheet.xlsx',
  blankVersion: '2020-11-25',
  // The official blank is an .xlsm. With options.xlsm the orchestrator also
  // emits a macro-free .xlsm copy of each output (same cells; VBA still
  // stripped). Default output stays .xlsx.
  xlsmCopy: true,
  // Only assert the sheets present in the Minnesota Ave BMP set (PP, Bio, Trees).
  // 3.9 O-2 Dry Swale exists in the blank but no Dry Swale BMPs are in the fixture.
  signatureSheets: [
    '3.5 Permeable Pavement',
    '3.6 Bioretention',
    '3.14 Tree Planting Preservation',
  ],

  // Skip this mapping entirely if the parsed template has no BMPs of any
  // supported type. Without this, the fan-out would return an empty array,
  // the single-output path would run instead, and the user would see a
  // pristine blank SWMP-BMP Calc download with no indication that nothing
  // was populated.
  skipIf(parsed) {
    // Supported types: those with a SWMP-BMP Calc sheet in BMP_TYPE_SPECS.
    const anySupported = (parsed.bmps ?? [])
      .some(b => BMP_TYPE_SPECS[b.type]?.swmpSheet || treeClassesOf(b).length > 0);
    if (!anySupported) {
      return 'no supported-type BMPs in template';
    }
    return null;
  },

  // build(parsed) generates fanOut entries dynamically — one per BMP.
  // The orchestrator detects fanOut[] and emits N outputs from one blank.
  build(parsed, _options) {
    const warnings = [...bmpParamWarnings(parsed)];
    const fanOut = [];
    const fileFor = fanOutNamer('SWMP-BMP Calc Spreadsheet');

    for (const bmp of (parsed.bmps ?? [])) {
      const sheet = BMP_TYPE_SPECS[bmp.type]?.swmpSheet;
      const treeClasses = treeClassesOf(bmp);
      if (!sheet && treeClasses.length === 0) continue;

      const cells = [];
      // Text in a PP / Bio Ksat cell: the official C61 / C68 would hold text
      // (Sv #VALUE!), so no practice cells; tree counts still get a file.
      const badKsat = ksatInvalid(bmp);
      if (badKsat != null) {
        warnings.push(`${bmp.name}: Ksat (BMP col ${bmp.type === 'Bioretention' ? 'AB' : 'I'}) is not a number ` +
          `(“${badKsat}”) — no SWMP-BMP Calc file.`);
      } else if (bmp.type === 'Permeable Pavement') {
        if (!bmp.pp) { warnings.push(`${bmp.name}: missing pp sub-object; skipped.`); continue; }
        const pp = bmp.pp;
        const ppType = _ppSubType(bmp.subType);
        cells.push(
          { sheet, ref: 'C56', value: ppType },
          { sheet, ref: 'C57', value: pp.sa },
          { sheet, ref: 'C58', value: pp.dReservoir },
        );
        if (ppType === 'Underdrained Enhanced' && pp.dSump > 0) {
          cells.push({ sheet, ref: 'C59', value: pp.dSump });
        }
        // C60 is ŋr (0.4) on the official sheet — never written. Ksat is C61.
        const ppKsat = ksatFor(bmp, parsed);
        if (ppKsat > 0) cells.push({ sheet, ref: 'C61', value: ppKsat });
        const ppKsatWarn = defaultKsatWarning(bmp, parsed);
        if (ppKsatWarn) warnings.push(ppKsatWarn);
      } else if (bmp.type === 'Bioretention') {
        if (!bmp.bio) { warnings.push(`${bmp.name}: missing bio sub-object; skipped.`); continue; }
        const b = bmp.bio;
        // DOEE dmedia includes the mulch/topsoil layer; dgravel includes the
        // choker stone. The sheet adds dsump to dgravel (C63 + C64). Only an
        // Enhanced w/ Underdrain cell with an underdrain has a sump below the
        // pipe: C63 carries the stone above it, C64 the sump. Otherwise all
        // stone goes in C63 and C64 = 0 (official Sv C67 is the same either way).
        const split = _bioSubType(bmp.subType) === 'Enhanced with Underdrain' && b.underdrain === 'Y';
        const dSump = split ? _n(b.dSump) : 0;
        cells.push(
          { sheet, ref: 'C57', value: _bioSubType(bmp.subType) },
          { sheet, ref: 'C58', value: b.saTop },
          { sheet, ref: 'C59', value: b.saBot },
          { sheet, ref: 'C61', value: _depth(_n(b.dTopsoil) + _n(b.dMedia)) },
          { sheet, ref: 'C63', value: _depth(_n(b.dChoker) + _n(b.dGravel) - dSump) },
          { sheet, ref: 'C64', value: dSump },
          { sheet, ref: 'C66', value: b.dPond },
        );
        const bioKsat = ksatFor(bmp, parsed);
        if (bioKsat > 0) cells.push({ sheet, ref: 'C68', value: bioKsat });
        const bioKsatWarn = defaultKsatWarning(bmp, parsed);
        if (bioKsatWarn) warnings.push(bioKsatWarn);
      } else if (bmp.type === 'Dry Swale') {
        if (!bmp.swale) { warnings.push(`${bmp.name}: missing swale sub-object; skipped.`); continue; }
        const s = bmp.swale;
        cells.push(
          { sheet, ref: 'C29', value: s.saTop },
          { sheet, ref: 'C30', value: s.saBot },
          { sheet, ref: 'C32', value: _depth(_n(s.dTopsoil) + _n(s.dMedia)) },
          { sheet, ref: 'C34', value: _depth(_n(s.dChoker) + _n(s.dGravel)) },
          { sheet, ref: 'C36', value: s.dPond },
        );
        if (s.method === 'Actual') {
          warnings.push(
            `${bmp.name}: Swale Method = Actual (check-dam wedge ponding). The official ` +
            `SWMP-BMP Calc computes DOEE Eq. 3.23 (SAavg × d_pond); its Sv will differ ` +
            `from the value written to General Retention / SWDB.`);
        }
      } else if (bmp.type === 'Wet Swale') {
        if (!bmp.wetSwale) { warnings.push(`${bmp.name}: missing wetSwale sub-object; skipped.`); continue; }
        // Official row 20: C = permanent pool Spool, D = 24-hr extended
        // detention; the sheet computes Sv = C + D and Rv = 0.1·Sv.
        cells.push(
          { sheet, ref: 'C20', value: bmp.wetSwale.poolVol },
          { sheet, ref: 'D20', value: bmp.wetSwale.edVol },
        );
      } else if (bmp.type === 'Grass Channel') {
        if (!bmp.grassChannel) { warnings.push(`${bmp.name}: missing grassChannel sub-object; skipped.`); continue; }
        // No PARAMS row for the Sub-Type: the template gives no Sv / credit
        // (bmpParamWarnings already says so), so no official file either.
        // A blank Sv (template "✗ GC Sv missing"): no file, as a blank SAp.
        const gcSv = bmpSv(bmp, parsed);
        const svEntered = typeof bmp.grassChannel.sv === 'number' && Number.isFinite(bmp.grassChannel.sv);
        if (gcSv != null && !svEntered) {
          warnings.push(`${bmp.name}: GC Sv (BMP col CX) blank — no SWMP-BMP Calc file.`);
        } else if (gcSv != null) {
          cells.push(
            { sheet, ref: 'C22', value: bmp.subType === 'Amended Soils' ? 'Yes' : 'No' },
            { sheet, ref: 'D22', value: gcSv },
          );
        }
      } else if (bmp.type === 'Impervious Surface Disconnection') {
        if (!bmp.disc) { warnings.push(`${bmp.name}: missing disc sub-object; skipped.`); continue; }
        // One row per disconnection type (C26..C29 = SAp; D = rate·C/100 is
        // a formula). Unknown sub-type (no PARAMS row, no template credit)
        // or a blank SAp: no file.
        const row = DISC_SWMP_ROW[bmp.subType];
        if (row && bmpSv(bmp, parsed) != null) {
          const sap = discReceivingArea(bmp);
          if (sap == null) warnings.push(`${bmp.name}: SAp (BMP col CP) blank — no SWMP-BMP Calc file.`);
          else cells.push({ sheet, ref: `C${row}`, value: sap });
        }
      } else if (bmp.type === 'Green Roof') {
        if (!bmp.greenRoof) { warnings.push(`${bmp.name}: missing greenRoof sub-object; skipped.`); continue; }
        // Unknown sub-type (no PARAMS row, no template credit): no file.
        if (bmpSv(bmp, parsed) != null) {
          const g = greenRoofInputs(bmp);
          if (g.sa == null) {
            warnings.push(`${bmp.name}: SA (BMP col CI) blank — no SWMP-BMP Calc file.`);
          } else if (g.d == null) {
            warnings.push(`${bmp.name}: media depth d (BMP col CJ) blank — no SWMP-BMP Calc file.`);
          } else if (g.eta1Invalid != null) {
            warnings.push(`${bmp.name}: ŋ1 (BMP col CK) is not a number (“${g.eta1Invalid}”) — no SWMP-BMP Calc file.`);
          } else if (g.eta2Invalid != null) {
            warnings.push(`${bmp.name}: ŋ2 (BMP col CM) is not a number (“${g.eta2Invalid}”) — no SWMP-BMP Calc file.`);
          } else {
            cells.push(
              { sheet, ref: 'C29', value: g.sa },
              { sheet, ref: 'C30', value: g.d },
              { sheet, ref: 'C31', value: g.eta1 },
              { sheet, ref: 'C32', value: g.dl },
              { sheet, ref: 'C33', value: g.eta2 },
              { sheet, ref: 'C34', value: bmp.subType === GR_IRRIGATED_SUBTYPE ? 'Irrigated' : 'Non-irrigated' },
            );
            const mwr = greenRoofMwrWarning(bmp);
            if (mwr) warnings.push(mwr);
          }
        }
      } else if (bmp.type === 'Infiltration') {
        if (!bmp.infiltration) { warnings.push(`${bmp.name}: missing infiltration sub-object; skipped.`); continue; }
        // Unknown sub-type (no PARAMS row, no template credit): no file.
        if (bmpSv(bmp, parsed) != null) {
          const i = infiltrationInputs(bmp, parsed);
          const basin = bmp.subType === INF_BASIN_SUBTYPE;
          if (i.sa == null) {
            warnings.push(`${bmp.name}: SA (BMP col CR) blank — no SWMP-BMP Calc file.`);
          } else if (i.d == null) {
            warnings.push(`${bmp.name}: depth d (BMP col CS) blank — no SWMP-BMP Calc file.`);
          } else if (i.ksatInvalid != null) {
            warnings.push(`${bmp.name}: Ksat (BMP col CT) is not a number (“${i.ksatInvalid}”) — no SWMP-BMP Calc file.`);
          } else if (!basin && i.etaRInvalid != null) {
            warnings.push(`${bmp.name}: ηr (BMP col CU) is not a number (“${i.etaRInvalid}”) — no SWMP-BMP Calc file.`);
          } else if (!basin && !(i.etaR > 0)) {
            warnings.push(`${bmp.name}: ηr (BMP col CU) is 0 or less; the official C47 / C48 would show #DIV/0! — no SWMP-BMP Calc file.`);
          } else {
            cells.push({ sheet, ref: 'C40', value: i.sa });
            if (i.etaRInvalid == null) cells.push({ sheet, ref: 'C41', value: i.etaR });
            cells.push({ sheet, ref: 'C42', value: i.d });
            if (Number.isFinite(i.ksat)) cells.push({ sheet, ref: 'C43', value: i.ksat });
            cells.push({ sheet, ref: 'C46', value: basin ? INF_BASIN_SUBTYPE : INF_TRENCH_SUBTYPE });
            if (!basin && i.etaR > 1) {
              warnings.push(`${bmp.name}: ${INF_ETA_PCT} — ηr (BMP col CU) = ${i.etaR} looks like a ` +
                'percentage; enter the porosity as a decimal (0.40, ‘3.8’ C41).');
            }
            const kw = defaultKsatWarning(bmp, parsed);
            if (kw) warnings.push(kw);
          }
        }
      } else if (bmp.type === 'Planted Trees' || bmp.type === 'Preserve Trees') {
        if (!bmp.trees) { warnings.push(`${bmp.name}: missing trees sub-object; skipped.`); continue; }
      }
      // Tree counts on ANY BMP row (the template adds the col AN tree credit
      // to every row's Rv): written to this BMP's own file on the tree sheet,
      // next to its practice sheet.
      for (const c of treeClasses) {
        cells.push({ sheet: TREE_SHEET, ref: c.calcRef, value: c.count });
      }

      if (cells.length === 0) continue;

      fanOut.push({ filename: fileFor(bmp.name), bmpName: bmp.name, cells });
    }

    return { staticCells: [], tables: [], warnings, fanOut };
  },
};

// -------- Sub-type normalization helpers --------

// Map fixture subType string to the 3.5 Permeable Pavement Design Type dropdown.
function _ppSubType(subType) {
  if (!subType) return null;
  const s = String(subType);
  if (s === 'Standard') return 'Standard';
  if (s === 'Underdrained Enhanced') return 'Underdrained Enhanced';
  // "Enhanced" and any unrecognized value → plain "Enhanced"
  return 'Enhanced';
}

// Map fixture subType string to the 3.6 Bioretention Type dropdown.
function _bioSubType(subType) {
  if (!subType) return null;
  const s = String(subType);
  if (s === 'Standard') return 'Standard';
  if (s === 'Enhanced with Underdrain' || s === 'Enhanced w/ Underdrain') {
    return 'Enhanced with Underdrain';
  }
  // "Enhanced" and any unrecognized value → plain "Enhanced"
  return 'Enhanced';
}

// Numeric input or 0.
function _n(v) {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

// Summed depths (ft) rounded to 1e-9 so float noise (0.167 + 2) is not
// written into the official sheet.
function _depth(v) {
  return Math.round(v * 1e9) / 1e9;
}
