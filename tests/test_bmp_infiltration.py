"""Infiltration — credited exactly as DOEE's official sheets do.

SWMP-BMP Calc '3.8 Infiltration' input block rows 39-51:
  C40 SA (ft²)   C41 ηr ("Typically 0.40")   C42 d (ft)
  C43 Ksat (ft/day, E43 "Must exceed 0.1 ft/day")
  C44 tf = 0.083 d   C45 td = 3 d   C46 Type: (blank) / "Trench" / "Basin"
  C47 dmax = IF(C46="Basin", C43*C45, C43*C45/C41)
  C48 = IF(C42<=C47, "Within range", "Out of Range")
  C49 Sv = IF(C46="Basin", C40*(C42+(C43*C44)), C40*((C41*C42)+(C43*C44)))
  C50 Rv = C49.
(Guidebook §3.8.4 Eqs. 3.11-3.16; §3.8.8 Rv = Sv.) General Retention
'2. BMP Data': F "Infiltration", S = Sv, T = MIN(S, R).

Template: CR SA, CS d, CT Ksat (default: the CDA's dominant-HSG
PARAMS_Ksat, as PP col I), CU ηr (default: PARAMS_BMP2 n_reservoir 0.40),
CV dmax and CW Sv by the official formulas. AO adds CW only on an
Infiltration row with a PARAMS row (ISNUMBER(AP)); the multiplier 1.0
gives AQ = AO = CW; AS = MIN(AQ − AN, CF) + AN as for every type.
"""
import pytest

from workbook import styles
from workbook.builders import bmp

INF = "Infiltration"
SUBS = ["Trench", "Basin"]
CR, CS, CT, CU, CV, CW = 96, 97, 98, 99, 100, 101


def _f(wb, col, r=6):
    return wb["BMP"].cell(row=r, column=col).value


def _dv_for(ws, col_letter):
    for dv in ws.data_validations.dataValidation:
        if any(str(rng).startswith(f"{col_letter}6:") for rng in dv.sqref.ranges):
            return dv
    raise AssertionError(f"no validation on {col_letter}6")


def _eval(sub, sa, d, ksat, eta_r=0.4):
    """Hand evaluation of CV / CW (Excel '3.8' C47 / C49)."""
    if sub == "Basin":
        return ksat * 3, sa * (d + ksat * 0.083)
    return ksat * 3 / eta_r, sa * (eta_r * d + ksat * 0.083)


# ── PARAMS mapping / dropdowns ───────────────────────────────────────────

@pytest.mark.parametrize("sub", SUBS)
def test_bmp_param_rows_map_each_sub_type_to_params_bmp2(sub):
    assert bmp.bmp2_entry(INF, sub) in bmp.BMP_PARAM_ROWS


@pytest.mark.parametrize("row,sub", [(103, "Trench"), (104, "Basin")])
def test_params_bmp2_rows(wb, row, sub):
    ws = wb["PARAMS"]
    assert (ws[f"A{row}"].value, ws[f"B{row}"].value) == (INF, sub)
    assert ws[f"E{row}"].value == pytest.approx(0.40)   # n_reservoir ('3.8' C41)
    assert ws[f"F{row}"].value == 1.0                   # multiplier (Rv = Sv)
    assert ws[f"G{row}"].value == 3                     # drawdown ('3.8' C45)


@pytest.mark.parametrize("sub", SUBS)
def test_retention_multiplier_looks_up_each_sub_type(wb, sub):
    k = bmp.bmp2_entry(INF, sub)[2]
    assert f'IF(AND(D6="{INF}",E6="{sub}"),INDEX(PARAMS_BMP2,{k},6)' in _f(wb, 42)


def test_type_dropdown_lists_infiltration_after_the_existing_types(wb):
    f1 = _dv_for(wb["BMP"], "D").formula1
    names = f1.strip('"').split(",")
    assert names[:10] == ["Permeable Pavement", "Bioretention", "Dry Swale",
                          "Wet Swale", "Planted Trees", "Preserve Trees",
                          "Grass Channel", "Rainwater Harvesting",
                          "Impervious Surface Disconnection", "Green Roof"]
    assert names[10] == INF
    assert len(f1) <= 255


def test_subtype_dropdown_lists_both_infiltration_sub_types(wb):
    f1 = _dv_for(wb["BMP"], "E").formula1
    names = f1.strip('"').split(",")
    for s in SUBS:
        assert s in names
    assert len(f1) <= 255


# ── Constants (SWMP-BMP Calc '3.8 Infiltration'; Guidebook §3.8) ─────────

