# BMP Comp Sheets App — Design

**Date:** 2026-12-08
**Status:** Approved design, pending implementation plan

## Goal

A fourth offline browser app, `comp_sheets/`. It reads a filled DOEE/EISA 438 template and produces an engineering **computation sheet (comp sheet)** for each Bioretention, Dry Swale (bioswale) and Permeable Pavement BMP, in two formats:

1. **Printable PDF set:** browser print of a paged HTML document. Each BMP starts on a new page with a title block and sheet numbering, like a hand comp package (see `docs/manual_guidance/EISA 438 sample comps.pdf`).
2. **Live Excel:** a ZIP with one `.xlsx` per BMP. Inputs are filled in and every result is a live cell formula a reviewer can audit and edit.

**Layout inspiration:** the official DOEE SWMP-BMP Calc sheets (`docs/doee_spreadsheet_calculators/2020 SWMP-BMP Calc Spreadsheet 11-30-2020.xlsm`, sheets `3.5 Permeable Pavement`, `3.6 Bioretention`, `3.9 O-2 Dry Swale`). They are a **Variable | Value | Units | Notes on use** table that steps from inputs through intermediates to Sv and Rv, with the DOEE limits in the Notes column.

## Non-goals

- Other BMP types (green roof, trees, wet swale, etc.). These are listed in the PDF index as "not covered by comp sheets" and get no sheet.
- Editing project inputs in the app. The workbook template stays the single place inputs are entered.
- Replacing the official DOEE submission spreadsheets. The populator still fills those. Comp sheets are supporting calculations.

## Sheet content (both formats, same order)

Each BMP's sheet has six sections. Every computed line shows **equation → numbers substituted → result → OK/NG** where a limit applies.

1. **Title block.** Project name, BMP ID, BMP type / sub-type, SDA and CDA, "Sheet N of M" (PDF), and blank By / Checked / Date fields.
2. **Givens.** A Variable | Value | Units | Notes table of the BMP's inputs, with the DOEE notes:
   - **Bio:** SA_top, SA_bot, d_mulch, d_media, d_choker, d_gravel, d_sump, d_pond, η_media, η_gravel, Ksat, underdrain.
   - **Swale:** adds L, w_s, inverts, check-dam H / spacing, slope, Swale Method.
   - **PP:** A_p, d_p, d_sump, η_r, Ksat, t_f.

   Blank inputs show "—" with a note, never a silent 0.
3. **Retention.**
   - CDA land cover table (natural / compacted / impervious / BMP) and the max credit `P = 1.7/12·(0·N + 0.25·C + 0.95·(I + BMP))`.
   - Upstream inflow `Q`, listing the upstream BMPs.
   - `R = P + Q`.
   - Storage Sv:
     - **PP:** Eq 3.4 `A_p·(d_p·η_r + Ksat·t_f)`.
     - **Bio:** Eq 3.5 with mulch and choker, plus SA_avg ponding.
     - **Swale:** Eq 3.23. When geometry is present, also the check-dam wedge derivation (S, N_cd, full or truncated branch, per-dam and total), with the method applied stated. In Actual mode, include the deviation note used by the summary deck.
   - Rv by sub-type:
     - **PP:** Standard 5·A_p/100; Enhanced Sv; Underdrained Enhanced is the sump rule.
     - **Bio:** Standard 0.6·Sv; Enhanced Sv.
     - **Swale:** 0.6·Sv.
   - Tree credit (outside the cap); Rv applied `= MIN(structural Rv, R) + trees`.
   - Volume remaining `U = MAX(R − structural applied, 0)` and the downstream BMP.
4. **Sizing and design checks.** Every check in BMP col AV for this BMP, plus the official DOEE checks:
   - **PP:** drawdown `t_d = d·η_r/Ksat ≤ 2 d` (d = d_sump for Underdrained Enhanced, else d_p), and d_gravel minimum.
   - **Bio**, official `3.6 Bioretention` C68–C73:
     - Ksat ≥ 0.1 ft/day.
     - `t_d = 3 d`.
     - Enhanced: `Sv_infiltrate = SA_bot·Ksat·t_d ≥ Sv`.
     - Enhanced with Underdrain: `d_sump ≤ Ksat·t_d/0.4`.
     - "Drains within 72 hours" / "Exceeds 72 hours".
   - **All types:**
     - ponding 0.25–1.5 ft (bio/swale);
     - freeboard (bio; swale per end);
     - SA/CDA ratio and footprint checks;
     - shared-CDA and treatment-train checks.
5. **Detention.** The CDA's 2-yr and 15-yr rows from DOEE_DETENTION_BMP: post-development Q, the BMP's storage, adjusted Q, adjusted CN, required vs provided. The same functions as `detentionBmpAdjustedQ` / `detentionBmpAdjustedCn` / `detentionBmpRequired`.
6. **EISA 438.** This BMP's storage credited in the EISA check and its share of the site's infiltrated volume, using the same source the EISA sheets use (BMP Rv applied, col AS).

