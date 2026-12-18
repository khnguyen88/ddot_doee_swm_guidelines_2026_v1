"""Generate a sample-populated workbook using Minnesota Ave data.

Pulls the first 10 drainage-area land-cover entries from the DDOT MEP
Worksheet 90% Phase Sample (Minnesota Ave Great Street Test Case) and
fills them into a fresh workbook so a reviewer can see all 18 sheets
flowing with realistic numbers.

Run with:

    python -m workbook.sample

Output file:

    SW_Required_Provided_DOEE_EISA438_SAMPLE_MinnesotaAve.xlsx
"""
from __future__ import annotations
from pathlib import Path

from workbook.__main__ import build_workbook, PROJECT_ROOT


OUTPUT = PROJECT_ROOT / "SW_Required_Provided_DOEE_EISA438_SAMPLE_MinnesotaAve.xlsx"


# ---------------------------------------------------------------------------
# Sample data derived from DDOT 90% Phase Sample (Minnesota Ave Great Street)
# ---------------------------------------------------------------------------
#
# Source: docs/doee_spreadsheet_calculators/DDOT MEP Worksheet 012019.xlsx
# Tab:    '90% Phase Sample'
# DAs:    First 10 (DDOT DA IDs 57, 58, 61, 68, 82, 86, 88, 89, 90, 91)
#
# Each sample SDA maps to a DDOT DA. HSG "A/D" and "Urban Land" are both
# mapped to "D" (conservative) since those aren't valid dropdown values.
# BMP dimensions are fabricated to be plausible given the DDOT Max Sv
# targets; exact Sv match is not required — the sample demonstrates data
# flow, not DDOT validation.
#
# Every structural BMP passes the BMP Sizing Check (AV = "✓"):
#
#   BMP        Type          SA_top  SA_bot  CDA      CDA (SF)  SA:CDA  Freeboard
#   BMP-02-A   Bioretention    210   (=top)  CDA-2-1    3,000    7.0%   0.25 ft
#   BMP-02-B   PP (150 sf)       —      —    CDA-2-2      450      —      —
#   BMP-03-A   PP (1,290 sf)     —      —    CDA-3      3,870      —      —
#   BMP-04-A   PP (930 sf)       —      —    CDA-4      2,790      —      —
#   BMP-05-A   PP (1,870 sf)     —      —    CDA-5-1    3,740      —      —
#   BMP-05-S   Dry Swale       250     100   CDA-5-2    3,000    8.3%   0.75 ft
#   BMP-06-A   Bioretention    225   (=top)  CDA-6      3,000    7.5%   0.25 ft
#   BMP-07-A   Bioretention    220   (=top)  CDA-7      3,000    7.3%   0.25 ft
#   BMP-08-A   Bioretention  1,000   (=top)  CDA-8     10,685    9.4%   0.25 ft
#
# PP CDAs are impervious-only (no HSG) so PP Ksat is 0 and the drawdown
# check does not apply; reservoir depth is 1.0 ft (DOEE minimum).
#
# The bioretention planters are the DOEE Standard design with an
# underdrain. Every SDA is HSG D (Ksat 0.06 ft/d), below the 0.1 ft/d an
# Enhanced design needs (Guidebook Sec. 3.6.4, Eq. 3.6/3.7; official
# '3.6 Bioretention' C68-C73), so Enhanced is not available on this soil
# (Appendix A: "poor infiltration ... an underdrain is required and the
# enhanced bioretention option is not available"). Standard earns
# Rv = 0.6 x Sv. Each planter CDA tags its impervious row with HSG D so the
# BMP Ksat lookup (col AB) sees the soil.

PROJECT = {
    "Name":            "Minnesota Ave Great Street Test Case",
    "Number":          "DTA-ZZZ",
    "MS4":             "Tidal MS4",
    "AWDZ":            "No",
    "DOEEReview":      "N/A (sample)",
    "TotalLOD":        72199,    # in-LOD total of the 10 sampled DAs (full DDOT project ~5.1 ac)
    "RainfallRetention": 1.2,     # DOEE SWRv — MLD trigger
    "RainfallEisa":      1.7,     # EISA 438 95th percentile
    "Trigger":         "MLD",
    "EISA":            "No",
}

