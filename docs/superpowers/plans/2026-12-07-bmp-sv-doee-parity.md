# BMP Sv DOEE-Parity + Swale Wedge Fix — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make every BMP storage-volume (Sv) and retention-value (Rv) number in the template workbook, the three JS apps, and the populator match the official DOEE formulas, with one user-approved option: the Dry Swale "Actual" toggle, which uses a geometrically correct check-dam wedge in place of DOEE's `SAavg × d_pond` ponding term.

**Architecture:** The template workbook (`workbook/builders/bmp.py`) is the source of truth for formulas. The JS engine (`summary_calculator/src/calc.mjs`, byte-synced to `education/src/`) mirrors it. The populator computes the same Sv for the official sheets' Sv input cells and writes the correct inputs into the per-BMP SWMP-BMP Calc. All three JS parsers must read the **current 81-column BMP layout** (they currently read the old 66-column positions — see Bug P0).

**Tech Stack:** Python 3 + openpyxl + pytest (workbook); vanilla ES modules + `node --test` + Playwright (apps).

---

## Audit findings (verified 2026-12-07 against the official files, in Excel)

Official sources:
- `docs/doee_spreadsheet_calculators/2020 SWMP-BMP Calc Spreadsheet 11-30-2020.xlsm`
  - `3.5 Permeable Pavement`: `Sv = Ap·(dp·ηr + Ksat·tf)` (C65), `Sump Sv = Ap·(dsump·ηr + Ksat·tf)` (C66), Rv: Enhanced = Sv; Standard = 5·Ap/100; Underdrained Enhanced = Sump Sv + 5·Ap/100 (C67). ηr = 0.4, tf = 0.083 d.
  - `3.6 Bioretention`: `Sv = SAbot·(dmedia·0.25 + (dgravel + dsump)·0.4) + SAavg·dponding` (C67); `SAavg = (SAtop+SAbot)/2`; Rv = 0.6·Sv for Standard, Sv otherwise (C74).
  - `3.9 O-2 Dry Swale`: `Sv = SAbot·(dmedia·0.25 + dgravel·0.4) + SAavg·dponding` (C37); `Rv = 0.6·Sv` (C38). **No check-dam wedge.**
- Guidebook (`summary/chapters/doee_guidebook/ch03_bmp_specifications.md`, Eq. 3.5 / 3.23): `dmedia` = filter media **including mulch layer**; `dgravel` = underdrain + storage gravel **including choker stone**. Wet swale Rv = 0.1·Sv, Dry swale 0.6·Sv, Grass channel 0.1·Sv.

