"""populator/tools/new_types_edge_variant.py: the real-Excel cross-check's
edge-case copy of the BmpTypes sample (variant "NewTypesEdge" of
populator/tools/export-official.mjs). The cross-check itself compares the
recalculated values; these tests pin that the copy really sets up each edge
case, by hand calculation from its inputs, and leaves the root sample alone.
"""
import hashlib
import subprocess
import sys
from pathlib import Path

import openpyxl
import pytest
from openpyxl.utils import column_index_from_string as ci

ROOT = Path(__file__).resolve().parent.parent
SAMPLE = ROOT / "SW_Required_Provided_DOEE_EISA438_SAMPLE_BmpTypes.xlsx"
SCRIPT = ROOT / "populator" / "tools" / "new_types_edge_variant.py"
EXPORT = ROOT / "populator" / "tools" / "export-official.mjs"


@pytest.fixture(scope="module")
def variant(tmp_path_factory):
    before = hashlib.sha256(SAMPLE.read_bytes()).hexdigest()
    dest = tmp_path_factory.mktemp("nte") / "edge.xlsx"
    subprocess.run([sys.executable, str(SCRIPT), str(SAMPLE), str(dest)], check=True)
    assert hashlib.sha256(SAMPLE.read_bytes()).hexdigest() == before, "root sample changed"
    return openpyxl.load_workbook(dest)


def _bmp(wb, name):
    ws = wb["BMP"]
    for r in range(6, 56):
        if ws.cell(r, 1).value == name:
            return lambda col: ws.cell(r, ci(col)).value
    raise AssertionError(name)


def _cda_p(wb, cda):
    """DOEE General Retention P (1.7", 0.95 impervious + 0.25 compacted)."""
    ws = wb["CDA_Proposed"]
    imp = comp = 0
    for r in range(4, 104):
        if ws.cell(r, 1).value != cda:
            continue
        use, area = ws.cell(r, 3).value, ws.cell(r, 5).value or 0
        if use.startswith("Impervious"):
            imp += area
        elif use.startswith("Compacted"):
            comp += area
    return 1.7 / 12 * (0.95 * imp + 0.25 * comp)


def test_irrigated_intensive_green_roof_has_drainage_layer_and_entered_eta2(variant):
    b = _bmp(variant, "BMP-10-GR-IRR")
    assert b("D") == "Green Roof" and b("E") == "Intensive Irrigated"
    sa, d, eta1, dl, eta2 = b("CI"), b("CJ"), b("CK"), b("CL"), b("CM")
    assert (sa, d, eta1, dl, eta2) == (2500, 12, 0.2, 2, 0.2)
    # Guidebook Eq. 3.1 (official '3.2 Green Roof' C35), halved when irrigated:
    # Sv = SA * (d*eta1 + DL*eta2) / 12 * 0.5 = 2500 * (12*0.2 + 2*0.2) / 12 * 0.5
    # openpyxl cannot evaluate the template's CN formula; the comparison of CN
    # with the official C35 lives in the real-Excel cross-check (cross-check.ps1).
    sv = sa * (d * eta1 + dl * eta2) / 12 * 0.5
    assert sv == pytest.approx(291.67, abs=0.005)


def test_infiltration_basin_ponds_deeper_than_dmax(variant):
    b = _bmp(variant, "BMP-12-INF-BA")
    assert b("E") == "Basin"
    assert b("CS") > b("CT") * 3          # basin dmax = Ksat * 3 (Eq. 3.15)


def test_disconnection_rv_exceeds_its_small_cda_p(variant):
    b = _bmp(variant, "BMP-06-DISC-D2")
    assert b("E") == "D-2"
    rv = 6 * b("CP") / 100                 # D-2: 6 CF per 100 SF of SAp
    assert rv > _cda_p(variant, b("C"))


def test_rwh_sv_exceeds_its_cda_p(variant):
    b = _bmp(variant, "BMP-03-RWH")
    assert b("CO") > _cda_p(variant, b("C"))


def test_land_cover_still_balances(variant):
    def total(sheet, cda=None):
        ws = variant[sheet]
        return sum(ws.cell(r, 5).value or 0 for r in range(4, 104)
                   if ws.cell(r, 1).value and (cda is None or ws.cell(r, 1).value == cda))
    lod = variant["PROJECT"]["B8"].value
    assert total("SDA_Existing") == total("SDA_Proposed") == lod
    for cda in {variant["CDA_Proposed"].cell(r, 1).value for r in range(4, 104)} - {None}:
        assert total("CDA_Existing", cda) == total("CDA_Proposed", cda), cda


def test_export_official_runs_it_as_new_types_edge():
    src = EXPORT.read_text(encoding="utf-8")
    assert "new_types_edge_variant.py" in src
    assert "sample: 'NewTypesEdge'" in src