# Each SDA carries explicit pre- and post-development land-cover inside the
# LOD plus an offsite (outside-LOD) component that stays unchanged.
#
# Rationale: a project triggers DOEE SWRv via disturbance ≥ 5,000 sf (MLD),
# not via cover change. For pedagogical clarity, this fixture models the
# pre-development condition as a plausible mixed-cover baseline (part road,
# part compacted shoulder, part natural strip) and the post-development
# condition as the as-built street surface — fully impervious vehicular
# plus a residual compacted shoulder. The total in-LOD area per SDA is
# preserved pre→post, so no new land is added; only the composition shifts.
#
# Tuple shape:
#   (sda_num, ddot_da,
#    (imp_in_pre,  comp_in_pre,  nat_in_pre),      # pre-development inside LOD
#    (imp_in_post, comp_in_post, nat_in_post),     # post-development inside LOD
#    (imp_out,     comp_out,     nat_out),         # outside LOD (unchanged)
#    hsg)
SDAS = [
    (1,  57, (2832, 1062, 3186), (6910,  170, 0), (1097,    0, 0), "D"),
    (2,  58, (3519, 1408, 2111), (6689,  349, 0), ( 745,    0, 0), "D"),
    (3,  61, (4176,  696, 2088), (6860,  100, 0), ( 120, 2083, 0), "D"),
    (4,  68, (2230, 1592, 2548), (5720,  650, 0), (3000,    0, 0), "D"),
    (5,  82, (4543, 2065, 1652), (6820, 1440, 0), (   0,  342, 0), "D"),
    (6,  86, (6077,  868, 1736), (8441,  240, 0), (   0,    0, 0), "D"),
    (7,  88, (2889,  963, 2569), (6117,  304, 0), (   0,    0, 0), "D"),
    (8,  89, (5955, 1787, 4168), (10685, 1225, 0), (  0,    0, 0), "D"),
    (9,  90, (4343, 1336, 1003), (6682,    0, 0), (   0,    0, 0), "D"),
    (10, 91, ( 839,  559, 1399), (2797,    0, 0), (   0, 1469, 0), "D"),
]

# BMP opportunities per SDA, derived from DDOT sample columns Y (Bio opp),
# AA (PP opp), AG (Max Bio Sv), AH (Max PP Sv). Trees from AJ/AK (planted)
# and Q/S/U (preserved).
#
# (sda_num, bmp_name, bmp_type, sub_type, surface_sf, trees_dict, geom_dict)
#
# trees_dict keys: plt_sm, plt_lg, pres_sm, pres_lg, pres_sp, pres_hr
# Bioretention here = vertical-walled PROW street planters: SA_top is the
# DDOT bio opportunity area and SA_bot is left blank (= SA_top). Surface
# 100.0, ponding to 100.5 plus a 0.25 ft 15-yr head = 100.75; curb-cut
# inlet 101.0 and sidewalk 101.25 → freeboard 0.25 ft.
#
# geom_dict keys for Bioretention: top_elev, sidewalk_elev, curb_cut_elev
# geom_dict keys for Dry Swale:   length, width, side, sa_bot, inv_us, inv_ds,
#                                 top_us, top_ds, head_15yr, h_cd, x_cd
BIO_GEOM = {"top_elev": 100.0, "sidewalk_elev": 101.25, "curb_cut_elev": 101.0}

