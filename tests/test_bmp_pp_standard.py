"""Permeable Pavement "Standard" — credited exactly as the official DOEE
SWMP-BMP Calc '3.5 Permeable Pavement' sheet does (C56 = Design Type):

  C60 ηr = 0.4, C62 tf = 0.083 d
  C65 Sv = Ap·(dp·ηr + Ksat·tf)                 (every design type)
  C67 Rv = 5·Ap/100 for Standard
  C63/C64 drawdown: "Not Applicable" for Standard
"""
import pytest
import openpyxl
from workbook.builders import params, project, sda, cda, bmp


@pytest.fixture
def wb():
    w = openpyxl.Workbook()
    w.remove(w.active)
    params.build_params_sheet(w)
    params._add_named_ranges(w)
    project.build_project_sheet(w)
    sda.build_sda_existing_sheet(w, n_rows=50)
    sda.build_sda_proposed_sheet(w, n_rows=50)
    cda.build_cda_existing_sheet(w, n_rows=50)
    cda.build_cda_proposed_sheet(w, n_rows=50)
    bmp.build_bmp_sheet(w, n_rows=50)
    return w


def _f(wb, col):
    return wb["BMP"].cell(row=6, column=col).value.replace(" ", "")


def test_params_bmp_has_pp_standard_row_appended_at_end(wb):
    """Row 43 (appended, so INDEX(PARAMS_BMP,1..7,…) rows do not shift):
    n_reservoir 0.4 (C60); Ret. Mult and drawdown are not single scalars
    for Standard (C67 = 5·Ap/100; C63/C64 Not Applicable) → em-dash."""
    ws = wb["PARAMS"]
    got = [ws.cell(row=43, column=c).value for c in range(1, 8)]
    assert got == ["Permeable Pavement", "Standard", "—", "—", 0.40, "—", "—"]
    # Existing rows keep their positions.
    assert ws.cell(row=36, column=2).value == "Enhanced"
    assert ws.cell(row=42, column=1).value == "Wet Swale"


def test_params_bmp_named_range_covers_row_43(wb):
    assert wb.defined_names["PARAMS_BMP"].attr_text == "'PARAMS'!$A$36:$G$43"


def test_bmp_param_rows_maps_pp_standard_to_row_8():
    assert ("Permeable Pavement", "Standard", 8, "PARAMS_BMP") in bmp.BMP_PARAM_ROWS
    # Existing indices unchanged.
    assert bmp.BMP_PARAM_ROWS[:7] == [
        ("Permeable Pavement", "Enhanced",                1, "PARAMS_BMP"),
        ("Permeable Pavement", "Underdrained Enhanced",   2, "PARAMS_BMP"),
        ("Bioretention",       "Standard",                3, "PARAMS_BMP"),
        ("Bioretention",       "Enhanced",                4, "PARAMS_BMP"),
        ("Bioretention",       "Enhanced w/ Underdrain",  5, "PARAMS_BMP"),
        ("Dry Swale",          "—",                       6, "PARAMS_BMP"),
        ("Wet Swale",          "—",                       7, "PARAMS_BMP"),
    ]


def test_n_reservoir_lookup_includes_pp_standard(wb):
    f = _f(wb, 10)  # J
    assert 'AND(D6="PermeablePavement",E6="Standard"),INDEX(PARAMS_BMP,8,5)' in f


def test_pp_sv_is_official_c65_for_every_design_type(wb):
    assert _f(wb, 11) == "=IFERROR(F6*(G6*J6+I6*0.083),0)"  # K


def test_pp_drawdown_not_applicable_for_standard(wb):
    """Official C63/C64 return "Not Applicable" for Standard → L (and so
    M and the AV drawdown rule) stay blank."""
    assert _f(wb, 12) == (
        '=IFERROR(IF(OR(I6=0,AND(D6="PermeablePavement",E6="Standard")),"",'
        'IF(E6="UnderdrainedEnhanced",H6,G6)*J6/I6),"")')


def test_rv_uncapped_pp_standard_is_five_percent_of_ap(wb):
    """Official C67 Standard branch: Rv = 5·Ap/100 (+ tree credit AN)."""
    assert _f(wb, 43) == (
        '=IFERROR(IF(AND(D6="PermeablePavement",E6="Standard"),5*F6/100,'
        'IF(AND(D6="PermeablePavement",E6="UnderdrainedEnhanced"),'
        'F6*(H6*J6+I6*0.083)+5*F6/100,AO6*N(AP6))),0)'
        '+IFERROR(AN6,0)')


def test_sizing_check_pp_standard_uses_pp_reservoir_rules(wb):
    """PP Standard takes the PP rules row (min reservoir depth only; no
    drawdown rule — L is blank for Standard)."""
    f = _f(wb, 48)  # AV
    pp = f.split('IF(D6="PermeablePavement"', 1)[1]
    assert ('G6<INDEX(PARAMS_BMPSizingRules,IFERROR(IF(OR(E6="Enhanced",'
            'E6="Standard"),5,IF(E6="UnderdrainedEnhanced",6,0)),0),6)') in pp


def test_sub_type_dropdown_unchanged(wb):
    """The existing sub-types keep their order; newer types append theirs."""
    ws = wb["BMP"]
    dvs = [dv for dv in ws.data_validations.dataValidation
           if "E6" in str(dv.sqref)]
    assert len(dvs) == 1
    assert dvs[0].formula1.startswith('"Enhanced,Underdrained Enhanced,Standard,'
                                      'Enhanced w/ Underdrain,—')


def test_sizing_rules_label_names_pp_standard(wb):
    """PARAMS_BMPSizingRules row 5 (sheet row 89) serves PP Standard too."""
    assert wb["PARAMS"].cell(row=89, column=1).value == "PP Enhanced / Standard"


def test_pp_constants_named_and_formula_text_unchanged(wb):
    """Official C62 tf and the C67 5 % term are module constants; the
    generated formula text keeps its literal 0.083 and 5*…/100."""
    assert bmp.PP_TF_DAYS == 0.083
    assert bmp.PP_RV_STANDARD_PCT == 5
    assert "I6*0.083" in _f(wb, 11)
    assert "5*F6/100" in _f(wb, 43)
