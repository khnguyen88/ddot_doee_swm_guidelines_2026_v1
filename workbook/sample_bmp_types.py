"""Generate a sample that exercises the newer DOEE BMP types.

Purpose: one row per newer BMP type / sub-type, each on its own CDA, so the
apps, the populator and the real-Excel cross-check see every type the
template credits. Each type's task appends its land cover and BMP rows to
the lists below (SDA_ROWS / CDA_ROWS / BMPS); nothing else needs to change.

The site is an anonymous federal campus (EISA applies), not in the public
right-of-way, in the Non-tidal MS4 (so DOEE's minimum requirements apply).

Grass Channel (SWMP-BMP Calc '3.9 O-1 Grass Channel', Guidebook §3.9 O-1):
the template's CX is the design-storm volume Sv (Eq. 3.22: SWRv or other
design storm). Here each channel is sized for its own CDA's SWRv at 1.2":

    CDA-GC-1: 20,000 SF impervious vehicular (parking) + 6,000 SF compacted (B)
    CDA-GC-2: 12,000 SF impervious non-vehicular (roof/walks) + 4,000 SF compacted (C)

    Sv  GC-1 = 1.2/12 * (0.95*20,000 + 0.25*6,000) = 2,050 CF
    Sv  GC-2 = 1.2/12 * (0.95*12,000 + 0.25*4,000) = 1,240 CF
    Rv  GC-1 ("—", not amended)  = 0.1 * 2,050 = 205 CF
    Rv  GC-2 (Amended Soils)     = 0.3 * 1,240 = 372 CF
    P   GC-1 = 1.7/12 * (0.25*6,000 + 0.95*20,000) = 2,904.1667 CF
    P   GC-2 = 1.7/12 * (0.25*4,000 + 0.95*12,000) = 1,756.6667 CF
    T (Rv applied) = MIN(Rv, P) = 205 / 372 CF
    DOEE '2. BMP Data' V = MIN(R, S) - T = 1,845 / 868 CF ("treated")

Both CDAs are well under the §3.9.1 limit of 2.5 ac, so the Sizing Check
(BMP col AV) reads "—".

Rainwater Harvesting (Guidebook §3.3; the SWMP-BMP Calc '3.3' sheet has no
inputs): the template's CO is the Sv from DOEE's separate Rainwater
Harvesting calculator (v3.1), 'Storage Volume Results (in ft3)' row 20
"Daily Average Available Storage Volume, Sv", for the chosen cistern size.

    CDA-RWH-1: 5,000 SF roof (impervious non-vehicular), was compacted (C)

The RWH calculator was run in Excel with Input L4 = 1.7 (default), L7 =
5,000 SF impervious, L9 = 0 compacted, and toilet/urinal flushing for 50
people, Monday-Friday, 8 hours a day (L33 / L42 / L44 / L46; 200 gal/day).
Row 20 for the 3,000-gal cistern (column E) is 100.41486 CF, entered as
CO = 100.41 CF. Rv = 1.0 * Sv = 100.41 CF, well under the CDA's
P = 1.7/12 * 0.95 * 5,000 = 672.92 CF, so T = 100.41 CF.

Impervious Surface Disconnection (Guidebook §3.4; SWMP-BMP Calc '3.4
Impervious Surface Discon.' D26:D29): Rv = rate * SAp / 100, rate 4 / 2 /
6 / 4 CF per 100 SF for D-1 (A/B) / D-1 (C/D) / D-2 / D-3. One per
sub-type, each on its own CDA: a roof of at most 1,000 SF (Table 3-8)
draining to the receiving area, compacted cover for D-1 / D-3 and
natural cover for D-2 (§3.4.8). The D-1 CDAs sit on B and C soils, as
their sub-types say.

    CDA-DISC-1  D-1 (A/B)  900 SF roof + 400 SF compacted (B)  Rv = 16 CF
    CDA-DISC-2  D-1 (C/D)  900 SF roof + 400 SF compacted (C)  Rv =  8 CF
    CDA-DISC-3  D-2        800 SF roof + 600 SF natural (C)    Rv = 36 CF
    CDA-DISC-4  D-3        900 SF roof + 400 SF compacted (C)  Rv = 16 CF

Each Rv is well under its CDA's P (e.g. CDA-DISC-1: 1.7/12 * (0.95 * 900
+ 0.25 * 400) = 135.29 CF), so T = Rv, and the Sizing Check reads "—".

Green Roof (Guidebook §3.2; SWMP-BMP Calc '3.2 Green Roof' C35, Eq. 3.1):
Sv = SA * (d * ŋ1 + DL * ŋ2) / 12, halved for an irrigated roof; Rv = Sv.
One roof per sub-type, each on its own CDA: the roof is the CDA's "BMP"
land cover (equal to SA, the footprint check) and an adjacent roof drains
onto it, at most 1:1 with the green roof (§3.2.1). The extensive and
intensive roofs keep DOEE's baseline media MWR ŋ1 0.10 (the deck and the
populator flag it); the intensive roof has a 1 in drainage layer with an
entered ŋ2 of 0.15; the extensive and irrigated roofs have no drainage
layer, so their default ŋ2 0.0 does not matter and is not flagged; the
irrigated roof has deep media with a tested ŋ1 of 0.2 (no flag).

    CDA-GR-1  Extensive            2,000 SF roof + 1,000 SF roof draining on
              SA 2,000, d 4 in, ŋ1 0.10      Sv = 2,000*0.4/12          =  66.67 CF
    CDA-GR-2  Intensive            3,000 SF roof + 2,000 SF roof draining on
              SA 3,000, d 8 in, ŋ1 0.10, DL 1 in, ŋ2 0.15
                                            Sv = 3,000*(0.8+0.15)/12   = 237.50 CF
    CDA-GR-3  Intensive Irrigated  2,500 SF roof + 1,500 SF roof draining on
              SA 2,500, d 12 in, ŋ1 0.2     Sv = 2,500*2.4/12*0.5      = 250.00 CF

Each Rv is under its CDA's P (e.g. CDA-GR-1: 1.7/12 * 0.95 * 3,000 =
403.75 CF), so T = Rv, and the Sizing Check reads "—".

Infiltration (Guidebook §3.8; SWMP-BMP Calc '3.8 Infiltration' C47 / C49,
Eqs. 3.11-3.16): trench dmax = Ksat * 3 / ηr, Sv = SA * (ηr * d + Ksat *
0.083); basin dmax = Ksat * 3, Sv = SA * (d + Ksat * 0.083); Rv = Sv. One
per sub-type, each on its own CDA with the infiltration area as the CDA's
"BMP" land cover (equal to SA, the footprint check), CDAs under 2 ac
(§3.8.1). The trench keeps the template defaults: Ksat from the CDA's HSG B
(1.0 ft/d, so the deck and the populator flag it as not field-verified)
and ηr 0.40; the basin has a field-tested Ksat of 0.5 ft/d on HSG C soil
and ponds 1.2 ft (≤ 2 ft, §3.8.4).

    CDA-INF-1  Trench  600 SF trench + 2,400 SF parking (B)
               SA 600, d 4 ft, Ksat 1.0, ηr 0.40   dmax = 1.0*3/0.4 = 7.50 ft
                                       Sv = 600*(0.4*4 + 1.0*0.083) = 1,009.80 CF
    CDA-INF-2  Basin   1,000 SF basin + 9,000 SF roof/walks (C)
                       + 2,000 SF compacted (C)
               SA 1,000, d 1.2 ft, Ksat 0.5       dmax = 0.5*3     = 1.50 ft
                                       Sv = 1,000*(1.2 + 0.5*0.083) = 1,241.50 CF

The trench is a treatment train: the not-amended grass channel BMP-01-GC
routes to it (BMP col CD; official General Retention '2. BMP Data' X). The
channel's U = R - T = 2,904.17 - 205 = 2,699.17 CF, so the trench's R =
P + Q = 1.7/12 * 0.95 * 3,000 + 2,699.17 = 403.75 + 2,699.17 = 3,102.92 CF
and T = MIN(1,009.80, 3,102.92) = 1,009.80 CF (on its own CDA it would be
capped at 403.75 CF). The basin's Rv is under its CDA's P = 1.7/12 *
(0.95 * 10,000 + 0.25 * 2,000) = 1,416.67 CF, so T = Rv. Both Sizing
Checks read "—".

Run with:

    python -m workbook.sample_bmp_types

Output file:

    SW_Required_Provided_DOEE_EISA438_SAMPLE_BmpTypes.xlsx
"""
from __future__ import annotations
from pathlib import Path

