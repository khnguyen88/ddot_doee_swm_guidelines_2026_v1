"""Edge-case copy of the TwoMethods sample for the real-Excel cross-check.

    python populator/tools/edge_variant.py <TwoMethods sample> <dest.xlsx>

Called by export-official.mjs (variant "Edge"). Changes to the copy:
  - PROJECT Sewer System = Tidal MS4: DOEE '3. Detention' AD7 waives the
    2-yr detention check, as the template's DOEE_DETENTION K and
    DOEE_DETENTION_BMP M do.
  - BMP-01-BIO-A loses its CDA: a structural BMP with no CDA and nothing
    routed in. DOEE R = P + Q = 0, so T = 0 (template AS = 0).
  - BMP-04-SW-ACT loses its CDA: it is fed only by BMP-02-BIO-B's volume
    remaining through a ✓ treatment train, so R = Q.
  - A Planted Trees row is added on CDA-1 (freed above): a tree row with its
    own CDA, credited uncapped.
"""
import sys

import openpyxl

SRC, DEST = sys.argv[1], sys.argv[2]
wb = openpyxl.load_workbook(SRC)

project = wb["PROJECT"]
assert project["A5"].value.startswith("Sewer System"), project["A5"].value
project["B5"].value = "Tidal MS4"

bmp = wb["BMP"]
rows = {bmp.cell(r, 1).value: r for r in range(6, 56) if bmp.cell(r, 1).value}
assert {"BMP-01-BIO-A", "BMP-02-BIO-B", "BMP-04-SW-ACT"} <= rows.keys(), rows
bmp.cell(rows["BMP-01-BIO-A"], 3).value = None
bmp.cell(rows["BMP-04-SW-ACT"], 3).value = None
assert bmp.cell(rows["BMP-02-BIO-B"], 82).value == "BMP-04-SW-ACT"

tree = max(rows.values()) + 1
assert bmp.cell(tree, 1).value is None
for col, value in ((1, "BMP-05-TREES"), (2, "SDA-1"), (3, "CDA-1"),
                   (4, "Planted Trees"), (5, "—"), (35, 2)):   # 35 = # Planted Large
    bmp.cell(tree, col).value = value

wb.save(DEST)
