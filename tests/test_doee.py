"""Tests for the four DOEE compliance mirror sheets."""
import pytest
import openpyxl

from workbook.builders import params, project, sda, cda, bmp, doee, area_summary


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
    doee.build_doee_sda(w)
    doee.build_doee_bmp_data(w)
    doee.build_doee_detention(w)
    doee.build_doee_compliance(w)
    return w


def test_all_four_doee_sheets_exist(wb):
    for name in ("DOEE_SDA", "DOEE_BMP_DATA", "DOEE_DETENTION", "DOEE_COMPLIANCE"):
        assert name in wb.sheetnames


def test_doee_sda_rows(wb):
    ws = wb["DOEE_SDA"]
    # Ten SDA rows auto-pulled from Area_Summary SDA section via ='Area_Summary'!A5
    sda_refs = []
    for r in range(1, 50):
        v = ws.cell(row=r, column=1).value
        if isinstance(v, str) and ("SDA" in v or "Area_Summary" in v):
            sda_refs.append(v)
    assert any("Area_Summary" in s for s in sda_refs), (
        f"DOEE_SDA col A should pull labels from Area_Summary; got: {sda_refs[:5]}")


def test_doee_sda_swrv_formula(wb):
    ws = wb["DOEE_SDA"]
    # Column L should contain SWRv Required (CF)
    header = None
    for c in range(1, 20):
        if ws.cell(row=3, column=c).value and "SWRv" in str(ws.cell(row=3, column=c).value):
            header = c
            break
    assert header is not None, "SWRv column not found"


def test_doee_bmp_data_pulls_from_bmp_sheet(wb):
    ws = wb["DOEE_BMP_DATA"]
    found = False
    for row in ws.iter_rows():
        for cell in row:
            v = cell.value
            if isinstance(v, str) and "'BMP'" in v:
                found = True
    assert found


def test_doee_detention_uses_params_cn(wb):
    ws = wb["DOEE_DETENTION"]
    # At least one formula references PARAMS_DetentionCN or detention storm
    found = False
    for row in ws.iter_rows():
        for cell in row:
            v = cell.value
            if isinstance(v, str) and ("PARAMS_Detention" in v or "3.14" in v or "5.23" in v):
                found = True
    assert found


def test_doee_compliance_pass_fail(wb):
    ws = wb["DOEE_COMPLIANCE"]
    found_pass = False
    for row in ws.iter_rows():
        for cell in row:
            v = cell.value
            if isinstance(v, str) and ("PASS" in v or "✓" in v):
                found_pass = True
    assert found_pass


def _full_wb():
    w = openpyxl.Workbook()
    w.remove(w.active)
    params.build_params_sheet(w)
    project.build_project_sheet(w)
    sda.build_sda_existing_sheet(w, n_rows=50)
    sda.build_sda_proposed_sheet(w, n_rows=50)
    cda.build_cda_existing_sheet(w, n_rows=50)
    cda.build_cda_proposed_sheet(w, n_rows=50)
    bmp.build_bmp_sheet(w, n_rows=50)
    doee.build_doee_sda(w)
    doee.build_doee_bmp_data(w)
    return w


def test_doee_bmp_data_cda_sumifs_reads_post_within_column():
    """DOEE_BMP_DATA land-cover SUMIFS must point at CDA_Proposed col E (post within)."""
    ws = _full_wb()["DOEE_BMP_DATA"]
    saw_e_proposed = False
    for row in ws.iter_rows():
        for c in row:
            v = c.value
            if not isinstance(v, str) or "'CDA_Proposed'!" not in v:
                continue
            assert "'CDA_Proposed'!$G$" not in v, (
                f"stale old post-within $G at {c.coordinate}: {v}"
            )
            if "'CDA_Proposed'!$E$" in v:
                saw_e_proposed = True
    assert saw_e_proposed, "no CDA_Proposed post-within $E SUMIFS emitted on DOEE_BMP_DATA"


