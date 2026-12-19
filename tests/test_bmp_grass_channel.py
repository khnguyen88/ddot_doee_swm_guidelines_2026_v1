"""Grass Channel — credited exactly as DOEE's official sheets do.

SWMP-BMP Calc '3.9 O-1 Grass Channel' (rows 22-26):
  C22 Amended? (blank / "Yes" / "No"), D22 Sv (ft³) = design-storm volume
  (Guidebook Eq. 3.22), E22 Rv = IF(C22="Yes", D22*0.3, D22*0.1).
General Retention '2. BMP Data': F "Grass Channel" / "Grass Channel - Amended
Soils"; T = MIN(VLOOKUP(F,'BMP Types'!C:D)*S, R) → 0.1·S or 0.3·S capped at R.

Template: CX is the design-storm Sv input; AO adds it only on a Grass Channel
row whose Type/Sub-Type has a PARAMS row (ISNUMBER(AP)); AQ = AO·AP needs no
new branch; AS = MIN(AQ − AN, CF) + AN as for every type.
"""
import pytest

from workbook import styles
from workbook.builders import bmp

GC_MULT = {"—": 0.1, "Amended Soils": 0.3}   # PARAMS rows 105 / 106


def _f(wb, col, r=6):
    return wb["BMP"].cell(row=r, column=col).value


def _flat(s):
    return s.replace(" ", "")


# ── PARAMS mapping / dropdowns ───────────────────────────────────────────

def test_bmp_param_rows_map_grass_channel_to_params_bmp2():
    assert ("Grass Channel", "—", 11, "PARAMS_BMP2") in bmp.BMP_PARAM_ROWS
    assert ("Grass Channel", "Amended Soils", 12, "PARAMS_BMP2") in bmp.BMP_PARAM_ROWS
    # J / S / Z stay on PARAMS_BMP only.
    assert all(e[3] == "PARAMS_BMP" for e in bmp._PARAMS_BMP_ONLY)


@pytest.mark.parametrize("sub,idx", [("—", 11), ("Amended Soils", 12)])
def test_retention_multiplier_looks_up_params_bmp2(wb, sub, idx):
    f = _f(wb, 42)   # AP
    assert (f'IF(AND(D6="Grass Channel",E6="{sub}"),INDEX(PARAMS_BMP2,{idx},6)'
            in f)


def test_params_bmp2_multipliers_are_official(wb):
    ws = wb["PARAMS"]
    assert (ws["A105"].value, ws["B105"].value, ws["F105"].value) == ("Grass Channel", "—", 0.1)
    assert (ws["A106"].value, ws["B106"].value, ws["F106"].value) == (
        "Grass Channel", "Amended Soils", 0.3)


def _dv_for(ws, col_letter):
    for dv in ws.data_validations.dataValidation:
        if any(str(rng).startswith(f"{col_letter}6:") for rng in dv.sqref.ranges):
            return dv
    raise AssertionError(f"no validation on {col_letter}6")


def test_type_dropdown_lists_grass_channel(wb):
    names = _dv_for(wb["BMP"], "D").formula1.strip('"').split(",")
    assert "Grass Channel" in names
    assert names[:6] == ["Permeable Pavement", "Bioretention", "Dry Swale",
                         "Wet Swale", "Planted Trees", "Preserve Trees"]


def test_subtype_dropdown_lists_amended_soils(wb):
    names = _dv_for(wb["BMP"], "E").formula1.strip('"').split(",")
    assert "Amended Soils" in names
    assert "—" in names


@pytest.mark.parametrize("col", ["D", "E"])
def test_dropdown_formula1_within_excel_limit(wb, col):
    assert len(_dv_for(wb["BMP"], col).formula1) <= 255


# ── CX input, AO / AQ / AS ───────────────────────────────────────────────

def test_cx_is_a_plain_user_input_with_no_default(wb):
    ws = wb["BMP"]
    assert ws["CX5"].value == "USER"
    for r in (6, 30, 55):
        c = ws.cell(row=r, column=102)
        assert c.value is None
        assert str(c.fill.fgColor.rgb).endswith(styles.INP), c.coordinate


LEGACY_AO = ('=IFERROR(K{r}+AC{r}+AG{r}'
             '+IF(AND(D{r}="Dry Swale",CA{r}="Actual",ISNUMBER(AP{r}),ISNUMBER(CC{r})),'
             'CC{r}-CB{r},0)')


@pytest.mark.parametrize("r", [6, 31, 55])
def test_sv_total_adds_cx_only_on_a_credited_grass_channel_row(wb, r):
    """AO = (unchanged existing terms) + the gated CX term: CX counts only on
    a Grass Channel row with a PARAMS row (ISNUMBER(AP)), so an unknown
    sub-type gets no Sv and a CX value on another type's row is ignored."""
    f = _f(wb, 41, r)
    assert f.startswith(LEGACY_AO.format(r=r)
                        + f'+IF(ISNUMBER(AP{r}),IF(D{r}="Grass Channel",N(CX{r}),')
    assert f.endswith(',0),0)')