from openpyxl.utils import column_index_from_string

from workbook.__main__ import build_workbook, PROJECT_ROOT


OUTPUT = PROJECT_ROOT / "SW_Required_Provided_DOEE_EISA438_SAMPLE_BmpTypes.xlsx"


PROJECT = {
    "Name":            "BMP Types Test Case",
    "Number":          "DTA-BT01",
    "MS4":             "Non-tidal MS4",
    "AWDZ":            "No",
    "DOEEReview":      "N/A (sample)",
    "TotalLOD":        None,      # = Σ SDA rows, set below SDA_ROWS
    "RainfallRetention": 1.2,
    "RainfallEisa":      1.7,
    "Trigger":         "MLD",
    "EISA":            "Yes",
}


# SDA land cover. Tuple: (sda_id, in_prow, land_use, hsg, pre_in, post_in)
# Pre-development the CDAs were compacted open space; the 8,000 SF of woods
# is kept. The trench CDA's 2,400 SF of parking joins the vehicular row
# (22,400 = 20,000 + 2,400). The 5,000 SF roof of the cistern's CDA, the
# 3,500 SF of disconnected roofs, the 4,500 SF of roofs draining onto the
# green roofs and the basin CDA's 9,000 SF of roofs / walks are in the
# non-vehicular row (34,000 = 12,000 + 5,000 + 3,500 + 4,500 + 9,000); the
# disconnections' receiving areas add 400 SF compacted B, 800 SF compacted
# C and 600 SF natural C, the basin CDA 2,000 SF compacted C; the 7,500 SF
# of green roofs and the 1,600 SF of infiltration practices are BMP cover.
# Totals: 87,300 SF pre and post.
SDA_ROWS = [
    ("SDA-1", "No", "Impervious Vehicular",     "",      0, 22400),
    ("SDA-1", "No", "Impervious Non-Vehicular", "",      0, 34000),
    ("SDA-1", "No", "Compacted (Open Space)",   "B", 30300,  6400),
    ("SDA-1", "No", "Compacted (Open Space)",   "C", 48400,  6800),
    ("SDA-1", "No", "Natural (Woods)",          "C",  8600,  8600),
    ("SDA-1", "No", "BMP",                      "",      0,  9100),
]
PROJECT["TotalLOD"] = sum(row[5] for row in SDA_ROWS)
assert PROJECT["TotalLOD"] == sum(row[4] for row in SDA_ROWS), "pre / post LOD differ"


