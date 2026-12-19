# Comp sheets for Green Roof and Infiltration (handoff item B3, backlog #2)

Branch: `feat/comp-sheets-gr-inf`. Each task ends with a commit **and a push**, so progress survives a session ending. Check `git log origin/main..origin/feat/comp-sheets-gr-inf` to see which tasks have landed.

## Goal

The comp sheets app gives a Green Roof or Infiltration BMP the same package as Bioretention, Dry Swale and Permeable Pavement:

- givens;
- retention lines with the DOEE equation, substituted values and the result;
- checks with verdicts;
- a print page;
- one live-formula xlsx per BMP.

Every number must equal what the engine (`calc.mjs` / `aggregate.mjs`) and the template give. **No new formulas:** reuse the engine's Green Roof and Infiltration Sv/Rv and the shared warning functions (`greenRoofWarnings`, `infiltrationWarnings`, and the CY/CZ message constants).

## Sources

**Green Roof:**
- SWMP '3.2' C35, Eq. 3.1: Sv = SA·(d·ŋ1 + DL·ŋ2)/12, then ×0.5 for "Intensive Irrigated".
- Template cols CI–CN; PARAMS_BMP2.

**Infiltration:**
- SWMP '3.8': C47 dmax, C49 Sv, for Trench and for Basin.
- Template cols CR–CW. Ksat defaults to the dominant-HSG value through `KSAT_SUBTYPES`, with a warning.

**Both:**
- The checks' rules are the template's CY (✗) and CZ (⚠) rules for the type, as the engine's warning functions give them.
- `comp_sheets` engine files stay byte-identical to `summary_calculator/src`. Edit them there, then run `bash scripts/sync-education-engines.sh`.

## Tasks

1. **Green Roof model:**
   - Add `gr: 'Green Roof'` to `COMP_KIND_BY_TYPE` / `KIND_LABEL` / `KIND_FILE` / `KIND_SPEC` in `comp-util.mjs`.
   - Add givens, retention and checks lines for it. Model the lines on how `pp` is done.
   - `listCompSheetBmps` must support it.
   - The print page renders, and `comp-bmp-types.test.mjs` is updated: Green Roof rows are no longer listed as unsupported.
   - Tests: the BmpTypes sample's green roofs give Sv/Rv equal to the engine's.
2. **Green Roof xlsx blank:**
   - Add a `"gr"` entry in `workbook/comp_sheets.py` (inputs / formulas / checks, named `in_`/`cs_`/`ck_<key>` to match the model keys).
   - Run `python -m workbook.comp_sheets` and pass `blank-sync.test.mjs`.
   - `fill-xlsx` writes it, and `comp_sheets/build.js` inlines it.
   - Check in real Excel (Excel MCP) that a filled blank's Sv equals the model's.
3. **Infiltration model:** as Task 1, with `inf: 'Infiltration'` covering the Trench and Basin sub-types.
4. **Infiltration xlsx blank:** as Task 2.
5. **Wrap-up:**
   - Full comp_sheets, summary and education suites, the Python tests for the blank, and Playwright for comp_sheets.
   - Update `docs/PROJECT_STATUS.md` (close #2 for these two types), README if it lists the types, and the handoff checklist B3.
   - The controller updates CLAUDE.md's comp_sheets line.
   - Open the PR, merge when CI is green, and confirm Pages.

## Conventions

- **TDD:** write the failing test first.
- **Commits:** plain language, with no AI references and no co-author or session lines.
- **Excel checks:** use the Excel MCP tools; close without saving.
- **Memory:** it is tight, so run heavy jobs one at a time.
