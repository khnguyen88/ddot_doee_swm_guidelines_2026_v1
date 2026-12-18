"""Input-cell checks for the BmpTypes sample (one row per newer BMP type)."""
import pytest
from openpyxl import load_workbook

from workbook import sample_bmp_types as bt


@pytest.fixture(scope="module")
def sample(tmp_path_factory):
    original = bt.OUTPUT
    bt.OUTPUT = tmp_path_factory.mktemp("bt") / "bt.xlsx"
    try:
        return load_workbook(bt.build_sample())
    finally:
        bt.OUTPUT = original


def _bmp_rows(ws):
    return [r for r in range(6, 56) if ws.cell(r, 1).value]


def test_project_is_anonymous_federal_mld(sample):
    ws = sample["PROJECT"]
    assert ws["B3"].value == "BMP Types Test Case"
    assert ws["B11"].value == "MLD"
    assert ws["B12"].value == "Yes"


def test_grass_channel_rows(sample):
    ws = sample["BMP"]
    gc = {ws.cell(r, 1).value: (ws.cell(r, 4).value, ws.cell(r, 5).value, ws.cell(r, 102).value)
          for r in _bmp_rows(ws) if ws.cell(r, 4).value == "Grass Channel"}
    assert gc == {
        "BMP-01-GC":    ("Grass Channel", "—",             2050),
        "BMP-02-GC-AM": ("Grass Channel", "Amended Soils", 1240),
    }


def test_grass_channel_sv_is_its_cda_swrv_at_1_2_in(sample):
    """CX = 1.2/12 · (0.95·impervious + 0.25·compacted) of the BMP's CDA."""
    cda = sample["CDA_Proposed"]
    cover = {}
    for r in range(4, 104):
        cid = cda.cell(r, 1).value
        if cid:
            cover.setdefault(cid, {}).setdefault(cda.cell(r, 3).value, 0)
            cover[cid][cda.cell(r, 3).value] += cda.cell(r, 5).value
    rv = {"Impervious Vehicular": 0.95, "Impervious Non-Vehicular": 0.95,
          "Compacted (Open Space)": 0.25, "Natural (Woods)": 0.0}
    ws = sample["BMP"]
    for r in _bmp_rows(ws):
        if ws.cell(r, 4).value != "Grass Channel":
            continue
        c = cover[ws.cell(r, 3).value]
        swrv = 1.2 / 12 * sum(rv[k] * a for k, a in c.items())
        assert ws.cell(r, 102).value == pytest.approx(swrv)


def test_each_structural_bmp_has_its_own_cda(sample):
    ws = sample["BMP"]
    cdas = [ws.cell(r, 3).value.lower() for r in _bmp_rows(ws)]
    assert len(cdas) == len(set(cdas))


def test_existing_and_proposed_totals_match(sample):
    def totals(ws, key_col):
        out = {}
        for r in range(4, 104):
            k = ws.cell(r, key_col).value
            if k and isinstance(ws.cell(r, 5).value, (int, float)):
                out[k] = out.get(k, 0) + ws.cell(r, 5).value
        return out
    assert totals(sample["SDA_Existing"], 1) == totals(sample["SDA_Proposed"], 1) == {"SDA-1": 72300}
    assert totals(sample["CDA_Existing"], 1) == totals(sample["CDA_Proposed"], 1)
    assert sample["PROJECT"]["B8"].value == 72300


def test_grass_channel_cdas_are_under_2_5_acres():
    for cda_id, _sda, _ex, prop in bt.CDA_ROWS:
        if cda_id.startswith("CDA-GC"):
            assert sum(a for _lu, _h, a in prop) <= 2.5 * 43560


def test_total_lod_is_computed_from_the_sda_rows():
    pre = sum(row[4] for row in bt.SDA_ROWS)
    post = sum(row[5] for row in bt.SDA_ROWS)
    assert bt.PROJECT["TotalLOD"] == pre == post


def test_rainwater_harvesting_row(sample):
    """One cistern on its own all-roof CDA; CO = the DOEE RWH calculator's
    'Storage Volume Results (in ft3)' row 20 Sv for the 3,000-gal cistern."""
    ws = sample["BMP"]
    rwh = [(ws.cell(r, 1).value, ws.cell(r, 3).value, ws.cell(r, 5).value, ws.cell(r, 93).value)
           for r in _bmp_rows(ws) if ws.cell(r, 4).value == "Rainwater Harvesting"]
    assert rwh == [("BMP-03-RWH", "CDA-RWH-1", "—", 100.41)]
    prop = {c: p for c, _s, _e, p in bt.CDA_ROWS}["CDA-RWH-1"]
    assert prop == [("Impervious Non-Vehicular", "C", 5000)]


