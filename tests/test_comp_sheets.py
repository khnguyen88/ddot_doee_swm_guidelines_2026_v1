"""Comp sheet Excel blanks (workbook/comp_sheets.py)."""
import re

import pytest
from openpyxl import load_workbook

from workbook import comp_sheets as cs

BANNED = ("IFS(", "MAXIFS(", "MINIFS(", "SWITCH(", "XLOOKUP(", "XMATCH(", "CONCAT(",
          "TEXTJOIN(", "LET(", "FILTER(", "UNIQUE(", "SEQUENCE(")
KINDS = ("bio", "swale", "pp", "gr", "inf")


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


def test_every_formula_is_blank_safe(built):
    """Blank inputs never show an Excel error: every formula is IFERROR-wrapped."""
    kind, wb = built
    for row in wb["Comp Sheet"].iter_rows():
        for c in row:
            if isinstance(c.value, str) and c.value.startswith("="):
                assert c.value.startswith("=IFERROR(") and c.value.endswith(',"—")'), c.coordinate


def test_template_details_reproduced():
    """SA_bot blank → SA_top (template _sa_bot); PP sub-types are the template's three;
    a blank bio / PP sub-type shows "Select Sub-type", as the template's AV gives no rule."""
    bio = cs.build_blank("bio")
    n = _names(bio)
    f = lambda wb, key: wb["Comp Sheet"][_names(wb)[key].split("!")[1].replace("$", "")].value
    assert 'IF(in_saBot="",in_saTop,in_saBot)' in f(bio, "cs_saAvg")
    assert 'IF(in_saBot="",in_saTop,in_saBot)' in f(bio, "cs_rvReservoir")
    assert cs.SUBTYPES["pp"] == "Standard,Enhanced,Underdrained Enhanced"
    pp = cs.build_blank("pp")
    no_cda = ('=IFERROR(IF(in_capApplies="N",IF(in_cdaId="","⚠ No CDA: no retention credit",'
              '"⚠ CDA not listed on Area_Summary: no retention credit"),'
              'IF(in_subType="","Select Sub-type",')
    assert f(bio, "cs_av").startswith(no_cda)
    assert f(pp, "cs_av").startswith(no_cda)
    assert "N/A" in f(bio, "ck_av")


def _formula(wb, key):
    return wb["Comp Sheet"][_names(wb)[key].split("!")[1].replace("$", "")].value


@pytest.mark.parametrize("kind", KINDS)
def test_detention_verdicts_need_numeric_inputs(kind):
    """A BMP with no CDA leaves the detention inputs blank, so AdjCN is "—".
    Text sorts above numbers in Excel ("—" > 70 is TRUE): every verdict must
    check ISNUMBER first and show "—", never "Yes"."""
    wb = cs.build_blank(kind)
    assert _formula(wb, "cs_det2") == (
        '=IFERROR(IF(in_ms4="Tidal MS4","No",'
        'IF(ISNUMBER(cs_cn2Adj),IF(cs_cn2Adj>70,"Yes","No"),"—")),"—")')
    assert _formula(wb, "cs_det15") == (
        '=IFERROR(IF(AND(ISNUMBER(cs_cn15Adj),ISNUMBER(in_cnPre)),'
        'IF(cs_cn15Adj>in_cnPre,"Yes","No"),"—"),"—")')
    # No other formula compares a possibly-text cell with ">" unguarded.
    for key in ("cs_q2Adj", "cs_cn2Adj", "cs_q15Adj", "cs_cn15Adj"):
        assert "ISNUMBER" in _formula(wb, key), key


@pytest.mark.parametrize("kind", KINDS)
def test_detention_2yr_waived_for_tidal_ms4(kind):
    """Official General Retention '3. Detention' AD7: a Tidal MS4 site needs
    no 2-yr detention; the sewer system is an input of the detention block."""
    wb = cs.build_blank(kind)
    assert "in_ms4" in _names(wb)
    assert "MS4" not in _formula(wb, "cs_det15")


def test_swale_has_the_official_ponding_range_warning():
    """Official '3.9 O-2 Dry Swale' E36: ponding 0.25–1.5 ft, as bioretention."""
    for kind in ("bio", "swale"):
        wb = cs.build_blank(kind)
        assert _formula(wb, "ck_chkPondRange") == (
            '=IFERROR(IF(AND(in_dPond>=0.25,in_dPond<=1.5),"OK","WARN"),"—")'), kind


