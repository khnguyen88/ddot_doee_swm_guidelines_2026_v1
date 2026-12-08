# BMP Comp Sheets Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A fourth offline browser app, `comp_sheets/`, that turns a filled DOEE/EISA 438 template into a computation sheet for each Bioretention, Dry Swale and Permeable Pavement BMP, as a printable paged HTML set and as a ZIP of live-formula `.xlsx` files. Bundled with it: the official bioretention 72-hour checks added to the template's Sizing Check (BMP col AV) and the summary deck.

**Architecture:** A pure `comp-model` turns the parsed project plus one BMP into ordered sections of lines (equation, substitution, value, check). `render-print` turns models into paged print HTML. A Python/openpyxl builder makes three Excel blanks whose input and result cells carry workbook defined names (`in_<key>` / `cs_<key>` / `ck_<key>`); `fill-xlsx` writes each model's `inputs` into the `in_` cells by direct XML edit (JSZip), keeping styles and never touching formula cells. The engine (`calc/aggregate/parse.mjs`) gets a third byte-identical copy.

**Tech Stack:** Vanilla ES modules, `node --test`, Playwright, SheetJS + JSZip (vendored in `populator/lib`), Python 3.11+/openpyxl, pytest.

**Spec:** `docs/superpowers/specs/2026-12-08-bmp-comp-sheets-design.md`

---

## Ground rules (read before any task)

- Branch `feat/comp-sheets`. Commit after every task. Plain commit messages, no AI references, no co-author or session trailers.
- TDD: failing test, run it, implement, run it, commit.
- Excel formulas must work in Excel 2010/2016: no `IFS`, `MAXIFS`, `MINIFS`, `SWITCH`, `XLOOKUP`, `XMATCH`, `CONCAT(`, `TEXTJOIN`, `LET`, `FILTER`, `UNIQUE`, `SEQUENCE`. Every formula < 8192 characters.
- Never change DOEE formulas. The comp sheets reproduce the template / official formulas; where they show extra numbers (wedge) they say so.
- Never edit `summary_calculator/tests/fixtures/minnesota-ave-pre-geometry.xlsx` or `summary_calculator/tests/fixtures/minnesota-ave-pre-81col.xlsx`. Read them only.
- Engine files (`calc.mjs`, `aggregate.mjs`, `parse.mjs`) are edited ONLY in `summary_calculator/src/`, then copied with `bash scripts/sync-education-engines.sh`.
- `.gitignore` ignores any directory named `scripts/`. `scripts/sync-education-engines.sh` is already tracked; edits to it are picked up by `git add`. Do not create new folders named `scripts` (use `comp_sheets/tools/`).
- Windows: run Python that prints Unicode with `PYTHONIOENCODING=utf-8`. Commands below are Git Bash.
- The concatenating `build.js` puts every module in one scope. In `comp_sheets/src/*.mjs` give private helpers names that start with the file's prefix (`cu`, `cg`, `cr`, `cc`, `cd`, `ce`, `rp`, `fx`, `ui`) so they cannot collide. (The build also wraps each module in an IIFE; the prefixes are belt and braces.)

## Task list

| # | Task | Kind |
|---|---|---|
| 1 | Engine: `bioInfiltrationCheck` (official 3.6 Bioretention C68–C73) | mechanical |
| 2 | Template: 72-hour rules in BMP col AV | mechanical |
| 3 | Samples pass the 72-hour rules (typed Ksat), regenerate, full regression | judgement |
| 4 | Summary deck: 72-hour block on the bioretention page | mechanical |
| 5 | Formula-shape validator pins the 72-hour check | mechanical |
| 6 | Engine additions for comp sheets (parse fields, `bmpKsat`, `eisaBmpCredits`) | mechanical |
| 7 | `comp_sheets/` scaffold, third engine copy, sync script and parity test | mechanical |
| 8 | comp-model skeleton: utilities, BMP list, context | judgement |
| 9 | comp-model: Givens section | mechanical |
| 10 | comp-model: Retention, common lines + bioretention storage | judgement |
| 11 | comp-model: Retention, permeable pavement storage | mechanical |
| 12 | comp-model: Retention, dry swale storage (DOEE + wedge + Actual) | judgement |
| 13 | comp-model: Checks, bioretention (AV cascade + official) | judgement |
| 14 | comp-model: Checks, dry swale and permeable pavement | judgement |
| 15 | comp-model: Detention | mechanical |
| 16 | comp-model: EISA 438 | mechanical |
| 17 | comp-model: parity over all samples + old-layout workbook | mechanical |
| 18 | render-print (paged HTML) | judgement |
| 19 | Python blanks builder `workbook/comp_sheets.py` | judgement |
| 20 | Model ↔ blank sync tests (names, sizing rules vs PARAMS) | mechanical |
| 21 | fill-xlsx | mechanical |
| 22 | UI, dev page, styles, build.js | judgement |
| 23 | Playwright smoke | mechanical |
| 24 | CI workflow, education workflow paths, Pages landing | mechanical |
| 25 | README and CLAUDE.md | mechanical |
| 26 | Rebuild all dists, full regression | mechanical |
| 27 | Real-Excel recalculation check (controller step) | judgement |

## File structure

```
summary_calculator/src/calc.mjs        + bioInfiltrationCheck, BIO_* constants            (Task 1)
summary_calculator/src/parse.mjs       + bmpSchema, blankLabels, cleanouts, swale UD      (Task 6)
summary_calculator/src/aggregate.mjs   + bmpKsat, eisaBmpCredits                          (Task 6)
summary_calculator/src/render.mjs      bio page 72-hour block                             (Task 4)
education/src/{calc,aggregate,parse}.mjs   synced copies
workbook/builders/bmp.py               AV 72-hour rules + BIO_* constants                 (Task 2)
workbook/sample.py, sample_trail.py, sample_two_methods.py   typed bio Ksat           (Task 3)
workbook/comp_sheets.py                blanks builder (python -m workbook.comp_sheets)    (Task 19)
scripts/sync-education-engines.sh      + comp_sheets copies                               (Task 7)
scripts/validate_formula_shapes.py     + 72-hour shape                                    (Task 5)
education/tests/engine-parity.test.mjs + comp_sheets copies                               (Task 7)
tests/test_bmp_sizing_check.py, tests/test_sample_inputs.py, tests/test_comp_sheets.py
comp_sheets/
  package.json, package-lock.json, playwright.config.mjs, build.js
  comp-sheets-dev.html, comp-sheets.html (built, committed)
  blanks/comp-bioretention.xlsx, comp-dry-swale.xlsx, comp-permeable-pavement.xlsx (generated, committed)
  src/calc.mjs, aggregate.mjs, parse.mjs      third engine copy (synced, never hand-edited)
  src/comp-util.mjs       constants, number formatting, line builder
  src/comp-givens.mjs     Givens section + Excel inputs for it
  src/comp-retention.mjs  Retention section (common + per type)
  src/comp-checks.mjs     Sizing/design checks, AV cascade, SIZING_RULES
  src/comp-detention.mjs  Detention section
  src/comp-eisa.mjs       EISA 438 section
  src/comp-model.mjs      listCompSheetBmps, buildCompContext, buildCompModel(s)
  src/render-print.mjs    models → paged print HTML
  src/fill-xlsx.mjs       blank + model → filled .xlsx; ZIP; file names
  src/ui.mjs, src/styles.css
  tools/export-filled.mjs  writes filled sample xlsx + expected values (Task 27)
  tests/helpers.mjs, *.test.mjs, browser-smoke.mjs
.github/workflows/comp-sheets.yml (new), education.yml, pages.yml
README.md, .claude/CLAUDE.md
```

### Data shapes (fixed here; every later task uses exactly these)

```js
// One line of a comp sheet.
Line = {
  section: 'givens'|'retention'|'checks'|'detention'|'eisa',
  key: string|null,          // Excel defined name = `${cell}_${key}`
  cell: 'in'|'cs'|null,      // 'in' = input cell, 'cs' = formula cell, null = text only
  label: string, symbol: string,
  equation: string, substituted: string,
  value: number|string|null, // null prints "—"
  units: string, note: string,
  check: 'OK'|'NG'|'WARN'|'N/A'|null,
}
Section = { id, title, lines: Line[] }
Model = {
  kind: 'bio'|'swale'|'pp', bmpName, typeLabel, subType, sdaId, cdaId,
  project: { name, number }, legacy: boolean,
  inputs: { [key]: number|string|null },   // every in_<key> cell of the blank except by/checked/date
  sections: Section[],                     // order: givens, retention, checks, detention, eisa
  values: { sv, structuralRv, treeRv, P, Q, R, rvApplied, remaining, eisaCredit },
  avResult: string|null,                   // template BMP col AV text; null for old layouts
  warnings: string[],
}
```

Excel blanks: one sheet `Comp Sheet`, columns A Variable | B Value | C Units | D Notes on use | E Check. Every input cell B has workbook name `in_<key>`; every formula cell B has `cs_<key>`; every verdict cell E has `ck_<key>`. Verdicts are `OK`, `NG`, `WARN`, `N/A` in both the model and Excel.

---
## Task 1: Engine — `bioInfiltrationCheck` (mechanical)

Official `3.6 Bioretention` (read from `docs/doee_spreadsheet_calculators/2020 SWMP-BMP Calc Spreadsheet 11-30-2020.xlsm`):

```
C68 Ksat (ft/day)    E68 "Must exceed 0.1 ft/day"
C69 td = 3 (days)    C70 nr = 0.4
C71 =IF(C57="Enhanced with Underdrain", C68*C69/C70, "N/A")          max d_sump
C72 =C59*C68*C69                                                     Sv_infiltrate (C59 = SA_bottom)
C73 =IF(C57="","Select Type",IF(C57="Standard","N/A",
      IF(AND(C64>C71,C57="Enhanced with Underdrain"),"Exceeds 72 hours",
      IF(AND(C64<=C71,C57="Enhanced with Underdrain"),"Drains within 72 hours",
      IF(AND(C67>C72,C57="Enhanced"),"Exceeds 72 hours",
      IF(AND(C67<=C72,C57="Enhanced"),"Drains within 72 hours"))))))
```

Our sub-type spelling is `Enhanced w/ Underdrain`; d_sump is template col Y (`bio.dSump`).

**Files:**
- Modify: `summary_calculator/src/calc.mjs` (insert after `drySwaleFreeboardFt`, before the `// Default Ksat` comment)
- Test: `summary_calculator/tests/calc.test.mjs` (append)
- Sync: `education/src/calc.mjs`

- [ ] **Step 1: Write the failing tests** — append to `summary_calculator/tests/calc.test.mjs`:

```js
import { bioInfiltrationCheck, BIO_DRAINS, BIO_EXCEEDS } from '../src/calc.mjs';

test('bioInfiltrationCheck: Enhanced compares Sv with SA_bot·Ksat·3 (official C72/C73)', () => {
  const ok = bioInfiltrationCheck({ subType: 'Enhanced', saTop: 150, saBot: null, ksat: 1, sv: 234.375, dSump: 1 });
  assert.equal(ok.applies, true);
  assert.equal(ok.svInfiltrate, 450);
  assert.equal(ok.drains, true);
  assert.equal(ok.status, BIO_DRAINS);
  assert.equal(ok.ksatOk, true);
  const ng = bioInfiltrationCheck({ subType: 'Enhanced', saTop: 2329, saBot: 1876, ksat: 0.2, sv: 3044.5, dSump: 1 });
  approx(ng.svInfiltrate, 1125.6, 1e-9);
  assert.equal(ng.drains, false);
  assert.equal(ng.status, BIO_EXCEEDS);
});

test('bioInfiltrationCheck: Enhanced w/ Underdrain compares d_sump with Ksat·3/0.4 (official C71)', () => {
  const ng = bioInfiltrationCheck({ subType: 'Enhanced w/ Underdrain', saTop: 100, ksat: 0.1, sv: 999, dSump: 1 });
  approx(ng.dSumpMax, 0.75, 1e-12);
  assert.equal(ng.drains, false);
  const ok = bioInfiltrationCheck({ subType: 'Enhanced w/ Underdrain', saTop: 100, ksat: 0.2, sv: 999, dSump: 1 });
  approx(ok.dSumpMax, 1.5, 1e-12);
  assert.equal(ok.drains, true);
});

test('bioInfiltrationCheck: Ksat below 0.1 ft/d is flagged; Standard is N/A', () => {
  assert.equal(bioInfiltrationCheck({ subType: 'Enhanced', saTop: 100, ksat: 0.06, sv: 1 }).ksatOk, false);
  const s = bioInfiltrationCheck({ subType: 'Standard', saTop: 100, ksat: 0, sv: 1 });
  assert.equal(s.applies, false);
  assert.equal(s.status, 'N/A');
  assert.equal(s.drains, null);
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd summary_calculator && node --test tests/calc.test.mjs`
Expected: FAIL — `SyntaxError: The requested module '../src/calc.mjs' does not provide an export named 'bioInfiltrationCheck'`.

- [ ] **Step 3: Implement** — insert into `summary_calculator/src/calc.mjs` directly before the line `// Default Ksat (template PP col I / Bio col AB): for PP Enhanced /`:

```js
// Bioretention 72-hour infiltration — official SWMP-BMP Calc
// '3.6 Bioretention' C68..C73:
//   C68 Ksat (note E68: must exceed 0.1 ft/day)   C69 td = 3 d   C70 nr = 0.4
//   C71 d_sump,max = Ksat·td/nr (Enhanced with Underdrain only)
//   C72 Sv_infiltrate = SA_bottom·Ksat·td
//   C73 Enhanced: Sv ≤ Sv_infiltrate; Enhanced with Underdrain:
//       d_sump ≤ d_sump,max → "Drains within 72 hours", else
//       "Exceeds 72 hours"; Standard → N/A.
// d_sump is template col Y (gravel below the underdrain). A blank SA_bot
// means SA_bot = SA_top.
export const BIO_TD_DAYS = 3;
export const BIO_SUMP_NR = 0.4;
export const BIO_MIN_KSAT = 0.1;
export const BIO_DRAINS = 'Drains within 72 hours';
export const BIO_EXCEEDS = 'Exceeds 72 hours';

export function bioInfiltrationCheck({ subType, saTop, saBot, ksat, sv, dSump }) {
  const k = _num(ksat);
  const bot = saBot == null ? _num(saTop) : _num(saBot);
  const svInfiltrate = bot * k * BIO_TD_DAYS;
  const ud = subType === 'Enhanced w/ Underdrain';
  const enh = subType === 'Enhanced';
  if (!ud && !enh) {
    return { applies: false, status: 'N/A', ksat: k, ksatOk: null, tdDays: BIO_TD_DAYS,
             svInfiltrate, dSumpMax: null, drains: null, steps: [] };
  }
  const dSumpMax = ud ? k * BIO_TD_DAYS / BIO_SUMP_NR : null;
  const drains = ud ? _num(dSump) <= dSumpMax : _num(sv) <= svInfiltrate;
  const steps = ud
    ? [{ expr: 'd_sump,max = Ksat × t_d / η_r   (t_d = 3 d, η_r = 0.4)',
         sub: `${k} × ${BIO_TD_DAYS} / ${BIO_SUMP_NR}`, eval: fmt(dSumpMax, 3), result: dSumpMax }]
    : [{ expr: 'Sv_infiltrate = SA_bot × Ksat × t_d   (t_d = 3 d)',
         sub: `${bot} × ${k} × ${BIO_TD_DAYS}`, eval: fmt(svInfiltrate, 2), result: svInfiltrate }];
  return { applies: true, status: drains ? BIO_DRAINS : BIO_EXCEEDS, ksat: k,
           ksatOk: k >= BIO_MIN_KSAT, tdDays: BIO_TD_DAYS, svInfiltrate, dSumpMax, drains, steps };
}

```

- [ ] **Step 4: Run tests, sync, run education parity**

```bash
cd summary_calculator && node --test tests/calc.test.mjs && cd ..
bash scripts/sync-education-engines.sh
cd education && node --test tests/engine-parity.test.mjs && cd ..
```
Expected: all PASS; sync prints `Education engine files synced from summary_calculator` (Tasks 1–6) or `Education and comp_sheets engine files synced from summary_calculator` (Task 7 on).

- [ ] **Step 5: Commit**

```bash
git add summary_calculator/src/calc.mjs summary_calculator/tests/calc.test.mjs education/src/calc.mjs
git commit -m "Add the official bioretention 72-hour infiltration check to the engine"
```

---

## Task 2: Template — 72-hour rules in BMP col AV (mechanical)

AV is 7,205 characters today; the three new rules add about 420, so they go into AV itself (no sibling column). They sit after the gravel rule and before the freeboard rule.

**Files:**
- Modify: `workbook/builders/bmp.py` (constants next to `SHARED_CDA_MSG`; `bio_check` in `_sizing_check_formula`)
- Test: `tests/test_bmp_sizing_check.py` (append)

- [ ] **Step 1: Write the failing tests** — append to `tests/test_bmp_sizing_check.py`:

```python
def _bio_branch(f):
    return f.split('IF(D6="Bioretention"', 1)[1].split('IF(D6="Dry Swale"', 1)[0]


def test_bio_sizing_check_has_official_72_hour_rules(wb):
    """Official '3.6 Bioretention' C68-C73: Ksat >= 0.1 ft/d; Enhanced:
    Sv (AC) <= SA_bot*Ksat*3; Enhanced w/ Underdrain: d_sump (Y) <= Ksat*3/0.4."""
    body = _bio_branch(wb["BMP"].cell(row=6, column=48).value).replace(" ", "")
    assert 'AB6<0.1),"✗Ksat<0.1ft/d"' in body
    assert 'AND(E6="Enhanced",AC6>IF(O6="",N6,O6)*AB6*3)' in body
    assert 'AND(E6="Enhancedw/Underdrain",Y6>AB6*3/0.4)' in body


def test_bio_72_hour_rules_follow_gravel_and_precede_freeboard(wb):
    body = _bio_branch(wb["BMP"].cell(row=6, column=48).value)
    order = [body.index("✗ d_gravel < min"), body.index(bmp.BIO_KSAT_MSG),
             body.index(bmp.BIO_72H_SV_MSG), body.index(bmp.BIO_72H_SUMP_MSG),
             body.index("✗ Freeboard < 3 in")]
    assert order == sorted(order)


def test_72_hour_rules_only_on_the_bio_branch(wb):
    f = wb["BMP"].cell(row=6, column=48).value
    for msg in (bmp.BIO_KSAT_MSG, bmp.BIO_72H_SV_MSG, bmp.BIO_72H_SUMP_MSG):
        assert f.count(msg) == 1
```

- [ ] **Step 2: Run to verify failure**

Run: `PYTHONIOENCODING=utf-8 pytest tests/test_bmp_sizing_check.py -q`
Expected: 3 FAIL (`AttributeError: module 'workbook.builders.bmp' has no attribute 'BIO_KSAT_MSG'` and missing substrings).

- [ ] **Step 3: Implement** — in `workbook/builders/bmp.py`, after `TREE_TYPES = ("Planted Trees", "Preserve Trees")` add:

```python
# Official SWMP-BMP Calc '3.6 Bioretention' C68-C73 (72-hour infiltration):
# E68 Ksat must exceed 0.1 ft/day; C69 td = 3 d; C70 nr = 0.4;
# C72 Sv_infiltrate = SA_bottom*Ksat*td >= Sv (Enhanced);
# C71 d_sump <= Ksat*td/nr (Enhanced with Underdrain).
BIO_MIN_KSAT = 0.1
BIO_TD_DAYS = 3
BIO_SUMP_NR = 0.4
BIO_KSAT_MSG = "✗ Ksat < 0.1 ft/d"
BIO_72H_SV_MSG = "✗ Exceeds 72 hours (Sv > Sv_infiltrate)"
BIO_72H_SUMP_MSG = "✗ Exceeds 72 hours (d_sump > Ksat·3/0.4)"
```

Replace the `bio_check = (...)` assignment in `_sizing_check_formula` with:

```python
    # Bio checks: SA:CDA, pond, media, gravel, official 72-hour rules
    # (Ksat AB, Sv AC vs SA_bot*Ksat*3, d_sump Y vs Ksat*3/0.4), freeboard
    # (BD), then the footprint / cleanout warnings.
    enh = f'OR(E{r}="Enhanced",E{r}="Enhanced w/ Underdrain")'
    bio_check = (
        f'IF(AU{r}<{sa_cda_min},"✗ SA:CDA below min",'
        f'IF(AU{r}>{sa_cda_max},"✗ SA:CDA above max",'
        f'IF(AA{r}<{min_pond},"✗ d_pond < min",'
        f'IF(R{r}<{min_media},"✗ d_media < min",'
        f'IF(U{r}<{min_gravel},"✗ d_gravel < min",'
        f'IF(AND({enh},AB{r}<{BIO_MIN_KSAT}),"{BIO_KSAT_MSG}",'
        f'IF(AND(E{r}="Enhanced",AC{r}>{_sa_bot(r)}*AB{r}*{BIO_TD_DAYS}),"{BIO_72H_SV_MSG}",'
        f'IF(AND(E{r}="Enhanced w/ Underdrain",Y{r}>AB{r}*{BIO_TD_DAYS}/{BIO_SUMP_NR}),"{BIO_72H_SUMP_MSG}",'
        f'IF(AND(ISNUMBER(BD{r}),BD{r}<{min_fb}),"✗ Freeboard < 3 in",'
        + footprint(f'IF(NOT(ISNUMBER(BD{r})),"⚠ Freeboard not checked",'
                    f'IF(BE{r}<{min_cln},"⚠ No cleanout/obs well","✓"))')
        + ')' * 9
    )
```

- [ ] **Step 4: Run the BMP tests**

Run: `PYTHONIOENCODING=utf-8 pytest tests/test_bmp_sizing_check.py tests/test_bmp.py tests/test_bmp_cda_shared.py -q`
Expected: PASS (including the existing `test_sizing_check_formula_fits_excel_limit`; AV is now about 7,630 characters).

- [ ] **Step 5: Commit** (samples are regenerated in Task 3)

```bash
git add workbook/builders/bmp.py tests/test_bmp_sizing_check.py
git commit -m "Add the official bioretention 72-hour checks to the BMP Sizing Check"
```

---

## Task 3: Samples pass the 72-hour rules (judgement)