# CDA land cover, one CDA per structural BMP. Tuple:
#   (cda_id, sda_id, existing [(land_use, hsg, area)], proposed [...])
# Impervious rows carry the underlying soil so the template's HSG lookups
# see it. Existing and proposed totals match per CDA.
CDA_ROWS = [
    ("CDA-GC-1", "SDA-1",
     [("Compacted (Open Space)", "B", 26000)],
     [("Impervious Vehicular", "B", 20000), ("Compacted (Open Space)", "B", 6000)]),
    ("CDA-GC-2", "SDA-1",
     [("Compacted (Open Space)", "C", 16000)],
     [("Impervious Non-Vehicular", "C", 12000), ("Compacted (Open Space)", "C", 4000)]),
    ("CDA-RWH-1", "SDA-1",
     [("Compacted (Open Space)", "C", 5000)],
     [("Impervious Non-Vehicular", "C", 5000)]),
    ("CDA-DISC-1", "SDA-1",
     [("Compacted (Open Space)", "B", 1300)],
     [("Impervious Non-Vehicular", "B", 900), ("Compacted (Open Space)", "B", 400)]),
    ("CDA-DISC-2", "SDA-1",
     [("Compacted (Open Space)", "C", 1300)],
     [("Impervious Non-Vehicular", "C", 900), ("Compacted (Open Space)", "C", 400)]),
    ("CDA-DISC-3", "SDA-1",
     [("Compacted (Open Space)", "C", 800), ("Natural (Woods)", "C", 600)],
     [("Impervious Non-Vehicular", "C", 800), ("Natural (Woods)", "C", 600)]),
    ("CDA-DISC-4", "SDA-1",
     [("Compacted (Open Space)", "C", 1300)],
     [("Impervious Non-Vehicular", "C", 900), ("Compacted (Open Space)", "C", 400)]),
    ("CDA-GR-1", "SDA-1",
     [("Compacted (Open Space)", "C", 3000)],
     [("BMP", "", 2000), ("Impervious Non-Vehicular", "C", 1000)]),
    ("CDA-GR-2", "SDA-1",
     [("Compacted (Open Space)", "C", 5000)],
     [("BMP", "", 3000), ("Impervious Non-Vehicular", "C", 2000)]),
    ("CDA-GR-3", "SDA-1",
     [("Compacted (Open Space)", "C", 4000)],
     [("BMP", "", 2500), ("Impervious Non-Vehicular", "C", 1500)]),
    ("CDA-INF-1", "SDA-1",
     [("Compacted (Open Space)", "B", 3000)],
     [("BMP", "", 600), ("Impervious Vehicular", "B", 2400)]),
    ("CDA-INF-2", "SDA-1",
     [("Compacted (Open Space)", "C", 12000)],
     [("BMP", "", 1000), ("Impervious Non-Vehicular", "C", 9000),
      ("Compacted (Open Space)", "C", 2000)]),
]