DISC = "Impervious Surface Disconnection"


def test_disconnection_rows(sample):
    """One disconnection per sub-type, each on its own CDA; SAp ≥ 150 SF."""
    ws = sample["BMP"]
    disc = [(ws.cell(r, 1).value, ws.cell(r, 3).value, ws.cell(r, 5).value, ws.cell(r, 94).value)
            for r in _bmp_rows(ws) if ws.cell(r, 4).value == DISC]
    assert disc == [
        ("BMP-04-DISC-D1AB", "CDA-DISC-1", "D-1 (A/B)", 400),
        ("BMP-05-DISC-D1CD", "CDA-DISC-2", "D-1 (C/D)", 400),
        ("BMP-06-DISC-D2",   "CDA-DISC-3", "D-2",       600),
        ("BMP-07-DISC-D3",   "CDA-DISC-4", "D-3",       400),
    ]


def test_disconnection_cdas_match_the_guidebook_checks():
    """Roof ≤ 1,000 SF (Table 3-8); the receiving area is compacted cover for
    D-1 / D-3 and natural cover for D-2, as large as SAp; CDA soils match
    the D-1 soil choice."""
    prop = {c: p for c, _s, _e, p in bt.CDA_ROWS}
    sap = {b["cda"]: (b["sub"], b["cells"]["CP"]) for b in bt.BMPS if b["type"] == DISC}
    for cda, (sub, cp) in sap.items():
        cover = prop[cda]
        assert sum(a for lu, _h, a in cover if lu.startswith("Impervious")) <= 1000
        recv = "Natural (Woods)" if sub == "D-2" else "Compacted (Open Space)"
        assert sum(a for lu, _h, a in cover if lu == recv) == cp >= 150
        hsgs = {h for _lu, h, _a in cover}
        if sub == "D-1 (A/B)":
            assert hsgs <= {"A", "B"}
        if sub == "D-1 (C/D)":
            assert hsgs <= {"C", "D"}


GR = "Green Roof"


def test_green_roof_rows(sample):
    """One green roof per sub-type, each on its own roof CDA: SA (CI), media
    d (CJ), ŋ1 (CK: the DOEE default formula unless entered), DL (CL), ŋ2 (CM)."""
    ws = sample["BMP"]
    gr = [(ws.cell(r, 1).value, ws.cell(r, 3).value, ws.cell(r, 5).value,
           *[ws.cell(r, c).value for c in range(87, 92)])
          for r in _bmp_rows(ws) if ws.cell(r, 4).value == GR]
    k1 = lambda r: f'=IF(D{r}="{GR}",0.1,"")'
    k2 = lambda r: f'=IF(D{r}="{GR}",0,"")'
    rows = [r for r in _bmp_rows(ws) if ws.cell(r, 4).value == GR]
    assert gr == [
        ("BMP-08-GR-EXT", "CDA-GR-1", "Extensive",           2000, 4,  k1(rows[0]), None, k2(rows[0])),
        ("BMP-09-GR-INT", "CDA-GR-2", "Intensive",           3000, 8,  k1(rows[1]), 1,    0.15),
        ("BMP-10-GR-IRR", "CDA-GR-3", "Intensive Irrigated", 2500, 12, 0.2,         None, k2(rows[2])),
    ]


def test_green_roof_cdas_pass_the_sizing_checks():
    """The roof is the CDA's BMP land cover, equal to SA (footprint check),
    and the impervious cover draining onto it is at most 1:1 (§3.2.1);
    media d ≥ 3 in (Eq. 3.1)."""
    prop = {c: p for c, _s, _e, p in bt.CDA_ROWS}
    for b in (b for b in bt.BMPS if b["type"] == GR):
        cover = prop[b["cda"]]
        sa = b["cells"]["CI"]
        assert sum(a for lu, _h, a in cover if lu == "BMP") == sa
        assert sum(a for lu, _h, a in cover if lu.startswith("Impervious")) <= sa
        assert b["cells"]["CJ"] >= 3