def test_doee_detention_bmp_sheet_exists_with_24_cols():
    """DOEE_DETENTION_BMP: 2020 Compliance Calc methodology at CDA level, 24 cols
    (adds DA, BMP Sv, Adj Q, Adj CN per storm, plus a 100-yr block)."""
    w = openpyxl.Workbook()
    w.remove(w.active)
    params.build_params_sheet(w)
    project.build_project_sheet(w)
    sda.build_sda_existing_sheet(w, n_rows=50)
    sda.build_sda_proposed_sheet(w, n_rows=50)
    cda.build_cda_existing_sheet(w, n_rows=50)
    cda.build_cda_proposed_sheet(w, n_rows=50)
    bmp.build_bmp_sheet(w, n_rows=50)
    doee.build_doee_sda(w)
    doee.build_doee_detention(w)
    doee.build_doee_detention_bmp(w)
    assert "DOEE_DETENTION_BMP" in w.sheetnames
    ws = w["DOEE_DETENTION_BMP"]
    expected = [
        "CDA Number", "BMP Name", "SDA Number",
        "Pre CN", "Post CN", "DA (SF)", "BMP Sv (CF)",
        "2-yr Rain (in)", "2-yr Pre Q (in)", "2-yr Post Q (in)", "2-yr Adj Q (in)",
        "2-yr Adj CN", "2-yr Det Req'd?",
        "15-yr Rain (in)", "15-yr Pre Q (in)", "15-yr Post Q (in)", "15-yr Adj Q (in)",
        "15-yr Adj CN", "15-yr Det Req'd?",
        "100-yr Rain (in)", "100-yr Pre Q (in)", "100-yr Post Q (in)", "100-yr Adj Q (in)",
        "100-yr Adj CN",
    ]
    for i, h in enumerate(expected, 1):
        assert ws.cell(row=3, column=i).value == h, f"header col {i}"


def test_doee_detention_bmp_rows_fully_formula_driven():
    """One row per Area_Summary CDA slot (rows 4..23 for the 20 slots at
    Area_Summary rows 28..47): col A lists the distinct CDA IDs dynamically
    (references the Area_Summary CDA ID slots, not hard-coded IDs); every
    other column is a formula that blanks out when the ID slot is empty."""
    w = openpyxl.Workbook()
    w.remove(w.active)
    params.build_params_sheet(w)
    project.build_project_sheet(w)
    sda.build_sda_existing_sheet(w, n_rows=50)
    sda.build_sda_proposed_sheet(w, n_rows=50)
    cda.build_cda_existing_sheet(w, n_rows=50)
    cda.build_cda_proposed_sheet(w, n_rows=50)
    bmp.build_bmp_sheet(w, n_rows=50)
    doee.build_doee_sda(w)
    doee.build_doee_detention(w)
    doee.build_doee_detention_bmp(w)
    ws = w["DOEE_DETENTION_BMP"]
    n_slots = area_summary.CDA_LAST_DATA_ROW - area_summary.CDA_FIRST_DATA_ROW + 1
    assert n_slots == 20
    for i in range(n_slots):
        r = 4 + i
        a = ws.cell(row=r, column=1).value
        slot = f"Area_Summary'!A{area_summary.CDA_FIRST_DATA_ROW + i}"
        assert isinstance(a, str) and a.startswith("="), f"A{r} must be a formula: {a!r}"
        assert slot in a, f"A{r} must reference the Area_Summary CDA slot {slot}: {a!r}"
        assert '""' in a, f"A{r} must yield \"\" for an empty slot: {a!r}"
        for c in range(2, 25):
            v = ws.cell(row=r, column=c).value
            assert isinstance(v, str) and v.startswith("="), (
                f"row {r} col {c} should be a formula; got {v!r}"
            )
            assert v.startswith(f'=IF($A{r}="",""'), (
                f"row {r} col {c} must be blank-safe on an empty ID; got {v[:40]!r}"
            )


def test_doee_detention_bmp_lookups_span_all_cda_slots():
    """Cols C (SDA) and F (DA) INDEX/MATCH over the full Area_Summary CDA
    section, and nothing sits below the last slot row."""
    w = openpyxl.Workbook()
    w.remove(w.active)
    params.build_params_sheet(w)
    project.build_project_sheet(w)
    sda.build_sda_existing_sheet(w)
    sda.build_sda_proposed_sheet(w)
    cda.build_cda_existing_sheet(w)
    cda.build_cda_proposed_sheet(w)
    area_summary.build_area_summary(w)
    bmp.build_bmp_sheet(w, n_rows=50)
    doee.build_doee_detention_bmp(w)
    ws = w["DOEE_DETENTION_BMP"]
    first, last = area_summary.CDA_FIRST_DATA_ROW, area_summary.CDA_LAST_DATA_ROW
    last_row = 4 + (last - first)
    for r in (4, last_row):
        for c in (3, 6):
            v = ws.cell(row=r, column=c).value
            assert f"$A${first}:$A${last}" in v, f"{ws.cell(row=r, column=c).coordinate}: {v[:120]!r}"
    assert ws.max_row == last_row
    assert ws.cell(row=last_row + 1, column=1).value is None