def test_constants_cite_the_official_sheet():
    assert bmp.INF_TYPE == INF
    assert bmp.INF_SUBTYPES == ("Trench", "Basin")
    assert bmp.INF_TRENCH_SUBTYPE == "Trench"
    assert bmp.INF_BASIN_SUBTYPE == "Basin"
    assert bmp.INF_TF_DAYS == 0.083     # C44
    assert bmp.INF_TD_DAYS == 3         # C45
    assert bmp.INF_MIN_KSAT == 0.1      # E43
    assert bmp.INF_BASIN_MAX_POND_FT == 2              # §3.8.4: 24 in
    assert bmp.INF_CDA_MAX_SF == 2 * bmp.SQFT_PER_ACRE  # §3.8.1


# ── CR..CW inputs and formulas ───────────────────────────────────────────

@pytest.mark.parametrize("col", [CR, CS])
def test_plain_inputs_have_no_default(wb, col):
    for r in (6, 30, 55):
        c = wb["BMP"].cell(row=r, column=col)
        assert c.value is None, c.coordinate
        assert str(c.fill.fgColor.rgb).endswith(styles.INP), c.coordinate


@pytest.mark.parametrize("r", [6, 31, 55])
def test_ksat_default_is_the_dominant_hsg_lookup(wb, r):
    """CT: as PP col I, the CDA's most restrictive HSG in PARAMS_Ksat, on
    an Infiltration Trench / Basin row; 0 when the CDA has no HSG; "" on
    another sub-type (no PARAMS row)."""
    hsg = bmp._cda_dominant_hsg_formula(f"C{r}")
    assert _f(wb, CT, r) == (
        f'=IFERROR(IF(D{r}<>"{INF}","",'
        f'IF(OR(E{r}="Trench",E{r}="Basin"),'
        f'VLOOKUP({hsg},PARAMS_Ksat,2,FALSE),"")),0)')
    assert hsg in _f(wb, 9, r)          # the same lookup as PP col I


def test_one_hsg_ksat_default_helper_for_pp_bio_and_infiltration(wb):
    """PP col I, Bio col AB and Infiltration col CT share _hsg_ksat_default
    over KSAT_SUBTYPES; PP / Bio stay byte-identical to their old form."""
    assert bmp.KSAT_SUBTYPES == {
        "Permeable Pavement": ("Enhanced", "Underdrained Enhanced"),
        "Bioretention": ("Enhanced", "Enhanced w/ Underdrain"),
        INF: ("Trench", "Basin"),
    }
    hsg = bmp._cda_dominant_hsg_formula("C6")
    assert _f(wb, 9) == (f'=IFERROR(IF(OR(E6="Enhanced",E6="Underdrained Enhanced"),'
                         f'VLOOKUP({hsg},PARAMS_Ksat,2,FALSE),0),0)')
    assert _f(wb, 28) == (f'=IFERROR(IF(OR(E6="Enhanced",E6="Enhanced w/ Underdrain"),'
                          f'VLOOKUP({hsg},PARAMS_Ksat,2,FALSE),0),0)')
    for col, t in ((9, "Permeable Pavement"), (28, "Bioretention")):
        assert _f(wb, col) == f"=IFERROR({bmp._hsg_ksat_default(6, bmp.KSAT_SUBTYPES[t])},0)"


@pytest.mark.parametrize("r", [6, 31, 55])
def test_eta_r_default_is_the_params_bmp2_n_reservoir(wb, r):
    kt = bmp.bmp2_entry(INF, "Trench")[2]
    kb = bmp.bmp2_entry(INF, "Basin")[2]
    assert _f(wb, CU, r) == (
        f'=IFERROR(IF(AND(D{r}="{INF}",E{r}="Trench"),INDEX(PARAMS_BMP2,{kt},5),'
        f'IF(AND(D{r}="{INF}",E{r}="Basin"),INDEX(PARAMS_BMP2,{kb},5),"")),"")')


@pytest.mark.parametrize("col", [CT, CU])
def test_defaults_are_overridable_inputs(wb, col):
    for r in (6, 55):
        c = wb["BMP"].cell(row=r, column=col)
        assert str(c.fill.fgColor.rgb).endswith(styles.INP), c.coordinate


@pytest.mark.parametrize("r", [6, 31, 55])
def test_cv_formula(wb, r):
    assert _f(wb, CV, r) == (
        f'=IFERROR(IF(D{r}<>"{INF}","",'
        f'IF(E{r}="Basin",CT{r}*3,CT{r}*3/CU{r})),"")')


@pytest.mark.parametrize("r", [6, 31, 55])
def test_cw_formula(wb, r):
    assert _f(wb, CW, r) == (
        f'=IFERROR(IF(D{r}<>"{INF}","",'
        f'IF(E{r}="Basin",CR{r}*(CS{r}+CT{r}*0.083),'
        f'CR{r}*(CU{r}*CS{r}+CT{r}*0.083))),"")')


