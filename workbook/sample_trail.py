"""Generate a second sample-populated workbook — anonymous Multi-Use Trail.

Dimensions and land-cover values are adapted from the Stantec EISA Section 438
hand-worked example at docs/manual_guidance/EISA 438 sample comps.pdf. The
sample is deliberately UNNAMED (no site, agency, or ownership label) so it can
serve as a generic EISA 438 teaching artifact distinct from any production
project.

Why: Minnesota Ave is a DDOT PROW streetscape (10 SDAs, no EISA). This fixture
is a federal/park trail retrofit (1 SDA with 7 mixed-HSG land-cover rows, EISA
applies). The two samples together exercise both DOEE MLD and EISA 438
compliance pathways through the summary + education apps.

Run with:

    python -m workbook.sample_trail

Output file:

    SW_Required_Provided_DOEE_EISA438_SAMPLE_Trail.xlsx
"""
from __future__ import annotations
from pathlib import Path

from workbook.__main__ import build_workbook, PROJECT_ROOT


OUTPUT = PROJECT_ROOT / "SW_Required_Provided_DOEE_EISA438_SAMPLE_Trail.xlsx"


PROJECT = {
    "Name":            "Multi-Use Trail Test Case",
    "Number":          "DTA-TRL1",
    "MS4":             "CSS w/ GI",
    "AWDZ":            "No",
    "DOEEReview":      "N/A (sample)",
    "TotalLOD":        498179,      # 11.44 ac
    "RainfallRetention": 1.2,       # DOEE SWRv default (MLD); EISA 438 is the authoritative target
    "RainfallEisa":      1.7,       # EISA 438 95th percentile for DC
    "Trigger":         "MLD",
    "EISA":            "Yes",       # Federal/park project — EISA applies
}


# The Trail sample has ONE SDA with multiple land-cover rows differentiated by HSG.
# Unlike Minnesota Ave (one HSG per SDA), this exercises mixed-HSG accounting.
#
# Pre-development total: 498,179 sf (natural grass + woods + existing impervious)
# Post-development total: 498,179 sf (expanded impervious + regraded grass)
#
# Pre-dev source: EISA 438 sample comps PDF p.2 (Rock Creek Park Multi-Use Trail)
# Post-dev source: EISA 438 sample comps PDF p.4
#
# One land cover's pre area had a 5,000 sf transcription discrepancy in the
# hand-drawn sample; adjusted here (Natural (Woods) HSG C: 100,778 → 105,778)
# so pre + post both sum to the stated LOD of 498,179 sf.
#
# The bioretention / bio-swale footprints (SA_top: 804 + 2,329 + 500 =
# 3,633 sf) sit in the PDF's regraded-grass areas. They are split out of
# Compacted (Open Space) here as "BMP" land cover so the SDA matches the
# CDA "BMP" rows: grass B 73,905 - 804 - 500 = 72,601; grass C
# 197,079 - 2,329 = 194,750.
#
# The porous-asphalt trail surfaces (21,964 + 34,051 + 71,188 = 127,203 sf)
# are part of the PDF's post-development impervious area. They are split
# out of Impervious Vehicular as "BMP" land cover the same way:
# impervious 190,243 - 127,203 = 63,040; BMP 3,633 + 127,203 = 130,836.
# Totals are unchanged (498,179 sf), and so are SWRv and the EISA runoff
# (BMP land cover has the impervious Rv 0.95 and CN 98).
#
# Tuple shape (one row per SDA land-cover combination):
#   (sda_num, in_prow, land_use, hsg, pre_in, post_in, out)
SDA_ROWS = [
    # (sda, prow, land_use,                hsg, pre_in,  post_in, out)
    (1, "No", "Impervious Vehicular",       "D",  104523,  63040, 0),  # imp (any HSG; 190,243 - 127,203 PP)
    (1, "No", "Compacted (Open Space)",     "A",   28343,  36952, 0),  # grass A
    (1, "No", "Compacted (Open Space)",     "B",   56686,  72601, 0),  # grass B (73,905 - 1,304 BMP)
    (1, "No", "Compacted (Open Space)",     "C",  151163, 194750, 0),  # grass C (197,079 - 2,329 BMP)
    (1, "No", "Natural (Woods)",            "A",   18895,      0, 0),  # woods A (removed)
    (1, "No", "Natural (Woods)",            "B",   32791,      0, 0),  # woods B (removed)
    (1, "No", "Natural (Woods)",            "C",  105778,      0, 0),  # woods C (removed; +5000 fix)
    (1, "No", "BMP",                        "",        0, 130836, 0),  # PP A/B/C + bio B + bio C + swale B footprints
]