# BMP rows: name, SDA, CDA, type, sub-type, then the type's input cells by
# BMP column letter (see workbook/builders/bmp.py HEADERS).
BMPS = [
    {"name": "BMP-01-GC",    "sda": "SDA-1", "cda": "CDA-GC-1",
     "type": "Grass Channel", "sub": "—",
     # GC Design-storm Sv (CF); routes to the infiltration trench (CD).
     "cells": {"CX": 2050, "CD": "BMP-11-INF-TR"}},
    {"name": "BMP-02-GC-AM", "sda": "SDA-1", "cda": "CDA-GC-2",
     "type": "Grass Channel", "sub": "Amended Soils",
     "cells": {"CX": 1240}},
    {"name": "BMP-03-RWH",   "sda": "SDA-1", "cda": "CDA-RWH-1",
     "type": "Rainwater Harvesting", "sub": "—",
     "cells": {"CO": 100.41}},        # RWH Sv (CF): 3,000-gal cistern, row 20
    {"name": "BMP-04-DISC-D1AB", "sda": "SDA-1", "cda": "CDA-DISC-1",
     "type": "Impervious Surface Disconnection", "sub": "D-1 (A/B)",
     "cells": {"CP": 400}},           # Disc SAp receiving area (SF)
    {"name": "BMP-05-DISC-D1CD", "sda": "SDA-1", "cda": "CDA-DISC-2",
     "type": "Impervious Surface Disconnection", "sub": "D-1 (C/D)",
     "cells": {"CP": 400}},
    {"name": "BMP-06-DISC-D2",   "sda": "SDA-1", "cda": "CDA-DISC-3",
     "type": "Impervious Surface Disconnection", "sub": "D-2",
     "cells": {"CP": 600}},
    {"name": "BMP-07-DISC-D3",   "sda": "SDA-1", "cda": "CDA-DISC-4",
     "type": "Impervious Surface Disconnection", "sub": "D-3",
     "cells": {"CP": 400}},
    # Green roofs: CI SA (SF), CJ media d (in), CK ŋ1, CL DL (in), CM ŋ2.
    # CK / CM not given keep the template's DOEE default formulas.
    {"name": "BMP-08-GR-EXT", "sda": "SDA-1", "cda": "CDA-GR-1",
     "type": "Green Roof", "sub": "Extensive",
     "cells": {"CI": 2000, "CJ": 4}},
    {"name": "BMP-09-GR-INT", "sda": "SDA-1", "cda": "CDA-GR-2",
     "type": "Green Roof", "sub": "Intensive",
     "cells": {"CI": 3000, "CJ": 8, "CL": 1, "CM": 0.15}},
    {"name": "BMP-10-GR-IRR", "sda": "SDA-1", "cda": "CDA-GR-3",
     "type": "Green Roof", "sub": "Intensive Irrigated",
     "cells": {"CI": 2500, "CJ": 12, "CK": 0.2}},
    # Infiltration: CR SA (SF), CS d (ft), CT Ksat (ft/d). CT / CU not given
    # keep the template's defaults (HSG Ksat, PARAMS_BMP2 ηr 0.40).
    {"name": "BMP-11-INF-TR", "sda": "SDA-1", "cda": "CDA-INF-1",
     "type": "Infiltration", "sub": "Trench",
     "cells": {"CR": 600, "CS": 4}},
    {"name": "BMP-12-INF-BA", "sda": "SDA-1", "cda": "CDA-INF-2",
     "type": "Infiltration", "sub": "Basin",
     "cells": {"CR": 1000, "CS": 1.2, "CT": 0.5}},
]