## Architecture

```
comp_sheets/
  build.js                 single-file offline dist (pattern of summary_calculator/build.js)
  comp-sheets.html         built dist
  comp-sheets-dev.html     dev page (ES modules)
  src/
    parse.mjs, calc.mjs, aggregate.mjs   third byte-identical engine copy
    comp-model.mjs         parsed project + one BMP → ordered sections/lines (pure data)
    render-print.mjs       comp model → paged print HTML
    fill-xlsx.mjs          comp model / parsed BMP → filled comp-sheet .xlsx (surgical XML, populator-style)
    ui.mjs                 load workbook, BMP checklist, "Print / Save PDF", "Download Excel ZIP"
  blanks/
    comp-bioretention.xlsx, comp-dry-swale.xlsx, comp-permeable-pavement.xlsx
  tests/                   node --test unit tests + Playwright smoke
workbook/comp_sheets.py    Python/openpyxl builder for the three blanks (python -m workbook.comp_sheets)
```

- **Engine sync.** `scripts/sync-education-engines.sh` and `education/tests/engine-parity.test.mjs` are extended to the third copy. All three engine copies stay byte-identical.
- **comp-model.mjs** is the single source of each sheet's lines: `{section, label, symbol, equation, substituted, value, units, note, check: 'OK'|'NG'|null}`. The print renderer and the tests consume it. The Excel blanks lay out the same lines as cell formulas.
- **Excel blanks.** One sheet per blank: a title block, then a Variable | Value | Units | Notes table per section.
  - Input cells are styled as inputs; every result is a formula (no hard-coded results).
  - Detention / EISA values that depend on the whole project (other BMPs, routing, site totals) are written as **input values with a source note**, e.g. "Q upstream — from project BMP sheet col CE". Recomputing those would need the whole project.
  - Excel 2010/2016-compatible formulas.
- **fill-xlsx.mjs** reuses the populator's surgical-XML approach and the JSZip/SheetJS libs, writing values into the input cells only. The ZIP is named per project; files are named `<BMP-ID>_<type>.xlsx`.
- **render-print.mjs** produces letter-size pages with `@page` CSS: page breaks per BMP, running header (project / BMP ID) and footer ("Sheet N of M", project name). Math is plain text / HTML (no external libs; works offline).
- **GitHub Pages.** `.github/workflows/pages.yml` builds the dist and links it from the landing page. A CI workflow `comp-sheets.yml` runs the unit tests and the smoke test.

## Template fix bundled with this work

The template's BMP Sizing Check (col AV) lacks the official bioretention 72-hour checks: Ksat ≥ 0.1 ft/day, Sv_infiltrate ≥ Sv for Enhanced, d_sump ≤ Ksat·3/0.4 for Enhanced with Underdrain. Add them to AV, or to a sibling check column if AV would exceed 8192 characters, matching official `3.6 Bioretention` C68–C73. Add the same to the summary deck's checks. Regenerate the samples. Any sample BMP that newly fails must be fixed to realistic passing inputs and listed.

## Error handling

- **No supported BMPs:** the app says so and lists what it found.
- **Missing inputs:** "—" plus a note in the PDF; the Excel input cell is left blank and the results show the official sheet's "Select Type"-style messages, not errors.
- **Old 66-column / pre-81-column workbooks:** parse as the other apps do. Sections whose inputs don't exist in old workbooks show "not available in this workbook version".
- **Excel blank missing from the build:** build fails.

## Testing

- **Unit, comp-model:** one test per section per type, with hand-checked values:
  - TwoMethods bio: Sv 234.375, R 423.9375, U 189.5625.
  - TwoMethods swale DOEE: Sv 893.36, R 458.729, applied 458.729.
  - TwoMethods swale Actual: wedge 256, Sv 589.36.
  - A PP from MinnesotaAve or Trail.
- **Parity:** for every supported BMP in all three root samples, comp-model Sv / Rv / R / Rv applied / U equal the engine values, which already match Excel.
- **Excel:** a Python test builds the blanks and checks the formulas exist, inputs are unlocked, and formulas stay within limits. After filling a sample BMP, recalculate in real Excel (manual/MCP step during implementation) and compare with comp-model values.
- **Print HTML:** tests check page structure (one title block per BMP, sheet numbering, no "NaN" / "undefined").
- **Playwright smoke:** load the MinnesotaAve sample, check the BMP list, trigger the print view (assert pages), download the ZIP (assert one entry per supported BMP).
- **Regression:** the existing Python and app suites and both validators pass.

## Open decisions (resolved)

- Output: both PDF and live Excel (user, 2026-12-08).
- Scope: Retention, Sizing & checks, Detention, EISA 438 (user, 2026-12-08).
- Layout: modelled on the DOEE/DDOT official spreadsheets (user, 2026-12-08).
- Template 72-hour bio check: include (user, 2026-12-08).
