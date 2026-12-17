"""Generate a 4-BMP sample that exercises BOTH ponding-volume methods.

Purpose: A targeted fixture for verifying the Dry Swale ponding-volume toggle
(CB "Pond Sv DOEE" = DOEE Eq 3.23 ponding, SAavg x d_pond, vs. CC "Pond Sv
Wedge" = truncated check-dam wedge, picked by col CA).
Two identical-geometry Dry Swales are placed side by side — one with
CA="DOEE" and one with CA="Actual" — so the only variable is the method.
Two Bioretention cells round out the BMP set; bioretention has a single
DOEE-sanctioned Sv formula (no toggle), so both bio BMPs use the same path.

The site soil is HSG C (Ksat 0.2 ft/d), and each bio CDA tags it on its
impervious row. On HSG C an Enhanced cell without an underdrain cannot
infiltrate its Sv in 72 hours (234.375 > 150 x 0.2 x 3 = 90 CF), so both
cells are "Enhanced w/ Underdrain" (Guidebook Sec. 3.6.4 Eq. 3.6): a 4-in
underdrain with 3 in of stone above it leaves an infiltration sump
d_sump = 1.0 - 0.25 - 4/12 = 0.417 ft <= Ksat x 3 / 0.4 = 1.5 ft. The
retention multiplier is 1.0 either way, so Sv, Rv and the train values
below are those of the Enhanced cell.

Every structural BMP passes the BMP Sizing Check (AV = "✓") and has its
own CDA:

    BMP              SA_top  SA_bot  CDA (SF)  SA:CDA  Freeboard
    BMP-01-BIO-A       150    (=top)    3,150    4.8%    0.25 ft
    BMP-02-BIO-B       150    (=top)    3,150    4.8%    0.25 ft
    BMP-03-SW-DOEE     800      320     8,500    9.4%    1.00 ft (both ends)
    BMP-04-SW-ACT      800      320     8,500    9.4%    1.00 ft (both ends)

Treatment trains (BMP col CD, official General Retention '2. BMP Data' X):
each bioretention cell overflows to one swale, symmetrically, so the two
swales still differ only by the CA method:

    BMP-01-BIO-A -> BMP-03-SW-DOEE
    BMP-02-BIO-B -> BMP-04-SW-ACT

The swale CDAs are mostly wooded (natural cover, Rv 0) so their own 1.7"
runoff P is small and the upstream overflow visibly raises their credit.
Hand-checked (official cols P, Q, R, T, U; CF):

    BMP              P         Q         R         Rv(uncapped)  T         U
    BIO-A / BIO-B    423.9375    0       423.9375  234.375       234.375   189.5625
    SW-DOEE          269.1667  189.5625  458.7292  536.016       458.7292    0
    SW-ACT           269.1667  189.5625  458.7292  353.616       353.616   105.1132

    P_bio   = 1.7/12 * 0.95 * (3,000 imp + 150 BMP)            = 423.9375
    P_swale = 1.7/12 * (0.95 * (1,200 imp + 800 BMP) + 0 * 6,500) = 269.1667
    Bio Rv  = 150*((0.25+2)*0.25 + (0.25+1)*0.40) + 150*0.5   = 234.375
    SWRv required = 1.2/12 * 0.95 * (15,100 imp + 1,900 BMP)    = 1,615
    Rv provided   = 2*234.375 + 458.7292 + 353.616             = 1,281.0952

Expected swale values (identical geometry, only CA differs):

    AC = SA_bot*((Q+R)*0.25 + (T+U)*0.40) + SA_avg*d_pond
       = 320*(2.167*0.25 + 1.25*0.40) + 560*1.0 = 333.36 + 560 = 893.36 CF
    CB (Pond Sv DOEE)  = SA_avg*d_pond = (800+320)/2 * 1.0   = 560 CF
    CC (Pond Sv Wedge) = N_cd*w*X*(H - S*X/2) = 2*4*40*(1 - 0.01*40/2) = 256 CF
    AO, CA="DOEE"   = 893.36 CF
    AO, CA="Actual" = 893.36 - 560 + 256 = 589.36 CF

Run with:

    python -m workbook.sample_two_methods

Output file:

    SW_Required_Provided_DOEE_EISA438_SAMPLE_TwoMethods.xlsx
"""
from __future__ import annotations
from pathlib import Path

