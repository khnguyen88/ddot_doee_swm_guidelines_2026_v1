# Project Guidelines

## Commits & PRs

- Plain language. Describe what changed and why.
- Do not reference AI tools, language models, or automated generation in commit messages or co-author lines.
- Focus on substance: what document was added, what analysis was updated, what error was corrected.

## Repo Shape

Three offline browser apps + a Python workbook generator + reference docs:

- `workbook/` — Python/openpyxl generator for the blank DOEE EISA 438 template and the two bundled sample fixtures (`sample.py` → Minnesota Ave, `sample_trail.py` → anonymous Multi-Use Trail).
- `summary_calculator/` — vanilla JS app. Reads filled template → print-ready DOEE submission deck. Build with `node summary_calculator/build.js`.
- `populator/` — vanilla JS app. Reads filled template → populates all official DOEE/DDOT submission workbooks via surgical XML edits (preserves charts, VBA, protection). SWMP-BMP Calc fans out to **one output xlsm per BMP**.
- `education/` — vanilla JS app. Pedagogical walkthrough with four-block pattern (Overview / Why / Formula / Worked) per page. EISA 438 covered in **all three methods** (Direct, TR-55, TR-16 Exhibit 2-7A lookup).
- `docs/` — reference regulatory docs + guidebooks + DOEE training presentations.
- `summary/` — our digest summaries of those docs.
- `tests/` — Python tests for the workbook generator.

## Engine Sync Across Apps

`calc.mjs`, `aggregate.mjs`, and `parse.mjs` are **byte-identical** between `summary_calculator/src/` and `education/src/`. The populator has its own `parse.mjs` copy with the same shape. Sync with `bash scripts/sync-education-engines.sh`. A CI test (`education/tests/engine-parity.test.mjs`) fails if they drift.

## Standards Compliance (Hard Rule)

**Never deviate from DOEE / DDOT / EISA 438 formulas.** The populator must write EXACTLY the cells the official spreadsheets expect; the official spreadsheets' own formulas then compute compliance. The summary + education apps may show additional "geometric refinement" numbers (check-dam wedge, freeboard) alongside the sanctioned values — but educational narrative must note that the DOEE spreadsheet is the authoritative compliance source.

Exception (user-approved 2026-12-07): BMP col CA `Swale Method` = Actual replaces DOEE Eq. 3.23's `SA_avg·d_pond` with truncated check-dam wedge storage in Sv Total. Default is DOEE; the populator warns when Actual is used.

## Key DOEE/DDOT/EISA Distinctions

