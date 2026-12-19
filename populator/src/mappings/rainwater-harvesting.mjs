// src/mappings/rainwater-harvesting.mjs
// Mapping for DOEE "Rainwater Harvesting Storage Volume Calculator" (v3.1, May 7, 2026).
//
// Blank layout investigated against populator/blanks/rainwater-harvesting.xlsx
// with openpyxl (data_only=False):
//
//   Sheets: Instructions, Input, Storage Volume Results (in ft3),
//           Storage Volume Results (in gal), JC, TS, TS Monthly,
//           P" storm, Rainfall data_1999 to 3-2019.
//
//   Sheet "Input":
//     A1 = static title (baked into the blank — not a user field)
//     L4 = Storm Event (inches) — pre-filled to 1.7 (yellow input cell)
//     L7 = Impervious cover in CDA (SF) — green user-entry cell
//     L9 = Compacted cover in CDA (SF) — green user-entry cell
//     L11 = Total CDA = L7 + L9 (formula)
//     L15 = Retention Volume from upstream BMP(s) (CF)
//     L17 = Overflow Volume from 1.7" storm from upstream BMP(s) (CF)
//   The calculator weights L7 by 0.95 and L9 by 0.25 ('TS'!C9, 'P" storm'!Q17).
//
//   Result: 'Storage Volume Results (in ft3)' row 20 "Daily Average Available
//   Storage Volume, Sv (cubic feet)", one column per cistern size (row 7,
//   gal). Guidebook §3.3.4: that Sv goes in General Retention S — the
//   template's BMP col CO.
//
// Behavior:
//   - skipIf: no BMP of type "Rainwater Harvesting" → skipped, no output.
//   - build: one calculator per RWH BMP (fan-out, named after the BMP as the
//     SWMP-BMP Calc files are), filling only the drainage-area inputs from
//     the BMP's CDA on CDA_Proposed, with the same land-cover split General
//     Retention '2. BMP Data' J–N uses:
//       L7 = impervious (vehicular + non-vehicular) + BMP cover — DOEE's
//            P = 1.7/12·(0·J + 0.25·K + 0.95·(L + M)) weights both 0.95;
//       L9 = compacted cover (K, 0.25).
//     Natural cover (J, weight 0) has no calculator input. L4 keeps its 1.7"
//     default; L15 / L17 (upstream BMPs) and every demand / cistern input
//     are site-specific and left for the designer.

import { fanOutNamer } from './fan-out.mjs';

// Calculator input cell → the CDA_Proposed land uses summed into it.
const INPUT_LAND_USES = {
  L7: ['Impervious Vehicular', 'Impervious Non-Vehicular', 'BMP'],
  L9: ['Compacted (Open Space)'],
};

const SHEET = 'Input';
const BASE = 'Rainwater Harvesting Storage Volume Calculator';

function _cdaSf(cdas, cdaId, landUses) {
  const set = new Set(landUses);
  return (cdas ?? [])
    .filter(c => c.cdaId === cdaId && set.has(c.landUse))
    .reduce((n, c) => n + (c.postIn || 0), 0);
}

export const target = {
  id: 'rainwater-harvesting',
  filename: `${BASE}.xlsx`,
  blankVersion: '2026-05-07',
  signatureSheets: ['Input'],

  // Skip this target entirely when no Rainwater Harvesting BMP is present.
  skipIf(parsed) {
    const hasRwh = (parsed.bmps ?? []).some(b => b.type === 'Rainwater Harvesting');
    return hasRwh ? null : 'No Rainwater Harvesting BMPs in template.';
  },

  build(parsed) {
    const warnings = [];
    const fanOut = [];
    const fileFor = fanOutNamer(BASE);
    for (const bmp of (parsed.bmps ?? [])) {
      if (bmp.type !== 'Rainwater Harvesting') continue;
      const cells = [];
      if (bmp.cdaId) {
        for (const [ref, uses] of Object.entries(INPUT_LAND_USES)) {
          cells.push({ sheet: SHEET, ref, value: _cdaSf(parsed.cdas, bmp.cdaId, uses) });
        }
        // An unlisted CDA, or one with natural cover only: the calculator's
        // total CDA L11 = 0 and its runoff coefficient TS!C9 divides by it.
        if (cells.every(c => c.value === 0)) {
          warnings.push(`${bmp.name}: CDA ${bmp.cdaId} has no impervious/compacted cover on CDA_Proposed — ` +
            'RWH calculator Input L7 / L9 are 0 (TS!C9 will show #DIV/0!).');
        }
      } else {
        warnings.push(`${bmp.name}: no CDA — Rainwater Harvesting calculator Input L7 / L9 left blank.`);
      }
      fanOut.push({ filename: fileFor(bmp.name), bmpName: bmp.name, cells });
    }
    return { staticCells: [], tables: [], warnings, fanOut };
  },

  staticCells: [],
  tables: [],
  derivations: {},
};
