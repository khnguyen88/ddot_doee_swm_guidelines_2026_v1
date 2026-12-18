"""Shared groundwork for the five new BMP types (plan 2026-12-18, Task 1).

PARAMS Section 12 (PARAMS_BMP2, rows 95-106) and the BMP input columns CI..CX
are added, but no new type is credited yet: every existing formula stays
byte-identical, and the D / E dropdowns keep their current names.
"""
import pytest
from openpyxl.utils import get_column_letter

from workbook.builders import bmp


# ── PARAMS Section 12 ─────────────────────────────────────────────────────

EM = "—"
PARAMS_BMP2_EXPECTED = [
    # row, type, sub-type, n_media, n_gravel, n_reservoir, ret. mult., drawdown
    (95,  "Green Roof", "Extensive",                        EM, EM, EM,   1.0, EM),
    (96,  "Green Roof", "Intensive",                        EM, EM, EM,   1.0, EM),
    (97,  "Green Roof", "Intensive Irrigated",              EM, EM, EM,   1.0, EM),
    (98,  "Rainwater Harvesting", "—",                      EM, EM, EM,   1.0, EM),
    (99,  "Impervious Surface Disconnection", "D-1 (A/B)",  EM, EM, EM,   1.0, EM),
    (100, "Impervious Surface Disconnection", "D-1 (C/D)",  EM, EM, EM,   1.0, EM),
    (101, "Impervious Surface Disconnection", "D-2",        EM, EM, EM,   1.0, EM),
    (102, "Impervious Surface Disconnection", "D-3",        EM, EM, EM,   1.0, EM),
    (103, "Infiltration", "Trench",                         EM, EM, 0.40, 1.0, 3),
    (104, "Infiltration", "Basin",                          EM, EM, 0.40, 1.0, 3),
    (105, "Grass Channel", "—",                             EM, EM, EM,   0.1, EM),
    (106, "Grass Channel", "Amended Soils",                 EM, EM, EM,   0.3, EM),
]


def test_params_bmp2_named_range(wb):
    assert wb.defined_names["PARAMS_BMP2"].attr_text == "'PARAMS'!$A$95:$G$106"
    # PARAMS_BMP itself does not move.
    assert wb.defined_names["PARAMS_BMP"].attr_text == "'PARAMS'!$A$36:$G$43"


def test_params_section_12_header_and_labels(wb):
    ws = wb["PARAMS"]
    assert ws.cell(93, 1).value == "BMP Design Parameters (cont.)"
    assert [ws.cell(94, c).value for c in range(1, 8)] == [
        "BMP Type", "Sub-Type", "n_media", "n_gravel", "n_reservoir",
        "Ret. Multiplier", "Max Drawdown (days)",
    ]
    # Rows 92 and 107 stay empty (spacer / end of sheet).
    assert all(ws.cell(92, c).value is None for c in range(1, 10))
    assert all(ws.cell(107, c).value is None for c in range(1, 10))


@pytest.mark.parametrize("row", PARAMS_BMP2_EXPECTED, ids=lambda r: f"row{r[0]}")
def test_params_bmp2_values(wb, row):
    ws = wb["PARAMS"]
    r, *want = row
    got = [ws.cell(r, c).value for c in range(1, 8)]
    for col, (g, w) in enumerate(zip(got, want), 1):
        if isinstance(w, float):
            assert g == pytest.approx(w), f"PARAMS!{get_column_letter(col)}{r}"
        else:
            assert g == w, f"PARAMS!{get_column_letter(col)}{r}: {g!r} != {w!r}"


# ── BMP_PARAM_ROWS / _ifs_bmp_param ───────────────────────────────────────

def _legacy_ifs_bmp_param(cell_type, cell_sub, param_col):
    """The pre-PARAMS_BMP2 generator, verbatim, over the 8 PARAMS_BMP rows."""
    legacy_rows = [
        ("Permeable Pavement", "Enhanced",                1),
        ("Permeable Pavement", "Underdrained Enhanced",   2),
        ("Bioretention",       "Standard",                3),
        ("Bioretention",       "Enhanced",                4),
        ("Bioretention",       "Enhanced w/ Underdrain",  5),
        ("Dry Swale",          "—",                       6),
        ("Wet Swale",          "—",                       7),
        ("Permeable Pavement", "Standard",                8),
    ]
    result = '""'
    for bmp_type, sub_type, idx in reversed(legacy_rows):
        condition = f'AND({cell_type}="{bmp_type}",{cell_sub}="{sub_type}")'
        result = f'IF({condition},INDEX(PARAMS_BMP,{idx},{param_col}),{result})'
    return f'=IFERROR({result},"")'


@pytest.mark.parametrize("col", [10, 19, 26, 42])  # J, S, Z, AP
def test_param_lookup_columns_byte_identical(wb, col):
    ws = wb["BMP"]
    param_col = {10: 5, 19: 3, 26: 4, 42: 6}[col]
    for r in (6, 30, 55):
        assert ws.cell(r, col).value == _legacy_ifs_bmp_param(
            f"D{r}", f"E{r}", param_col)


