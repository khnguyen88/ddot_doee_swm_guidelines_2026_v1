# Project status

**Status (2026-12-17):** v1 is the active version. A v2 rewrite is on hold; the open items below are the v1 backlog.

## What the project delivers

| Artifact | What it is |
|---|---|
| `SW_Required_Provided_DOEE_EISA438.xlsx` | Blank project template (Python/openpyxl generator in `workbook/`) |
| `..._SAMPLE_MinnesotaAve / _Trail / _TwoMethods.xlsx` | Filled, anonymous sample projects (the only copy of app test data) |
| Summary Calculator | Filled template → print-ready DOEE submission deck |
| Populator | Filled template → the five official DOEE/DDOT submission workbooks (macro-free `.xlsx`) |
| Education | Four-block walkthrough of every calculation, EISA 438 in all three methods |
| Comp Sheets | Per-BMP computation sheets (print + live-formula Excel) for Bioretention, Dry Swale, Permeable Pavement |
| `docs/`, `summary/` | Source regulations, guidebooks, DOEE training decks and our digests |

## Verification (2026-12-17)

- **Test suites:** Python 382 passed, 15 skipped; Summary 248 unit + 4 smoke; Populator 139 + 2; Education 119 + 5; Comp Sheets 63 + 4. The formula-shape and DOEE-parity validators pass.
- **Real Excel:** 19 filled comp sheets recalculated in desktop Excel matched the JS model on all 796 named cells and all 19 template Sizing Check (BMP col AV) texts. Reproduce with `node comp_sheets/tools/export-filled.mjs <dir>`.
- **Enterprise-safe files:** the template, samples, comp blanks and every populator output contain no VBA, XLM, ActiveX, external links or data connections (`tests/test_no_macros.py`, `populator/tests/macro-free.test.mjs`, `populator/tests/dist-macro-free.test.mjs`). There has been no Defender scan yet: the dev machine runs another antivirus.

## Open items (v1 backlog)

1. **Summary deck EISA pages** credit BMP col AS. For underdrain rows the template's EISA sheets credit col AT (d_sump·η_gravel·SA_bot). The comp sheets follow the template; the deck does not.
2. **Populator / SWMP-BMP Calc:** the Green Roof, Rainwater Harvesting, Impervious Disconnection, Infiltration, Grass Channel and Wet Swale sheets are not filled.
3. **Comp sheets** cover only Bioretention, Dry Swale and Permeable Pavement. Permeable Pavement "Standard" has no template PARAMS row, so it gets no credit.
4. **Skipped test** `tests/test_bmp.py::test_sda_compliance_summary_block`: the SDA compliance summary block rebuild was deferred.
5. **The SWMP-BMP Calc output is `.xlsx`; the official file is `.xlsm`.** Its VBA (only "Clear Data" buttons) is stripped so endpoint protection does not block it. Confirm DOEE accepts `.xlsx` submissions.
6. **Cross-validation (future work):** fill the official DOEE calculators from the `docs/temp/` workbooks and compare their results with the engine.

## Lessons learned (keep for any rewrite)

- **Official spreadsheets decide compliance.** Write exactly the cells they expect and never re-implement their formulas in the outputs. Show any extra "refinement" numbers separately and label them.
- **One engine, not copies.** v1 keeps `calc/aggregate/parse.mjs` byte-identical across three apps through a sync script and parity tests. A shared package/module would remove that whole class of drift.
- **Edit official workbooks surgically, at the XML level** (JSZip + regex), so charts, validation and protection survive. openpyxl round-trips lose those parts.
- **Generated files must be reproducible.** openpyxl output is not byte-stable (docProps timestamps), so the committed-sample check compares cell values and formulas. JSZip adds folder entries stamped with the current time unless `createFolders: false`.
- **Frozen fixtures** (`*-pre-geometry.xlsx`, `*-pre-81col.xlsx`) prove old workbooks still parse. Keep the idea, and never refresh them.
- **Real-Excel recalculation** is the only proof that generated formulas equal the engine. Node cannot evaluate them, so automate the check (COM/Excel MCP) early in new work rather than at the end.
- **Single-file offline HTML apps** that inline workbooks as base64 and hand out Blob downloads resemble HTML smuggling. Inline only macro-free files.
- **Key domain rules** are in `.claude/CLAUDE.md`: retention vs. detention, MLD vs. MSI, SDA vs. CDA, MEP, EISA 438, treatment trains, the bioretention 72-hour rule.
