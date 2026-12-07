import pytest
import openpyxl
from workbook.builders import params, project, sda, cda, bmp


@pytest.fixture
def wb():
    w = openpyxl.Workbook()
    w.remove(w.active)
    params.build_params_sheet(w)
    project.build_project_sheet(w)
    sda.build_sda_existing_sheet(w, n_rows=50)
    sda.build_sda_proposed_sheet(w, n_rows=50)
    cda.build_cda_existing_sheet(w, n_rows=50)
    cda.build_cda_proposed_sheet(w, n_rows=50)
    bmp.build_bmp_sheet(w, n_rows=50)
    return w


def test_swale_method_dropdown_exists(wb):
    ws = wb["BMP"]
    dvs = ws.data_validations.dataValidation
    found = False
    for dv in dvs:
        if "CA6" in str(dv.sqref) and "DOEE" in dv.formula1 and "Actual" in dv.formula1:
            found = True
            break
    assert found, "Swale Method dropdown not found on col CA"


def _f(wb, col):
    return wb["BMP"].cell(row=6, column=col).value.replace(" ", "")


def test_cb_is_doee_pond_term(wb):
    f = _f(wb, 80)
    assert "P6*AA6" in f
    assert "BY6" not in f


def test_cc_is_truncated_wedge(wb):
    f = _f(wb, 81)
    assert "BU6^2/(2*BX6)" in f
    assert "BV6*(BU6-BX6*BV6/2)" in f
    assert "BV6>=BU6/BX6" in f


def test_ao_swaps_pond_for_wedge_only_in_actual_mode(wb):
    f = _f(wb, 41)
    # ISNUMBER(AP6): an unmatched Type/Sub-Type (AP = "") gets no credit, so
    # the wedge swap must not leave CC - CB behind once AC has errored to 0.
    assert 'AND(D6="DrySwale",CA6="Actual",ISNUMBER(AP6),ISNUMBER(CC6)),CC6-CB6,0)' in f


def test_ac_includes_topsoil_and_choker(wb):
    assert 'IF(O6="",N6,O6)*((Q6+R6)*S6+(T6+U6)*Z6)+P6*AA6' in _f(wb, 29)


def test_pp_sv_includes_ksat_term(wb):
    assert "F6*(G6*J6+I6*0.083)" in _f(wb, 11)


def test_rv_uncapped_pp_underdrained_enhanced(wb):
    f = _f(wb, 43)
    assert 'E6="UnderdrainedEnhanced"' in f
    assert "F6*(H6*J6+I6*0.083)+5*F6/100" in f


def test_swale_headers(wb):
    ws = wb["BMP"]
    assert ws.cell(row=4, column=80).value == "Pond Sv DOEE (CF)"
    assert ws.cell(row=4, column=81).value == "Pond Sv Wedge (CF)"


def wedge(N, w, H, X, S):
    return N * w * (H**2 / (2 * S) if X >= H / S else X * (H - S * X / 2))


@pytest.mark.parametrize("args,expected", [
    ((2, 4, 1.0, 40, 0.01), 256.0),
    ((10, 4, 0.5, 12.5, 0.04), 125.0),
    ((1, 4, 1.0, 150, 0.01), 200.0),
])
def test_wedge_geometry(args, expected):
    assert wedge(*args) == pytest.approx(expected)


def test_default_swale_method_is_doee(wb):
    ws = wb["BMP"]
    v = ws.cell(row=6, column=79).value
    assert v == "DOEE"


def test_aq_keeps_tree_credit_when_multiplier_blank(wb):
    # Tree rows have AP = "" (no PARAMS_BMP row). AO*AP must not turn the
    # whole Rv into an error that IFERROR zeroes, dropping the tree credit AN.
    f = _f(wb, 43).replace(" ", "")
    assert "AO6*N(AP6)" in f
    assert f.endswith("+IFERROR(AN6,0)")


def test_cc_blank_when_slope_not_positive(wb):
    # Invert DS >= US gives S <= 0: no wedge geometry (H/S would be negative
    # or divide by zero), so CC is blank and AO keeps the DOEE pond term.
    f = _f(wb, 81)
    assert 'OR(BY6="",BX6="",BX6<=0,BU6="",BV6="",BG6="")' in f