- **Retention vs. Detention** — retention captures and infiltrates on-site (0.8"/1.2" storms); detention controls peak discharge rates for larger storms (2-yr, 15-yr). Separate, parallel requirements.
- **MLD vs. MSI** — Major Land-Disturbing uses 1.2"; Major Substantial Improvement uses 0.8". A project may trigger both simultaneously on different portions of the site.
- **SDA vs. CDA** — SWRv is calculated and must be met within each Site Drainage Area separately; Contributing Drainage Areas define what flows to a specific BMP and bound its maximum retention credit (at 1.7").
- **MEP** — Public right-of-way projects follow a Maximum Extent Practicable 4-step documentation process; not meeting the numerical SWRv target is acceptable if MEP is documented. PROW drainage areas still require volume treatment on their land-cover rows; MEP only affects the compliance path, not the SWRv calculation.
- **EISA 438** — federal-only, 95th-percentile storm (DC = 1.7″). Infiltration/ET/harvest only (no detention credit). Direct Determination and TR-55 produce different totals on purpose — they encode different physical models.
- **Two rainfall fields** — `PROJECT_Rainfall_Retention` (default 1.2″) drives SDA/CDA SWRv; `PROJECT_Rainfall_EISA` (default 1.7″) drives EISA Direct + TR-55. The DDOT MEP Worksheet keeps its 1.2″ hardcoded per the official DDOT template.
- **One CDA per structural BMP** — two structural BMP rows (anything but `Planted Trees` / `Preserve Trees`) on the same CDA_ID (case-insensitive) are flagged in BMP col AV, `Area_Summary` N2 and the apps' warnings.
- **Treatment trains** — BMP cols CD–CH (sheet is 86 columns, A..CH) mirror the official General Retention '2. BMP Data' P–U and X: Q = Σ upstream U, R = Max BMP Credit + Q, AS = MIN(structural Rv, R) + trees, U = MAX(R − Rv, 0). Only rows whose Train Check (CH) is ✓ route; the populator writes official col X (downstream row's `SDA#-BMP#` ID) only for those. Retention counts in the holding BMP's own SDA, even across SDAs. SWDB and the SWMP-BMP Calc have no downstream field.
- **SDA/CDA split schema** — `SDA_Existing` + `SDA_Proposed` and `CDA_Existing` + `CDA_Proposed` replace the pre-split single sheets. `BMP` land use only exists on the `_Proposed` dropdowns. Area Match checks on the Proposed summaries cross-sheet-SUMIFS against Existing.

## Fixture Naming

- `SW_Required_Provided_DOEE_EISA438.xlsx` — blank template.
- `SW_Required_Provided_DOEE_EISA438_SAMPLE_<Name>.xlsx` — filled samples. **Names must be generic/anonymous** (no real site, agency, or ownership label). Current samples: `MinnesotaAve` (DDOT PROW streetscape), `Trail` (federal/park Multi-Use Trail), and `TwoMethods` (Dry Swale DOEE-vs-Actual comparison: the same swale sized with DOEE Eq. 3.23 and with check-dam wedge storage, plus two bioretention cells that each overflow to one of the swales as a treatment train). Every sample gives each structural BMP its own CDA.
- `summary_calculator/tests/fixtures/minnesota-ave-pre-geometry.xlsx` — frozen pre-change snapshot used by `backward-compat.test.mjs` to prove the parser still handles OLD workbooks after schema changes. Do NOT edit this file.
- **Root samples are the only copy of current test data.** App tests (node + Playwright) read the repo-root template/samples directly (`join(__dirname, '..', '..', 'SW_..._SAMPLE_<Name>.xlsx')`); there are no per-app copies to drift. After changing `workbook/`, regenerate with `python -m workbook`, `python -m workbook.sample`, `python -m workbook.sample_trail`, `python -m workbook.sample_two_methods`, then `python scripts/dump_reference.py`. `tests/test_committed_samples_current.py` (also run by the `formula-drift` workflow) fails when a committed root file's cell values/formulas differ from a fresh build.
- Frozen fixtures (never refresh): `minnesota-ave-pre-geometry.xlsx` (above) and `minnesota-ave-pre-81col.xlsx` in `summary_calculator/tests/fixtures/` and `populator/tests/fixtures/` (57-col fixed-position BMP layout, used only by the "parse (old schema)" tests).
- Synthetic fixtures: `summary_calculator/tests/fixtures/tc-path-sample.xlsx` and `params-tr55-sample.xlsx` are minimal standalone workbooks from `generate_fixtures.py` (not template-based); regenerate with that script.

## Testing Discipline

- TDD for every change: write the failing test first, run to verify it fails, implement the minimum to pass, commit.
- Each app's test suite plus the Python tests must all pass before any merge to `main`.
- Playwright smoke tests gate the three browser apps.
- Backward-compat regression test (frozen fixture) runs on every PR touching parser/schema.

## Document Intake

When a new source document is added to `docs/`:

1. Place raw files in the appropriate subfolder (`docs/doee presentation/` for PPTX, `docs/` root for PDFs, `docs/manual_guidance/` for hand-worked examples).
2. Identify the type (Regulatory / Guidebook / Plan / Training) and cite section numbers when summarizing.
3. Verify date and version before summarizing — older docs may be superseded.

## Writing Summaries

Summaries live in `summary/`. Presentation summaries in `summary/doee_presentation/`.

**File naming:** match the source filename, underscores for spaces:

| Source | Summary |
|---|---|
| `docs/doee presentation/08_BMP Specifications_3.6 Bioretention.pptx` | `summary/doee_presentation/08_BMP_Bioretention.md` |

**Structure every summary with:**

```
# [Number] – [Title]
**Source:** `docs/path/to/file`

## Overview
One short paragraph — what it covers and why it matters.

## [Topical sections]
Actionable content: requirements, thresholds, equations, criteria.
Tables for numerical values. Code blocks for equations.

## Key Points / Notes (optional)
Non-obvious items, superseded content, cross-references.
```

**Capture:** numerical thresholds, equations (define every variable), tables verbatim (CNs, retention values, media specs), stated conditions/exemptions, cross-refs.

**Omit:** DOEE-staff-only procedural steps, examples that repeat captured formulas, slide decoration (`@DOEE_DC` tags, etc).

## Updating the README

After adding any file to `docs/` or `summary/`:
- Add a row to the appropriate table (Reference Documents, Presentations, or Analysis).
- Include both a local relative link and the online URL if one exists.
- For presentations, include slides + YouTube video links from the DOEE training series.

When a source conflicts with another (e.g., older SWMP vs. current 21 DCMR Chapter 5), note it explicitly and defer to the more recent regulatory document.

## GitHub Pages

The three apps auto-publish to Pages from `main` via `.github/workflows/pages.yml`:

- https://khnguyen88.github.io/ddot_doee_swm_guidelines_2026_v1/
- `/summary-calculator.html`, `/populator.html`, `/education.html`

Workflow builds all three dists + a landing page, deploys via `actions/deploy-pages`. Pages must be enabled with source `GitHub Actions` in repo Settings; environment protection restricts deploys to the default branch (that's why trigger is `main` only).

The `education/build.js` dual-base64-inlines both sample fixtures (`globalThis.DEMO_XLSX_B64` + `globalThis.DEMO_XLSX_TRAIL_B64`). Must use `globalThis.X = …` — a plain `const` inside `<script type="module">` is module-scoped and not visible to dynamic lookup by key.