@pytest.mark.parametrize("col", [CV, CW])
def test_outputs_are_auto_styled(wb, col):
    c = wb["BMP"].cell(row=6, column=col)
    assert str(c.fill.fgColor.rgb).endswith(styles.CALC)


@pytest.mark.parametrize("sub,dmax,sv", [("Trench", 3.75, 420.75), ("Basin", 1.5, 1020.75)])
def test_values_match_excel(sub, dmax, sv):
    """Excel '3.8': SA 500, d 2, Ksat 0.5, ηr 0.4 → Trench dmax 3.75 "Within
    range", Sv 420.75; Basin dmax 1.5 "Out of Range", Sv 1020.75."""
    got = _eval(sub, 500, 2, 0.5)
    assert got[0] == pytest.approx(dmax)
    assert got[1] == pytest.approx(sv)


# ── AO / AQ / AS ─────────────────────────────────────────────────────────

def test_sv_total_new_type_terms_include_infiltration():
    assert bmp.NEW_TYPE_SV_TERMS[-1] == (INF, "N(CW{r})")
    assert [t for t, _ in bmp.NEW_TYPE_SV_TERMS[:4]] == [
        "Grass Channel", "Rainwater Harvesting", bmp.DISC_TYPE, bmp.GR_TYPE]


@pytest.mark.parametrize("r", [6, 31, 55])
def test_sv_total_adds_cw_only_on_a_credited_infiltration_row(wb, r):
    """Gated by ISNUMBER(AP): a blank / unknown sub-type gets AO 0 (DOEE's
    C46 blank is a trench, but the template needs a sub-type for credit,
    as for every PARAMS type)."""
    f = _f(wb, 41, r)
    assert f'IF(D{r}="{bmp.GR_TYPE}",N(CN{r}),IF(D{r}="{INF}",N(CW{r}),0)))))' in f
    assert f'+IF(ISNUMBER(AP{r}),IF(D{r}="Grass Channel"' in f


def test_rv_uncapped_and_applied_need_no_infiltration_branch(wb):
    assert INF not in _f(wb, 43)
    assert _f(wb, 45) == (
        '=IFERROR(IF(CF6="",N(AN6),MIN(AQ6-N(AN6),CF6)+N(AN6)),0)')


# ── AV Sizing Check (Type Check helpers CY / CZ) ─────────────────────────

def test_infiltration_messages():
    assert bmp.INF_SA_MISSING_MSG == "✗ Infil SA missing"
    assert bmp.INF_D_MISSING_MSG == "✗ Infil d missing"
    assert bmp.INF_KSAT_TEXT_MSG == "✗ Infil Ksat not a number"
    assert bmp.INF_ETA_MSG == "✗ Infil ηr ≤ 0 or not a number"
    assert bmp.INF_KSAT_MIN_MSG == "✗ Infil Ksat < 0.1 ft/d"
    assert bmp.INF_DMAX_MSG == "✗ Infil d > dmax (72-hour)"
    assert bmp.INF_BASIN_POND_MSG == "⚠ Basin ponding > 2 ft (§3.8.4)"
    assert bmp.INF_CDA_MSG == "⚠ CDA ≥ 2 ac (§3.8.1)"
    assert bmp.INF_FOOTPRINT_MSG == "⚠ CDA BMP area ≠ Infil SA"
    assert bmp.INF_ETA_PCT_MSG == "⚠ Infil ηr > 1 (enter as a decimal)"


def test_infiltration_rules_in_order():
    assert INF in bmp.NO_SIZING_PARAMS_TYPES
    rules = [(m, s) for t, _c, m, s in bmp.NO_SIZING_PARAMS_RULES if t == INF]
    assert rules == [(bmp.INF_SA_MISSING_MSG, "fail"),
                     (bmp.INF_D_MISSING_MSG, "fail"),
                     (bmp.INF_KSAT_TEXT_MSG, "fail"),
                     (bmp.INF_ETA_MSG, "fail"),
                     (bmp.INF_KSAT_MIN_MSG, "fail"),
                     (bmp.INF_DMAX_MSG, "fail"),
                     (bmp.INF_BASIN_POND_MSG, "warn"),
                     (bmp.INF_ETA_PCT_MSG, "warn"),
                     (bmp.INF_CDA_MSG, "warn"),
                     (bmp.NO_BMP_COVER_MSG, "warn"),
                     (bmp.INF_FOOTPRINT_MSG, "warn")]


