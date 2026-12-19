import re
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


def test_sa_cda_pct_formula(wb):
    f = wb["BMP"].cell(row=6, column=47).value
    assert f.startswith("=")
    assert "N6" in f
    # SA:CDA% now pulls Post Total from Area_Summary CDA section col D.
    assert "Area_Summary" in f
    assert "C6" in f


def test_sizing_check_formula_branches_by_bmp_type(wb):
    f = wb["BMP"].cell(row=6, column=48).value
    assert "Bioretention" in f
    assert "Dry Swale" in f
    assert "D6" in f


def test_sizing_check_references_params_sizing_rules(wb):
    f = wb["BMP"].cell(row=6, column=48).value
    assert "PARAMS_BMPSizingRules" in f


def test_sizing_check_checks_freeboard_bio(wb):
    f = wb["BMP"].cell(row=6, column=48).value
    assert "BD6" in f


def test_sizing_check_checks_freeboard_swale(wb):
    f = wb["BMP"].cell(row=6, column=48).value
    assert "BZ6" in f


def test_sizing_check_checks_dam_matches_pond_depth(wb):
    f = wb["BMP"].cell(row=6, column=48).value
    assert "BU6" in f and "AA6" in f


def test_sizing_check_checks_cleanouts(wb):
    f = wb["BMP"].cell(row=6, column=48).value
    # Bio cleanouts col BE (col 57), swale cleanouts col BW (col 75)
    assert "BE6" in f or "BW6" in f


def _pp_branch(f):
    f = f.replace(" ", "")
    return f.split('IF(D6="PermeablePavement"', 1)[1]


def test_pp_gravel_check_tests_reservoir_depth_g(wb):
    """PP min-gravel rule applies to the PP reservoir depth dp (G), not the
    bioretention d_gravel column (U)."""
    br = _pp_branch(wb["BMP"].cell(row=6, column=48).value)
    assert "G6<" in br
    assert "U6<" not in br


def test_pp_drawdown_check_guards_non_numeric(wb):
    """L is "" when Ksat = 0; text > number is TRUE in Excel, so the
    drawdown branch must test ISNUMBER first."""
    f = wb["BMP"].cell(row=6, column=48).value.replace(" ", "")
    assert "AND(ISNUMBER(L6),L6>2)" in f


def test_footprint_check_messages(wb):
    """A5: CDA_Proposed BMP land cover must match SA top (N) for Bio / Dry
    Swale -- flagged after the hard checks, before the cleanout warning."""
    f = wb["BMP"].cell(row=6, column=48).value
    assert "⚠ CDA BMP area ≠ SA top" in f
    assert "⚠ No BMP land cover in CDA" in f
    for branch in ('IF(D6="Bioretention"', 'IF(D6="Dry Swale"'):
        body = f.split(branch, 1)[1]
        i_fp = body.index("⚠ No BMP land cover in CDA")
        i_cln = body.index("⚠ No cleanout/obs well")
        i_fb = body.index("✗ Freeboard < 3 in")
        assert i_fb < i_fp < i_cln


def _col(wb, c):
    return wb["BMP"].cell(row=6, column=c).value.replace(" ", "")


def test_bio_freeboard_blank_without_containment(wb):
    # No sidewalk/curb-cut elevation → freeboard "" (not 9E9 passing silently)
    assert 'AND(AZ6="",BA6="")' in _col(wb, 56)


def test_swale_freeboard_needs_invert_and_dam_height(wb):
    f = _col(wb, 78)
    assert 'BU6=""' in f
    assert 'BQ6=""' in f and 'BR6=""' in f


def test_sizing_check_flags_unchecked_freeboard(wb):
    f = _col(wb, 48)
    assert "AND(ISNUMBER(BD6),BD6<" in f
    assert "AND(ISNUMBER(BZ6),BZ6<" in f
    assert f.count("⚠Freeboardnotchecked") == 2