BMPS = [
    # SDA-2 — Bio opp 210, PP opp 150
    (2, "BMP-02-A", "Bioretention", "Standard", 210, {},
     BIO_GEOM),
    (2, "BMP-02-B", "Permeable Pavement", "Enhanced", 150, {}, {}),
    # SDA-3 — PP opp 1290
    (3, "BMP-03-A", "Permeable Pavement", "Enhanced", 1290, {}, {}),
    # SDA-4 — PP opp 930, 2 planted large trees
    (4, "BMP-04-A", "Permeable Pavement", "Enhanced", 930, {}, {}),
    (4, "BMP-04-T", "Planted Trees", "—", 0, {"plt_lg": 2}, {}),
    # SDA-5 — PP opp 1870, trees, NEW Dry Swale. The swale is kept small so
    # it and the PP CDA both fit in the 8,260 sf SDA: L 50 ft, bottom w 2 ft,
    # 3:1 sides, d_pond = H_cd = 0.5 ft → top width 5 ft.
    #   SA_top = 50 x (2 + 2*3*0.5) = 250 sf; SA_bot = 50 x 2 = 100 sf.
    # Inverts 100.0 → 99.0 (S = 0.02); check dams every 25 ft. Top of grade
    # 101.5 / 100.5 with a 0.25 ft 15-yr head → freeboard 0.75 ft each end.
    (5, "BMP-05-A", "Permeable Pavement", "Enhanced", 1870, {}, {}),
    (5, "BMP-05-S", "Dry Swale", "—", 250, {},
     {"length": 50, "width": 2, "side": 3, "sa_bot": 100,
      "inv_us": 100.0, "inv_ds": 99.0, "top_us": 101.5, "top_ds": 100.5,
      "head_15yr": 0.25, "h_cd": 0.5, "x_cd": 25}),
    (5, "BMP-05-T", "Planted Trees", "—", 0, {"plt_lg": 8, "pres_lg": 2}, {}),
    # SDA-6 — Bio opp 225, 2 planted large
    (6, "BMP-06-A", "Bioretention", "Standard", 225, {},
     BIO_GEOM),
    (6, "BMP-06-T", "Planted Trees", "—", 0, {"plt_lg": 2}, {}),
    # SDA-7 — Bio opp 220, 1 planted large
    (7, "BMP-07-A", "Bioretention", "Standard", 220, {},
     BIO_GEOM),
    (7, "BMP-07-T", "Planted Trees", "—", 0, {"plt_lg": 1}, {}),
    # SDA-8 — Bio opp 1000, 3 planted large
    (8, "BMP-08-A", "Bioretention", "Standard", 1000, {},
     BIO_GEOM),
    (8, "BMP-08-T", "Planted Trees", "—", 0, {"plt_lg": 3}, {}),
    # SDA-9 — 3 planted large (trees only)
    (9, "BMP-09-T", "Planted Trees", "—", 0, {"plt_lg": 3}, {}),
    # SDA-10 — 2 planted large (trees only)
    (10, "BMP-10-T", "Planted Trees", "—", 0, {"plt_lg": 2}, {}),
]

# CDA per structural BMP: (cda_id, [(land_use, area_within_lod), ...]).
# CDA_Proposed carries the BMP footprint (= SA_top) as "BMP" land cover,
# carved out of the CDA's impervious area; CDA_Existing folds it back into
# impervious, so CDA totals (and Area Match) are unchanged.
#
# Bio/swale CDAs are sized so SA:CDA sits inside DOEE's 3%..10% band
# (roughly 7-9%, i.e. each planter takes ~3,000 sf of street runoff).
# PP CDAs are 3x the PP area, except BMP-05-A at 2x so it and the swale
# CDA fit inside SDA-5.
CDAS = {
    "BMP-02-A": ("CDA-2-1", [("Impervious Vehicular", 2790), ("BMP", 210)]),
    "BMP-02-B": ("CDA-2-2", [("Impervious Vehicular", 450)]),
    "BMP-03-A": ("CDA-3",   [("Impervious Vehicular", 3870)]),
    "BMP-04-A": ("CDA-4",   [("Impervious Vehicular", 2790)]),
    "BMP-05-A": ("CDA-5-1", [("Impervious Vehicular", 3740)]),
    "BMP-05-S": ("CDA-5-2", [("Impervious Vehicular", 2750), ("BMP", 250)]),
    "BMP-06-A": ("CDA-6",   [("Impervious Vehicular", 2775), ("BMP", 225)]),
    "BMP-07-A": ("CDA-7",   [("Impervious Vehicular", 2780), ("BMP", 220)]),
    "BMP-08-A": ("CDA-8",   [("Impervious Vehicular", 9685), ("BMP", 1000)]),
}

# BMP sizing defaults (used for every structural BMP)
BIO_D_MEDIA  = 2.0     # ft
BIO_D_GRAVEL = 1.0     # ft (DOEE minimum gravel depth)
BIO_D_POND   = 0.5     # ft
PP_D_RESERVOIR = 1.0   # ft
# Standard underdrain: 4-in perforated pipe (Guidebook Sec. 3.6.4: 4- or
# 6-in) on a 2-in stone bed, 6 in of stone above the pipe. Template col Y
# (stone below the pipe) = U - X - W/12 = 1.0 - 0.5 - 4/12 = 0.167 ft.
BIO_UD_SIZE_IN   = 4      # W — underdrain diameter (in)
BIO_UD_HEADSPACE = 0.5    # X — stone above the pipe (ft)


# ---------------------------------------------------------------------------
# Populate helpers
# ---------------------------------------------------------------------------
def _fill_project(ws) -> None:
    """Overwrite PROJECT sheet value cells (rows 3-12, col B) with sample data."""
    row_values = {
        3:  PROJECT["Name"],
        4:  PROJECT["Number"],
        5:  PROJECT["MS4"],
        6:  PROJECT["AWDZ"],
        7:  PROJECT["DOEEReview"],
        8:  PROJECT["TotalLOD"],
        9:  PROJECT["RainfallRetention"],
        10: PROJECT["RainfallEisa"],
        11: PROJECT["Trigger"],
        12: PROJECT["EISA"],
    }
    for row, val in row_values.items():
        ws.cell(row=row, column=2).value = val


