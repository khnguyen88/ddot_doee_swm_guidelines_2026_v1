"""Green Roof — credited exactly as DOEE's official sheets do.

SWMP-BMP Calc '3.2 Green Roof' input block rows 28-37:
  C29 SA (ft², total green roof area)   C30 d (in, "Minimum of 3 inches")
  C31 ŋ1 ("If unknown, enter 0.10 as a baseline default.")
  C32 DL (in, "If drainage and media layers are combined, enter 0.")
  C33 ŋ2 ("If unknown, enter 0.0 as a baseline default.")
  C34 Irrigation ("Irrigated" / "Non-irrigated")
  C35 Sv = IF(C34="Irrigated", C29*((C30*C31)+(C32*C33))/12*0.5,
           IF(C34="Non-Irrigated", C29*((C30*C31)+(C32*C33))/12, ...))
  C36 Rv = C35. No sizing check on the sheet.
(Guidebook §3.2.4 Eq. 3.1; §3.2.8 Rv = Sv.) General Retention '2. BMP Data':
F "Green Roof", T = MIN(1·S, R).

Template: CI SA, CJ d, CK ŋ1 (default 0.1), CL DL (blank = 0), CM ŋ2
(default 0), CN Sv by Eq. 3.1 with the 0.5 irrigation factor on "Intensive
Irrigated". AO adds CN only on a Green Roof row with a PARAMS row
(ISNUMBER(AP)); the PARAMS_BMP2 multiplier 1.0 gives AQ = AO = CN; AS =
MIN(AQ − AN, CF) + AN as for every type.
"""
import pytest

from workbook import styles
from workbook.builders import bmp

GR = "Green Roof"
SUBS = ["Extensive", "Intensive", "Intensive Irrigated"]


def _f(wb, col, r=6):
    return wb["BMP"].cell(row=r, column=col).value


def _dv_for(ws, col_letter):
    for dv in ws.data_validations.dataValidation:
        if any(str(rng).startswith(f"{col_letter}6:") for rng in dv.sqref.ranges):
            return dv
    raise AssertionError(f"no validation on {col_letter}6")


def _eval_cn(sub, sa, d, eta1=0.1, dl=None, eta2=0.0, t=GR):
    """Evaluate the CN formula by hand (N() turns a blank DL / ŋ2 into 0)."""
    if t != GR:
        return ""
    f = bmp.GR_IRRIGATED_FACTOR if sub == "Intensive Irrigated" else 1
    return sa * ((d * eta1) + ((dl or 0) * (eta2 or 0))) / 12 * f


# ── PARAMS mapping / dropdowns ───────────────────────────────────────────

@pytest.mark.parametrize("sub", SUBS)
def test_bmp_param_rows_map_each_sub_type_to_params_bmp2(sub):
    assert bmp.bmp2_entry(GR, sub) in bmp.BMP_PARAM_ROWS


@pytest.mark.parametrize("row,sub", [(95, "Extensive"), (96, "Intensive"),
                                     (97, "Intensive Irrigated")])
def test_params_bmp2_multiplier_is_one(wb, row, sub):
    ws = wb["PARAMS"]
    assert (ws[f"A{row}"].value, ws[f"B{row}"].value, ws[f"F{row}"].value) == (GR, sub, 1.0)


@pytest.mark.parametrize("sub", SUBS)
def test_retention_multiplier_looks_up_each_sub_type(wb, sub):
    k = bmp.bmp2_entry(GR, sub)[2]
    assert f'IF(AND(D6="{GR}",E6="{sub}"),INDEX(PARAMS_BMP2,{k},6)' in _f(wb, 42)


def test_type_dropdown_lists_green_roof_after_the_existing_types(wb):
    f1 = _dv_for(wb["BMP"], "D").formula1
    names = f1.strip('"').split(",")
    assert names[:9] == ["Permeable Pavement", "Bioretention", "Dry Swale",
                         "Wet Swale", "Planted Trees", "Preserve Trees",
                         "Grass Channel", "Rainwater Harvesting",
                         "Impervious Surface Disconnection"]
    assert GR in names
    assert len(f1) <= 255


def test_subtype_dropdown_lists_the_three_green_roof_sub_types(wb):
    f1 = _dv_for(wb["BMP"], "E").formula1
    names = f1.strip('"').split(",")
    for s in SUBS:
        assert s in names
    assert len(f1) <= 255


# ── Constants (SWMP-BMP Calc '3.2 Green Roof') ───────────────────────────