# CDAs — one per structural BMP. The HSG on a CDA row is the underlying
# soil; the BMP Ksat lookup reads the most restrictive HSG in the CDA.
#
# Permeable pavement: each CDA is the porous-asphalt surface (BMP land
# cover = Ap) plus only the adjacent trail impervious that sheet-flows onto
# it (~0.4 x Ap, DOEE wants PP run-on to be mostly impervious):
#   CDA-PA-A  21,964 + 8,500  = 30,464 sf   (HSG A)
#   CDA-PA-B  34,051 + 13,500 = 47,551 sf   (HSG B)
#   CDA-PA-C  71,188 + 28,000 = 99,188 sf   (HSG C)
# The PP storage (Ap x dp x 0.4 plus the infiltration term) is far above
# the 1.7" runoff from the CDA, so each PP's retention credit is capped at
# Max BMP Credit = 1.7/12 x 0.95 x CDA (all impervious + BMP cover:
# 4,100 / 6,400 / 13,349 CF): the PP retains the full 1.7" runoff from its
# whole CDA. The grass in the bioretention CDAs counts at Rv 0.25, so
# SW-BR-B and SW-BR-C are capped at 802 / 1,988 CF.
#
# Bioretention / bio-swale CDAs sit in the regraded grass: BMP footprint
# (= SA_top) + a strip of trail impervious + grass. SA:CDA stays inside
# DOEE's 3%..10% band:
#   SW-BR-B   804 / 12,000 = 6.7%
#   SW-BR-C 2,329 / 30,000 = 7.8%
#   SW-BS-B   500 /  8,000 = 6.25%
#
# Every CDA lies inside SDA-1, so for each land cover the CDA areas summed
# over all CDAs stay within the SDA_Proposed area (HSG counts for the
# pervious covers only; impervious / BMP rows are "any HSG"):
#   Impervious      62,000 <=  63,040
#   Compacted B     13,696 <=  72,601
#   Compacted C     20,671 <= 194,750
#   BMP            130,836 <= 130,836
#
# Tuple shape:
#   (cda_id, sda_id, land_use, hsg, area_within_lod)
CDA_ROWS_PROPOSED = [
    ("CDA-PA-A", "SDA-1", "BMP",                    "",  21964),  # porous asphalt Ap
    ("CDA-PA-A", "SDA-1", "Impervious Vehicular",   "A",  8500),  # 30,464 total
    ("CDA-PA-B", "SDA-1", "BMP",                    "",  34051),  # porous asphalt Ap
    ("CDA-PA-B", "SDA-1", "Impervious Vehicular",   "B", 13500),  # 47,551 total
    ("CDA-PA-C", "SDA-1", "BMP",                    "",  71188),  # porous asphalt Ap
    ("CDA-PA-C", "SDA-1", "Impervious Vehicular",   "C", 28000),  # 99,188 total
    ("CDA-BR-B", "SDA-1", "BMP",                    "",    804),
    ("CDA-BR-B", "SDA-1", "Impervious Vehicular",   "B",  3000),
    ("CDA-BR-B", "SDA-1", "Compacted (Open Space)", "B",  8196),  # 12,000 total
    ("CDA-BR-C", "SDA-1", "BMP",                    "",   2329),
    ("CDA-BR-C", "SDA-1", "Impervious Vehicular",   "C",  7000),
    ("CDA-BR-C", "SDA-1", "Compacted (Open Space)", "C", 20671),  # 30,000 total
    ("CDA-BS-B", "SDA-1", "BMP",                    "",    500),
    ("CDA-BS-B", "SDA-1", "Impervious Vehicular",   "B",  2000),
    ("CDA-BS-B", "SDA-1", "Compacted (Open Space)", "B",  5500),  # 8,000 total
]