def _fill_project(ws) -> None:
    for row, key in enumerate(
        ["Name", "Number", "MS4", "AWDZ", "DOEEReview", "TotalLOD",
         "RainfallRetention", "RainfallEisa", "Trigger", "EISA"], start=3):
        ws.cell(row=row, column=2).value = PROJECT[key]


_NO_HSG = ("Impervious Vehicular", "Impervious Non-Vehicular", "BMP")


def _fill_sda(ws, proposed: bool) -> None:
    row = 4
    for sda_id, in_prow, land_use, hsg, pre_in, post_in in SDA_ROWS:
        area = post_in if proposed else pre_in
        if not area:
            continue
        ws.cell(row=row, column=1).value = sda_id
        ws.cell(row=row, column=2).value = in_prow
        ws.cell(row=row, column=3).value = land_use
        if land_use not in _NO_HSG and hsg:
            ws.cell(row=row, column=4).value = hsg
        ws.cell(row=row, column=5).value = area
        ws.cell(row=row, column=6).value = 0
        row += 1


def _fill_cda(ws, proposed: bool) -> None:
    row = 4
    for cda_id, sda_id, existing, prop in CDA_ROWS:
        for land_use, hsg, area in (prop if proposed else existing):
            ws.cell(row=row, column=1).value = cda_id
            ws.cell(row=row, column=2).value = sda_id
            ws.cell(row=row, column=3).value = land_use
            if hsg:
                ws.cell(row=row, column=4).value = hsg
            ws.cell(row=row, column=5).value = area
            row += 1


def _fill_bmp(ws) -> None:
    for i, b in enumerate(BMPS):
        row = 6 + i
        for col, key in ((1, "name"), (2, "sda"), (3, "cda"), (4, "type"), (5, "sub")):
            ws.cell(row=row, column=col).value = b[key]
        for letter, value in b.get("cells", {}).items():
            ws.cell(row=row, column=column_index_from_string(letter)).value = value


def build_sample() -> Path:
    wb = build_workbook()
    _fill_project(wb["PROJECT"])
    _fill_sda(wb["SDA_Existing"], proposed=False)
    _fill_sda(wb["SDA_Proposed"], proposed=True)
    _fill_cda(wb["CDA_Existing"], proposed=False)
    _fill_cda(wb["CDA_Proposed"], proposed=True)
    _fill_bmp(wb["BMP"])
    wb.save(OUTPUT)
    return OUTPUT


if __name__ == "__main__":
    out = build_sample()
    print(f"Saved sample: {out}")