With the new rules, these sample rows fail (Ksat = 0 because their CDAs carry no HSG, or HSG C's 0.2 ft/d is too slow):

| Sample | BMP | Ksat now | Sv | SA_bot | Needs Ksat ≥ |
|---|---|---|---|---|---|
| MinnesotaAve | BMP-02-A, BMP-06-A, BMP-07-A, BMP-08-A | 0 | 1.5625·SA | SA_top | 0.521 |
| TwoMethods | BMP-01-BIO-A, BMP-02-BIO-B | 0 | 234.375 | 150 | 0.521 |
| Trail | SW-BR-C | 0.2 (HSG C) | 3044.5 | 1876 | 0.541 |

Fix: type a field-verified Ksat of **1.0 ft/d** in BMP col AB for these rows (the column is "AUTO + USER OK"). Bioretention Sv has no Ksat term, so Sv, Rv, Rv applied, caps, treatment trains, detention and EISA are unchanged. Only col AB/AD, AV, and the populator's `'3.6 Bioretention'!C68` (now 1.0, no default-Ksat warning) change. SW-BR-B keeps its HSG B default (1.0).

**Files:**
- Modify: `tests/test_sample_inputs.py`, `workbook/sample.py`, `workbook/sample_trail.py`, `workbook/sample_two_methods.py`
- Regenerate: `SW_Required_Provided_DOEE_EISA438.xlsx`, `SW_Required_Provided_DOEE_EISA438_SAMPLE_{MinnesotaAve,Trail,TwoMethods}.xlsx`

- [ ] **Step 1: Write the failing test** — in `tests/test_sample_inputs.py` add after `_bmps`:

```python
def _bio_ksat(ws, r, cda_p, cda_id):
    """Template col AB: a typed number, else PARAMS_Ksat of the most
    restrictive HSG in the CDA (D > C > B > A); no HSG → 0."""
    typed = ws.cell(r, 28).value
    if isinstance(typed, (int, float)):
        return typed
    hsgs = {h for cid, _s, _lu, h, a in cda_p if cid == cda_id and a > 0}
    hsg = next((h for h in "DCBA" if h in hsgs), None)
    return KSAT[hsg] if hsg else 0


def _bio_72h_failures(ws, r, name, sub, cda_p, cda_id):
    """Official '3.6 Bioretention' C68-C73 (the template AV 72-hour rules)."""
    if sub not in ("Enhanced", "Enhanced w/ Underdrain"):
        return []
    fails = []
    ksat = _bio_ksat(ws, r, cda_p, cda_id)
    if ksat < 0.1:
        fails.append(f"{name}: Ksat {ksat} < 0.1 ft/d")
    n = _v(ws, r, 14)
    sa_bot = _v(ws, r, 15) or n
    gravel = _v(ws, r, 21)
    if sub == "Enhanced":
        sv = (sa_bot * ((_v(ws, r, 17) + _v(ws, r, 18)) * 0.25
                        + (_v(ws, r, 20) + gravel) * 0.40)
              + (n + sa_bot) / 2 * _v(ws, r, 27))
        if sv > sa_bot * ksat * 3 + EPS:
            fails.append(f"{name}: exceeds 72 hours (Sv {sv:.1f} > "
                         f"Sv_infiltrate {sa_bot * ksat * 3:.1f})")
    else:
        ud = ws.cell(r, 22).value == "Y"
        d_sump = max(0, gravel - _v(ws, r, 24) - _v(ws, r, 23) / 12) if ud else gravel
        if d_sump > ksat * 3 / 0.4 + EPS:
            fails.append(f"{name}: exceeds 72 hours (d_sump {d_sump} > {ksat * 3 / 0.4:.2f})")
    return fails
```

and inside `_structural_failures`, in the `if typ == "Bioretention":` branch, add as its first statement:

```python
            fails.extend(_bio_72h_failures(ws, r, name, sub, cda_p, cda_id))
```

Also update the module docstring bullet list with: `* Bioretention Enhanced / Enhanced w/ Underdrain: Ksat >= 0.1 ft/d and the official 72-hour rule (Sv <= SA_bot*Ksat*3, or d_sump <= Ksat*3/0.4).`

- [ ] **Step 2: Run to verify failure**

Run: `PYTHONIOENCODING=utf-8 pytest tests/test_sample_inputs.py -q -k sizing_rules`
Expected: 3 FAIL; failures list `BMP-02-A: Ksat 0 < 0.1 ft/d`, `BMP-01-BIO-A: …`, `SW-BR-C: exceeds 72 hours (Sv 3044.5 > Sv_infiltrate 1125.6)` and the other rows in the table above.

- [ ] **Step 3: Type Ksat in the three sample generators**

`workbook/sample.py`: after `PP_D_RESERVOIR = 1.0   # ft` add

```python
# Field-verified infiltration rate typed into BMP col AB for every
# bioretention planter (their CDAs are impervious with no HSG, so the HSG
# default would be 0). 1.0 ft/d passes the official '3.6 Bioretention'
# 72-hour rule: Sv = 1.5625·SA <= SA·1.0·3.
BIO_KSAT = 1.0         # ft/d
```

In `_fill_bmp`, replace the line `            # AB (Ksat): auto-formula, do not overwrite.` (bioretention branch) with

```python
            ws.cell(row=row, column=28).value = BIO_KSAT       # AB — typed Ksat (field test)
```

and in the docstring change `AB Bio Ksat (auto-formula — don't overwrite)` to `AB Bio Ksat (typed field-verified 1.0 ft/d)`.

`workbook/sample_two_methods.py`: after `BIO_D_POND     = 0.5` add

```python
BIO_KSAT       = 1.0   # ft/d, typed in col AB (CDA has no HSG); passes the 72-hour rule
```

and in `_fill_bmp`'s bioretention branch, after the `AA — d_pond` line, add

```python
            ws.cell(row=row, column=28).value = BIO_KSAT     # AB — typed Ksat (field test)
```

`workbook/sample_trail.py`: in `BMPS`, change the SW-BR-C geom dict to

```python
     {"sa_bot": 1876, "top_elev": 100.0, "ksat": 1.0,
      "sidewalk_elev": 101.25, "curb_cut_elev": 101.0}, "CDA-BR-C"),
```

add above `BMPS` the comment line `# SW-BR-C types a field-verified Ksat of 1.0 ft/d: the HSG C default (0.2) fails the official 72-hour rule (Sv 3,044.5 > 1,876·0.2·3).`, and in `_fill_bmp`'s bioretention branch replace `            # AB (Bio Ksat) is AUTO.` with

```python
            if "ksat" in geom:
                ws.cell(row=row, column=28).value = geom["ksat"]  # AB — typed field-verified Ksat
            # else AB (Bio Ksat) stays AUTO (HSG default).
```

- [ ] **Step 4: Regenerate template and samples, run every suite**

```bash
python -m workbook && python -m workbook.sample && python -m workbook.sample_trail && python -m workbook.sample_two_methods
PYTHONIOENCODING=utf-8 pytest tests/ -q
python scripts/dump_reference.py && git diff --stat summary_calculator/tests/fixtures/minnesota-ave.reference.json
python scripts/validate_doee_calc_parity.py -v && python scripts/validate_formula_shapes.py -v
cd summary_calculator && node --test tests/*.test.mjs && cd ..
cd populator && node --test tests/*.test.mjs tests/mappings/*.test.mjs && cd ..
cd education && node --test tests/*.test.mjs && cd ..
```
Expected: everything PASS; `git diff --stat` on the reference JSON prints nothing (no drift). If a JS test pins the absence of a bio Ksat for one of the seven rows (for example the populator not writing `C68`), change its expectation to the typed 1.0 ft/d — that is the intended change — and mention the test in the commit body.

- [ ] **Step 5: Commit**

```bash
git add tests/test_sample_inputs.py workbook/sample.py workbook/sample_trail.py workbook/sample_two_methods.py SW_Required_Provided_DOEE_EISA438*.xlsx
git commit -m "Type a field-verified Ksat in the sample bioretention rows" -m "The official 72-hour rule fails for BMP-02-A, BMP-06-A, BMP-07-A, BMP-08-A (MinnesotaAve), BMP-01-BIO-A, BMP-02-BIO-B (TwoMethods) and SW-BR-C (Trail): their Ksat was 0 (no HSG in the CDA) or 0.2 (HSG C). Ksat 1.0 ft/d is typed in col AB; Sv and Rv are unchanged."
```

---

## Task 4: Summary deck — 72-hour block on the bioretention page (mechanical)

**Files:**
- Modify: `summary_calculator/src/render.mjs` (`_renderBio` and the calc import)
- Test: `summary_calculator/tests/render.test.mjs` (append)

- [ ] **Step 1: Write the failing tests** — append to `summary_calculator/tests/render.test.mjs`:

```js
test('renderBmpSheets: Bio Enhanced page shows the official 72-hour check (C68–C73)', () => {
  const mk = (ksat) => [{
    name: 'B-1', sdaId: 'SDA-1', cdaId: 'CDA-1', type: 'Bioretention', subType: 'Enhanced',
    bio: { saTop: 100, saBot: 100, dTopsoil: 0, dMedia: 2, dChoker: 0, dGravel: 1,
           underdrain: 'N', dSump: 1, dPond: 0.5, ksat },
  }];
  const cdas = [{ cdaId: 'CDA-1', landUse: 'Impervious Vehicular', postIn: 2000 }];
  const params = { bmpDesign: { 'Bioretention / Enhanced': { nMedia: 0.25, nGravel: 0.4, retMultiplier: 1.0 } }, treeCredits: {} };
  // Sv = 100·(2·0.25 + 1·0.4) + 100·0.5 = 140 cf; Sv_infiltrate = 100·Ksat·3.
  const pass = renderBmpSheets(sampleProject, mk(1), cdas, params)[0];
  assert.ok(pass.includes('72-HOUR'));
  assert.ok(pass.includes('Drains within 72 hours'));
  assert.ok(pass.includes('300.00'));
  const fail = renderBmpSheets(sampleProject, mk(0.2), cdas, params)[0];
  assert.ok(fail.includes('Exceeds 72 hours'));
  assert.ok(fail.includes('60.00'));
});

test('renderBmpSheets: no 72-hour block for Standard bioretention or old layouts', () => {
  const cdas = [{ cdaId: 'CDA-1', landUse: 'Impervious Vehicular', postIn: 2000 }];
  const params = { bmpDesign: {
    'Bioretention / Standard': { nMedia: 0.25, nGravel: 0.4, retMultiplier: 0.6 },
    'Bioretention / Enhanced': { nMedia: 0.25, nGravel: 0.4, retMultiplier: 1.0 } }, treeCredits: {} };
  const bio = { saTop: 100, saBot: 100, dMedia: 2, dGravel: 1, dPond: 0.5, ksat: 1 };
  const std = renderBmpSheets(sampleProject, [{ name: 'B-1', sdaId: 'SDA-1', cdaId: 'CDA-1',
    type: 'Bioretention', subType: 'Standard', bio: { ...bio, underdrain: 'N' } }], cdas, params)[0];
  assert.ok(!std.includes('72-HOUR'));
  // Old 57/66-col layouts have no Underdrain / Ksat columns (no `underdrain` key).
  const old = renderBmpSheets(sampleProject, [{ name: 'B-2', sdaId: 'SDA-1', cdaId: 'CDA-1',
    type: 'Bioretention', subType: 'Enhanced', bio }], cdas, params)[0];
  assert.ok(!old.includes('72-HOUR'));
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd summary_calculator && node --test tests/render.test.mjs`
Expected: FAIL on `pass.includes('72-HOUR')`.

- [ ] **Step 3: Implement** — in `summary_calculator/src/render.mjs` extend the calc import:

```js
import {
  ppSizingSv, ppDrawdownDays, ppRetentionValue, defaultKsat, PP_TF_DAYS, bioSizingSv, drySwaleSizingSv, rvFromSv, maxBmpCredit, treeRetentionCredit,
  bioFreeboardFt, drySwaleFreeboardFt, SQFT_PER_ACRE,
  bioInfiltrationCheck, BIO_TD_DAYS, BIO_SUMP_NR, BIO_MIN_KSAT,
} from './calc.mjs';
```

In `_renderBio`, directly before `return renderSheetShell({`, add:

```js
  // Official '3.6 Bioretention' C68–C73 (template BMP col AV). Old 57/66-col
  // layouts have no Underdrain / Ksat columns, so no `underdrain` key.
  let infBlock = '';
  if ('underdrain' in bmp.bio) {
    const ksat = typeof bmp.bio.ksat === 'number' ? bmp.bio.ksat : defaultKsat({
      bmpType: bmp.type, subType: bmp.subType, cdaId: bmp.cdaId,
      cdaRows: cda ? cda.rows : [], ksatTable: params.ksatByHsg,
    });
    const inf = bioInfiltrationCheck({ subType: bmp.subType, saTop: bmp.bio.saTop,
      saBot: bmp.bio.saBot, ksat, sv: svTrace.value, dSump: bmp.bio.dSump });
    if (inf.applies) {
      const bot = bmp.bio.saBot ?? bmp.bio.saTop;
      infBlock = renderBlock(`72-HOUR DRAWDOWN (official '3.6 Bioretention' C68–C73)`,
        _scLine(`Ksat = ${ksat} ft/d (must exceed ${BIO_MIN_KSAT} ft/d) ${inf.ksatOk ? '✓' : '✗'}`) +
        (inf.dSumpMax != null
          ? _scLine(`d_sump,max = Ksat × t_d / η_r = ${ksat} × ${BIO_TD_DAYS} / ${BIO_SUMP_NR} = ${_scF(inf.dSumpMax, 3)} ft`) +
            _scLine(`d_sump = ${_scF(bmp.bio.dSump, 3)} ft ${inf.drains ? '≤' : '>'} ${_scF(inf.dSumpMax, 3)} ft`)
          : _scLine(`Sv_infiltrate = SA_bot × Ksat × t_d = ${bot} × ${ksat} × ${BIO_TD_DAYS} = ${_scF(inf.svInfiltrate)} cf`) +
            _scLine(`Sv = ${_scF(svTrace.value)} cf ${inf.drains ? '≤' : '>'} Sv_infiltrate ${_scF(inf.svInfiltrate)} cf`)) +
        _scLine(`${inf.status} ${inf.drains ? '✓' : '✗'}`, true));
    }
  }
```

and in the `body:` of the returned shell insert `infBlock +` immediately before `freeboardBlock,`.

- [ ] **Step 4: Run the suite**

Run: `cd summary_calculator && node --test tests/*.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add summary_calculator/src/render.mjs summary_calculator/tests/render.test.mjs
git commit -m "Show the official 72-hour check on the deck's bioretention pages"
```

---

## Task 5: Formula-shape validator pins the 72-hour check (mechanical)

**Files:** Modify `scripts/validate_formula_shapes.py` (append an entry to `CANONICAL_FORMULAS`, before the closing `]`).

- [ ] **Step 1: Add the entry**

```python
    {
        'name': 'Bioretention 72-hour infiltration (official C68-C73)',
        'citation': (
            "SWMP-BMP Calc Spreadsheet '3.6 Bioretention'!C71: d_sump = Ksat*td/nr; "
            'C72: Sv_infiltrate = SA_bottom*Ksat*td; C73: Sv <= Sv_infiltrate '
            '(Enhanced) or d_sump <= C71 (Enhanced with Underdrain); td = 3, nr = 0.4.'
        ),
        'implementations': [
            {
                'file': 'summary_calculator/src/calc.mjs',
                'symbol': r'export function bioInfiltrationCheck\b',
                'end_pattern': r'^\}',
                'expected_tokens_in_order': [
                    'bot * k * BIO_TD_DAYS',
                    'k * BIO_TD_DAYS / BIO_SUMP_NR',
                    '_num(dSump) <= dSumpMax',
                    '_num(sv) <= svInfiltrate',
                ],
            },
            {
                'file': 'workbook/builders/bmp.py',
                'symbol': r'def _sizing_check_formula\b',
                'end_pattern': r'^def ',
                'expected_tokens_in_order': [
                    'AB{r}<{BIO_MIN_KSAT}',
                    'AC{r}>{_sa_bot(r)}*AB{r}*{BIO_TD_DAYS}',
                    'Y{r}>AB{r}*{BIO_TD_DAYS}/{BIO_SUMP_NR}',
                ],
            },
        ],
    },
```

- [ ] **Step 2: Prove it bites** — temporarily change `bot * k * BIO_TD_DAYS` to `bot * k * 2` in `summary_calculator/src/calc.mjs`, run `PYTHONIOENCODING=utf-8 python scripts/validate_formula_shapes.py -v`, expect exit code 1 naming the 72-hour entry; revert the edit (`git checkout summary_calculator/src/calc.mjs`).

- [ ] **Step 3: Run**

Run: `PYTHONIOENCODING=utf-8 python scripts/validate_formula_shapes.py -v && PYTHONIOENCODING=utf-8 pytest tests/test_validate_formula_shapes.py -q`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add scripts/validate_formula_shapes.py
git commit -m "Pin the bioretention 72-hour formula shape in the drift validator"
```

---
## Task 6: Engine additions for comp sheets (mechanical)

The comp sheets need four facts the engine does not expose today:

1. which BMP layout a workbook uses (`parsed.bmpSchema`), so old layouts can be flagged;
2. which required inputs were blank (`req()` turns blanks into 0; the givens must print "—");
3. `cleanouts` (bio col BE, swale col BW — both headed `# obs wells / cleanouts`) and the swale's underdrain fields (cols V/W/X shared with bio; template col Y = d_sump applies to swale rows too);
4. the Ksat the template uses (`_ksatFor`) and the EISA credit per BMP (template EISA "Volume Infiltrated in BMPs": `V="Y"` → AT = Y·Z·SA_bot, else AS).

**Files:**
- Modify: `summary_calculator/src/parse.mjs` (`_parseBmpNewRow`, `parseBmp`, `parseWorkbook`)
- Modify: `summary_calculator/src/aggregate.mjs` (two new exports after `rvProvidedPerBmp`)
- Test: `summary_calculator/tests/parse.test.mjs`, `summary_calculator/tests/aggregate.test.mjs` (append)
- Sync: `education/src/parse.mjs`, `education/src/aggregate.mjs`

- [ ] **Step 1: Write the failing parse tests** — append to `summary_calculator/tests/parse.test.mjs` (the file already has `readFile`, `join`, `__dirname` and `XLSX` in scope):

```js
async function compLoad(name) {
  const bytes = await readFile(join(__dirname, '..', '..', name));
  return parseWorkbook(XLSX.read(new Uint8Array(bytes), { type: 'array', sheetStubs: true }));
}
const compTwo = await compLoad('SW_Required_Provided_DOEE_EISA438_SAMPLE_TwoMethods.xlsx');

test('parseWorkbook: bmpSchema is "current" for the 86-col template', () => {
  assert.equal(compTwo.bmpSchema, 'current');
});

test('parseWorkbook: bmpSchema is "legacy" for the old BMP layout (frozen fixture, read only)', async () => {
  const old = await compLoad('summary_calculator/tests/fixtures/minnesota-ave-pre-81col.xlsx');
  assert.equal(old.bmpSchema, 'legacy');
});

test('parse: bio and swale rows carry cleanouts; swale rows carry underdrain + dSump', () => {
  const bio = compTwo.bmps.find(b => b.name === 'BMP-01-BIO-A');
  const sw = compTwo.bmps.find(b => b.type === 'Dry Swale');
  assert.equal(typeof bio.bio.cleanouts, 'number');
  assert.ok('underdrain' in sw.swale);
  assert.equal(sw.swale.dSump, sw.swale.underdrain === 'Y' ? sw.swale.dSump : sw.swale.dGravel);
  assert.ok('cleanouts' in sw.swale);
});

test('parse: blankLabels lists required inputs read as blank', () => {
  const bio = compTwo.bmps.find(b => b.name === 'BMP-01-BIO-A');
  assert.ok(Array.isArray(bio.blankLabels));
  assert.ok(!bio.blankLabels.includes('SA top (SF)'));
});
```

- [ ] **Step 2: Write the failing aggregate tests** — append to `summary_calculator/tests/aggregate.test.mjs`:

```js
import { bmpKsat, eisaBmpCredits } from '../src/aggregate.mjs';

test('bmpKsat: typed value wins, else the HSG default (template PP col I / Bio col AB)', () => {
  const params = { ksatByHsg: { A: 4.8, B: 1.0, C: 0.2, D: 0.06 } };
  const cdas = [{ cdaId: 'C1', landUse: 'Natural', hsg: 'C', postIn: 100 }];
  assert.equal(bmpKsat({ type: 'Bioretention', subType: 'Enhanced', cdaId: 'C1', bio: { ksat: 1.5 } }, cdas, params), 1.5);
  assert.equal(bmpKsat({ type: 'Bioretention', subType: 'Enhanced', cdaId: 'C1', bio: { ksat: null } }, cdas, params), 0.2);
  assert.equal(bmpKsat({ type: 'Dry Swale', subType: 'Dry Swale', cdaId: 'C1', swale: {} }, cdas, params), null);
});

test('eisaBmpCredits: underdrain rows credit Y·Z·SA_bot (AT), others Rv applied (AS)', () => {
  const params = { bmpDesign: {
    'Bioretention / Enhanced w/ Underdrain': { nMedia: 0.25, nGravel: 0.4, retMultiplier: 1 },
    'Bioretention / Enhanced': { nMedia: 0.25, nGravel: 0.4, retMultiplier: 1 } },
    treeCredits: {}, rv: {}, ksatByHsg: {} };
  const bmps = [
    { name: 'U', type: 'Bioretention', subType: 'Enhanced w/ Underdrain', cdaId: null,
      bio: { saTop: 100, saBot: 80, dMedia: 2, dGravel: 1, underdrain: 'Y', dSump: 0.5, dPond: 0.5, ksat: 1 } },
    { name: 'N', type: 'Bioretention', subType: 'Enhanced', cdaId: null,
      bio: { saTop: 100, saBot: 100, dMedia: 2, dGravel: 1, underdrain: 'N', dSump: 1, dPond: 0.5, ksat: 1 } },
  ];
  const [u, n] = eisaBmpCredits(bmps, [], params);
  assert.equal(u.rvReservoirCf, 0.5 * 0.4 * 80);
  assert.equal(u.creditCf, u.rvReservoirCf);
  assert.equal(n.creditCf, n.rvAppliedCf);
  assert.ok(n.rvAppliedCf > 0);
});
```

- [ ] **Step 3: Run to verify failure**

Run: `cd summary_calculator && node --test tests/parse.test.mjs tests/aggregate.test.mjs`
Expected: FAIL — `does not provide an export named 'bmpKsat'` (aggregate) and `bmpSchema` undefined (parse).

- [ ] **Step 4: Implement parse changes** — in `summary_calculator/src/parse.mjs`, `_parseBmpNewRow`:

Replace `  const req = (label, nth) => opt(label, nth) ?? 0;` with

```js
  // req(): blank → 0 (Excel reads a blank as 0). The label is recorded in
  // row.blankLabels so a report can print "—" instead of a silent 0.
  row.blankLabels = [];
  const req = (label, nth) => {
    const v = opt(label, nth);
    if (v == null) row.blankLabels.push(label);
    return v ?? 0;
  };
```

In the bioretention branch add after `curbCutElev:` (inside `row.bio = {…}`):

```js
      cleanouts:    opt('# obs wells / cleanouts', 0),
```

Replace the start of the Dry Swale branch (`  } else if (type === 'Dry Swale') {` through `    row.swale = {`) with

```js
  } else if (type === 'Dry Swale') {
    const saTop = req('SA top (SF)');
    const methodRaw = raw(col('Swale Method'));
    const swGravel = req('d_gravel (ft)');
    const swUdRaw = raw(col('Underdrain'));
    const swUnderdrain = typeof swUdRaw === 'string' && swUdRaw.trim() ? canon.yN(swUdRaw) : null;
    const swUdDiameterIn = opt('UD Ø (in)');
    const swUdHeadspace = opt('UD headspace (ft)');
    row.swale = {
      underdrain:      swUnderdrain,
      udDiameterIn:    swUdDiameterIn,
      udHeadspace:     swUdHeadspace,
      // Template col Y applies to every N..AA row: =IF(V="Y",MAX(0,U-X-W/12),U)
      dSump: swUnderdrain === 'Y'
        ? Math.max(0, swGravel - (swUdHeadspace ?? 0) - (swUdDiameterIn ?? 0) / 12)
        : swGravel,
      cleanouts:       opt('# obs wells / cleanouts', 1),
```

and inside the swale object change `      dGravel:         req('d_gravel (ft)'),` to `      dGravel:         swGravel,`.

In `_parseBmpOldRow` add `  row.blankLabels = [];` as its first statement.

In `parseWorkbook`, replace `    bmps: parseBmp(requireSheet(wb, 'BMP'), canon),` with

```js
    bmps: parseBmp(requireSheet(wb, 'BMP'), canon),
    // 'current' = header row 4 + data from row 6 (the 81/86-col layouts);
    // 'legacy' = the old 57/66-col layout (data from row 4).
    bmpSchema: _detectBmpFirstRow(requireSheet(wb, 'BMP')) === 6 ? 'current' : 'legacy',
```

- [ ] **Step 5: Implement aggregate exports** — in `summary_calculator/src/aggregate.mjs`, directly after the closing `}` of `rvProvidedPerBmp`, add:

```js
// Ksat the template uses for a BMP (PP col I / Bio col AB): the typed value,
// else the HSG default. Dry Swale / Wet Swale have no Ksat → null.
export function bmpKsat(bmp, cdas, params) {
  const sub = bmp.type === 'Permeable Pavement' ? bmp.pp
    : bmp.type === 'Bioretention' ? bmp.bio : null;
  if (!sub) return null;
  return _ksatFor(bmp, sub, cdas, params);
}

// EISA 438 credit per BMP — template 'EISA_Direct' / 'EISA_TR55' "Volume
// Infiltrated in BMPs": SUMPRODUCT((V="Y")*AT + (V<>"Y")*AS).
// AT (Rv Reservoir) = Y·Z·SA_bot = d_sump · n_gravel · SA_bot, AS = Rv applied.
export function eisaBmpCredits(bmps, cdas, params) {
  const train = trainOutputs(bmps, cdas, params);
  return bmps.map((bmp, i) => {
    const geo = bmp.bio || bmp.swale || null;
    const design = _designFor(bmp, params);
    const saBot = geo ? (geo.saBot ?? geo.saTop ?? 0) : 0;
    const rvReservoirCf = geo && design ? (geo.dSump || 0) * (design.nGravel || 0) * saBot : 0;
    const underdrain = geo ? geo.underdrain ?? null : null;
    const rvAppliedCf = train[i].rvApplied;
    return { name: bmp.name, type: bmp.type, underdrain, rvReservoirCf, rvAppliedCf,
             creditCf: underdrain === 'Y' ? rvReservoirCf : rvAppliedCf };
  });
}
```

(`trainOutputs` returns one entry per input BMP in order, with `rvApplied`; `_designFor` returns the `params.bmpDesign` record or null.)

- [ ] **Step 6: Run, sync, parity**

```bash
cd summary_calculator && node --test tests/*.test.mjs && cd ..
bash scripts/sync-education-engines.sh
cd education && node --test tests/*.test.mjs && cd ..
cd populator && node --test tests/*.test.mjs tests/mappings/*.test.mjs && cd ..
```
Expected: all PASS. (`tests/backward-compat.test.mjs` still passes: the frozen fixture is rejected before `bmpSchema` is computed.)

- [ ] **Step 7: Commit**

```bash
git add summary_calculator/src/parse.mjs summary_calculator/src/aggregate.mjs summary_calculator/tests/parse.test.mjs summary_calculator/tests/aggregate.test.mjs education/src/parse.mjs education/src/aggregate.mjs
git commit -m "Expose BMP layout, blank inputs, cleanouts, swale underdrain, Ksat and EISA credit per BMP"
```

---

## Task 7: `comp_sheets/` scaffold, third engine copy, sync and parity (mechanical)

**Files:**
- Create: `comp_sheets/package.json`, `comp_sheets/tests/helpers.mjs`, `comp_sheets/tests/engine-copy.test.mjs`
- Create (copies): `comp_sheets/src/{calc,aggregate,parse}.mjs`
- Modify: `scripts/sync-education-engines.sh`, `education/tests/engine-parity.test.mjs`

- [ ] **Step 1: Write the failing parity test** — append to `education/tests/engine-parity.test.mjs` (it already defines `ROOT`, `join`, `readFile`):

```js
for (const name of ['calc', 'aggregate', 'parse']) {
  test(`engine-parity: comp_sheets ${name}.mjs byte-identical with summary_calculator`, async () => {
    const summary = await readFile(join(ROOT, 'summary_calculator', 'src', `${name}.mjs`), 'utf8');
    const comp    = await readFile(join(ROOT, 'comp_sheets',        'src', `${name}.mjs`), 'utf8');
    assert.equal(comp, summary,
      `comp_sheets ${name}.mjs diverges — run \`bash scripts/sync-education-engines.sh\``);
  });
}
```

- [ ] **Step 2: Run to verify failure**

Run: `cd education && node --test tests/engine-parity.test.mjs`
Expected: FAIL — `ENOENT … comp_sheets/src/calc.mjs`.

- [ ] **Step 3: Extend the sync script** — replace all of `scripts/sync-education-engines.sh` with:

```bash
#!/usr/bin/env bash
# Copies the engine (calc/aggregate/parse.mjs) from summary_calculator to the
# education app and the comp sheets app. All three copies must stay
# byte-identical (education/tests/engine-parity.test.mjs).
set -euo pipefail
ROOT="$(git rev-parse --show-toplevel)"
mkdir -p "$ROOT/comp_sheets/src"
for f in calc.mjs aggregate.mjs parse.mjs; do
  cp "$ROOT/summary_calculator/src/$f" "$ROOT/education/src/$f"
  cp "$ROOT/summary_calculator/src/$f" "$ROOT/comp_sheets/src/$f"
done
echo "Education and comp_sheets engine files synced from summary_calculator"
```

- [ ] **Step 4: Create `comp_sheets/package.json`**

```json
{
  "name": "comp-sheets",
  "private": true,
  "type": "module",
  "scripts": {
    "test": "node --test tests/*.test.mjs",
    "build": "node build.js",
    "smoke": "playwright test"
  },
  "devDependencies": {
    "@playwright/test": "^1.47.0",
    "playwright": "^1.47.0"
  }
}
```

- [ ] **Step 5: Create `comp_sheets/tests/helpers.mjs`**

```js
// Shared test helpers: load vendored SheetJS / JSZip and parse a sample.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { parseWorkbook } from '../src/parse.mjs';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const XLSX = new Function(readFileSync(resolve(ROOT, 'populator/lib/sheetjs-bundle.js'), 'utf8') + '; return XLSX;')();
export const JSZip = new Function(readFileSync(resolve(ROOT, 'populator/lib/jszip.min.js'), 'utf8') + '; return JSZip;')();
globalThis.JSZip = JSZip;

export const SAMPLES = {
  minnesota: 'SW_Required_Provided_DOEE_EISA438_SAMPLE_MinnesotaAve.xlsx',
  trail: 'SW_Required_Provided_DOEE_EISA438_SAMPLE_Trail.xlsx',
  two: 'SW_Required_Provided_DOEE_EISA438_SAMPLE_TwoMethods.xlsx',
};

export function loadParsed(file) {
  const buf = readFileSync(resolve(ROOT, file));
  return parseWorkbook(XLSX.read(buf, { type: 'buffer', sheetStubs: true }));
}

export function approx(actual, expected, tol = 1e-6, msg = '') {
  if (Math.abs(actual - expected) > tol) {
    throw new Error(`${msg} expected ${expected} ± ${tol}, got ${actual}`);
  }
}
```

(This is the loader `populator/tests/populate.test.mjs` uses.)

- [ ] **Step 6: Create `comp_sheets/tests/engine-copy.test.mjs`**

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadParsed, SAMPLES } from './helpers.mjs';

test('comp_sheets engine copy parses every sample', () => {
  for (const f of Object.values(SAMPLES)) {
    const p = loadParsed(f);
    assert.equal(p.bmpSchema, 'current', f);
    assert.ok(p.bmps.length > 0, f);
  }
});
```

- [ ] **Step 7: Sync and run**

```bash
bash scripts/sync-education-engines.sh
cd education && node --test tests/engine-parity.test.mjs && cd ..
cd comp_sheets && npm install && node --test tests/*.test.mjs && cd ..
```
Expected: sync prints `Education and comp_sheets engine files synced from summary_calculator`; both test runs PASS. `npm install` creates `comp_sheets/package-lock.json`.

- [ ] **Step 8: Commit**

```bash
git add scripts/sync-education-engines.sh education/tests/engine-parity.test.mjs comp_sheets/package.json comp_sheets/package-lock.json comp_sheets/src comp_sheets/tests
git commit -m "Scaffold the comp sheets app with a third synced engine copy"
```

---
## Task 8: comp-model skeleton — utilities, BMP list, context (judgement)

Decisions fixed here:
- A BMP gets a comp sheet when its type is Bioretention, Dry Swale or Permeable Pavement, it has its geometry object (`bio` / `swale` / `pp`), and PARAMS has its Type / Sub-Type (`bmpParamWarning` is null). Anything else is listed as unsupported with a reason. PP "Standard" has no PARAMS row in the template, so it is listed as unsupported.
- Sections are produced by an ordered list of builder functions in `comp-model.mjs`. This task creates the list empty; Tasks 9–16 each add one builder. A builder has the signature `(ctx, bmp, i, kind, model) → { section, inputs?, values?, warnings?, avResult? }` and may read `model.values` set by earlier builders.

**Files:**
- Create: `comp_sheets/src/comp-util.mjs`, `comp_sheets/src/comp-model.mjs`
- Test: `comp_sheets/tests/comp-model.test.mjs`

- [ ] **Step 1: Write the failing tests** — create `comp_sheets/tests/comp-model.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadParsed, SAMPLES } from './helpers.mjs';
import { listCompSheetBmps, buildCompContext, buildCompModel, buildCompModels } from '../src/comp-model.mjs';
import { cuLine, cuNum, cuCheck } from '../src/comp-util.mjs';

const two = loadParsed(SAMPLES.two);
const minn = loadParsed(SAMPLES.minnesota);
const trail = loadParsed(SAMPLES.trail);

test('listCompSheetBmps: MinnesotaAve has 9 supported BMPs and lists the tree rows as unsupported', () => {
  const { supported, unsupported } = listCompSheetBmps(minn);
  assert.deepEqual(supported.map(b => b.name),
    ['BMP-02-A', 'BMP-02-B', 'BMP-03-A', 'BMP-04-A', 'BMP-05-A', 'BMP-05-S', 'BMP-06-A', 'BMP-07-A', 'BMP-08-A']);
  assert.ok(unsupported.length > 0);
  for (const u of unsupported) {
    assert.ok(u.reason.length > 0, u.name);
    assert.ok(!['Bioretention', 'Dry Swale', 'Permeable Pavement'].includes(u.type), u.name);
  }
});

test('listCompSheetBmps: TwoMethods 4, Trail 6', () => {
  assert.equal(listCompSheetBmps(two).supported.length, 4);
  assert.deepEqual(listCompSheetBmps(trail).supported.map(b => b.name),
    ['SW-PA-A', 'SW-PA-B', 'SW-PA-C', 'SW-BR-B', 'SW-BR-C', 'SW-BS-B']);
});

test('listCompSheetBmps: a sub-type with no PARAMS row (PP Standard) is unsupported', () => {
  const p = structuredClone(two);
  p.bmps.push({ name: 'PP-STD', type: 'Permeable Pavement', subType: 'Standard', cdaId: null, sdaId: 'SDA-1',
                downstream: null, blankLabels: [], pp: { sa: 100, dReservoir: 1, dSump: 0, ksat: null } });
  const { unsupported } = listCompSheetBmps(p);
  const u = unsupported.find(x => x.name === 'PP-STD');
  assert.match(u.reason, /not in PARAMS/);
});

test('buildCompModel: header fields and title inputs', () => {
  const ctx = buildCompContext(two);
  const bmp = two.bmps.find(b => b.name === 'BMP-03-SW-DOEE');
  const m = buildCompModel(ctx, bmp);
  assert.equal(m.kind, 'swale');
  assert.equal(m.typeLabel, 'Dry Swale');
  assert.equal(m.bmpName, 'BMP-03-SW-DOEE');
  assert.equal(m.cdaId, 'CDA-3');
  assert.equal(m.legacy, false);
  assert.equal(m.project.number, 'DTA-TM01');
  assert.deepEqual(
    { bmpId: m.inputs.bmpId, cdaId: m.inputs.cdaId, sdaId: m.inputs.sdaId, projectNumber: m.inputs.projectNumber },
    { bmpId: 'BMP-03-SW-DOEE', cdaId: 'CDA-3', sdaId: 'SDA-1', projectNumber: 'DTA-TM01' });
});

test('buildCompModels: one model per supported BMP, in sheet order', () => {
  const { models, unsupported } = buildCompModels(minn);
  assert.equal(models.length, 9);
  assert.equal(models[0].bmpName, 'BMP-02-A');
  assert.ok(Array.isArray(unsupported));
});

test('comp-util: number formatting, line defaults, verdicts', () => {
  assert.equal(cuNum(1234.5), '1,234.50');
  assert.equal(cuNum(null), '—');
  assert.equal(cuNum(0.0833, 3), '0.083');
  assert.equal(cuNum('Y'), 'Y');
  const l = cuLine('givens', { key: 'saTop', cell: 'in', value: 150 });
  assert.deepEqual(Object.keys(l).sort(),
    ['cell', 'check', 'equation', 'key', 'label', 'note', 'section', 'substituted', 'symbol', 'units', 'value'].sort());
  assert.equal(cuCheck(true), 'OK');
  assert.equal(cuCheck(false), 'NG');
  assert.equal(cuCheck(null), null);
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd comp_sheets && node --test tests/comp-model.test.mjs`
Expected: FAIL — `Cannot find module '…/comp_sheets/src/comp-model.mjs'`.

- [ ] **Step 3: Create `comp_sheets/src/comp-util.mjs`**

```js
// Shared constants and helpers for the comp-sheet model, print view and
// Excel fill. Private helpers carry the `cu` prefix (single-scope build).

export const COMP_KIND_BY_TYPE = {
  'Bioretention': 'bio',
  'Dry Swale': 'swale',
  'Permeable Pavement': 'pp',
};
export const KIND_LABEL = { bio: 'Bioretention', swale: 'Dry Swale', pp: 'Permeable Pavement' };
export const KIND_FILE = { bio: 'bioretention', swale: 'dry-swale', pp: 'permeable-pavement' };
export const KIND_SPEC = {
  bio: 'DOEE SWM Guidebook §3.6 (Eq. 3.5)',
  swale: 'DOEE SWM Guidebook §3.11 (Eq. 3.23)',
  pp: 'DOEE SWM Guidebook §3.5 (Eq. 3.3, 3.4)',
};
export const SECTION_TITLES = {
  givens: 'Givens',
  retention: 'Retention (SWRv credit)',
  checks: 'Sizing and design checks',
  detention: 'Detention (DOEE adjusted CN)',
  eisa: 'EISA 438 credit',
};

// Number → display string. null / undefined / '' / NaN → '—'; strings pass through.
export function cuNum(v, digits = 2) {
  if (v == null || v === '') return '—';
  if (typeof v !== 'number') return String(v);
  if (!Number.isFinite(v)) return '—';
  return v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

// A comp-sheet line with every field present.
export function cuLine(section, fields) {
  return {
    section, key: null, cell: null, label: '', symbol: '', equation: '', substituted: '',
    value: null, units: '', note: '', check: null, ...fields,
  };
}

// true → 'OK', false → 'NG', anything else → null.
export function cuCheck(ok) {
  return ok === true ? 'OK' : ok === false ? 'NG' : null;
}

// Excel-like "blank is 0" for numbers used in a formula.
export function cuZ(v) {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}
```

- [ ] **Step 4: Create `comp_sheets/src/comp-model.mjs`**

```js
// Comp-sheet model: parsed workbook + one BMP → ordered sections of lines.
// Pure: no DOM, no I/O. Every number comes from the engine (calc /
// aggregate) or from the same formula the template uses.
import {
  trainOutputs, trainChecks, sharedCdaBmps, eisaBmpCredits, detentionBmpRollup,
  bmpParamWarning,
} from './aggregate.mjs';
import { COMP_KIND_BY_TYPE, KIND_LABEL } from './comp-util.mjs';

export const LEGACY_WARNING =
  'Old BMP layout: this workbook predates the 81/86-column BMP sheet. ' +
  'Values the old layout lacks (underdrain, Ksat, cleanouts, swale geometry) show "—". ' +
  'Regenerate from the current template for a complete comp sheet.';

// Section builders, in print order (Tasks 9–16 add to this list).
const SECTION_BUILDERS = [];

function cmGeo(bmp, kind) {
  return kind === 'pp' ? bmp.pp : kind === 'bio' ? bmp.bio : bmp.swale;
}

export function listCompSheetBmps(parsed) {
  const supported = [];
  const unsupported = [];
  for (const bmp of parsed.bmps || []) {
    const kind = COMP_KIND_BY_TYPE[bmp.type];
    if (!kind) {
      unsupported.push({ name: bmp.name, type: bmp.type || '',
        reason: `No comp sheet for ${bmp.type || 'a row with no BMP Type'}` });
      continue;
    }
    const warn = bmpParamWarning(bmp, parsed.params);
    if (warn) { unsupported.push({ name: bmp.name, type: bmp.type, reason: warn }); continue; }
    if (!cmGeo(bmp, kind)) {
      unsupported.push({ name: bmp.name, type: bmp.type, reason: 'No geometry on the BMP row' });
      continue;
    }
    supported.push(bmp);
  }
  return { supported, unsupported };
}

// Project-wide results every model needs, computed once.
export function buildCompContext(parsed) {
  const bmps = parsed.bmps || [];
  const cdas = parsed.cdas || [];
  const params = parsed.params;
  return {
    parsed, params, bmps, cdas,
    project: parsed.project || {},
    cdaProposed: parsed.cdaProposed || [],
    legacy: parsed.bmpSchema === 'legacy',
    train: trainOutputs(bmps, cdas, params),
    trainCheck: trainChecks(bmps),
    eisa: eisaBmpCredits(bmps, cdas, params),
    detention: detentionBmpRollup(parsed.cdaExisting, parsed.cdaProposed, bmps, params),
    shared: new Set(sharedCdaBmps(bmps)),
  };
}

export function buildCompModel(ctx, bmp) {
  const i = ctx.bmps.indexOf(bmp);
  if (i < 0) throw new Error(`${bmp.name} is not in this workbook`);
  const kind = COMP_KIND_BY_TYPE[bmp.type];
  if (!kind) throw new Error(`${bmp.name}: no comp sheet for ${bmp.type}`);
  const model = {
    kind,
    bmpName: bmp.name,
    typeLabel: KIND_LABEL[kind],
    subType: bmp.subType ?? '',
    sdaId: bmp.sdaId ?? '',
    cdaId: bmp.cdaId ?? '',
    project: { name: ctx.project.name ?? '', number: ctx.project.number ?? '' },
    legacy: ctx.legacy,
    inputs: {
      projectName: ctx.project.name ?? '',
      projectNumber: ctx.project.number ?? '',
      bmpId: bmp.name,
      subType: bmp.subType ?? '',
      sdaId: bmp.sdaId ?? '',
      cdaId: bmp.cdaId ?? '',
    },
    sections: [],
    values: {},
    avResult: null,
    warnings: ctx.legacy ? [LEGACY_WARNING] : [],
  };
  for (const build of SECTION_BUILDERS) {
    const out = build(ctx, bmp, i, kind, model);
    model.sections.push(out.section);
    Object.assign(model.inputs, out.inputs || {});
    Object.assign(model.values, out.values || {});
    model.warnings.push(...(out.warnings || []));
    if (out.avResult !== undefined) model.avResult = out.avResult;
  }
  return model;
}

export function buildCompModels(parsed) {
  const { supported, unsupported } = listCompSheetBmps(parsed);
  const ctx = buildCompContext(parsed);
  return { models: supported.map(b => buildCompModel(ctx, b)), unsupported, ctx };
}
```

- [ ] **Step 5: Run**

Run: `cd comp_sheets && node --test tests/*.test.mjs`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add comp_sheets/src/comp-util.mjs comp_sheets/src/comp-model.mjs comp_sheets/tests/comp-model.test.mjs
git commit -m "Add the comp sheet model skeleton: supported BMPs, shared context, model header"
```

---
## Task 9: comp-model — Givens section (mechanical)

Every given is an Excel input (`cell: 'in'`). Its key is the name of its blank cell (`in_<key>`, Task 19). A required input the template read as blank (`bmp.blankLabels`) prints "—" and is written to Excel as an empty cell (Excel then reads 0, exactly as the template does).

**Files:**
- Create: `comp_sheets/src/comp-givens.mjs`
- Modify: `comp_sheets/src/comp-model.mjs` (register the builder)
- Test: `comp_sheets/tests/comp-givens.test.mjs`

- [ ] **Step 1: Write the failing tests** — create `comp_sheets/tests/comp-givens.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadParsed, SAMPLES } from './helpers.mjs';
import { buildCompContext, buildCompModel } from '../src/comp-model.mjs';
import { GIVEN_KEYS } from '../src/comp-givens.mjs';