# CDA_Existing: same CDA totals (Area Match), carved out of the SDA's
# pre-development cover — the narrower existing trail plus grass and woods
# ("BMP" is not a valid CDA_Existing land use). Summed over the CDAs each
# cover stays within SDA_Existing:
#   Impervious 71,000 <= 104,523
#   Compacted A 14,000 <= 28,343;  B 35,000 <= 56,686;  C 63,000 <= 151,163
#   Woods     A  6,464 <= 18,895;  B 11,551 <= 32,791;  C 26,188 <= 105,778
CDA_ROWS_EXISTING = [
    ("CDA-PA-A", "SDA-1", "Impervious Vehicular",   "A", 10000),
    ("CDA-PA-A", "SDA-1", "Compacted (Open Space)", "A", 14000),
    ("CDA-PA-A", "SDA-1", "Natural (Woods)",        "A",  6464),  # 30,464
    ("CDA-PA-B", "SDA-1", "Impervious Vehicular",   "B", 16000),
    ("CDA-PA-B", "SDA-1", "Compacted (Open Space)", "B", 20000),
    ("CDA-PA-B", "SDA-1", "Natural (Woods)",        "B", 11551),  # 47,551
    ("CDA-PA-C", "SDA-1", "Impervious Vehicular",   "C", 33000),
    ("CDA-PA-C", "SDA-1", "Compacted (Open Space)", "C", 40000),
    ("CDA-PA-C", "SDA-1", "Natural (Woods)",        "C", 26188),  # 99,188
    ("CDA-BR-B", "SDA-1", "Impervious Vehicular",   "B",  3000),
    ("CDA-BR-B", "SDA-1", "Compacted (Open Space)", "B",  9000),  # 12,000
    ("CDA-BR-C", "SDA-1", "Impervious Vehicular",   "C",  7000),
    ("CDA-BR-C", "SDA-1", "Compacted (Open Space)", "C", 23000),  # 30,000
    ("CDA-BS-B", "SDA-1", "Impervious Vehicular",   "B",  2000),
    ("CDA-BS-B", "SDA-1", "Compacted (Open Space)", "B",  6000),  # 8,000
]


# BMPs — aggregated by type + HSG tributary from PDF pp.5-6
# Total facility areas:
#   Porous Asphalt A: 21,964 sf  →  1 PP BMP
#   Porous Asphalt B: 34,051 sf
#   Porous Asphalt C: 71,188 sf
#   Bioretention B:      804 sf  →  1 Bio BMP
#   Bioretention C:    2,329 sf
#   Bio-Swale B:         500 sf  →  1 Dry Swale BMP (exercises wedge geometry)
#
# Dimensions chosen per DOEE §3.5 / §3.6 / §3.9 (Enhanced sub-type defaults).
#
# 72-hour drawdown (Guidebook §3.6.4 Eq. 3.6/3.7; official '3.6 Bioretention'
# C68-C73), Ksat = PARAMS_Ksat default of the CDA's HSG:
#   SW-BR-B (HSG B, 1.0 ft/d): Enhanced, no underdrain. Sv 957 CF <=
#     Sv_infiltrate = 576 x 1.0 x 3 = 1,728 CF.
#   SW-BR-C (HSG C, 0.2 ft/d): the whole Sv cannot infiltrate (3,044.5 >
#     1,876 x 0.2 x 3 = 1,125.6 CF), so it is "Enhanced w/ Underdrain": a
#     4-in underdrain with 3 in of stone above it leaves an infiltration
#     sump d_sump = 1.0 - 0.25 - 4/12 = 0.417 ft <= 0.2 x 3 / 0.4 = 1.5 ft.
#     Retention multiplier 1.0, so Sv and Rv are unchanged; EISA credits
#     only the sump (BMP col AT) for an underdrained row.
#
# Bioretention basins are sloped (3:1 sides over the 0.5 ft ponding depth →
# 1.5 ft inset per side). SA_top = the PDF facility area:
#   SW-BR-B: 12 x 67  = 804 sf top;   9 x 64  =   576 sf bottom
#   SW-BR-C: 17 x 137 = 2,329 sf top; 14 x 134 = 1,876 sf bottom
# Surface 100.0, ponding to 100.5, 15-yr head 0.25 → 100.75; overflow inlet
# (curb-cut) 101.0 and trail edge (sidewalk) 101.25 → freeboard 0.25 ft.
#
# Bio-swale: L 50 ft, bottom w 4 ft, 3:1 sides, d_pond = H_cd = 1.0 ft:
#   SA_top = 50 x (4 + 2*3*1.0) = 500 sf (PDF facility area); SA_bot = 200 sf.
# Inverts 100.0 → 99.0 (S = 0.02); check dams every 25 ft (2 dams). Top of
# grade 102.0 / 101.0 with a 0.25 ft 15-yr head → freeboard 0.75 ft each end.
#
# Tuple shape: (sda_num, bmp_name, bmp_type, sub_type, surface_sf, trees_dict, geom_dict, cda_id)
BMPS = [
    (1, "SW-PA-A", "Permeable Pavement", "Enhanced", 21964, {}, {}, "CDA-PA-A"),
    (1, "SW-PA-B", "Permeable Pavement", "Enhanced", 34051, {}, {}, "CDA-PA-B"),
    (1, "SW-PA-C", "Permeable Pavement", "Enhanced", 71188, {}, {}, "CDA-PA-C"),
    (1, "SW-BR-B", "Bioretention",       "Enhanced",   804, {},
     {"sa_bot": 576, "top_elev": 100.0,
      "sidewalk_elev": 101.25, "curb_cut_elev": 101.0}, "CDA-BR-B"),
    (1, "SW-BR-C", "Bioretention",       "Enhanced w/ Underdrain",  2329, {},
     {"sa_bot": 1876, "top_elev": 100.0,
      "sidewalk_elev": 101.25, "curb_cut_elev": 101.0,
      "ud_size_in": 4, "ud_headspace": 0.25}, "CDA-BR-C"),
    # Dry Swale exercises the new channel geometry + check-dam wedge pond math.
    (1, "SW-BS-B", "Dry Swale",          "—",         500, {},
     {"length": 50, "width": 4, "side": 3, "sa_bot": 200,
      "inv_us": 100.0, "inv_ds": 99.0, "top_us": 102.0, "top_ds": 101.0,
      "head_15yr": 0.25, "h_cd": 1.0, "x_cd": 25}, "CDA-BS-B"),
]