def test_constants_cite_the_official_sheet():
    assert bmp.GR_ETA1_DEFAULT == 0.10      # E31
    assert bmp.GR_ETA2_DEFAULT == 0.0       # E33
    assert bmp.GR_IRRIGATED_FACTOR == 0.5   # C35
    assert bmp.GR_MIN_MEDIA_IN == 3         # E30
    assert bmp.GR_IRRIGATED_SUBTYPE == "Intensive Irrigated"


# ── CI..CN inputs and formulas ───────────────────────────────────────────

@pytest.mark.parametrize("col", [87, 88, 90])   # CI SA, CJ d, CL DL
def test_plain_inputs_have_no_default(wb, col):
    for r in (6, 30, 55):
        c = wb["BMP"].cell(row=r, column=col)
        assert c.value is None, c.coordinate
        assert str(c.fill.fgColor.rgb).endswith(styles.INP), c.coordinate


@pytest.mark.parametrize("r", [6, 31, 55])
def test_mwr_defaults_are_overridable_formulas(wb, r):
    assert _f(wb, 89, r) == f'=IF(D{r}="{GR}",0.1,"")'
    assert _f(wb, 91, r) == f'=IF(D{r}="{GR}",0,"")'
    for col in (89, 91):
        c = wb["BMP"].cell(row=r, column=col)
        assert str(c.fill.fgColor.rgb).endswith(styles.INP), c.coordinate


@pytest.mark.parametrize("r", [6, 31, 55])
def test_cn_formula(wb, r):
    assert _f(wb, 92, r) == (
        f'=IFERROR(IF(D{r}<>"{GR}","",'
        f'CI{r}*((CJ{r}*CK{r})+(N(CL{r})*N(CM{r})))/12'
        f'*IF(E{r}="Intensive Irrigated",0.5,1)),"")')


def test_cn_is_auto_styled(wb):
    c = wb["BMP"].cell(row=6, column=92)
    assert str(c.fill.fgColor.rgb).endswith(styles.CALC)


@pytest.mark.parametrize("sub,want", [("Extensive", 1000 * 0.4 / 12),
                                      ("Intensive", 1000 * 0.4 / 12),
                                      ("Intensive Irrigated", 1000 * 0.4 / 12 * 0.5)])
def test_cn_values_match_excel(sub, want):
    """Excel '3.2': SA 1000, d 4, ŋ1 0.1, DL 0 → 33.33 non-irrigated, 16.67 irrigated."""
    assert _eval_cn(sub, 1000, 4, dl=0) == pytest.approx(want)
    assert round(_eval_cn(sub, 1000, 4, dl=0), 2) in (33.33, 16.67)


def test_cn_blank_dl_is_zero_and_eta_override():
    assert _eval_cn("Extensive", 1000, 4, dl=None) == pytest.approx(33.3333, abs=1e-3)
    # DL 1 in, ŋ2 0.15, ŋ1 0.2: 1000·(4·0.2 + 1·0.15)/12 = 79.17
    assert _eval_cn("Intensive", 1000, 4, eta1=0.2, dl=1, eta2=0.15) == pytest.approx(79.1667, abs=1e-3)


def test_cn_ignores_inputs_on_another_type():
    assert _eval_cn("Extensive", 1000, 4, t="Bioretention") == ""


# ── AO / AQ / AS ─────────────────────────────────────────────────────────

def test_sv_total_new_type_terms_include_green_roof():
    assert (GR, "N(CN{r})") in bmp.NEW_TYPE_SV_TERMS
    assert bmp.NEW_TYPE_SV_TERMS[:3] == [("Grass Channel", "N(CX{r})"),
                                         ("Rainwater Harvesting", "N(CO{r})"),
                                         (bmp.DISC_TYPE, "N(CQ{r})")]


@pytest.mark.parametrize("r", [6, 31, 55])
def test_sv_total_adds_cn_only_on_a_credited_green_roof_row(wb, r):
    """Gated by ISNUMBER(AP): an unknown sub-type gets AO 0."""
    f = _f(wb, 41, r)
    assert (f'IF(D{r}="{bmp.DISC_TYPE}",N(CQ{r}),'
            f'IF(D{r}="{GR}",N(CN{r}),') in f
    assert f'+IF(ISNUMBER(AP{r}),IF(D{r}="Grass Channel"' in f


def test_rv_uncapped_needs_no_green_roof_branch(wb):
    f = _f(wb, 43)
    assert GR not in f
    assert "AO6*N(AP6)" in f