const two = loadParsed(SAMPLES.two);
const trail = loadParsed(SAMPLES.trail);
const model = (p, name) => buildCompModel(buildCompContext(p), p.bmps.find(b => b.name === name));
const givens = (m) => m.sections.find(s => s.id === 'givens');
const lineOf = (m, key) => givens(m).lines.find(l => l.key === key);

test('givens: bioretention inputs in a fixed order, all Excel inputs', () => {
  const m = model(two, 'BMP-01-BIO-A');
  assert.deepEqual(givens(m).lines.map(l => l.key), GIVEN_KEYS.bio);
  assert.ok(givens(m).lines.every(l => l.cell === 'in' && l.section === 'givens'));
  assert.equal(lineOf(m, 'saTop').value, 150);
  assert.equal(lineOf(m, 'dMedia').value, 2);
  assert.equal(lineOf(m, 'dPond').value, 0.5);
  assert.equal(lineOf(m, 'nMedia').value, 0.25);
  assert.equal(lineOf(m, 'nGravel').value, 0.4);
  assert.equal(lineOf(m, 'retMult').value, 1);
  assert.equal(lineOf(m, 'ksat').value, 1);
  assert.match(lineOf(m, 'ksat').note, /Typed/);
  for (const k of GIVEN_KEYS.bio) assert.ok(k in m.inputs, k);
});

test('givens: Ksat default note when Ksat is not typed (Trail SW-BR-B, HSG B)', () => {
  const m = model(trail, 'SW-BR-B');
  assert.equal(lineOf(m, 'ksat').value, 1.0);
  assert.match(lineOf(m, 'ksat').note, /HSG default/);
});

test('givens: dry swale carries channel geometry and the Swale Method', () => {
  const m = model(two, 'BMP-04-SW-ACT');
  assert.deepEqual(givens(m).lines.map(l => l.key), GIVEN_KEYS.swale);
  assert.equal(m.inputs.method, 'Actual');
  assert.equal(m.inputs.length, 80);
  assert.equal(m.inputs.width, 4);
  assert.equal(m.inputs.invUs, 100);
  assert.equal(m.inputs.invDs, 99.2);
  assert.equal(m.inputs.hCd, 1);
  assert.equal(m.inputs.xCd, 40);
  assert.equal(m.inputs.saBot, 320);
});

test('givens: permeable pavement', () => {
  const m = model(trail, 'SW-PA-A');
  assert.deepEqual(givens(m).lines.map(l => l.key), GIVEN_KEYS.pp);
  assert.equal(m.inputs.ap, 21964);
  assert.equal(m.inputs.dp, 1);
  assert.equal(m.inputs.ksat, 4.8);
  assert.equal(m.inputs.tf, 0.083);
});