def test_rv_uncapped_needs_no_grass_channel_branch(wb):
    """AQ falls through to AO·N(AP): 0.1·CX or 0.3·CX."""
    f = _f(wb, 43)
    assert "Grass Channel" not in f
    assert "AO6*N(AP6)" in f


def test_rv_applied_caps_at_cf_for_every_type(wb):
    assert _f(wb, 45) == (
        '=IFERROR(IF(CF6="",N(AN6),MIN(AQ6-N(AN6),CF6)+N(AN6)),0)')


# ── AV Sizing Check ──────────────────────────────────────────────────────

GC_CDA_MAX_SF = 2.5 * 43560   # Guidebook §3.9.1: CDA ≤ 2.5 ac


def test_cda_total_helper_reads_area_summary_col_d():
    assert bmp._cda_total(6) == (
        "IFERROR(VLOOKUP(C6,'Area_Summary'!$A$28:$D$47,4,FALSE),0)")


def test_warning_only_types_share_one_branch(wb):
    """Wet Swale and Grass Channel share the Sizing Check branch of the types
    without PARAMS sizing rules; the Grass Channel ⚠ rule lives in the
    Type Check ⚠ helper column CZ (tests/test_bmp_type_checks.py)."""
    f = _f(wb, 48)
    assert f.count('D6="Wet Swale"') == 1
    assert f'IF(OR(D6="Wet Swale",D6="Grass Channel",' in f
    cz = _f(wb, 104)
    assert (f'IF(D6="Grass Channel",'
            f'IF(IFERROR({bmp._cda_total(6)}>108900,FALSE),"{bmp.GC_CDA_MSG}",""),') in cz


def test_grass_channel_cda_limit_is_a_warning_on_total_cda_area(wb):
    assert bmp.GC_CDA_MSG == "⚠ CDA > 2.5 ac (§3.9.1)"
    assert bmp.GC_CDA_MAX_SF == GC_CDA_MAX_SF
    gc = [m for t, _c, m, s in bmp.NO_SIZING_PARAMS_RULES if t == "Grass Channel" and s == "warn"]
    assert gc == [bmp.GC_CDA_MSG] and "✗" not in gc[0]


def test_grass_channel_blank_sv_is_a_type_check_fail(wb):
    """A blank (or text) CX leaves the channel with no Sv: "✗ GC Sv missing",
    like RWH Sv / Disconnection SAp. ISNUMBER-guarded; read by the Sizing
    Check through the Type Check ✗ helper CY."""
    assert bmp.GC_SV_MISSING_MSG == "✗ GC Sv missing"
    fails = [(m, c(6)) for t, c, m, s in bmp.NO_SIZING_PARAMS_RULES
             if t == "Grass Channel" and s == "fail"]
    assert fails == [(bmp.GC_SV_MISSING_MSG, "NOT(ISNUMBER(CX6))")]
    cy = _f(wb, 103)
    assert (f'IF(D6="Grass Channel",IF(IFERROR(NOT(ISNUMBER(CX6)),FALSE),'
            f'"{bmp.GC_SV_MISSING_MSG}",""),') in cy
    assert bmp.GC_SV_MISSING_MSG not in _f(wb, 104)


def test_wet_swale_result_unchanged(wb):
    """Wet Swale still reads shared-CDA or "—": its only ⚠ rule is the
    shared CDA (no rule in NO_SIZING_PARAMS_RULES names it)."""
    assert "Wet Swale" in bmp.NO_SIZING_PARAMS_TYPES
    assert all(t != "Wet Swale" for t, _c, _m, _s in bmp.NO_SIZING_PARAMS_RULES)


# The per-type size limits of the Type Check helpers CY / CZ, which hold
# the rules of these types, are in tests/test_bmp_type_checks.py.


def test_sizing_check_still_fits_the_length_cap(wb):
    for r in (bmp.BMP_FIRST, bmp.BMP_LAST):
        assert len(_f(wb, 48, r)) < 8192 - 1000


# ── Template MEP mirror ──────────────────────────────────────────────────

def test_mep_max_other_sv_adds_grass_channel_sv(wb):
    ws = wb["CORRECT_MEP_SUMMARY"]
    f = ws.cell(row=12, column=35).value
    assert '"Wet Swale"' in f
    assert "'BMP'!$AO$6:$AO$55" in f and '"Grass Channel"' in f


def test_mep_other_sv_types_constant():
    from workbook.builders import correct_mep_summary as mep
    assert mep.OTHER_SV_TYPES[:2] == (("Wet Swale", "AG"), ("Grass Channel", "AO"))


def test_sv_total_new_type_terms_come_from_one_table():
    assert bmp.NEW_TYPE_SV_TERMS[0] == ("Grass Channel", "N(CX{r})")