def test_rv_applied_caps_at_cf(wb):
    assert _f(wb, 45) == (
        '=IFERROR(IF(CF6="",N(AN6),MIN(AQ6-N(AN6),CF6)+N(AN6)),0)')


# ── AV Sizing Check (Type Check helpers CY / CZ) ─────────────────────────

def test_green_roof_messages():
    assert bmp.GR_SA_MISSING_MSG == "✗ GR SA missing"
    assert bmp.GR_D_MISSING_MSG == "✗ GR media d missing"
    assert bmp.GR_D_MIN_MSG == "✗ GR media d < 3 in (Eq. 3.1)"
    assert bmp.GR_CDA_RATIO_MSG == "⚠ CDA impervious > GR SA (1:1, §3.2.1)"
    assert bmp.GR_ETA1_TEXT_MSG == "✗ GR ŋ1 not a number"
    assert bmp.GR_ETA2_TEXT_MSG == "✗ GR ŋ2 not a number"
    assert bmp.GR_ETA1_ZERO_MSG == "⚠ GR ŋ1 = 0: DOEE baseline is 0.10"
    assert bmp.NO_BMP_COVER_MSG == "⚠ No BMP land cover in CDA"
    assert bmp.FOOTPRINT_MSG_FMT == "⚠ CDA BMP area ≠ {sa}"
    assert bmp.GR_FOOTPRINT_MSG == "⚠ CDA BMP area ≠ GR SA"


def test_green_roof_shares_the_branch_of_types_without_params_sizing_rules():
    assert GR in bmp.NO_SIZING_PARAMS_TYPES
    rules = [(m, s) for t, _c, m, s in bmp.NO_SIZING_PARAMS_RULES if t == GR]
    assert rules == [(bmp.GR_SA_MISSING_MSG, "fail"),
                     (bmp.GR_D_MISSING_MSG, "fail"),
                     (bmp.GR_D_MIN_MSG, "fail"),
                     (bmp.GR_ETA1_TEXT_MSG, "fail"),
                     (bmp.GR_ETA2_TEXT_MSG, "fail"),
                     (bmp.GR_CDA_RATIO_MSG, "warn"),
                     (bmp.NO_BMP_COVER_MSG, "warn"),
                     (bmp.GR_FOOTPRINT_MSG, "warn"),
                     (bmp.GR_ETA1_ZERO_MSG, "warn")]


def _cda_sum(r, col, crit):
    return (f"SUMIFS('CDA_Proposed'!$E$4:$E$103,'CDA_Proposed'!$A$4:$A$103,C{r},"
            f"'CDA_Proposed'!${col}$4:${col}$103,{crit})")


def _bmp_area(r):
    return (f"SUMIFS('CDA_Proposed'!$E$4:$E$103,'CDA_Proposed'!$C$4:$C$103,\"BMP\","
            f"'CDA_Proposed'!$B$4:$B$103,B{r},'CDA_Proposed'!$A$4:$A$103,C{r})")


def test_green_roof_rule_conditions():
    cond = {m: c(6) for t, c, m, _s in bmp.NO_SIZING_PARAMS_RULES if t == GR}
    assert cond[bmp.GR_SA_MISSING_MSG] == "NOT(ISNUMBER(CI6))"
    assert cond[bmp.GR_D_MISSING_MSG] == "NOT(ISNUMBER(CJ6))"
    assert cond[bmp.GR_D_MIN_MSG] == "AND(ISNUMBER(CJ6),CJ6<3)"
    assert cond[bmp.GR_CDA_RATIO_MSG] == (
        "AND(ISNUMBER(CI6)," + _cda_sum(6, "C", '"Impervious*"') + ">CI6)")
    # Text in ŋ1 / ŋ2 (a blank cell is <>"" FALSE: it reads 0, not text).
    assert cond[bmp.GR_ETA1_TEXT_MSG] == 'AND(CK6<>"",NOT(ISNUMBER(CK6)))'
    assert cond[bmp.GR_ETA2_TEXT_MSG] == 'AND(CM6<>"",NOT(ISNUMBER(CM6)))'
    # ŋ1 a number ≤ 0, or cleared (blank reads 0 in CN).
    assert cond[bmp.GR_ETA1_ZERO_MSG] == "AND(OR(ISNUMBER(CK6),ISBLANK(CK6)),N(CK6)<=0)"
    assert cond[bmp.NO_BMP_COVER_MSG] == _bmp_area(6) + "=0"
    assert cond[bmp.GR_FOOTPRINT_MSG] == (
        "AND(ISNUMBER(CI6),ABS(" + _bmp_area(6) + "-CI6)>1)")


