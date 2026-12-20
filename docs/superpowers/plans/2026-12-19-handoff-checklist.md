# Completion checklist for `2026-12-19-handoff.md`

The handoff is complete when every box below is ticked. Tick a box only after checking it, and add the evidence: a PR number, a commit, or a test count.

## A. Backlog warnings branch (items 8–14)

- [x] Item 8: General Retention col X is cleared, with a warning, when the downstream BMP is dropped past row 55. Evidence: PR #6.
- [x] Item 9: the populator warns "⚠ Infil ηr > 1". Evidence: PR #6.
- [x] Item 10: PP / Bioretention Ksat typed as text matches the template (PP Sv 0, Standard 5·Ap/100, Bioretention unchanged), AV shows "✗ … Ksat not a number", and the populator writes no file. Evidence: PR #6.
- [x] Item 11: CDA_ID, Type and Sub-Type lookups are case-insensitive. Evidence: PR #6.
- [x] Item 12: a blank Grass Channel Sv shows "✗ GC Sv missing" and the populator writes no file. Evidence: PR #6.
- [x] Item 13: the shared `GC_CDA` constant equals the template text. Evidence: PR #6.
- [x] Item 14: fan-out file names are told apart without regard to case. Evidence: PR #6.
- [x] Items 8–14 are moved to "Closed on 2026-12-19" in `docs/PROJECT_STATUS.md`. Evidence: PR #6.
- [x] Review done: one combined review, verdict "Ready to merge".
- [x] PR merged, CI on `main` green and Pages deployed. Evidence: PR #6, merge 13a3d41.

## B. Remaining follow-ups (not bugs; do only when the user asks)

- [x] **Comp sheets, Ksat typed as text:** `bmpKsat` returns null for text, and the BMP is listed without a comp sheet, showing the template's ✗ message. Evidence: 7e1e9c2, `comp_sheets/tests/comp-text-ksat.test.mjs`.
- [x] **#15 SWDB 'BMPs' X / Y:** X Yes/No from the PP / Bio sub-type; Y = storage below the underdrain when X is Yes. Also fixed K for Bio Enhanced w/ Underdrain (it said Standard). Evidence: c9080cb, d18df0e, `populator/tests/mappings/swdb-underdrain.test.mjs`.
- [x] **#2 Comp sheets for Green Roof and Infiltration** (plan: `2026-12-19-comp-sheets-gr-inf.md`, branch `feat/comp-sheets-gr-inf`): a new Excel blank (`python -m workbook.comp_sheets`), `in_` / `cs_` / `ck_` names that pass `blank-sync.test.mjs`, a print page, and an export check. Evidence: 651652d, 1909419, 4e5edcf, 8babbf3; `comp-green-roof.xlsx` / `comp-infiltration.xlsx` pass `blank-sync.test.mjs` (comp_sheets 83 node tests, 5 Playwright incl. BmpTypes, `tests/test_comp_sheets.py` 48); filled BmpTypes blanks recalculated in desktop Excel match the model (Sv, dmax, Sizing Check), and a basin edited to d = 1.8 ft gives "✗ Infil d > dmax (72-hour)" in Excel as in the model. PR not opened yet.
- [x] **#3–#7 DOEE open questions:** closed 2026-12-19 by user decision (DOEE cannot be involved; templates never changed; outputs .xlsx only). Decisions recorded in `docs/PROJECT_STATUS.md`. Evidence: branch `fix/xlsx-only`.

## C. Gate for any change made under B

Each must pass before merging. This is the standing gate, re-run for every change; its boxes are not completion items, and each B change ran it before its PR merged.

- [x] `python -m pytest -q -p no:cacheprovider`, chunked by file if memory is tight. Evidence (main 4e619d6, 2026-12-19): 752 passed, 14 skipped.
- [x] `python scripts/validate_formula_shapes.py` and `python scripts/validate_doee_calc_parity.py`. Evidence (main 4e619d6, 2026-12-19): both exit 0.
- [x] `npm test` in `summary_calculator`, `populator`, `education` and `comp_sheets`. Evidence (main 4e619d6, 2026-12-19): summary 373, populator 269, education 138, comp sheets 83.
- [x] All four dists rebuilt, and `npx playwright test` in each app. Evidence (main 4e619d6, 2026-12-19): Playwright 4 / 3 / 6 / 4 passed; only change was two blank lines in comp-sheets.html, committed.
- [x] `export-official.mjs` + `cross-check.ps1` report 0 mismatches (only the 2 TwoMethods Swale-Actual deviations). Evidence (main 4e619d6, 2026-12-19): 3,197 values, 0 mismatches, 2 expected deviations.
- [x] After a `workbook/` change: samples regenerated, `dump_reference.py` re-run, and `test_committed_samples_current.py` green. Evidence (main 4e619d6, 2026-12-19): test_committed_samples_current 5 passed.
- [x] Commits in plain language, with no AI references, co-author lines or session lines. The PR body ends with the session URL. Evidence (main 4e619d6, 2026-12-19): 0 AI / co-author / session references in commit messages since 5530b8b.
- [x] `docs/PROJECT_STATUS.md` and `CLAUDE.md` updated if behaviour changed. Evidence (main 4e619d6, 2026-12-19): both updated in PRs #9–#12.

## D. Closing the handoff

- [x] Every box in A is ticked, and every item in B is done or explicitly deferred by the user.
- [x] The Update line at the top of `2026-12-19-handoff.md` says "complete".
- [x] The memory pointer in `project_v1_continues.md` points to the next handoff, or says there is none.
