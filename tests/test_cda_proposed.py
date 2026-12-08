import pytest
import openpyxl

from workbook.builders import params, project, sda, cda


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
    return w


def test_sheet_exists(wb):
    assert "CDA_Proposed" in wb.sheetnames


def test_rainfall_formula(wb):
    ws = wb["CDA_Proposed"]
    assert ws.cell(row=4, column=8).value == "=PROJECT_Rainfall_Retention"


def test_land_use_includes_bmp(wb):
    ws = wb["CDA_Proposed"]
    dvs = ws.data_validations.dataValidation
    lu_dvs = [dv for dv in dvs if "C4" in str(dv.sqref)]
    assert "BMP" in lu_dvs[0].formula1


def test_sheet_has_no_summary_block(wb):
    """CDA_Proposed is now pure-input. Max BMP Credit and Area Match live on
    Area_Summary — see tests/test_area_summary.py."""
    ws = wb["CDA_Proposed"]
    for row in ws.iter_rows():
        for cell in row:
            v = cell.value
            assert not (isinstance(v, str) and "Summary" in v), (
                f"Unexpected summary content at {cell.coordinate}: {v!r}")

def test_land_cover_check_column(wb):
    """Col K flags a row whose (SDA, land use, HSG) CDA area, summed over
    every CDA in that SDA, exceeds the SDA_Proposed area for that cover.
    HSG is ignored for impervious / BMP rows (any-HSG covers)."""
    ws = wb["CDA_Proposed"]
    assert ws.cell(row=3, column=11).value == "Fits SDA Land Cover?"
    for r in (4, 53):
        f = ws.cell(row=r, column=11).value
        assert f.startswith(f'=IF(OR($A{r}="",$C{r}=""),"",'), f[:60]
        assert f'IF($B{r}="","⚠ No SDA_ID"' in f
        # CDA side: SUMIFS over this sheet keyed by SDA (B) + land use (C).
        assert "SUMIFS($E$4:$E$53,$B$4:$B$53,$B" in f
        # SDA side: SUMIFS over SDA_Proposed keyed by SDA (A) + land use (C).
        assert "SUMIFS('SDA_Proposed'!$E$4:$E$53,'SDA_Proposed'!$A$4:$A$53,$B" in f
        # HSG criterion as text so a blank HSG matches blank cells.
        assert f'$D{r}&""' in f
        for lu in ("Impervious Vehicular", "Impervious Non-Vehicular", "BMP"):
            assert f'$C{r}="{lu}"' in f
        assert '"⚠ Exceeds SDA land cover"' in f and '"✓"' in f
        assert len(f) < 8192


def test_existing_sheet_checks_against_sda_existing(wb):
    """CDA_Existing col K: same check, against SDA_Existing."""
    ws = wb["CDA_Existing"]
    assert ws.cell(row=3, column=11).value == "Fits SDA Land Cover?"
    f = ws.cell(row=4, column=11).value
    assert f.startswith('=IF(OR($A4="",$C4=""),"",')
    assert "SUMIFS('SDA_Existing'!$E$4:$E$53,'SDA_Existing'!$A$4:$A$53,$B4" in f
    assert "SDA_Proposed" not in f
    assert '$D4&""' in f and '"⚠ Exceeds SDA land cover"' in f
