"""Input-cell checks for the TwoMethods sample (realistic swale + bio geometry)."""
import pytest
from openpyxl import load_workbook

from workbook import sample_two_methods as tm


@pytest.fixture(scope="module")
def sample(tmp_path_factory):
    tm.OUTPUT = tmp_path_factory.mktemp("tm") / "tm.xlsx"
    return load_workbook(tm.build_sample())


def test_swale_inputs(sample):
    ws = sample["BMP"]
    for r in (8, 9):
        assert ws.cell(r, 4).value == "Dry Swale"
        assert ws.cell(r, 14).value == 800
        assert ws.cell(r, 21).value == 1.0
        assert ws.cell(r, 27).value == 1.0
    assert ws.cell(8, 79).value == "DOEE"
    assert ws.cell(9, 79).value == "Actual"


def test_cda_bmp_footprint(sample):
    ws = sample["CDA_Proposed"]
    fp = {ws.cell(r, 1).value: ws.cell(r, 5).value
          for r in range(4, 12) if ws.cell(r, 3).value == "BMP"}
    assert fp["CDA-3"] == 320 and fp["CDA-4"] == 320
    assert fp["CDA-1"] == 150 and fp["CDA-2"] == 150


def test_bio_inputs(sample):
    ws = sample["BMP"]
    for r in (6, 7):
        assert ws.cell(r, 21).value == 1.0
        assert ws.cell(r, 53).value == 101.0
        assert ws.cell(r, 52).value == 101.25