from workbook.__main__ import build_workbook, PROJECT_ROOT


OUTPUT = PROJECT_ROOT / "SW_Required_Provided_DOEE_EISA438_SAMPLE_TwoMethods.xlsx"


PROJECT = {
    "Name":            "Two-Methods BMP Test Case",
    "Number":          "DTA-TM01",
    "MS4":             "Non-tidal MS4",
    "AWDZ":            "No",
    "DOEEReview":      "N/A (sample)",
    "TotalLOD":        30000,     # 30,000 sf site
    "RainfallRetention": 1.2,
    "RainfallEisa":      1.7,
    "Trigger":         "MLD",
    "EISA":            "No",
}


# One SDA, same footprint pre vs post, only land-cover composition shifts.
# Tuple: (sda, in_prow, land_use, hsg, pre_in, post_in, out)
# The four CDAs (23,300 sf) sit inside the 30,000 sf SDA; the wooded strip
# along the swales (13,000 sf) is kept.
SDA_ROWS = [
    (1, "No", "Impervious Vehicular",   "", 14000, 15100, 0),
    (1, "No", "Compacted (Open Space)", "C", 2000,     0, 0),
    (1, "No", "Natural (Woods)",        "C", 14000, 13000, 0),
    (1, "No", "BMP",                    "",     0,  1900, 0),   # 2x800 swale + 2x150 bio
]


# One CDA per BMP. Area_Summary auto-lists the CDA IDs used here, so any
# naming works.
#
# Each CDA's total footprint is impervious + BMP (which was impervious
# pre-dev). The BMP land cover equals the BMP's SA_top (plan footprint at
# the top of ponding), which is what the Sizing Check compares against.
# CDA sizes keep SA:CDA inside DOEE's 3%..10% band:
#   bio   150 / 3,150 = 4.8%
#   swale 800 / 8,500 = 9.4%  (1,200 impervious + 6,500 woods + 800 BMP)
# Tuple: (cda_id, sda_id, land_use, hsg, area_within_lod)
CDA_ROWS_PROPOSED = [
    ("CDA-1", "SDA-1", "Impervious Vehicular", "C", 3000),
    ("CDA-2", "SDA-1", "Impervious Vehicular", "C", 3000),
    ("CDA-3", "SDA-1", "Impervious Vehicular", "C", 1200),
    ("CDA-4", "SDA-1", "Impervious Vehicular", "C", 1200),
    ("CDA-3", "SDA-1", "Natural (Woods)",      "C", 6500),
    ("CDA-4", "SDA-1", "Natural (Woods)",      "C", 6500),
    # BMP footprints — pre-dev was impervious, post-dev is BMP land use.
    # Bio 150 sf (vertical-walled); swale SA_top 800 sf = 80 ft x 10 ft top.
    ("CDA-1", "SDA-1", "BMP", "", 150),
    ("CDA-2", "SDA-1", "BMP", "", 150),
    ("CDA-3", "SDA-1", "BMP", "", 800),
    ("CDA-4", "SDA-1", "BMP", "", 800),
]

# CDA_Existing: same footprints but the BMP footprint was impervious pre-dev.
# ("BMP" is not a valid land-use on CDA_Existing dropdown.)
CDA_ROWS_EXISTING = [
    ("CDA-1", "SDA-1", "Impervious Vehicular", "C", 3150),   # 3000 + 150 (pre-dev imp)
    ("CDA-2", "SDA-1", "Impervious Vehicular", "C", 3150),
    ("CDA-3", "SDA-1", "Impervious Vehicular", "C", 2000),   # 1200 + 800
    ("CDA-4", "SDA-1", "Impervious Vehicular", "C", 2000),
    ("CDA-3", "SDA-1", "Natural (Woods)",      "C", 6500),
    ("CDA-4", "SDA-1", "Natural (Woods)",      "C", 6500),
]


