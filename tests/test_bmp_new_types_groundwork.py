"""Shared groundwork for the five new BMP types (plan 2026-12-18, Task 1).

PARAMS Section 12 (PARAMS_BMP2, rows 95-106) and the BMP columns CI..CZ (CY-CZ: Type Check helpers)
are added. Every existing formula stays byte-identical; the type tasks
(tests/test_bmp_grass_channel.py, ...) append their own arms and dropdown
names after the existing ones.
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
    """J / S / Z stay byte-identical. AP keeps the legacy arms verbatim; each
    activated PARAMS_BMP2 type nests its arms in place of the "" tail."""
    ws = wb["BMP"]
    param_col = {10: 5, 19: 3, 26: 4, 42: 6}[col]
    new_rows = [e for e in bmp.BMP_PARAM_ROWS if e[3] == "PARAMS_BMP2"]
    for r in (6, 30, 55):
        want = _legacy_ifs_bmp_param(f"D{r}", f"E{r}", param_col)
        if col == 42 and new_rows:
            inner = bmp._ifs_bmp_param(f"D{r}", f"E{r}", param_col, rows=new_rows)
            inner = inner[len("=IFERROR("):-len(',"")')]
            want = want.replace('""', inner, 1)
        assert ws.cell(r, col).value == want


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
    ("CY", "Type Check ✗",                  "AUTO"),
    ("CZ", "Type Check ⚠",                  "AUTO"),
]


def test_bmp_sheet_is_104_columns(wb):
    assert bmp.N_COLS == 104
    assert len(bmp.HEADERS) == 104 and len(bmp.ROW5_TAGS) == 104
    assert wb["BMP"].max_column == 104


@pytest.mark.parametrize("letter,header,tag", NEW_COLS, ids=[c[0] for c in NEW_COLS])
def test_new_column_header_and_tag(wb, letter, header, tag):
    ws = wb["BMP"]
    assert ws[f"{letter}4"].value == header
    assert ws[f"{letter}5"].value == tag


# AUTO columns that a type task has filled with a formula.
FORMULA_COLS = {89, 91, 92, 95, 98, 99, 100, 101, 103, 104}   # CK / CM GR ŋ defaults, CN GR Sv; CQ Disconnection Rv;
# CT / CU Infiltration Ksat / ηr defaults, CV dmax, CW Sv; CY / CZ Type Checks


def test_new_columns_data_cells_blank(wb):
    # Input columns (CX) carry input styling but no value or default.
    ws = wb["BMP"]
    for r in range(6, 56):
        for c in range(87, 105):
            if c in FORMULA_COLS:
                assert str(ws.cell(r, c).value).startswith("="), ws.cell(r, c).coordinate
                continue
            assert ws.cell(r, c).value is None, ws.cell(r, c).coordinate


@pytest.mark.parametrize("start,end,word", [
    (87, 92, "Green Roof"),
    (93, 93, "Rainwater Harvesting"),
    (94, 95, "Disconnection"),
    (96, 101, "Infiltration"),
    (102, 102, "Grass Channel"),
    (103, 104, "Type Check"),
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


def test_type_and_subtype_dropdowns_keep_existing_names_first(wb):
    """Each type task appends its names; the existing ones keep their order."""
    ws = wb["BMP"]
    assert _dv_for(ws, "D").formula1.startswith(
        '"Permeable Pavement,Bioretention,Dry Swale,Wet Swale,'
        'Planted Trees,Preserve Trees')
    assert _dv_for(ws, "E").formula1.startswith(
        '"Enhanced,Underdrained Enhanced,Standard,Enhanced w/ Underdrain,—')


# ── Review follow-ups: index safety, J/S/Z isolation, single row source ───

import re
from pathlib import Path

import openpyxl

from workbook.builders import params as params_builder

REPO = Path(__file__).resolve().parent.parent


def _first_row(wb, name):
    m = re.match(r"^'PARAMS'!\$A\$(\d+):\$G\$(\d+)$", wb.defined_names[name].attr_text)
    assert m, wb.defined_names[name].attr_text
    return int(m.group(1)), int(m.group(2))


def test_every_bmp_param_row_points_at_its_params_row(wb):
    ws = wb["PARAMS"]
    for bmp_type, sub_type, idx, rng in bmp.BMP_PARAM_ROWS:
        first, last = _first_row(wb, rng)
        r = first + idx - 1
        assert first <= r <= last, (bmp_type, sub_type, idx, rng)
        assert (ws.cell(r, 1).value, ws.cell(r, 2).value) == (bmp_type, sub_type), (
            f"{rng} index {idx} → PARAMS row {r} holds "
            f"{ws.cell(r, 1).value!r}/{ws.cell(r, 2).value!r}")


def test_bmp2_entry_indexes_params_bmp2_rows(wb):
    ws = wb["PARAMS"]
    first, _last = _first_row(wb, "PARAMS_BMP2")
    for i, row in enumerate(params_builder.BMP2_ROWS):
        entry = bmp.bmp2_entry(row[0], row[1])
        assert entry == (row[0], row[1], i + 1, "PARAMS_BMP2")
        r = first + entry[2] - 1
        assert (ws.cell(r, 1).value, ws.cell(r, 2).value) == (row[0], row[1])
    with pytest.raises(KeyError):
        bmp.bmp2_entry("Green Roof", "Nope")


def test_params_bmp_only_holds_just_params_bmp_entries():
    assert bmp._PARAMS_BMP_ONLY == [e for e in bmp.BMP_PARAM_ROWS if e[3] == "PARAMS_BMP"]
    assert bmp._PARAMS_BMP_ONLY[:8] == [e + ("PARAMS_BMP",) for e in _LEGACY_ROWS]


_LEGACY_ROWS = [
    ("Permeable Pavement", "Enhanced",                1),
    ("Permeable Pavement", "Underdrained Enhanced",   2),
    ("Bioretention",       "Standard",                3),
    ("Bioretention",       "Enhanced",                4),
    ("Bioretention",       "Enhanced w/ Underdrain",  5),
    ("Dry Swale",          "—",                       6),
    ("Wet Swale",          "—",                       7),
    ("Permeable Pavement", "Standard",                8),
]


def _legacy_cascade(cell_type, cell_sub, param_col, fallback='""'):
    """Old PARAMS_BMP nested IF with `fallback` as the innermost else."""
    result = fallback
    for bmp_type, sub_type, idx in reversed(_LEGACY_ROWS):
        cond = f'AND({cell_type}="{bmp_type}",{cell_sub}="{sub_type}")'
        result = f'IF({cond},INDEX(PARAMS_BMP,{idx},{param_col}),{result})'
    return result


def _expected_ap(r, rows):
    """AP = the legacy arms first, then any later BMP_PARAM_ROWS arms nested
    in place of the legacy "" fallback (the IF cascade is built inside-out,
    so appended entries become the innermost arms)."""
    assert [e[:3] for e in rows[:8]] == _LEGACY_ROWS
    tail = '""'
    for t, s, idx, rng in reversed(rows[8:]):
        tail = f'IF(AND(D{r}="{t}",E{r}="{s}"),INDEX({rng},{idx},6),{tail})'
    return f'=IFERROR({_legacy_cascade(f"D{r}", f"E{r}", 6, tail)},"")'


def _build_rows(r=6):
    w = openpyxl.Workbook()
    ws = w.active
    bmp._populate_pp_bio_stack(ws, r)
    bmp._populate_outputs(ws, r)
    return ws


def test_ap_keeps_legacy_arms_first(wb):
    ws = wb["BMP"]
    for r in (6, 55):
        assert ws.cell(r, 42).value == _expected_ap(r, bmp.BMP_PARAM_ROWS)


def test_new_entries_extend_ap_only(monkeypatch):
    extra = [bmp.bmp2_entry("Grass Channel", "—"),
             bmp.bmp2_entry("Grass Channel", "Amended Soils")]
    monkeypatch.setattr(bmp, "BMP_PARAM_ROWS", bmp.BMP_PARAM_ROWS + extra)
    ws = _build_rows()
    # J / S / Z never see PARAMS_BMP2 arms.
    for col, pcol in ((10, 5), (19, 3), (26, 4)):
        assert ws.cell(6, col).value == f'=IFERROR({_legacy_cascade("D6", "E6", pcol)},"")'
    ap = ws.cell(6, 42).value
    assert ap == _expected_ap(6, bmp.BMP_PARAM_ROWS)
    assert 'INDEX(PARAMS_BMP2,11,6)' in ap and 'INDEX(PARAMS_BMP2,12,6)' in ap


def test_params_bmp_keys_unique(wb):
    ws = wb["PARAMS"]
    keys = []
    for name in ("PARAMS_BMP", "PARAMS_BMP2"):
        first, last = _first_row(wb, name)
        keys += [(ws.cell(r, 1).value, ws.cell(r, 2).value) for r in range(first, last + 1)]
    assert len(keys) == 20
    assert len(set(keys)) == len(keys), keys


def test_params_bmp2_rows_single_source(wb):
    first = params_builder.BMP2_FIRST_ROW
    last = params_builder.BMP2_LAST_ROW
    assert first == 95
    assert last == first + len(params_builder.BMP2_ROWS) - 1 == 106
    assert _first_row(wb, "PARAMS_BMP2") == (first, last)


@pytest.mark.parametrize("app", ["summary_calculator", "education", "comp_sheets", "populator"])
def test_parsers_pin_the_params_rows(app):
    src = (REPO / app / "src" / "parse.mjs").read_text(encoding="utf-8")
    want2 = f"export const PARAMS_BMP2_ROWS = [{params_builder.BMP2_FIRST_ROW}, {params_builder.BMP2_LAST_ROW}];"
    assert want2 in src
    assert "export const PARAMS_BMP_ROWS = [36, 43];" in src


def test_greek_header_glyphs_match_doee():
    """CK / CM / CU spell the symbols exactly as the official SWMP-BMP Calc:
    '3.2 Green Roof' B31 'ŋ1' / B33 'ŋ2' (U+014B eng) and '3.8 Infiltration'
    B41 'ηr' (U+03B7 eta)."""
    import warnings
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        calc = openpyxl.load_workbook(REPO / "populator" / "blanks" / "swmp-bmp-calc.xlsm",
                                      keep_vba=True)
    hdr = dict(zip(range(1, bmp.N_COLS + 1), bmp.HEADERS))
    assert calc["3.2 Green Roof"]["B31"].value.strip() in hdr[89]   # CK
    assert calc["3.2 Green Roof"]["B33"].value.strip() in hdr[91]   # CM
    assert calc["3.8 Infiltration"]["B41"].value.strip() in hdr[99]  # CU
    assert "ŋ1" in hdr[89] and "ŋ2" in hdr[91] and "ηr" in hdr[99]