BIO_D_MEDIA  = 2.0     # ft
BIO_D_GRAVEL = 1.0     # ft (DOEE minimum gravel depth)
BIO_D_POND   = 0.5     # ft
PP_D_RESERVOIR = 1.0   # ft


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
    for sda_num, in_prow, land_use, hsg, pre_in, _post_in, out in SDA_ROWS:
        if land_use == "BMP":
            continue   # not a pre-development land use
        ws.cell(row=row, column=1).value = f"SDA-{sda_num}"
        ws.cell(row=row, column=2).value = in_prow
        ws.cell(row=row, column=3).value = land_use
        # Impervious doesn't carry an HSG value in the schema; leave blank.
        if land_use not in ("Impervious Vehicular", "Impervious Non-Vehicular"):
            ws.cell(row=row, column=4).value = hsg
        ws.cell(row=row, column=5).value = pre_in   # Area Within LOD (existing)
        ws.cell(row=row, column=6).value = out       # Area Outside LOD
        row += 1


def _fill_sda_proposed(ws) -> None:
    """Write post-development SDA rows to SDA_Proposed (6 input cols A-F)."""
    row = 4
    for sda_num, in_prow, land_use, hsg, _pre_in, post_in, out in SDA_ROWS:
        ws.cell(row=row, column=1).value = f"SDA-{sda_num}"
        ws.cell(row=row, column=2).value = in_prow
        ws.cell(row=row, column=3).value = land_use
        # Impervious / BMP don't carry an HSG value in the schema; leave blank.
        if land_use not in ("Impervious Vehicular", "Impervious Non-Vehicular", "BMP"):
            ws.cell(row=row, column=4).value = hsg
        ws.cell(row=row, column=5).value = post_in  # Area Within LOD (proposed)
        ws.cell(row=row, column=6).value = out       # Area Outside LOD
        row += 1


def _fill_cda_impl(ws, rows) -> None:
    """Write CDA rows — col 5 = Area Within LOD."""
    row = 4
    for cda_id, sda_id, land_use, hsg, area_within_lod in rows:
        ws.cell(row=row, column=1).value = cda_id
        ws.cell(row=row, column=2).value = sda_id
        ws.cell(row=row, column=3).value = land_use
        if hsg:
            ws.cell(row=row, column=4).value = hsg
        ws.cell(row=row, column=5).value = area_within_lod  # Area Within LOD
        row += 1


def _fill_cda_existing(ws) -> None:
    """Write CDA rows to CDA_Existing."""
    _fill_cda_impl(ws, CDA_ROWS_EXISTING)


def _fill_cda_proposed(ws) -> None:
    """Write CDA rows to CDA_Proposed."""
    _fill_cda_impl(ws, CDA_ROWS_PROPOSED)