def test_swale_flags_non_positive_slope_in_actual_mode(wb):
    """Actual mode with Invert DS >= US has no wedge; warn alongside the
    other swale warnings (after the freeboard-not-checked warning)."""
    f = wb["BMP"].cell(row=6, column=48).value
    body = f.split('IF(D6="Dry Swale"', 1)[1].split('IF(D6="Permeable Pavement"', 1)[0]
    flat = body.replace(" ", "")
    assert 'IF(AND(CA6="Actual",ISNUMBER(BX6),BX6<=0),"⚠InvertDS≥US(nowedge)"' in flat
    assert body.index("⚠ Freeboard not checked") < body.index("⚠ Invert DS ≥ US (no wedge)")
    assert "⚠ Invert DS ≥ US (no wedge)" not in f.split('IF(D6="Dry Swale"', 1)[0]


def test_sizing_check_formula_fits_excel_limit(wb):
    """Excel's formula limit is 8192 characters; no IFS (Excel 2016).
    Every data row is checked: row refs grow with the row number, so the
    last row (BMP_LAST) is the longest. Keep >= 1000 chars of headroom."""
    for r in range(bmp.BMP_FIRST, bmp.BMP_LAST + 1):
        f = wb["BMP"].cell(row=r, column=48).value
        assert len(f) < 8192 - 1000, f"AV{r} is {len(f)} chars"
        assert not re.search(r"(?<![A-Z])IFS\(", f)


def _bio_branch(f):
    # End at the top-level swale branch (`IF(D6="Dry Swale",IF(AU6...`), not
    # at the `IF(D6="Dry Swale",4,` inside the PARAMS sizing-rule row lookup.
    return f.split('IF(D6="Bioretention",', 1)[1].split('IF(D6="Dry Swale",IF(AU6', 1)[0]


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


def test_sizing_check_flags_structural_bmp_without_cda(wb):
    """A structural BMP with no CDA and nothing routed in (CF = "") earns no
    retention (DOEE T = MIN(Rv, R), R = 0): the Sizing Check says so first.
    Tree rows keep their credit and are not flagged."""
    f = wb["BMP"].cell(row=6, column=48).value
    assert f.startswith(
        '=IFERROR(IF(D6="","",IF(AND(CF6="",D6<>"Planted Trees",D6<>"Preserve Trees"),'
        'IF(C6="","⚠ No CDA: no retention credit",'
        '"⚠ CDA not listed on Area_Summary: no retention credit"),')


# Text typed in PP Ksat (I) or Bio Ksat (AB). Real Excel: the PP Sv K is
# #VALUE! → 0, so Enhanced / Underdrained Enhanced get no credit (Standard
# keeps Rv = 5·Ap/100) while the PP branch read "✓"; the Bio Sv AC does not
# use Ksat, but its 72-hour rules error and IFERROR turned AV into "—".
# Both branches now name the bad input first-in-place, ISNUMBER-guarded
# ("" — a cleared cell — reads 0 and is left to the Ksat < 0.1 rule).
def test_ksat_text_messages():
    assert bmp.PP_KSAT_TEXT_MSG == "✗ PP Ksat not a number"
    assert bmp.BIO_KSAT_TEXT_MSG == "✗ Bio Ksat not a number"


def test_pp_branch_flags_text_ksat_before_drawdown(wb):
    f = wb["BMP"].cell(row=6, column=48).value
    assert (f'IF(AND(I6<>"",NOT(ISNUMBER(I6))),"{bmp.PP_KSAT_TEXT_MSG}",'
            f'IF(AND(ISNUMBER(L6),L6>2),"✗ Drawdown > 2 d",') in f
    assert f.count(bmp.PP_KSAT_TEXT_MSG) == 1


def test_bio_branch_flags_text_ksat_before_the_72_hour_rules(wb):
    body = _bio_branch(wb["BMP"].cell(row=6, column=48).value)
    assert (f'IF(AND(AB6<>"",NOT(ISNUMBER(AB6))),"{bmp.BIO_KSAT_TEXT_MSG}",'
            f'IF(AND(OR(E6="Enhanced",E6="Enhanced w/ Underdrain"),AB6<0.1),') in body
    order = [body.index("✗ d_gravel < min"), body.index(bmp.BIO_KSAT_TEXT_MSG), body.index(bmp.BIO_KSAT_MSG)]
    assert order == sorted(order)
    assert wb["BMP"].cell(row=6, column=48).value.count(bmp.BIO_KSAT_TEXT_MSG) == 1