| ID | Where | Bug | Fix |
|---|---|---|---|
| P0 | `summary_calculator/src/parse.mjs`, `education/src/parse.mjs`, `populator/src/parse.mjs` `parseBmp` | Reads BMP columns by the **old 66-col** positions on the new 81-col template. On the TwoMethods sample, `dMedia`←d_topsoil, `dGravel`←n_media, `dPond`←d_gravel, swale `invUs`←"✗ SA:CDA below min". Every Bio/Swale number in all three apps is wrong on current workbooks. | Resolve columns by **row-4 header label** on the new schema; keep the old-schema fixed positions for the frozen backward-compat fixture. |
| W1 | `bmp.py` AO (Sv Total) | Dry Swale adds the wedge (CB/CC) **on top of** AC, which already contains `SAavg·d_pond` → ponding double-counted (TwoMethods: 342 cf vs DOEE 182 cf). | DOEE mode: AO = AC (Eq 3.23 exactly). Actual mode: replace the pond term with the wedge. |
| W2 | `bmp.py` CC (Sv Actual) | Uses the uncapped triangle `½·(H/S)·H·w`, which overstates storage whenever spacing `X < H/S` (the wedge would run past the upstream dam). | Truncated wedge (see formula below). |
| W3 | `bmp.py` CB (Sv DOEE) | Labelled "DOEE" but is a capped-triangle wedge DOEE never uses. | CB becomes DOEE pond = `P·AA` (SAavg × d_pond). |
| W4 | `bmp.py` AC (Bio/Swale Sv) | Omits mulch/topsoil (Q) from media and choker (T) from gravel. | `O·((Q+R)·S + (T+U)·Z) + P·AA`. |
| W5 | `bmp.py` K (PP Sv) | Omits DOEE's `Ksat·tf` infiltration-during-fill term. | `F·(G·J + I·0.083)`. |
| W6 | `bmp.py` AQ (Rv uncapped) | PP Underdrained Enhanced uses 0.6·Sv; DOEE says `Sump Sv + 5 cf/100 sf`. | Special-case in AQ. |
| S1 | `workbook/sample_two_methods.py` | Swale `SA_top = 4` (that's the width), BMP footprint 150 sf for an 80×4 ft swale; bios fail sizing checks (d_gravel 0.5 < 1.0 min; freeboard −0.45). | Realistic geometry that passes every sizing check. |
| J1 | `calc.mjs bioSizingSv` | Pond = `saBot·dPond` (not DOEE `SAavg·dPond`); no mulch/choker. | Match W4. |
| J2 | `calc.mjs drySwaleSizingSv` | Silently replaces ponding with capped wedge whenever geometry is present; ignores the CA toggle. | Match W1–W3 with a `method` argument. |
| J3 | `calc.mjs ppSizingSv` + aggregate | No `Ksat·tf`; no Underdrained-Enhanced Rv rule. | Match W5/W6. |
| J4 | `aggregate.mjs` defaults | `DEFAULT_BIO_DESIGN.nMedia = 0.40` (DOEE 0.25). | 0.25. |
| X1 | `populator/src/mappings/general-retention.mjs` + `swdb-prow.mjs` `_computeSv` | Same bugs as J1–J4 (saBot pond, nMedia 0.40 default, no PP Ksat·tf); writes compliance Sv into `'2. BMP Data'!S` and SWDB `V`. | Use one shared DOEE Sv helper. |
| X2 | `populator/src/mappings/swmp-bmp-calc.mjs` | Bio writes only C61/C63 (no mulch/choker/sump/Ksat); PP never writes dsump (C59) or Ksat (C60); Dry swale writes media/gravel without mulch/choker. | Write DOEE-defined inputs (below). Warn on Dry Swale "Actual". |

### Exact formulas (row r; 81-col BMP sheet)

Column key: F Ap, G dp, H d_sump(PP), I Ksat(PP), J ηr, K PP Sv, N SA_top, O SA_bot, P SA_avg, Q d_topsoil (mulch), R d_media, S η_media, T d_choker, U d_gravel, V Underdrain, Y d_grv below UD (sump), Z η_gravel, AA d_pond, AB Ksat(bio), AC Bio Sv, AN Tree Rv, AO Sv Total, AP Ret. Multiplier, AQ Rv Uncapped, BG w_s, BU H_cd, BV X_cd, BX slope S, BY N_cd, CA Swale Method, CB, CC.

```
K  (PP Sv)          = IFERROR(F*(G*J + I*0.083), 0)
AC (Bio/Swale Sv)   = IFERROR(O*((Q+R)*S + (T+U)*Z) + P*AA, 0)
CB (Pond Sv DOEE)   = IF(D<>"Dry Swale","", P*AA)
CC (Pond Sv Wedge)  = IF(D<>"Dry Swale","", IF(<any of BY,BX,BU,BV,BG blank or BX=0>,"",
                        BY*BG*IF(BV>=BU/BX, BU^2/(2*BX), BV*(BU - BX*BV/2))))
AO (Sv Total)       = IFERROR(K + AC + AG
                        + IF(AND(D="Dry Swale", CA="Actual", ISNUMBER(CC)), CC - CB, 0), 0)
AQ (Rv Uncapped)    = IFERROR(IF(AND(D="Permeable Pavement", E="Underdrained Enhanced"),
                        F*(H*J + I*0.083) + 5*F/100,
                        AO*AP) + AN, 0)
```

Wedge geometry (rectangular channel of bottom width w, check-dam height H, spacing X, slope S): water surface is level at the dam crest; depth falls from H at the dam to 0 at distance H/S upstream. If X ≥ H/S the full triangle fits: area `H²/(2S)`. If X < H/S the upstream dam truncates it into a trapezoid with depths H and H − S·X: area `X·(H − S·X/2)`. Volume per dam = area × w; total = N_cd × that.

Headers: CB → `"Pond Sv DOEE (CF)"`, CC → `"Pond Sv Wedge (CF)"`. CA dropdown values stay `DOEE` / `Actual`, default `DOEE`.

### Hand-checked expected values (used by tests)

Wedge, H=1, S=0.01, X=40, w=4, N=2: H/S = 100 > 40 → per dam `40·(1 − 0.01·40/2) = 32 ft²` × 4 = 128 cf → **256 cf**.
Wedge, H=0.5, S=0.04, X=12.5, w=4, N=10 (user's swale sample, PB9-SWALE10): H/S = 12.5 = X → `0.25/(0.08) = 3.125 ft²` × 4 = 12.5 cf → **125 cf**.
Wedge, H=1, S=0.01, X=150 (> H/S), w=4, N=1: full triangle `1/(0.02) = 50 ft²` × 4 → **200 cf**.

---

## Task 1: Template formulas — Sv/Rv parity + wedge (W1–W6)

**Files:**
- Modify: `workbook/builders/bmp.py` (header list ~L133–134; `_populate_pp`/K formula; AC formula ~L290; AO ~L325; AQ; `_populate_swale_method` ~L537–560)
- Modify: `tests/test_bmp_swale_methods.py`, plus any of `tests/test_bmp*.py` that pin the old K/AC/AO/AQ/CB/CC strings
- Modify: `scripts/validate_formula_shapes.py` (AC token list ~L141–155 → new shape; bio JS tokens are updated in Task 4 — leave those)
- Modify: `docs/superpowers/specs/2026-11-05-workbook-template-overhaul-design.md` (§ Sv Total / CB / CC lines ~91–98: replace with the formulas above and a note that CA=Actual is a user-approved deviation from DOEE Eq 3.23)

- [ ] **Step 1: Write failing tests** in `tests/test_bmp_swale_methods.py` (replace `test_sv_doee_capped_wedge` and `test_sv_actual_uncapped_wedge`):

```python
def _f(wb, col):
    return wb["BMP"].cell(row=6, column=col).value

def test_cb_is_doee_pond_term(wb):
    f = _f(wb, 80)
    assert "P6*AA6" in f.replace(" ", "")
    assert "BY6" not in f

def test_cc_is_truncated_wedge(wb):
    f = _f(wb, 81).replace(" ", "")
    assert "BU6^2/(2*BX6)" in f
    assert "BV6*(BU6-BX6*BV6/2)" in f
    assert "BV6>=BU6/BX6" in f

def test_ao_replaces_pond_only_when_actual(wb):
    f = _f(wb, 41).replace(" ", "")
    assert 'AND(D6="DrySwale",CA6="Actual",ISNUMBER(CC6)),CC6-CB6,0)' in f.replace("Dry Swale","DrySwale").replace(" ","")

def test_ac_includes_mulch_and_choker(wb):
    f = _f(wb, 29).replace(" ", "")
    assert "O6*((Q6+R6)*S6+(T6+U6)*Z6)+P6*AA6" in f

def test_pp_sv_has_ksat_tf(wb):
    f = _f(wb, 11).replace(" ", "")
    assert "F6*(G6*J6+I6*0.083)" in f

def test_aq_pp_underdrained_rule(wb):
    f = _f(wb, 43).replace(" ", "")
    assert 'E6="UnderdrainedEnhanced"' in f.replace("Underdrained Enhanced","UnderdrainedEnhanced")
    assert "F6*(H6*J6+I6*0.083)+5*F6/100" in f

def test_headers(wb):
    ws = wb["BMP"]
    assert ws.cell(row=4, column=80).value == "Pond Sv DOEE (CF)"
    assert ws.cell(row=4, column=81).value == "Pond Sv Wedge (CF)"
```

Also add a numeric wedge test that evaluates the CC formula logic in Python (mirrors Excel; protects the geometry):

```python
def wedge(N, w, H, X, S):
    return N * w * (H**2 / (2*S) if X >= H/S else X * (H - S*X/2))

@pytest.mark.parametrize("args,expected", [
    ((2, 4, 1.0, 40, 0.01), 256.0),
    ((10, 4, 0.5, 12.5, 0.04), 125.0),
    ((1, 4, 1.0, 150, 0.01), 200.0),
])
def test_wedge_geometry(args, expected):
    assert wedge(*args) == pytest.approx(expected)
```

- [ ] **Step 2:** `python -m pytest tests/test_bmp_swale_methods.py -q` → new tests FAIL.
- [ ] **Step 3:** Implement the formulas exactly as in "Exact formulas" above, in `bmp.py`. Update the CB/CC docstrings and comments. Update header strings. Keep `IFERROR` wrappers and blank-row behaviour (blank rows must still evaluate to 0 / "").
- [ ] **Step 4:** Update `scripts/validate_formula_shapes.py` AC token list to `['O{r}','*','(','(','Q{r}','+','R{r}',')','*','S{r}','+','(','T{r}','+','U{r}',')','*','Z{r}',')','+','P{r}','*','AA{r}']` and its comment.
- [ ] **Step 5:** `python -m pytest tests -q` → all pass (fix any other tests that pinned the old formula strings — update them to the new DOEE shapes, never loosen them).
- [ ] **Step 6:** Update the overhaul spec doc lines as described. Commit:
```bash
git add workbook/builders/bmp.py tests scripts/validate_formula_shapes.py docs/superpowers/specs/2026-11-05-workbook-template-overhaul-design.md
git commit -m "fix(workbook): BMP Sv/Rv match DOEE formulas; truncated check-dam wedge for swale Actual mode"
```

## Task 2: Sample fixtures (S1) + regenerate all workbooks

**Files:**
- Modify: `workbook/sample_two_methods.py`
- Regenerate: `SW_Required_Provided_DOEE_EISA438.xlsx`, `..._SAMPLE_MinnesotaAve.xlsx`, `..._SAMPLE_Trail.xlsx`, `..._SAMPLE_TwoMethods.xlsx` (find the generator entry points in `workbook/` — e.g. `python -m workbook.build`, `python -m workbook.sample`, `python -m workbook.sample_trail`, `python -m workbook.sample_two_methods`; check each file's `__main__`).
- Never touch `summary_calculator/tests/fixtures/minnesota-ave-pre-geometry.xlsx`.

TwoMethods target geometry (each swale identical, only CA differs):
- CDA_Proposed per swale: Impervious Vehicular 4000 sf + BMP footprint **320 sf** (= 80 × 4); CDA_Existing: Impervious Vehicular 4320 sf.
- Swale: L=80, w=4, side 3:1, d_pond (AA) = 1.0 = H_cd, X_cd=40, inv 100.0 → 99.2 (S=0.01), top-of-grade 102.0/101.2, SA_top (N) = 80 × (4 + 2·3·1.0) = **800**, d_topsoil 0.167, d_media 2.0, d_choker 0.25, d_gravel **1.0**.
- Bios: CDA per bio Impervious Vehicular 3000 + BMP 150; d_gravel **1.0**; curb-cut elev **101.0**, sidewalk **101.25** (ponding elev 100.5 + 15-yr head 0.25 = 100.75 → freeboard 0.25 = min).

Expected (hand-computed; the controller verifies in Excel after this task):
- Swale AC = 320·((0.167+2)·0.25 + (0.25+1)·0.4) + 560·1 = 320·1.04175 + 560 = **893.36 cf**; CB = 560; CC = **256**.
- DOEE swale AO = **893.36**; Actual swale AO = 893.36 − 560 + 256 = **589.36**.
- Every row's Sizing Check (col AV) shows "✓" and freeboard ≥ min.

- [ ] **Step 1:** Add a pytest (e.g. `tests/test_sample_two_methods.py`) asserting the sample's input cells: N=800 for swale rows, U=1.0, CA values "DOEE"/"Actual", CDA BMP footprint 320. Run → FAIL.
- [ ] **Step 2:** Edit `sample_two_methods.py` (update the module docstring/comments to describe the DOEE-vs-wedge comparison, not "capped vs uncapped"). Run → PASS.
- [ ] **Step 3:** Regenerate all four workbooks; `python -m pytest tests -q` → all pass.
- [ ] **Step 4:** Commit: `git commit -m "fix(workbook): realistic TwoMethods geometry; regenerate template and samples"`.

## Task 3: Parser reads the 81-column BMP layout (P0)

**Files:**
- Modify: `summary_calculator/src/parse.mjs` (`parseBmp`, ~L160–240)
- Test: `summary_calculator/tests/parse.test.mjs`
- Then run `bash scripts/sync-education-engines.sh` (copies to `education/src/`)
- Modify: `populator/src/parse.mjs` (same shape; port the same change)
- Test: `populator/tests/populate.test.mjs` (or a new `populator/tests/parse.test.mjs`)

Design: in the new schema (row 4 col A == "BMP Name"), build `const col = {}` from row 4 header labels (trimmed) → 1-based column index, and read fields by label. Keep the existing hard-coded indices **only** for the old schema branch (frozen backward-compat fixture). Field → header label (row 4):

| Field | Label |
|---|---|
| pp.sa | `PP SA Aₚ (SF)` |
| pp.dReservoir | `PP dp (ft)` |
| pp.dSump | `PP d_sump (ft)` |
| pp.ksat | `PP Ksat (ft/d)` |
| bio/swale.saTop | `SA top (SF)` |
| bio/swale.saBot | `SA bot (SF)` |
| bio/swale.dTopsoil | `d_topsoil (ft)` |
| bio/swale.dMedia | `d_media (ft)` |
| bio/swale.dChoker | `d_choker (ft)` |
| bio/swale.dGravel | `d_gravel (ft)` |
| bio.underdrain | `Underdrain` |
| bio.dSump | `d_grv below UD (ft)` |
| bio/swale.dPond | `d_pond (ft)` |
| bio.ksat | `Ksat (ft/d)` |
| bio.topElev | `Bio surface elev (ft)` |
| bio.pondElev | `Bio ponding elev (ft)` |
| bio.head15 | first `15-yr head (ft)` (bio zone, col AY) |
| bio.sidewalkElev | `Min sidewalk elev (ft)` |
| bio.curbCutElev | `Min curb-cut elev (ft)` |
| swale.length | `Swale L_s (ft)` |
| swale.bottomWidth | `Swale w_s (ft)` |
| swale.sideSlope | `Side slope (H:V)` |
| swale.topUs / topDs | `Top-grade US (ft)` / `Top-grade DS (ft)` |
| swale.invUs / invDs | `Invert US (ft)` / `Invert DS (ft)` |
| swale.checkDamHeight | `H_cd (ft)` |
| swale.checkDamSpacing | `X_cd (ft)` |
| swale.method | `Swale Method` (default `'DOEE'` when blank) |
| trees.* | `# Planted Small` … `# Preserved Heritage` |

Duplicate labels (`15-yr head (ft)`, `# obs wells / cleanouts`, `UD invert (ft)`) exist in both the bio and swale zones: resolve the bio one as the first occurrence and the swale one as the occurrence after `Swale L_s (ft)`. Numeric fields: non-numbers (e.g. "✗ …" strings, "") → `null` for optional geometry, `0` for required depths/areas. Old-schema rows keep their current fields; set `dTopsoil = 0, dChoker = 0, dSump = 0, ksat = 0, method = 'DOEE'` there so downstream math is unchanged for old workbooks.

- [ ] **Step 1: Failing test** (summary_calculator/tests/parse.test.mjs) using the regenerated `SW_Required_Provided_DOEE_EISA438_SAMPLE_TwoMethods.xlsx` (load it the same way the file already loads fixtures):

```js
test('parseBmp reads 81-col layout by header label (TwoMethods)', () => {
  const bmps = parseWorkbook(twoWb).bmps;
  const bio = bmps.find(b => b.name === 'BMP-01-BIO-A');
  assert.equal(bio.bio.saTop, 150);
  assert.equal(bio.bio.dTopsoil, 0.25);
  assert.equal(bio.bio.dMedia, 2);
  assert.equal(bio.bio.dChoker, 0.25);
  assert.equal(bio.bio.dGravel, 1);
  assert.equal(bio.bio.dPond, 0.5);
  const sw = bmps.find(b => b.name === 'BMP-04-SW-ACT');
  assert.equal(sw.swale.saTop, 800);
  assert.equal(sw.swale.saBot, 320);
  assert.equal(sw.swale.length, 80);
  assert.equal(sw.swale.bottomWidth, 4);
  assert.equal(sw.swale.invUs, 100);
  assert.equal(sw.swale.invDs, 99.2);
  assert.equal(sw.swale.checkDamHeight, 1);
  assert.equal(sw.swale.checkDamSpacing, 40);
  assert.equal(sw.swale.method, 'Actual');
  assert.equal(bmps.find(b => b.name === 'BMP-03-SW-DOEE').swale.method, 'DOEE');
});
```
Note: `saBot` is a formula cell (SUMIFS); openpyxl-written files have **no cached values**. If SheetJS returns undefined for formula cells, the parser must fall back to computing SA_bot as the SUMIFS of `CDA_Proposed` rows with land use "BMP" matching the row's SDA_ID + CDA_ID (the parser already reads CDA_Proposed) — test this explicitly. Same for `SA_avg` (derive `(saTop+saBot)/2` in the engine, never read col P).

- [ ] **Step 2:** `cd summary_calculator && node --test tests/parse.test.mjs` → FAIL.
- [ ] **Step 3:** Implement. Ensure `backward-compat.test.mjs` still passes unchanged.
- [ ] **Step 4:** `node --test tests/*.test.mjs` → all pass. `bash scripts/sync-education-engines.sh`; `cd education && node --test tests/*.test.mjs` → pass.
- [ ] **Step 5:** Port to `populator/src/parse.mjs` with a matching test; `cd populator && node --test tests/*.test.mjs` → pass.
- [ ] **Step 6:** Commit: `git commit -m "fix(parse): read BMP sheet by header label on the 81-column template"`.

## Task 4: JS calc engine parity (J1–J4)

**Files:**
- Modify: `summary_calculator/src/calc.mjs` (`ppSizingSv`, `bioSizingSv`, `drySwaleSizingSv`), `summary_calculator/src/aggregate.mjs` (`_svForBmp`, `_rvForBmp`, `DEFAULT_BIO_DESIGN`)
- Modify: `scripts/validate_formula_shapes.py` (JS token lists for bioSizingSv / any swale entry)
- Test: `summary_calculator/tests/calc.test.mjs`, `aggregate.test.mjs`; update `tests/test_calc_mjs_against_doee_hand_calcs.py` expectations only if they encoded the old non-DOEE math (cite the DOEE equation in a comment when changing).
- Sync: `bash scripts/sync-education-engines.sh`

New signatures (object args):

```js
export const PP_TF_DAYS = 0.083;
export function ppSizingSv({ sa, dReservoir, nReservoir, ksat = 0 })
  // value = sa * (dReservoir*nReservoir + ksat*PP_TF_DAYS)
export function ppRetentionValue({ subType, sa, dSump = 0, nReservoir, ksat = 0, sv, retMultiplier })
  // 'Underdrained Enhanced' → sa*(dSump*nReservoir + ksat*PP_TF_DAYS) + 5*sa/100 ; else sv*retMultiplier
export function bioSizingSv({ saTop, saBot, dTopsoil = 0, dMedia, nMedia, dChoker = 0, dGravel, nGravel, dPond })
  // saAvg = (saTop+saBot)/2
  // mediaGravelSv = saBot*((dTopsoil+dMedia)*nMedia + (dChoker+dGravel)*nGravel)
  // pondSv = saAvg*dPond ; value = mediaGravelSv + pondSv ; pondModel 'doee'
export function checkDamWedgeSv({ nDams, bottomWidth, checkDamHeight: H, checkDamSpacing: X, slope: S })
  // nDams*bottomWidth*(X >= H/S ? H*H/(2*S) : X*(H - S*X/2)); returns {value, truncated: X < H/S, steps}
export function drySwaleSizingSv({ ...bioArgs, method = 'DOEE', length, bottomWidth, invUs, invDs, checkDamHeight, checkDamSpacing })
  // DOEE: same as bioSizingSv. Actual (and geometry complete): mediaGravelSv + wedge,
  // nDams = floor(length/checkDamSpacing), slope = (invUs-invDs)/length.
  // Actual but geometry incomplete → DOEE value + warning 'wedge geometry incomplete; DOEE ponding used'.
  // Always return components { mediaGravelSv, pondDoee, pondWedge (or null) } and pondModel 'doee'|'wedge'.
```

The old `saPondTop` trapezoid variant is removed from the compliance value (new schema has no such column). Old-schema workbooks still parse; they just use DOEE math.

- [ ] **Step 1: Failing tests** in `calc.test.mjs`:

```js
test('bioSizingSv = DOEE Eq 3.5 with mulch + choker', () => {
  const r = bioSizingSv({ saTop:150, saBot:150, dTopsoil:0.25, dMedia:2, nMedia:0.25, dChoker:0.25, dGravel:1, nGravel:0.4, dPond:0.5 });
  // 150*((2.25)*0.25 + 1.25*0.4) + 150*0.5 = 150*1.0625 + 75 = 234.375
  assert.equal(r.value, 234.375);
});
test('drySwaleSizingSv DOEE vs Actual (TwoMethods geometry)', () => {
  const base = { saTop:800, saBot:320, dTopsoil:0.167, dMedia:2, nMedia:0.25, dChoker:0.25, dGravel:1, nGravel:0.4, dPond:1,
                 length:80, bottomWidth:4, invUs:100, invDs:99.2, checkDamHeight:1, checkDamSpacing:40 };
  assert.ok(Math.abs(drySwaleSizingSv({ ...base, method:'DOEE' }).value - 893.36) < 1e-6);
  assert.ok(Math.abs(drySwaleSizingSv({ ...base, method:'Actual' }).value - 589.36) < 1e-6);
});
test('checkDamWedgeSv geometry cases', () => {
  assert.ok(Math.abs(checkDamWedgeSv({ nDams:2, bottomWidth:4, checkDamHeight:1, checkDamSpacing:40, slope:0.01 }).value - 256) < 1e-9);
  assert.ok(Math.abs(checkDamWedgeSv({ nDams:10, bottomWidth:4, checkDamHeight:0.5, checkDamSpacing:12.5, slope:0.04 }).value - 125) < 1e-9);
  assert.ok(Math.abs(checkDamWedgeSv({ nDams:1, bottomWidth:4, checkDamHeight:1, checkDamSpacing:150, slope:0.01 }).value - 200) < 1e-9);
});
test('ppSizingSv includes Ksat·tf', () => {
  assert.ok(Math.abs(ppSizingSv({ sa:1000, dReservoir:1, nReservoir:0.4, ksat:0.5 }).value - 441.5) < 1e-9);
});
test('ppRetentionValue underdrained = sump + 5/100', () => {
  const v = ppRetentionValue({ subType:'Underdrained Enhanced', sa:1000, dSump:0.5, nReservoir:0.4, ksat:0.5, sv:0, retMultiplier:0.6 }).value;
  assert.ok(Math.abs(v - (1000*(0.2+0.0415) + 50)) < 1e-9); // 291.5
});
```
- [ ] **Step 2:** run → FAIL. **Step 3:** implement; update `aggregate.mjs` to pass the new parsed fields (dTopsoil, dChoker, ksat, dSump, method) and set `DEFAULT_BIO_DESIGN.nMedia = 0.25`. Update every caller (`render.mjs` L253, L334; `education/src/render-edu.mjs` L460, L517) to the object signatures — renderer text changes are Task 6, here just keep them compiling/passing.
- [ ] **Step 4:** Update `validate_formula_shapes.py` JS token lists; `python -m pytest tests/test_validate_formula_shapes.py tests/test_calc_mjs_against_doee_hand_calcs.py -q` → pass.
- [ ] **Step 5:** all summary + education tests pass after sync. Commit: `git commit -m "fix(calc): BMP Sv/Rv engine matches DOEE; add check-dam wedge for swale Actual mode"`.

## Task 5: Populator (X1, X2)

**Files:**
- Create: `populator/src/mappings/bmp-sv.mjs` — single DOEE Sv/Rv helper (same math as Task 4; populator is a separate app, so copy the functions, don't import across apps) used by both `general-retention.mjs` and `swdb-prow.mjs` (delete both `_computeSv` copies).
- Modify: `populator/src/mappings/swmp-bmp-calc.mjs`
- Test: `populator/tests/mappings/*`

SWMP-BMP Calc cells to write:
- `3.5 Permeable Pavement`: C56 type, C57 Ap, C58 dp, **C59 dsump** (`pp.dSump`, only for Underdrained Enhanced), **C60 Ksat** (`pp.ksat`).
- `3.6 Bioretention`: C57 type, C58 SAtop, C59 SAbot, **C61 dmedia = dTopsoil + dMedia**, **C63 dgravel = dChoker + dGravel − dSump**, **C64 dsump = dSump** (template col Y), C66 dponding, **C68 Ksat = bio.ksat** (only when > 0).
- `3.9 O-2 Dry Swale`: C29 SAtop, C30 SAbot, **C32 dmedia = dTopsoil + dMedia**, **C34 dgravel = dChoker + dGravel**, C36 dponding.
- When a Dry Swale has `method === 'Actual'`, push warning: ``${name}: Swale Method = Actual (check-dam wedge ponding). The official SWMP-BMP Calc computes DOEE Eq. 3.23 (SAavg × d_pond); its Sv will differ from the value written to General Retention / SWDB.``

- [ ] **Step 1:** Failing tests: (a) `bmp-sv.mjs` returns the Task 4 expected numbers; (b) swmp-bmp-calc fan-out for a Bioretention writes C61 = dTopsoil+dMedia, C63, C64, C68; (c) PP writes C59/C60; (d) Actual swale emits the warning; (e) general-retention `S` cell for the TwoMethods Actual swale = 589.36 and DOEE swale = 893.36.
- [ ] **Step 2:** run → FAIL. **Step 3:** implement. **Step 4:** `cd populator && node --test tests/*.test.mjs` → pass.
- [ ] **Step 5:** Commit: `git commit -m "fix(populator): DOEE Sv for compliance cells; write full BMP inputs to SWMP-BMP Calc"`.

## Task 6: Deck + education rendering, docs

**Files:**
- Modify: `summary_calculator/src/render.mjs` (bio sizing block ~L250–300; swale block ~L330–380), `education/src/render-edu.mjs` (~L460, ~L517 + Dry Swale pedagogy text)
- Modify: `CLAUDE.md` (Standards Compliance section — add the exception), `README.md` only if it documents the swale toggle

Content requirements:
- Bio block shows `Sv = SA_bot·((d_mulch + d_media)·η_media + (d_choker + d_gravel)·η_gravel) + SA_avg·d_pond` with substituted numbers.
- Swale block always shows the DOEE Eq 3.23 line and value. When geometry is present also shows the wedge derivation: `S = (inv_US − inv_DS)/L`, `N_cd = floor(L/X_cd)`, branch used (`X_cd ≥ H/S` full triangle `H²/(2S)` vs truncated `X·(H − S·X/2)`), per-dam and total wedge. A line states which method is applied to Sv (CA). When Actual: a visible note "Actual mode replaces DOEE's SA_avg × d_pond with check-dam wedge storage. The official DOEE SWMP-BMP Calc uses Eq. 3.23; confirm acceptance with the DOEE reviewer."
- PP block shows `Ksat·tf` term; PP Underdrained Rv rule.
- Education Dry Swale page: four-block pattern; the Worked block uses TwoMethods numbers (893.36 / 589.36 / wedge 256), and an explanation of why the uncapped triangle overstates when X < H/S.
- CLAUDE.md Standards Compliance: append "Exception (user-approved 2026-12-07): BMP col CA `Swale Method` = Actual replaces DOEE Eq. 3.23's `SA_avg·d_pond` with truncated check-dam wedge storage in Sv Total. Default is DOEE; populator warns when Actual is used."

- [ ] **Step 1:** Failing render tests (`summary_calculator/tests/render.test.mjs`, `education/tests/render-edu.test.mjs`): rendered swale HTML for the Actual swale contains `589` and `256` and the deviation note; DOEE swale contains `893` and no deviation note; truncated-branch text present.
- [ ] **Step 2:** FAIL → **Step 3:** implement → **Step 4:** all unit tests pass in all three apps; `node summary_calculator/build.js`, `node education/build.js`, `node populator/build.js` (whichever exist) succeed.
- [ ] **Step 5:** Commit: `git commit -m "feat(apps): show DOEE vs check-dam wedge ponding with deviation note"`.

## Task 7: Integration

- [ ] `python -m pytest tests -q`; each app `node --test tests/*.test.mjs`; each app `npx playwright test` (smoke); `python scripts/validate_doee_calc_parity.py` and `python scripts/validate_formula_shapes.py` exit 0.
- [ ] Controller re-validates the regenerated workbooks in Excel (zero error cells on all sheets; TwoMethods AO = 893.36 / 589.36, CB = 560, CC = 256; all sizing checks ✓).
- [ ] Commit any dist rebuilds: `git commit -m "chore: integration pass for BMP Sv DOEE parity"`.

---

## Addendum (2026-12-07, after Excel verification of Tasks 1–2)

Excel recalculation of the regenerated samples confirmed Task 1 values (TwoMethods swale AC 893.36, CB 560, CC 256, AO 893.36 / 589.36) and exposed more template + sample bugs. User decisions: **SA_bot (col O) stays auto from CDA_Proposed "BMP" land cover** (convention: the CDA BMP land-cover row = the BMP's bottom/footprint area); **Area_Summary ID lists become auto-derived** from IDs actually used.

| ID | Bug | Fix |
|---|---|---|
| A1 | `Area_Summary` SDA/CDA ID columns are fixed `SDA-1..20` / `CDA-1..20`. Any other naming (MinnesotaAve `CDA-2-1`, Trail `CDA-PA-A`) → Max BMP Credit (AR) = 0 → AS skips the 1.7″ cap. | Distinct-ID formulas from `SDA_Proposed!A` / `CDA_Proposed!A` (first-appearance order, Excel-2010-compatible non-CSE `INDEX(…,0)` trick). Remove any list validation that restricts the SDA/CDA sheets' ID column to the old fixed list. |
| A2 | Sizing check (AV) PP branch tests `U` (bio d_gravel) for "d_gravel < 1 ft". | Test `G` (PP dp). |
| A3 | PP drawdown `L = G/I` (missing ηr) and AV tests `L>2` where L may be "" (text > number is TRUE in Excel → false "✗ Drawdown > 2 d"). | `L = IF(I=0,"",G*J/I)` (DOEE Eq 3.3); AV: `IF(AND(ISNUMBER(L),L>2),…)`; M likewise guards. |
| A4 | Swale freeboard `BZ = MIN(all 8 tops) − (BQ + BU + head)` compares DS tops with the US water level. | Per end: `MIN(MIN(US tops) − (BQ+BU+head), MIN(DS tops) − (BR+BU+head))`, US tops = BI,BK,BM,BO; DS tops = BJ,BL,BN,BP; blanks ignored. JS `drySwaleFreeboardFt` gets the same semantics (+15-yr head) in Task 4. |
| S2 | `sample.py` (MinnesotaAve) and `sample_trail.py` have no CDA_Proposed "BMP" land-cover rows → SA_bot = 0 for every Bio/Swale; their swales use SA_top = 4 (the width). | Add BMP land-cover rows (carved from existing impervious/compacted so SDA/CDA totals and Area Match stay OK); set physically consistent swale SA_top; make every structural BMP's sizing check ✓ where the design allows (document any intentional ✗). TwoMethods: enlarge swale CDAs so SA:CDA (= SA_top / CDA) ≤ 10% (e.g. impervious 9680 + BMP 320 = 10000 → 8%). |

### Task 1b: Template fixes A1–A4
TDD in `tests/` (formula-shape tests + a test that the Area_Summary ID cells reference the SDA/CDA sheets rather than literals). Commit: `fix(workbook): auto-list Area_Summary IDs; correct PP drawdown/gravel checks and swale freeboard`.

### Task 2b: Sample data S2
Fix `workbook/sample.py`, `workbook/sample_trail.py`, `workbook/sample_two_methods.py`; regenerate all four workbooks; add input-cell tests. Commit: `fix(workbook): give sample BMPs footprints and consistent geometry`. Controller re-verifies in Excel (zero errors, sizing checks, Max BMP Credit > 0 for every BMP's CDA).

### Decision change (2026-12-07): A5 — SA_bot becomes user input
User revised the SA_bot decision to the recommended option. Col O "SA bot (SF)" is a USER INPUT; **blank → assumed equal to SA_top (N)** (effective SA_bot = `IF(O="",N,O)` in P, AC, AT and every other consumer). The old CDA_Proposed "BMP" land-cover SUMIFS becomes a footprint check in AV (Bio + Dry Swale): `⚠ CDA BMP area ≠ SA top` when it differs from N by > 1 sf, `⚠ No BMP land cover in CDA` when absent. Folded into Task 1b. Parsers (Task 3) read O directly and apply the same blank → SA_top default; no SUMIFS fallback needed. Samples (Task 2b): set SA_bot explicitly where it differs from SA_top, and add CDA BMP land-cover rows equal to SA_top.

## Addendum (2026-12-07, code-review fixes)

**Correction to Task 5:** the PP Ksat is written to the official `'3.5 Permeable Pavement'!C61`, not C60. C60 is the fixed reservoir porosity ηr = 0.4 and is never written. Bioretention Ksat stays at C68.

Review fixes made on `fix/bmp-sv-doee-parity` (template = source of truth; engine and populator match it):

| # | Issue | Fix |
|---|---|---|
| R1 | Type/Sub-Type with no PARAMS_BMP row: template `_ifs_bmp_param` → "" → Sv = Rv = 0, but the engine (`aggregate.mjs` DEFAULT_*_DESIGN) and populator (`bmp-sv.mjs` DEFAULT_DESIGN) fell back to default porosities. | Defaults removed. Unmatched PP / Bio / Dry Swale → Sv 0, Rv 0 (populator: Sv cell not written); Wet Swale keeps Sv = pool + ED (template AG) with Rv 0; a tree credit on the row is kept. Warning `<name>: Type/Sub-Type '<t> / <s>' not in PARAMS — no credit` on the deck / education BMP pages and in the General Retention, SWDB and SWMP-BMP Calc warnings. Template AO adds `ISNUMBER(AP)` to the wedge swap so an Actual-mode Dry Swale with a blank sub-type gets 0 instead of CC − CB. |
| R2 | PP drawdown used dp for Underdrained Enhanced. | Col L `=IFERROR(IF(I=0,"",IF(E="Underdrained Enhanced",H,G)*J/I),"")` (DOEE Eq 3.3; official C63 uses C59 = d_sump). `ppDrawdownDays({subType, dReservoir, dSump, …})`. |
| R3 | `drySwaleFreeboardFt` read a blank invert / H_cd as 0. | Blank H_cd → null; an end with a blank invert is ignored; both ends ignored → null (template BZ). Pages show "—" per ignored end and "Freeboard not checked". |
| R4 | A cleared Ksat cell parsed as null (HSG default) while Excel reads blank as 0. | Apps read with `sheetStubs: true`; absent / formula cell → null (default), blank cell with no formula → 0, typed number kept; stub cells read as blank elsewhere. SWMP-BMP Calc warns when C61 / C68 carries an HSG default instead of a measured Ksat. |
| R5 | Bio C63 / C64 split applied to every bioretention. | Split only for `Enhanced w/ Underdrain` with Underdrain = Y; otherwise C63 = choker + gravel, C64 = 0. Official C67 unchanged. |
| R6a | `_mergeCdaCompat` / `_mergeSdaCompat` overwrote duplicate-key rows. | Rows sharing a key are summed (existing and proposed), so the CDA total behind the 1.7″ cap equals Area_Summary col D. Same in the populator parser. |
| R6b | Slope ≤ 0 (Invert DS ≥ US) fed the wedge formula. | CC guard `OR(BY="",BX="",BX<=0,BU="",BV="",BG="")`; Sizing Check swale branch adds `IF(AND(CA="Actual",ISNUMBER(BX),BX<=0),"⚠ Invert DS ≥ US (no wedge)",…)` before the slope-max check; engine / populator wedge → null. |
| R6c | PP Sv cited as Eq 3.3. | Eq 3.4 (Eq 3.3 is drawdown). |
| R6d | Actual-mode note did not state the wedge's channel assumption. | Adds: "The wedge assumes a rectangular channel of bottom width w_s (side slopes ignored), so it is conservative relative to the trapezoidal section." |
| R6e | Populator did not parse Wet Swale volumes. | Parser reads `wetSwale {poolVol, edVol}`; `bmpSv` returns pool + ED (template AO = AG). |