def _fill_bmp(ws) -> None:
    """Write the trail's 6 BMPs using the new 81-col BMP schema.
    Data rows start at row 6 (header rows are 1-5)."""
    row = 6
    for sda_num, bmp_name, bmp_type, sub_type, surface_sf, trees, geom, cda_id in BMPS:
        ws.cell(row=row, column=1).value = bmp_name
        ws.cell(row=row, column=2).value = f"SDA-{sda_num}"
        ws.cell(row=row, column=3).value = cda_id
        ws.cell(row=row, column=4).value = bmp_type
        ws.cell(row=row, column=5).value = sub_type

        if bmp_type == "Permeable Pavement":
            ws.cell(row=row, column=6).value = surface_sf     # F — Aₚ
            ws.cell(row=row, column=7).value = PP_D_RESERVOIR # G — dₚ
            # I (Ksat) is AUTO.
        elif bmp_type == "Bioretention":
            ws.cell(row=row, column=14).value = surface_sf    # N — SA_top
            ws.cell(row=row, column=15).value = geom["sa_bot"] # O — SA_bot (sloped basin)
            ws.cell(row=row, column=17).value = 0.25          # Q — d_topsoil
            ws.cell(row=row, column=18).value = BIO_D_MEDIA   # R — d_media
            ws.cell(row=row, column=20).value = 0.25          # T — d_choker
            ws.cell(row=row, column=21).value = BIO_D_GRAVEL  # U — d_gravel
            if "ud_size_in" in geom:
                ws.cell(row=row, column=22).value = "Y"                    # V — Underdrain
                ws.cell(row=row, column=23).value = geom["ud_size_in"]     # W — UD size (in)
                ws.cell(row=row, column=24).value = geom["ud_headspace"]   # X — UD headspace (ft)
            else:
                ws.cell(row=row, column=22).value = "N"                    # V — no underdrain
            ws.cell(row=row, column=27).value = BIO_D_POND    # AA — d_pond
            # AB (Bio Ksat) is AUTO (PARAMS_Ksat of the CDA's HSG).
            # Bio supplemental (AW-BE):
            if "top_elev" in geom:
                ws.cell(row=row, column=49).value = geom["top_elev"]      # AW
            ws.cell(row=row, column=51).value = 0.25                      # AY — 15-yr head
            if "sidewalk_elev" in geom:
                ws.cell(row=row, column=52).value = geom["sidewalk_elev"] # AZ
            if "curb_cut_elev" in geom:
                ws.cell(row=row, column=53).value = geom["curb_cut_elev"] # BA
            ws.cell(row=row, column=57).value = 1                         # BE — cleanouts
        elif bmp_type == "Dry Swale":
            ws.cell(row=row, column=14).value = surface_sf                # N — SA_top = L(w + 2 z d)
            ws.cell(row=row, column=15).value = geom["sa_bot"]            # O — SA_bot = L x w
            ws.cell(row=row, column=17).value = 0.167                     # Q — d_topsoil
            ws.cell(row=row, column=18).value = BIO_D_MEDIA               # R — d_media
            ws.cell(row=row, column=20).value = 0.25                      # T — d_choker
            ws.cell(row=row, column=21).value = BIO_D_GRAVEL              # U — d_gravel
            ws.cell(row=row, column=27).value = geom["h_cd"]              # AA — d_pond
            # Swale supplemental (BF-BV):
            ws.cell(row=row, column=58).value = geom["length"]   # BF — L_s
            ws.cell(row=row, column=59).value = geom["width"]    # BG — w_s
            ws.cell(row=row, column=60).value = geom["side"]     # BH — side slope 3:1
            ws.cell(row=row, column=63).value = geom["top_us"]   # BK — grade US
            ws.cell(row=row, column=64).value = geom["top_ds"]   # BL — grade DS
            ws.cell(row=row, column=69).value = geom["inv_us"]   # BQ — inv US
            ws.cell(row=row, column=70).value = geom["inv_ds"]   # BR — inv DS
            ws.cell(row=row, column=72).value = geom["head_15yr"]  # BT — 15-yr head
            ws.cell(row=row, column=73).value = geom["h_cd"]     # BU — H_cd
            ws.cell(row=row, column=74).value = geom["x_cd"]     # BV — X_cd
            ws.cell(row=row, column=75).value = 1                # BW — cleanouts
        # Tree BMPs — not used in the Trail sample, but keep the mapping.
        if bmp_type in ("Planted Trees", "Preserve Trees"):
            ws.cell(row=row, column=34).value = trees.get("plt_sm", 0)
            ws.cell(row=row, column=35).value = trees.get("plt_lg", 0)
            ws.cell(row=row, column=36).value = trees.get("pres_sm", 0)
            ws.cell(row=row, column=37).value = trees.get("pres_lg", 0)
            ws.cell(row=row, column=38).value = trees.get("pres_sp", 0)
            ws.cell(row=row, column=39).value = trees.get("pres_hr", 0)
        row += 1


def _fill_mep_summary(ws) -> None:
    """The Trail sample is non-PROW; MEP doesn't apply, so no cells needed.

    (Rows exist in the sheet but all remain blank; the MEP summary page in the
    summary + education apps will show "No PROW SDAs — MEP does not apply".)
    """
    # Intentionally empty.
    pass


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
