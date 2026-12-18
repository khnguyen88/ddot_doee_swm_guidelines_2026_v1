"""Type Check helper columns CY / CZ for the BMP types with no
PARAMS_BMPSizingRules checks (NO_SIZING_PARAMS_TYPES).

CY "Type Check ✗" = the row type's first failing "fail" rule message, else "";
CZ "Type Check ⚠" = its first failing "warn" rule message, else "". Each
branches on the BMP Type once. The Sizing Check (AV) shared branch is then a
fixed size: CY, then the shared-CDA warning, then CZ, else "—".
"""
import pytest

from workbook import styles
from workbook.builders import bmp

CY, CZ, AV = 103, 104, 48


def _f(wb, col, r=6):
    return wb["BMP"].cell(row=r, column=col).value


def _max_paren_depth(f):
    depth = best = 0
    in_str = False
    for ch in f:
        if ch == '"':
            in_str = not in_str
        elif not in_str and ch == "(":
            depth += 1
            best = max(best, depth)
        elif not in_str and ch == ")":
            depth -= 1
    assert depth == 0
    return best


def _chain(r, rules):
    out = '""'
    for _t, cond, msg, _s in reversed(rules):
        out = f'IF(IFERROR({cond(r)},FALSE),"{msg}",{out})'
    return out


def _expected(r, severity):
    out = '""'
    for t in reversed(bmp.NO_SIZING_PARAMS_TYPES):
        rules = [x for x in bmp.NO_SIZING_PARAMS_RULES if x[0] == t and x[3] == severity]
        if rules:
            out = f'IF(D{r}="{t}",{_chain(r, rules)},{out})'
    return f'=IFERROR({out},"")'


# ── Layout ───────────────────────────────────────────────────────────────

def test_bmp_sheet_is_104_columns(wb):
    assert bmp.N_COLS == 104
    ws = wb["BMP"]
    assert ws.max_column == 104
    assert (ws["CY4"].value, ws["CZ4"].value) == ("Type Check ✗", "Type Check ⚠")
    assert (ws["CY5"].value, ws["CZ5"].value) == ("AUTO", "AUTO")
    assert (103, 104, "Type Checks (Sizing Check helpers)") in bmp.ZONE_BANNERS
    assert "Type Check" in ws.cell(3, 103).value
    for r in (3, 4, 5, 6, 55):
        assert ws.cell(r, 104).border.right.style == "medium"


@pytest.mark.parametrize("r", [6, 55])
def test_helper_cells_are_auto_styled(wb, r):
    for c in (CY, CZ):
        cell = wb["BMP"].cell(row=r, column=c)
        assert str(cell.fill.fgColor.rgb).endswith(styles.CALC), cell.coordinate


# ── Formulas ─────────────────────────────────────────────────────────────

@pytest.mark.parametrize("r", [6, 31, 55])
def test_cy_is_the_first_fail_rule_by_type(wb, r):
    assert _f(wb, CY, r) == _expected(r, "fail")


@pytest.mark.parametrize("r", [6, 31, 55])
def test_cz_is_the_first_warn_rule_by_type(wb, r):
    assert _f(wb, CZ, r) == _expected(r, "warn")


def test_each_type_is_branched_once(wb):
    for col in (CY, CZ):
        f = _f(wb, col)
        for t in bmp.NO_SIZING_PARAMS_TYPES:
            assert f.count(f'D6="{t}"') <= 1, (col, t)


def test_cy_holds_the_fail_rules_and_cz_the_warn_rules(wb):
    cy, cz = _f(wb, CY), _f(wb, CZ)
    for t, _c, m, s in bmp.NO_SIZING_PARAMS_RULES:
        assert (f'"{m}"' in cy) == (s == "fail"), m
        assert (f'"{m}"' in cz) == (s == "warn"), m


@pytest.mark.parametrize("r", [6, 55])
def test_av_shared_branch_is_fixed_size(wb, r):
    """✗ (CY) → shared CDA → ⚠ (CZ) → "—"; the shared branch ends in "—"
    and is followed by the "—" for every other type."""
    types = ",".join(f'D{r}="{t}"' for t in bmp.NO_SIZING_PARAMS_TYPES)
    shared = bmp.shared_cda_condition(r)
    want = (f'IF(OR({types}),IF(CY{r}<>"",CY{r},'
            f'IF({shared},"{bmp.SHARED_CDA_MSG}",IF(CZ{r}<>"",CZ{r},"—"))),"—")')
    f = _f(wb, AV, r)
    assert want in f
    assert f.endswith(want + "))))),\"—\")")
    for _t, _c, m, _s in bmp.NO_SIZING_PARAMS_RULES:
        assert m not in f, m


# ── Size limits ──────────────────────────────────────────────────────────

TYPE_CHAIN_SHARE = 1500   # characters per type, per helper column
LENGTH_CAP = 8192 - 1000
MAX_NESTING = 40


@pytest.mark.parametrize("t", bmp.NO_SIZING_PARAMS_TYPES)
@pytest.mark.parametrize("severity", ["fail", "warn"])
def test_each_type_chain_stays_under_its_share(t, severity):
    rules = [x for x in bmp.NO_SIZING_PARAMS_RULES if x[0] == t and x[3] == severity]
    assert len(_chain(bmp.BMP_LAST, rules)) <= TYPE_CHAIN_SHARE


@pytest.mark.parametrize("col", [CY, CZ, AV])
@pytest.mark.parametrize("r", [6, 55])
def test_helper_and_sizing_check_fit_length_and_nesting(wb, col, r):
    f = _f(wb, col, r)
    assert len(f) <= LENGTH_CAP, (col, r, len(f))
    assert _max_paren_depth(f) <= MAX_NESTING, (col, r)
