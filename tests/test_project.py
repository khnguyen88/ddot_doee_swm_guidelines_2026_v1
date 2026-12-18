import pytest
import openpyxl

from workbook.builders import project


@pytest.fixture
def wb():
    w = openpyxl.Workbook()
    w.remove(w.active)
    project.build_project_sheet(w)
    return w


def test_project_sheet_exists(wb):
    assert "PROJECT" in wb.sheetnames


def test_project_field_labels(wb):
    ws = wb["PROJECT"]
    expected_labels = [
        (3,  "Project Name"),
        (4,  "Project Number"),
        (5,  "Sewer System (DOEE MS4 / CSS)"),
        (6,  "In AWDZ?"),
        (7,  "DOEE Plan Review No."),
        (8,  "Total LOD Area (SF)"),
        (9,  "Retention Target (in)"),
        (10, "EISA 438 Depth (in)"),
        (11, "Trigger Type"),
        (12, "EISA Section 438 Applies?"),
    ]
    for r, label in expected_labels:
        assert ws.cell(row=r, column=1).value == label, f"Row {r} label mismatch"


def test_retention_default(wb):
    ws = wb["PROJECT"]
    assert ws.cell(row=9, column=2).value == 1.2


def test_eisa_default(wb):
    ws = wb["PROJECT"]
    assert ws.cell(row=10, column=2).value == 1.7


def test_named_ranges_defined(wb):
    expected = {
        "PROJECT_Name":                "'PROJECT'!$B$3",
        "PROJECT_Number":              "'PROJECT'!$B$4",
        "PROJECT_MS4":                 "'PROJECT'!$B$5",
        "PROJECT_AWDZ":                "'PROJECT'!$B$6",
        "PROJECT_DOEEReview":          "'PROJECT'!$B$7",
        "PROJECT_TotalLOD":            "'PROJECT'!$B$8",
        "PROJECT_Rainfall_Retention":  "'PROJECT'!$B$9",
        "PROJECT_Rainfall_EISA":       "'PROJECT'!$B$10",
        "PROJECT_Trigger":             "'PROJECT'!$B$11",
        "PROJECT_EISA":                "'PROJECT'!$B$12",
    }
    names = {dn.name: dn.attr_text for dn in wb.defined_names.values()}
    for name, addr in expected.items():
        assert name in names, f"Missing named range: {name}"
        assert names[name] == addr


def test_rainfall_cell_comments(wb):
    ws = wb["PROJECT"]
    assert ws.cell(row=9, column=2).comment is not None, "Retention cell needs guidance comment"
    assert "MLD" in ws.cell(row=9, column=2).comment.text
    assert ws.cell(row=10, column=2).comment is not None, "EISA cell needs guidance comment"
    assert "95th percentile" in ws.cell(row=10, column=2).comment.text


def test_ms4_dropdown_is_doee_four_values(wb):
    """B5 offers exactly DOEE General Retention '1. Site Drainage Areas' D4's list."""
    ws = wb["PROJECT"]
    dvs = [dv for dv in ws.data_validations.dataValidation if "B5" in str(dv.sqref)]
    assert len(dvs) == 1
    assert dvs[0].formula1 == '"Tidal MS4,Non-tidal MS4,CSS w/ GI,CSS w/ tunnels"'
    assert ws.cell(row=5, column=2).comment is not None


def test_sewer_system_comment_matches_doee_formulas(wb):
    """Only "Tidal MS4" waives DOEE's 2-yr detention ('3. Detention' AD7);
    both MS4 values drive the minimum-requirement checks."""
    text = wb["PROJECT"]["B5"].comment.text
    assert "Only Tidal MS4 waives the 2-yr detention check" in text
    assert "Minimum Requirements" in text
    assert "and detention checks" not in text
