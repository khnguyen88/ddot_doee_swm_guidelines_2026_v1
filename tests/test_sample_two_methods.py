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
        assert ws.cell(r, 14).value == 800      # SA_top = 80 x (4 + 2*3*1)
        assert ws.cell(r, 15).value == 320      # SA_bot = 80 x 4 (explicit)
        assert ws.cell(r, 21).value == 1.0
        assert ws.cell(r, 27).value == 1.0
    assert ws.cell(8, 79).value == "DOEE"
    assert ws.cell(9, 79).value == "Actual"


def test_cda_bmp_footprint(sample):
    ws = sample["CDA_Proposed"]
    fp = {ws.cell(r, 1).value: ws.cell(r, 5).value
          for r in range(4, 20) if ws.cell(r, 3).value == "BMP"}
    assert fp["CDA-3"] == 800 and fp["CDA-4"] == 800   # = SA_top
    assert fp["CDA-1"] == 150 and fp["CDA-2"] == 150


def test_swale_cda_totals_keep_sa_cda_inside_limits(sample):
    """Swale CDAs = 1,200 impervious + 6,500 woods + 800 BMP = 8,500 sf
    → SA:CDA 9.4%."""
    ws = sample["CDA_Proposed"]
    tot = {}
    for r in range(4, 20):
        cid = ws.cell(r, 1).value
        if cid:
            tot[cid] = tot.get(cid, 0) + ws.cell(r, 5).value
    assert tot["CDA-3"] == 8500 and tot["CDA-4"] == 8500
    assert 0.03 <= 800 / tot["CDA-3"] <= 0.10


def test_each_structural_bmp_has_its_own_cda(sample):
    ws = sample["BMP"]
    cdas = [ws.cell(r, 3).value.lower() for r in range(6, 10)]
    assert len(set(cdas)) == 4


def test_treatment_trains_route_each_bio_to_one_swale(sample):
    """Symmetric routing keeps the swales identical except for CA."""
    ws = sample["BMP"]
    down = {ws.cell(r, 1).value: ws.cell(r, 82).value for r in range(6, 10)}
    assert down == {
        "BMP-01-BIO-A": "BMP-03-SW-DOEE",
        "BMP-02-BIO-B": "BMP-04-SW-ACT",
        "BMP-03-SW-DOEE": None,
        "BMP-04-SW-ACT": None,
    }


def test_hand_checked_train_values():
    """P, Q, R, T, U per BMP (official '2. BMP Data' cols), by hand."""
    p_bio = 1.7 / 12 * 0.95 * (3000 + 150)
    p_sw = 1.7 / 12 * (0.95 * (1200 + 800) + 0 * 6500)
    rv_bio = 150 * ((0.25 + 2) * 0.25 + (0.25 + 1) * 0.40) + 150 * 0.5
    rv_doee, rv_act = 0.6 * 893.36, 0.6 * 589.36
    u_bio = max(p_bio - rv_bio, 0)
    r_sw = p_sw + u_bio
    assert p_bio == pytest.approx(423.9375)
    assert rv_bio == pytest.approx(234.375)
    assert u_bio == pytest.approx(189.5625)
    assert p_sw == pytest.approx(269.16667, abs=1e-4)
    assert r_sw == pytest.approx(458.72917, abs=1e-4)
    assert min(rv_doee, r_sw) == pytest.approx(458.72917, abs=1e-4)
    assert min(rv_act, r_sw) == pytest.approx(353.616)
    assert max(r_sw - rv_act, 0) == pytest.approx(105.11317, abs=1e-4)
    site = 2 * rv_bio + min(rv_doee, r_sw) + min(rv_act, r_sw)
    assert site == pytest.approx(1281.09517, abs=1e-4)
    assert 1.2 / 12 * 0.95 * (15100 + 1900) == pytest.approx(1615)


def test_bio_inputs(sample):
    ws = sample["BMP"]
    for r in (6, 7):
        assert ws.cell(r, 21).value == 1.0
        assert ws.cell(r, 53).value == 101.0
        assert ws.cell(r, 52).value == 101.25