def _fill_sda_existing(ws) -> None:
    """Write pre-development SDA rows to SDA_Existing (6 input cols A-F)."""
    row = 4
    for sda_num, _ddot, pre_in, _post_in, out, hsg in SDAS:
        sda_id = f"SDA-{sda_num}"
        covers = [
            ("Impervious Vehicular",   None, pre_in[0], out[0]),
            ("Compacted (Open Space)", hsg,  pre_in[1], out[1]),
            ("Natural (Woods)",        hsg,  pre_in[2], out[2]),
        ]
        for land_use, use_hsg, area_in, area_out in covers:
            if not (area_in or area_out):
                continue
            ws.cell(row=row, column=1).value = sda_id
            ws.cell(row=row, column=2).value = "Yes"
            ws.cell(row=row, column=3).value = land_use
            if use_hsg:
                ws.cell(row=row, column=4).value = use_hsg
            ws.cell(row=row, column=5).value = area_in
            ws.cell(row=row, column=6).value = area_out
            row += 1


def _sda_bmp_footprint(sda_num: int) -> int:
    """Total BMP land cover (bio/swale SA_top) in an SDA, from CDAS."""
    return sum(area for b in BMPS if b[0] == sda_num and b[1] in CDAS
               for lu, area in CDAS[b[1]][1] if lu == "BMP")


def _fill_sda_proposed(ws) -> None:
    """Write post-development SDA rows to SDA_Proposed (6 input cols A-F).

    BMP footprints (bio planters, swale) are carved out of the DDOT post
    impervious area as "BMP" land cover, so the SDA total is unchanged."""
    row = 4
    for sda_num, _ddot, _pre_in, post_in, out, hsg in SDAS:
        sda_id = f"SDA-{sda_num}"
        bmp_sf = _sda_bmp_footprint(sda_num)
        covers = [
            ("Impervious Vehicular",   None, post_in[0] - bmp_sf, out[0]),
            ("Compacted (Open Space)", hsg,  post_in[1], out[1]),
            ("Natural (Woods)",        hsg,  post_in[2], out[2]),
            ("BMP",                    None, bmp_sf, 0),
        ]
        for land_use, use_hsg, area_in, area_out in covers:
            if not (area_in or area_out):
                continue
            ws.cell(row=row, column=1).value = sda_id
            ws.cell(row=row, column=2).value = "Yes"
            ws.cell(row=row, column=3).value = land_use
            if use_hsg:
                ws.cell(row=row, column=4).value = use_hsg
            ws.cell(row=row, column=5).value = area_in
            ws.cell(row=row, column=6).value = area_out
            row += 1


def _existing_covers() -> dict[str, list[tuple[str, str | None, int]]]:
    """Pre-development makeup of each CDA, {cda_id: [(land_use, hsg, sf)]}.

    The CDA keeps its proposed total (so Area Match holds) but is carved out
    of its SDA's pre-development cover, impervious first, then compacted,
    then natural: the SDA's CDAs together never claim more of a land cover
    than the SDA_Existing row holds."""
    out = {}
    for sda_num, _ddot, pre_in, _post_in, _out, hsg in SDAS:
        left = [["Impervious Vehicular", None, pre_in[0]],
                ["Compacted (Open Space)", hsg, pre_in[1]],
                ["Natural (Woods)", hsg, pre_in[2]]]
        for b in BMPS:
            if b[0] != sda_num or b[1] not in CDAS:
                continue
            cda_id, covers = CDAS[b[1]]
            need = sum(a for _lu, a in covers)
            parts = []
            for cover in left:
                take = min(need, cover[2])
                if take:
                    parts.append((cover[0], cover[1], take))
                    cover[2] -= take
                    need -= take
            assert need == 0, f"{cda_id} does not fit in SDA-{sda_num}"
            out[cda_id] = parts
    return out


