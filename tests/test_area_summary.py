"""Tests for the Area_Summary sheet builder."""
import pytest
import openpyxl

from workbook.builders import params, project, sda, cda, area_summary


@pytest.fixture
def wb():
    w = openpyxl.Workbook()
    w.remove(w.active)
    params.build_params_sheet(w)
    project.build_project_sheet(w)
    sda.build_sda_existing_sheet(w)
    sda.build_sda_proposed_sheet(w)
    cda.build_cda_existing_sheet(w)
    cda.build_cda_proposed_sheet(w)
    area_summary.build_area_summary(w)
    return w


def test_sheet_exists(wb):
    assert "Area_Summary" in wb.sheetnames


def test_sda_section_headers(wb):
    ws = wb["Area_Summary"]
    r = area_summary.SDA_HEADER_ROW
    expected = [
        "SDA_ID",
        "Pre Imp (SF)", "Pre Comp (SF)", "Pre Nat (SF)",
        "Pre Total Within (SF)",
        "Post Imp (SF)", "Post Comp (SF)", "Post Nat (SF)", "Post BMP (SF)",
        "Post Total Within (SF)",
        "SWRv Required (CF)",
        "Area Match?",
    ]
    for i, h in enumerate(expected, 1):
        assert ws.cell(row=r, column=i).value == h, f"SDA header col {i}"


def test_cda_section_headers(wb):
    ws = wb["Area_Summary"]
    r = area_summary.CDA_HEADER_ROW
    expected = [
        "CDA_ID", "SDA_ID",
        "Pre Total Within (SF)", "Post Total Within (SF)",
        "Max BMP Credit (CF) — 1.7″ runoff", "Area Match?",
    ]
    for i, h in enumerate(expected, 1):
        assert ws.cell(row=r, column=i).value == h, f"CDA header col {i}"


def _ns(f):
    return f.replace(" ", "")


def test_sda_totals_formulas(wb):
    ws = wb["Area_Summary"]
    r1 = area_summary.SDA_FIRST_DATA_ROW
    # Pre Total Within = B + C + D; Post Total Within = F + G + H + I
    # (both blank when the auto-listed ID slot is empty)
    assert f"B{r1}+C{r1}+D{r1}" in ws.cell(row=r1, column=5).value
    assert f"F{r1}+G{r1}+H{r1}+I{r1}" in ws.cell(row=r1, column=10).value


def test_sda_ids_auto_listed_from_sda_proposed(wb):
    """SDA_IDs are the distinct non-blank IDs used on SDA_Proposed (any
    naming scheme), in first-appearance order -- not fixed SDA-1..SDA-20."""
    ws = wb["Area_Summary"]
    for r in (area_summary.SDA_FIRST_DATA_ROW, area_summary.SDA_LAST_DATA_ROW):
        f = _ns(ws.cell(row=r, column=1).value)
        assert f.startswith("=")
        assert "SDA_Proposed!$A$4:$A$103" in f.replace("'", "")
        assert "COUNTIF" in f
        assert f"$A${area_summary.SDA_HEADER_ROW}:A{r-1}" in f
        assert f.startswith("=IFERROR(") and f.endswith(',"")')


def test_cda_ids_auto_listed_from_cda_proposed(wb):
    ws = wb["Area_Summary"]
    for r in (area_summary.CDA_FIRST_DATA_ROW, area_summary.CDA_LAST_DATA_ROW):
        f = _ns(ws.cell(row=r, column=1).value)
        assert f.startswith("=")
        assert "CDA_Proposed!$A$4:$A$103" in f.replace("'", "")
        assert "COUNTIF" in f
        assert f"$A${area_summary.CDA_HEADER_ROW}:A{r-1}" in f


def test_blank_id_rows_are_blank_not_flagged(wb):
    """Every data column on an exhausted ID slot must be guarded so the
    Area Match column cannot falsely flag and SUMIFS("") cannot sum
    blank-ID input rows."""
    ws = wb["Area_Summary"]
    r = area_summary.SDA_FIRST_DATA_ROW
    for c in range(2, area_summary.SDA_LAST_COL + 1):
        assert _ns(ws.cell(row=r, column=c).value).startswith(f'=IF($A{r}="","",'), c
    r = area_summary.CDA_FIRST_DATA_ROW
    for c in range(2, area_summary.CDA_LAST_COL + 1):
        assert _ns(ws.cell(row=r, column=c).value).startswith(f'=IF($A{r}="","",'), c


def test_existing_ids_missing_from_proposed_warning(wb):
    """Row 2 carries COUNTIF checks flagging Existing IDs absent from Proposed
    (those rows never get an Area_Summary row)."""
    ws = wb["Area_Summary"]
    texts = [_ns(str(ws.cell(row=2, column=c).value or "")) for c in range(1, 13)]
    sda_chk = [t for t in texts if "SDA_Existing" in t and "SDA_Proposed" in t]
    cda_chk = [t for t in texts if "CDA_Existing" in t and "CDA_Proposed" in t]
    assert sda_chk and "COUNTIF" in sda_chk[0]
    assert cda_chk and "COUNTIF" in cda_chk[0]


def test_cda_land_cover_check_summary_cell(wb):
    """Row 2 (col M) rolls up CDA_Proposed col K: counts flagged rows."""
    ws = wb["Area_Summary"]
    f = _ns(ws.cell(row=2, column=13).value)
    assert "COUNTIF('CDA_Proposed'!$K$4:$K$103,\"⚠*\")" in f, f
    assert "COUNTIF('CDA_Existing'!$K$4:$K$103,\"⚠*\")" in f, f
    assert "✓" in f and "⚠" in f


