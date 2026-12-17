# Permeable Pavement "Standard" credit — plan (2026-12-17)

## Goal

A BMP row with Type = Permeable Pavement, Sub-Type = Standard must produce the
same Sv and Rv as the official DOEE SWMP-BMP Calc '3.5 Permeable Pavement'
sheet, everywhere the project computes them. Today the template gives it no
credit (no PARAMS_BMP row, so the n_reservoir and retention-multiplier lookups
fail), the engine warns "not in PARAMS — no credit", and the comp sheets list it
as unsupported.

Official sheet ('3.5 Permeable Pavement', C56 = Design Type):
- C60 ηr = 0.4, C62 tf = 0.083 d
- C65 Sv = Ap·(dp·ηr + Ksat·tf) (same for every design type)
- C67 Rv: Standard → 5·Ap/100; Enhanced → Sv; Underdrained Enhanced → Ap·(dsump·ηr + Ksat·tf) + 5·Ap/100
- C63/C64 drawdown: "Not Applicable" for Standard

Hard rule (CLAUDE.md): never deviate from DOEE formulas. This change makes the
template match DOEE; no other behaviour changes. Existing PP Enhanced /
Underdrained Enhanced results must not change. No root sample currently uses PP
Standard, so the committed samples' values must stay identical (regenerate; the
diff must be timestamps only).

## Task 1 — Template (workbook/)

- Add PP Standard to the template so BMP col J (n_reservoir) = 0.4, col K
  (PP Sv) = official C65, col AQ (Rv Uncapped) = 5·F/100 (+ tree credit AN, as
  for other rows), consistent with how Underdrained Enhanced is special-cased in
  AQ (workbook/builders/bmp.py ~line 369). Prefer appending a PARAMS_BMP row
  (Permeable Pavement / Standard; n_reservoir 0.4) at the END of the named range
  so existing INDEX(PARAMS_BMP,n,…) row numbers do not shift; if that is not
  possible, explain.
- Sizing Check (col AV): PP Standard must not report a spurious failure. The
  official sheet has no drawdown check for Standard. Decide the minimal correct
  behaviour (e.g. "✓" when no rule row applies, or a PARAMS_BMPSizingRules row
  for PP Standard mirroring PP Enhanced's non-drawdown rules if the template's
  PP rules are not drawdown-based) and state it.
- Ksat default (col I): official Ksat is a field input for every design type;
  keep the template's existing default rule unless it blocks the official Sv.
- TDD with pytest (tests/). Regenerate: `python -m workbook`, `python -m
  workbook.sample`, `python -m workbook.sample_trail`, `python -m
  workbook.sample_two_methods`, `python scripts/dump_reference.py`. Run
  `PYTHONIOENCODING=utf-8 pytest tests -q`, `python scripts/validate_formula_shapes.py`
  and `python scripts/validate_doee_calc_parity.py`. Add a formula-shape entry
  for the new AQ branch if the validator pins AQ.
- Prove it in real Excel: build a copy of the blank template with one PP
  Standard row (e.g. Ap 1000 sf, dp 1.0 ft, Ksat 0.5 ft/d) via openpyxl in a
  scratch folder, open it with Excel COM from PowerShell, CalculateFull, and
  compare K/AQ with Sv = 1000·(1.0·0.4+0.5·0.083) = 441.5 and Rv = 50.

## Task 2 — Engine, populator, deck/education

- Engine (summary_calculator/src/calc.mjs, aggregate.mjs, parse.mjs; then
  `bash scripts/sync-education-engines.sh` copies to education/ and
  comp_sheets/): ppRetentionValue Standard → 5·Ap/100 with an explanatory step
  like the Underdrained branch; PP Standard Sv as official C65; no "not in
  PARAMS" warning for PP Standard. Engine must equal the template's K / AQ /
  AS for a PP Standard row.
- Populator (populator/src/mappings/bmp-sv.mjs, swmp-bmp-calc.mjs, parse.mjs):
  no "no credit" warning for PP Standard; Sv/Rv values it writes for PP
  Standard equal the template; SWMP-BMP Calc C56 gets "Standard" (check
  _ppSubType). General Retention / SWDB already map Standard.
- Any deck / education text that lists PP sub-types or says Standard gets no
  credit: update.
- TDD in each app's node tests; all node suites + Playwright smoke pass; rebuild
  the four dists (`node <app>/build.js`).

## Task 3 — Comp sheets

- PP Standard becomes a supported comp-sheet BMP: Retention Rv line uses the
  official Standard branch; sizing checks per Task 1's decision; drawdown shows
  N/A. The Excel blank (workbook/comp_sheets.py → comp_sheets/blanks/) already
  carries the official C67 Standard branch — confirm, keep cell names in sync
  (comp_sheets/tests/blank-sync.test.mjs).
- TDD; `python -m workbook.comp_sheets`; `node comp_sheets/build.js`; node +
  Playwright pass. Real-Excel check: export a PP Standard comp sheet (adapt
  comp_sheets/tools/export-filled.mjs input or a scratch script) and confirm
  Excel's cs_/ck_ values equal the model.