def _fill_cda_impl(ws, existing: bool) -> None:
    row = 4
    pre = _existing_covers() if existing else {}
    for sda_num, bmp_name, bmp_type, *_rest in BMPS:
        if bmp_name not in CDAS:
            continue
        cda_id, covers = CDAS[bmp_name]
        # Bioretention CDAs tag the underlying soil (the SDA's HSG) on their
        # impervious rows, Existing and Proposed alike, for the BMP Ksat
        # lookup. PP CDAs stay untagged (PP Ksat 0, see the header note).
        soil = next(h for n, *_x, h in SDAS if n == sda_num)
        tag = soil if bmp_type == "Bioretention" else None
        if existing:
            # Pre-development: the BMP footprint was part of the SDA's
            # pre-development cover (mostly impervious street).
            rows = [(lu, tag if lu == "Impervious Vehicular" else h, a)
                    for lu, h, a in pre[cda_id]]
        else:
            rows = [(lu, tag if lu != "BMP" else None, a) for lu, a in covers]
        for land_use, hsg, area in rows:
            ws.cell(row=row, column=1).value = cda_id
            ws.cell(row=row, column=2).value = f"SDA-{sda_num}"
            ws.cell(row=row, column=3).value = land_use
            if hsg:
                ws.cell(row=row, column=4).value = hsg
            ws.cell(row=row, column=5).value = area       # Area Within LOD
            row += 1


def _fill_cda_existing(ws) -> None:
    """Write pre-development CDA rows to CDA_Existing (same totals as proposed, so Area Match stays OK)."""
    _fill_cda_impl(ws, existing=True)


def _fill_cda_proposed(ws) -> None:
    """Write post CDA rows to CDA_Proposed (6 input cols A-F)."""
    _fill_cda_impl(ws, existing=False)