def test_sda_cda_input_id_columns_are_free_text(wb):
    """The input sheets' own ID column (A) must not be restricted to the
    summary lists (that would be circular)."""
    for name in ("SDA_Existing", "SDA_Proposed", "CDA_Existing", "CDA_Proposed"):
        for dv in wb[name].data_validations.dataValidation:
            assert not any(str(rng).startswith("A") for rng in dv.sqref.ranges), name


def test_sda_area_match_uses_pre_vs_post(wb):
    """SDA Area Match compares col E (Pre Total) to col J (Post Total) in same row."""
    ws = wb["Area_Summary"]
    r = area_summary.SDA_FIRST_DATA_ROW
    f = ws.cell(row=r, column=12).value
    assert "ABS" in f and f"J{r}" in f and f"E{r}" in f
    assert '"OK"' in f and '"⚠ MISMATCH"' in f


def _cda_cover_sumifs(r, land_use):
    rng = lambda c: f"'CDA_Proposed'!${c}$4:${c}$103"
    return (f"VLOOKUP(\"{land_use}\",PARAMS_Rv,2,FALSE)*"
            f"SUMIFS({rng('E')},{rng('A')},A{r},{rng('C')},\"{land_use}\")")


def test_cda_max_bmp_credit_matches_official_runoff_weighting(wb):
    """Max BMP Credit = 1.7/12 × Σ Rv_lu × CDA area_lu (Within LOD), the
    official General Retention Calculator '2. BMP Data' col P:
    1.7/12*(0*J + 0.25*K + 0.95*SUM(L:M)). Rv comes from PARAMS_Rv
    (0 / 0.25 / 0.95 / 0.95 / 0.95), not a flat 1.0 on every square foot."""
    ws = wb["Area_Summary"]
    r = area_summary.CDA_FIRST_DATA_ROW
    lus = ["Natural (Woods)", "Compacted (Open Space)",
           "Impervious Vehicular", "Impervious Non-Vehicular", "BMP"]
    body = "+".join(_cda_cover_sumifs(r, lu) for lu in lus)
    assert ws.cell(row=r, column=5).value == f'=IF($A{r}="","",1.7/12*({body}))'
    assert len(ws.cell(row=r, column=5).value) < 8192


def test_params_rv_matches_official_max_credit_coefficients(wb):
    """The official col P weights are 0 natural, 0.25 compacted, 0.95
    impervious and 0.95 BMP cover — PARAMS_Rv must carry the same values."""
    ws = wb["PARAMS"]
    rv = {ws.cell(r, 1).value: ws.cell(r, 2).value for r in range(7, 12)}
    assert rv == {"Impervious Vehicular": 0.95, "Impervious Non-Vehicular": 0.95,
                  "Compacted (Open Space)": 0.25, "Natural (Woods)": 0.0,
                  "BMP": 0.95}


def test_cda_area_match_uses_vlookup_or_direct(wb):
    """Rows match by row position (both halves populated from same ID list),
    so a direct ABS comparison is fine — but formula must still be wrapped
    in IFERROR and compare Pre vs. Post."""
    ws = wb["Area_Summary"]
    r = area_summary.CDA_FIRST_DATA_ROW
    f = ws.cell(row=r, column=6).value
    assert "IFERROR" in f
    assert f"C{r}" in f and f"D{r}" in f
    assert '"⚠ MISMATCH"' in f


def test_sda_ids_named_range_points_to_area_summary(wb):
    names = {dn.name: dn.attr_text for dn in wb.defined_names.values()}
    assert "SDA_IDs" in names
    assert "Area_Summary" in names["SDA_IDs"]
    assert f"$A${area_summary.SDA_FIRST_DATA_ROW}" in names["SDA_IDs"]
    assert f"$A${area_summary.SDA_LAST_DATA_ROW}" in names["SDA_IDs"]


def test_cda_ids_named_range_points_to_area_summary(wb):
    names = {dn.name: dn.attr_text for dn in wb.defined_names.values()}
    assert "CDA_IDs" in names
    assert "Area_Summary" in names["CDA_IDs"]
    assert f"$A${area_summary.CDA_FIRST_DATA_ROW}" in names["CDA_IDs"]
    assert f"$A${area_summary.CDA_LAST_DATA_ROW}" in names["CDA_IDs"]


def test_sda_sumifs_reads_existing_and_proposed(wb):
    """SDA section pulls Pre totals from SDA_Existing and Post from SDA_Proposed."""
    ws = wb["Area_Summary"]
    r = area_summary.SDA_FIRST_DATA_ROW
    pre_imp  = ws.cell(row=r, column=2).value
    post_imp = ws.cell(row=r, column=6).value
    assert "'SDA_Existing'" in pre_imp
    assert "'SDA_Proposed'" in post_imp
    # Input range covers rows 4..103 (DEFAULT_N_ROWS=100).
    assert "$E$4:$E$103" in pre_imp
    assert "$E$4:$E$103" in post_imp


def test_section_sizes_match_n_summary_rows(wb):
    """Each section must expose exactly N_SUMMARY_ROWS placeholder rows."""
    ws = wb["Area_Summary"]
    sda_rows = area_summary.SDA_LAST_DATA_ROW - area_summary.SDA_FIRST_DATA_ROW + 1
    cda_rows = area_summary.CDA_LAST_DATA_ROW - area_summary.CDA_FIRST_DATA_ROW + 1
    assert sda_rows == area_summary.N_SUMMARY_ROWS == 20
    assert cda_rows == area_summary.N_SUMMARY_ROWS == 20
    # Confirm the last slot of each section is an auto-list formula
    assert "COUNTIF" in ws.cell(row=area_summary.SDA_LAST_DATA_ROW, column=1).value
    assert "COUNTIF" in ws.cell(row=area_summary.CDA_LAST_DATA_ROW, column=1).value