test('givens: a required input read as blank prints "—" (value null)', () => {
  const p = structuredClone(two);
  const b = p.bmps.find(x => x.name === 'BMP-01-BIO-A');
  b.blankLabels = ['d_choker (ft)'];
  const m = model(p, 'BMP-01-BIO-A');
  assert.equal(lineOf(m, 'dChoker').value, null);
  assert.equal(m.inputs.dChoker, null);
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd comp_sheets && node --test tests/comp-givens.test.mjs`
Expected: FAIL — `Cannot find module '…/comp-givens.mjs'`.

- [ ] **Step 3: Create `comp_sheets/src/comp-givens.mjs`**

```js
// Givens: the BMP row inputs (and the PARAMS values the template looks up),
// each an Excel input cell in_<key>. Rows: [key, label, symbol, units,
// note (string or (geo) => string), read(geo, design, bmp, ctx), blankLabel].
// blankLabel is the BMP header the parser records in bmp.blankLabels when the
// cell was blank (then the value is printed as "—").
import { bmpDesignFor, bmpKsat } from './aggregate.mjs';
import { PP_TF_DAYS } from './calc.mjs';
import { cuLine, SECTION_TITLES } from './comp-util.mjs';

const CG_STACK = [
  ['saTop', 'Surface area, top', 'SA_top', 'sf', 'BMP col N (plan footprint)', g => g.saTop, 'SA top (SF)'],
  ['saBot', 'Surface area, bottom', 'SA_bot', 'sf', 'BMP col O; blank → SA_top', g => g.saBot ?? g.saTop, null],
  ['dTopsoil', 'Topsoil / mulch depth', 'd_topsoil', 'ft', 'BMP col Q', g => g.dTopsoil, 'd_topsoil (ft)'],
  ['dMedia', 'Filter media depth', 'd_media', 'ft', 'BMP col R', g => g.dMedia, 'd_media (ft)'],
  ['nMedia', 'Media porosity', 'η_media', '', 'PARAMS_BMP (typically 0.25)', (g, d) => d.nMedia, null],
  ['dChoker', 'Choker course depth', 'd_choker', 'ft', 'BMP col T', g => g.dChoker, 'd_choker (ft)'],
  ['dGravel', 'Gravel layer depth', 'd_gravel', 'ft', 'BMP col U', g => g.dGravel, 'd_gravel (ft)'],
  ['nGravel', 'Gravel porosity', 'η_gravel', '', 'PARAMS_BMP (typically 0.40)', (g, d) => d.nGravel, null],
  ['underdrain', 'Underdrain', 'UD', 'Y/N', 'BMP col V', g => g.underdrain, null],
  ['udDiameter', 'Underdrain diameter', 'Ø_UD', 'in', 'BMP col W', g => g.udDiameterIn, null],
  ['udHeadspace', 'Gravel above the underdrain', 'h_UD', 'ft', 'BMP col X', g => g.udHeadspace, null],
  ['dPond', 'Ponding depth', 'd_pond', 'ft', 'BMP col AA; official range 0.25–1.5 ft', g => g.dPond, 'd_pond (ft)'],
];

const CG_BIO = [
  ['ksat', 'Infiltration rate', 'Ksat', 'ft/d',
    g => (typeof g.ksat === 'number'
      ? 'Typed in BMP col AB (field-verified); must exceed 0.1 ft/d'
      : 'HSG default from PARAMS_Ksat (most restrictive HSG in the CDA); must exceed 0.1 ft/d'),
    (g, d, bmp, ctx) => bmpKsat(bmp, ctx.cdas, ctx.params), null],
  ['retMult', 'Retention multiplier', 'f_Rv', '', 'PARAMS_BMP (Standard 0.6, Enhanced 1.0)', (g, d) => d.retMultiplier, null],
  ['topElev', 'Bioretention surface elevation', 'El_surf', 'ft', 'BMP col AW', g => g.topElev, null],
  ['head15', '15-yr head over the overflow', 'h_15', 'ft', 'BMP col AY', g => g.head15, null],
  ['sidewalkElev', 'Lowest adjacent sidewalk', 'El_sw', 'ft', 'BMP col AZ', g => g.sidewalkElev, null],
  ['curbCutElev', 'Lowest curb-cut', 'El_cc', 'ft', 'BMP col BA', g => g.curbCutElev, null],
  ['cleanouts', 'Observation wells / cleanouts', 'N_obs', 'ea', 'BMP col BE', g => g.cleanouts, null],
];

const CG_SWALE = [
  ['retMult', 'Retention multiplier', 'f_Rv', '', 'PARAMS_BMP (Dry Swale 0.6)', (g, d) => d.retMultiplier, null],
  ['method', 'Swale Method', 'Method', '', 'BMP col CA: DOEE (Eq. 3.23) or Actual (check-dam wedge)', g => g.method, null],
  ['length', 'Swale length', 'L_s', 'ft', 'BMP col BF', g => g.length, null],
  ['width', 'Swale bottom width', 'w_s', 'ft', 'BMP col BG', g => g.bottomWidth, null],
  ['sideSlope', 'Side slope', 'z', 'H:V', 'BMP col BH', g => g.sideSlope, null],
  ['invUs', 'Invert, upstream', 'Inv_US', 'ft', 'BMP col BQ', g => g.invUs, null],
  ['invDs', 'Invert, downstream', 'Inv_DS', 'ft', 'BMP col BR', g => g.invDs, null],
  ['hCd', 'Check-dam height', 'H_cd', 'ft', 'BMP col BU; must equal d_pond', g => g.checkDamHeight, null],
  ['xCd', 'Check-dam spacing', 'X_cd', 'ft', 'BMP col BV', g => g.checkDamSpacing, null],
  ['topBankUs', 'Top of bank, upstream', 'TB_US', 'ft', 'BMP col BI', g => g.topBankUs, null],
  ['topBankDs', 'Top of bank, downstream', 'TB_DS', 'ft', 'BMP col BJ', g => g.topBankDs, null],
  ['topUs', 'Top of grade, upstream', 'TG_US', 'ft', 'BMP col BK', g => g.topUs, null],
  ['topDs', 'Top of grade, downstream', 'TG_DS', 'ft', 'BMP col BL', g => g.topDs, null],
  ['curbCutUs', 'Curb-cut, upstream', 'CC_US', 'ft', 'BMP col BM', g => g.curbCutUs, null],
  ['curbCutDs', 'Curb-cut, downstream', 'CC_DS', 'ft', 'BMP col BN', g => g.curbCutDs, null],
  ['sidewalkUs', 'Sidewalk, upstream', 'SW_US', 'ft', 'BMP col BO', g => g.sidewalkUs, null],
  ['sidewalkDs', 'Sidewalk, downstream', 'SW_DS', 'ft', 'BMP col BP', g => g.sidewalkDs, null],
  ['head15', '15-yr head over the check dam', 'h_15', 'ft', 'BMP col BT', g => g.head15, null],
  ['cleanouts', 'Observation wells / cleanouts', 'N_obs', 'ea', 'BMP col BW', g => g.cleanouts, null],
];

const CG_PP = [
  ['ap', 'Permeable pavement surface area', 'Ap', 'sf', 'BMP col F: total permeable pavement surface area', g => g.sa, 'PP SA Aₚ (SF)'],
  ['dp', 'Reservoir layer depth', 'dp', 'ft', 'BMP col G: includes the infiltration sump for underdrained Enhanced designs', g => g.dReservoir, 'PP dp (ft)'],
  ['dSump', 'Infiltration sump depth', 'd_sump', 'ft', 'BMP col H: Underdrained Enhanced only', g => g.dSump, 'PP d_sump (ft)'],
  ['nr', 'Reservoir porosity', 'η_r', '', 'PARAMS_BMP: 0.4 for No. 57 stone', (g, d) => d.nReservoir, null],
  ['ksat', 'Infiltration rate', 'Ksat', 'ft/d',
    g => (typeof g.ksat === 'number'
      ? 'Typed in BMP col I (field-verified; with an impermeable liner enter 0)'
      : 'HSG default from PARAMS_Ksat (most restrictive HSG in the CDA)'),
    (g, d, bmp, ctx) => bmpKsat(bmp, ctx.cdas, ctx.params), null],
  ['tf', 'Fill time', 't_f', 'd', 'DOEE: assume 0.083 days (2 hours)', () => PP_TF_DAYS, null],
  ['retMult', 'Retention multiplier', 'f_Rv', '', 'PARAMS_BMP', (g, d) => d.retMultiplier, null],
];

const CG_ROWS = { bio: [...CG_STACK, ...CG_BIO], swale: [...CG_STACK, ...CG_SWALE], pp: CG_PP };

export const GIVEN_KEYS = Object.fromEntries(
  Object.entries(CG_ROWS).map(([k, rows]) => [k, rows.map(r => r[0])]));

export function buildGivens(ctx, bmp, i, kind) {
  const geo = kind === 'pp' ? bmp.pp : kind === 'bio' ? bmp.bio : bmp.swale;
  const design = bmpDesignFor(bmp, ctx.params) || {};
  const blanks = new Set(bmp.blankLabels || []);
  const inputs = {};
  const lines = [];
  for (const [key, label, symbol, units, note, read, blankLabel] of CG_ROWS[kind]) {
    let value = read(geo, design, bmp, ctx);
    if (value === undefined || (blankLabel && blanks.has(blankLabel))) value = null;
    inputs[key] = value;
    lines.push(cuLine('givens', {
      key, cell: 'in', label, symbol, value, units,
      note: typeof note === 'function' ? note(geo) : note,
    }));
  }
  return { section: { id: 'givens', title: SECTION_TITLES.givens, lines }, inputs };
}
```

- [ ] **Step 4: Register the builder** — in `comp_sheets/src/comp-model.mjs` add `import { buildGivens } from './comp-givens.mjs';` after the comp-util import and change `const SECTION_BUILDERS = [];` to `const SECTION_BUILDERS = [buildGivens];`.

- [ ] **Step 5: Run**

Run: `cd comp_sheets && node --test tests/*.test.mjs`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add comp_sheets/src/comp-givens.mjs comp_sheets/src/comp-model.mjs comp_sheets/tests/comp-givens.test.mjs
git commit -m "Add the Givens section to the comp sheet model"
```

---
## Task 10: comp-model — Retention, common lines + bioretention storage (judgement)

The Retention section is: type-specific storage lines (ending in `sv`, `rvStruct`, and for bio/swale `dSump`), then the lines every type shares — tree credit, the Max BMP Credit P from the CDA land cover (official General Retention `'2. BMP Data'` col P), upstream Q, R = P + Q, Rv applied = MIN(Rv, R) + trees, U = MAX(R − Rv, 0), downstream BMP and Train Check. Values come from `ctx.train[i]` (`trainOutputs`), so they equal the deck and the template; the storage lines recompute the parts with the same calc functions so a reviewer can follow them.

`capApplies` ('Y'/'N') carries the template rule "no CDA and nothing routed in → no cap" (`trainOutputs` returns `maxToBmp: null`).

**Files:**
- Create: `comp_sheets/src/comp-retention.mjs`
- Modify: `comp_sheets/src/comp-model.mjs` (register)
- Test: `comp_sheets/tests/comp-retention.test.mjs`

- [ ] **Step 1: Write the failing tests** — create `comp_sheets/tests/comp-retention.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadParsed, SAMPLES, approx } from './helpers.mjs';
import { buildCompContext, buildCompModel } from '../src/comp-model.mjs';

const two = loadParsed(SAMPLES.two);
const ctxTwo = buildCompContext(two);
const model = (ctx, name) => buildCompModel(ctx, ctx.bmps.find(b => b.name === name));
const ret = (m) => m.sections.find(s => s.id === 'retention');
const val = (m, key) => ret(m).lines.find(l => l.key === key).value;

test('retention: TwoMethods BMP-01-BIO-A hand values (Sv, P, U)', () => {
  const m = model(ctxTwo, 'BMP-01-BIO-A');
  approx(val(m, 'saAvg'), 150, 1e-9);
  approx(val(m, 'svMedia'), 159.375, 1e-9);
  approx(val(m, 'svPond'), 75, 1e-9);
  approx(val(m, 'sv'), 234.375, 1e-9);
  approx(val(m, 'rvStruct'), 234.375, 1e-9);
  approx(val(m, 'P'), 423.9375, 1e-9);
  approx(val(m, 'qUpstream'), 0, 1e-9);
  approx(val(m, 'R'), 423.9375, 1e-9);
  approx(val(m, 'rvApplied'), 234.375, 1e-9);
  approx(val(m, 'remaining'), 189.5625, 1e-9);
  assert.equal(val(m, 'downstream'), 'BMP-03-SW-DOEE');
  assert.equal(val(m, 'trainCheck'), '✓');
  assert.equal(val(m, 'capApplies'), 'Y');
  approx(m.values.sv, 234.375, 1e-9);
  approx(m.values.remaining, 189.5625, 1e-9);
});

test('retention: P equation inputs are the CDA land cover and PARAMS Rv', () => {
  const m = model(ctxTwo, 'BMP-01-BIO-A');
  assert.equal(m.inputs.aImpVeh, 3000);
  assert.equal(m.inputs.aBmp, 150);
  assert.equal(m.inputs.rvImpVeh, 0.95);
  assert.equal(m.inputs.rvNatural, 0);
  const p = ret(m).lines.find(l => l.key === 'P');
  assert.match(p.equation, /1\.7 \/ 12/);
});

test('retention: every Excel input line has its key in model.inputs', () => {
  const m = model(ctxTwo, 'BMP-01-BIO-A');
  for (const l of ret(m).lines.filter(l => l.cell === 'in')) assert.ok(l.key in m.inputs, l.key);
  assert.ok(ret(m).lines.every(l => l.key && l.cell));
});

test('retention: no CDA and nothing routed in → no cap (capApplies N, R and U blank)', () => {
  const p = structuredClone(two);
  const b = p.bmps.find(x => x.name === 'BMP-01-BIO-A');
  b.cdaId = null;
  b.downstream = null;
  const m = model(buildCompContext(p), 'BMP-01-BIO-A');
  assert.equal(val(m, 'capApplies'), 'N');
  assert.equal(val(m, 'R'), null);
  assert.equal(val(m, 'remaining'), null);
  approx(val(m, 'rvApplied'), 234.375, 1e-9);
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd comp_sheets && node --test tests/comp-retention.test.mjs`
Expected: FAIL — `TypeError: Cannot read properties of undefined (reading 'lines')` (no retention section yet).

- [ ] **Step 3: Create `comp_sheets/src/comp-retention.mjs`**

```js
// Retention section: storage (per BMP type), structural Rv, and the
// treatment-train cap from the official General Retention Compliance
// Calculator '2. BMP Data' (P, Q, R, T, U). Values come from the engine.
import { bioSizingSv, DOEE_MAX_CREDIT_RV } from './calc.mjs';
import { bmpDesignFor, cdaCoverByLandUse } from './aggregate.mjs';
import { cuLine, cuNum, cuZ, SECTION_TITLES } from './comp-util.mjs';

// [land use, area key, Rv key, subscript]
export const CR_LAND_USES = [
  ['Natural (Woods)', 'aNatural', 'rvNatural', 'N'],
  ['Compacted (Open Space)', 'aCompacted', 'rvCompacted', 'C'],
  ['Impervious Vehicular', 'aImpVeh', 'rvImpVeh', 'IV'],
  ['Impervious Non-Vehicular', 'aImpNonVeh', 'rvImpNonVeh', 'INV'],
  ['BMP', 'aBmp', 'rvBmp', 'BMP'],
];

const crN = (v, d = 3) => cuNum(v, d);
const crL = (fields) => cuLine('retention', fields);

function crStorageBio(bmp, design) {
  const g = bmp.bio;
  const t = bioSizingSv({
    saTop: g.saTop, saBot: g.saBot, dTopsoil: g.dTopsoil, dMedia: g.dMedia, nMedia: design.nMedia,
    dChoker: g.dChoker, dGravel: g.dGravel, nGravel: design.nGravel, dPond: g.dPond,
  });
  const c = t.components;
  const bot = g.saBot ?? g.saTop;
  return [
    crL({ key: 'saAvg', cell: 'cs', label: 'Average surface area', symbol: 'SA_avg',
      equation: 'SA_avg = (SA_top + SA_bot) / 2',
      substituted: `(${crN(g.saTop, 0)} + ${crN(bot, 0)}) / 2`, value: c.saAvg, units: 'sf' }),
    crL({ key: 'svMedia', cell: 'cs', label: 'Media and gravel storage', symbol: 'Sv_media',
      equation: 'Sv_media = SA_bot × ((d_topsoil + d_media) × η_media + (d_choker + d_gravel) × η_gravel)',
      substituted: `${crN(bot, 0)} × ((${crN(cuZ(g.dTopsoil))} + ${crN(cuZ(g.dMedia))}) × ${design.nMedia} + (${crN(cuZ(g.dChoker))} + ${crN(cuZ(g.dGravel))}) × ${design.nGravel})`,
      value: c.mediaGravelSv, units: 'cf' }),
    crL({ key: 'svPond', cell: 'cs', label: 'Ponding storage', symbol: 'Sv_pond',
      equation: 'Sv_pond = SA_avg × d_pond',
      substituted: `${crN(c.saAvg, 1)} × ${crN(cuZ(g.dPond))}`, value: c.pondSv, units: 'cf' }),
    crL({ key: 'sv', cell: 'cs', label: 'Storage volume (DOEE Eq. 3.5)', symbol: 'Sv',
      equation: 'Sv = Sv_media + Sv_pond',
      substituted: `${crN(c.mediaGravelSv, 2)} + ${crN(c.pondSv, 2)}`, value: t.value, units: 'cf' }),
  ];
}

// Template col Y (bio and swale rows): gravel below the underdrain.
export function crDSumpLine(g) {
  const ud = g.underdrain === 'Y';
  return crL({ key: 'dSump', cell: 'cs', label: 'Gravel below the underdrain', symbol: 'd_sump',
    equation: 'd_sump = IF(UD = "Y", MAX(0, d_gravel − h_UD − Ø_UD / 12), d_gravel)   (template col Y)',
    substituted: ud
      ? `MAX(0, ${crN(cuZ(g.dGravel))} − ${crN(cuZ(g.udHeadspace))} − ${crN(cuZ(g.udDiameterIn))} / 12)`
      : `UD ≠ Y → ${crN(cuZ(g.dGravel))}`,
    value: g.dSump ?? cuZ(g.dGravel), units: 'ft' });
}

export function crRvStructLine(sv, design, rv) {
  return crL({ key: 'rvStruct', cell: 'cs', label: 'Retention value of the BMP', symbol: 'Rv',
    equation: 'Rv = Sv × f_Rv', substituted: `${crN(sv, 2)} × ${design.retMultiplier}`,
    value: rv, units: 'cf', note: 'PARAMS_BMP retention multiplier' });
}

// Storage builders: (bmp, design, ctx, o) → lines (must include sv and rvStruct).
// Tasks 11 and 12 add 'pp' and 'swale'.
const CR_STORAGE = {
  bio: (bmp, design, ctx, o) => [
    ...crStorageBio(bmp, design),
    crRvStructLine(o.sv, design, o.structuralRv),
    crDSumpLine(bmp.bio),
  ],
};

export function buildRetention(ctx, bmp, i, kind) {
  const design = bmpDesignFor(bmp, ctx.params) || {};
  const o = ctx.train[i];
  const storage = CR_STORAGE[kind];
  const lines = storage ? storage(bmp, design, ctx, o) : [];
  const inputs = {};
  const add = (l) => { lines.push(l); if (l.cell === 'in') inputs[l.key] = l.value; };

  add(crL({ key: 'treeRv', cell: 'in', label: 'Tree credit on this row', symbol: 'Rv_trees',
    value: o.treeRv, units: 'cf', note: 'BMP col AN; not capped by R' }));

  const cover = cdaCoverByLandUse(ctx.cdas, bmp.cdaId) || {};
  const rvTable = ctx.params?.rv || {};
  const terms = [];
  for (const [lu, aKey, rvKey, sub] of CR_LAND_USES) {
    const rvRaw = rvTable[lu];
    const rv = typeof rvRaw === 'number' && Number.isFinite(rvRaw) ? rvRaw : DOEE_MAX_CREDIT_RV[lu];
    const area = cuZ(cover[lu]);
    add(crL({ key: aKey, cell: 'in', label: `CDA ${lu}`, symbol: `A_${sub}`, value: area, units: 'sf',
      note: `CDA_Proposed, ${bmp.cdaId || 'no CDA'}` }));
    add(crL({ key: rvKey, cell: 'in', label: `Rv coefficient, ${lu}`, symbol: `Rv_${sub}`, value: rv, units: '',
      note: 'PARAMS_Rv' }));
    terms.push(`${rv} × ${crN(area, 0)}`);
  }
  const capApplies = o.maxToBmp == null ? 'N' : 'Y';
  add(crL({ key: 'capApplies', cell: 'in', label: 'Cap applies', symbol: 'cap', value: capApplies, units: 'Y/N',
    note: capApplies === 'Y' ? 'BMP has a CDA or receives routed volume' : 'No CDA and nothing routed in: no cap (template col AR blank)' }));
  const P = o.hasCap ? o.maxCredit : 0;
  add(crL({ key: 'P', cell: 'cs', label: 'Max BMP credit from own CDA', symbol: 'P',
    equation: 'P = 1.7 / 12 × (Rv_N·A_N + Rv_C·A_C + Rv_IV·A_IV + Rv_INV·A_INV + Rv_BMP·A_BMP)',
    substituted: `1.7 / 12 × (${terms.join(' + ')})`, value: P, units: 'cf',
    note: "Official General Retention '2. BMP Data' col P (template col AR)" }));
  const parts = o.upstreamParts || [];
  add(crL({ key: 'qUpstream', cell: 'in', label: 'Volume routed in from upstream', symbol: 'Q',
    value: o.upstreamIn, units: 'cf',
    note: parts.length ? `Σ U of ${parts.map(p => `${p.name} (${crN(p.cf, 2)})`).join(', ')}` : 'No upstream BMP routes here' }));
  add(crL({ key: 'upstreamBmps', cell: 'in', label: 'Upstream BMPs', symbol: '',
    value: parts.length ? parts.map(p => p.name).join(', ') : '—', units: '' }));
  add(crL({ key: 'R', cell: 'cs', label: 'Max volume to this BMP', symbol: 'R',
    equation: 'R = P + Q', substituted: `${crN(P, 2)} + ${crN(o.upstreamIn, 2)}`,
    value: o.maxToBmp, units: 'cf', note: 'Template col CF' }));
  add(crL({ key: 'rvApplied', cell: 'cs', label: 'Retention credit applied', symbol: 'Rv_applied',
    equation: capApplies === 'Y' ? 'Rv_applied = MIN(Rv, R) + Rv_trees' : 'Rv_applied = Rv + Rv_trees',
    substituted: capApplies === 'Y'
      ? `MIN(${crN(o.structuralRv, 2)}, ${crN(o.maxToBmp, 2)}) + ${crN(o.treeRv, 2)}`
      : `${crN(o.structuralRv, 2)} + ${crN(o.treeRv, 2)}`,
    value: o.rvApplied, units: 'cf', note: 'Template col AS' }));
  add(crL({ key: 'remaining', cell: 'cs', label: 'Volume passed downstream', symbol: 'U',
    equation: 'U = MAX(R − Rv, 0)',
    substituted: capApplies === 'Y' ? `MAX(${crN(o.maxToBmp, 2)} − ${crN(o.structuralRv, 2)}, 0)` : '—',
    value: o.remaining, units: 'cf', note: 'Template col CG' }));
  add(crL({ key: 'downstream', cell: 'in', label: 'Downstream BMP', symbol: 'X',
    value: o.downstream ?? '—', units: '', note: 'Template col CD' }));
  add(crL({ key: 'trainCheck', cell: 'in', label: 'Train Check', symbol: '',
    value: o.trainCheck || '—', units: '', note: 'Template col CH' }));

  return {
    section: { id: 'retention', title: SECTION_TITLES.retention, lines },
    inputs,
    values: { sv: o.sv, structuralRv: o.structuralRv, treeRv: o.treeRv, P, Q: o.upstreamIn,
              R: o.maxToBmp, rvApplied: o.rvApplied, remaining: o.remaining },
  };
}

```

- [ ] **Step 4: Register** — in `comp_sheets/src/comp-model.mjs` add `import { buildRetention } from './comp-retention.mjs';` and set `const SECTION_BUILDERS = [buildGivens, buildRetention];`.

- [ ] **Step 5: Run**

Run: `cd comp_sheets && node --test tests/*.test.mjs`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add comp_sheets/src/comp-retention.mjs comp_sheets/src/comp-model.mjs comp_sheets/tests/comp-retention.test.mjs
git commit -m "Add the Retention section with bioretention storage and the treatment-train cap"
```

---
## Task 11: comp-model — Retention, permeable pavement storage (mechanical)

Official `'3.5 Permeable Pavement'`: Sv (Eq. 3.4) = Ap·(dp·ηr + Ksat·tf); Rv (C67) = Sv for Enhanced, Ap·(d_sump·ηr + Ksat·tf) + 5·Ap/100 for Underdrained Enhanced (and 5·Ap/100 for Standard, which the template has no PARAMS row for). The engine functions are `ppSizingSv` and `ppRetentionValue`.

**Files:**
- Modify: `comp_sheets/src/comp-retention.mjs`
- Test: `comp_sheets/tests/comp-retention.test.mjs` (append)

- [ ] **Step 1: Write the failing tests** — append:

```js
const trail = loadParsed(SAMPLES.trail);

test('retention: Trail SW-PA-A (PP Enhanced) hand values', () => {
  const m = model(buildCompContext(trail), 'SW-PA-A');
  // Sv = 21,964 × (1 × 0.4 + 4.8 × 0.083) = 17,536.0576
  approx(val(m, 'sv'), 17536.0576, 1e-6);
  approx(val(m, 'rvStruct'), 17536.0576, 1e-6);
  approx(val(m, 'P'), 4099.946667, 1e-5);
  approx(val(m, 'rvApplied'), 4099.946667, 1e-5);
  approx(val(m, 'remaining'), 0, 1e-9);
  assert.match(ret(m).lines.find(l => l.key === 'sv').equation, /Ap × \(dp × η_r \+ Ksat × t_f\)/);
});

test('retention: PP Underdrained Enhanced uses the official C67 form', () => {
  const p = structuredClone(trail);
  const b = p.bmps.find(x => x.name === 'SW-PA-A');
  b.subType = 'Underdrained Enhanced';
  b.pp.dSump = 0.5;
  const m = model(buildCompContext(p), 'SW-PA-A');
  // 21,964 × (0.5 × 0.4 + 4.8 × 0.083) + 5 × 21,964 / 100 = 14,241.4576
  approx(val(m, 'rvStruct'), 14241.4576, 1e-6);
  assert.match(ret(m).lines.find(l => l.key === 'rvStruct').equation, /5 × Ap \/ 100/);
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd comp_sheets && node --test tests/comp-retention.test.mjs`
Expected: FAIL — `Cannot read properties of undefined (reading 'value')` (no `sv` line for PP).

- [ ] **Step 3: Implement** — in `comp_sheets/src/comp-retention.mjs` change the calc import to

```js
import { bioSizingSv, ppSizingSv, ppRetentionValue, PP_TF_DAYS, DOEE_MAX_CREDIT_RV } from './calc.mjs';
import { bmpDesignFor, bmpKsat, cdaCoverByLandUse } from './aggregate.mjs';
```

add above `const CR_STORAGE = {`:

```js
function crStoragePp(bmp, design, ctx, o) {
  const g = bmp.pp;
  const k = cuZ(bmpKsat(bmp, ctx.cdas, ctx.params));
  const Ap = cuZ(g.sa), dp = cuZ(g.dReservoir), ds = cuZ(g.dSump), nr = cuZ(design.nReservoir);
  const sv = ppSizingSv({ sa: Ap, dReservoir: dp, nReservoir: nr, ksat: k }).value;
  const rv = ppRetentionValue({ subType: bmp.subType, sa: Ap, dSump: ds, nReservoir: nr, ksat: k,
    sv, retMultiplier: design.retMultiplier }).value;
  const ud = bmp.subType === 'Underdrained Enhanced';
  return [
    crL({ key: 'sv', cell: 'cs', label: 'Storage volume (DOEE Eq. 3.4)', symbol: 'Sv',
      equation: 'Sv = Ap × (dp × η_r + Ksat × t_f)',
      substituted: `${crN(Ap, 0)} × (${crN(dp)} × ${nr} + ${k} × ${PP_TF_DAYS})`, value: sv, units: 'cf',
      note: "Official '3.5 Permeable Pavement' C65" }),
    ud
      ? crL({ key: 'rvStruct', cell: 'cs', label: 'Retention value of the BMP', symbol: 'Rv',
          equation: 'Rv = Ap × (d_sump × η_r + Ksat × t_f) + 5 × Ap / 100',
          substituted: `${crN(Ap, 0)} × (${crN(ds)} × ${nr} + ${k} × ${PP_TF_DAYS}) + 5 × ${crN(Ap, 0)} / 100`,
          value: rv, units: 'cf', note: "Official '3.5 Permeable Pavement' C67 (Underdrained Enhanced)" })
      : crRvStructLine(sv, design, rv),
  ];
}
```

and add `pp: crStoragePp,` as an entry of `CR_STORAGE`. Note `o` is unused by PP but kept for the common signature; `rv` equals `o.structuralRv` (asserted by the parity test in Task 17).

- [ ] **Step 4: Run**

Run: `cd comp_sheets && node --test tests/*.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add comp_sheets/src/comp-retention.mjs comp_sheets/tests/comp-retention.test.mjs
git commit -m "Add permeable pavement storage to the comp sheet Retention section"
```

---

## Task 12: comp-model — Retention, dry swale storage (judgement)

The swale sheet always shows both ponding models side by side: DOEE Eq. 3.23 (SA_avg·d_pond, template col CB) and the check-dam wedge (template col CC). `sv` follows the Swale Method exactly as template col AO does (`drySwaleSizingSv`). When Method = Actual the sheet adds the deck's caution text; when the wedge cannot be computed (slope ≤ 0 or missing geometry) it shows "—" and uses DOEE, with the engine's warning.

**Files:**
- Modify: `comp_sheets/src/comp-retention.mjs`
- Test: `comp_sheets/tests/comp-retention.test.mjs` (append)

- [ ] **Step 1: Write the failing tests** — append:

```js
test('retention: TwoMethods BMP-03-SW-DOEE (DOEE Eq. 3.23) hand values', () => {
  const m = model(ctxTwo, 'BMP-03-SW-DOEE');
  approx(val(m, 'saAvg'), 560, 1e-9);
  approx(val(m, 'svMedia'), 333.36, 1e-9);
  approx(val(m, 'svPond'), 560, 1e-9);
  approx(val(m, 'svDoee'), 893.36, 1e-9);
  approx(val(m, 'slope'), 0.01, 1e-12);
  assert.equal(val(m, 'nCd'), 2);
  approx(val(m, 'fullBase'), 100, 1e-9);
  approx(val(m, 'wedge'), 256, 1e-9);
  approx(val(m, 'sv'), 893.36, 1e-9);
  approx(val(m, 'rvStruct'), 536.016, 1e-9);
  approx(val(m, 'qUpstream'), 189.5625, 1e-9);
  approx(val(m, 'R'), 458.729166667, 1e-6);
  approx(val(m, 'rvApplied'), 458.729166667, 1e-6);
  approx(val(m, 'remaining'), 0, 1e-9);
  assert.match(ret(m).lines.find(l => l.key === 'qUpstream').note, /BMP-01-BIO-A/);
});

test('retention: TwoMethods BMP-04-SW-ACT (Actual, truncated wedge) hand values', () => {
  const m = model(ctxTwo, 'BMP-04-SW-ACT');
  // wedge = N·w·X·(H − S·X/2) = 2·4·40·(1 − 0.01·40/2) = 256
  approx(val(m, 'wedge'), 256, 1e-9);
  approx(val(m, 'sv'), 589.36, 1e-9);
  approx(val(m, 'rvStruct'), 353.616, 1e-9);
  approx(val(m, 'R'), 458.729166667, 1e-6);
  approx(val(m, 'rvApplied'), 353.616, 1e-9);
  approx(val(m, 'remaining'), 105.113166667, 1e-6);
  assert.match(ret(m).lines.find(l => l.key === 'wedge').equation, /X·\(H − S·X\/2\)/);
  assert.match(ret(m).lines.find(l => l.key === 'sv').note, /confirm acceptance with the DOEE reviewer/);
});

test('retention: Actual with invert DS ≥ US falls back to DOEE and warns', () => {
  const p = structuredClone(two);
  const b = p.bmps.find(x => x.name === 'BMP-04-SW-ACT');
  b.swale.invDs = 100.5;
  const m = model(buildCompContext(p), 'BMP-04-SW-ACT');
  assert.equal(val(m, 'wedge'), null);
  approx(val(m, 'sv'), 893.36, 1e-9);
  assert.ok(m.warnings.some(w => /no check-dam wedge/.test(w)));
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd comp_sheets && node --test tests/comp-retention.test.mjs`
Expected: FAIL on the swale tests (no `saAvg` line for swale).

- [ ] **Step 3: Implement** — in `comp_sheets/src/comp-retention.mjs` add `drySwaleSizingSv` to the calc import, then add above `const CR_STORAGE = {`:

```js
export const SWALE_ACTUAL_NOTE =
  'Actual mode replaces DOEE’s SA_avg × d_pond with check-dam wedge storage. The official ' +
  'DOEE SWMP-BMP Calc uses Eq. 3.23; confirm acceptance with the DOEE reviewer. The wedge ' +
  'assumes a rectangular channel of bottom width w_s (side slopes ignored), so it is ' +
  'conservative relative to the trapezoidal section.';

function crStorageSwale(bmp, design) {
  const g = bmp.swale;
  const t = drySwaleSizingSv({
    saTop: g.saTop, saBot: g.saBot, dTopsoil: g.dTopsoil, dMedia: g.dMedia, nMedia: design.nMedia,
    dChoker: g.dChoker, dGravel: g.dGravel, nGravel: design.nGravel, dPond: g.dPond,
    method: g.method, length: g.length, bottomWidth: g.bottomWidth, invUs: g.invUs, invDs: g.invDs,
    checkDamHeight: g.checkDamHeight, checkDamSpacing: g.checkDamSpacing,
  });
  const c = t.components;
  const bot = g.saBot ?? g.saTop;
  const tr = t.pondTrace;
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const slope = isNum(g.length) && isNum(g.invUs) && isNum(g.invDs) && g.length !== 0
    ? (g.invUs - g.invDs) / g.length : null;
  const nCd = isNum(g.length) && isNum(g.checkDamSpacing) && g.checkDamSpacing !== 0
    ? Math.floor(g.length / g.checkDamSpacing) : null;
  const H = g.checkDamHeight, X = g.checkDamSpacing;
  const fullBase = slope != null && slope > 0 && isNum(H) ? H / slope : null;
  const truncated = tr ? tr.truncated : null;
  const actual = t.method === 'Actual';
  return {
    warnings: t.warnings.map(w => `${bmp.name}: ${w}`),
    lines: [
      crL({ key: 'saAvg', cell: 'cs', label: 'Average surface area', symbol: 'SA_avg',
        equation: 'SA_avg = (SA_top + SA_bot) / 2',
        substituted: `(${crN(g.saTop, 0)} + ${crN(bot, 0)}) / 2`, value: c.saAvg, units: 'sf' }),
      crL({ key: 'svMedia', cell: 'cs', label: 'Media and gravel storage', symbol: 'Sv_media',
        equation: 'Sv_media = SA_bot × ((d_topsoil + d_media) × η_media + (d_choker + d_gravel) × η_gravel)',
        substituted: `${crN(bot, 0)} × ((${crN(cuZ(g.dTopsoil))} + ${crN(cuZ(g.dMedia))}) × ${design.nMedia} + (${crN(cuZ(g.dChoker))} + ${crN(cuZ(g.dGravel))}) × ${design.nGravel})`,
        value: c.mediaGravelSv, units: 'cf' }),
      crL({ key: 'svPond', cell: 'cs', label: 'Ponding storage, DOEE', symbol: 'Sv_pond',
        equation: 'Sv_pond = SA_avg × d_pond   (template col CB)',
        substituted: `${crN(c.saAvg, 1)} × ${crN(cuZ(g.dPond))}`, value: c.pondDoee, units: 'cf' }),
      crL({ key: 'svDoee', cell: 'cs', label: 'Storage volume, DOEE Eq. 3.23', symbol: 'Sv_DOEE',
        equation: 'Sv_DOEE = Sv_media + Sv_pond',
        substituted: `${crN(c.mediaGravelSv, 2)} + ${crN(c.pondDoee, 2)}`,
        value: c.mediaGravelSv + c.pondDoee, units: 'cf' }),
      crL({ key: 'slope', cell: 'cs', label: 'Longitudinal slope', symbol: 'S',
        equation: 'S = (Inv_US − Inv_DS) / L_s   (template col BX)',
        substituted: `(${crN(g.invUs)} − ${crN(g.invDs)}) / ${crN(g.length, 1)}`, value: slope, units: 'ft/ft' }),
      crL({ key: 'nCd', cell: 'cs', label: 'Number of check dams', symbol: 'N_cd',
        equation: 'N_cd = FLOOR(L_s / X_cd)   (template col BY)',
        substituted: `FLOOR(${crN(g.length, 1)} / ${crN(X, 1)})`, value: nCd, units: 'ea' }),
      crL({ key: 'fullBase', cell: 'cs', label: 'Full wedge length', symbol: 'H/S',
        equation: 'H/S = H_cd / S', substituted: `${crN(H)} / ${crN(slope, 4)}`, value: fullBase, units: 'ft',
        note: fullBase == null ? 'S ≤ 0 or missing: no wedge'
          : truncated ? `X_cd = ${crN(X, 1)} < H/S: the next dam truncates the wedge` : 'X_cd ≥ H/S: full wedge' }),
      crL({ key: 'wedge', cell: 'cs', label: 'Ponding storage, check-dam wedge', symbol: 'Sv_wedge',
        equation: truncated === false
          ? 'Sv_wedge = N_cd·w_s·H²/(2S)   (template col CC)'
          : 'Sv_wedge = N_cd·w_s·X·(H − S·X/2)   (template col CC)',
        substituted: c.pondWedge == null ? '—'
          : truncated === false
            ? `${nCd}·${crN(g.bottomWidth, 1)}·${crN(H)}²/(2·${crN(slope, 4)})`
            : `${nCd}·${crN(g.bottomWidth, 1)}·${crN(X, 1)}·(${crN(H)} − ${crN(slope, 4)}·${crN(X, 1)}/2)`,
        value: c.pondWedge, units: 'cf',
        note: 'Geometric refinement, not DOEE Eq. 3.23; used only when Swale Method = Actual' }),
      crL({ key: 'sv', cell: 'cs', label: actual ? 'Storage volume, Actual (wedge)' : 'Storage volume, DOEE Eq. 3.23',
        symbol: 'Sv',
        equation: t.pondModel === 'wedge' ? 'Sv = Sv_media + Sv_wedge' : 'Sv = Sv_media + Sv_pond',
        substituted: `${crN(c.mediaGravelSv, 2)} + ${crN(t.pondModel === 'wedge' ? c.pondWedge : c.pondDoee, 2)}`,
        value: t.value, units: 'cf',
        note: actual ? SWALE_ACTUAL_NOTE : 'Template col AO; the DOEE spreadsheet is the authoritative compliance source' }),
    ],
  };
}
```

Then make every storage builder return `{ lines, warnings }` so the swale can report its warning. Replace `CR_STORAGE` and the storage call in `buildRetention`:

```js
const CR_STORAGE = {
  bio: (bmp, design, ctx, o) => ({ lines: [
    ...crStorageBio(bmp, design),
    crRvStructLine(o.sv, design, o.structuralRv),
    crDSumpLine(bmp.bio),
  ] }),
  pp: (bmp, design, ctx, o) => ({ lines: crStoragePp(bmp, design, ctx, o) }),
  swale: (bmp, design, ctx, o) => {
    const s = crStorageSwale(bmp, design);
    return { warnings: s.warnings, lines: [
      ...s.lines,
      crRvStructLine(o.sv, design, o.structuralRv),
      crDSumpLine(bmp.swale),
    ] };
  },
};
```

In `buildRetention` replace

```js
  const storage = CR_STORAGE[kind];
  const lines = storage ? storage(bmp, design, ctx, o) : [];
```

with

```js
  const st = CR_STORAGE[kind](bmp, design, ctx, o);
  const lines = st.lines;
```

and add `warnings: st.warnings || [],` to the returned object.

- [ ] **Step 4: Run**

Run: `cd comp_sheets && node --test tests/*.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add comp_sheets/src/comp-retention.mjs comp_sheets/tests/comp-retention.test.mjs
git commit -m "Add dry swale storage (DOEE and check-dam wedge) to the comp sheet Retention section"
```

---
## Task 13: comp-model — Checks, bioretention (judgement)

The Checks section shows each rule of the template's Sizing Check (BMP col AV) as its own line with a verdict, in the template's order, then the official 72-hour lines, then the col AV text itself (`avResult`), reproduced by a JS copy of the cascade. A line with a verdict has `check` set; in the Excel blank its verdict cell (column E) is named `ck_<key>`.

Verdicts: `OK`, `NG` (a ✗ rule), `WARN` (a ⚠ rule, or the official ponding range note), `N/A`.

`SIZING_RULES` mirrors PARAMS_BMPSizingRules (template PARAMS rows 85–91, `—` → null); Task 20 pins it to the generated PARAMS sheet. SA:CDA uses the CDA_Proposed total for the CDA ID (template col AU: `N / VLOOKUP(C, Area_Summary CDA, 4)`, 0 when missing). The footprint area is the CDA_Proposed "BMP" land cover for the BMP's SDA + CDA (template `_cda_bmp_area`).

Spec note — ponding depth: the official sheet notes 0.25–1.5 ft, the template PARAMS minimum is 0.5 ft (bio). The template rule decides AV (`chkPond`, NG); the official range is shown as a separate `chkPondRange` line that can only WARN.

**Files:**
- Create: `comp_sheets/src/comp-checks.mjs`
- Modify: `comp_sheets/src/comp-model.mjs` (register)
- Test: `comp_sheets/tests/comp-checks.test.mjs`

- [ ] **Step 1: Write the failing tests** — create `comp_sheets/tests/comp-checks.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadParsed, SAMPLES, approx } from './helpers.mjs';
import { buildCompContext, buildCompModel } from '../src/comp-model.mjs';
import { ccAvBio, AV, SIZING_RULES } from '../src/comp-checks.mjs';

const two = loadParsed(SAMPLES.two);
const trail = loadParsed(SAMPLES.trail);
const model = (p, name) => { const ctx = buildCompContext(p); return buildCompModel(ctx, ctx.bmps.find(b => b.name === name)); };
const chk = (m) => m.sections.find(s => s.id === 'checks');
const line = (m, key) => chk(m).lines.find(l => l.key === key);

const BIO_OK = {
  subType: 'Enhanced', r: SIZING_RULES['Bioretention / Enhanced'],
  saCda: 0.05, dPond: 0.5, dMedia: 2, dGravel: 1, ksat: 1, sv: 234.375, saBot: 150, saTop: 150, dSump: 1,
  freeboard: 0.25, shared: false, footprintArea: 150, cleanouts: 1,
};

test('ccAvBio: template cascade order and messages', () => {
  assert.equal(ccAvBio(BIO_OK), '✓');
  assert.equal(ccAvBio({ ...BIO_OK, saCda: 0.02 }), AV.SA_MIN);
  assert.equal(ccAvBio({ ...BIO_OK, saCda: 0.2 }), AV.SA_MAX);
  assert.equal(ccAvBio({ ...BIO_OK, dPond: 0.4 }), AV.POND);
  assert.equal(ccAvBio({ ...BIO_OK, dMedia: 1.9 }), AV.MEDIA);
  assert.equal(ccAvBio({ ...BIO_OK, dGravel: 0.9 }), AV.GRAVEL);
  assert.equal(ccAvBio({ ...BIO_OK, ksat: 0.06 }), AV.KSAT);
  assert.equal(ccAvBio({ ...BIO_OK, ksat: 0.5 }), AV.H72_SV);          // 234.375 > 150·0.5·3
  assert.equal(ccAvBio({ ...BIO_OK, subType: 'Enhanced w/ Underdrain', r: SIZING_RULES['Bioretention / Enhanced w/ Underdrain'], ksat: 0.1, sv: 1 }), AV.H72_SUMP);
  assert.equal(ccAvBio({ ...BIO_OK, subType: 'Standard', r: SIZING_RULES['Bioretention / Standard'], ksat: 0 }), '✓');
  assert.equal(ccAvBio({ ...BIO_OK, freeboard: 0.2 }), AV.FB);
  assert.equal(ccAvBio({ ...BIO_OK, shared: true }), AV.SHARED);
  assert.equal(ccAvBio({ ...BIO_OK, footprintArea: 0 }), AV.NO_BMP_COVER);
  assert.equal(ccAvBio({ ...BIO_OK, footprintArea: 152 }), AV.FOOTPRINT);
  assert.equal(ccAvBio({ ...BIO_OK, freeboard: null }), AV.FB_NOT);
  assert.equal(ccAvBio({ ...BIO_OK, cleanouts: null }), AV.CLEANOUT);
});

test('checks: TwoMethods BMP-01-BIO-A lines and verdicts', () => {
  const m = model(two, 'BMP-01-BIO-A');
  approx(line(m, 'saCda').value, 150 / 3150, 1e-12);
  assert.equal(line(m, 'saCda').check, 'OK');
  assert.equal(line(m, 'chkPond').check, 'OK');
  assert.equal(line(m, 'chkPondRange').check, 'OK');
  assert.equal(line(m, 'chkMedia').check, 'OK');
  assert.equal(line(m, 'chkGravel').check, 'OK');
  assert.equal(line(m, 'chkKsat').check, 'OK');
  approx(line(m, 'svInf').value, 450, 1e-9);
  assert.equal(line(m, 'chk72h').value, 'Drains within 72 hours');
  assert.equal(line(m, 'chk72h').check, 'OK');
  assert.equal(line(m, 'dSumpMax').value, 'N/A');
  approx(line(m, 'freeboard').value, 0.25, 1e-9);
  assert.equal(line(m, 'freeboard').check, 'OK');
  assert.equal(line(m, 'sharedCda').value, 'N');
  assert.equal(line(m, 'footprintArea').value, 150);
  assert.equal(line(m, 'av').value, m.avResult);
  assert.equal(m.avResult, '✓');
  for (const k of ['daSf', 'saCdaMin', 'saCdaMax', 'minPond', 'minMedia', 'minGravel', 'minFb',
                   'minCleanouts', 'footprintArea', 'sharedCda', 'ksatMin', 'td72', 'nrSump']) {
    assert.ok(k in m.inputs, k);
  }
});

test('checks: Trail SW-BR-C passes the 72-hour rule with the typed Ksat (Task 3)', () => {
  const m = model(trail, 'SW-BR-C');
  approx(line(m, 'svInf').value, 1876 * 1.0 * 3, 1e-9);
  assert.equal(line(m, 'chk72h').check, 'OK');
});

test('checks: Standard bioretention shows the 72-hour lines as N/A', () => {
  const p = structuredClone(two);
  p.bmps.find(b => b.name === 'BMP-01-BIO-A').subType = 'Standard';
  const m = model(p, 'BMP-01-BIO-A');
  assert.equal(line(m, 'chk72h').check, 'N/A');
  assert.equal(line(m, 'chkKsat').check, 'N/A');
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd comp_sheets && node --test tests/comp-checks.test.mjs`
Expected: FAIL — `Cannot find module '…/comp-checks.mjs'`.

- [ ] **Step 3: Create `comp_sheets/src/comp-checks.mjs`**

```js
// Checks section: the template Sizing Check (BMP col AV) rule by rule, plus
// the official '3.6 Bioretention' 72-hour lines. ccAv* reproduce the AV
// cascade exactly (order, messages, Excel blank-as-0 behaviour).
import {
  bioInfiltrationCheck, bioFreeboardFt, BIO_MIN_KSAT, BIO_TD_DAYS, BIO_SUMP_NR,
} from './calc.mjs';
import { bmpKsat, SHARED_CDA_WARNING } from './aggregate.mjs';
import { cuLine, cuNum, cuZ, SECTION_TITLES } from './comp-util.mjs';

// PARAMS_BMPSizingRules (template PARAMS rows 85–91); '—' → null.
const ccBio = (minMedia) => ({ saCdaMin: 0.03, saCdaMax: 0.10, minPond: 0.5, minMedia, minGravel: 1.0,
  minFb: 0.25, maxSlope: null, minCleanouts: 1 });
const ccPp = { saCdaMin: null, saCdaMax: null, minPond: null, minMedia: null, minGravel: 1.0,
  minFb: null, maxSlope: null, minCleanouts: null };
export const SIZING_RULES = {
  'Bioretention / Standard': ccBio(1.5),
  'Bioretention / Enhanced': ccBio(2.0),
  'Bioretention / Enhanced w/ Underdrain': ccBio(2.0),
  'Dry Swale': { saCdaMin: 0.03, saCdaMax: 0.10, minPond: 0.167, minMedia: 1.5, minGravel: 1.0,
    minFb: 0.25, maxSlope: 0.04, minCleanouts: 1 },
  'Permeable Pavement / Enhanced': ccPp,
  'Permeable Pavement / Underdrained Enhanced': ccPp,
};
// PARAMS_BMPSizingRules row order (template _sizing_check_formula row_lookup).
export const SIZING_RULE_ROWS = [
  'Bioretention / Standard', 'Bioretention / Enhanced', 'Bioretention / Enhanced w/ Underdrain',
  'Dry Swale', 'Permeable Pavement / Enhanced', 'Permeable Pavement / Underdrained Enhanced',
];

export function sizingRulesFor(bmp) {
  if (bmp.type === 'Dry Swale') return SIZING_RULES['Dry Swale'];
  return SIZING_RULES[`${bmp.type} / ${bmp.subType}`] || null;
}

// Template col AV messages (workbook/builders/bmp.py).
export const AV = {
  OK: '✓',
  SA_MIN: '✗ SA:CDA below min', SA_MAX: '✗ SA:CDA above max',
  POND: '✗ d_pond < min', MEDIA: '✗ d_media < min', GRAVEL: '✗ d_gravel < min',
  KSAT: '✗ Ksat < 0.1 ft/d',
  H72_SV: '✗ Exceeds 72 hours (Sv > Sv_infiltrate)',
  H72_SUMP: '✗ Exceeds 72 hours (d_sump > Ksat·3/0.4)',
  FB: '✗ Freeboard < 3 in', HCD: '✗ H_cd ≠ d_pond',
  TD: '✗ Drawdown > 2 d', PP_GRAVEL: '✗ d_gravel < 1 ft',
  SHARED: SHARED_CDA_WARNING,
  NO_BMP_COVER: '⚠ No BMP land cover in CDA', FOOTPRINT: '⚠ CDA BMP area ≠ SA top',
  FB_NOT: '⚠ Freeboard not checked', CLEANOUT: '⚠ No cleanout/obs well',
  NO_WEDGE: '⚠ Invert DS ≥ US (no wedge)', SLOPE: '⚠ Slope > max',
};

export function avVerdict(text) {
  if (text == null) return null;
  if (text === AV.OK) return 'OK';
  return text.startsWith('✗') ? 'NG' : 'WARN';
}

// Footprint group of the cascade (shared CDA, BMP land cover vs SA top).
function ccFootprint(f) {
  if (f.shared) return AV.SHARED;
  if (cuZ(f.footprintArea) === 0) return AV.NO_BMP_COVER;
  if (Math.abs(cuZ(f.footprintArea) - cuZ(f.saTop)) > 1) return AV.FOOTPRINT;
  return null;
}

export function ccAvBio(f) {
  const r = f.r;
  const ksat = cuZ(f.ksat);
  if (cuZ(f.saCda) < r.saCdaMin) return AV.SA_MIN;
  if (cuZ(f.saCda) > r.saCdaMax) return AV.SA_MAX;
  if (cuZ(f.dPond) < r.minPond) return AV.POND;
  if (cuZ(f.dMedia) < r.minMedia) return AV.MEDIA;
  if (cuZ(f.dGravel) < r.minGravel) return AV.GRAVEL;
  const enh = f.subType === 'Enhanced' || f.subType === 'Enhanced w/ Underdrain';
  if (enh && ksat < BIO_MIN_KSAT) return AV.KSAT;
  if (f.subType === 'Enhanced' && cuZ(f.sv) > cuZ(f.saBot) * ksat * BIO_TD_DAYS) return AV.H72_SV;
  if (f.subType === 'Enhanced w/ Underdrain' && cuZ(f.dSump) > ksat * BIO_TD_DAYS / BIO_SUMP_NR) return AV.H72_SUMP;
  if (f.freeboard != null && f.freeboard < r.minFb) return AV.FB;
  const fp = ccFootprint(f);
  if (fp) return fp;
  if (f.freeboard == null) return AV.FB_NOT;
  if (cuZ(f.cleanouts) < r.minCleanouts) return AV.CLEANOUT;
  return AV.OK;
}

const ccN = (v, d = 3) => cuNum(v, d);
const ccL = (fields) => cuLine('checks', fields);
const ccKey = (v) => (v == null ? '' : String(v).toLowerCase());

// CDA_Proposed total for the CDA ID (Area_Summary CDA post total, col D).
export function ccCdaTotal(ctx, cdaId) {
  if (!cdaId) return 0;
  return ctx.cdaProposed.filter(r => ccKey(r.cdaId) === ccKey(cdaId))
    .reduce((s, r) => s + cuZ(r.areaIn), 0);
}

// CDA_Proposed "BMP" land cover for the BMP's SDA + CDA (template _cda_bmp_area).
export function ccFootprintArea(ctx, bmp) {
  return ctx.cdaProposed.filter(r => r.landUse === 'BMP'
      && ccKey(r.cdaId) === ccKey(bmp.cdaId) && ccKey(r.sdaId) === ccKey(bmp.sdaId))
    .reduce((s, r) => s + cuZ(r.areaIn), 0);
}

// Lines shared by bio and swale: CDA area, rule values, SA:CDA, media, gravel.
function ccCommonStack(ctx, bmp, g, r, add) {
  const daSf = ccCdaTotal(ctx, bmp.cdaId);
  const saCda = daSf > 0 ? cuZ(g.saTop) / daSf : 0;
  add(ccL({ key: 'daSf', cell: 'in', label: 'CDA area', symbol: 'A_CDA', value: daSf, units: 'sf',
    note: `CDA_Proposed total, ${bmp.cdaId || 'no CDA'}` }));
  add(ccL({ key: 'saCdaMin', cell: 'in', label: 'SA:CDA minimum', symbol: '', value: r.saCdaMin, units: '', note: 'PARAMS_BMPSizingRules' }));
  add(ccL({ key: 'saCdaMax', cell: 'in', label: 'SA:CDA maximum', symbol: '', value: r.saCdaMax, units: '', note: 'PARAMS_BMPSizingRules' }));
  add(ccL({ key: 'saCda', cell: 'cs', label: 'Surface area to CDA ratio', symbol: 'SA:CDA',
    equation: 'SA:CDA = SA_top / A_CDA   (template col AU)', substituted: `${ccN(g.saTop, 0)} / ${ccN(daSf, 0)}`,
    value: saCda, units: '', check: saCda >= r.saCdaMin && saCda <= r.saCdaMax ? 'OK' : 'NG',
    note: `${ccN(r.saCdaMin * 100, 0)}% to ${ccN(r.saCdaMax * 100, 0)}%` }));
  add(ccL({ key: 'minMedia', cell: 'in', label: 'Minimum media depth', symbol: '', value: r.minMedia, units: 'ft', note: 'PARAMS_BMPSizingRules' }));
  add(ccL({ key: 'chkMedia', cell: 'cs', label: 'Media depth', symbol: 'd_media',
    equation: 'd_media ≥ minimum', substituted: `${ccN(cuZ(g.dMedia))} ≥ ${ccN(r.minMedia)}`,
    value: cuZ(g.dMedia), units: 'ft', check: cuZ(g.dMedia) >= r.minMedia ? 'OK' : 'NG' }));
  add(ccL({ key: 'minGravel', cell: 'in', label: 'Minimum gravel depth', symbol: '', value: r.minGravel, units: 'ft', note: 'PARAMS_BMPSizingRules' }));
  add(ccL({ key: 'chkGravel', cell: 'cs', label: 'Gravel depth', symbol: 'd_gravel',
    equation: 'd_gravel ≥ minimum', substituted: `${ccN(cuZ(g.dGravel))} ≥ ${ccN(r.minGravel)}`,
    value: cuZ(g.dGravel), units: 'ft', check: cuZ(g.dGravel) >= r.minGravel ? 'OK' : 'NG' }));
  return { daSf, saCda };
}

// Lines shared by bio and swale after the freeboard: footprint, shared CDA, cleanouts.
function ccFootprintLines(ctx, bmp, g, r, add) {
  const shared = ctx.shared.has(bmp);
  const footprintArea = ccFootprintArea(ctx, bmp);
  add(ccL({ key: 'sharedCda', cell: 'in', label: 'CDA shared with another BMP', symbol: '',
    value: shared ? 'Y' : 'N', units: 'Y/N', check: shared ? 'WARN' : 'OK',
    note: 'One CDA per structural BMP' }));
  const fpOk = footprintArea !== 0 && Math.abs(footprintArea - cuZ(g.saTop)) <= 1;
  add(ccL({ key: 'footprintArea', cell: 'in', label: 'CDA "BMP" land cover', symbol: 'A_BMP',
    value: footprintArea, units: 'sf', check: fpOk ? 'OK' : 'WARN',
    note: footprintArea === 0 ? 'No BMP land cover in the CDA' : `Should equal SA_top = ${ccN(g.saTop, 0)} sf (±1)` }));
  add(ccL({ key: 'minCleanouts', cell: 'in', label: 'Minimum cleanouts', symbol: '', value: r.minCleanouts, units: 'ea', note: 'PARAMS_BMPSizingRules' }));
  add(ccL({ key: 'chkCleanouts', cell: 'cs', label: 'Observation wells / cleanouts', symbol: 'N_obs',
    equation: 'N_obs ≥ minimum', substituted: `${ccN(cuZ(g.cleanouts), 0)} ≥ ${ccN(r.minCleanouts, 0)}`,
    value: cuZ(g.cleanouts), units: 'ea', check: cuZ(g.cleanouts) >= r.minCleanouts ? 'OK' : 'WARN' }));
  return { shared, footprintArea };
}

function ccChecksBio(ctx, bmp, model) {
  const g = bmp.bio;
  const r = sizingRulesFor(bmp);
  const lines = [];
  const inputs = {};
  const add = (l) => { lines.push(l); if (l.cell === 'in') inputs[l.key] = l.value; };
  const { saCda } = ccCommonStack(ctx, bmp, g, r, add);

  add(ccL({ key: 'minPond', cell: 'in', label: 'Minimum ponding depth', symbol: '', value: r.minPond, units: 'ft', note: 'PARAMS_BMPSizingRules' }));
  add(ccL({ key: 'chkPond', cell: 'cs', label: 'Ponding depth (template rule)', symbol: 'd_pond',
    equation: 'd_pond ≥ minimum', substituted: `${ccN(cuZ(g.dPond))} ≥ ${ccN(r.minPond)}`,
    value: cuZ(g.dPond), units: 'ft', check: cuZ(g.dPond) >= r.minPond ? 'OK' : 'NG' }));
  const inRange = cuZ(g.dPond) >= 0.25 && cuZ(g.dPond) <= 1.5;
  add(ccL({ key: 'chkPondRange', cell: 'cs', label: 'Ponding depth (official range)', symbol: 'd_pond',
    equation: '0.25 ≤ d_pond ≤ 1.5 ft', substituted: `0.25 ≤ ${ccN(cuZ(g.dPond))} ≤ 1.5`,
    value: cuZ(g.dPond), units: 'ft', check: inRange ? 'OK' : 'WARN',
    note: "Official '3.6 Bioretention' note; not part of the template Sizing Check" }));

  const ksat = cuZ(bmpKsat(bmp, ctx.cdas, ctx.params));
  const saBot = g.saBot ?? g.saTop;
  const dSump = g.dSump ?? cuZ(g.dGravel);
  const inf = bioInfiltrationCheck({ subType: bmp.subType, saTop: g.saTop, saBot, ksat,
    sv: model.values.sv, dSump });
  const ud = bmp.subType === 'Enhanced w/ Underdrain';
  add(ccL({ key: 'ksatMin', cell: 'in', label: 'Minimum Ksat', symbol: '', value: BIO_MIN_KSAT, units: 'ft/d',
    note: "Official '3.6 Bioretention' E68: must exceed 0.1 ft/day" }));
  add(ccL({ key: 'chkKsat', cell: 'cs', label: 'Infiltration rate', symbol: 'Ksat',
    equation: 'Ksat ≥ 0.1 ft/d (Enhanced designs)', substituted: `${ccN(ksat)} ≥ ${BIO_MIN_KSAT}`,
    value: ksat, units: 'ft/d', check: inf.applies ? (inf.ksatOk ? 'OK' : 'NG') : 'N/A' }));
  add(ccL({ key: 'td72', cell: 'in', label: 'Drawdown time', symbol: 't_d', value: BIO_TD_DAYS, units: 'd',
    note: "Official '3.6 Bioretention' C69" }));
  add(ccL({ key: 'nrSump', cell: 'in', label: 'Sump porosity', symbol: 'η_r', value: BIO_SUMP_NR, units: '',
    note: "Official '3.6 Bioretention' C70" }));
  add(ccL({ key: 'svInf', cell: 'cs', label: 'Volume infiltrated in 72 hours', symbol: 'Sv_infiltrate',
    equation: 'Sv_infiltrate = SA_bot × Ksat × t_d   (official C72)',
    substituted: `${ccN(saBot, 0)} × ${ccN(ksat)} × ${BIO_TD_DAYS}`, value: inf.svInfiltrate, units: 'cf' }));
  add(ccL({ key: 'dSumpMax', cell: 'cs', label: 'Maximum sump depth', symbol: 'd_sump,max',
    equation: 'd_sump,max = Ksat × t_d / η_r   (official C71, Enhanced w/ Underdrain only)',
    substituted: ud ? `${ccN(ksat)} × ${BIO_TD_DAYS} / ${BIO_SUMP_NR}` : 'N/A',
    value: ud ? inf.dSumpMax : 'N/A', units: ud ? 'ft' : '' }));
  add(ccL({ key: 'chk72h', cell: 'cs', label: '72-hour drawdown', symbol: '',
    equation: ud ? 'd_sump ≤ d_sump,max   (official C73)' : 'Sv ≤ Sv_infiltrate   (official C73)',
    substituted: !inf.applies ? 'Standard: not required'
      : ud ? `${ccN(dSump)} ≤ ${ccN(inf.dSumpMax)}` : `${ccN(model.values.sv, 2)} ≤ ${ccN(inf.svInfiltrate, 2)}`,
    value: inf.status, units: '', check: !inf.applies ? 'N/A' : inf.drains ? 'OK' : 'NG' }));

  const fb = bioFreeboardFt({ topElev: g.topElev, dPond: g.dPond, head15: g.head15,
    overflowElev: g.overflowElev, sidewalkElev: g.sidewalkElev, curbCutElev: g.curbCutElev });
  add(ccL({ key: 'minFb', cell: 'in', label: 'Minimum freeboard', symbol: '', value: r.minFb, units: 'ft', note: 'DDOT §33.14.5.5: 3 in' }));
  add(ccL({ key: 'freeboard', cell: 'cs', label: 'Freeboard', symbol: 'FB',
    equation: 'FB = MIN(El_sw, El_cc) − (El_surf + d_pond + h_15)   (template col BD)',
    substituted: fb == null ? 'Surface or containment elevation blank'
      : `MIN(${ccN(g.sidewalkElev)}, ${ccN(g.curbCutElev)}) − (${ccN(g.topElev)} + ${ccN(cuZ(g.dPond))} + ${ccN(cuZ(g.head15))})`,
    value: fb, units: 'ft', check: fb == null ? 'WARN' : fb >= r.minFb ? 'OK' : 'NG' }));

  const { shared, footprintArea } = ccFootprintLines(ctx, bmp, g, r, add);

  const avResult = ccAvBio({ subType: bmp.subType, r, saCda, dPond: g.dPond, dMedia: g.dMedia,
    dGravel: g.dGravel, ksat, sv: model.values.sv, saBot, saTop: g.saTop, dSump, freeboard: fb,
    shared, footprintArea, cleanouts: g.cleanouts });
  return { lines, inputs, avResult };
}

// Per-kind check builders (Task 14 adds swale and pp).
const CC_KIND = { bio: ccChecksBio };

export function buildChecks(ctx, bmp, i, kind, model) {
  const builder = CC_KIND[kind];
  const out = builder ? builder(ctx, bmp, model) : { lines: [], inputs: {}, avResult: null };
  out.lines.push(ccL({ key: 'av', cell: 'cs', label: 'Template Sizing Check (BMP col AV)', symbol: '',
    equation: 'First failing rule above, in the template order; ✓ when none fails',
    value: ctx.legacy ? null : out.avResult, units: '',
    check: ctx.legacy ? null : avVerdict(out.avResult),
    note: ctx.legacy ? 'Old BMP layout: the template rules have changed since; not reproduced'
      : 'The DOEE spreadsheet is the authoritative compliance source' }));
  return {
    section: { id: 'checks', title: SECTION_TITLES.checks, lines: out.lines },
    inputs: out.inputs,
    avResult: ctx.legacy ? null : out.avResult,
  };
}
```

- [ ] **Step 4: Register** — in `comp_sheets/src/comp-model.mjs` add `import { buildChecks } from './comp-checks.mjs';` and set `const SECTION_BUILDERS = [buildGivens, buildRetention, buildChecks];`.

- [ ] **Step 5: Run**

Run: `cd comp_sheets && node --test tests/*.test.mjs`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add comp_sheets/src/comp-checks.mjs comp_sheets/src/comp-model.mjs comp_sheets/tests/comp-checks.test.mjs
git commit -m "Add bioretention sizing checks and the official 72-hour lines to the comp sheet model"
```

---
## Task 14: comp-model — Checks, dry swale and permeable pavement (judgement)

Mirror the template's swale and PP branches of col AV, including one template quirk on purpose: in the swale branch `BX > max_slope` is TRUE when the slope cell is `""` (Excel ranks text above numbers), so a swale with no slope (blank inverts or length) reports "⚠ Slope > max". The comp sheet shows the same text and explains it in the note.

**Files:**
- Modify: `comp_sheets/src/comp-checks.mjs`
- Test: `comp_sheets/tests/comp-checks.test.mjs` (append)

- [ ] **Step 1: Write the failing tests** — append:

```js
import { ccAvSwale, ccAvPp } from '../src/comp-checks.mjs';

const SW_OK = {
  r: SIZING_RULES['Dry Swale'], saCda: 0.094, hCd: 1, dPond: 1, dMedia: 2, dGravel: 1,
  freeboard: 1, shared: false, footprintArea: 800, saTop: 800, cleanouts: 1, method: 'DOEE', slope: 0.01,
};

test('ccAvSwale: template cascade, including the blank-slope quirk', () => {
  assert.equal(ccAvSwale(SW_OK), '✓');
  assert.equal(ccAvSwale({ ...SW_OK, hCd: 0.5 }), AV.HCD);
  assert.equal(ccAvSwale({ ...SW_OK, hCd: null }), AV.HCD);          // blank H_cd reads as 0
  assert.equal(ccAvSwale({ ...SW_OK, dMedia: 1 }), AV.MEDIA);
  assert.equal(ccAvSwale({ ...SW_OK, freeboard: 0.1 }), AV.FB);
  assert.equal(ccAvSwale({ ...SW_OK, cleanouts: 0 }), AV.CLEANOUT);
  assert.equal(ccAvSwale({ ...SW_OK, method: 'Actual', slope: -0.005 }), AV.NO_WEDGE);
  assert.equal(ccAvSwale({ ...SW_OK, slope: 0.05 }), AV.SLOPE);
  assert.equal(ccAvSwale({ ...SW_OK, slope: null }), AV.SLOPE);      // template quirk
});

test('ccAvPp: drawdown, reservoir depth, shared CDA', () => {
  const r = SIZING_RULES['Permeable Pavement / Enhanced'];
  assert.equal(ccAvPp({ r, td: 0.08, dp: 1, shared: false }), '✓');
  assert.equal(ccAvPp({ r, td: 2.5, dp: 1, shared: false }), AV.TD);
  assert.equal(ccAvPp({ r, td: null, dp: 1, shared: false }), '✓');   // Ksat 0 → no drawdown check
  assert.equal(ccAvPp({ r, td: 1, dp: 0.5, shared: false }), AV.PP_GRAVEL);
  assert.equal(ccAvPp({ r, td: 1, dp: 1, shared: true }), AV.SHARED);
});

test('checks: TwoMethods BMP-03-SW-DOEE passes every swale rule', () => {
  const m = model(two, 'BMP-03-SW-DOEE');
  approx(line(m, 'saCda').value, 800 / 8500, 1e-12);
  assert.equal(line(m, 'chkHcd').check, 'OK');
  approx(line(m, 'freeboard').value, 1, 1e-9);
  assert.equal(line(m, 'chkSlope').check, 'OK');
  assert.equal(line(m, 'chkWedgeInvert').check, 'N/A');
  assert.equal(m.avResult, '✓');
  assert.ok('maxSlope' in m.inputs);
});

test('checks: Trail SW-PA-A drawdown 1 × 0.4 / 4.8', () => {
  const m = model(trail, 'SW-PA-A');
  approx(line(m, 'td').value, 0.4 / 4.8, 1e-12);
  assert.equal(line(m, 'chkTd').check, 'OK');
  assert.equal(line(m, 'chkReservoir').check, 'OK');
  assert.ok(['✓', AV.SHARED].includes(m.avResult));
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd comp_sheets && node --test tests/comp-checks.test.mjs`
Expected: FAIL — `does not provide an export named 'ccAvPp'`.

- [ ] **Step 3: Implement** — in `comp_sheets/src/comp-checks.mjs` extend the calc import with `drySwaleFreeboardFt, ppDrawdownDays`, and add above `// Per-kind check builders`:

```js
export function ccAvSwale(f) {
  const r = f.r;
  if (cuZ(f.saCda) < r.saCdaMin) return AV.SA_MIN;
  if (cuZ(f.saCda) > r.saCdaMax) return AV.SA_MAX;
  if (Math.abs(cuZ(f.hCd) - cuZ(f.dPond)) > 0.01) return AV.HCD;
  if (cuZ(f.dMedia) < r.minMedia) return AV.MEDIA;
  if (cuZ(f.dGravel) < r.minGravel) return AV.GRAVEL;
  if (f.freeboard != null && f.freeboard < r.minFb) return AV.FB;
  const fp = ccFootprint(f);
  if (fp) return fp;
  if (f.freeboard == null) return AV.FB_NOT;
  if (cuZ(f.cleanouts) < r.minCleanouts) return AV.CLEANOUT;
  if (f.method === 'Actual' && f.slope != null && f.slope <= 0) return AV.NO_WEDGE;
  // Template quirk: BX = "" > max_slope is TRUE in Excel.
  if (f.slope == null || f.slope > r.maxSlope) return AV.SLOPE;
  return AV.OK;
}

export function ccAvPp(f) {
  if (f.td != null && f.td > 2) return AV.TD;
  if (cuZ(f.dp) < f.r.minGravel) return AV.PP_GRAVEL;
  if (f.shared) return AV.SHARED;
  return AV.OK;
}

function ccChecksSwale(ctx, bmp, model) {
  const g = bmp.swale;
  const r = sizingRulesFor(bmp);
  const lines = [];
  const inputs = {};
  const add = (l) => { lines.push(l); if (l.cell === 'in') inputs[l.key] = l.value; };
  const { saCda } = ccCommonStack(ctx, bmp, g, r, add);

  const hcdOk = Math.abs(cuZ(g.checkDamHeight) - cuZ(g.dPond)) <= 0.01;
  add(ccL({ key: 'chkHcd', cell: 'cs', label: 'Check-dam height equals ponding depth', symbol: 'H_cd',
    equation: '|H_cd − d_pond| ≤ 0.01 ft', substituted: `|${ccN(cuZ(g.checkDamHeight))} − ${ccN(cuZ(g.dPond))}|`,
    value: cuZ(g.checkDamHeight), units: 'ft', check: hcdOk ? 'OK' : 'NG' }));

  const fb = drySwaleFreeboardFt({ invUs: g.invUs, invDs: g.invDs, checkDamHeight: g.checkDamHeight,
    head15: g.head15, topBankUs: g.topBankUs, topBankDs: g.topBankDs, topUs: g.topUs, topDs: g.topDs,
    curbCutUs: g.curbCutUs, curbCutDs: g.curbCutDs, sidewalkUs: g.sidewalkUs, sidewalkDs: g.sidewalkDs });
  add(ccL({ key: 'minFb', cell: 'in', label: 'Minimum freeboard', symbol: '', value: r.minFb, units: 'ft', note: 'DDOT §33.14.5.5: 3 in' }));
  add(ccL({ key: 'freeboard', cell: 'cs', label: 'Freeboard (lower of the two ends)', symbol: 'FB',
    equation: 'FB = MIN over ends of [MIN(tops at end) − (Inv + H_cd + h_15)]   (template col BZ)',
    substituted: fb == null ? 'Check-dam height, inverts or tops blank'
      : `US ${ccN(g.invUs)} + ${ccN(cuZ(g.checkDamHeight))} + ${ccN(cuZ(g.head15))}; DS ${ccN(g.invDs)} + ${ccN(cuZ(g.checkDamHeight))} + ${ccN(cuZ(g.head15))}`,
    value: fb, units: 'ft', check: fb == null ? 'WARN' : fb >= r.minFb ? 'OK' : 'NG' }));

  const { shared, footprintArea } = ccFootprintLines(ctx, bmp, g, r, add);

  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const slope = isNum(g.length) && isNum(g.invUs) && isNum(g.invDs) && g.length !== 0
    ? (g.invUs - g.invDs) / g.length : null;
  const actual = g.method === 'Actual';
  add(ccL({ key: 'chkWedgeInvert', cell: 'cs', label: 'Wedge needs a falling invert', symbol: 'S',
    equation: 'Actual: S > 0', substituted: actual ? `${ccN(slope, 4)} > 0` : 'DOEE method: not used',
    value: slope, units: 'ft/ft',
    check: !actual ? 'N/A' : (slope != null && slope <= 0) ? 'WARN' : 'OK' }));
  add(ccL({ key: 'maxSlope', cell: 'in', label: 'Maximum slope', symbol: '', value: r.maxSlope, units: 'ft/ft', note: 'PARAMS_BMPSizingRules' }));
  const slopeOk = slope != null && slope <= r.maxSlope;
  add(ccL({ key: 'chkSlope', cell: 'cs', label: 'Longitudinal slope', symbol: 'S',
    equation: 'S ≤ maximum', substituted: `${ccN(slope, 4)} ≤ ${ccN(r.maxSlope, 2)}`,
    value: slope, units: 'ft/ft', check: slopeOk ? 'OK' : 'WARN',
    note: slope == null ? 'Slope blank: the template reports "⚠ Slope > max" (Excel ranks a blank text above numbers)' : '' }));

  const avResult = ccAvSwale({ r, saCda, hCd: g.checkDamHeight, dPond: g.dPond, dMedia: g.dMedia,
    dGravel: g.dGravel, freeboard: fb, shared, footprintArea, saTop: g.saTop, cleanouts: g.cleanouts,
    method: g.method, slope });
  return { lines, inputs, avResult };
}

function ccChecksPp(ctx, bmp) {
  const g = bmp.pp;
  const r = sizingRulesFor(bmp);
  const lines = [];
  const inputs = {};
  const add = (l) => { lines.push(l); if (l.cell === 'in') inputs[l.key] = l.value; };
  const design = ctx.params.bmpDesign[`${bmp.type} / ${bmp.subType}`];
  const ksat = cuZ(bmpKsat(bmp, ctx.cdas, ctx.params));
  const dd = ppDrawdownDays({ subType: bmp.subType, dReservoir: g.dReservoir, dSump: g.dSump,
    nReservoir: design.nReservoir, ksat });
  add(ccL({ key: 'td', cell: 'cs', label: 'Drawdown time', symbol: 't_d',
    equation: `t_d = ${dd.depthLabel} × η_r / Ksat   (DOEE Eq. 3.3, template col L)`,
    substituted: dd.value == null ? 'Ksat = 0: no drawdown check' : `${ccN(dd.depth)} × ${design.nReservoir} / ${ccN(ksat)}`,
    value: dd.value, units: 'd' }));
  add(ccL({ key: 'maxTd', cell: 'in', label: 'Maximum drawdown time', symbol: '', value: 2, units: 'd',
    note: "Official '3.5 Permeable Pavement': within 2 days" }));
  add(ccL({ key: 'chkTd', cell: 'cs', label: 'Drawdown within 2 days', symbol: '',
    equation: 't_d ≤ 2 d', substituted: dd.value == null ? '—' : `${ccN(dd.value)} ≤ 2`,
    value: dd.value == null ? 'N/A' : dd.value <= 2 ? 'Within time' : 'Not within time', units: '',
    check: dd.value == null ? 'N/A' : dd.value <= 2 ? 'OK' : 'NG' }));
  add(ccL({ key: 'minGravel', cell: 'in', label: 'Minimum reservoir depth', symbol: '', value: r.minGravel, units: 'ft', note: 'PARAMS_BMPSizingRules' }));
  add(ccL({ key: 'chkReservoir', cell: 'cs', label: 'Reservoir depth', symbol: 'dp',
    equation: 'dp ≥ minimum', substituted: `${ccN(cuZ(g.dReservoir))} ≥ ${ccN(r.minGravel)}`,
    value: cuZ(g.dReservoir), units: 'ft', check: cuZ(g.dReservoir) >= r.minGravel ? 'OK' : 'NG' }));
  const shared = ctx.shared.has(bmp);
  add(ccL({ key: 'sharedCda', cell: 'in', label: 'CDA shared with another BMP', symbol: '',
    value: shared ? 'Y' : 'N', units: 'Y/N', check: shared ? 'WARN' : 'OK', note: 'One CDA per structural BMP' }));
  return { lines, inputs, avResult: ccAvPp({ r, td: dd.value, dp: g.dReservoir, shared }) };
}
```

Replace

```js
// Per-kind check builders (Task 14 adds swale and pp).
const CC_KIND = { bio: ccChecksBio };
```

with

```js
const CC_KIND = { bio: ccChecksBio, swale: ccChecksSwale, pp: ccChecksPp };
```

and in `buildChecks` replace `const builder = CC_KIND[kind];` and the next line with `const out = CC_KIND[kind](ctx, bmp, model);`.

- [ ] **Step 4: Run**

Run: `cd comp_sheets && node --test tests/*.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add comp_sheets/src/comp-checks.mjs comp_sheets/tests/comp-checks.test.mjs
git commit -m "Add dry swale and permeable pavement sizing checks to the comp sheet model"
```

---
## Task 15: comp-model — Detention (mechanical)

Template `DOEE_DETENTION_BMP` (`workbook/builders/doee.py`), per CDA, for the 2-yr and 15-yr storms:

```
S      = 1000 / CN − 10
Q      = IF(P > 0.2S, (P − 0.2S)² / (P + 0.8S), 0)
AdjQ   = MAX(0, Q_post − Sv_CDA × 12 / DA)
AdjCN  = IF(AdjQ ≤ 0, 0, 1000 / (5·(P + 2·AdjQ − SQRT(AdjQ·(4·AdjQ + 5·P))) + 10))
2-yr detention required  if AdjCN > 70
15-yr detention required if AdjCN > CN_pre
```

Sv_CDA sums every BMP on the CDA (SUMIFS over BMP col AO), so a BMP on a shared CDA shows the shared total and names the other BMPs. "Required vs provided" (spec) is shown as: the storage the CDA's BMPs provide (Sv_CDA, as runoff depth) against the post-development runoff, and the resulting Yes/No. The Yes/No is a finding, not a pass/fail, so detention lines carry no verdict. A BMP with no CDA gets one text line and no numbers.

**Files:**
- Create: `comp_sheets/src/comp-detention.mjs`
- Modify: `comp_sheets/src/comp-model.mjs`
- Test: `comp_sheets/tests/comp-detention.test.mjs`

- [ ] **Step 1: Write the failing tests** — create `comp_sheets/tests/comp-detention.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadParsed, SAMPLES, approx } from './helpers.mjs';
import { buildCompContext, buildCompModel } from '../src/comp-model.mjs';

const two = loadParsed(SAMPLES.two);
const model = (p, name) => { const ctx = buildCompContext(p); return buildCompModel(ctx, ctx.bmps.find(b => b.name === name)); };
const det = (m) => m.sections.find(s => s.id === 'detention');
const val = (m, key) => det(m).lines.find(l => l.key === key).value;

test('detention: TwoMethods CDA-1 (BMP-01-BIO-A)', () => {
  const m = model(two, 'BMP-01-BIO-A');
  approx(val(m, 'cnPre'), 98, 1e-9);
  approx(val(m, 'cnPost'), 98, 1e-9);
  approx(val(m, 'daDet'), 3150, 1e-9);
  approx(val(m, 'svCda'), 234.375, 1e-9);
  approx(val(m, 'sPost'), 1000 / 98 - 10, 1e-12);
  approx(val(m, 'q2Post'), 2.90771, 1e-5);
  approx(val(m, 'q2Adj'), 2.01485, 1e-5);
  approx(val(m, 'cn2Adj'), 88.8586, 1e-4);
  assert.equal(val(m, 'det2'), 'Yes');
  approx(val(m, 'q15Adj'), 4.09997, 1e-5);
  approx(val(m, 'cn15Adj'), 90.0144, 1e-4);
  assert.equal(val(m, 'det15'), 'No');
  assert.ok(det(m).lines.every(l => l.check === null));
});

test('detention: TwoMethods CDA-3 storage covers the 2-yr runoff (AdjQ 0, AdjCN 0)', () => {
  const m = model(two, 'BMP-03-SW-DOEE');
  approx(val(m, 'cnPost'), 76.588, 1e-3);
  approx(val(m, 'q2Adj'), 0, 1e-12);
  assert.equal(val(m, 'cn2Adj'), 0);
  assert.equal(val(m, 'det2'), 'No');
  approx(val(m, 'q15Adj'), 1.5180, 1e-4);
  approx(val(m, 'cn15Adj'), 61.1206, 1e-4);
});

test('detention: no CDA → one text line, no inputs', () => {
  const p = structuredClone(two);
  p.bmps.find(b => b.name === 'BMP-01-BIO-A').cdaId = null;
  const m = model(p, 'BMP-01-BIO-A');
  assert.equal(det(m).lines.length, 1);
  assert.match(det(m).lines[0].note, /No CDA/);
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd comp_sheets && node --test tests/comp-detention.test.mjs`
Expected: FAIL — `Cannot read properties of undefined (reading 'lines')`.

- [ ] **Step 3: Create `comp_sheets/src/comp-detention.mjs`**

```js
// Detention section: template DOEE_DETENTION_BMP for the BMP's CDA
// (2-yr and 15-yr). Numbers come from detentionBmpRollup.
import { cuLine, cuNum, SECTION_TITLES } from './comp-util.mjs';

const cdN = (v, d = 3) => cuNum(v, d);
const cdL = (fields) => cuLine('detention', fields);
const cdS = (cn) => (cn > 0 ? 1000 / cn - 10 : null);
const cdKey = (v) => (v == null ? '' : String(v).toLowerCase());

export const DETENTION_STORMS = [['2', '2-yr', 'p2'], ['15', '15-yr', 'p15']];

export function buildDetention(ctx, bmp) {
  const title = SECTION_TITLES.detention;
  const row = bmp.cdaId ? ctx.detention.find(d => cdKey(d.cdaId) === cdKey(bmp.cdaId)) : null;
  if (!row) {
    return { section: { id: 'detention', title, lines: [cdL({ label: 'Detention', value: null,
      note: 'No CDA on this BMP row: the template computes detention per CDA, so nothing is computed here' })] } };
  }
  const lines = [];
  const inputs = {};
  const add = (l) => { lines.push(l); if (l.cell === 'in') inputs[l.key] = l.value; };
  const onCda = ctx.bmps.filter(b => cdKey(b.cdaId) === cdKey(bmp.cdaId)).map(b => b.name);

  add(cdL({ key: 'cnPre', cell: 'in', label: 'Curve number, existing', symbol: 'CN_pre', value: row.cnPre, units: '',
    note: 'CDA_Existing land cover, PARAMS detention CN (Natural 70, Compacted 74, Impervious and BMP 98)' }));
  add(cdL({ key: 'cnPost', cell: 'in', label: 'Curve number, proposed', symbol: 'CN_post', value: row.cnPost, units: '',
    note: 'CDA_Proposed land cover' }));
  add(cdL({ key: 'daDet', cell: 'in', label: 'CDA area, proposed', symbol: 'DA', value: row.daSf, units: 'sf' }));
  add(cdL({ key: 'svCda', cell: 'in', label: 'BMP storage in the CDA', symbol: 'Sv_CDA', value: row.bmpSvCf, units: 'cf',
    note: `Σ Sv (BMP col AO) of ${onCda.join(', ')}` }));
  const sPre = cdS(row.cnPre);
  const sPost = cdS(row.cnPost);
  add(cdL({ key: 'sPre', cell: 'cs', label: 'Potential retention, existing', symbol: 'S_pre',
    equation: 'S = 1000 / CN − 10', substituted: `1000 / ${cdN(row.cnPre)} − 10`, value: sPre, units: 'in' }));
  add(cdL({ key: 'sPost', cell: 'cs', label: 'Potential retention, proposed', symbol: 'S_post',
    equation: 'S = 1000 / CN − 10', substituted: `1000 / ${cdN(row.cnPost)} − 10`, value: sPost, units: 'in' }));

  for (const [n, label, pKey] of DETENTION_STORMS) {
    const s = row.storms.find(x => x.label === label);
    const P = s.rainIn;
    add(cdL({ key: pKey, cell: 'in', label: `${label} rainfall`, symbol: `P_${n}`, value: P, units: 'in', note: 'PARAMS detention depth' }));
    add(cdL({ key: `q${n}Pre`, cell: 'cs', label: `${label} runoff, existing`, symbol: `Q_${n},pre`,
      equation: 'Q = IF(P > 0.2S, (P − 0.2S)² / (P + 0.8S), 0)',
      substituted: `(${cdN(P, 2)} − 0.2·${cdN(sPre)})² / (${cdN(P, 2)} + 0.8·${cdN(sPre)})`, value: s.qPreIn, units: 'in' }));
    add(cdL({ key: `q${n}Post`, cell: 'cs', label: `${label} runoff, proposed`, symbol: `Q_${n},post`,
      equation: 'Q = IF(P > 0.2S, (P − 0.2S)² / (P + 0.8S), 0)',
      substituted: `(${cdN(P, 2)} − 0.2·${cdN(sPost)})² / (${cdN(P, 2)} + 0.8·${cdN(sPost)})`, value: s.qPostIn, units: 'in' }));
    add(cdL({ key: `q${n}Adj`, cell: 'cs', label: `${label} runoff after BMP storage`, symbol: `AdjQ_${n}`,
      equation: 'AdjQ = MAX(0, Q_post − Sv_CDA × 12 / DA)',
      substituted: `MAX(0, ${cdN(s.qPostIn)} − ${cdN(row.bmpSvCf, 2)} × 12 / ${cdN(row.daSf, 0)})`, value: s.adjQIn, units: 'in' }));
    add(cdL({ key: `cn${n}Adj`, cell: 'cs', label: `${label} adjusted curve number`, symbol: `AdjCN_${n}`,
      equation: 'AdjCN = 1000 / (5·(P + 2·AdjQ − √(AdjQ·(4·AdjQ + 5·P))) + 10); 0 when AdjQ ≤ 0',
      substituted: s.adjQIn > 0 ? `P = ${cdN(P, 2)}, AdjQ = ${cdN(s.adjQIn)}` : 'AdjQ ≤ 0', value: s.adjCn, units: '' }));
    add(cdL({ key: `det${n}`, cell: 'cs', label: `${label} detention required`, symbol: '',
      equation: n === '2' ? 'Yes if AdjCN > 70' : 'Yes if AdjCN > CN_pre',
      substituted: n === '2' ? `${cdN(s.adjCn)} > 70` : `${cdN(s.adjCn)} > ${cdN(row.cnPre)}`,
      value: s.detRequired, units: '',
      note: s.detRequired === 'Yes' ? 'BMP storage alone does not meet this storm: detention design required' : 'BMP storage meets this storm' }));
  }
  return { section: { id: 'detention', title, lines }, inputs };
}
```

- [ ] **Step 4: Register** — in `comp_sheets/src/comp-model.mjs` add `import { buildDetention } from './comp-detention.mjs';` and set `const SECTION_BUILDERS = [buildGivens, buildRetention, buildChecks, buildDetention];`.

- [ ] **Step 5: Run**

Run: `cd comp_sheets && node --test tests/*.test.mjs`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add comp_sheets/src/comp-detention.mjs comp_sheets/src/comp-model.mjs comp_sheets/tests/comp-detention.test.mjs
git commit -m "Add the Detention section to the comp sheet model"
```

---

## Task 16: comp-model — EISA 438 (mechanical)

Template `EISA_Direct` / `EISA_TR55` "Volume Infiltrated in BMPs" = `SUMPRODUCT((V="Y")*AT + (V<>"Y")*AS)`: a BMP with an underdrain earns only the storage below the pipe (AT = d_sump·η_gravel·SA_bot); every other BMP earns its Rv applied (AS). The engine gives this per BMP as `eisaBmpCredits` (Task 6).

**Files:**
- Create: `comp_sheets/src/comp-eisa.mjs`
- Modify: `comp_sheets/src/comp-model.mjs`
- Test: `comp_sheets/tests/comp-eisa.test.mjs`

- [ ] **Step 1: Write the failing tests** — create `comp_sheets/tests/comp-eisa.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadParsed, SAMPLES, approx } from './helpers.mjs';
import { buildCompContext, buildCompModel } from '../src/comp-model.mjs';

const two = loadParsed(SAMPLES.two);
const model = (p, name) => { const ctx = buildCompContext(p); return buildCompModel(ctx, ctx.bmps.find(b => b.name === name)); };
const eisa = (m) => m.sections.find(s => s.id === 'eisa');
const val = (m, key) => eisa(m).lines.find(l => l.key === key).value;

test('eisa: no underdrain → credit is Rv applied', () => {
  const m = model(two, 'BMP-01-BIO-A');
  approx(val(m, 'rvReservoir'), 1 * 0.4 * 150, 1e-9);
  approx(val(m, 'eisaCredit'), 234.375, 1e-9);
  const total = 234.375 + 234.375 + 458.7291666666667 + 353.61600000000016;
  approx(val(m, 'eisaSiteTotal'), total, 1e-6);
  approx(val(m, 'eisaShare'), 234.375 / total, 1e-9);
  approx(m.values.eisaCredit, 234.375, 1e-9);
});

test('eisa: underdrain → credit is d_sump·η_gravel·SA_bot', () => {
  const p = structuredClone(two);
  const b = p.bmps.find(x => x.name === 'BMP-01-BIO-A');
  b.bio.underdrain = 'Y';
  b.bio.dSump = 0.25;
  const m = model(p, 'BMP-01-BIO-A');
  approx(val(m, 'rvReservoir'), 0.25 * 0.4 * 150, 1e-9);
  approx(val(m, 'eisaCredit'), 15, 1e-9);
});

test('eisa: permeable pavement credits Rv applied', () => {
  const trail = loadParsed(SAMPLES.trail);
  const m = model(trail, 'SW-PA-A');
  approx(val(m, 'eisaCredit'), 4099.946667, 1e-5);
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd comp_sheets && node --test tests/comp-eisa.test.mjs`
Expected: FAIL — `Cannot read properties of undefined (reading 'lines')`.

- [ ] **Step 3: Create `comp_sheets/src/comp-eisa.mjs`**

```js
// EISA 438 section: this BMP's share of the template "Volume Infiltrated in
// BMPs" (EISA_Direct / EISA_TR55): underdrain rows credit AT (storage
// below the pipe), all others credit AS (Rv applied).
import { bmpDesignFor } from './aggregate.mjs';
import { cuLine, cuNum, cuZ, SECTION_TITLES } from './comp-util.mjs';

const ceN = (v, d = 3) => cuNum(v, d);
const ceL = (fields) => cuLine('eisa', fields);

export function buildEisa(ctx, bmp, i, kind, model) {
  const e = ctx.eisa[i];
  const lines = [];
  const inputs = {};
  const add = (l) => { lines.push(l); if (l.cell === 'in') inputs[l.key] = l.value; };
  const siteTotal = ctx.eisa.reduce((s, x) => s + cuZ(x.creditCf), 0);
  if (kind !== 'pp') {
    const g = kind === 'bio' ? bmp.bio : bmp.swale;
    const design = bmpDesignFor(bmp, ctx.params) || {};
    add(ceL({ key: 'rvReservoir', cell: 'cs', label: 'Storage below the underdrain', symbol: 'Rv_res',
      equation: 'Rv_res = d_sump × η_gravel × SA_bot   (template col AT)',
      substituted: `${ceN(g.dSump ?? cuZ(g.dGravel))} × ${design.nGravel} × ${ceN(g.saBot ?? g.saTop, 0)}`,
      value: e.rvReservoirCf, units: 'cf' }));
  }
  const ud = e.underdrain === 'Y';
  add(ceL({ key: 'eisaCredit', cell: 'cs', label: 'EISA 438 credit of this BMP', symbol: 'V_inf',
    equation: 'V_inf = IF(UD = "Y", Rv_res, Rv_applied)',
    substituted: ud ? `UD = Y → ${ceN(e.rvReservoirCf, 2)}` : `UD ≠ Y → ${ceN(e.rvAppliedCf, 2)}`,
    value: e.creditCf, units: 'cf',
    note: 'EISA 438 counts infiltration, evapotranspiration and harvest only; an underdrained BMP earns only the storage below the pipe' }));
  add(ceL({ key: 'eisaSiteTotal', cell: 'in', label: 'Volume infiltrated in all BMPs', symbol: 'ΣV_inf',
    value: siteTotal, units: 'cf', note: 'EISA_Direct / EISA_TR55 "Volume Infiltrated in BMPs"' }));
  add(ceL({ key: 'eisaShare', cell: 'cs', label: 'Share of the site EISA credit', symbol: '',
    equation: 'V_inf / ΣV_inf', substituted: `${ceN(e.creditCf, 2)} / ${ceN(siteTotal, 2)}`,
    value: siteTotal > 0 ? e.creditCf / siteTotal : null, units: '' }));
  return { section: { id: 'eisa', title: SECTION_TITLES.eisa, lines }, inputs,
           values: { eisaCredit: e.creditCf } };
}
```

- [ ] **Step 4: Register** — in `comp_sheets/src/comp-model.mjs` add `import { buildEisa } from './comp-eisa.mjs';` and set `const SECTION_BUILDERS = [buildGivens, buildRetention, buildChecks, buildDetention, buildEisa];`.

- [ ] **Step 5: Run**

Run: `cd comp_sheets && node --test tests/*.test.mjs`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add comp_sheets/src/comp-eisa.mjs comp_sheets/src/comp-model.mjs comp_sheets/tests/comp-eisa.test.mjs
git commit -m "Add the EISA 438 section to the comp sheet model"
```

---
## Task 17: comp-model — parity over every sample and the old layout (mechanical)

Locks the whole model against the engine for every supported BMP of the three samples, and proves the old BMP layout degrades to "—" instead of throwing.

**Files:**
- Test: `comp_sheets/tests/comp-parity.test.mjs`

- [ ] **Step 1: Write the test** — create `comp_sheets/tests/comp-parity.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadParsed, SAMPLES, ROOT, XLSX } from './helpers.mjs';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseWorkbook } from '../src/parse.mjs';
import { buildCompModels, LEGACY_WARNING } from '../src/comp-model.mjs';
import { trainOutputs, eisaBmpCredits } from '../src/aggregate.mjs';

const SECTION_ORDER = ['givens', 'retention', 'checks', 'detention', 'eisa'];

function assertClean(m) {
  assert.deepEqual(m.sections.map(s => s.id), SECTION_ORDER, m.bmpName);
  const keys = new Set();
  for (const s of m.sections) {
    for (const l of s.lines) {
      assert.equal(l.section, s.id, `${m.bmpName} ${l.key}`);
      if (typeof l.value === 'number') assert.ok(Number.isFinite(l.value), `${m.bmpName} ${l.key} = ${l.value}`);
      for (const f of ['label', 'equation', 'substituted', 'note']) {
        assert.ok(!/NaN|undefined|Infinity/.test(l[f]), `${m.bmpName} ${l.key}.${f}: ${l[f]}`);
      }
      if (l.key) {
        assert.ok(!keys.has(l.key), `${m.bmpName}: duplicate key ${l.key}`);
        keys.add(l.key);
        assert.ok(l.cell === 'in' || l.cell === 'cs', `${m.bmpName} ${l.key} cell`);
      }
      if (l.cell === 'in') assert.ok(l.key in m.inputs, `${m.bmpName} ${l.key} missing from inputs`);
      assert.ok([null, 'OK', 'NG', 'WARN', 'N/A'].includes(l.check), `${m.bmpName} ${l.key} check ${l.check}`);
    }
  }
}

for (const [name, file] of Object.entries(SAMPLES)) {
  test(`parity: ${name} models match the engine`, () => {
    const parsed = loadParsed(file);
    const { models } = buildCompModels(parsed);
    const train = trainOutputs(parsed.bmps, parsed.cdas, parsed.params);
    const eisa = eisaBmpCredits(parsed.bmps, parsed.cdas, parsed.params);
    assert.ok(models.length > 0);
    for (const m of models) {
      const i = parsed.bmps.findIndex(b => b.name === m.bmpName);
      const o = train[i];
      assertClean(m);
      const sv = m.sections[1].lines.find(l => l.key === 'sv').value;
      const rv = m.sections[1].lines.find(l => l.key === 'rvStruct').value;
      assert.ok(Math.abs(sv - o.sv) < 1e-9, `${m.bmpName} sv ${sv} vs ${o.sv}`);
      assert.ok(Math.abs(rv - o.structuralRv) < 1e-9, `${m.bmpName} rv ${rv} vs ${o.structuralRv}`);
      assert.equal(m.values.rvApplied, o.rvApplied);
      assert.equal(m.values.R, o.maxToBmp);
      assert.equal(m.values.remaining, o.remaining);
      assert.equal(m.values.eisaCredit, eisa[i].creditCf);
      assert.equal(m.legacy, false);
      assert.ok(!String(m.avResult).startsWith('✗'), `${m.bmpName}: ${m.avResult}`);
    }
  });
}

test('parity: old BMP layout (frozen fixture, read only) builds without throwing', () => {
  const buf = readFileSync(resolve(ROOT, 'summary_calculator/tests/fixtures/minnesota-ave-pre-81col.xlsx'));
  const parsed = parseWorkbook(XLSX.read(buf, { type: 'buffer', sheetStubs: true }));
  const { models } = buildCompModels(parsed);
  assert.ok(models.length > 0);
  for (const m of models) {
    assert.equal(m.legacy, true);
    assert.equal(m.avResult, null);
    assert.ok(m.warnings.includes(LEGACY_WARNING));
    assertClean(m);
  }
});
```

- [ ] **Step 2: Run**

Run: `cd comp_sheets && node --test tests/comp-parity.test.mjs`
Expected: PASS. If the old-layout test fails, the failure names the field that is `undefined` or `NaN` on an old row; make the line read it with `?? null` (for display) or `cuZ(...)` (inside arithmetic) in the section file that built it, then rerun. Do not edit the fixture. If a sample model reports a `✗` Sizing Check, the 72-hour sample fix in Task 3 is incomplete — go back to Task 3.

- [ ] **Step 3: Commit**

```bash
git add comp_sheets/tests/comp-parity.test.mjs comp_sheets/src
git commit -m "Pin the comp sheet model to the engine for every sample and the old BMP layout"
```

---
## Task 18: render-print — paged HTML (judgement)

Layout decision: page numbering must be known before printing, so every BMP takes exactly three letter-size pages — (1) title block + Givens, (2) Retention, (3) Checks + Detention + EISA — after one index page. "Sheet N of M" with M = 1 + 3·(number of BMPs). Long sections use a compact 9-pt table so they fit; the CSS (Task 22) sets `page-break-after: always` on `.cs-page`.

**Files:**
- Create: `comp_sheets/src/render-print.mjs`
- Test: `comp_sheets/tests/render-print.test.mjs`

- [ ] **Step 1: Write the failing tests** — create `comp_sheets/tests/render-print.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadParsed, SAMPLES } from './helpers.mjs';
import { buildCompModels } from '../src/comp-model.mjs';
import { renderCompPackage, rpEsc } from '../src/render-print.mjs';

const minn = loadParsed(SAMPLES.minnesota);
const { models, unsupported } = buildCompModels(minn);
const html = renderCompPackage(models, { unsupported, project: minn.project, sourceName: 'sample.xlsx' });

test('render: one index page plus three pages per BMP, numbered "Sheet N of M"', () => {
  const pages = html.match(/class="cs-page"/g) || [];
  assert.equal(pages.length, 1 + 3 * models.length);
  assert.equal(models.length, 9);
  assert.ok(html.includes('Sheet 1 of 28'));
  assert.ok(html.includes('Sheet 28 of 28'));
  assert.ok(!html.includes('Sheet 29 of 28'));
});

test('render: every BMP has a title block on each of its pages', () => {
  for (const m of models) {
    const n = html.split(`data-bmp="${m.bmpName}"`).length - 1;
    assert.equal(n, 3, m.bmpName);
  }
  assert.equal((html.match(/class="cs-titleblock"/g) || []).length, models.length);
});

test('render: no NaN / undefined / Infinity anywhere', () => {
  assert.ok(!/NaN|undefined|Infinity/.test(html));
});

test('render: index lists supported and unsupported BMPs', () => {
  for (const m of models) assert.ok(html.includes(m.bmpName));
  for (const u of unsupported) assert.ok(html.includes(rpEsc(u.reason)), u.name);
});

test('render: check verdicts get a class', () => {
  assert.ok(html.includes('class="cs-chk cs-chk-ok"'));
});

test('render: Actual swale shows the DOEE caution; legacy shows its warning', () => {
  const two = loadParsed(SAMPLES.two);
  const r = buildCompModels(two);
  const h = renderCompPackage(r.models, { unsupported: r.unsupported, project: two.project });
  assert.ok(h.includes('confirm acceptance with the DOEE reviewer'));
  const legacy = { ...r.models[0], legacy: true, warnings: ['Old BMP layout: test'] };
  assert.ok(renderCompPackage([legacy], { project: two.project }).includes('Old BMP layout: test'));
});

test('rpEsc escapes HTML', () => {
  assert.equal(rpEsc('<a & "b">'), '&lt;a &amp; &quot;b&quot;&gt;');
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd comp_sheets && node --test tests/render-print.test.mjs`
Expected: FAIL — `Cannot find module '…/render-print.mjs'`.

- [ ] **Step 3: Create `comp_sheets/src/render-print.mjs`**

```js
// Paged print HTML for comp-sheet models. One index page, then exactly three
// pages per BMP, so "Sheet N of M" is known up front.
import { cuNum, KIND_SPEC } from './comp-util.mjs';

export function rpEsc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const RP_DIGITS = { sf: 0, cf: 2, ft: 3, 'ft/d': 3, in: 3, d: 3, ea: 0, 'ft/ft': 4 };
function rpValue(l) {
  if (typeof l.value !== 'number') return rpEsc(l.value ?? '—');
  if (l.units === '' && Math.abs(l.value) < 1 && l.value !== 0) return cuNum(l.value, 4);
  return cuNum(l.value, RP_DIGITS[l.units] ?? 3);
}

function rpCheck(check) {
  if (!check) return '<td></td>';
  const cls = { OK: 'ok', NG: 'ng', WARN: 'warn', 'N/A': 'na' }[check];
  return `<td class="cs-chk cs-chk-${cls}">${rpEsc(check)}</td>`;
}

function rpLines(lines) {
  const rows = lines.map(l => `<tr>
<td class="cs-var">${rpEsc(l.label)}${l.symbol ? ` <span class="cs-sym">${rpEsc(l.symbol)}</span>` : ''}</td>
<td class="cs-eq">${l.equation ? `<div>${rpEsc(l.equation)}</div>` : ''}${l.substituted ? `<div class="cs-sub">= ${rpEsc(l.substituted)}</div>` : ''}</td>
<td class="cs-val">${rpValue(l)}</td>
<td class="cs-units">${rpEsc(l.units)}</td>
${rpCheck(l.check)}
<td class="cs-note">${rpEsc(l.note)}</td>
</tr>`).join('');
  return `<table class="cs-table"><thead><tr><th>Variable</th><th>Equation</th><th>Value</th><th>Units</th><th>Check</th><th>Notes</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function rpSection(s) {
  return `<h3 class="cs-h">${rpEsc(s.title)}</h3>${rpLines(s.lines)}`;
}

function rpHeader(project, m, n, total) {
  return `<header class="cs-head"${m ? ` data-bmp="${rpEsc(m.bmpName)}"` : ''}>
<span>${rpEsc(project.name || '')}${project.number ? ` · ${rpEsc(project.number)}` : ''}</span>
<span>${m ? `${rpEsc(m.bmpName)} · ${rpEsc(m.typeLabel)}` : 'BMP Comp Sheets'}</span>
<span>Sheet ${n} of ${total}</span>
</header>`;
}

function rpFooter() {
  return '<footer class="cs-foot">Computed from the filled DOEE EISA 438 template. The official DOEE / DDOT spreadsheets are the authoritative compliance source.</footer>';
}

function rpTitleBlock(m) {
  const cell = (k, v) => `<div><span class="cs-k">${k}</span><span class="cs-v">${rpEsc(v || '')}</span></div>`;
  return `<div class="cs-titleblock">
${cell('Project', m.project.name)}${cell('Project No.', m.project.number)}
${cell('BMP ID', m.bmpName)}${cell('Type / Sub-type', `${m.typeLabel} / ${m.subType}`)}
${cell('SDA', m.sdaId)}${cell('CDA', m.cdaId || '—')}
${cell('Prepared by', '')}${cell('Checked by', '')}${cell('Date', '')}
<div class="cs-spec">${rpEsc(KIND_SPEC[m.kind])}</div>
</div>`;
}

function rpWarnings(m) {
  if (!m.warnings.length) return '';
  return `<div class="cs-warn">${m.warnings.map(w => `<p>${rpEsc(w)}</p>`).join('')}</div>`;
}

function rpPage(project, m, n, total, body) {
  return `<section class="cs-page">${rpHeader(project, m, n, total)}<div class="cs-body">${body}</div>${rpFooter()}</section>`;
}

function rpIndex(models, unsupported, project, sourceName, total) {
  const rows = models.map((m, k) => `<tr><td>${rpEsc(m.bmpName)}</td><td>${rpEsc(m.typeLabel)} / ${rpEsc(m.subType)}</td><td>${rpEsc(m.cdaId || '—')}</td><td>${2 + 3 * k}–${4 + 3 * k}</td><td>${rpEsc(m.avResult ?? '—')}</td></tr>`).join('');
  const un = unsupported.length
    ? `<h3 class="cs-h">BMPs without a comp sheet</h3><table class="cs-table"><tbody>${unsupported.map(u => `<tr><td>${rpEsc(u.name)}</td><td>${rpEsc(u.type)}</td><td>${rpEsc(u.reason)}</td></tr>`).join('')}</tbody></table>`
    : '';
  const body = `<h2 class="cs-title">BMP Computation Sheets</h2>
<p>${rpEsc(project.name || '')}${project.number ? ` · ${rpEsc(project.number)}` : ''}${sourceName ? ` · ${rpEsc(sourceName)}` : ''}</p>
<table class="cs-table"><thead><tr><th>BMP</th><th>Type</th><th>CDA</th><th>Sheets</th><th>Sizing Check</th></tr></thead><tbody>${rows}</tbody></table>${un}`;
  return rpPage(project, null, 1, total, body);
}

export function renderCompPackage(models, { unsupported = [], project = {}, sourceName = '' } = {}) {
  const total = 1 + 3 * models.length;
  const pages = [rpIndex(models, unsupported, project, sourceName, total)];
  models.forEach((m, k) => {
    const sec = (id) => m.sections.find(s => s.id === id);
    const n = 2 + 3 * k;
    pages.push(rpPage(project, m, n, total, rpTitleBlock(m) + rpWarnings(m) + rpSection(sec('givens'))));
    pages.push(rpPage(project, m, n + 1, total, rpSection(sec('retention'))));
    pages.push(rpPage(project, m, n + 2, total,
      rpSection(sec('checks')) + rpSection(sec('detention')) + rpSection(sec('eisa'))));
  });
  return pages.join('\n');
}
```

- [ ] **Step 4: Run**

Run: `cd comp_sheets && node --test tests/*.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add comp_sheets/src/render-print.mjs comp_sheets/tests/render-print.test.mjs
git commit -m "Render comp sheet models as numbered print pages"
```

---
## Task 19: Python blanks builder `workbook/comp_sheets.py` (judgement)

Three blanks, one per kind, generated by `python -m workbook.comp_sheets` into `comp_sheets/blanks/`. Each has one sheet `Comp Sheet`:

- rows 1–6: title block (B2 project, D2 project no., B3 BMP ID, D3 sub-type, B4 SDA, D4 CDA, B5 prepared by, D5 checked by, B6 date) — named `in_projectName`, `in_projectNumber`, `in_bmpId`, `in_subType`, `in_sdaId`, `in_cdaId`, `in_by`, `in_checked`, `in_date`;
- row 8: column header A Variable | B Value | C Units | D Notes on use | E Check;
- from row 9: one header row per section, then one row per line. Input rows: yellow, unlocked, named `in_<key>`, prefilled with the PARAMS / official constant when there is one. Formula rows: blue, named `cs_<key>`. Rows with a verdict get an E formula named `ck_<key>`.

Formulas use the names only (never cell addresses), are wrapped in `IFERROR(…,"—")`, use only Excel 2010 functions, and mirror the template / official formulas line by line. No sheet protection: the reviewer may edit anything. Two Excel-only helper rows (`cs_fbUs`, `cs_fbDs`, the swale per-end freeboard) have no model line; Task 20 allows exactly those.

**Files:**
- Create: `workbook/comp_sheets.py`
- Create (generated): `comp_sheets/blanks/comp-bioretention.xlsx`, `comp-dry-swale.xlsx`, `comp-permeable-pavement.xlsx`
- Test: `tests/test_comp_sheets.py`

- [ ] **Step 1: Write the failing tests** — create `tests/test_comp_sheets.py`:

```python
"""Comp sheet Excel blanks (workbook/comp_sheets.py)."""
import re

import pytest
from openpyxl import load_workbook

from workbook import comp_sheets as cs

BANNED = ("IFS(", "MAXIFS(", "MINIFS(", "SWITCH(", "XLOOKUP(", "XMATCH(", "CONCAT(",
          "TEXTJOIN(", "LET(", "FILTER(", "UNIQUE(", "SEQUENCE(")
KINDS = ("bio", "swale", "pp")


@pytest.fixture(scope="module", params=KINDS)
def built(request):
    return request.param, cs.build_blank(request.param)


def _names(wb):
    return {n: d.attr_text for n, d in wb.defined_names.items()}


def test_sheet_and_title_names(built):
    kind, wb = built
    assert wb.sheetnames == ["Comp Sheet"]
    names = _names(wb)
    for key in ("projectName", "projectNumber", "bmpId", "subType", "sdaId", "cdaId", "by", "checked", "date"):
        assert f"in_{key}" in names, key
    assert names["in_bmpId"] == "'Comp Sheet'!$B$3"


def test_names_point_at_b_or_e_cells(built):
    kind, wb = built
    for name, ref in _names(wb).items():
        assert re.fullmatch(r"'Comp Sheet'!\$[A-E]\$\d+", ref), (name, ref)
        col = ref.split("$")[1]
        if name.startswith("ck_"):
            assert col == "E", name
        elif name.startswith("cs_"):
            assert col == "B", name


def test_formulas_are_excel_2010_and_short(built):
    kind, wb = built
    ws = wb["Comp Sheet"]
    names = set(_names(wb))
    for row in ws.iter_rows():
        for c in row:
            v = c.value
            if isinstance(v, str) and v.startswith("="):
                assert len(v) < 8192, c.coordinate
                for b in BANNED:
                    assert b not in v.upper().replace("IFERROR(", ""), (c.coordinate, b)
                for ref in re.findall(r"\b(?:in|cs|ck)_[A-Za-z0-9]+\b", v):
                    assert ref in names, (c.coordinate, ref)


def test_inputs_unlocked_and_sheet_unprotected(built):
    kind, wb = built
    ws = wb["Comp Sheet"]
    assert not ws.protection.sheet
    for name, ref in _names(wb).items():
        if name.startswith("in_"):
            coord = ref.split("!")[1].replace("$", "")
            assert ws[coord].protection.locked is False, name


def test_kind_specific_rows():
    bio = _names(cs.build_blank("bio"))
    swale = _names(cs.build_blank("swale"))
    pp = _names(cs.build_blank("pp"))
    assert "cs_chk72h" in bio and "cs_chk72h" not in swale
    assert "cs_wedge" in swale and "cs_wedge" not in bio
    assert "cs_td" in pp and "cs_saAvg" not in pp
    assert "ck_av" in bio and "ck_av" in swale and "ck_av" in pp


def test_av_formula_reproduces_the_template_messages():
    wb = cs.build_blank("bio")
    ref = _names(wb)["cs_av"].split("!")[1].replace("$", "")
    f = wb["Comp Sheet"][ref].value
    for msg in ("✗ SA:CDA below min", "✗ Ksat < 0.1 ft/d", "✗ Exceeds 72 hours (Sv > Sv_infiltrate)",
                "✗ Exceeds 72 hours (d_sump > Ksat·3/0.4)", "⚠ CDA shared with another BMP",
                "⚠ No cleanout/obs well", '"✓"'):
        assert msg in f, msg


@pytest.mark.parametrize("kind", KINDS)
def test_committed_blank_matches_generator(kind, tmp_path):
    out = tmp_path / cs.FILE_NAMES[kind]
    cs.build_blank(kind).save(out)
    committed = cs.OUT_DIR / cs.FILE_NAMES[kind]
    assert committed.exists(), f"missing {committed}; run python -m workbook.comp_sheets"
    a, b = load_workbook(committed), load_workbook(out)
    assert _names(a) == _names(b), "defined names differ; run python -m workbook.comp_sheets"
    wa, wb_ = a["Comp Sheet"], b["Comp Sheet"]
    diffs = [c.coordinate for row in wb_.iter_rows() for c in row if wa[c.coordinate].value != c.value]
    assert not diffs, f"{committed.name} is stale; first diffs {diffs[:10]}"
```

- [ ] **Step 2: Run to verify failure**

Run: `PYTHONIOENCODING=utf-8 pytest tests/test_comp_sheets.py -q`
Expected: FAIL — `ImportError: cannot import name 'comp_sheets' from 'workbook'`.

- [ ] **Step 3: Create `workbook/comp_sheets.py`**

```python
"""Excel blanks for the BMP comp sheets app.

    python -m workbook.comp_sheets

writes comp_sheets/blanks/comp-{bioretention,dry-swale,permeable-pavement}.xlsx.
Each blank is one sheet, 'Comp Sheet'. Inputs are named in_<key>, formula
cells cs_<key>, verdict cells ck_<key>; the keys are the comp-model line keys
(comp_sheets/src/comp-*.mjs), so the app fills a blank by name. Formulas
mirror the template / official DOEE formulas (workbook/builders/bmp.py,
doee.py, eisa_direct.py; SWMP-BMP Calc '3.5 Permeable Pavement',
'3.6 Bioretention'). Excel 2010 functions only; no sheet protection.
"""
from collections import namedtuple
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Protection
from openpyxl.workbook.defined_name import DefinedName
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.worksheet.properties import PageSetupProperties

from workbook import styles
from workbook.builders.bmp import (
    BIO_KSAT_MSG, BIO_72H_SUMP_MSG, BIO_72H_SV_MSG, BIO_MIN_KSAT, BIO_SUMP_NR, BIO_TD_DAYS,
    SHARED_CDA_MSG,
)

PROJECT_ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = PROJECT_ROOT / "comp_sheets" / "blanks"
SHEET = "Comp Sheet"
FILE_NAMES = {
    "bio": "comp-bioretention.xlsx",
    "swale": "comp-dry-swale.xlsx",
    "pp": "comp-permeable-pavement.xlsx",
}
TITLES = {"bio": "Bioretention", "swale": "Dry Swale", "pp": "Permeable Pavement"}
SUBTYPES = {
    "bio": "Standard,Enhanced,Enhanced w/ Underdrain",
    "swale": "—",
    "pp": "Enhanced,Underdrained Enhanced,Standard",
}
# Rows with no model line (per-end swale freeboard, used by cs_freeboard).
EXCEL_ONLY = {"fbUs", "fbDs"}

Row = namedtuple("Row", "kind key label units value note check")


def I(key, label, units="", value=None, note=""):          # input
    return Row("in", key, label, units, value, note, None)


def C(key, label, formula, units="", note="", check=None):  # formula (+ verdict)
    return Row("cs", key, label, units, formula, note, check)


def IC(key, label, units="", value=None, note="", check=None):  # input with a verdict
    return Row("in", key, label, units, value, note, check)


def H(title):                                                # section header
    return Row("hdr", None, title, "", None, "", None)


# ── Givens ────────────────────────────────────────────────────────────────
STACK = [
    I("saTop", "Surface area, top  SA_top", "sf", note="BMP col N"),
    I("saBot", "Surface area, bottom  SA_bot", "sf", note="BMP col O; blank on the template → SA_top"),
    I("dTopsoil", "Topsoil / mulch depth  d_topsoil", "ft", note="BMP col Q"),
    I("dMedia", "Filter media depth  d_media", "ft", note="BMP col R"),
    I("nMedia", "Media porosity  η_media", "", 0.25, "PARAMS_BMP (typically 0.25)"),
    I("dChoker", "Choker course depth  d_choker", "ft", note="BMP col T"),
    I("dGravel", "Gravel layer depth  d_gravel", "ft", note="BMP col U"),
    I("nGravel", "Gravel porosity  η_gravel", "", 0.40, "PARAMS_BMP (typically 0.40)"),
    I("underdrain", "Underdrain  UD", "Y/N", "N", "BMP col V"),
    I("udDiameter", "Underdrain diameter  Ø_UD", "in", note="BMP col W"),
    I("udHeadspace", "Gravel above the underdrain  h_UD", "ft", note="BMP col X"),
    I("dPond", "Ponding depth  d_pond", "ft", note="BMP col AA; official range 0.25–1.5 ft"),
]
GIVENS = {
    "bio": STACK + [
        I("ksat", "Infiltration rate  Ksat", "ft/d", note="BMP col AB; must exceed 0.1 ft/d"),
        I("retMult", "Retention multiplier  f_Rv", "", 1.0, "PARAMS_BMP (Standard 0.6, Enhanced 1.0)"),
        I("topElev", "Bioretention surface elevation", "ft", note="BMP col AW"),
        I("head15", "15-yr head over the overflow", "ft", note="BMP col AY"),
        I("sidewalkElev", "Lowest adjacent sidewalk", "ft", note="BMP col AZ"),
        I("curbCutElev", "Lowest curb-cut", "ft", note="BMP col BA"),
        I("cleanouts", "Observation wells / cleanouts", "ea", note="BMP col BE"),
    ],
    "swale": STACK + [
        I("retMult", "Retention multiplier  f_Rv", "", 0.6, "PARAMS_BMP (Dry Swale 0.6)"),
        I("method", "Swale Method", "", "DOEE", "BMP col CA: DOEE (Eq. 3.23) or Actual (check-dam wedge)"),
        I("length", "Swale length  L_s", "ft", note="BMP col BF"),
        I("width", "Swale bottom width  w_s", "ft", note="BMP col BG"),
        I("sideSlope", "Side slope  z", "H:V", note="BMP col BH"),
        I("invUs", "Invert, upstream", "ft", note="BMP col BQ"),
        I("invDs", "Invert, downstream", "ft", note="BMP col BR"),
        I("hCd", "Check-dam height  H_cd", "ft", note="BMP col BU; must equal d_pond"),
        I("xCd", "Check-dam spacing  X_cd", "ft", note="BMP col BV"),
        I("topBankUs", "Top of bank, upstream", "ft", note="BMP col BI"),
        I("topBankDs", "Top of bank, downstream", "ft", note="BMP col BJ"),
        I("topUs", "Top of grade, upstream", "ft", note="BMP col BK"),
        I("topDs", "Top of grade, downstream", "ft", note="BMP col BL"),
        I("curbCutUs", "Curb-cut, upstream", "ft", note="BMP col BM"),
        I("curbCutDs", "Curb-cut, downstream", "ft", note="BMP col BN"),
        I("sidewalkUs", "Sidewalk, upstream", "ft", note="BMP col BO"),
        I("sidewalkDs", "Sidewalk, downstream", "ft", note="BMP col BP"),
        I("head15", "15-yr head over the check dam", "ft", note="BMP col BT"),
        I("cleanouts", "Observation wells / cleanouts", "ea", note="BMP col BW"),
    ],
    "pp": [
        I("ap", "Permeable pavement surface area  Ap", "sf", note="Total permeable pavement surface area"),
        I("dp", "Reservoir layer depth  dp", "ft", note="Includes the sump for underdrained Enhanced designs"),
        I("dSump", "Infiltration sump depth  d_sump", "ft", note="Underdrained Enhanced only"),
        I("nr", "Reservoir porosity  η_r", "", 0.4, "0.4 for No. 57 stone"),
        I("ksat", "Infiltration rate  Ksat", "ft/d", note="Field-verified. With impermeable liners, enter 0."),
        I("tf", "Fill time  t_f", "d", 0.083, "Assume 0.083 days (2 hours)"),
        I("retMult", "Retention multiplier  f_Rv", "", 1.0, "PARAMS_BMP"),
    ],
}

# ── Retention ─────────────────────────────────────────────────────────────
MEDIA = [
    C("saAvg", "Average surface area  SA_avg", "(in_saTop+in_saBot)/2", "sf"),
    C("svMedia", "Media and gravel storage", "in_saBot*((in_dTopsoil+in_dMedia)*in_nMedia+(in_dChoker+in_dGravel)*in_nGravel)", "cf"),
    C("svPond", "Ponding storage, SA_avg × d_pond", "cs_saAvg*in_dPond", "cf"),
]
RV_STRUCT = C("rvStruct", "Retention value  Rv = Sv × f_Rv", "cs_sv*in_retMult", "cf")
D_SUMP = C("dSump", "Gravel below the underdrain  d_sump",
           'IF(in_underdrain="Y",MAX(0,in_dGravel-in_udHeadspace-in_udDiameter/12),in_dGravel)', "ft",
           "Template col Y")
STORAGE = {
    "bio": MEDIA + [
        C("sv", "Storage volume  Sv (DOEE Eq. 3.5)", "cs_svMedia+cs_svPond", "cf"),
        RV_STRUCT, D_SUMP,
    ],
    "swale": MEDIA + [
        C("svDoee", "Storage volume, DOEE Eq. 3.23", "cs_svMedia+cs_svPond", "cf"),
        C("slope", "Longitudinal slope  S", 'IF(OR(in_length="",in_invUs="",in_invDs=""),"",(in_invUs-in_invDs)/in_length)', "ft/ft", "Template col BX"),
        C("nCd", "Number of check dams  N_cd", 'IF(OR(in_length="",in_xCd="",in_xCd=0),"",FLOOR(in_length/in_xCd,1))', "ea", "Template col BY"),
        C("fullBase", "Full wedge length  H/S", 'IF(OR(cs_slope="",in_hCd=""),"",IF(cs_slope<=0,"",in_hCd/cs_slope))', "ft"),
        C("wedge", "Ponding storage, check-dam wedge",
          'IF(OR(cs_nCd="",cs_slope="",in_hCd="",in_xCd="",in_width=""),"",IF(cs_slope<=0,"",'
          'cs_nCd*in_width*IF(in_xCd>=in_hCd/cs_slope,in_hCd^2/(2*cs_slope),in_xCd*(in_hCd-cs_slope*in_xCd/2))))',
          "cf", "Template col CC; geometric refinement, used only when Method = Actual"),
        C("sv", "Storage volume  Sv (follows Swale Method)",
          'cs_svMedia+IF(AND(in_method="Actual",ISNUMBER(cs_wedge)),cs_wedge,cs_svPond)', "cf",
          "Template col AO. Actual: confirm acceptance with the DOEE reviewer"),
        RV_STRUCT, D_SUMP,
    ],
    "pp": [
        C("sv", "Storage volume  Sv (DOEE Eq. 3.4)", "in_ap*(in_dp*in_nr+in_ksat*in_tf)", "cf"),
        C("rvStruct", "Retention value  Rv (official C67)",
          'IF(in_subType="Underdrained Enhanced",in_ap*(in_dSump*in_nr+in_ksat*in_tf)+5*in_ap/100,'
          'IF(in_subType="Standard",5*in_ap/100,cs_sv*in_retMult))', "cf"),
    ],
}
TRAIN = [
    I("treeRv", "Tree credit on this row", "cf", 0, "BMP col AN; not capped by R"),
    I("aNatural", "CDA Natural (Woods)", "sf", 0), I("rvNatural", "Rv coefficient, Natural", "", 0, "PARAMS_Rv"),
    I("aCompacted", "CDA Compacted (Open Space)", "sf", 0), I("rvCompacted", "Rv coefficient, Compacted", "", 0.25, "PARAMS_Rv"),
    I("aImpVeh", "CDA Impervious Vehicular", "sf", 0), I("rvImpVeh", "Rv coefficient, Imp. Vehicular", "", 0.95, "PARAMS_Rv"),
    I("aImpNonVeh", "CDA Impervious Non-Vehicular", "sf", 0), I("rvImpNonVeh", "Rv coefficient, Imp. Non-Vehicular", "", 0.95, "PARAMS_Rv"),
    I("aBmp", "CDA BMP", "sf", 0), I("rvBmp", "Rv coefficient, BMP", "", 0.95, "PARAMS_Rv"),
    I("capApplies", "Cap applies (CDA or routed volume)", "Y/N", "Y"),
    C("P", "Max BMP credit from own CDA  P",
      "1.7/12*(in_rvNatural*in_aNatural+in_rvCompacted*in_aCompacted+in_rvImpVeh*in_aImpVeh"
      "+in_rvImpNonVeh*in_aImpNonVeh+in_rvBmp*in_aBmp)", "cf",
      "Official General Retention '2. BMP Data' col P"),
    I("qUpstream", "Volume routed in from upstream  Q", "cf", 0, "Σ U of the upstream BMPs"),
    I("upstreamBmps", "Upstream BMPs", "", "—"),
    C("R", "Max volume to this BMP  R = P + Q", 'IF(in_capApplies="N","",cs_P+in_qUpstream)', "cf"),
    C("rvApplied", "Retention credit applied", 'IF(in_capApplies="N",cs_rvStruct,MIN(cs_rvStruct,cs_R))+in_treeRv', "cf",
      "MIN(Rv, R) + trees (template col AS)"),
    C("remaining", "Volume passed downstream  U", 'IF(in_capApplies="N","",MAX(cs_R-cs_rvStruct,0))', "cf"),
    I("downstream", "Downstream BMP", "", "—", "Template col CD"),
    I("trainCheck", "Train Check", "", "—", "Template col CH"),
]

```

Continue `workbook/comp_sheets.py` (same file) with the checks, detention and EISA rows and the builder:

```python
# ── Checks ────────────────────────────────────────────────────────────────
def _verdict(cond_ok, bad="NG"):
    return f'IF({cond_ok},"OK","{bad}")'


AV_VERDICT = 'IF(cs_av="✓","OK",IF(LEFT(cs_av,1)="✗","NG","WARN"))'
FOOTPRINT = [
    IC("sharedCda", "CDA shared with another BMP", "Y/N", "N", "One CDA per structural BMP",
       'IF(in_sharedCda="Y","WARN","OK")'),
    IC("footprintArea", "CDA \"BMP\" land cover", "sf", None, "Should equal SA_top (±1 sf)",
       'IF(OR(in_footprintArea=0,ABS(in_footprintArea-in_saTop)>1),"WARN","OK")'),
    I("minCleanouts", "Minimum cleanouts", "ea", 1, "PARAMS_BMPSizingRules"),
    C("chkCleanouts", "Observation wells / cleanouts", "in_cleanouts", "ea",
      check=_verdict("in_cleanouts>=in_minCleanouts", "WARN")),
]


def _stack_checks(sa_min, sa_max, min_media, min_gravel):
    return [
        I("daSf", "CDA area (CDA_Proposed total)", "sf"),
        I("saCdaMin", "SA:CDA minimum", "", sa_min, "PARAMS_BMPSizingRules"),
        I("saCdaMax", "SA:CDA maximum", "", sa_max, "PARAMS_BMPSizingRules"),
        C("saCda", "SA:CDA = SA_top / A_CDA", "IF(in_daSf>0,in_saTop/in_daSf,0)", "",
          "Template col AU", _verdict("AND(cs_saCda>=in_saCdaMin,cs_saCda<=in_saCdaMax)")),
        I("minMedia", "Minimum media depth", "ft", min_media, "PARAMS_BMPSizingRules"),
        C("chkMedia", "Media depth ≥ minimum", "in_dMedia", "ft", check=_verdict("in_dMedia>=in_minMedia")),
        I("minGravel", "Minimum gravel depth", "ft", min_gravel, "PARAMS_BMPSizingRules"),
        C("chkGravel", "Gravel depth ≥ minimum", "in_dGravel", "ft", check=_verdict("in_dGravel>=in_minGravel")),
    ]


def _cascade(rules, last="✓"):
    """Nested IF from [(condition, message), …]; Excel 2010, no IFS."""
    out = f'"{last}"'
    for cond, msg in reversed(rules):
        out = f'IF({cond},"{msg}",{out})'
    return out


ENH = 'OR(in_subType="Enhanced",in_subType="Enhanced w/ Underdrain")'
FOOTPRINT_RULES = [
    ('in_sharedCda="Y"', SHARED_CDA_MSG),
    ("in_footprintArea=0", "⚠ No BMP land cover in CDA"),
    ("ABS(in_footprintArea-in_saTop)>1", "⚠ CDA BMP area ≠ SA top"),
]
BIO_AV = _cascade([
    ("cs_saCda<in_saCdaMin", "✗ SA:CDA below min"),
    ("cs_saCda>in_saCdaMax", "✗ SA:CDA above max"),
    ("in_dPond<in_minPond", "✗ d_pond < min"),
    ("in_dMedia<in_minMedia", "✗ d_media < min"),
    ("in_dGravel<in_minGravel", "✗ d_gravel < min"),
    (f"AND({ENH},in_ksat<in_ksatMin)", BIO_KSAT_MSG),
    ('AND(in_subType="Enhanced",cs_sv>in_saBot*in_ksat*in_td72)', BIO_72H_SV_MSG),
    ('AND(in_subType="Enhanced w/ Underdrain",cs_dSump>in_ksat*in_td72/in_nrSump)', BIO_72H_SUMP_MSG),
    ("AND(ISNUMBER(cs_freeboard),cs_freeboard<in_minFb)", "✗ Freeboard < 3 in"),
    *FOOTPRINT_RULES,
    ("NOT(ISNUMBER(cs_freeboard))", "⚠ Freeboard not checked"),
    ("in_cleanouts<in_minCleanouts", "⚠ No cleanout/obs well"),
])
SWALE_AV = _cascade([
    ("cs_saCda<in_saCdaMin", "✗ SA:CDA below min"),
    ("cs_saCda>in_saCdaMax", "✗ SA:CDA above max"),
    ("ABS(in_hCd-in_dPond)>0.01", "✗ H_cd ≠ d_pond"),
    ("in_dMedia<in_minMedia", "✗ d_media < min"),
    ("in_dGravel<in_minGravel", "✗ d_gravel < min"),
    ("AND(ISNUMBER(cs_freeboard),cs_freeboard<in_minFb)", "✗ Freeboard < 3 in"),
    *FOOTPRINT_RULES,
    ("NOT(ISNUMBER(cs_freeboard))", "⚠ Freeboard not checked"),
    ("in_cleanouts<in_minCleanouts", "⚠ No cleanout/obs well"),
    ('AND(in_method="Actual",ISNUMBER(cs_slope),cs_slope<=0)', "⚠ Invert DS ≥ US (no wedge)"),
    # Template quirk kept: a blank slope ("") > max is TRUE in Excel.
    ("cs_slope>in_maxSlope", "⚠ Slope > max"),
])
PP_AV = _cascade([
    ("AND(ISNUMBER(cs_td),cs_td>in_maxTd)", "✗ Drawdown > 2 d"),
    ("in_dp<in_minGravel", "✗ d_gravel < 1 ft"),
    ('in_sharedCda="Y"', SHARED_CDA_MSG),
])


def _end_fb(end):
    tops = [f"in_topBank{end}", f"in_top{end}", f"in_curbCut{end}", f"in_sidewalk{end}"]
    blank = "AND(" + ",".join(f'{t}=""' for t in tops) + ")"
    mins = ",".join(f'IF({t}="",9E9,{t})' for t in tops)
    return (f'IF(OR(in_inv{end}="",{blank}),"",'
            f'MIN({mins})-(in_inv{end}+in_hCd+in_head15))')


CHECKS = {
    "bio": _stack_checks(0.03, 0.10, 2.0, 1.0) + [
        I("minPond", "Minimum ponding depth", "ft", 0.5, "PARAMS_BMPSizingRules"),
        C("chkPond", "Ponding depth ≥ minimum (template)", "in_dPond", "ft", check=_verdict("in_dPond>=in_minPond")),
        C("chkPondRange", "Ponding depth, official 0.25–1.5 ft", "in_dPond", "ft",
          "'3.6 Bioretention' note; not in the template Sizing Check",
          _verdict("AND(in_dPond>=0.25,in_dPond<=1.5)", "WARN")),
        I("ksatMin", "Minimum Ksat", "ft/d", BIO_MIN_KSAT, "'3.6 Bioretention' E68"),
        C("chkKsat", "Ksat ≥ 0.1 ft/d (Enhanced designs)", "in_ksat", "ft/d",
          check=f'IF({ENH},IF(in_ksat>=in_ksatMin,"OK","NG"),"N/A")'),
        I("td72", "Drawdown time  t_d", "d", BIO_TD_DAYS, "'3.6 Bioretention' C69"),
        I("nrSump", "Sump porosity  η_r", "", BIO_SUMP_NR, "'3.6 Bioretention' C70"),
        C("svInf", "Sv_infiltrate = SA_bot × Ksat × t_d", "in_saBot*in_ksat*in_td72", "cf", "Official C72"),
        C("dSumpMax", "d_sump,max = Ksat × t_d / η_r",
          'IF(in_subType="Enhanced w/ Underdrain",in_ksat*in_td72/in_nrSump,"N/A")', "ft", "Official C71"),
        C("chk72h", "72-hour drawdown (official C73)",
          'IF(in_subType="Enhanced w/ Underdrain",IF(cs_dSump<=cs_dSumpMax,"Drains within 72 hours","Exceeds 72 hours"),'
          'IF(in_subType="Enhanced",IF(cs_sv<=cs_svInf,"Drains within 72 hours","Exceeds 72 hours"),"N/A"))', "",
          check='IF(cs_chk72h="N/A","N/A",IF(cs_chk72h="Drains within 72 hours","OK","NG"))'),
        I("minFb", "Minimum freeboard", "ft", 0.25, "DDOT §33.14.5.5: 3 in"),
        C("freeboard", "Freeboard = MIN(sidewalk, curb-cut) − (surface + d_pond + h_15)",
          'IF(OR(in_topElev="",AND(in_sidewalkElev="",in_curbCutElev="")),"",'
          'MIN(IF(in_sidewalkElev="",9E9,in_sidewalkElev),IF(in_curbCutElev="",9E9,in_curbCutElev))'
          '-(in_topElev+in_dPond+in_head15))', "ft", "Template col BD",
          'IF(cs_freeboard="","WARN",IF(cs_freeboard>=in_minFb,"OK","NG"))'),
    ] + FOOTPRINT + [
        C("av", "Template Sizing Check (BMP col AV)", BIO_AV, "", "First failing rule; ✓ when none fails", AV_VERDICT),
    ],
    "swale": _stack_checks(0.03, 0.10, 1.5, 1.0) + [
        C("chkHcd", "Check-dam height = ponding depth", "in_hCd", "ft", check=_verdict("ABS(in_hCd-in_dPond)<=0.01")),
        I("minFb", "Minimum freeboard", "ft", 0.25, "DDOT §33.14.5.5: 3 in"),
        C("fbUs", "Freeboard, upstream end", _end_fb("Us"), "ft"),
        C("fbDs", "Freeboard, downstream end", _end_fb("Ds"), "ft"),
        C("freeboard", "Freeboard (lower end)",
          'IF(in_hCd="","",IF(AND(cs_fbUs="",cs_fbDs=""),"",MIN(IF(cs_fbUs="",9E9,cs_fbUs),IF(cs_fbDs="",9E9,cs_fbDs))))',
          "ft", "Template col BZ", 'IF(cs_freeboard="","WARN",IF(cs_freeboard>=in_minFb,"OK","NG"))'),
    ] + FOOTPRINT + [
        C("chkWedgeInvert", "Wedge needs a falling invert", "cs_slope", "ft/ft",
          check='IF(in_method<>"Actual","N/A",IF(AND(ISNUMBER(cs_slope),cs_slope<=0),"WARN","OK"))'),
        I("maxSlope", "Maximum slope", "ft/ft", 0.04, "PARAMS_BMPSizingRules"),
        C("chkSlope", "Longitudinal slope ≤ maximum", "cs_slope", "ft/ft",
          "Blank slope: the template reports ⚠ Slope > max",
          'IF(AND(ISNUMBER(cs_slope),cs_slope<=in_maxSlope),"OK","WARN")'),
        C("av", "Template Sizing Check (BMP col AV)", SWALE_AV, "", "First failing rule; ✓ when none fails", AV_VERDICT),
    ],
    "pp": [
        C("td", "Drawdown time  t_d = d × η_r / Ksat",
          'IF(in_ksat>0,IF(in_subType="Underdrained Enhanced",in_dSump,in_dp)*in_nr/in_ksat,"")', "d",
          "DOEE Eq. 3.3 (template col L)"),
        I("maxTd", "Maximum drawdown time", "d", 2, "Within 2 days"),
        C("chkTd", "Drawdown within 2 days",
          'IF(cs_td="","N/A",IF(cs_td<=in_maxTd,"Within time","Not within time"))', "",
          check='IF(cs_td="","N/A",IF(cs_td<=in_maxTd,"OK","NG"))'),
        I("minGravel", "Minimum reservoir depth", "ft", 1.0, "PARAMS_BMPSizingRules"),
        C("chkReservoir", "Reservoir depth ≥ minimum", "in_dp", "ft", check=_verdict("in_dp>=in_minGravel")),
        IC("sharedCda", "CDA shared with another BMP", "Y/N", "N", "One CDA per structural BMP",
           'IF(in_sharedCda="Y","WARN","OK")'),
        C("av", "Template Sizing Check (BMP col AV)", PP_AV, "", "First failing rule; ✓ when none fails", AV_VERDICT),
    ],
}


# ── Detention (template DOEE_DETENTION_BMP) ───────────────────────────────
def _storm(n, p):
    return [
        I(p, f"{n}-yr rainfall  P_{n}", "in", {"2": 3.14, "15": 5.23}[n], "PARAMS detention depth"),
        C(f"q{n}Pre", f"{n}-yr runoff, existing",
          f'IF({"in_" + p}>0.2*cs_sPre,({"in_" + p}-0.2*cs_sPre)^2/({"in_" + p}+0.8*cs_sPre),0)', "in"),
        C(f"q{n}Post", f"{n}-yr runoff, proposed",
          f'IF({"in_" + p}>0.2*cs_sPost,({"in_" + p}-0.2*cs_sPost)^2/({"in_" + p}+0.8*cs_sPost),0)', "in"),
        C(f"q{n}Adj", f"{n}-yr runoff after BMP storage  AdjQ",
          f"IF(in_daDet>0,MAX(0,cs_q{n}Post-in_svCda*12/in_daDet),cs_q{n}Post)", "in"),
        C(f"cn{n}Adj", f"{n}-yr adjusted CN",
          f"IF(OR(cs_q{n}Adj<=0,{'in_' + p}<=0),0,1000/(5*({'in_' + p}+2*cs_q{n}Adj"
          f"-SQRT(cs_q{n}Adj*(4*cs_q{n}Adj+5*{'in_' + p})))+10))", ""),
        C(f"det{n}", f"{n}-yr detention required",
          f'IF(cs_cn{n}Adj>{"70" if n == "2" else "in_cnPre"},"Yes","No")', "",
          "Yes if AdjCN > 70" if n == "2" else "Yes if AdjCN > CN_pre"),
    ]


DETENTION = [
    I("cnPre", "Curve number, existing  CN_pre"),
    I("cnPost", "Curve number, proposed  CN_post"),
    I("daDet", "CDA area, proposed  DA", "sf"),
    I("svCda", "BMP storage in the CDA  Sv_CDA", "cf", note="Σ Sv of every BMP on the CDA"),
    C("sPre", "S_pre = 1000 / CN_pre − 10", 'IF(in_cnPre>0,1000/in_cnPre-10,"")', "in"),
    C("sPost", "S_post = 1000 / CN_post − 10", 'IF(in_cnPost>0,1000/in_cnPost-10,"")', "in"),
] + _storm("2", "p2") + _storm("15", "p15")

# ── EISA 438 ──────────────────────────────────────────────────────────────
EISA_TAIL = [
    I("eisaSiteTotal", "Volume infiltrated in all BMPs", "cf", note="EISA_Direct / EISA_TR55"),
    C("eisaShare", "Share of the site EISA credit", 'IF(in_eisaSiteTotal>0,cs_eisaCredit/in_eisaSiteTotal,"")', ""),
]
EISA = {
    "bio": [C("rvReservoir", "Storage below the underdrain = d_sump × η_gravel × SA_bot",
              "cs_dSump*in_nGravel*in_saBot", "cf", "Template col AT"),
            C("eisaCredit", "EISA 438 credit", 'IF(in_underdrain="Y",cs_rvReservoir,cs_rvApplied)', "cf",
              "Underdrained BMPs earn only the storage below the pipe")] + EISA_TAIL,
    "pp": [C("eisaCredit", "EISA 438 credit", "cs_rvApplied", "cf")] + EISA_TAIL,
}
EISA["swale"] = EISA["bio"]


def rows_for(kind):
    return ([H("Givens")] + GIVENS[kind]
            + [H("Retention (SWRv credit)")] + STORAGE[kind] + TRAIN
            + [H("Sizing and design checks")] + CHECKS[kind]
            + [H("Detention (DOEE adjusted CN)")] + DETENTION
            + [H("EISA 438 credit")] + EISA[kind])


TITLE_CELLS = [  # (label cell, label, value cell, key)
    ("A2", "Project", "B2", "projectName"), ("C2", "Project No.", "D2", "projectNumber"),
    ("A3", "BMP ID", "B3", "bmpId"), ("C3", "Sub-type", "D3", "subType"),
    ("A4", "SDA", "B4", "sdaId"), ("C4", "CDA", "D4", "cdaId"),
    ("A5", "Prepared by", "B5", "by"), ("C5", "Checked by", "D5", "checked"),
    ("A6", "Date", "B6", "date"),
]
FIRST_ROW = 9
UNLOCKED = Protection(locked=False)


def _name(wb, name, coord):
    col = "".join(ch for ch in coord if ch.isalpha())
    row = "".join(ch for ch in coord if ch.isdigit())
    wb.defined_names.add(DefinedName(name, attr_text=f"'{SHEET}'!${col}${row}"))


def build_blank(kind):
    wb = Workbook()
    ws = wb.active
    ws.title = SHEET
    for c, w in zip(range(1, 6), (46, 16, 9, 60, 9)):
        styles.cw(ws, c, w)
    styles.hdr(ws, 1, 1, f"BMP Computation Sheet — {TITLES[kind]}", styles.BH, span=5)
    for lcell, label, vcell, key in TITLE_CELLS:
        ws[lcell] = label
        ws[lcell].font = styles.fnt(bold=True)
        cell = styles.inp(ws, ws[vcell].row, ws[vcell].column)
        cell.protection = UNLOCKED
        _name(wb, f"in_{key}", vcell)
    dv = DataValidation(type="list", formula1=f'"{SUBTYPES[kind]}"', allow_blank=True)
    ws.add_data_validation(dv)
    dv.add("D3")
    for c, h in enumerate(("Variable", "Value", "Units", "Notes on use", "Check"), start=1):
        styles.hdr(ws, 8, c, h, styles.BS)

    r = FIRST_ROW
    for row in rows_for(kind):
        if row.kind == "hdr":
            styles.hdr(ws, r, 1, row.label, styles.BL, white=False, span=5)
            r += 1
            continue
        styles.lbl(ws, r, 1, row.label)
        if row.kind == "in":
            cell = styles.inp(ws, r, 2, row.value)
            cell.protection = UNLOCKED
            _name(wb, f"in_{row.key}", f"B{r}")
        else:
            styles.calc_c(ws, r, 2, f'=IFERROR({row.value},"—")')
            _name(wb, f"cs_{row.key}", f"B{r}")
        ws.cell(row=r, column=3, value=row.units or None)
        ws.cell(row=r, column=4, value=row.note or None)
        if row.check:
            styles.calc_c(ws, r, 5, f'=IFERROR({row.check},"—")')
            _name(wb, f"ck_{row.key}", f"E{r}")
        r += 1
    ws.freeze_panes = "A9"
    ws.print_title_rows = "8:8"
    ws.page_setup.orientation = "portrait"
    ws.sheet_properties.pageSetUpPr = PageSetupProperties(fitToPage=True)
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    return wb


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for kind, name in FILE_NAMES.items():
        path = OUT_DIR / name
        build_blank(kind).save(path)
        print(f"wrote {path.relative_to(PROJECT_ROOT)}")


if __name__ == "__main__":
    main()
```

Notes for the implementer:
- `styles.hdr(..., span=5)` merges A..E (span is the END column).
- In `_storm`, `"in_" + p` builds `in_p2` / `in_p15`.
- Wrapping a formula that returns `""` in `IFERROR` keeps `""`; downstream `ISNUMBER` / `=""` tests rely on that, as in the template.

- [ ] **Step 4: Generate the blanks and run the tests**

```bash
python -m workbook.comp_sheets
PYTHONIOENCODING=utf-8 pytest tests/test_comp_sheets.py -q
```
Expected: three `wrote comp_sheets/blanks/…` lines; all tests PASS.

- [ ] **Step 5: Commit**

```bash
git add workbook/comp_sheets.py tests/test_comp_sheets.py comp_sheets/blanks
git commit -m "Generate the bioretention, dry swale and permeable pavement comp sheet Excel blanks"
```

---
## Task 20: Model ↔ blank sync tests (mechanical)

Two drift guards: (1) the names in each Excel blank equal the keys the model produces (so `fill-xlsx` never misses a cell and no blank cell is orphaned); (2) `SIZING_RULES` equals the PARAMS_BMPSizingRules rows in the generated template.

**Files:**
- Test: `comp_sheets/tests/blank-sync.test.mjs`

- [ ] **Step 1: Write the test** — create `comp_sheets/tests/blank-sync.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ROOT, XLSX, SAMPLES, loadParsed } from './helpers.mjs';
import { buildCompModels } from '../src/comp-model.mjs';
import { KIND_FILE } from '../src/comp-util.mjs';
import { SIZING_RULES, SIZING_RULE_ROWS } from '../src/comp-checks.mjs';

const EXCEL_ONLY = new Set(['fbUs', 'fbDs']);     // workbook/comp_sheets.py EXCEL_ONLY
const TITLE_ONLY = ['by', 'checked', 'date'];

function blankNames(kind) {
  const buf = readFileSync(resolve(ROOT, 'comp_sheets', 'blanks', `comp-${KIND_FILE[kind]}.xlsx`));
  const names = (XLSX.read(buf, { type: 'buffer' }).Workbook?.Names || []).map(n => n.Name);
  const pick = (p) => new Set(names.filter(n => n.startsWith(p)).map(n => n.slice(p.length)));
  return { in: pick('in_'), cs: pick('cs_'), ck: pick('ck_') };
}

const sorted = (it) => [...it].sort();

const models = Object.values(SAMPLES).flatMap(f => buildCompModels(loadParsed(f)).models);

for (const kind of ['bio', 'swale', 'pp']) {
  test(`blank-sync: ${kind} blank names equal the model keys`, () => {
    const b = blankNames(kind);
    // A BMP with no CDA has no detention lines (one text line), so compare
    // only BMPs with a CDA; fill-xlsx still accepts the smaller input set.
    const ofKind = models.filter(m => m.kind === kind && m.cdaId);
    assert.ok(ofKind.length > 0, `no ${kind} model in the samples`);
    for (const m of ofKind) {
      const lines = m.sections.flatMap(s => s.lines).filter(l => l.key);
      assert.deepEqual(sorted(new Set([...Object.keys(m.inputs), ...TITLE_ONLY])), sorted(b.in), `${m.bmpName} in_`);
      const cs = new Set(lines.filter(l => l.cell === 'cs').map(l => l.key));
      assert.deepEqual(sorted(cs), sorted([...b.cs].filter(k => !EXCEL_ONLY.has(k))), `${m.bmpName} cs_`);
      const ck = new Set(lines.filter(l => l.check !== null).map(l => l.key));
      assert.deepEqual(sorted(ck), sorted(b.ck), `${m.bmpName} ck_`);
    }
  });
}

test('blank-sync: SIZING_RULES equals PARAMS_BMPSizingRules (template PARAMS rows 85–90)', () => {
  const wb = XLSX.read(readFileSync(resolve(ROOT, SAMPLES.two)), { type: 'buffer' });
  const ws = wb.Sheets.PARAMS;
  const cols = ['saCdaMin', 'saCdaMax', 'minPond', 'minMedia', 'minGravel', 'minFb', 'maxSlope', 'minCleanouts'];
  SIZING_RULE_ROWS.forEach((key, k) => {
    const r = 85 + k;
    const fromSheet = Object.fromEntries(cols.map((c, j) => {
      const v = ws[XLSX.utils.encode_cell({ r: r - 1, c: j + 1 })]?.v;
      return [c, typeof v === 'number' ? v : null];
    }));
    assert.deepEqual(SIZING_RULES[key], fromSheet, `PARAMS row ${r} (${key})`);
  });
});
```

- [ ] **Step 2: Run**

Run: `cd comp_sheets && node --test tests/blank-sync.test.mjs`
Expected: PASS. A failure names the model and the key set that differs; fix the side that is wrong (Python row list in `workbook/comp_sheets.py` or the JS line), regenerate with `python -m workbook.comp_sheets`, rerun both `pytest tests/test_comp_sheets.py` and this test.

- [ ] **Step 3: Commit**

```bash
git add comp_sheets/tests/blank-sync.test.mjs
git commit -m "Keep the comp sheet blanks and the model keys in sync"
```

---

## Task 21: fill-xlsx (mechanical)

The blanks come from openpyxl, which writes inline strings (no `sharedStrings.xml`) and puts `Id` after `Target` in `workbook.xml.rels`. The populator's `xlsx-surgical.mjs` assumes Excel-written files (shared strings, `Id` before `Target`), so it cannot open these blanks. `fill-xlsx` therefore has its own small XML filler: it finds each `in_<key>` cell by defined name, writes numbers as `<v>` and text as inline strings, keeps the cell's `s` style, and refuses formula cells. openpyxl sets `fullCalcOnLoad="1"`, so Excel computes every `cs_`/`ck_` cell on open. (This filler was checked during planning: a hand-filled BMP-04-SW-ACT dry swale blank opened in Excel gave Sv 589.36, wedge 256, R 458.729, U 105.113 and AV ✓.)

**Files:**
- Create: `comp_sheets/src/fill-xlsx.mjs`
- Test: `comp_sheets/tests/fill-xlsx.test.mjs`

- [ ] **Step 1: Write the failing tests** — create `comp_sheets/tests/fill-xlsx.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ROOT, XLSX, JSZip, SAMPLES, loadParsed } from './helpers.mjs';
import { buildCompModels } from '../src/comp-model.mjs';
import { KIND_FILE } from '../src/comp-util.mjs';
import { fillCompSheet, compFileName, buildCompZip, zipFileName, readDefinedNames, fxSetCell } from '../src/fill-xlsx.mjs';

const blanks = Object.fromEntries(['bio', 'swale', 'pp'].map(k =>
  [k, new Uint8Array(readFileSync(resolve(ROOT, 'comp_sheets', 'blanks', `comp-${KIND_FILE[k]}.xlsx`)))]));
const two = loadParsed(SAMPLES.two);
const { models } = buildCompModels(two);
const swAct = models.find(m => m.bmpName === 'BMP-04-SW-ACT');
const bytesOf = async (blob) => new Uint8Array(await blob.arrayBuffer());
const sheetOf = (bytes) => XLSX.read(bytes, { type: 'array', cellFormula: true, sheetStubs: true }).Sheets['Comp Sheet'];

test('readDefinedNames: maps in_/cs_/ck_ names to sheet + cell', async () => {
  const names = await readDefinedNames(await JSZip.loadAsync(blanks.swale));
  assert.deepEqual(names.in_bmpId, { sheet: 'Comp Sheet', ref: 'B3' });
  assert.ok(names.cs_wedge.ref.startsWith('B'));
  assert.ok(names.ck_av.ref.startsWith('E'));
});

test('fxSetCell: keeps the style, writes numbers / inline text / blanks, refuses formulas', () => {
  const xml = '<row r="3"><c r="B3" s="5" t="n"></c><c r="B30" s="5"/><c r="C3"><f>1+1</f><v></v></c></row>';
  assert.equal(fxSetCell(xml, 'B3', 80), '<row r="3"><c r="B3" s="5"><v>80</v></c><c r="B30" s="5"/><c r="C3"><f>1+1</f><v></v></c></row>');
  assert.match(fxSetCell(xml, 'B30', 'A<B'), /<c r="B30" s="5" t="inlineStr"><is><t xml:space="preserve">A&lt;B<\/t><\/is><\/c>/);
  assert.match(fxSetCell(xml, 'B3', null), /<c r="B3" s="5"\/>/);
  assert.throws(() => fxSetCell(xml, 'C3', 1), /formula/);
  assert.throws(() => fxSetCell(xml, 'Z9', 1), /not in the blank/);
});

test('fillCompSheet: writes every input by name and keeps the formulas', async () => {
  const out = await bytesOf(await fillCompSheet(blanks.swale, swAct));
  const names = await readDefinedNames(await JSZip.loadAsync(out));
  const ws = sheetOf(out);
  assert.equal(ws[names.in_bmpId.ref].v, 'BMP-04-SW-ACT');
  assert.equal(ws[names.in_method.ref].v, 'Actual');
  assert.equal(ws[names.in_length.ref].v, 80);
  assert.equal(ws[names.in_qUpstream.ref].v, swAct.inputs.qUpstream);
  assert.match(ws[names.cs_sv.ref].f, /cs_svMedia/);
  assert.match(ws[names.ck_av.ref].f, /cs_av/);
});

test('fillCompSheet: a model key with no blank cell throws', async () => {
  const bad = { ...swAct, inputs: { ...swAct.inputs, notACell: 1 } };
  await assert.rejects(() => fillCompSheet(blanks.swale, bad), /in_notACell/);
});

test('compFileName / zipFileName', () => {
  assert.equal(compFileName(swAct), 'BMP-04-SW-ACT_dry-swale.xlsx');
  assert.equal(compFileName({ ...swAct, bmpName: 'A/B: c' }), 'A-B-c_dry-swale.xlsx');
  assert.equal(zipFileName(two.project), 'dta-tm01_comp-sheets.zip');
});

test('buildCompZip: one filled workbook per model, unique names', async () => {
  const zip = await JSZip.loadAsync(await bytesOf(await buildCompZip(models, blanks)));
  assert.deepEqual(Object.keys(zip.files).sort(), [
    'BMP-01-BIO-A_bioretention.xlsx', 'BMP-02-BIO-B_bioretention.xlsx',
    'BMP-03-SW-DOEE_dry-swale.xlsx', 'BMP-04-SW-ACT_dry-swale.xlsx',
  ]);
  const dup = await JSZip.loadAsync(await bytesOf(await buildCompZip([swAct, swAct], blanks)));
  assert.deepEqual(Object.keys(dup.files).sort(), ['BMP-04-SW-ACT_dry-swale-2.xlsx', 'BMP-04-SW-ACT_dry-swale.xlsx']);
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd comp_sheets && node --test tests/fill-xlsx.test.mjs`
Expected: FAIL — `Cannot find module '…/fill-xlsx.mjs'`.

- [ ] **Step 3: Create `comp_sheets/src/fill-xlsx.mjs`** (the regular expressions avoid backslashes inside template literals on purpose: `[^]` matches any character, a literal space separates attributes)

```js
// Fill a comp-sheet Excel blank (written by workbook/comp_sheets.py) by
// defined name, and zip the results. Direct XML edit with JSZip: numbers as
// <v>, text as inline strings, cell style kept, formula cells refused.
import { KIND_FILE } from './comp-util.mjs';

const FX_ENTITIES = { '&apos;': "'", '&quot;': '"', '&amp;': '&', '&lt;': '<', '&gt;': '>' };
const fxUnesc = (s) => s.replace(/&(apos|quot|amp|lt|gt);/g, e => FX_ENTITIES[e]);
const fxEsc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// { name: { sheet, ref } } from xl/workbook.xml (single-cell names only).
export async function readDefinedNames(zip) {
  const xml = await zip.file('xl/workbook.xml').async('string');
  const out = {};
  const re = /<definedName\b[^>]*\bname="([^"]+)"[^>]*>([^<]+)<\/definedName>/g;
  let m;
  while ((m = re.exec(xml)) !== null) {
    const mm = /^'?(.+?)'?!\$?([A-Z]+)\$?(\d+)$/.exec(fxUnesc(m[2]));
    if (mm) out[m[1]] = { sheet: mm[1], ref: `${mm[2]}${mm[3]}` };
  }
  return out;
}

// Worksheet part path for a sheet name (attribute order independent).
async function fxSheetPath(zip, sheetName) {
  const wb = await zip.file('xl/workbook.xml').async('string');
  const rels = await zip.file('xl/_rels/workbook.xml.rels').async('string');
  const sheet = [...wb.matchAll(/<sheet\b[^>]*>/g)].map(m => m[0])
    .find(tag => fxUnesc(/\bname="([^"]*)"/.exec(tag)?.[1] ?? '') === sheetName);
  if (!sheet) throw new Error(`Sheet ${sheetName} not found in the blank`);
  const rid = /\br:id="([^"]+)"/.exec(sheet)[1];
  const rel = [...rels.matchAll(/<Relationship\b[^>]*>/g)].map(m => m[0])
    .find(tag => /\bId="([^"]+)"/.exec(tag)?.[1] === rid);
  const target = /\bTarget="([^"]+)"/.exec(rel)[1];
  return target.startsWith('/') ? target.slice(1) : `xl/${target}`;
}

function fxCellXml(ref, style, value) {
  const s = style ? ` s="${style}"` : '';
  if (value == null || value === '') return `<c r="${ref}"${s}/>`;
  if (typeof value === 'number') return `<c r="${ref}"${s}><v>${value}</v></c>`;
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${fxEsc(String(value))}</t></is></c>`;
}

export function fxSetCell(xml, ref, value) {
  const m = new RegExp(`<c r="${ref}"(?: [^>]*?)?(?:/>|>[^]*?</c>)`).exec(xml);
  if (!m) throw new Error(`Cell ${ref} is not in the blank`);
  if (/<f[ >]/.test(m[0])) throw new Error(`Cell ${ref} holds a formula`);
  const style = / s="(\d+)"/.exec(m[0])?.[1];
  return xml.slice(0, m.index) + fxCellXml(ref, style, value) + xml.slice(m.index + m[0].length);
}

export async function fillCompSheet(blankBytes, model) {
  const zip = await globalThis.JSZip.loadAsync(blankBytes);
  const names = await readDefinedNames(zip);
  const parts = {};
  for (const [key, value] of Object.entries(model.inputs)) {
    const loc = names[`in_${key}`];
    if (!loc) throw new Error(`Comp sheet blank (${model.kind}) has no cell named in_${key}`);
    if (!parts[loc.sheet]) {
      const path = await fxSheetPath(zip, loc.sheet);
      parts[loc.sheet] = { path, xml: await zip.file(path).async('string') };
    }
    parts[loc.sheet].xml = fxSetCell(parts[loc.sheet].xml, loc.ref, value);
  }
  for (const { path, xml } of Object.values(parts)) zip.file(path, xml);
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

function fxSafe(s) {
  return String(s ?? '').replace(/[/:*?"<>|\\ ]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '') || 'BMP';
}

export function compFileName(model) {
  return `${fxSafe(model.bmpName)}_${KIND_FILE[model.kind]}.xlsx`;
}

export function zipFileName(project = {}) {
  const slug = String(project.number || project.name || 'project').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'project';
  return `${slug}_comp-sheets.zip`;
}

// blanks: { bio, swale, pp } → bytes of each blank.
export async function buildCompZip(models, blanks) {
  const zip = new globalThis.JSZip();
  const used = new Set();
  for (const m of models) {
    if (!blanks[m.kind]) throw new Error(`No ${m.kind} blank loaded`);
    let name = compFileName(m);
    for (let n = 2; used.has(name); n++) name = compFileName(m).replace(/\.xlsx$/, `-${n}.xlsx`);
    used.add(name);
    const blob = await fillCompSheet(blanks[m.kind], m);
    zip.file(name, new Uint8Array(await blob.arrayBuffer()));
  }
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: 'application/zip' });
}
```

- [ ] **Step 4: Run**

Run: `cd comp_sheets && node --test tests/*.test.mjs`
Expected: PASS. (`helpers.mjs` sets `globalThis.JSZip`.)

- [ ] **Step 5: Commit**

```bash
git add comp_sheets/src/fill-xlsx.mjs comp_sheets/tests/fill-xlsx.test.mjs
git commit -m "Fill comp sheet Excel blanks by defined name and zip them"
```

---
## Task 22: UI, dev page, styles, build.js (judgement)

The app: pick a filled template → list of supported BMPs (checkboxes, all checked) and the unsupported list → **Preview** (renders the print pages into `#printArea`), **Print / Save PDF** (preview + `window.print()`), **Download Excel ZIP**. Offline single file: the build inlines SheetJS, JSZip, the CSS, every module (each wrapped in an IIFE that exposes only its exports, as the populator's `sharedModule` does), and the three blanks as base64 in `globalThis.COMP_BLANKS_B64` (must be `globalThis`, not `const`, so the module can find it). The build fails if a blank is missing.

**Files:**
- Create: `comp_sheets/comp-sheets-dev.html`, `comp_sheets/src/styles.css`, `comp_sheets/src/ui.mjs`, `comp_sheets/build.js`
- Test: `comp_sheets/tests/build.test.mjs`
- Create (built, committed): `comp_sheets/comp-sheets.html`

- [ ] **Step 1: Write the failing build test** — create `comp_sheets/tests/build.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ROOT } from './helpers.mjs';

test('build: single offline file with libs, modules and all three blanks inlined', () => {
  execFileSync(process.execPath, [resolve(ROOT, 'comp_sheets', 'build.js')], { stdio: 'pipe' });
  const html = readFileSync(resolve(ROOT, 'comp_sheets', 'comp-sheets.html'), 'utf8');
  assert.ok(!/src="\.\/|href="\.\/|from '\.\.?\//.test(html), 'no relative src/href/import left');
  assert.match(html, /globalThis\.COMP_BLANKS_B64 = \{"bio":"UEsD/);
  for (const k of ['"swale":"UEsD', '"pp":"UEsD']) assert.ok(html.includes(k), k);
  for (const fn of ['parseWorkbook', 'buildCompModels', 'renderCompPackage', 'buildCompZip']) {
    assert.ok(html.includes(fn), fn);
  }
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd comp_sheets && node --test tests/build.test.mjs`
Expected: FAIL — `Cannot find module '…/comp_sheets/build.js'`.

- [ ] **Step 3: Create `comp_sheets/comp-sheets-dev.html`**

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>BMP Comp Sheets</title>
  <link rel="stylesheet" href="./src/styles.css">
</head>
<body>
  <div class="app no-print">
    <div class="title">BMP Comp Sheets</div>
    <div class="sub">Computation sheets for each Bioretention, Dry Swale and Permeable Pavement BMP in a filled DOEE EISA 438 template</div>
    <label class="file-input-label" id="fileLabel">Choose filled template (.xlsx)
      <input type="file" id="fileInput" accept=".xlsx,.xlsm" hidden>
    </label>
    <div id="status" class="status"></div>
    <div id="bmpPanel" hidden>
      <h3>BMPs with a comp sheet</h3>
      <div id="bmpList"></div>
      <div id="unsupported"></div>
      <div class="actions">
        <button id="previewBtn" type="button">Preview</button>
        <button id="printBtn" type="button">Print / Save PDF</button>
        <button id="zipBtn" type="button">Download Excel ZIP</button>
      </div>
    </div>
  </div>
  <div id="printArea"></div>
  <script src="./lib/sheetjs-bundle.js"></script>
  <script src="./lib/jszip.min.js"></script>
  <script type="module" src="./src/ui.mjs"></script>
</body>
</html>
```

The dev page is only the build input: `./lib/…` is replaced by `populator/lib/` content and `./src/…` by the inlined CSS and modules. The built `comp-sheets.html` is how the app runs (as with the other three apps); `ui.mjs` falls back to fetching `./blanks/…` only when `COMP_BLANKS_B64` is absent.

- [ ] **Step 4: Create `comp_sheets/src/styles.css`**

```css
:root { --ink: #1f2937; --line: #cbd5e1; --head: #1F4E79; --ok: #15803d; --ng: #b91c1c; --warn: #b45309; }
body { font-family: Segoe UI, Arial, sans-serif; color: var(--ink); margin: 0; }
.app { max-width: 960px; margin: 24px auto; padding: 0 16px; }
.title { font-size: 22px; font-weight: 700; color: var(--head); }
.sub { color: #475569; margin-bottom: 16px; }
.file-input-label { display: inline-block; padding: 8px 14px; border: 1px solid var(--head); border-radius: 4px; cursor: pointer; }
.file-input-label.loaded { background: #e0f2fe; }
.status { margin: 10px 0; }
.status.error { color: var(--ng); }
.bmp-item { display: block; margin: 2px 0; }
.unsupported-item { color: #64748b; }
.actions { margin: 14px 0; display: flex; gap: 8px; }
button { padding: 7px 14px; border: 1px solid var(--head); background: #fff; border-radius: 4px; cursor: pointer; }
.cs-page { width: 7.5in; margin: 16px auto; padding: 0.25in; border: 1px solid var(--line); box-sizing: border-box; background: #fff; }
.cs-head, .cs-foot { display: flex; justify-content: space-between; font-size: 8pt; color: #475569; }
.cs-head { border-bottom: 1px solid var(--line); padding-bottom: 3px; margin-bottom: 6px; }
.cs-foot { border-top: 1px solid var(--line); padding-top: 3px; margin-top: 6px; }
.cs-title { font-size: 14pt; margin: 6px 0; color: var(--head); }
.cs-h { font-size: 10pt; margin: 8px 0 3px; color: var(--head); }
.cs-titleblock { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 2px 10px; font-size: 8.5pt; border: 1px solid var(--line); padding: 4px; }
.cs-titleblock .cs-k { color: #64748b; margin-right: 4px; }
.cs-spec { grid-column: 1 / -1; font-style: italic; }
.cs-warn { font-size: 8pt; color: var(--warn); border-left: 3px solid var(--warn); padding-left: 6px; margin: 4px 0; }
.cs-table { width: 100%; border-collapse: collapse; font-size: 7.5pt; }
.cs-table th, .cs-table td { border: 1px solid var(--line); padding: 1px 3px; vertical-align: top; }
.cs-table th { background: #eef2f7; text-align: left; }
.cs-sym { color: #64748b; font-style: italic; }
.cs-sub { color: #475569; }
.cs-val { text-align: right; white-space: nowrap; }
.cs-chk { text-align: center; font-weight: 700; }
.cs-chk-ok { color: var(--ok); } .cs-chk-ng { color: var(--ng); } .cs-chk-warn { color: var(--warn); } .cs-chk-na { color: #94a3b8; }
@page { size: letter portrait; margin: 0.5in; }
@media print {
  .no-print { display: none !important; }
  .cs-page { border: none; margin: 0; padding: 0; width: auto; page-break-after: always; break-after: page; }
  .cs-page:last-child { page-break-after: auto; break-after: auto; }
}
```

- [ ] **Step 5: Create `comp_sheets/src/ui.mjs`**

```js
// Browser UI: load a filled template, list BMPs, preview / print, Excel ZIP.
import { parseWorkbook } from './parse.mjs';
import { buildCompModels } from './comp-model.mjs';
import { renderCompPackage } from './render-print.mjs';
import { buildCompZip, zipFileName } from './fill-xlsx.mjs';

const UI_BLANK_FILES = {
  bio: './blanks/comp-bioretention.xlsx',
  swale: './blanks/comp-dry-swale.xlsx',
  pp: './blanks/comp-permeable-pavement.xlsx',
};

const uiState = { parsed: null, models: [], unsupported: [], sourceName: '' };
const $ = (id) => document.getElementById(id);

function uiStatus(msg, error = false) {
  $('status').textContent = msg;
  $('status').className = error ? 'status error' : 'status';
}

function uiB64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function uiBlanks() {
  const inlined = globalThis.COMP_BLANKS_B64;
  if (inlined) return Object.fromEntries(Object.entries(inlined).map(([k, v]) => [k, uiB64ToBytes(v)]));
  const out = {};
  for (const [k, url] of Object.entries(UI_BLANK_FILES)) {
    out[k] = new Uint8Array(await (await fetch(url)).arrayBuffer());
  }
  return out;
}

function uiSelected() {
  const names = new Set([...document.querySelectorAll('.bmp-item input:checked')].map(i => i.value));
  return uiState.models.filter(m => names.has(m.bmpName));
}

function uiEsc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function uiRenderList() {
  $('bmpList').innerHTML = uiState.models.map(m =>
    `<label class="bmp-item"><input type="checkbox" value="${uiEsc(m.bmpName)}" checked> ${uiEsc(m.bmpName)} — ${uiEsc(m.typeLabel)} / ${uiEsc(m.subType)} <small>${uiEsc(m.avResult ?? '')}</small></label>`).join('');
  $('unsupported').innerHTML = uiState.unsupported.length
    ? `<h3>No comp sheet</h3>${uiState.unsupported.map(u => `<div class="unsupported-item">${uiEsc(u.name)}: ${uiEsc(u.reason)}</div>`).join('')}`
    : '';
  $('bmpPanel').hidden = false;
}

function uiPreview() {
  const models = uiSelected();
  if (!models.length) { uiStatus('Select at least one BMP.', true); return false; }
  $('printArea').innerHTML = renderCompPackage(models, {
    unsupported: uiState.unsupported, project: uiState.parsed.project, sourceName: uiState.sourceName,
  });
  return true;
}

async function uiLoad(file) {
  try {
    const buf = await file.arrayBuffer();
    const wb = globalThis.XLSX.read(buf, { type: 'array', sheetStubs: true });
    uiState.parsed = parseWorkbook(wb);
    const r = buildCompModels(uiState.parsed);
    uiState.models = r.models;
    uiState.unsupported = r.unsupported;
    uiState.sourceName = file.name;
    $('fileLabel').classList.add('loaded');
    uiStatus(`${file.name}: ${r.models.length} BMP comp sheet(s), ${r.unsupported.length} row(s) without one.`);
    uiRenderList();
  } catch (err) {
    uiStatus(`Could not read ${file.name}: ${err.message}`, true);
  }
}

async function uiZip() {
  const models = uiSelected();
  if (!models.length) { uiStatus('Select at least one BMP.', true); return; }
  try {
    const blob = await buildCompZip(models, await uiBlanks());
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = zipFileName(uiState.parsed.project);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  } catch (err) {
    uiStatus(`Excel ZIP failed: ${err.message}`, true);
  }
}

$('fileInput').addEventListener('change', (e) => { if (e.target.files[0]) uiLoad(e.target.files[0]); });
$('previewBtn').addEventListener('click', uiPreview);
$('printBtn').addEventListener('click', () => { if (uiPreview()) window.print(); });
$('zipBtn').addEventListener('click', uiZip);
```

- [ ] **Step 6: Create `comp_sheets/build.js`**

```js
#!/usr/bin/env node
// build.js — produce comp-sheets.html (single-file offline dist).
// Inlines populator/lib SheetJS + JSZip, src/styles.css, every module (each
// wrapped in an IIFE exposing only its exports), and the three Excel blanks
// as base64 in globalThis.COMP_BLANKS_B64.
import { readFile, writeFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SRC = join(__dirname, 'src');
const LIB = join(__dirname, '..', 'populator', 'lib');
const MODULES = ['calc', 'aggregate', 'parse', 'comp-util', 'comp-givens', 'comp-retention',
  'comp-checks', 'comp-detention', 'comp-eisa', 'comp-model', 'render-print', 'fill-xlsx'];
const BLANKS = { bio: 'comp-bioretention.xlsx', swale: 'comp-dry-swale.xlsx', pp: 'comp-permeable-pavement.xlsx' };

function stripImports(src) {
  return src.replace(/^\s*import[^;]*from\s*['"]\.\.?\/[^'"]+['"];?\s*$/gm, '');
}

function wrapModule(name, src) {
  const exports = [...src.matchAll(/^export\s+(?:async\s+)?(?:function\*?|const|let|class)\s+([A-Za-z_$][\w$]*)/gm)]
    .map(m => m[1]);
  if (!exports.length) throw new Error(`${name}: no exports found`);
  const body = stripImports(src).replace(/^export\s+/gm, '');
  return `// ─ src/${name}.mjs ─\nconst { ${exports.join(', ')} } = (() => {\n${body}\nreturn { ${exports.join(', ')} };\n})();`;
}

async function main() {
  for (const f of Object.values(BLANKS)) {
    if (!existsSync(join(__dirname, 'blanks', f))) {
      throw new Error(`Missing blanks/${f}; run python -m workbook.comp_sheets`);
    }
  }
  const [dev, css, sheetjs, jszip, ui, ...mods] = await Promise.all([
    readFile(join(__dirname, 'comp-sheets-dev.html'), 'utf8'),
    readFile(join(SRC, 'styles.css'), 'utf8'),
    readFile(join(LIB, 'sheetjs-bundle.js'), 'utf8'),
    readFile(join(LIB, 'jszip.min.js'), 'utf8'),
    readFile(join(SRC, 'ui.mjs'), 'utf8'),
    ...MODULES.map(m => readFile(join(SRC, `${m}.mjs`), 'utf8')),
  ]);
  const blanks = {};
  for (const [k, f] of Object.entries(BLANKS)) {
    blanks[k] = (await readFile(join(__dirname, 'blanks', f))).toString('base64');
  }
  const moduleJs = [
    `globalThis.COMP_BLANKS_B64 = ${JSON.stringify(blanks)};`,
    ...mods.map((src, i) => wrapModule(MODULES[i], src)),
    '// ─ src/ui.mjs ─',
    stripImports(ui),
  ].join('\n\n');
  const lit = (s) => s.replace(/\$/g, '$$$$');   // String.replace: $$ → literal $
  let out = dev
    .replace(/<link[^>]*href=["']\.\/src\/styles\.css["'][^>]*>/, `<style>\n${lit(css)}\n</style>`)
    .replace(/<script[^>]*src=["']\.\/lib\/sheetjs-bundle\.js["'][^>]*><\/script>/, `<script>\n${lit(sheetjs)}\n</script>`)
    .replace(/<script[^>]*src=["']\.\/lib\/jszip\.min\.js["'][^>]*><\/script>/, `<script>\n${lit(jszip)}\n</script>`)
    .replace(/<script[^>]*type=["']module["'][^>]*src=["']\.\/src\/ui\.mjs["'][^>]*><\/script>/,
      `<script type="module">\n${lit(moduleJs)}\n</script>`);
  if (/src=["']\.\/|href=["']\.\//.test(out)) throw new Error('build: a relative src/href was not inlined');
  const dist = join(__dirname, 'comp-sheets.html');
  await writeFile(dist, out);
  const { size } = await stat(dist);
  console.log(`Built ${dist} (${(size / 1024).toFixed(0)} KB)`);
}

main().catch(err => { console.error(err); process.exit(1); });
```

- [ ] **Step 7: Build and run every test**

```bash
cd comp_sheets && node build.js && node --test tests/*.test.mjs && cd ..
```
Expected: `Built …/comp_sheets/comp-sheets.html (… KB)`; all tests PASS.

- [ ] **Step 8: Commit**

```bash
git add comp_sheets/comp-sheets-dev.html comp_sheets/src/styles.css comp_sheets/src/ui.mjs comp_sheets/build.js comp_sheets/tests/build.test.mjs comp_sheets/comp-sheets.html
git commit -m "Add the comp sheets page, print styles and the single-file build"
```

---

## Task 23: Playwright smoke (mechanical)

**Files:**
- Create: `comp_sheets/playwright.config.mjs`, `comp_sheets/tests/browser-smoke.mjs`

- [ ] **Step 1: Create `comp_sheets/playwright.config.mjs`**

```js
export default {
  testDir: './tests',
  testMatch: ['**/browser-smoke.mjs'],
  use: { headless: true },
  timeout: 60000,
};
```

- [ ] **Step 2: Create `comp_sheets/tests/browser-smoke.mjs`**

```js
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const distUrl = 'file://' + join(__dirname, '..', 'comp-sheets.html');
const fixture = join(__dirname, '..', '..', 'SW_Required_Provided_DOEE_EISA438_SAMPLE_MinnesotaAve.xlsx');
const JSZip = new Function(readFileSync(join(__dirname, '..', '..', 'populator', 'lib', 'jszip.min.js'), 'utf8') + '; return JSZip;')();

test('smoke: MinnesotaAve → 9 BMPs, 28 print pages, 9-file Excel ZIP', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(distUrl);
  await page.setInputFiles('#fileInput', fixture, { force: true });
  await page.waitForSelector('.file-input-label.loaded');
  await expect(page.locator('.bmp-item')).toHaveCount(9);

  await page.click('#previewBtn');
  await expect(page.locator('#printArea .cs-page')).toHaveCount(28);
  await expect(page.locator('#printArea')).toContainText('Sheet 28 of 28');
  expect(await page.locator('#printArea').innerText()).not.toMatch(/NaN|undefined/);

  const download = page.waitForEvent('download');
  await page.click('#zipBtn');
  const d = await download;
  expect(d.suggestedFilename()).toBe('dta-zzz_comp-sheets.zip');
  const zip = await JSZip.loadAsync(readFileSync(await d.path()));
  expect(Object.keys(zip.files)).toHaveLength(9);
  expect(errors).toEqual([]);
});

