"""Impervious Surface Disconnection — credited exactly as DOEE's official sheets do.

SWMP-BMP Calc '3.4 Impervious Surface Discon.' rows 26-29, one row per
disconnection type: C SAp (ft², receiving area), D Rv (ft³):
  D26 D-1 (A/B) = 4*C26/100   D27 D-1 (C/D) = 2*C27/100
  D28 D-2       = 6*C28/100   D29 D-3       = 4*C29/100
(Guidebook §3.4.8 / Table 3-10: 4 / 2 / 6 / 4 CF per 100 SF.) No Sv, no checks.
General Retention '2. BMP Data': G = Disconnection Area, T = MIN(rate·G, R).

Template: CP is SAp, CQ = rate*CP/100 by sub-type; AO adds CQ only on a
Disconnection row with a PARAMS row (ISNUMBER(AP)); the PARAMS_BMP2
multiplier 1.0 gives AQ = AO = CQ; AS = MIN(AQ − AN, CF) + AN as for every
type.
"""
import pytest

from workbook import styles
from workbook.builders import bmp

DISC = "Impervious Surface Disconnection"
SUBS = {"D-1 (A/B)": 4, "D-1 (C/D)": 2, "D-2": 6, "D-3": 4}


def _f(wb, col, r=6):
    return wb["BMP"].cell(row=r, column=col).value


def _dv_for(ws, col_letter):
    for dv in ws.data_validations.dataValidation:
        if any(str(rng).startswith(f"{col_letter}6:") for rng in dv.sqref.ranges):
            return dv
    raise AssertionError(f"no validation on {col_letter}6")


def _eval_cq(sub, cp, d=DISC):
    """Evaluate the CQ formula for one row by hand (it is a plain nested IF)."""
    if d != DISC:
        return ""
    return bmp.DISC_RATE.get(sub, 0) * cp / 100


# ── PARAMS mapping / dropdowns ───────────────────────────────────────────

@pytest.mark.parametrize("sub", list(SUBS))
def test_bmp_param_rows_map_each_sub_type_to_params_bmp2(sub):
    assert bmp.bmp2_entry(DISC, sub) in bmp.BMP_PARAM_ROWS


@pytest.mark.parametrize("row,sub", [(99, "D-1 (A/B)"), (100, "D-1 (C/D)"),
                                     (101, "D-2"), (102, "D-3")])
def test_params_bmp2_multiplier_is_one(wb, row, sub):
    ws = wb["PARAMS"]
    assert (ws[f"A{row}"].value, ws[f"B{row}"].value, ws[f"F{row}"].value) == (DISC, sub, 1.0)


@pytest.mark.parametrize("sub", list(SUBS))
def test_retention_multiplier_looks_up_each_sub_type(wb, sub):
    k = bmp.bmp2_entry(DISC, sub)[2]
    assert f'IF(AND(D6="{DISC}",E6="{sub}"),INDEX(PARAMS_BMP2,{k},6)' in _f(wb, 42)


def test_type_dropdown_lists_disconnection(wb):
    f1 = _dv_for(wb["BMP"], "D").formula1
    names = f1.strip('"').split(",")
    assert names[:8] == ["Permeable Pavement", "Bioretention", "Dry Swale",
                         "Wet Swale", "Planted Trees", "Preserve Trees",
                         "Grass Channel", "Rainwater Harvesting"]
    assert DISC in names
    assert len(f1) <= 255


def test_subtype_dropdown_lists_the_four_disconnection_types(wb):
    f1 = _dv_for(wb["BMP"], "E").formula1
    names = f1.strip('"').split(",")
    for s in SUBS:
        assert s in names
    assert len(f1) <= 255


# ── Rates, CP input, CQ ──────────────────────────────────────────────────

def test_disc_rates_are_swmp_d26_to_d29():
    assert bmp.DISC_RATE == SUBS


def test_cp_is_a_plain_user_input_with_no_default(wb):
    ws = wb["BMP"]
    assert ws["CP4"].value == "Disc SAp receiving area (SF)"
    assert ws["CP5"].value == "USER"
    for r in (6, 30, 55):
        c = ws.cell(row=r, column=94)
        assert c.value is None
        assert str(c.fill.fgColor.rgb).endswith(styles.INP), c.coordinate


