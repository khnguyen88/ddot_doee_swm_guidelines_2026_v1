"""Rainwater Harvesting — credited exactly as DOEE's official sheets do.

The SWMP-BMP Calc '3.3 Rainwater Harvesting' sheet has no inputs: the Sv
comes from DOEE's separate Rainwater Harvesting calculator (v3.1), sheet
'Storage Volume Results (in ft3)' row 20 "Daily Average Available Storage
Volume, Sv (cubic feet)", one column per cistern size. Guidebook §3.3.4:
enter that Sv in General Retention '2. BMP Data' S; F = "Rainwater
Harvesting" ('BMP Types' factor 1), so T = MIN(1·S, R).

Template: CO is the RWH calculator's Sv; AO adds it only on a Rainwater
Harvesting row with a PARAMS row (ISNUMBER(AP)); AQ = AO·AP = CO (PARAMS_BMP2
multiplier 1.0); AS = MIN(AQ − AN, CF) + AN as for every type.
"""
import pytest

from workbook import styles
from workbook.builders import bmp

RWH = "Rainwater Harvesting"


def _f(wb, col, r=6):
    return wb["BMP"].cell(row=r, column=col).value


def _dv_for(ws, col_letter):
    for dv in ws.data_validations.dataValidation:
        if any(str(rng).startswith(f"{col_letter}6:") for rng in dv.sqref.ranges):
            return dv
    raise AssertionError(f"no validation on {col_letter}6")


# ── PARAMS mapping / dropdown ────────────────────────────────────────────

def test_bmp_param_rows_map_rwh_to_params_bmp2():
    assert bmp.bmp2_entry(RWH, "—") in bmp.BMP_PARAM_ROWS


def test_params_bmp2_rwh_multiplier_is_one(wb):
    ws = wb["PARAMS"]
    assert (ws["A98"].value, ws["B98"].value, ws["F98"].value) == (RWH, "—", 1.0)


def test_retention_multiplier_looks_up_the_rwh_row(wb):
    k = bmp.bmp2_entry(RWH, "—")[2]
    assert f'IF(AND(D6="{RWH}",E6="—"),INDEX(PARAMS_BMP2,{k},6)' in _f(wb, 42)


def test_type_dropdown_lists_rwh_after_the_existing_types(wb):
    f1 = _dv_for(wb["BMP"], "D").formula1
    names = f1.strip('"').split(",")
    assert names[:7] == ["Permeable Pavement", "Bioretention", "Dry Swale",
                         "Wet Swale", "Planted Trees", "Preserve Trees",
                         "Grass Channel"]
    assert RWH in names
    assert len(f1) <= 255


# ── CO input, AO / AQ / AS ───────────────────────────────────────────────

def test_co_is_a_plain_user_input_with_no_default(wb):
    ws = wb["BMP"]
    assert ws["CO4"].value == "RWH Sv (CF)"
    assert ws["CO5"].value == "USER"
    for r in (6, 30, 55):
        c = ws.cell(row=r, column=93)
        assert c.value is None
        assert str(c.fill.fgColor.rgb).endswith(styles.INP), c.coordinate


def test_sv_total_new_type_terms_include_rwh():
    assert (RWH, "N(CO{r})") in bmp.NEW_TYPE_SV_TERMS
    assert bmp.NEW_TYPE_SV_TERMS[0] == ("Grass Channel", "N(CX{r})")


@pytest.mark.parametrize("r", [6, 31, 55])
def test_sv_total_adds_co_only_on_a_credited_rwh_row(wb, r):
    f = _f(wb, 41, r)
    assert (f'+IF(ISNUMBER(AP{r}),IF(D{r}="Grass Channel",N(CX{r}),'
            f'IF(D{r}="{RWH}",N(CO{r}),') in f


def test_rv_uncapped_needs_no_rwh_branch(wb):
    f = _f(wb, 43)
    assert RWH not in f
    assert "AO6*N(AP6)" in f


# ── AV Sizing Check ──────────────────────────────────────────────────────

def test_rwh_sv_missing_message():
    assert bmp.RWH_SV_MISSING_MSG == "✗ RWH Sv missing (DOEE RWH calculator)"


def test_rwh_shares_the_branch_of_types_without_params_sizing_rules():
    assert RWH in bmp.NO_SIZING_PARAMS_TYPES
    assert any(t == RWH and m == bmp.RWH_SV_MISSING_MSG
               for t, _c, m, _s in bmp.NO_SIZING_PARAMS_RULES)


def test_every_rule_type_is_a_no_sizing_params_type():
    assert {t for t, _c, _m, _s in bmp.NO_SIZING_PARAMS_RULES} <= set(bmp.NO_SIZING_PARAMS_TYPES)


def test_every_rule_has_an_explicit_severity_matching_its_message():
    """(type, cond, msg, severity): "fail" rules read ✗, "warn" rules ⚠."""
    sev = {(t, m): s for t, _c, m, s in bmp.NO_SIZING_PARAMS_RULES}
    assert sev[("Grass Channel", bmp.GC_CDA_MSG)] == "warn"
    assert sev[(RWH, bmp.RWH_SV_MISSING_MSG)] == "fail"
    for _t, _c, m, s in bmp.NO_SIZING_PARAMS_RULES:
        assert m[0] == {"fail": "✗", "warn": "⚠"}[s], m


def test_rule_severity_mismatch_is_rejected():
    with pytest.raises(AssertionError):
        bmp._check_rules([("Grass Channel", lambda r: "TRUE", "⚠ x", "fail")])
    with pytest.raises(AssertionError):
        bmp._check_rules([("Grass Channel", lambda r: "TRUE", "✗ x", "warn")])
    with pytest.raises(AssertionError):
        bmp._check_rules([("Bioretention", lambda r: "TRUE", "⚠ x", "warn")])
    bmp._check_rules(bmp.NO_SIZING_PARAMS_RULES)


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


AV_MAX_NESTING = 40   # Excel allows 64 nested levels; keep a margin


@pytest.mark.parametrize("r", [6, 55])
def test_sizing_check_nesting_depth_is_bounded(wb, r):
    assert _max_paren_depth(_f(wb, 48, r)) <= AV_MAX_NESTING


def test_rwh_branch_sv_missing_first_then_shared_cda_then_dash(wb):
    """✗ rules come before the shared-CDA warning; ⚠ rules after it. Each
    rule's condition is wrapped in IFERROR(...,FALSE)."""
    f = _f(wb, 48)
    shared = bmp.shared_cda_condition(6)
    types = ",".join(f'D6="{t}"' for t in bmp.NO_SIZING_PARAMS_TYPES)
    want = (
        f'IF(OR({types}),'
        f'IF(AND(D6="{RWH}",IFERROR(NOT(ISNUMBER(CO6)),FALSE)),"{bmp.RWH_SV_MISSING_MSG}",'
    )
    assert want in f
    tail = (
        f'IF({shared},"{bmp.SHARED_CDA_MSG}",'
        f'IF(AND(D6="Grass Channel",IFERROR({bmp._cda_total(6)}>108900,FALSE)),'
        f'"{bmp.GC_CDA_MSG}",'
    )
    assert tail in f
    assert f.index(want) < f.index(tail)


# ── Template MEP mirror ──────────────────────────────────────────────────

def test_mep_max_other_sv_adds_rwh_sv(wb):
    from workbook.builders import correct_mep_summary as mep
    assert (RWH, "AO") in mep.OTHER_SV_TYPES
    f = wb["CORRECT_MEP_SUMMARY"].cell(row=12, column=35).value
    assert f"'BMP'!$D$6:$D$55,\"{RWH}\")" in f