test('smoke: unticking a BMP removes its pages', async ({ page }) => {
  await page.goto(distUrl);
  await page.setInputFiles('#fileInput', fixture, { force: true });
  await page.waitForSelector('.file-input-label.loaded');
  await page.locator('.bmp-item input').first().uncheck();
  await page.click('#previewBtn');
  await expect(page.locator('#printArea .cs-page')).toHaveCount(25);
});
```

- [ ] **Step 3: Run**

```bash
cd comp_sheets && npx playwright install chromium && npx playwright test && cd ..
```
Expected: `2 passed`.

- [ ] **Step 4: Commit**

```bash
git add comp_sheets/playwright.config.mjs comp_sheets/tests/browser-smoke.mjs
git commit -m "Add a browser smoke test for the comp sheets app"
```

---
## Task 24: CI workflow, education workflow paths, Pages landing (mechanical)

**Files:**
- Create: `.github/workflows/comp-sheets.yml`
- Modify: `.github/workflows/education.yml`, `.github/workflows/pages.yml`

- [ ] **Step 1: Create `.github/workflows/comp-sheets.yml`**

```yaml
name: Comp Sheets App

on:
  push:
    paths:
      - 'comp_sheets/**'
      - 'summary_calculator/src/calc.mjs'
      - 'summary_calculator/src/aggregate.mjs'
      - 'summary_calculator/src/parse.mjs'
      - 'populator/lib/**'
      - 'workbook/**'
      - 'SW_Required_Provided_DOEE_EISA438*.xlsx'   # tests load the root samples directly
      - 'scripts/sync-education-engines.sh'
  pull_request:
    paths:
      - 'comp_sheets/**'
      - 'summary_calculator/src/calc.mjs'
      - 'summary_calculator/src/aggregate.mjs'
      - 'summary_calculator/src/parse.mjs'
      - 'populator/lib/**'
      - 'workbook/**'
      - 'SW_Required_Provided_DOEE_EISA438*.xlsx'