def test_doee_detention_bmp_lists_more_than_ten_cdas(tmp_path):
    """A project with 12 CDAs: all 12 Area_Summary slots that hold an ID
    have a DOEE_DETENTION_BMP row (CDAs 11 and 12 were dropped before)."""
    from workbook.__main__ import build_workbook
    w = build_workbook()
    ws_c = w["CDA_Proposed"]
    for k in range(12):
        r = 4 + k
        ws_c.cell(r, 1).value = f"CDA-{k + 1}"
        ws_c.cell(r, 2).value = "SDA-1"
        ws_c.cell(r, 3).value = "Impervious Vehicular"
        ws_c.cell(r, 5).value = 1000
    path = tmp_path / "twelve.xlsx"
    w.save(path)
    w = openpyxl.load_workbook(path)
    ws = w["DOEE_DETENTION_BMP"]
    a_slots = [ws.cell(row=4 + k, column=1).value for k in range(12)]
    for k, a in enumerate(a_slots):
        assert f"'Area_Summary'!A{area_summary.CDA_FIRST_DATA_ROW + k}" in a, a
        # The Area_Summary slot it mirrors is the distinct-ID formula.
        slot = w["Area_Summary"].cell(area_summary.CDA_FIRST_DATA_ROW + k, 1).value
        assert "'CDA_Proposed'!$A$4:$A$103" in slot


def test_doee_detention_bmp_pre_cn_uses_cda_existing_col_e():
    """Pre CN composite must SUMIFS 'CDA_Existing'!$E (Area Within LOD, pre-development).
    Post CN composite must SUMIFS 'CDA_Proposed'!$E (Area Within LOD, proposed).
    Neither should reference the old unified 'CDA'! sheet."""
    w = openpyxl.Workbook()
    w.remove(w.active)
    params.build_params_sheet(w)
    project.build_project_sheet(w)
    sda.build_sda_existing_sheet(w, n_rows=50)
    sda.build_sda_proposed_sheet(w, n_rows=50)
    cda.build_cda_existing_sheet(w, n_rows=50)
    cda.build_cda_proposed_sheet(w, n_rows=50)
    bmp.build_bmp_sheet(w, n_rows=50)
    doee.build_doee_sda(w)
    doee.build_doee_detention(w)
    doee.build_doee_detention_bmp(w)
    ws = w["DOEE_DETENTION_BMP"]
    pre_cn = ws.cell(row=4, column=4).value  # Pre CN first row
    # Input range is now 4..103 (DEFAULT_N_ROWS=100 in sda.py).
    assert "'CDA_Existing'!$E$4:$E$103" in pre_cn, f"pre CN wrong: {pre_cn}"
    assert "'CDA_Proposed'" not in pre_cn, f"pre CN must not ref CDA_Proposed: {pre_cn}"
    post_cn = ws.cell(row=4, column=5).value
    assert "'CDA_Proposed'!$E$4:$E$103" in post_cn, f"post CN wrong: {post_cn}"
    assert "'CDA_Existing'" not in post_cn, f"post CN must not ref CDA_Existing: {post_cn}"


def test_doee_detention_sheets_have_user_note():
    """Both DOEE_DETENTION (SDA) and DOEE_DETENTION_BMP (CDA) carry a user note on row 2."""
    w = openpyxl.Workbook()
    w.remove(w.active)
    params.build_params_sheet(w)
    project.build_project_sheet(w)
    sda.build_sda_existing_sheet(w, n_rows=50)
    sda.build_sda_proposed_sheet(w, n_rows=50)
    cda.build_cda_existing_sheet(w, n_rows=50)
    cda.build_cda_proposed_sheet(w, n_rows=50)
    bmp.build_bmp_sheet(w, n_rows=50)
    doee.build_doee_sda(w)
    doee.build_doee_detention(w)
    doee.build_doee_detention_bmp(w)
    for sheet in ("DOEE_DETENTION", "DOEE_DETENTION_BMP"):
        note = w[sheet].cell(row=2, column=1).value
        assert note and "Within LOD" in note and "project-specific" in note.lower(), (
            f"{sheet} row-2 note missing or incomplete: {note!r}"
        )


def test_sda_compliance_summary_block(wb):
    """The per-SDA compliance summary lives on DOEE_COMPLIANCE (not under the
    BMP table, as first planned): one row per SDA slot (4-23) comparing SWRv
    required with the SDA's Rv applied (BMP col AS), plus a SITE TOTAL row."""
    ws = wb["DOEE_COMPLIANCE"]
    assert [ws.cell(3, c).value for c in range(1, 6)] == [
        "SDA Number", "SWRv Required (CF)", "Rv Provided (CF)", "% Met", "Status"]
    for r in range(4, 24):
        assert f"'DOEE_SDA'!L{r}" in ws.cell(r, 2).value
        provided = ws.cell(r, 3).value
        assert "SUMIFS('BMP'!$AS$6:$AS$55,'BMP'!$B$6:$B$55" in provided
        # Status: SWRv shortfall first, then DOEE's Minimum Requirements (col N).
        assert f'IF(C{r}<B{r},"✗ FAIL"' in ws.cell(r, 5).value
        assert f'N{r}="No"' in ws.cell(r, 5).value
    assert ws["A25"].value == "SITE TOTAL"
    assert ws["B25"].value == "=SUM(B4:B23)" and ws["C25"].value == "=SUM(C4:C23)"
