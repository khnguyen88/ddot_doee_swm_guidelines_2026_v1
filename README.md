# ddot_doee_swm_guidelines_2026_v1

Reference documents and summaries for DC stormwater management guidelines (DOEE/DDOT), compiled for the 2026 project cycle.

> **Project status:** this (v1) is the active version. Current verification, the open-item backlog and lessons learned are in [`docs/PROJECT_STATUS.md`](docs/PROJECT_STATUS.md).

## 🌐 Live apps (GitHub Pages)

Open any of the four apps directly in a browser — no install, works offline once loaded:

| App | Live link | What it does |
|---|---|---|
| **Summary Calculator** | [📄 Open](https://khnguyen88.github.io/ddot_doee_swm_guidelines_2026_v1/summary-calculator.html) | Loads a filled template → produces a print-ready DOEE submission deck |
| **Populator** | [📝 Open](https://khnguyen88.github.io/ddot_doee_swm_guidelines_2026_v1/populator.html) | Loads a filled template → populates all official DOEE/DDOT submission workbooks |
| **Education** | [🎓 Open](https://khnguyen88.github.io/ddot_doee_swm_guidelines_2026_v1/education.html) | Pedagogical walkthrough with step-by-step arithmetic for every page (3 bundled demos: Minnesota Ave, Multi-Use Trail/EISA 438, BMP Types) |
| **Comp Sheets** | [📐 Open](https://khnguyen88.github.io/ddot_doee_swm_guidelines_2026_v1/comp-sheets.html) | Loads a filled template → one computation sheet per Bioretention / Dry Swale / Permeable Pavement / Green Roof / Infiltration BMP (print or live-formula Excel) |

Landing page with all four + reference downloads: [`khnguyen88.github.io/ddot_doee_swm_guidelines_2026_v1`](https://khnguyen88.github.io/ddot_doee_swm_guidelines_2026_v1/)

## Getting Started

Three artifacts cover the full SWMP compliance workflow — a project workbook plus two offline webapps. **No install needed to use them.**

### 1. Compliance Template — `SW_Required_Provided_DOEE_EISA438.xlsx`

The master project workbook. Fill in project info, drainage areas, BMPs, and land cover; formulas handle the rest.

- **Blank:** [`SW_Required_Provided_DOEE_EISA438.xlsx`](SW_Required_Provided_DOEE_EISA438.xlsx)
- **Filled examples:**
  - [`SW_Required_Provided_DOEE_EISA438_SAMPLE_MinnesotaAve.xlsx`](SW_Required_Provided_DOEE_EISA438_SAMPLE_MinnesotaAve.xlsx) — DDOT PROW streetscape (10 SDAs, DOEE MLD, mixed BMPs)
  - [`SW_Required_Provided_DOEE_EISA438_SAMPLE_Trail.xlsx`](SW_Required_Provided_DOEE_EISA438_SAMPLE_Trail.xlsx) — Multi-Use Trail retrofit (1 SDA mixed-HSG, EISA 438 applies)
  - [`SW_Required_Provided_DOEE_EISA438_SAMPLE_TwoMethods.xlsx`](SW_Required_Provided_DOEE_EISA438_SAMPLE_TwoMethods.xlsx) — Dry Swale DOEE-vs-Actual comparison: one swale sized with DOEE Eq. 3.23 (Sv 893.36 cf) and the same swale with BMP col CA `Swale Method` = Actual, which replaces `SA_avg·d_pond` with check-dam wedge storage (Sv 589.36 cf). DOEE is the default and what the official SWMP-BMP Calc computes; Actual is a deviation the DOEE reviewer must accept. It also demonstrates **treatment trains**: each bioretention cell overflows 189.56 cf to a swale (BMP col CD `Downstream BMP`), which lifts the DOEE swale's credit to R = 269.17 + 189.56 = 458.73 cf; the Actual swale stays storage-limited at 353.62 cf and passes 105.11 cf on.
  - [`SW_Required_Provided_DOEE_EISA438_SAMPLE_BmpTypes.xlsx`](SW_Required_Provided_DOEE_EISA438_SAMPLE_BmpTypes.xlsx) — one BMP per newer DOEE type / sub-type, each on its own CDA: Grass Channel (not amended / Amended Soils, Guidebook §3.9 O-1), Rainwater Harvesting (§3.3, Sv typed from DOEE's RWH calculator), Impervious Surface Disconnection (D-1 A/B, D-1 C/D, D-2, D-3, §3.4), Green Roof (Extensive / Intensive / Intensive Irrigated, §3.2 Eq. 3.1) and Infiltration (Trench / Basin, §3.8). The first grass channel overflows to the infiltration trench as a treatment train.

**Open the blank in Excel.** It has 15 sheets:

| Group | Sheets | What to do |
|---|---|---|
| **Project header** | `PROJECT` | Fill in project name/number, LOD area, **two rainfall fields** (Retention Target `1.2"` default · EISA 438 Depth `1.7"`), trigger (MLD/MSI/PROW), and EISA §438 applicability |
| **Reference** | `PARAMS` | Don't edit — Rv coefficients, CN table, detention storm depths |
| **Land cover inputs** | `SDA_Existing`, `SDA_Proposed`, `CDA_Existing`, `CDA_Proposed` | Four sheets: pre-development vs. proposed, same row shape. Each has one row per drainage area × land use × HSG. `_Proposed` dropdowns include `BMP` as a land use; `_Existing` does not. The Proposed summaries cross-check against Existing with an **Area Match?** flag. `CDA_Proposed` / `CDA_Existing` col K (**Fits SDA Land Cover?**) flags a land cover whose area, summed over an SDA's CDAs, exceeds that SDA's area on `SDA_Proposed` / `SDA_Existing` (HSG counts for pervious covers only); `Area_Summary` M2 rolls both up |
| **BMP inputs** | `BMP` | Enter one row per BMP (name, parent SDA/CDA, type, dimensions). Ksat and max-credit auto-fill from CDA land cover. Give each structural BMP its own CDA — the Sizing Check (col AV) flags `⚠ CDA shared with another BMP` and `Area_Summary` N2 rolls it up. **Treatment trains** (cols CD–CH, 104 columns in all, A..CZ): pick a `Downstream BMP` and the BMP's unretained volume (CG, official General Retention col U) is added to the downstream BMP's cap (CE = Q, CF = R = Max BMP Credit + Q), exactly as the official '2. BMP Data' cols P–U and X do; Rv Applied (AS) = MIN(structural Rv, R) + trees. The Train Check (CH) flags self, missing, duplicate, tree-row and looped routings (loops of 2–4 BMPs; longer loops show as an Excel circular reference); `Area_Summary` O2 rolls it up. Retention counts in the SDA of the BMP that holds it |
| **Auto-calculated outputs** (don't edit) | `CORRECT_MEP_SUMMARY`, `EISA_DIRECT`, `EISA_TR55`, `DOEE_SDA`, `DOEE_BMP_DATA`, `DOEE_DETENTION` (SDA-keyed), `DOEE_DETENTION_BMP` (CDA-keyed, per BMP), `DOEE_COMPLIANCE` | Mirrors of the DOEE compliance calc sheets. All formulas auto-update from your SDA/CDA/BMP entries |

> **Schema change — 2026-11:** The single `SDA` and `CDA` sheets were split into `_Existing` + `_Proposed` pairs because `BMP` as a land use has no coherent pre-development identity. Rainfall also split: SDA/CDA retention calcs use `PROJECT_Rainfall_Retention` (default 1.2″); EISA 438 calcs use `PROJECT_Rainfall_EISA` (fixed 1.7″). Templates filled before this change cannot be loaded by the current apps — regenerate from the blank template with `python -m workbook`.

The two detention sheets carry a note on row 2 reminding you that CN composites and runoff depths use Within-LOD land cover per DOEE convention — project-specific exceptions (offsite inflow, retrofit along existing ROW) require manual adjustment.

### 2. Summary Calculator — `summary_calculator/summary-calculator.html`

Reads the filled template and produces letter-format printable pages for DOEE submission.

**To use:**
1. Open [`summary_calculator/summary-calculator.html`](summary_calculator/summary-calculator.html) by double-clicking (any modern browser, works offline from `file://`)
2. Click the dropzone, select your filled `SW_Required_Provided_DOEE_EISA438.xlsx`
3. The sidebar lists each page — click to preview
4. Click **Print** (or Ctrl/Cmd+P) → each page is sized for US Letter at 0.5" margins

Pages generated: Cover, Site DA Land Cover, Site SWRv Required, SDA/CDA Summary (with Pre + Post land cover columns), one page per BMP, MEP Summary (DDOT 4-step), EISA §438 Direct Determination, Detention Summary, and Site Compliance Roll-up.

### 3. Populator — `populator/summary-populator.html`

Reads the filled template and auto-populates the five official DOEE/DDOT submission workbooks. Preserves charts, cell protection, and formatting via surgical XML edits. Every output is a macro-free `.xlsx` so enterprise endpoint protection (e.g. Microsoft Defender for Endpoint, mail gateways) does not block it: the SWMP-BMP Calc blank's VBA (only "Clear Data" buttons that blank input cells) is removed; all cells and formulas are unchanged.

**To use:**
1. Open [`populator/summary-populator.html`](populator/summary-populator.html) by double-clicking (works offline from `file://`)
2. Upload your filled template
3. (Optional) Override any bundled DOEE blank with a newer version if DOEE has released one
4. Check the DDOT MEP phases you want populated (30% / 65% / 90%)
5. Click **Populate** → download individual files, or **Download all as ZIP**

Targets filled:

| Workbook | Behavior |
|---|---|
| General Retention Compliance Calculator | Full — project header + per-SDA + per-BMP |
| DDOT MEP Worksheet | Full — user-selected phases |
| SWDB PROW Import Template | Full — Drainage Areas + BMPs sheets (`.xlsx` with sheet protection; written at XML level) |
| SWMP-BMP Calc Spreadsheet (`.xlsx`; official blank is `.xlsm`) | **One output file per BMP** (fan-out). Each clone of the DOEE blank gets only its one BMP's cells populated on its type-specific sheet (3.2 Green Roof / 3.4 Disconnection / 3.5 PP / 3.6 Bio / 3.8 Infiltration / 3.9 O-1 Grass Channel / 3.9 O-2 Dry Swale / 3.9 O-3 Wet Swale / 3.14 Trees; Rainwater Harvesting has no SWMP-BMP Calc sheet). VBA removed (output is macro-free `.xlsx`; no `.xlsm` is generated, so to use DOEE's `.xlsm` copy the values into it yourself) |
| Rainwater Harvesting Calculator | One calculator per RWH BMP (CDA impervious / compacted cover in L7 / L9); skipped unless the template has an RWH BMP. Its 'Storage Volume Results (in ft3)' row 20 Sv is typed back into the template (BMP col CO) |

### Rebuilding the template or webapps (developers only)

```bash
# Install Python deps
pip install -r requirements.txt

# Rebuild the blank template + the samples
python -m workbook
python -m workbook.sample                 # Minnesota Ave
python -m workbook.sample_trail           # Multi-Use Trail (EISA 438)
python -m workbook.sample_two_methods     # Dry Swale DOEE vs Actual
python -m workbook.sample_bmp_types       # one BMP per newer DOEE type
python -m workbook.comp_sheets           # comp sheet Excel blanks

# Sync engines (byte-identical calc/aggregate/parse from summary_calculator to education + comp_sheets)
bash scripts/sync-education-engines.sh

# Rebuild the four webapp dists
node summary_calculator/build.js
node populator/build.js
node education/build.js
node comp_sheets/build.js

# Run tests
pytest tests/                                                  # workbook builders
cd summary_calculator && node --test tests/*.test.mjs && cd ..
cd populator          && node --test tests/**/*.test.mjs && cd ..
cd education          && node --test tests/*.test.mjs && cd ..
cd comp_sheets        && node --test tests/*.test.mjs && cd ..
```

End users never need to run any of the above — just open the HTML files.

## Reference Documents

| Document | Description | Local | Online |
|---|---|---|---|
| DOEE Stormwater Management Guidebook (Jan 2020) | Primary design guidebook — BMP specs, SWRv calculations, retention/detention requirements | [PDF](docs/DOEE%20Stormwater%20Management%20Guidebook%20January%202020.pdf) | [doee.dc.gov](https://doee.dc.gov/swguidebook) |
| 21 DCMR Chapter 5 (Nov 2025) | DC Municipal Regulations governing stormwater management | [PDF](docs/21%20DCMR%20Chapter%205_11_14_2025.pdf) | [doee.dc.gov](https://doee.dc.gov/swregs) · [elaws](http://dcrules.elaws.us/dcmr/t21_ch21-5) |
| Stormwater Management Plan 2022 | DOEE Stormwater Management Plan, 2022 update | [PDF](docs/Stormwater%20Management%20Plan%202022.pdf) | [doee.dc.gov](https://doee.dc.gov/sites/default/files/dc/sites/ddoe/release_content/attachments/DRAFT%20Stormwater%20Management%20Plan%202022%20-%20Final%20Draft.pdf) |
| Final SWMP (Jan 2016) | Earlier Stormwater Management Plan for historical reference | [PDF](docs/Final%20SWMP%201-15-16.pdf) | [doee.dc.gov](https://doee.dc.gov/sites/default/files/dc/sites/ddoe/publication/attachments/Final%20SWMP%201-15-16.pdf) |
| 2014 DDOT Green Infrastructure Standards | DDOT design standards for green infrastructure in the public right-of-way | [PDF](docs/2014-Final%20DDOT%20Green%20Infrastructure%20Standards.pdf) | [ddot.dc.gov](https://ddot.dc.gov/sites/default/files/dc/sites/ddot/publication/attachments/2014-Final%20DDOT%20Green%20Infrastructure%20Standards.pdf) |
| EISA Section 438 Technical Guidance (Dec 2009) | EPA guidance on stormwater runoff requirements for federal projects — 95th percentile storm, GI/LID tools, 9 case studies | [PDF](docs/eisa-438.pdf) | [epa.gov](https://www.epa.gov/sites/default/files/2015-10/documents/eisa_section_438_technical_guidance.pdf) |

## DOEE Training Presentations

Full training series: [doee.dc.gov/publication/training-documents-stormwater-management-rule-and-guidebook](https://doee.dc.gov/publication/training-documents-stormwater-management-rule-and-guidebook)

| # | Topic | Local | Slides | Video | Summary |
|---|---|---|---|---|---|
| 01 | Stormwater Management Requirements | [PPTX](docs/doee%20presentation/01_Stormwater%20Management%20Requirements.pptx) | [Online](https://octo.quickbase.com/up/bjezqk3qc/a/r341/e6/v0) | [YouTube](https://www.youtube.com/watch?v=2mVToCh2Yis) | [Summary](summary/doee_presentation/01_Stormwater_Management_Requirements.md) |
| 02 | SWRv Calculations | [PPTX](docs/doee%20presentation/02_SWRv%20Calculations.pptx) | [Online](https://octo.quickbase.com/up/bjezqk3qc/a/r342/e6/v0) | [YouTube](https://www.youtube.com/watch?v=KSmJJqvisk4) | [Summary](summary/doee_presentation/02_SWRv_Calculations.md) |
| 03 | SDAs & CDAs | [PPTX](docs/doee%20presentation/03_SDAs%20%26%20CDAs.pptx) | [Online](https://octo.quickbase.com/up/bjezqk3qc/a/r343/e6/v0) | [YouTube](https://www.youtube.com/watch?v=WEZtohhdPVI) | [Summary](summary/doee_presentation/03_SDAs_and_CDAs.md) |
| 04 | BMP Spec 3.2 — Green Roofs | [PPTX](docs/doee%20presentation/04_BMP%20Specifications_3.2%20Green%20Roofs.pptx) | [Online](https://octo.quickbase.com/up/bjezqk3qc/a/r344/e6/v0) | [YouTube](https://www.youtube.com/watch?v=4nmuVYG8_zs) | [Summary](summary/doee_presentation/04_BMP_Green_Roofs.md) |
| 05 | BMP Spec 3.3 — Rainwater Harvesting | [PPTX](docs/doee%20presentation/05_BMP%20Specifications_3.3%20Rainwater%20Harvesting.pptx) | [Online](https://octo.quickbase.com/up/bjezqk3qc/a/r345/e6/v0) | [YouTube](https://www.youtube.com/watch?v=3MAVuB9BmE0) | [Summary](summary/doee_presentation/05_BMP_Rainwater_Harvesting.md) |
| 06 | BMP Spec 3.4 — Impervious Surface Disconnection | [PPTX](docs/doee%20presentation/06_BMP%20Specifications_3.4%20Impervious%20Surface%20Disconnection.pptx) | [Online](https://octo.quickbase.com/up/bjezqk3qc/a/r346/e6/v0) | [YouTube](https://www.youtube.com/watch?v=NxsBfBJup04) | [Summary](summary/doee_presentation/06_BMP_Impervious_Surface_Disconnection.md) |
| 07 | BMP Spec 3.5 — Permeable Pavement | [PPTX](docs/doee%20presentation/07_BMP%20Specifications_3.5%20Permeable%20Pavement.pptx) | [Online](https://octo.quickbase.com/up/bjezqk3qc/a/r347/e6/v0) | [YouTube](https://www.youtube.com/watch?v=s_cX2s9o32I) | [Summary](summary/doee_presentation/07_BMP_Permeable_Pavement.md) |
| 08 | BMP Spec 3.6 — Bioretention | [PPTX](docs/doee%20presentation/08_BMP%20Specifications_3.6%20Bioretention.pptx) | [Online](https://octo.quickbase.com/up/bjezqk3qc/a/r348/e6/v0) | [YouTube](https://www.youtube.com/watch?v=ejLMVDf_g6w) | [Summary](summary/doee_presentation/08_BMP_Bioretention.md) |
| 09 | BMP Spec — All Others (3.7–3.14) | [PPTX](docs/doee%20presentation/09_BMP%20Specifications_All%20others.pptx) | [Online](https://octo.quickbase.com/up/bjezqk3qc/a/r349/e6/v0) | [YouTube](https://www.youtube.com/watch?v=_3JZwsb9jWY) | [Summary](summary/doee_presentation/09_BMP_All_Others.md) |
| 10 | Detention Requirements | [PPTX](docs/doee%20presentation/10_Detention%20Requirements.pptx) | [Online](https://octo.quickbase.com/up/bjezqk3qc/a/r350/e6/v0) | [YouTube](https://www.youtube.com/watch?v=h80xvYCUzq8) | [Summary](summary/doee_presentation/10_Detention_Requirements.md) |
| 11 | Reconstruction of Existing PROW | [PPTX](docs/doee%20presentation/11_Reconstruction%20of%20Existing%20PROW.pptx) | [Online](https://octo.quickbase.com/up/bjezqk3qc/a/r351/e6/v0) | [YouTube](https://www.youtube.com/watch?v=USlwoC4ULiU) | [Summary](summary/doee_presentation/11_Reconstruction_Existing_PROW.md) |

## DOEE Spreadsheet Calculators

Official DOEE/DDOT calculation tools required for SWMP submissions.

| File | Description | Local | Summary |
|---|---|---|---|
| 2020 General Retention Compliance Calculator | Primary SWMP compliance tool — SWRv by SDA, BMP credits, detention check | [XLSX](docs/doee_spreadsheet_calculators/2020%20General%20Retention%20Compliance%20Calculator%202-5-21.xlsx) | [Summary](summary/doee_spreadsheet_calculators/General_Retention_Compliance_Calculator.md) |
| 2020 SWMP-BMP Calc Spreadsheet | BMP storage volume (Sv) and retention volume (Rv) calculator per BMP type | [XLSM](docs/doee_spreadsheet_calculators/2020%20SWMP-BMP%20Calc%20Spreadsheet%2011-30-2020.xlsm) | [Summary](summary/doee_spreadsheet_calculators/SWMP_BMP_Calc_Spreadsheet.md) |
| 2019 Rainwater Harvesting Storage Volume Calculator | Cistern sizing via 20-year daily demand simulation | [XLSX](docs/doee_spreadsheet_calculators/2019%20Rainwater%20Harvesting%20Storage%20Volume%20Calculator%205-07-26.xlsx) | [Summary](summary/doee_spreadsheet_calculators/Rainwater_Harvesting_Storage_Volume_Calculator.md) |
| DDOT MEP Worksheet | PROW Maximum Extent Practicable documentation — 4-step, 3-phase process | [XLSX](docs/doee_spreadsheet_calculators/DDOT%20MEP%20Worksheet%20012019.xlsx) | [Summary](summary/doee_spreadsheet_calculators/DDOT_MEP_Worksheet.md) |
| SWDB Template for PROW Information (July 2025) | DOEE Stormwater Database submission form for PROW projects | [XLSX](docs/doee_spreadsheet_calculators/SWDB%20Template%20for%20PROW%20Information_SWMP%20July%202025%20-%20final%20locked.xlsx) | [Summary](summary/doee_spreadsheet_calculators/SWDB_Template_PROW.md) |

### 4. Education — `education/education.html`

Pedagogical walkthrough of the full DOEE / EISA 438 compliance process. Every page shows the equation, the substitution with actual project values, and the arithmetic result. Bundled demos for three samples (Minnesota Ave, Multi-Use Trail, BMP Types).

**To use:** open [`education/education.html`](education/education.html), click a demo button (or load your own filled template). The deck covers Compliance Landscape, Project Triggers, SWRv per SDA, each BMP sizing (Permeable Pavement, Bioretention, Dry Swale, Grass Channel, Rainwater Harvesting, Impervious Surface Disconnection, Green Roof, Infiltration, trees), MEP, **EISA 438 in all three methods** (Direct, TR-55, TR-16 Exhibit 2-7A lookup), Three-Method Comparison with "Why they diverge" narrative, Detention, Site Compliance, plus the full TR-16 exhibit as an appendix.

### 5. Comp Sheets — `comp_sheets/comp-sheets.html`

Pick a filled template; every Bioretention, Dry Swale, Permeable Pavement, Green Roof and Infiltration BMP gets a computation sheet: givens, retention (Sv, Rv, the treatment-train cap P/Q/R/U), sizing checks (each rule of the template Sizing Check, plus the official '3.6 Bioretention' 72-hour rule and the '3.8 Infiltration' dmax check), detention (DOEE adjusted CN) and EISA 438 credit. **Print / Save as PDF** gives numbered letter pages (one index page + three per BMP); **Download Excel ZIP** gives one workbook per BMP whose formulas recompute when Excel opens it. Both act on the BMPs ticked in the list; BMP rows without a comp sheet (e.g. Planted Trees) are listed separately, and project-level warnings (old layout, Swale Method = Actual, failing Sizing Checks) show before you print. The Excel blanks are generated by `python -m workbook.comp_sheets`. The official DOEE / DDOT spreadsheets stay the authoritative compliance source.

**To use:** open [`comp_sheets/comp-sheets.html`](comp_sheets/comp-sheets.html), choose a filled template, untick any BMPs you don't need, then print or download the ZIP.

## Tools

| Tool | Description | Local | Live |
|---|---|---|---|
| SWM Summary Calculator | Letter-format printable calculation summaries from a filled DOEE EISA 438 template | [HTML](summary_calculator/summary-calculator.html) | [Pages](https://khnguyen88.github.io/ddot_doee_swm_guidelines_2026_v1/summary-calculator.html) |
| SWM DOEE Populator | Fills DOEE/DDOT submission workbooks from a filled template, preserving charts, macros, and protection | [HTML](populator/summary-populator.html) | [Pages](https://khnguyen88.github.io/ddot_doee_swm_guidelines_2026_v1/populator.html) |
| SWM Education | Pedagogical walkthrough with step-by-step arithmetic for every compliance calculation | [HTML](education/education.html) | [Pages](https://khnguyen88.github.io/ddot_doee_swm_guidelines_2026_v1/education.html) |
| SWM Comp Sheets | Per-BMP computation sheets (print and live-formula Excel) for Bioretention, Dry Swale and Permeable Pavement | [HTML](comp_sheets/comp-sheets.html) | [Pages](https://khnguyen88.github.io/ddot_doee_swm_guidelines_2026_v1/comp-sheets.html) |

## Analysis & Working Documents

| Document | Description |
|---|---|
| [SWM Sizing from Docs](summary/SWM_sizing_from_docs.md) | Sizing requirements extracted from reference documents |
| [SWM Sizing from Research](summary/SWM_sizing_from_research.md) | Sizing requirements from supplemental research |
| [SWM Design Example](summary/SWM_design_example.md) | Design example with scenario calculations and BMP comparison |
| [MEP PROW — Existing vs Proposed](summary/MEP_PROW_existing_vs_proposed.md) | Comparison of existing vs proposed conditions for PROW MEP |
| [MSI — Major Substantial Improvement](summary/MSI_Major_Substantial_Improvement.md) | Definition, cost/size trigger thresholds, SWRv requirements, and comparison to MLD — cited from 21 DCMR § 599 and Guidebook |
| [EISA Section 438 Summary](summary/eisa-438.md) | Summary of federal stormwater requirements under EISA §438, with DC-specific worked calculation example (1.7" 95th %ile, 2.5-acre federal redevelopment) |