@pytest.mark.parametrize("r", [6, 31, 55])
def test_cq_formula(wb, r):
    assert _f(wb, 95, r) == (
        f'=IFERROR(IF(D{r}<>"{DISC}","",'
        f'IF(E{r}="D-1 (A/B)",4,IF(E{r}="D-1 (C/D)",2,IF(E{r}="D-2",6,'
        f'IF(E{r}="D-3",4,0))))*CP{r}/100),"")')


def test_cq_is_auto_styled(wb):
    c = wb["BMP"].cell(row=6, column=95)
    assert str(c.fill.fgColor.rgb).endswith(styles.CALC)


@pytest.mark.parametrize("sub,want", [("D-1 (A/B)", 40), ("D-1 (C/D)", 20),
                                      ("D-2", 60), ("D-3", 40), ("Other", 0)])
def test_cq_values_for_1000_sf(sub, want):
    """Excel: SAp 1000 → '3.4' D26..D29 = 40 / 20 / 60 / 40."""
    assert _eval_cq(sub, 1000) == want


def test_cq_ignores_cp_on_another_type():
    assert _eval_cq("D-2", 1000, d="Bioretention") == ""


# ── AO / AQ / AS ─────────────────────────────────────────────────────────

def test_sv_total_new_type_terms_include_disconnection():
    assert (DISC, "N(CQ{r})") in bmp.NEW_TYPE_SV_TERMS
    assert bmp.NEW_TYPE_SV_TERMS[:2] == [("Grass Channel", "N(CX{r})"),
                                         ("Rainwater Harvesting", "N(CO{r})")]


@pytest.mark.parametrize("r", [6, 31, 55])
def test_sv_total_adds_cq_only_on_a_credited_disconnection_row(wb, r):
    """Gated by ISNUMBER(AP): an unknown sub-type gets AO 0."""
    f = _f(wb, 41, r)
    assert (f'+IF(ISNUMBER(AP{r}),IF(D{r}="Grass Channel",N(CX{r}),'
            f'IF(D{r}="Rainwater Harvesting",N(CO{r}),'
            f'IF(D{r}="{DISC}",N(CQ{r}),0))),0),0)') in f


def test_rv_uncapped_needs_no_disconnection_branch(wb):
    f = _f(wb, 43)
    assert DISC not in f
    assert "AO6*N(AP6)" in f


def test_rv_applied_caps_at_cf(wb):
    assert _f(wb, 45) == (
        '=IFERROR(IF(CF6="",N(AN6),MIN(AQ6-N(AN6),CF6)+N(AN6)),0)')


# ── AV Sizing Check ──────────────────────────────────────────────────────

def test_disconnection_messages():
    assert bmp.DISC_SAP_MISSING_MSG == "✗ Disc SAp missing"
    assert bmp.DISC_SAP_MIN_MSG == "⚠ SAp < 150 SF (Table 3-8)"
    assert bmp.DISC_SOIL_MSG == "⚠ D-1 soil ≠ CDA HSG"
    assert bmp.DISC_ROOF_MSG.startswith("⚠ ") and "1,000 SF" in bmp.DISC_ROOF_MSG
    assert "roof" in bmp.DISC_ROOF_MSG.lower() and "Table 3-8" in bmp.DISC_ROOF_MSG


def test_disconnection_shares_the_branch_of_types_without_params_sizing_rules():
    assert DISC in bmp.NO_SIZING_PARAMS_TYPES
    rules = [(m, s) for t, _c, m, s in bmp.NO_SIZING_PARAMS_RULES if t == DISC]
    assert rules == [(bmp.DISC_SAP_MISSING_MSG, "fail"),
                     (bmp.DISC_SAP_MIN_MSG, "warn"),
                     (bmp.DISC_SOIL_MSG, "warn"),
                     (bmp.DISC_ROOF_MSG, "warn")]


def _cda_sum(r, col, crit):
    return (f"SUMIFS('CDA_Proposed'!$E$4:$E$103,'CDA_Proposed'!$A$4:$A$103,C{r},"
            f"'CDA_Proposed'!${col}$4:${col}$103,{crit})")


