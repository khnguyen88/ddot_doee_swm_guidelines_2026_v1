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


def test_wet_swale_sv_formula(wb):
    f = wb["BMP"].cell(row=6, column=33).value
    assert "AE6" in f and "AF6" in f


def test_tree_rv_total_references_all_six_counts(wb):
    f = wb["BMP"].cell(row=6, column=40).value
    for col in ["AH6", "AI6", "AJ6", "AK6", "AL6", "AM6"]:
        assert col in f


def test_sv_total_adds_pp_bio_ws_and_swale_wedge(wb):
    f = wb["BMP"].cell(row=6, column=41).value
    for ref in ["K6", "AC6", "AG6", "CA6", "CB6", "CC6"]:
        assert ref in f
    assert "Dry Swale" in f


def test_rv_reservoir_formula_uses_y_z_o(wb):
    f = wb["BMP"].cell(row=6, column=46).value
    assert "Y6" in f and "Z6" in f and "O6" in f
    assert 'IF(O6="",N6,O6)' in f.replace(" ", "")


def test_rv_applied_caps_structural_rv_only_trees_uncapped(wb):
    """Official '2. BMP Data' col T: tree groups earn count × credit with no
    MIN(…, R); only structural Rv is capped. So AS = MIN(AQ − AN, R) + AN
    with R = CF (AR + upstream volume). A BMP with no CDA and nothing
    routed in (CF = "") has DOEE's R = P + Q = 0, so its structural Rv is
    capped at 0 and only the tree credit remains."""
    f = wb["BMP"].cell(row=6, column=45).value.replace(" ", "")
    assert f == '=IFERROR(IF(CF6="",N(AN6),MIN(AQ6-N(AN6),CF6)+N(AN6)),0)'


def test_max_credit_blank_when_no_cda(wb):
    """AR is "" (no own-CDA credit) when the BMP has no CDA or the CDA is not listed;
    a listed CDA whose cover yields 0 CF caps the structural Rv at 0, as
    the official MIN(…, R) does."""
    f = wb["BMP"].cell(row=6, column=44).value.replace(" ", "")
    assert f == ("=IF(C6=\"\",\"\",IFERROR(VLOOKUP(C6,'Area_Summary'!$A$28:$E$47,"
                 "5,FALSE),\"\"))")


def test_rv_applied_caps_by_max_credit(wb):
    f = wb["BMP"].cell(row=6, column=45).value
    for ref in ["AQ6", "CF6"]:
        assert ref in f
    assert "MIN" in f
    # R (CF) = Max BMP Credit (AR) + upstream volume in (CE)
    assert "AR6+CE6" in wb["BMP"].cell(row=6, column=84).value


def test_pp_drawdown_includes_porosity(wb):
    """DOEE Eq 3.3: td = d * eta_r / Ksat; d = d_sump (H) for Underdrained
    Enhanced (official '3.5 Permeable Pavement'!C63 uses C59), else dp (G).
    Standard: C63/C64 "Not Applicable" → blank."""
    f = wb["BMP"].cell(row=6, column=12).value.replace(" ", "")
    assert f == ('=IFERROR(IF(OR(I6=0,AND(D6="PermeablePavement",E6="Standard")),"",'
                 'IF(E6="UnderdrainedEnhanced",H6,G6)*J6/I6),"")')


def test_pp_le_2d_only_evaluates_numeric_drawdown(wb):
    f = wb["BMP"].cell(row=6, column=13).value.replace(" ", "")
    assert "ISNUMBER(L6)" in f


def test_sa_bot_is_user_input_defaulting_to_sa_top(wb):
    """A5: O (SA bot) is a yellow user input; blank means SA_bot = SA_top."""
    from workbook import styles
    ws = wb["BMP"]
    o6 = ws.cell(row=6, column=15)
    assert o6.value is None or not str(o6.value).startswith("=")
    assert str(o6.fill.fgColor.rgb).endswith(styles.INP)
    assert ws.cell(row=5, column=15).value == "USER"
    for col in (16, 29):  # P (SA avg), AC (Bio Sv)
        assert 'IF(O6="",N6,O6)' in ws.cell(row=6, column=col).value.replace(" ", "")