# Swale geometry — IDENTICAL between the two swales so the only difference
# is the CA method toggle. Check dams are H_cd = 1.0 ft high every X_cd = 40 ft
# on a 1% grade, so the truncated wedge (256 CF) differs from the DOEE Eq 3.23
# ponding term SAavg x d_pond = 560 CF.
# 3:1 side slopes with d_pond = H_cd = 1.0 ft give a 10 ft top width:
#   SA_top = 80 x (4 + 2*3*1.0) = 800 sf;  SA_bot = 80 x 4 = 320 sf.
# Freeboard = top-of-grade - (invert + H_cd) = 1.0 ft at each end.
SWALE_GEOM = {
    "length": 80.0,  "width":  4.0,
    "inv_us": 100.0, "inv_ds": 99.2,     # slope = 0.01 ft/ft
    "top_us": 102.0, "top_ds": 101.2,    # 2 ft top-of-bank above invert
    "h_cd":   1.0,   "x_cd":   40.0,     # 2 check dams over 80 ft
    "side":   3,
    "sa_bot": 320.0,                     # L x w (SA_top 800 is in BMPS)
}

# Tuple: (sda_num, bmp_name, bmp_type, sub_type, surface_sf, geom, cda_id,
#         swale_method, downstream_bmp)
BMPS = [
    (1, "BMP-01-BIO-A",   "Bioretention", "Enhanced w/ Underdrain", 150,
     {"top_elev": 100.0, "sidewalk_elev": 101.25, "curb_cut_elev": 101.0},
     "CDA-1", None, "BMP-03-SW-DOEE"),
    (1, "BMP-02-BIO-B",   "Bioretention", "Enhanced w/ Underdrain", 150,
     {"top_elev": 100.0, "sidewalk_elev": 101.25, "curb_cut_elev": 101.0},
     "CDA-2", None, "BMP-04-SW-ACT"),
    (1, "BMP-03-SW-DOEE", "Dry Swale",    "—",       800,  # SA_top = L x (w + 2*z*d_pond)
     SWALE_GEOM, "CDA-3", "DOEE", None),
    (1, "BMP-04-SW-ACT",  "Dry Swale",    "—",       800,
     SWALE_GEOM, "CDA-4", "Actual", None),
]


BIO_D_MEDIA    = 2.0
BIO_D_GRAVEL   = 1.0
BIO_D_POND     = 0.5
# Underdrain: 4-in pipe, 3 in (0.25 ft) of stone above it; the stone below
# the pipe is the infiltration sump (template col Y = U - X - W/12).
BIO_UD_SIZE_IN   = 4
BIO_UD_HEADSPACE = 0.25


def _fill_project(ws) -> None:
    for row, key in enumerate(
        ["Name", "Number", "MS4", "AWDZ", "DOEEReview", "TotalLOD",
         "RainfallRetention", "RainfallEisa", "Trigger", "EISA"], start=3):
        ws.cell(row=row, column=2).value = PROJECT[key]


def _fill_sda(ws, col_area: int) -> None:
    """Write SDA rows. col_area=5 for Within LOD; pre vs post is picked by caller."""
    row = 4
    for sda_num, in_prow, land_use, hsg, pre_in, post_in, out in SDA_ROWS:
        area = pre_in if col_area == 5 and ws.title == "SDA_Existing" else (
               post_in if ws.title == "SDA_Proposed" else 0)
        if area == 0 and out == 0:
            continue
        ws.cell(row=row, column=1).value = f"SDA-{sda_num}"
        ws.cell(row=row, column=2).value = in_prow
        ws.cell(row=row, column=3).value = land_use
        if land_use not in ("Impervious Vehicular", "Impervious Non-Vehicular", "BMP"):
            ws.cell(row=row, column=4).value = hsg
        ws.cell(row=row, column=5).value = area
        ws.cell(row=row, column=6).value = out
        row += 1


def _fill_cda(ws, rows) -> None:
    """CDA rows carry the underlying soil (HSG C) on impervious rows too, so
    the BMP Ksat lookup (col AB) sees it; BMP footprint rows stay blank."""
    row = 4
    for cda_id, sda_id, land_use, hsg, area in rows:
        ws.cell(row=row, column=1).value = cda_id
        ws.cell(row=row, column=2).value = sda_id
        ws.cell(row=row, column=3).value = land_use
        if hsg:
            ws.cell(row=row, column=4).value = hsg
        ws.cell(row=row, column=5).value = area
        row += 1