def _fill_bmp(ws) -> None:
    """Write BMP rows (names, types, dimensions, tree counts) using the new
    81-col schema.  Data rows start at row 6 (header is rows 1-5).

    Columns:
        A  BMP Name
        B  SDA_ID
        C  CDA_ID
        D  BMP Type
        E  Sub-Type
        F  PP Surface Area
        G  PP Reservoir Depth
        I  PP Ksat (auto-formula — don't overwrite)
        N  Bio SA_top (user)
        O  Bio SA_bot (user; blank → SA_bot = SA_top)
        Q  Bio d_topsoil
        R  Bio d_media
        T  Bio d_choker
        U  Bio d_gravel
        V  Bio Underdrain Y/N
        W  Bio UD size (in), X UD headspace (ft)
        AA Bio d_pond
        AB Bio Ksat (auto-formula — don't overwrite)
        AH-AM # Planted/Preserved trees (6 cols)
        AW Bio surface elev, AY 15-yr head, AZ sidewalk, BA curb-cut, BE cleanouts
        BF-BV Swale supplemental geometry
    """
    row = 6                          # new data range starts at row 6
    for sda_num, bmp_name, bmp_type, sub_type, surface_sf, trees, geom in BMPS:
        ws.cell(row=row, column=1).value = bmp_name
        ws.cell(row=row, column=2).value = f"SDA-{sda_num}"

        if bmp_type in ("Planted Trees", "Preserve Trees"):
            ws.cell(row=row, column=4).value = bmp_type
            ws.cell(row=row, column=5).value = "—"
            # Tree counts in new schema: AH-AM = cols 34-39
            ws.cell(row=row, column=34).value = trees.get("plt_sm", 0)
            ws.cell(row=row, column=35).value = trees.get("plt_lg", 0)
            ws.cell(row=row, column=36).value = trees.get("pres_sm", 0)
            ws.cell(row=row, column=37).value = trees.get("pres_lg", 0)
            ws.cell(row=row, column=38).value = trees.get("pres_sp", 0)
            ws.cell(row=row, column=39).value = trees.get("pres_hr", 0)
            row += 1
            continue

        # Structural BMP — attach its CDA
        ws.cell(row=row, column=3).value = CDAS[bmp_name][0]
        ws.cell(row=row, column=4).value = bmp_type
        ws.cell(row=row, column=5).value = sub_type

        if bmp_type == "Permeable Pavement":
            ws.cell(row=row, column=6).value = surface_sf      # F — Aₚ
            ws.cell(row=row, column=7).value = PP_D_RESERVOIR  # G — dₚ
            # Col I (Ksat): auto-formula, do not overwrite.
        elif bmp_type == "Bioretention":
            ws.cell(row=row, column=14).value = surface_sf     # N — SA_top
            # O (SA_bot) left blank → SA_bot = SA_top (vertical-walled planter).
            ws.cell(row=row, column=17).value = 0.25           # Q — d_topsoil
            ws.cell(row=row, column=18).value = BIO_D_MEDIA    # R — d_media
            ws.cell(row=row, column=20).value = 0.25           # T — d_choker
            ws.cell(row=row, column=21).value = BIO_D_GRAVEL   # U — d_gravel
            ws.cell(row=row, column=22).value = "Y"            # V — Underdrain (Standard)
            ws.cell(row=row, column=23).value = BIO_UD_SIZE_IN    # W — UD size (in)
            ws.cell(row=row, column=24).value = BIO_UD_HEADSPACE  # X — UD headspace (ft)
            ws.cell(row=row, column=27).value = BIO_D_POND     # AA — d_pond
            # AB (Ksat): auto-formula, do not overwrite (0 for Standard).
        elif bmp_type == "Dry Swale":
            ws.cell(row=row, column=14).value = surface_sf     # N — SA_top = L(w + 2 z d)
            ws.cell(row=row, column=15).value = geom["sa_bot"] # O — SA_bot = L x w
            ws.cell(row=row, column=17).value = 0.167          # Q — d_topsoil
            ws.cell(row=row, column=18).value = BIO_D_MEDIA    # R — d_media
            ws.cell(row=row, column=20).value = 0.25           # T — d_choker
            ws.cell(row=row, column=21).value = BIO_D_GRAVEL   # U — d_gravel
            ws.cell(row=row, column=27).value = geom["h_cd"]   # AA — d_pond = H_cd
            # Swale supplemental geometry (BF-BV area, cols 58-74)
            ws.cell(row=row, column=58).value = geom["length"]   # BF — L_s
            ws.cell(row=row, column=59).value = geom["width"]    # BG — w_s
            ws.cell(row=row, column=60).value = geom["side"]     # BH — side slope 3:1
            ws.cell(row=row, column=69).value = geom["inv_us"]   # BQ — inv US
            ws.cell(row=row, column=70).value = geom["inv_ds"]   # BR — inv DS
            # BK-BL top-of-grade US/DS:
            ws.cell(row=row, column=63).value = geom["top_us"]
            ws.cell(row=row, column=64).value = geom["top_ds"]
            ws.cell(row=row, column=72).value = geom["head_15yr"]  # BT — 15-yr head
            ws.cell(row=row, column=73).value = geom["h_cd"]     # BU — H_cd
            ws.cell(row=row, column=74).value = geom["x_cd"]     # BV — X_cd
            ws.cell(row=row, column=75).value = 1                # BW — cleanouts

        # Bio supplemental geometry (AW-BE area, cols 49-57).
        if bmp_type == "Bioretention" and geom:
            if "top_elev" in geom:
                ws.cell(row=row, column=49).value = geom["top_elev"]      # AW — surface elev
            # Ponding elev is AUTO (AX = AW + d_pond); 15-yr head above it:
            ws.cell(row=row, column=51).value = 0.25                       # AY — 15-yr head
            if "sidewalk_elev" in geom:
                ws.cell(row=row, column=52).value = geom["sidewalk_elev"]  # AZ — sidewalk
            if "curb_cut_elev" in geom:
                ws.cell(row=row, column=53).value = geom["curb_cut_elev"]  # BA — curb-cut
            ws.cell(row=row, column=57).value = 1                          # BE — cleanouts

        row += 1


def _fill_mep_summary(ws) -> None:
    """Set Water Table OK, Bedrock OK, Hotspot Found cells on CORRECT_MEP_SUMMARY.

    These are the Step 2/3 user-judgment cells (M, N, P) on data rows 12-21.
    O (Infiltration Rate) is an auto-formula — do not overwrite.
    """
    for i in range(10):
        r = 12 + i
        ws.cell(row=r, column=13).value = "Yes"   # Water Table OK?
        ws.cell(row=r, column=14).value = "Yes"   # Bedrock OK?
        ws.cell(row=r, column=16).value = "No"    # Hotspot Concern Found?


def build_sample() -> Path:
    """Build the sample workbook and save to OUTPUT. Return the written path."""
    wb = build_workbook()
    _fill_project(wb["PROJECT"])
    _fill_sda_existing(wb["SDA_Existing"])
    _fill_sda_proposed(wb["SDA_Proposed"])
    _fill_cda_existing(wb["CDA_Existing"])
    _fill_cda_proposed(wb["CDA_Proposed"])
    _fill_bmp(wb["BMP"])
    _fill_mep_summary(wb["CORRECT_MEP_SUMMARY"])
    wb.save(OUTPUT)
    return OUTPUT


if __name__ == "__main__":
    out = build_sample()
    print(f"Saved sample: {out}")
