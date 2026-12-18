# Five new BMP types — plan (2026-12-18)

## Goal

Add Green Roof, Rainwater Harvesting, Impervious Surface Disconnection,
Infiltration and Grass Channel to the template BMP sheet and to every app, so
each one produces the same Sv and Rv as DOEE's official sheets, and the
populator fills the official workbooks for it. The user approved adding all
five types to the template.

Hard rule (CLAUDE.md): never deviate from DOEE formulas. The official
SWMP-BMP Calc and General Retention formulas below are the specification. The
existing types' results must not change. The three committed samples have no
row of a new type, so their cell values must stay identical (regenerate; the
diff must be timestamps only).

Precedent: PP "Standard" (docs/superpowers/plans/2026-12-17-pp-standard-credit.md)
and the Wet Swale branch in populator/src/mappings/swmp-bmp-calc.mjs.

## Research — official cells

Sources: `populator/blanks/swmp-bmp-calc.xlsm` (identical cell-for-cell, on
these four sheets, to `docs/doee_spreadsheet_calculators/2020 SWMP-BMP Calc
Spreadsheet 11-30-2020.xlsm`), `populator/blanks/general-retention.xlsx`,
`populator/blanks/swdb-prow.xlsx`, `populator/blanks/rainwater-harvesting.xlsx`,
`populator/blanks/ddot-mep.xlsx`. Formulas were read with openpyxl. On
2026-12-17 the formulas were also recalculated in real Excel on scratch copies
(Excel MCP, closed without saving). Every value below matched.

### SWMP-BMP Calc

**'3.2 Green Roof'** (input block rows 28–37; equation text box rows 1–27)

| Cell | Label | Units | Note on the sheet |
|---|---|---|---|
| C29 | SA | ft² | Total green roof area |
| C30 | d | in | "Minimum of 3 inches" (note only, no formula) |
| C31 | ŋ1 | – | "If unknown, enter 0.10 as a baseline default." |
| C32 | DL | in | "If drainage and media layers are combined, enter 0." |
| C33 | ŋ2 | – | "If unknown, enter 0.0 as a baseline default." |
| C34 | Irrigation | – | list `$I$3:$I$5` = (blank), "Irrigated", "Non-irrigated" |

```
C35 Sv = IF(C34="Irrigated", C29*((C30*C31)+(C32*C33))/12*0.5,
         IF(C34="Non-Irrigated", C29*((C30*C31)+(C32*C33))/12, "Select Irrigation Value"))
C36 Rv = C35            C37 Rv (gal) = C36*7.48
```
The 0.5 irrigation factor sits inside Sv, and Rv = Sv. Guidebook Eq. 3.1 does
the same (IF = 0.5 irrigated / 1.0 unirrigated). The "Non-Irrigated" test
matches the dropdown's "Non-irrigated" because Excel's = ignores case.
Excel check: SA 1000, d 4, ŋ1 0.1 gives Sv = Rv = 33.33 (non-irrigated) and
16.67 (irrigated). There is no sizing check on the sheet.