def test_bmp_param_rows_carry_range_names():
    for entry in bmp.BMP_PARAM_ROWS:
        assert len(entry) == 4
        _t, _s, idx, rng = entry
        assert rng in ("PARAMS_BMP", "PARAMS_BMP2")
        assert idx >= 1


def test_ifs_bmp_param_emits_params_bmp2_index():
    rows = [("Permeable Pavement", "Enhanced", 1, "PARAMS_BMP"),
            ("Grass Channel", "Amended Soils", 12, "PARAMS_BMP2")]
    f = bmp._ifs_bmp_param("D6", "E6", 6, rows=rows)
    assert f == (
        '=IFERROR(IF(AND(D6="Permeable Pavement",E6="Enhanced"),'
        'INDEX(PARAMS_BMP,1,6),'
        'IF(AND(D6="Grass Channel",E6="Amended Soils"),'
        'INDEX(PARAMS_BMP2,12,6),"")),"")'
    )


# ── New BMP columns CI..CX ────────────────────────────────────────────────

NEW_COLS = [
    ("CI", "GR SA (SF)",                    "USER"),
    ("CJ", "GR media d (in)",               "USER"),
    ("CK", "GR ŋ1 media MWR",               "AUTO + USER OK"),
    ("CL", "GR DL drainage layer (in)",     "USER"),
    ("CM", "GR ŋ2 drainage MWR",            "AUTO + USER OK"),
    ("CN", "GR Sv (CF)",                    "AUTO"),
    ("CO", "RWH Sv (CF)",                   "USER"),
    ("CP", "Disc SAp receiving area (SF)",  "USER"),
    ("CQ", "Disc Rv (CF)",                  "AUTO"),
    ("CR", "Infil SA (SF)",                 "USER"),
    ("CS", "Infil depth d (ft)",            "USER"),
    ("CT", "Infil Ksat (ft/d)",             "AUTO + USER OK"),
    ("CU", "Infil ηr",                      "AUTO + USER OK"),
    ("CV", "Infil dmax (ft)",               "AUTO"),
    ("CW", "Infil Sv (CF)",                 "AUTO"),
    ("CX", "GC Design-storm Sv (CF)",       "USER"),
]


def test_bmp_sheet_is_102_columns(wb):
    assert bmp.N_COLS == 102
    assert len(bmp.HEADERS) == 102 and len(bmp.ROW5_TAGS) == 102
    assert wb["BMP"].max_column == 102


@pytest.mark.parametrize("letter,header,tag", NEW_COLS, ids=[c[0] for c in NEW_COLS])
def test_new_column_header_and_tag(wb, letter, header, tag):
    ws = wb["BMP"]
    assert ws[f"{letter}4"].value == header
    assert ws[f"{letter}5"].value == tag


def test_new_columns_data_cells_blank(wb):
    ws = wb["BMP"]
    for r in range(6, 56):
        for c in range(87, 103):
            assert ws.cell(r, c).value is None, ws.cell(r, c).coordinate


@pytest.mark.parametrize("start,end,word", [
    (87, 92, "Green Roof"),
    (93, 93, "Rainwater Harvesting"),
    (94, 95, "Disconnection"),
    (96, 101, "Infiltration"),
    (102, 102, "Grass Channel"),
])
def test_new_zone_banners_and_dividers(wb, start, end, word):
    ws = wb["BMP"]
    assert word in (ws.cell(3, start).value or "")
    assert (start, end) in [(s, e) for s, e, _t in bmp.ZONE_BANNERS]
    for r in (3, 4, 5, 6, 55):
        assert ws.cell(r, end).border.right.style == "medium", (r, end)


def test_existing_zone_dividers_kept():
    assert bmp._ZONE_DIVIDER_COLS[:11] == (5, 13, 30, 33, 40, 46, 48, 57, 78, 81, 86)


# ── Dropdowns ─────────────────────────────────────────────────────────────

def _dv_for(ws, col_letter):
    for dv in ws.data_validations.dataValidation:
        if any(str(rng).startswith(f"{col_letter}6:") for rng in dv.sqref.ranges):
            return dv
    raise AssertionError(f"no validation on {col_letter}6")


@pytest.mark.parametrize("col", ["D", "E"])
def test_inline_list_formula1_within_excel_limit(wb, col):
    dv = _dv_for(wb["BMP"], col)
    assert len(dv.formula1) <= 255, f"{col}: {len(dv.formula1)} chars"


def test_type_and_subtype_dropdowns_unchanged(wb):
    ws = wb["BMP"]
    assert _dv_for(ws, "D").formula1 == (
        '"Permeable Pavement,Bioretention,Dry Swale,Wet Swale,'
        'Planted Trees,Preserve Trees"')
    assert _dv_for(ws, "E").formula1 == (
        '"Enhanced,Underdrained Enhanced,Standard,Enhanced w/ Underdrain,—"')