def _fill_bmp(ws) -> None:
    row = 6
    for (sda_num, bmp_name, bmp_type, sub_type, surface_sf, geom, cda_id,
         swale_method, downstream) in BMPS:
        ws.cell(row=row, column=1).value = bmp_name
        ws.cell(row=row, column=2).value = f"SDA-{sda_num}"
        ws.cell(row=row, column=3).value = cda_id
        ws.cell(row=row, column=4).value = bmp_type
        ws.cell(row=row, column=5).value = sub_type

        if bmp_type == "Bioretention":
            ws.cell(row=row, column=14).value = surface_sf   # N — SA_top
            ws.cell(row=row, column=17).value = 0.25         # Q — d_topsoil
            ws.cell(row=row, column=18).value = BIO_D_MEDIA  # R — d_media
            ws.cell(row=row, column=20).value = 0.25         # T — d_choker
            ws.cell(row=row, column=21).value = BIO_D_GRAVEL # U — d_gravel
            ws.cell(row=row, column=22).value = "Y"          # V — Underdrain
            ws.cell(row=row, column=23).value = BIO_UD_SIZE_IN    # W — UD size (in)
            ws.cell(row=row, column=24).value = BIO_UD_HEADSPACE  # X — UD headspace (ft)
            ws.cell(row=row, column=27).value = BIO_D_POND   # AA — d_pond
            # Bio supplemental (AW-BE)
            ws.cell(row=row, column=49).value = geom["top_elev"]      # AW
            ws.cell(row=row, column=51).value = 0.25                  # AY — 15-yr head
            ws.cell(row=row, column=52).value = geom["sidewalk_elev"] # AZ
            ws.cell(row=row, column=53).value = geom["curb_cut_elev"] # BA
            ws.cell(row=row, column=57).value = 1                     # BE — cleanouts
        elif bmp_type == "Dry Swale":
            ws.cell(row=row, column=14).value = surface_sf          # N — SA_top (top-of-ponding area)
            ws.cell(row=row, column=15).value = geom["sa_bot"]      # O — SA_bot = L x w
            ws.cell(row=row, column=17).value = 0.167               # Q — d_topsoil
            ws.cell(row=row, column=18).value = BIO_D_MEDIA         # R — d_media
            ws.cell(row=row, column=20).value = 0.25                # T — d_choker
            ws.cell(row=row, column=21).value = BIO_D_GRAVEL        # U — d_gravel
            ws.cell(row=row, column=27).value = geom["h_cd"]        # AA — d_pond
            # Swale supplemental (BF-BW)
            ws.cell(row=row, column=58).value = geom["length"]      # BF — L_s
            ws.cell(row=row, column=59).value = geom["width"]       # BG — w_s
            ws.cell(row=row, column=60).value = geom["side"]        # BH — side slope 3:1
            ws.cell(row=row, column=63).value = geom["top_us"]      # BK — grade US
            ws.cell(row=row, column=64).value = geom["top_ds"]      # BL — grade DS
            ws.cell(row=row, column=69).value = geom["inv_us"]      # BQ — inv US
            ws.cell(row=row, column=70).value = geom["inv_ds"]      # BR — inv DS
            ws.cell(row=row, column=73).value = geom["h_cd"]        # BU — H_cd
            ws.cell(row=row, column=74).value = geom["x_cd"]        # BV — X_cd
            ws.cell(row=row, column=75).value = 1                   # BW — cleanouts
            if swale_method:
                ws.cell(row=row, column=79).value = swale_method    # CA — method toggle
        if downstream:
            ws.cell(row=row, column=82).value = downstream      # CD — Downstream BMP
        row += 1


def build_sample() -> Path:
    wb = build_workbook()
    _fill_project(wb["PROJECT"])
    _fill_sda(wb["SDA_Existing"], col_area=5)
    _fill_sda(wb["SDA_Proposed"], col_area=5)
    _fill_cda(wb["CDA_Existing"], CDA_ROWS_EXISTING)
    _fill_cda(wb["CDA_Proposed"], CDA_ROWS_PROPOSED)
    _fill_bmp(wb["BMP"])
    wb.save(OUTPUT)
    return OUTPUT


if __name__ == "__main__":
    out = build_sample()
    print(f"Saved sample: {out}")