def test_infiltration_rule_conditions():
    cond = {m: c(6) for t, c, m, _s in bmp.NO_SIZING_PARAMS_RULES if t == INF}
    assert cond[bmp.INF_SA_MISSING_MSG] == "NOT(ISNUMBER(CR6))"
    assert cond[bmp.INF_D_MISSING_MSG] == "NOT(ISNUMBER(CS6))"
    # Text in CT (a cleared CT is blank: <>"" FALSE; it reads 0 below).
    assert cond[bmp.INF_KSAT_TEXT_MSG] == 'AND(CT6<>"",NOT(ISNUMBER(CT6)))'
    # Trench only ('3.8' C47 divides by ηr; a basin does not use it).
    assert cond[bmp.INF_ETA_MSG] == 'AND(E6="Trench",NOT(N(CU6)>0))'
    # A number under 0.1, or cleared (reads 0 in CV / CW); not text.
    assert cond[bmp.INF_KSAT_MIN_MSG] == "AND(OR(ISNUMBER(CT6),ISBLANK(CT6)),N(CT6)<0.1)"
    # '3.8' C48 "Out of Range": d > dmax, read from CS / CV.
    assert cond[bmp.INF_DMAX_MSG] == "AND(ISNUMBER(CS6),ISNUMBER(CV6),CS6>CV6)"
    assert cond[bmp.INF_BASIN_POND_MSG] == 'AND(E6="Basin",ISNUMBER(CS6),CS6>2)'
    assert cond[bmp.INF_ETA_PCT_MSG] == 'AND(E6="Trench",N(CU6)>1)'
    assert cond[bmp.INF_CDA_MSG] == bmp._cda_total(6) + ">=87120"
    want = {m: c(6) for _t, c, m, _s in bmp.footprint_rules(INF, "CR", "Infil SA")}
    assert cond[bmp.NO_BMP_COVER_MSG] == want[bmp.NO_BMP_COVER_MSG]
    assert cond[bmp.INF_FOOTPRINT_MSG] == want[bmp.INF_FOOTPRINT_MSG]


def test_rules_reference_ct_and_cv_not_the_hsg_lookup():
    for t, c, m, _s in bmp.NO_SIZING_PARAMS_RULES:
        if t == INF:
            assert "PARAMS_Ksat" not in c(6), m


def test_infiltration_type_checks(wb):
    cy, cz = _f(wb, 103), _f(wb, 104)
    assert cy.count(f'D6="{INF}"') == 1 and cz.count(f'D6="{INF}"') == 1
    order = [bmp.INF_SA_MISSING_MSG, bmp.INF_D_MISSING_MSG, bmp.INF_KSAT_TEXT_MSG,
             bmp.INF_ETA_MSG, bmp.INF_KSAT_MIN_MSG, bmp.INF_DMAX_MSG]
    assert [cy.index(m) for m in order] == sorted(cy.index(m) for m in order)
    i = cz.index(f'D6="{INF}"')
    assert cz.index(bmp.INF_BASIN_POND_MSG, i) < cz.index(bmp.INF_ETA_PCT_MSG, i) < cz.index(bmp.INF_CDA_MSG, i) \
        < cz.index(bmp.NO_BMP_COVER_MSG, i) < cz.index(bmp.INF_FOOTPRINT_MSG, i)


def test_earlier_types_rules_are_unchanged():
    by_type = {}
    for t, _c, m, s in bmp.NO_SIZING_PARAMS_RULES:
        by_type.setdefault(t, []).append((m, s))
    assert by_type["Grass Channel"] == [(bmp.GC_SV_MISSING_MSG, "fail"), (bmp.GC_CDA_MSG, "warn")]
    assert by_type["Rainwater Harvesting"] == [(bmp.RWH_SV_MISSING_MSG, "fail")]
    assert [m for m, _s in by_type[bmp.DISC_TYPE]] == [
        bmp.DISC_SAP_MISSING_MSG, bmp.DISC_SAP_MIN_MSG, bmp.DISC_SOIL_MSG, bmp.DISC_ROOF_MSG]
    assert [m for m, _s in by_type[bmp.GR_TYPE]] == [
        bmp.GR_SA_MISSING_MSG, bmp.GR_D_MISSING_MSG, bmp.GR_D_MIN_MSG,
        bmp.GR_ETA1_TEXT_MSG, bmp.GR_ETA2_TEXT_MSG, bmp.GR_CDA_RATIO_MSG,
        bmp.NO_BMP_COVER_MSG, bmp.GR_FOOTPRINT_MSG, bmp.GR_ETA1_ZERO_MSG]
    assert bmp.NO_SIZING_PARAMS_TYPES == ("Wet Swale", "Grass Channel",
                                          "Rainwater Harvesting", bmp.DISC_TYPE,
                                          bmp.GR_TYPE, INF)


# ── Template MEP mirror ──────────────────────────────────────────────────

def test_mep_max_other_sv_adds_infiltration_sv(wb):
    from workbook.builders import correct_mep_summary as mep
    assert (INF, "AO") in mep.OTHER_SV_TYPES
    f = wb["CORRECT_MEP_SUMMARY"].cell(row=12, column=35).value
    assert f"'BMP'!$D$6:$D$55,\"{INF}\")" in f