**'3.3 Rainwater Harvesting'**: no inputs or formulas. A1/A3/B4 point to the
separate RWH calculator (https://doee.dc.gov/swguidebook).

**'3.4 Impervious Surface Discon.'** (rows 25–30, one row per disconnection type)

| Row | B (Type) | C (SAp, ft², input) | D Rv (ft³) | E Rv (gal) |
|---|---|---|---|---|
| 26 | D-1 (A/B) | C26 | `=4*C26/100` | `=30*C26/100` |
| 27 | D-1 (C/D) | C27 | `=2*C27/100` | `=15*C27/100` |
| 28 | D-2 | C28 | `=6*C28/100` | `=45*C28/100` |
| 29 | D-3 | C29 | `=4*C29/100` | `=30*C29/100` |
| 30 | Totals | SUM | SUM | SUM |

There is no Sv on this sheet and no checks. The text box defines D-1 as
"simple disconnection to a pervious compacted cover area" (A/B or C/D soils),
D-2 as "conserved natural cover area" and D-3 as "soil compost amended filter
path". Excel check: SAp 1000 in each row gives 40 / 20 / 60 / 40.

**'3.8 Infiltration'** (rows 39–51)

| Cell | Label | Units | Blank value / note |
|---|---|---|---|
| C40 | SA | ft² | – |
| C41 | ηr | – | 0.4 (number), "Typically 0.40" |
| C42 | d | ft | – |
| C43 | Ksat | ft/day | "Must exceed 0.1 ft/day" (note only) |
| C44 | tf | days | 0.083 |
| C45 | td | days | 3 |
| C46 | Type | – | list `$G$3:$G$5` = (blank), "Trench", "Basin" |

```
C47 dmax       = IF(C46="Basin", C43*C45, C43*C45/C41)
C48 dmax check = IF(C42<=C47, "Within range", "Out of Range")
C49 Sv         = IF(C46="Basin", C40*(C42+(C43*C44)), C40*((C41*C42)+(C43*C44)))
C50 Rv = C49    C51 Rv (gal) = C50*7.48
```
A blank Type is treated as Trench by both IFs. Excel check: SA 500, d 2,
Ksat 0.5. Trench: dmax 3.75, "Within range", Sv = Rv = 420.75. Basin: dmax
1.5, "Out of Range", Sv = 1020.75.

**'3.9 O-1 Grass Channel'** (rows 21–27, five channel rows 22–26)

| Cell | Label | Input / formula |
|---|---|---|
| C22 | Amended? | list `$H$3:$H$5` = (blank), "Yes", "No" |
| D22 | Sv (ft³) | input (Guidebook Eq. 3.22: Sv = DesignStorm, "SWRv or other design storm volume") |
| E22 | Rv (ft³) | `=IF(C22="Yes",D22*0.3,D22*0.1)` |
| F22 | Rv (gal) | `=E22*7.48` |

There is no sizing check. Excel check: Sv 1000 gives Rv 300 (amended) and 100 (not).

### General Retention '2. BMP Data' (rows 7–55)

F is a dropdown of `'BMP Types'!$A$2:$A$27` (an x14 validation that openpyxl
drops; read from sheet5.xml). The exact names are:

| Our type | DOEE F (BMP Group) | T branch | Inputs DOEE uses |
|---|---|---|---|
| Green Roof | `Green Roof` | VLOOKUP C2:D15 → 1 × S | S |
| Rainwater Harvesting | `Rainwater Harvesting` | VLOOKUP → 1 × S | S |
| Disconnection D-1 (A/B) | `Disconnection to a Pervious Area (A/B Soils)` | 0.04·G | G |
| Disconnection D-1 (C/D) | `Disconnection to a Pervious Area (C/D Soils)` | 0.02·G | G |
| Disconnection D-2 | `Disconnection to a Conservation Area` | 0.06·G | G |
| Disconnection D-3 | `Disconnection to Amended Soils` | 0.04·G | G |
| Infiltration (both designs) | `Infiltration` | VLOOKUP → 1 × S | S |
| Grass Channel | `Grass Channel` | VLOOKUP → 0.1 × S | S |
| Grass Channel, amended | `Grass Channel - Amended Soils` | VLOOKUP → 0.3 × S | S |

```
T7 = IF(F7="","", <tree branches A22..A27: count×5/10/10/20/30/40>,
     MIN( IF(F7=A4,0.04*G7, IF(F7=A5,0.02*G7, IF(F7=A6,0.06*G7, IF(F7=A7,0.04*G7,
          IF(F7=A8,0.05*M7, IF(F7=A10,0.05*M7+H7,
          VLOOKUP(F7,'BMP Types'!$C$2:$D$15,2,FALSE)*S7)))))), R7))
P7 = 1.7/12*(0*J7+0.25*K7+0.95*SUM(L7:M7));  R7 = P7+Q7;  U7 = MAX(R7−T7,0)
V7 = IF(T7<S7, MAX(MIN(R7,S7)−T7,0), 0);    W7 = T7+V7
```
G is "Disconnection Area (Only for Impervious Disconnection BMPs)". Every
type is capped at R. Excel check with R = 1345.8: Green Roof S 100 → T 100;
RWH S 200 → 200; D-1 (A/B) G 1000 → 40; D-2 G 1000 → 60; Infiltration S 300 →
300; Grass Channel S 1000 → T 100, **V 900**; amended → T 300, V 700.

DOEE's '3. Detention' E8 = '1. Site Drainage Areas' AR9 = SUMIF(S): DOEE's
detention credit uses S, the storage volume, for every type. The template's
DOEE_DETENTION E / DOEE_DETENTION_BMP G already mirror this with BMP col AO.

### SWDB ('BMP Types', 'BMPs' rows 4–503)

| Our type / sub-type | J (Group) | K (Type) | Other columns |
|---|---|---|---|
| Green Roof, Extensive | Green Roof | Extensive green roof | V = Sv |
| Green Roof, Intensive (both) | Green Roof | Intensive green roof | V = Sv |
| Rainwater Harvesting | Rainwater Harvesting | Rainwater harvesting | V = Sv |
| Disc D-1 (A/B) | Impervious Surface Disconnection | Simple disconnection to a pervious area - A/B Soils | W = SAp |
| Disc D-1 (C/D) | ″ | Simple disconnection to a pervious area - C/D Soils | W = SAp |
| Disc D-2 | ″ | Simple disconnection to a conservation area | W = SAp |
| Disc D-3 | ″ | Simple disconnection to amended soils | W = SAp |
| Infiltration Trench / Basin | Infiltration | Infiltration trench / Infiltration basin | V = Sv |
| Grass Channel / amended | Open Channel | Grass channel / Grass channel - amended soils | V = Sv |

SWDB computes no credit (AC4 only derives the INDIRECT key for the K list).
Today's swdb-prow.mjs hard-codes Green Roof → "Extensive green roof" and
Infiltration → "Infiltration trench", has no Disconnection or amended branch,
and never writes W.

### DDOT MEP

The populator's MEP mapping writes only DA land cover, HSG and tree counts.
It has no BMP-type list, so no populator change is needed. The template's own
mirror (workbook/builders/correct_mep_summary.py col AI "Max Other Sv") sums
only Wet Swale AG. It must add the new types' Sv (AO).

### RWH calculator (populator/blanks/rainwater-harvesting.xlsx, v3.1)

- Inputs: Input!L4 storm (1.7), L7 CDA impervious, L9 CDA compacted, L15
  upstream retention, L17 upstream overflow.
- Result: 'Storage Volume Results (in ft3)' row 20 "Daily Average Available
  Storage Volume, Sv (cubic feet)", one column per cistern size (C7:N7, gal).

Guidebook §3.3.4 says to enter that Sv in General Retention "Storage Volume
Provided by BMP" and the CDA in J/K. (It calls this column X, a stale letter;
it is S in the 2020 blank.)

### Guidebook / presentation rules (summary/chapters/doee_guidebook/ch03_bmp_specifications.md; summary/doee_presentation/04–06, 09)