def test_disconnection_rule_conditions():
    cond = {m: c(6) for t, c, m, _s in bmp.NO_SIZING_PARAMS_RULES if t == DISC}
    assert cond[bmp.DISC_SAP_MISSING_MSG] == "NOT(ISNUMBER(CP6))"
    assert cond[bmp.DISC_SAP_MIN_MSG] == "AND(ISNUMBER(CP6),CP6<150)"
    # Dominant HSG = the most conservative present (D > C > B > A), as
    # _cda_dominant_hsg_formula picks it: a C or D soil in the CDA makes it
    # C/D; otherwise any A or B soil makes it A/B.
    cd = "SUM(" + _cda_sum(6, "D", '{"C","D"}') + ")"
    ab = "SUM(" + _cda_sum(6, "D", '{"A","B"}') + ")"
    assert cond[bmp.DISC_SOIL_MSG] == (
        f'IF({cd}>0,E6="D-1 (A/B)",AND(E6="D-1 (C/D)",{ab}>0))')
    assert cond[bmp.DISC_ROOF_MSG] == _cda_sum(6, "C", '"Impervious*"') + ">1000"


def _soil_warns(sub, hsgs):
    """Python mirror of the soil rule; hsgs = set of HSGs in the CDA."""
    cd = bool(hsgs & {"C", "D"})
    ab = bool(hsgs & {"A", "B"})
    return (sub == "D-1 (A/B)") if cd else (sub == "D-1 (C/D)" and ab)


@pytest.mark.parametrize("sub,hsgs,want", [
    ("D-1 (A/B)", {"B"}, False), ("D-1 (A/B)", {"A", "C"}, True),
    ("D-1 (A/B)", {"D"}, True), ("D-1 (C/D)", {"C"}, False),
    ("D-1 (C/D)", {"B"}, True), ("D-1 (C/D)", {"A", "D"}, False),
    ("D-1 (C/D)", set(), False), ("D-1 (A/B)", set(), False),
    ("D-2", {"A"}, False), ("D-3", {"D"}, False),
])
def test_soil_rule_matches_the_dominant_hsg(sub, hsgs, want):
    dominant = next((h for h in "DCBA" if h in hsgs), "")
    expect = ((sub == "D-1 (A/B)" and dominant in "CD" and dominant != "")
              or (sub == "D-1 (C/D)" and dominant in "AB" and dominant != ""))
    assert _soil_warns(sub, hsgs) == expect == want


def test_disconnection_branch_order(wb):
    """✗ missing SAp, shared CDA, then ⚠ SAp / soil / roof, else "—"."""
    f = _f(wb, 48)
    i_missing = f.index(bmp.DISC_SAP_MISSING_MSG)
    i_shared = f.index(bmp.SHARED_CDA_MSG, f.index("IF(OR(D6=\"Wet Swale\""))
    i_min = f.index(bmp.DISC_SAP_MIN_MSG)
    i_soil = f.index(bmp.DISC_SOIL_MSG)
    i_roof = f.index(bmp.DISC_ROOF_MSG)
    assert i_missing < i_shared < i_min < i_soil < i_roof
    assert f'IF(AND(D6="{DISC}",IFERROR(NOT(ISNUMBER(CP6)),FALSE)),"{bmp.DISC_SAP_MISSING_MSG}",' in f


def test_other_types_in_the_branch_are_unchanged(wb):
    """Wet Swale has no rule; GC and RWH keep their one rule each."""
    by_type = {}
    for t, _c, m, s in bmp.NO_SIZING_PARAMS_RULES:
        by_type.setdefault(t, []).append((m, s))
    assert "Wet Swale" not in by_type
    assert by_type["Grass Channel"] == [(bmp.GC_CDA_MSG, "warn")]
    assert by_type["Rainwater Harvesting"] == [(bmp.RWH_SV_MISSING_MSG, "fail")]


# ── Template MEP mirror ──────────────────────────────────────────────────

def test_mep_max_other_sv_adds_disconnection_sv(wb):
    from workbook.builders import correct_mep_summary as mep
    assert (DISC, "AO") in mep.OTHER_SV_TYPES
    f = wb["CORRECT_MEP_SUMMARY"].cell(row=12, column=35).value
    assert f"'BMP'!$D$6:$D$55,\"{DISC}\")" in f