jobs:
  blanks:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with:
          python-version: '3.11'
      - run: pip install -r requirements.txt
      - run: pytest tests/test_comp_sheets.py -q
  app:
    runs-on: ubuntu-latest
    defaults:
      run:
        working-directory: comp_sheets
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '20'
      - run: npm ci
      - run: npx playwright install --with-deps chromium
      - run: node build.js
      - run: node --test tests/*.test.mjs
      - run: npx playwright test
```

- [ ] **Step 2: Education workflow runs on comp_sheets engine drift** — in `.github/workflows/education.yml` add `      - 'comp_sheets/src/calc.mjs'`, `      - 'comp_sheets/src/aggregate.mjs'`, `      - 'comp_sheets/src/parse.mjs'` to both the `push.paths` and `pull_request.paths` lists (after the `summary_calculator/src/parse.mjs` line), so the parity test runs when the third copy changes.

- [ ] **Step 3: Pages** — in `.github/workflows/pages.yml`:
  - after the `Build education dist` step add

```yaml
      - name: Build comp sheets dist
        run: node comp_sheets/build.js
```

  - in `Stage the Pages site` add after the education `cp` line: `          cp comp_sheets/comp-sheets.html               _site/comp-sheets.html`
  - change `Three offline-capable browser apps` to `Four offline-capable browser apps`
  - add after the Education card:

```html
              <div class="card">
                <h2>Comp Sheets</h2>
                <p>Computation sheets for each Bioretention, Dry Swale and Permeable Pavement BMP in a filled template: givens, retention with the treatment-train cap, sizing checks (template Sizing Check plus the official 72-hour rule), detention and EISA 438. Prints as numbered sheets or downloads one live-formula Excel workbook per BMP.</p>
                <a class="btn" href="./comp-sheets.html">Open Comp Sheets →</a>
              </div>
```

- [ ] **Step 4: Validate the YAML**

Run: `python -c "import yaml,sys; [yaml.safe_load(open(f)) for f in sys.argv[1:]]; print('ok')" .github/workflows/comp-sheets.yml .github/workflows/education.yml .github/workflows/pages.yml`
Expected: `ok`. (If PyYAML is missing: `pip install pyyaml` first; do not add it to requirements.txt.)

- [ ] **Step 5: Commit**

```bash
git add .github/workflows/comp-sheets.yml .github/workflows/education.yml .github/workflows/pages.yml
git commit -m "Run the comp sheets tests in CI and publish the app to Pages"
```

---

## Task 25: README and CLAUDE.md (mechanical)

**Files:** Modify `README.md`, `.claude/CLAUDE.md`

- [ ] **Step 1: README**
  - Live apps intro: `Open any of the three apps` → `Open any of the four apps`; landing line `Landing page with all three` → `Landing page with all four`.
  - Live apps table, new last row:
    `| **Comp Sheets** | [📐 Open](https://khnguyen88.github.io/ddot_doee_swm_guidelines_2026_v1/comp-sheets.html) | Loads a filled template → one computation sheet per Bioretention / Dry Swale / Permeable Pavement BMP (print or live-formula Excel) |`
  - Add a section after `### 4. Education — …` (before `## Tools`):

```markdown
### 5. Comp Sheets — `comp_sheets/comp-sheets.html`

Pick a filled template; every Bioretention, Dry Swale and Permeable Pavement BMP gets a computation sheet: givens, retention (Sv, Rv, the treatment-train cap P/Q/R/U), sizing checks (each rule of the template Sizing Check, plus the official '3.6 Bioretention' 72-hour rule), detention (DOEE adjusted CN) and EISA 438 credit. **Print / Save PDF** gives numbered letter pages (one index page + three per BMP); **Download Excel ZIP** gives one workbook per BMP whose formulas recompute when Excel opens it. The Excel blanks are generated by `python -m workbook.comp_sheets`. The official DOEE / DDOT spreadsheets stay the authoritative compliance source.
```

  - Rebuild section: after `python -m workbook.sample_two_methods …` add `python -m workbook.comp_sheets           # comp sheet Excel blanks`; change the sync comment to `# Sync engines (byte-identical calc/aggregate/parse from summary_calculator to education + comp_sheets)`; `# Rebuild the three webapp dists` → `# Rebuild the four webapp dists` and add `node comp_sheets/build.js`; tests: add `cd comp_sheets         && node --test tests/*.test.mjs && cd ..`.
  - Tools table, new row:
    `| SWM Comp Sheets | Per-BMP computation sheets (print and live-formula Excel) for Bioretention, Dry Swale and Permeable Pavement | [HTML](comp_sheets/comp-sheets.html) | [Pages](https://khnguyen88.github.io/ddot_doee_swm_guidelines_2026_v1/comp-sheets.html) |`

- [ ] **Step 2: `.claude/CLAUDE.md`**
  - `Three offline browser apps + a Python workbook generator + reference docs:` → `Four offline browser apps + a Python workbook generator + reference docs:`
  - Add a bullet after the `education/` bullet:
    ``- `comp_sheets/` — vanilla JS app. Reads filled template → per-BMP computation sheets (print HTML + one live-formula xlsx per BMP) for Bioretention, Dry Swale, Permeable Pavement. Excel blanks generated by `python -m workbook.comp_sheets` into `comp_sheets/blanks/`; cells are named `in_`/`cs_`/`ck_<key>` and must match the comp-model line keys (`comp_sheets/tests/blank-sync.test.mjs`). Build with `node comp_sheets/build.js`.``
  - Engine Sync paragraph: replace `between `summary_calculator/src/` and `education/src/`` with `between `summary_calculator/src/`, `education/src/` and `comp_sheets/src/``.
  - Key distinctions: add a bullet
    ``- **Bioretention 72-hour rule** — official SWMP-BMP Calc '3.6 Bioretention' C68–C73: Ksat ≥ 0.1 ft/d; Enhanced: Sv ≤ SA_bot·Ksat·3; Enhanced w/ Underdrain: d_sump ≤ Ksat·3/0.4. Part of the template Sizing Check (BMP col AV) and the summary deck.``
  - Testing Discipline: `Playwright smoke tests gate the three browser apps.` → `Playwright smoke tests gate the four browser apps.`

- [ ] **Step 3: Commit**

```bash
git add README.md .claude/CLAUDE.md
git commit -m "Document the comp sheets app and the bioretention 72-hour check"
```

---

## Task 26: Rebuild every dist, full regression (mechanical)

- [ ] **Step 1: Regenerate and rebuild**

```bash
python -m workbook && python -m workbook.sample && python -m workbook.sample_trail && python -m workbook.sample_two_methods
python -m workbook.comp_sheets
bash scripts/sync-education-engines.sh
node summary_calculator/build.js && node populator/build.js && node education/build.js && node comp_sheets/build.js
```
Expected: four `Built …` lines; `git status` shows no change to the sample or blank xlsx files (they were committed current in Tasks 3 and 19); the four HTML dists change (summary for the 72-hour block, education/populator/comp for the engine changes).

- [ ] **Step 2: Run everything**

```bash
PYTHONIOENCODING=utf-8 pytest tests/ -q
PYTHONIOENCODING=utf-8 python scripts/validate_formula_shapes.py && python scripts/validate_doee_calc_parity.py
python scripts/dump_reference.py && git diff --exit-code summary_calculator/tests/fixtures/minnesota-ave.reference.json
cd summary_calculator && node --test tests/*.test.mjs && npx playwright test && cd ..
cd populator && node --test tests/*.test.mjs tests/mappings/*.test.mjs && npx playwright test && cd ..
cd education && node --test tests/*.test.mjs && npx playwright test && cd ..
cd comp_sheets && node --test tests/*.test.mjs && npx playwright test && cd ..
git diff --stat summary_calculator/tests/fixtures/
```
Expected: every suite PASS; the last command prints nothing (frozen fixtures untouched).

- [ ] **Step 3: Commit**

```bash
git add summary_calculator/summary-calculator.html populator/summary-populator.html education/education.html comp_sheets/comp-sheets.html
git commit -m "Rebuild the four app bundles with the comp sheets and the 72-hour check"
```

---

## Task 27: Real-Excel recalculation check (controller step, judgement)

Node cannot evaluate Excel formulas, so the controller (the session running this plan, which has the Excel MCP tools) opens filled outputs in desktop Excel and compares each `cs_`/`ck_` value with the model, and the template's own col AV with `avResult`. This is the only check that proves the Excel formulas and the AV cascade copies equal the engine.

**Files:**
- Create: `comp_sheets/tools/export-filled.mjs`

- [ ] **Step 1: Create `comp_sheets/tools/export-filled.mjs`**

```js
#!/usr/bin/env node
// Writes the filled comp-sheet workbooks of every sample to an output folder
// plus expected.json ({ file: { cs_/ck_ name: model value, av: avResult } })
// for the real-Excel recalculation check.
//   node comp_sheets/tools/export-filled.mjs <outDir>
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseWorkbook } from '../src/parse.mjs';
import { buildCompModels } from '../src/comp-model.mjs';
import { fillCompSheet, compFileName } from '../src/fill-xlsx.mjs';
import { KIND_FILE } from '../src/comp-util.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const lib = (f) => readFileSync(join(ROOT, 'populator', 'lib', f), 'utf8');
const XLSX = new Function(lib('sheetjs-bundle.js') + '; return XLSX;')();
globalThis.JSZip = new Function(lib('jszip.min.js') + '; return JSZip;')();

const out = resolve(process.argv[2] || 'comp-sheets-excel-check');
mkdirSync(out, { recursive: true });
const SAMPLES = ['MinnesotaAve', 'Trail', 'TwoMethods'];
const expected = {};
for (const s of SAMPLES) {
  const buf = readFileSync(join(ROOT, `SW_Required_Provided_DOEE_EISA438_SAMPLE_${s}.xlsx`));
  const { models } = buildCompModels(parseWorkbook(XLSX.read(buf, { type: 'buffer', sheetStubs: true })));
  for (const m of models) {
    const blank = readFileSync(join(ROOT, 'comp_sheets', 'blanks', `comp-${KIND_FILE[m.kind]}.xlsx`));
    const file = `${s}__${compFileName(m)}`;
    writeFileSync(join(out, file), new Uint8Array(await (await fillCompSheet(blank, m)).arrayBuffer()));
    const exp = { sample: s, bmp: m.bmpName, av: m.avResult };
    for (const l of m.sections.flatMap(x => x.lines)) {
      if (l.cell === 'cs') exp[`cs_${l.key}`] = l.value;
      if (l.check) exp[`ck_${l.key}`] = l.check;
    }
    expected[file] = exp;
  }
}
writeFileSync(join(out, 'expected.json'), JSON.stringify(expected, null, 1));
console.log(`Wrote ${Object.keys(expected).length} filled workbooks + expected.json to ${out}`);
```

- [ ] **Step 2: Export** (to a scratch folder outside the repo)

Run: `node comp_sheets/tools/export-filled.mjs "$TEMP/comp-sheets-excel-check"`
Expected: `Wrote 19 filled workbooks + expected.json to …` (9 MinnesotaAve + 6 Trail + 4 TwoMethods).

- [ ] **Step 3: Controller — recalculate in Excel and compare** (Excel MCP; the controller does this itself, not a subagent)

For each file in `expected.json`:
1. `file open` (hidden), wait for the load recalculation (the blanks carry `fullCalcOnLoad`).
2. For every `cs_*` / `ck_*` key, `range_read get-values` with `sheet_name` empty and `range_address` = the name.
3. Compare: numbers within `max(1e-6, 1e-9·|expected|)`; Excel `"—"` or `""` equals model `null`; text exact (verdicts `OK`/`NG`/`WARN`/`N/A`, AV text, "Drains within 72 hours", "Yes"/"No").
4. `file close` with `save: false`.

Then open each sample template (`SW_Required_Provided_DOEE_EISA438_SAMPLE_*.xlsx`, hidden, read-only use), read `BMP!A6:A55` and `BMP!AV6:AV55` after recalculation, and check each supported BMP's AV text equals `expected[…].av` (also equals `cs_av`). Close without saving.

Any mismatch is a bug in one of: the Python formula (`workbook/comp_sheets.py`), the JS line, or the JS AV cascade (`comp-checks.mjs`). Fix with a failing node or pytest test first, regenerate (`python -m workbook.comp_sheets`, `node comp_sheets/build.js`), re-export, recheck. Expected end state: zero mismatches over 19 workbooks and 19 AV texts.

- [ ] **Step 4: Commit the tool**

```bash
git add comp_sheets/tools/export-filled.mjs
git commit -m "Add a tool that exports filled comp sheets for an Excel recalculation check"
```

---

## Spec gaps and how this plan resolves them

| # | Gap / contradiction | Resolution |
|---|---|---|
| 1 | Spec says the EISA credit is Rv applied (AS); the template's "Volume Infiltrated in BMPs" credits AT (d_sump·η_gravel·SA_bot) for underdrain rows. | Follow the template (`eisaBmpCredits`, Task 6/16). The summary deck's EISA pages still use AS without the swap — pre-existing, out of scope; noted here. |
| 2 | Ponding depth: official note 0.25–1.5 ft vs template PARAMS minimum 0.5 ft (bio) / 0.167 ft (swale, unused by AV). | Template rule decides AV (`chkPond`, NG); official range shown as `chkPondRange` (WARN only), bioretention only. |
| 3 | PP "Standard" has no PARAMS row, so the template gives it no credit. | Listed as unsupported with the PARAMS warning; the Excel PP formula still carries the official C67 Standard branch (5·Ap/100). |
| 4 | Cleanouts and the swale underdrain fields were not parsed. | Task 6 adds `cleanouts` (bio BE, swale BW) and swale `underdrain`/`udDiameterIn`/`udHeadspace`/`dSump`. |
| 5 | `req()` turns blank required inputs into 0, so "—" could not be shown. | `row.blankLabels` (Task 6); givens print "—" and the Excel input is left empty (Excel reads 0, as the template does). |
| 6 | "Required vs provided" for detention is not defined in template terms. | Shown as BMP storage on the CDA (Sv_CDA) vs post runoff → AdjQ/AdjCN → Yes/No per storm (2-yr, 15-yr), as in DOEE_DETENTION_BMP; no pass/fail verdict. Sv_CDA sums every BMP on the CDA. |
| 7 | Template AV quirk: a blank swale slope gives "⚠ Slope > max". | Reproduced in JS and Excel and explained on the line. |
| 8 | Check vocabulary `OK`/`NG` is too small for ⚠ rules and Standard bio. | `OK`/`NG`/`WARN`/`N/A`, identical in the model and in Excel column E. |
| 9 | Seven sample bio rows fail the new 72-hour rule (Ksat 0 with no HSG, or HSG C 0.2 ft/d). | Task 3 types Ksat 1.0 ft/d in col AB: MinnesotaAve BMP-02-A/06-A/07-A/08-A, TwoMethods BMP-01-BIO-A/02-BIO-B, Trail SW-BR-C. Sv/Rv unchanged. |
| 10 | Old-layout workbooks must be flagged. | `parsed.bmpSchema`; old layouts build with "—" and a warning, `avResult` null (Task 17 proves it on the read-only frozen fixture). |
| 11 | The 72-hour AV text could exceed 8,192 chars if put in a sibling column? | Fits in AV itself (≈7,630 chars); no sibling column. |
| 12 | `.gitignore` ignores any `scripts/` folder; `docs/manual_guidance` and the sample comps PDF are ignored. | New helper lives in `comp_sheets/tools/`; hand values come from the samples, not the ignored PDF. |
| 13 | "Sheet N of M" needs a fixed page count. | Index + exactly three pages per BMP (M = 1 + 3n). |
| 14 | Spec implies reuse of the populator's xlsx-surgical for fill; it cannot open openpyxl-written blanks (inline strings, rels attribute order). | `fill-xlsx` has its own small filler (verified in Excel during planning); populator untouched. |