- Green Roof §3.2.1: impervious CDA may be at most 1:1 with the roof area ("the
  retention value calculations cannot utilize a CDA with more than a 1:1
  ratio"). §3.2.4 Eq. 3.1: d ≥ 3 in, defaults 0.10 / 0.0. Only intensive roofs
  may be irrigated; extensive roofs must not have permanent irrigation
  (04_BMP_Green_Roofs.md). §3.2.8: Rv = Sv.
- RWH §3.3.4, §3.3.8: credit comes only from the RWH calculator. It is not a
  TSS practice.
- Disconnection §3.4.1 / Table 3-8: rooftop CDA ≤ 1,000 SF per disconnection;
  non-roof flow path ≤ 75 ft; receiving area ≥ 150 SF, 10–25 ft wide, 15–100 ft
  long. §3.4.4 D-2: length ≥ 40 ft. §3.4.8 / Table 3-10: rates 4 / 2 / 6 / 4
  CF per 100 SF. The D-1 / D-3 receiving area is compacted cover and the D-2
  area is natural cover (SWMP 3.4 text box).
- Infiltration §3.8.1: CDA < 2 ac; ≥ 2 ft to water table or bedrock; field Ksat
  (Appendix P). §3.8.4: basin ponding ≤ 24 in; ηr = 0.4 (1.0 for a surface
  basin); 72-hour drawdown; Eqs. 3.11–3.16 = the sheet's dmax and Sv.
  §3.8.8: Rv = Sv.
- Grass Channel §3.9.4 Eq. 3.22: Sv = DesignStorm. Flow depth ≤ 4 in for the
  SWRv peak; CDA ≤ 2.5 ac (§3.9.1). §3.9.8 / Tables 3-37/3-38: Rv = 0.1·Sv,
  or 0.3·Sv amended. **Not an accepted TSS practice.**

## Design decisions shared by all five types

1. **Dropdowns.** BMP col D `BMP_TYPES` gains `Green Roof`, `Rainwater
   Harvesting`, `Impervious Surface Disconnection`, `Infiltration` and `Grass
   Channel`. The col E sub-type list gains `Extensive`, `Intensive`,
   `Intensive Irrigated`, `D-1 (A/B)`, `D-1 (C/D)`, `D-2`, `D-3`, `Trench`,
   `Basin` and `Amended Soils`. RWH and plain Grass Channel use "—", like Dry /
   Wet Swale. Inline list validations are capped at 255 characters; add a test
   asserting each formula1 is ≤ 255 (current: types 80, sub-types ~60;
   projected ~170 and ~150).
2. **PARAMS.** PARAMS_BMP (A36:G43) is full: row 44 is the Tree Credits
   header, and parse.mjs hard-codes the row numbers of every PARAMS section.
   Shifting them would break the frozen old-schema fixtures. Instead, add
   **Section 12 "BMP Design Parameters (cont.)"** at PARAMS rows 93 (header) /
   94 (column labels) / 95–106 (data). It has the same 7 columns and a new
   named range `PARAMS_BMP2 = 'PARAMS'!$A$95:$G$106`.
   - `BMP_PARAM_ROWS` entries gain a range name. `_ifs_bmp_param` emits
     `INDEX(PARAMS_BMP2,k,col)` for the new rows. INDEX(PARAMS_BMP,1..8) stays
     byte-identical, so existing formulas do not change.
   - The engine and the populator parse.mjs read both ranges
     (`PARAMS_BMP2_ROWS = [95, 106]`). Old workbooks have nothing there.
   - tests/params-range.test.mjs and tests/test_params.py pin both ranges.
   - `scripts/validate_doee_calc_parity.py` gains each new multiplier with its
     DOEE cell citation ('BMP Types' D2/D3/D8/D9/D10; SWMP E22 0.1/0.3).

   | Row | Type | Sub-Type | n_reservoir | Ret. Mult. | Max drawdown (d) |
   |---|---|---|---|---|---|
   | 95 | Green Roof | Extensive | — | 1.0 | — |
   | 96 | Green Roof | Intensive | — | 1.0 | — |
   | 97 | Green Roof | Intensive Irrigated | — | 1.0 (0.5 is inside Sv, SWMP C35) | — |
   | 98 | Rainwater Harvesting | — | — | 1.0 | — |
   | 99–102 | Impervious Surface Disconnection | D-1 (A/B) / D-1 (C/D) / D-2 / D-3 | — | 1.0 (AO already = rate·SAp/100) | — |
   | 103 | Infiltration | Trench | 0.40 | 1.0 | 3 |
   | 104 | Infiltration | Basin | 0.40 (C41; unused by the basin Sv) | 1.0 | 3 |
   | 105 | Grass Channel | — | — | 0.1 | — |
   | 106 | Grass Channel | Amended Soils | — | 0.3 | — |

   The fixed constants stay Python constants in bmp.py, mirrored in calc.mjs,
   following the PP_TF_DAYS / BIO_TD_DAYS precedent. Each cites its SWMP cell:
   GR_ETA1_DEFAULT 0.10 (E31), GR_ETA2_DEFAULT 0.0 (E33), GR_IRRIGATED_FACTOR
   0.5 (C35), GR_MIN_MEDIA_IN 3 (E30); INF_TF_DAYS 0.083 (C44), INF_TD_DAYS 3
   (C45), INF_MIN_KSAT 0.1 (E43); DISC_RATE = {D-1 (A/B): 4, D-1 (C/D): 2,
   D-2: 6, D-3: 4} (D26:D29).
3. **New input columns, appended after CH.** Nothing is inserted, so every
   existing column keeps its position. N_COLS goes from 86 to 102 (CI..CX), with
   one new zone per type:

   | Col | # | Header | Tag | Formula / meaning |
   |---|---|---|---|---|
   | CI | 87 | GR SA (SF) | USER | SWMP C29 |
   | CJ | 88 | GR media d (in) | USER | C30 |
   | CK | 89 | GR ŋ1 media MWR | AUTO + USER OK | `=IF(D="Green Roof",0.1,"")` → C31 |
   | CL | 90 | GR DL drainage layer (in) | USER (blank = 0) | C32 |
   | CM | 91 | GR ŋ2 drainage MWR | AUTO + USER OK | `=IF(D="Green Roof",0,"")` → C33 |
   | CN | 92 | GR Sv (CF) | AUTO | `=IFERROR(IF(D<>"Green Roof","",CI*((CJ*CK)+(N(CL)*N(CM)))/12*IF(E="Intensive Irrigated",0.5,1)),"")` = C35 |
   | CO | 93 | RWH Sv (CF) | USER | from RWH calculator 'Storage Volume Results (in ft3)' row 20 |
   | CP | 94 | Disc SAp receiving area (SF) | USER | SWMP C26..C29 / GR G / SWDB W |
   | CQ | 95 | Disc Rv (CF) | AUTO | `=IFERROR(IF(D<>"Impervious Surface Disconnection","",IF(E="D-1 (A/B)",4,IF(E="D-1 (C/D)",2,IF(E="D-2",6,IF(E="D-3",4,0))))*CP/100),"")` = D26..D29 |
   | CR | 96 | Infil SA (SF) | USER | C40 |
   | CS | 97 | Infil depth d (ft) | USER | C42 |
   | CT | 98 | Infil Ksat (ft/d) | AUTO + USER OK | HSG default via PARAMS_Ksat (same as PP col I) → C43 |
   | CU | 99 | Infil ηr | AUTO + USER OK | `INDEX(PARAMS_BMP2,…,5)` (0.4) → C41 |
   | CV | 100 | Infil dmax (ft) | AUTO | `=IFERROR(IF(D<>"Infiltration","",IF(E="Basin",CT*3,CT*3/CU)),"")` = C47 |
   | CW | 101 | Infil Sv (CF) | AUTO | `=IFERROR(IF(D<>"Infiltration","",IF(E="Basin",CR*(CS+CT*0.083),CR*(CU*CS+CT*0.083))),"")` = C49 |
   | CX | 102 | GC Design-storm Sv (CF) | USER | D22 |

   Reusing PP cols F/G/I/J/K for Infiltration was considered: the trench Sv is
   the same equation, and with ηr = 1 so is the basin. It was rejected for
   three reasons. The headers say "PP …" and the parser finds columns by header
   label. PP cols L/M hard-code the 2-day PP drawdown. MEP AA/AH filter on PP.
4. **AO (Sv Total).** Add the gated new terms, each also gated on
   ISNUMBER(AP) so an unknown sub-type gets no Sv (the existing AO comment's
   rule): `+IF(ISNUMBER(AP),N(CN)+IF(D="Rainwater Harvesting",N(CO),0)+N(CQ)+N(CW)+IF(D="Grass Channel",N(CX),0),0)`.
   For Disconnection, Sv := Rv (see Open question 2).
5. **AQ (Rv Uncapped).** No new branch: `AO*N(AP)+AN` already gives
   Green Roof / RWH / Infiltration / Disconnection = AO and Grass Channel =
   0.1 or 0.3·AO. AS / CE–CH (cap R, trains) are unchanged.
6. **AV (Sizing Check).** Add one branch per type to the top-level
   dispatcher. Each branch keeps the shared-CDA check (`shared_cda_condition`).
   The footprint check (CDA "BMP" land cover vs SA) applies to Green Roof (CI)
   and Infiltration (CR) only. It does not apply to Disconnection (the receiving
   area is compacted or natural cover), RWH or Grass Channel. AV is 3,788
   characters today; tests/test_bmp_sizing_check.py caps it at 7,192. If the
   new branches pass the cap, move them into a helper column CY "Type Check"
   that AV references. Do not shorten the existing branches.
7. **Engine / populator mirror.** parse.mjs (engine copy + populator copy)
   reads the new columns by header label (`opt(...)`). Old workbooks get none,
   so the backward-compat tests stay green. New sub-objects:
   `greenRoof {sa, dIn, eta1, dlIn, eta2}`, `rwh {sv}`, `disconnection {sap}`,
   `infiltration {sa, d, ksat, etaR}`, `grassChannel {sv}`. calc.mjs gains
   `greenRoofSv`, `disconnectionRv`, `infiltrationDmax`, `infiltrationSv` and
   `grassChannelRv`. aggregate.mjs and populator/src/mappings/bmp-sv.mjs gain
   the Sv dispatch and add the five types to `PARAM_BMP_TYPES`, which gives a
   "not in PARAMS — no credit" warning for an unknown sub-type. After each
   engine change run `bash scripts/sync-education-engines.sh`.
8. **Comp sheets: no** for all five in this plan. Infiltration and Green Roof
   are simple enough for a later follow-up. A comp sheet needs a new Excel
   blank, blank-sync names and an export check, which is more than these tasks
   need. Each type task adds a test that the comp_sheets app lists the new type
   as "unsupported" and does not crash.
9. **Sample coverage.** Add a fourth root sample,
   `SW_Required_Provided_DOEE_EISA438_SAMPLE_BmpTypes.xlsx`, built by
   `workbook/sample_bmp_types.py`. It is anonymous and generic: one federal or
   private site, two SDAs, and one CDA per structural BMP (CLAUDE.md). It has
   one BMP per new type/sub-type (12 rows) plus a ✓ treatment train (Grass
   Channel → Infiltration Trench). export-official.mjs loops over it like the
   other samples, so it also gets the MSI and AWDZ variants for free. Each type
   task appends its rows to the builder. The new-types analogue of
   populator/tools/edge_variant.py is `new_types_edge_variant.py` (Task 7). It
   covers an infiltration basin with d > dmax ("Out of Range"), an irrigated
   intensive roof with DL > 0, and a disconnection whose cap R binds.
   Afterwards: `python -m workbook.sample_bmp_types`,
   `python scripts/dump_reference.py`, add the file to
   tests/test_committed_samples_current.py and the formula-drift workflow, and
   update the CLAUDE.md "Fixture Naming" list.
10. **Cross-check (populator/tools/cross-check.ps1).** The General Retention
    comparisons (P, Q, R, T, U, O, V, W, Y and SDA totals) already cover every
    BMP by name. Each type adds its SWMP-BMP Calc cells to the `switch`:

    | Type | Sheet | Sv vs template | Rv vs template AQ − AN |
    |---|---|---|---|
    | Green Roof | 3.2 Green Roof | C35 vs AO | C36 |
    | Disconnection | 3.4 Impervious Surface Discon. | row by sub-type: D26..D29 vs AO (Sv := Rv) | same D cell |
    | Infiltration | 3.8 Infiltration | C49 vs AO | C50; also C48 "Out of Range" ⇔ template AV shows the dmax ✗ |
    | Grass Channel | 3.9 O-1 Grass Channel | D22 vs AO | E22 |
    | Rainwater Harvesting | — (no SWMP output) | covered by General Retention T only | — |

    The template read range `A6:CH55` widens to `A6:CX55`.
    export-official.mjs already passes `subType` in the manifest. The run must
    still report 0 mismatches.

## Task 0 — Populator warning when a project exceeds an official workbook's rows

### Findings (verified in the blanks)

| Workbook | Table | Rows | Evidence |
|---|---|---|---|
| General Retention | '1. Site Drainage Areas' SDAs | 9–25 = **17** | U9..U25 formulas; row 8 `=SUM(F9:F25)`; 'Site Data' `SUMIF($E$9:$E$25,…)`; 'Compliance Check Summary' B15..B31 |
| General Retention | '3. Detention' SDAs | 8–24 = **17** (↔ SDA rows 9–25) | B7 = SDA!D8, D7 `=SUM(D8:D24)` |
| General Retention | '2. BMP Data' BMP rows | 7–55 = **49** | B7..B55 formulas; names `DownstreamBMP` = X7:X55, `BMP_ID_Number` = B5:B55; SDA AM9 `SUMIF('2. BMP Data'!$C$7:$C$55,…)` |
| General Retention | DOEE quirk | '2. BMP Data' O7 uses `VLOOKUP(C7,'1. Site Drainage Areas'!$D$5:$E$21,2,FALSE)` | Under Tidal / Non-tidal MS4, a BMP in the 14th–17th SDA (rows 22–25) gets #N/A in O, then Y and SDA AY |
| SWDB | 'Drainage Areas' / 'BMPs' | 4–503 = **500** each | B503 formulas; 'BMPs (Import)' rows 2–501 = BMPs 4–503 |
| DDOT MEP (each phase) | DA rows | 12–44 = **33** | row 45 = DATOTAL (D45 label, E45 `=SUM(E12:E44)` …) |
| SWMP-BMP Calc | — | one file per BMP | no project limit (3.4 and 3.9 O-1 multi-row tables use one row per file) |
| RWH calculator | — | one per project | no table |

The General Retention BMP row count is `bmpRowsWithTreeRows(parsed).length`:
each tree class on a BMP adds a row. The template itself allows 50 BMP rows
(6–55) and 20 SDAs / 20 CDAs (Area_Summary 5–24 / 28–47), so a valid template
can already overflow DOEE's 17 SDAs / 49 rows.

### What happens today (populate.mjs `applyMapping`)

`rowsForTable` has no bound, so row i is written at `firstDataRow + i`.
`editSheetXml` creates missing rows and cells and skips formula cells with
only a `console.warn`. On overflow:
- **General Retention:** the 18th+ SDA lands in SDA row 26+, and 50th+ BMP rows
  land in '2. BMP Data' row 56+. Those rows are outside every DOEE formula and
  SUMIF, so they silently drop out of DOEE's totals. '3. Detention' row 25+
  gets stray CN values.
- **DDOT MEP:** the 34th DA is written into the **DATOTAL row 45**. A45/B45/C45/
  F45/G45/H45/L45 get values and **D45 "DATOTAL" is overwritten** with the
  natural area. The SUM cells are skipped. The 35th+ DA goes to rows 46+.
- **SWDB:** rows 504+ are written but never reach 'BMPs (Import)'.
- No user-visible warning in any case.

The comment in general-retention.mjs, "rows 7..24 available", is wrong: it is
7..55.

### Change

- Add an optional `maxRows` to the mapping table definitions: GR SDA 17, GR
  BMP 49, GR Detention 17, SWDB 500 / 500, MEP 33 per phase.
- In populate.mjs, write only the first `maxRows` rows. Push one warning per
  table naming the dropped SDAs / BMPs and the official limit, e.g. "General
  Retention '2. BMP Data' holds 49 BMP rows (7–55); 3 rows not written: …".
  Rows past the limit are dropped, not written, because writing them corrupts
  the MEP total row.
- General Retention build(): add a warning when the project is Tidal or
  Non-tidal MS4 and has more than 13 SDAs, citing the O7 VLOOKUP range.
- Fix the general-retention.mjs header comment.
- TDD (populator/tests): a synthetic parsed project with 18 SDAs and 50 GR
  rows (trees included) gives exactly the warnings, and no cell is written past
  row 25 / 55. A 34-SDA project leaves MEP D45 = "DATOTAL". SWDB at 501. MS4 +
  14 SDAs gives the VLOOKUP warning. Existing samples give no new warnings.
  Run all populator node tests and Playwright, then `node populator/build.js`.

## Task 1 — Shared groundwork (template + parsers; no new type is credited yet)

- workbook/builders/params.py: add Section 12 + `PARAMS_BMP2` (Decision 2),
  then section_header_rows.
- workbook/builders/bmp.py:
  - `BMP_PARAM_ROWS` with range names; `_ifs_bmp_param` supports both ranges.
  - Append zone banners, headers, row-5 tags and zone dividers for CI..CX.
    N_COLS = 102; widen `_apply_zone_dividers`. Data validations come with the
    type tasks.
  - Leave the D/E dropdowns unchanged until each type task adds its names.
- Every consumer of the BMP sheet width: cross-check.ps1 `A6:CH55`,
  validate_formula_shapes.py, tests/test_bmp_schema.py (86 → 102),
  comp_sheets / summary parsers' header maps, tests/test_structure.py.
- summary_calculator/src/parse.mjs `parseParams`: read PARAMS_BMP2 rows into
  `bmpDesign`, so the type and sub-type canonicalisers learn the new names.
  Mirror this in populator/src/parse.mjs, then run the sync script.
- TDD:
  - pytest: PARAMS_BMP2 values and range; AP/J/S/Z formulas for existing rows
    byte-identical to before; headers CI..CX; BMP_TYPES / sub-type formula1
    ≤ 255 characters.
  - node: params-range test pins both ranges.
  - backward-compat and old-schema tests unchanged.
- Regenerate all samples and `dump_reference.py`. The diff must be the new
  empty columns and PARAMS section only. Committed sample values for existing
  cells must be unchanged.

## Task 2 — Grass Channel (cheapest: one input, PARAMS multiplier)

- Template: D adds `Grass Channel`; E adds `Amended Soils`. PARAMS rows 105/106.
  Add the gated CX term to AO. AV branch: shared CDA, else "—". The sheet has
  no check; the §3.9 depth and CDA rules need geometry the template does not
  hold, see Open question 8.
- General Retention: `_bmpGroup` → `Grass Channel` / `Grass Channel - Amended
  Soils`; S = AO.
- SWMP-BMP Calc: `typeToSheet['Grass Channel'] = '3.9 O-1 Grass Channel'`;
  C22 = "Yes" (Amended Soils) or "No"; D22 = Sv. Add the type to `skipIf`
  SUPPORTED and remove it from the "NOT populated" header list.
- SWDB: J `Open Channel`; K `Grass channel` / `Grass channel - amended soils`.
- Engine: `grassChannel {sv}`; `grassChannelRv(sv, amended)`; aggregate dispatch.
- Template MEP mirror AI adds Grass Channel AO.
- Deck (summary_calculator/src/render.mjs): one page like `_renderWetSwale`,
  showing Sv = DesignStorm and Rv = 0.1 / 0.3·Sv. Footer "DOEE Guidebook §3.9
  O-1 Grass Channel; SWMP-BMP Calc '3.9 O-1' E22". Note that DOEE General
  Retention counts V = MIN(R, S) − T as "treated" volume, while §3.9.8 says
  grass channels are not a TSS practice (Open question 1).
- Sample BmpTypes: create the builder with SDA-1, CDA-GC-1 / CDA-GC-2 and the
  two Grass Channel rows.
- Cross-check: switch entry D22 / E22.
- TDD list:
  - pytest: AO = CX; AQ = 0.1·CX and 0.3·CX; AS = MIN(AQ, CF); an unknown
    sub-type gives AO = 0; a CX value on another type's row is ignored; AV
    "—" / shared CDA.
  - node engine: `grassChannelRv`; parse reads CX; aggregate Sv/Rv equals the
    template (dump_reference).
  - populator: GR F/S; SWMP C22/D22; SWDB J/K/V; no "no credit" warning.
  - comp sheets lists the type as unsupported.
  - Real Excel: export-official + cross-check, 0 mismatches.

## Task 3 — Rainwater Harvesting (one input; separate RWH calculator)

- Template: D adds `Rainwater Harvesting` (sub-type "—"). PARAMS row 98. Add
  the gated CO term to AO. AV: "✗ RWH Sv missing (DOEE RWH calculator)" when
  CO is blank, then shared CDA, else "—".
- General Retention: F `Rainwater Harvesting`; S = AO (the calculator's Sv);
  J–N = CDA as for every BMP (§3.3.4).
- SWMP-BMP Calc: no output for RWH ('3.3' has no cells). Leave the type out of
  `typeToSheet`; a tree count on the row still produces the tree-sheet file.
- SWDB: J/K `Rainwater Harvesting` / `Rainwater harvesting`; V = Sv.
- RWH calculator mapping: keep the current behaviour (blank emitted when an
  RWH BMP exists) unless Open question 5 is answered "fill it".
- Engine: `rwh {sv}`; Sv = Rv = CO.
- Deck: one page. It shows the entered Sv and states that it must equal the RWH
  calculator's 'Storage Volume Results (in ft3)' row 20 value for the chosen
  cistern. Cite §3.3.4 and §3.3.8.
- Sample BmpTypes: add an RWH row on its own roof CDA.
- Cross-check: General Retention only.
- TDD list:
  - pytest: AO = CO, AQ = CO, cap at CF; AV message when CO is blank.
  - node: parse + aggregate; populator GR F/S and SWDB.
  - The SWMP fan-out emits no RWH file. The RWH calculator is still emitted.
  - Real-Excel cross-check, 0 mismatches.

## Task 4 — Impervious Surface Disconnection (rate × SAp; DOEE col G)

- Template: D adds `Impervious Surface Disconnection`; E adds `D-1 (A/B)`,
  `D-1 (C/D)`, `D-2`, `D-3`. PARAMS rows 99–102. CP input; CQ = rate·CP/100.
  AO += CQ (Sv := Rv).
- AV, in this order:
  1. shared CDA;
  2. "⚠ SAp < 150 SF" (Table 3-8);
  3. "⚠ D-1 soil ≠ CDA HSG" when the D-1 (A/B) / (C/D) choice disagrees with
     the CDA's dominant HSG (Open question 9; drop this rule if the user says
     no);
  4. "✓".

  The receiving area is compacted or natural cover, not "BMP" cover, so there
  is no footprint check.
- General Retention: F is one of the four `Disconnection to …` names, G = CP
  (new derivation `disconnectionArea`), S = AO (Open question 2). DOEE T =
  MIN(rate·G, R) equals template AS.
- SWMP-BMP Calc: `typeToSheet` → '3.4 Impervious Surface Discon.'. Write C26,
  C27, C28 or C29 (by sub-type) = SAp.
- SWDB: J `Impervious Surface Disconnection`; K = the four SWDB names; W = SAp;
  V = Sv (= Rv).
- Engine: `disconnection {sap}`; `disconnectionRv(subType, sap)`.
- Deck page: Rv = rate × SAp / 100 and the rate table. Note that DOEE treats
  the D-1/D-3 area as compacted cover and the D-2 area as natural cover in the
  CDA (§3.4.8, SWMP 3.4 text box).
- Sample BmpTypes: four rows, each with its own CDA holding the impervious
  source and the receiving area as compacted or natural cover.
- Cross-check: switch entry picks D26..D29 from `subType`.
- TDD list:
  - pytest: CQ for each sub-type; AO = AQ = CQ; cap at CF; AV warnings.
  - node: rate per sub-type; parse.
  - populator: GR F/G/S, SWMP cell per sub-type, SWDB J/K/W/V.
  - Real-Excel cross-check, 0 mismatches.

## Task 5 — Green Roof (Sv formula, irrigation sub-type)

- Template: D adds `Green Roof`; E adds `Extensive`, `Intensive`, `Intensive
  Irrigated`. The sub-types encode both the SWMP irrigation dropdown and the
  SWDB Extensive/Intensive type, and stop an extensive roof from being
  irrigated (§3.2.5). PARAMS rows 95–97. CI..CN as in Decision 3; AO += CN.
- AV, in this order:
  1. "✗ media d < 3 in" (E30 / Eq. 3.1);
  2. shared CDA;
  3. "⚠ CDA impervious > roof area (1:1)" (§3.2.1; Open question 4, warning
     only, no change to credit);
  4. footprint (CDA BMP cover vs CI);
  5. "✓".
- General Retention: F `Green Roof`; S = AO.
- SWMP-BMP Calc: '3.2 Green Roof' C29 = CI, C30 = CJ, C31 = CK, C32 = CL
  (0 when blank), C33 = CM, C34 = "Irrigated" for `Intensive Irrigated`, else
  "Non-irrigated" (the dropdown's own spelling).
- SWDB: J `Green Roof`; K `Extensive green roof` (Extensive) or `Intensive
  green roof` (both Intensive sub-types); V = Sv.
- Engine: `greenRoof {…}`; `greenRoofSv({sa, dIn, eta1, dlIn, eta2, irrigated})`.
- Deck page: Eq. 3.1 with the irrigation factor; MWR defaults flagged when
  not overridden (like the HSG-default Ksat warning).
- Sample BmpTypes: three roofs; the edge variant has DL > 0 and a non-default ŋ2.
- Cross-check: C35 / C36.
- TDD list:
  - pytest: CN for all three sub-types (Excel numbers above: 33.33 / 16.67);
    blank DL; AV order.
  - node: `greenRoofSv`; parse; populator SWMP C29..C34, GR, SWDB.
  - Real-Excel cross-check, 0 mismatches.

## Task 6 — Infiltration (Sv + dmax check, Ksat)

- Template: D adds `Infiltration`; E adds `Trench`, `Basin`. PARAMS rows
  103/104. CR..CW as in Decision 3. The CT default follows PP col I
  (dominant-HSG PARAMS_Ksat). AO += CW.
- AV, in this order:
  1. "✗ Ksat < 0.1 ft/d" (E43; same threshold and wording style as
     BIO_KSAT_MSG);
  2. "✗ d > dmax (72-hour)" (= C48 "Out of Range");
  3. "✗ Basin ponding > 2 ft" (§3.8.4; Open question 7);
  4. shared CDA;
  5. footprint vs CR;
  6. "✓".
- General Retention: F `Infiltration`; S = AO.
- SWMP-BMP Calc: '3.8 Infiltration' C40 = CR, C41 = CU, C42 = CS, C43 = CT
  (written when > 0, with the default-Ksat warning as for PP/Bio), C46 =
  "Trench" / "Basin". C44 and C45 are not written (blank defaults 0.083 / 3).
- SWDB: J `Infiltration`; K `Infiltration trench` / `Infiltration basin`; V = Sv.
- Engine: `infiltration {…}`; `infiltrationDmax`, `infiltrationSv`; extend
  `defaultKsat` / `KSAT_SUBTYPES` (populator bmp-sv.mjs and the engine).
- Deck page: Eqs. 3.11/3.12 and 3.15/3.16, with the dmax check.
- Sample BmpTypes: Trench (downstream of Grass Channel, ✓ train) and Basin. The
  edge variant has a basin with d > dmax.
- Cross-check: C49 / C50, plus C48 vs the template AV dmax message.
- TDD list:
  - pytest: CV, CW for trench and basin (Excel numbers above: 3.75 / 420.75,
    1.5 / 1020.75); blank Type = trench; AV order.
  - node: functions, parse, Ksat default and warning.
  - populator: SWMP cells, GR, SWDB.
  - Real-Excel cross-check, 0 mismatches.

## Task 7 — Edge variant and full cross-check

- `populator/tools/new_types_edge_variant.py` (from the BmpTypes sample) is
  called by export-official.mjs as variant "NewTypesEdge". It covers:
  - an irrigated roof with DL > 0;
  - a basin with d > dmax;
  - a disconnection whose CDA is so small that R binds (T = R);
  - an RWH Sv larger than R.
- The full run of `export-official` + `cross-check.ps1` must report 0
  mismatches.
- Template MEP mirror AI: confirm it sums AO for all five new types (added
  per task).

## Task 8 — Education and docs

- education/src/render-edu.mjs: one four-block page per new type (Overview /
  Why / Formula / Worked), each worked from the BmpTypes sample. Each page notes
  that the DOEE spreadsheet is the authoritative compliance source.
- Rebuild the dists: `node summary_calculator/build.js`, `node
  populator/build.js`, `node education/build.js`, `node comp_sheets/build.js`.
  Playwright smoke for all four apps.
- CLAUDE.md:
  - "Repo Shape" populator line: the new SWMP sheets.
  - "Fixture Naming": add BmpTypes.
  - A short "Key distinctions" note on Disconnection Sv := Rv and Grass Channel
    Sv = DesignStorm.
- README: no new docs/ or summary/ files, so no table change.

## Task order and sizing

| Order | Task | Why here |
|---|---|---|
| 0 | Row-limit warnings | Independent, certain, small; fixes silent data loss today |
| 1 | Groundwork (PARAMS_BMP2, CI..CX, parsers) | Every type needs it; no numbers change |
| 2 | Grass Channel | One input, existing multiplier path |
| 3 | Rainwater Harvesting | One input; no SWMP sheet |
| 4 | Disconnection | One input + rate; new GR column G |
| 5 | Green Roof | Formula + 3 sub-types |
| 6 | Infiltration | Formula + check + Ksat default |
| 7 | Edge variant + full cross-check | Needs all types |
| 8 | Education + docs + dists | Last |

Each of Tasks 2–6 is one implementer: template, engine, populator, deck, sample
rows and cross-check entry for one type, all TDD. Each task's merge gate is:
pytest, `validate_formula_shapes.py`, `validate_doee_calc_parity.py`, all node
suites, Playwright, and a real-Excel cross-check with 0 mismatches.

## Open questions (do not guess — need a decision)

1. **Grass Channel "treated" volume.** DOEE General Retention gives a grass
   channel V = MIN(R, S) − T (Excel: S 1000 → V 900) and adds it to W and the
   SDA "treated" total AT. Guidebook §3.9.8 says grass channels are not an
   accepted TSS practice. The populator must write exactly what DOEE expects,
   so the template mirror will match DOEE (V 900). Should the deck add a note
   that this V is not TSS treatment?
2. **Disconnection S.** DOEE T ignores S (it uses G). S still feeds V (0
   either way) and '3. Detention' E via SDA AR, the detention storage credit.
   Proposal: S = template AO = Rv, since §3.4.8 says to subtract the retention
   value for peak flow. The alternative is to leave S blank and set AO = 0.
   Which one?
3. **Grass Channel Sv source.** DOEE says "SWRv or other design storm volume"
   (a user value). Keep CX as a plain input (proposed), or default it to the
   CDA's SWRv at the PROJECT retention depth? DOEE '3. Detention' also counts
   the whole S as detention storage, which the template mirrors via AO.
   Confirm that this is acceptable.
4. **Green Roof 1:1 CDA rule** (§3.2.1, "retention value calculations cannot
   utilize a CDA with more than a 1:1 ratio"). Neither DOEE calculator enforces
   it. Proposal: AV warning only, with no cap on R. Should the template cap R
   instead?
5. **RWH calculator.** Should the populator fan out one RWH calculator per RWH
   BMP with Input!L7/L9 = CDA impervious / compacted? And L15/L17 (upstream
   retention / overflow)? L17 roughly matches the template's upstream volume
   CE, but not exactly (CE = Σ U at 1.7″). Or keep the blank as is (proposed
   default)?
6. **Infiltration Ksat default.** DOEE requires field-verified Ksat (§3.8.1,
   App. P). Follow the PP/Bio precedent (HSG default plus a warning), or
   require an input and give no default?
7. **Guidebook-only checks** that the sheets do not have: basin ponding ≤ 24 in
   (§3.8.4); infiltration CDA < 2 ac; disconnection SAp ≥ 150 SF and rooftop
   CDA ≤ 1,000 SF; grass channel CDA ≤ 2.5 ac. Which should be ✗ (fail), which
   ⚠ (warn), and which omitted?
8. **Grass channel hydraulics** (flow depth ≤ 4 in, 9-min residence) need
   channel geometry the template does not hold. Out of scope?
9. **Disconnection D-1 soil.** The user picks A/B or C/D. Warn when it
   disagrees with the CDA's dominant HSG?
10. **EISA.** The new types flow into the EISA BMP credit through AS (no
    underdrain): green-roof ET, RWH harvest, infiltration, disconnection, and
    the grass channel's 10/30 %. Confirm that all five count as EISA retention.
11. **DOEE General Retention O7 VLOOKUP range** (D5:E21): in an MS4 project,
    SDAs 14–17 get #N/A. Task 0 only warns. Should the populator also refuse
    to emit, or emit with the warning (proposed)?
