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

- **Test suites:** see the latest CI run; at the 2026-12-17 backlog merge all Python, node and Playwright suites passed. The formula-shape and DOEE-parity validators pass.
- **Official calculators:** `node populator/tools/export-official.mjs <dir>` then `powershell -File populator/tools/cross-check.ps1 -Dir <dir>` — DOEE's own formulas, recalculated in Excel, match the template on 828 values across the three samples and an MSI copy of each, including the MS4 minimum-requirement columns (0 mismatches).
- **Real Excel:** 19 filled comp sheets recalculated in desktop Excel matched the JS model on all 796 named cells and all 19 template Sizing Check (BMP col AV) texts. Reproduce with `node comp_sheets/tools/export-filled.mjs <dir>`.
- **Enterprise-safe files:** the template, samples, comp blanks and every populator output contain no VBA, XLM, ActiveX, external links or data connections (`tests/test_no_macros.py`, `populator/tests/macro-free.test.mjs`, `populator/tests/dist-macro-free.test.mjs`). There has been no Defender scan yet: the dev machine runs another antivirus.

## Closed on 2026-12-17

- **Summary deck EISA credit for underdrain rows** — already fixed (`deecf16`): the deck and education use `eisaBmpStorage` (col AT for underdrain rows, AS otherwise).
- **Wet Swale** — the populator fills the official '3.9 O-3 Wet Swale' sheet (C20 pool, D20 extended detention).
- **SDA compliance summary test** — now checks the `DOEE_COMPLIANCE` sheet, where the summary lives.
- **Permeable Pavement "Standard"** — credited as the official '3.5 Permeable Pavement' sheet does (Sv = Ap·(dp·0.4 + Ksat·0.083), Rv = 5·Ap/100, drawdown not applicable) in the template, all apps and the comp sheets.
- **Cross-validation against the official calculators** — `populator/tools/export-official.mjs` + `cross-check.ps1` recalculate the populator's filled DOEE workbooks in Excel and compare DOEE's results with the template. It found and closed three General Retention bugs: vehicular impervious left out of DOEE's SWRv, DOEE's example MSI area (10,000 sf on SDA 1) never cleared, and MSI projects written to the MLD columns. Now 380 values, 0 mismatches, including an MSI copy of every sample.
- **General Retention MS4 classification (D4)** — PROJECT B5 (`PROJECT_MS4`, now "Sewer System (DOEE MS4 / CSS)") offers DOEE's four values: Tidal MS4, Non-tidal MS4, CSS w/ GI, CSS w/ tunnels. The populator writes D4 only for one of those (older "MS4" / "CSS" / "Non-MS4" workbooks still parse; D4 is left blank with a warning). Samples: MinnesotaAve Tidal MS4, TwoMethods Non-tidal MS4, Trail CSS w/ GI. With DOEE's MS4 checks now active, MinnesotaAve's SDAs 1, 2, 6, 7, 9 and 10 retain under 50% of SWRv and TwoMethods' SDA 1 fails 'Runoff from Vehicular Access Areas' (BMP vehicular area 8,400 sf < SDA 15,100 sf), so DOEE reports those SDAs' minimum requirements as not met.
- **DOEE MS4 minimum requirements in the template and apps** — DOEE_SDA N–O, DOEE_BMP_DATA L–R and DOEE_COMPLIANCE G–N mirror the official General Retention checks ('1. Site Drainage Areas' AK, AL, AT, AX–BD; '2. BMP Data' O, T, V, W, Y). DOEE_COMPLIANCE Status now reads "✗ FAIL — min. req." when an SDA retains its SWRv but fails them. A Tidal MS4 site skips the 2-yr detention check (official '3. Detention' AD7) in DOEE_DETENTION, DOEE_DETENTION_BMP, the deck, education and comp sheets. The summary deck and education show the same checks (`doeeMinimumRequirements`). Template and DOEE agree: MinnesotaAve SDAs 1, 2, 6, 7, 9, 10 and TwoMethods SDA 1 = No; Trail = Yes. The cross-check now compares these columns too.

## Open items (v1 backlog)

1. **Template types the official SWMP-BMP Calc has but the template doesn't:** Green Roof, Rainwater Harvesting, Impervious Disconnection, Infiltration, Grass Channel. Needs new template BMP types and inputs before the populator can fill them.
2. **Comp sheets** cover Bioretention, Dry Swale and Permeable Pavement (incl. Standard); not Wet Swale (no geometry to compute — Sv = pool + ED as entered).
3. **PP Standard defaults:** the sizing check applies the template's 1.0 ft minimum reservoir depth (no DOEE rule either way), and Ksat has no HSG default (user-typed). Revisit if DOEE guidance says otherwise.
4. **Mixed MLD + MSI sites:** the template's Trigger Type is project-wide, so a site with both can't be represented per SDA.
5. **DOEE detention vs template mirror:** DOEE's '3. Detention' reads only MLD/PROW areas and zeroes PROW SDAs; the template's DOEE_DETENTION mirror computes every SDA. Project-specific detention CNs are not written (DOEE's CN cells are formulas).
6. **The SWMP-BMP Calc output is `.xlsx` by default; an opt-in `.xlsm` copy is also offered.** The official file is `.xlsm`. Both downloads are macro-free: the VBA (only "Clear Data" buttons) is stripped so endpoint protection does not block them; the `.xlsm` differs only in package type (Excel opens it as FileFormat 52 with no VBA project; `olevba` finds no macros). Still confirm which extension DOEE accepts; spot-check a download with Microsoft Defender.
7. **DOEE quirk, '2. BMP Data' col O:** its VLOOKUP of the BMP's SDA reads only 'Site Data' D5:E21, the rows for SDAs 1–13 ('1. Site Drainage Areas' rows 9–21), so DOEE returns #N/A in O (and Y) for BMPs in SDAs 14–17. The template's DOEE_BMP_DATA N looks the SDA up over all 20 rows and computes a real minimum vehicular volume instead. Expect that difference only on sites with more than 13 SDAs; none of the samples has one.

## Lessons learned (keep for any rewrite)

- **Official spreadsheets decide compliance.** Write exactly the cells they expect and never re-implement their formulas in the outputs. Show any extra "refinement" numbers separately and label them.
- **One engine, not copies.** v1 keeps `calc/aggregate/parse.mjs` byte-identical across three apps through a sync script and parity tests. A shared package/module would remove that whole class of drift.
- **Edit official workbooks surgically, at the XML level** (JSZip + regex), so charts, validation and protection survive. openpyxl round-trips lose those parts.
- **Generated files must be reproducible.** openpyxl output is not byte-stable (docProps timestamps), so the committed-sample check compares cell values and formulas. JSZip adds folder entries stamped with the current time unless `createFolders: false`.
- **Frozen fixtures** (`*-pre-geometry.xlsx`, `*-pre-81col.xlsx`) prove old workbooks still parse. Keep the idea, and never refresh them.
- **Real-Excel recalculation** is the only proof that generated formulas equal the engine. Node cannot evaluate them, so automate the check (COM/Excel MCP) early in new work rather than at the end.
- **Single-file offline HTML apps** that inline workbooks as base64 and hand out Blob downloads resemble HTML smuggling. Inline only macro-free files.
- **Key domain rules** are in `.claude/CLAUDE.md`: retention vs. detention, MLD vs. MSI, SDA vs. CDA, MEP, EISA 438, treatment trains, the bioretention 72-hour rule.