def test_green_roof_footprint_messages_match_the_bio_swale_ones(wb):
    """The footprint check reuses the bioretention / dry swale convention."""
    av = _f(wb, 48)
    assert f'"{bmp.NO_BMP_COVER_MSG}"' in av
    assert f'"{bmp.FOOTPRINT_MSG_FMT.format(sa="SA top")}"' in av
    assert "ABS(" + _bmp_area(6) + "-N6)>1" in av


def test_green_roof_type_checks(wb):
    """✗ SA / d missing, d < 3 in CY; ⚠ 1:1, BMP cover, footprint in CZ."""
    cy, cz = _f(wb, 103), _f(wb, 104)
    assert (f'IF(D6="{GR}",IF(IFERROR(NOT(ISNUMBER(CI6)),FALSE),'
            f'"{bmp.GR_SA_MISSING_MSG}",') in cy
    assert cy.index(bmp.GR_SA_MISSING_MSG) < cy.index(bmp.GR_D_MISSING_MSG) < cy.index(bmp.GR_D_MIN_MSG)
    i_ratio = cz.index(bmp.GR_CDA_RATIO_MSG)
    i_cover = cz.index(bmp.NO_BMP_COVER_MSG)
    i_foot = cz.index(bmp.GR_FOOTPRINT_MSG)
    assert i_ratio < i_cover < i_foot < cz.index(bmp.GR_ETA1_ZERO_MSG)
    assert cy.index(bmp.GR_D_MIN_MSG) < cy.index(bmp.GR_ETA1_TEXT_MSG) < cy.index(bmp.GR_ETA2_TEXT_MSG)
    assert cy.count(f'D6="{GR}"') == 1 and cz.count(f'D6="{GR}"') == 1


def test_earlier_types_rules_are_unchanged():
    by_type = {}
    for t, _c, m, s in bmp.NO_SIZING_PARAMS_RULES:
        by_type.setdefault(t, []).append((m, s))
    assert "Wet Swale" not in by_type
    assert by_type["Grass Channel"] == [(bmp.GC_SV_MISSING_MSG, "fail"), (bmp.GC_CDA_MSG, "warn")]
    assert by_type["Rainwater Harvesting"] == [(bmp.RWH_SV_MISSING_MSG, "fail")]
    assert [m for m, _s in by_type[bmp.DISC_TYPE]] == [
        bmp.DISC_SAP_MISSING_MSG, bmp.DISC_SAP_MIN_MSG, bmp.DISC_SOIL_MSG, bmp.DISC_ROOF_MSG]
    assert bmp.NO_SIZING_PARAMS_TYPES[:4] == ("Wet Swale", "Grass Channel",
                                              "Rainwater Harvesting", bmp.DISC_TYPE)


# ── Template MEP mirror ──────────────────────────────────────────────────

def test_mep_max_other_sv_adds_green_roof_sv(wb):
    from workbook.builders import correct_mep_summary as mep
    assert (GR, "AO") in mep.OTHER_SV_TYPES
    f = wb["CORRECT_MEP_SUMMARY"].cell(row=12, column=35).value
    assert f"'BMP'!$D$6:$D$55,\"{GR}\")" in f


# ── Shared footprint rules (bioretention / dry swale convention) ─────────

def test_footprint_rules_helper():
    rules = bmp.footprint_rules("X", "CI", "GR SA")
    assert [(t, m, sev) for t, _c, m, sev in rules] == [
        ("X", bmp.NO_BMP_COVER_MSG, "warn"), ("X", "⚠ CDA BMP area ≠ GR SA", "warn")]
    assert rules[0][1](6) == _bmp_area(6) + "=0"
    assert rules[1][1](6) == "AND(ISNUMBER(CI6),ABS(" + _bmp_area(6) + "-CI6)>1)"
    gr = [x for x in bmp.NO_SIZING_PARAMS_RULES if x[0] == GR and x[2] in
          (bmp.NO_BMP_COVER_MSG, bmp.GR_FOOTPRINT_MSG)]
    assert [(m, c(9)) for _t, c, m, _s in gr] == [
        (m, c(9)) for _t, c, m, _s in bmp.footprint_rules(GR, "CI", "GR SA")]