def test_pp_standard_follows_the_official_sheet():
    """'3.5 Permeable Pavement': C67 Standard Rv = 5*Ap/100; C63/C64 drawdown
    "Not Applicable" (cs_td blank → chkTd N/A, and the AV drawdown rule is
    skipped as ISNUMBER fails); the reservoir-depth rule still applies."""
    pp = cs.build_blank("pp")
    dv = pp["Comp Sheet"].data_validations.dataValidation[0]
    assert dv.formula1 == '"Standard,Enhanced,Underdrained Enhanced"'
    assert _formula(pp, "cs_rvStruct") == (
        '=IFERROR(IF(in_subType="Standard",5*in_ap/100,'
        'IF(in_subType="Underdrained Enhanced",in_ap*(in_dSump*in_nr+in_ksat*in_tf)+5*in_ap/100,'
        'cs_sv*in_retMult)),"—")')
    assert _formula(pp, "cs_td").startswith('=IFERROR(IF(OR(in_ksat=0,in_subType="Standard"),"",')
    assert 'IF(AND(ISNUMBER(cs_td),cs_td>in_maxTd),"✗ Drawdown > 2 d"' in _formula(pp, "cs_av")
    assert 'IF(in_dp<in_minGravel,"✗ d_gravel < 1 ft"' in _formula(pp, "cs_av")


def test_no_cda_bmp_earns_no_structural_credit():
    """Template BMP col AS: CF = "" (no CDA, nothing routed in) → trees only;
    the Sizing Check (col AV) reports it before any other rule."""
    for kind in KINDS:
        wb = cs.build_blank(kind)
        assert _formula(wb, "cs_rvApplied") == (
            '=IFERROR(IF(in_capApplies="N",0,MIN(cs_rvStruct,cs_R))+in_treeRv,"—")'), kind
        assert _formula(wb, "cs_av").startswith(
            '=IFERROR(IF(in_capApplies="N",IF(in_cdaId="","⚠ No CDA: no retention credit",'
            '"⚠ CDA not listed on Area_Summary: no retention credit"),'), kind


def _formula(wb, key):
    return wb["Comp Sheet"][_names(wb)[key].split("!")[1].replace("$", "")].value


def test_green_roof_blank_reproduces_eq_3_1_and_the_type_check_messages():
    """SWMP-BMP Calc '3.2' C35 (x 0.5 irrigated); AV = template CY, shared CDA, CZ, else "—"."""
    from workbook.builders import bmp
    wb = cs.build_blank("gr")
    assert "in_sa*((in_d*in_eta1)+(in_dl*in_eta2))/12*cs_fIrr" in _formula(wb, "cs_sv")
    assert '"Intensive Irrigated"' in _formula(wb, "cs_fIrr")
    av = _formula(wb, "cs_av")
    for msg in (bmp.GR_SA_MISSING_MSG, bmp.GR_D_MISSING_MSG, bmp.GR_D_MIN_MSG, bmp.GR_ETA1_TEXT_MSG,
                bmp.GR_ETA2_TEXT_MSG, bmp.SHARED_CDA_MSG, bmp.GR_CDA_RATIO_MSG, bmp.NO_BMP_COVER_MSG,
                bmp.GR_FOOTPRINT_MSG, bmp.GR_ETA1_ZERO_MSG, '"—"'):
        assert msg in av, msg
    assert av.index(bmp.GR_ETA2_TEXT_MSG) < av.index(bmp.SHARED_CDA_MSG) < av.index(bmp.GR_CDA_RATIO_MSG)


def test_infiltration_blank_reproduces_c47_c49_and_the_type_check_messages():
    """SWMP-BMP Calc '3.8' C47 dmax / C49 Sv (Trench, Basin); AV = CY, shared CDA, CZ, else "—"."""
    from workbook.builders import bmp
    wb = cs.build_blank("inf")
    sv = _formula(wb, "cs_sv")
    assert "in_sa*(in_d+in_ksat*in_tf)" in sv and "in_sa*(in_etaR*in_d+in_ksat*in_tf)" in sv
    dmax = _formula(wb, "cs_dmax")
    assert "in_ksat*in_td/in_etaR" in dmax and "in_ksat*in_td," in dmax
    av = _formula(wb, "cs_av")
    msgs = (bmp.INF_SA_MISSING_MSG, bmp.INF_D_MISSING_MSG, bmp.INF_KSAT_TEXT_MSG, bmp.INF_ETA_MSG,
            bmp.INF_KSAT_MIN_MSG, bmp.INF_DMAX_MSG, bmp.SHARED_CDA_MSG, bmp.INF_BASIN_POND_MSG,
            bmp.INF_ETA_PCT_MSG, bmp.INF_CDA_MSG, bmp.NO_BMP_COVER_MSG, bmp.INF_FOOTPRINT_MSG)
    for msg in msgs + ('"—"',):
        assert msg in av, msg
    pos = [av.index(m) for m in msgs]
    assert pos == sorted(pos), "rule order differs from the template"
