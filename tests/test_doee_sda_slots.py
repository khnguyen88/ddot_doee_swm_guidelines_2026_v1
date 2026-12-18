"""DOEE_SDA / DOEE_DETENTION / DOEE_COMPLIANCE carry one row per
Area_Summary SDA slot (20), every row blank-safe, and the SITE TOTAL row
sums all of them from below the last slot."""
import pytest

from workbook.__main__ import build_workbook
from workbook.builders import area_summary, doee

N = area_summary.SDA_LAST_DATA_ROW - area_summary.SDA_FIRST_DATA_ROW + 1
LAST = 4 + N - 1


@pytest.fixture(scope="module")
def wb():
    return build_workbook()


def test_slot_count_is_shared_constant():
    assert N == 20
    assert doee.N_SDA_SLOTS == N


@pytest.mark.parametrize("sheet,ncols", [
    ("DOEE_SDA", 15), ("DOEE_DETENTION", 22), ("DOEE_COMPLIANCE", 14)])
def test_rows_cover_every_sda_slot_and_are_blank_safe(wb, sheet, ncols):
    ws = wb[sheet]
    for i in range(N):
        r = 4 + i
        a = ws.cell(r, 1).value
        assert isinstance(a, str) and a.startswith("=IF("), f"{sheet}!A{r}: {a!r}"
        if sheet == "DOEE_SDA":
            assert f"'Area_Summary'!A{area_summary.SDA_FIRST_DATA_ROW + i}" in a
        else:
            assert f"'DOEE_SDA'!A{r}" in a
        for c in range(2, ncols + 1):
            v = ws.cell(r, c).value
            assert isinstance(v, str) and v.startswith(f'=IF($A{r}="","",'), (
                f"{sheet} row {r} col {c}: {str(v)[:50]!r}")


def test_site_total_sums_all_slots_below_them(wb):
    ws = wb["DOEE_COMPLIANCE"]
    total_r = LAST + 2
    assert ws.cell(total_r, 1).value == "SITE TOTAL"
    assert ws.cell(total_r, 2).value == f"=SUM(B4:B{LAST})"
    assert ws.cell(total_r, 3).value == f"=SUM(C4:C{LAST})"
    assert all(ws.cell(LAST + 1, c).value is None for c in range(1, 15))
    assert ws.max_row == total_r
    # No stale SITE TOTAL left at the old row 15.
    assert ws.cell(15, 1).value != "SITE TOTAL"


@pytest.mark.parametrize("sheet", ["DOEE_SDA", "DOEE_DETENTION"])
def test_nothing_below_last_slot(wb, sheet):
    assert wb[sheet].max_row == LAST


def test_site_total_status_dash_when_nothing_required(wb):
    """Matches the per-SDA rows: no SWRv required → "—", not a PASS."""
    ws = wb["DOEE_COMPLIANCE"]
    total_r = LAST + 2
    assert ws.cell(total_r, 5).value == (
        f'=IF(B{total_r}=0,"—",IF(C{total_r}<B{total_r},"✗ FAIL",'
        f'IF(N{total_r}="No","✗ FAIL — min. req.","✓ PASS")))')
