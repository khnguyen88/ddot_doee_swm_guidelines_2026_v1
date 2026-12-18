"""Edge-case copy of the BmpTypes sample for the real-Excel cross-check.

    python populator/tools/new_types_edge_variant.py <BmpTypes sample> <dest.xlsx>

Called by export-official.mjs (variant "NewTypesEdge"). Only input cells of
the copy change; the template's formulas recompute when the cross-check
opens it in Excel. Changes to the copy:
  - BMP-10-GR-IRR (Intensive Irrigated green roof) gets a 2 in drainage
    layer (CL) with an entered ŋ2 of 0.2 (CM, replacing the 0.0 default):
    Sv = 2,500 * (12 * 0.2 + 2 * 0.2) / 12 * 0.5 = 291.67 CF (Eq. 3.1,
    halved for irrigation; '3.2 Green Roof' C32 / C33 / C34).
  - BMP-12-INF-BA (basin, Ksat 0.5 ft/d) ponds 1.8 ft, over its dmax =
    0.5 * 3 = 1.5 ft: '3.8 Infiltration' C48 reads "Out of Range" and the
    template's Sizing Check flags dmax. Sv = 1,000 * (1.8 + 0.5 * 0.083) =
    1,841.50 CF is then over the CDA's P = 1,416.67 CF, so T = R.
  - CDA-DISC-3 (BMP-06-DISC-D2) shrinks to a 200 SF roof on 1,200 SF of
    natural cover (was 800 + 600; the SDA rows move 600 SF from roof /
    compacted C to woods, so every total still matches). Rv = 6 * 600 /
    100 = 36 CF is over P = 1.7/12 * 0.95 * 200 = 26.92 CF: DOEE T = R,
    template AS = CF.
  - BMP-03-RWH's Sv (CO) is 800 CF (a larger cistern than the committed
    sample's 3,000 gal), over its CDA's P = 672.92 CF: T = R.
"""
import sys

import openpyxl
from openpyxl.utils import column_index_from_string as ci

SRC, DEST = sys.argv[1], sys.argv[2]
assert SRC != DEST
wb = openpyxl.load_workbook(SRC)

bmp = wb["BMP"]
rows = {bmp.cell(r, 1).value: r for r in range(6, 56) if bmp.cell(r, 1).value}


def put(name, col, value, expect_type=None):
    r = rows[name]
    if expect_type:
        assert (bmp.cell(r, 4).value, bmp.cell(r, 5).value) == expect_type, (name, expect_type)
    bmp.cell(r, ci(col)).value = value


put("BMP-10-GR-IRR", "CL", 2, ("Green Roof", "Intensive Irrigated"))
put("BMP-10-GR-IRR", "CM", 0.2)
put("BMP-12-INF-BA", "CS", 1.8, ("Infiltration", "Basin"))
assert bmp.cell(rows["BMP-12-INF-BA"], ci("CT")).value == 0.5
put("BMP-03-RWH", "CO", 800, ("Rainwater Harvesting", "—"))
assert bmp.cell(rows["BMP-06-DISC-D2"], 3).value == "CDA-DISC-3"


def move(sheet, key, frm, to, delta):
    """Move `delta` SF from the (land use, HSG) row `frm` to `to` among the
    rows whose ID (col A) is `key`."""
    ws = wb[sheet]
    hits = {}
    for r in range(4, 104):
        if ws.cell(r, 1).value == key:
            hits[(ws.cell(r, 3).value, ws.cell(r, 4).value)] = r
    assert frm in hits and to in hits, (sheet, hits)
    ws.cell(hits[frm], 5).value -= delta
    ws.cell(hits[to], 5).value += delta
    assert ws.cell(hits[frm], 5).value > 0


WOODS = ("Natural (Woods)", "C")
move("CDA_Existing", "CDA-DISC-3", ("Compacted (Open Space)", "C"), WOODS, 600)
move("CDA_Proposed", "CDA-DISC-3", ("Impervious Non-Vehicular", "C"), WOODS, 600)
move("SDA_Existing", "SDA-1", ("Compacted (Open Space)", "C"), WOODS, 600)
move("SDA_Proposed", "SDA-1", ("Impervious Non-Vehicular", None), WOODS, 600)

wb.save(DEST)
