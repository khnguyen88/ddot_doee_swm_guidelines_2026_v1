"""Build the BMP sheet — one row per BMP, all parameter columns, auto outputs."""
from openpyxl import Workbook
from openpyxl.styles import Side, Border
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.comments import Comment

from workbook import styles

# Columns that mark the right edge of each BMP zone (1-based column numbers).
# Updated for the 104-col layout:
# ID (A-E=5), PP (F-M=13), Bio/Dry Swale (N-AD=30), Wet Swale (AE-AG=33),
# Trees (AH-AN=40), Outputs (AO-AT=46), Checks (AU-AV=48),
# Supplemental Bio (AW-BE=57), Supplemental Swale (BF-BZ=78), Swale Pond (CA-CC=81),
# Treatment Train (CD-CH=86), Green Roof (CI-CN=92), Rainwater Harvesting
# (CO=93), Disconnection (CP-CQ=95), Infiltration (CR-CW=101),
# Grass Channel (CX=102), Type Check helpers (CY-CZ=104). CI..CZ are
# appended so no older column moves.
_ZONE_DIVIDER_COLS = (5, 13, 30, 33, 40, 46, 48, 57, 78, 81, 86,
                      92, 93, 95, 101, 102, 104)
N_COLS = 104

_MEDIUM_RIGHT = Side(style="medium", color="000000")

# CDA data table range (used by Ksat HSG lookup formulas)
CDA_D1 = 4
CDA_DL = 103   # must match DEFAULT_N_ROWS in sda.py (data rows 4..n_rows+3)

# BMP data rows (build_bmp_sheet default n_rows=50 → rows 6..55).
BMP_FIRST = 6
BMP_LAST = 55

# Official SWMP-BMP Calc '3.5 Permeable Pavement': C62 tf = 0.083 d (time to
# fill the reservoir); C67 Standard / Underdrained Enhanced add 5 % of Ap
# (Rv term 5*Ap/100).
PP_TF_DAYS = 0.083
PP_RV_STANDARD_PCT = 5

# Area_Summary CDA section anchors — kept in sync with
# workbook.builders.area_summary module constants. BMP's Max-BMP-Credit and
# SA:CDA% formulas look up by CDA_ID into this range.
from workbook.builders import area_summary as _as
from workbook.builders import params as _params
AREA_SHEET      = "Area_Summary"
AREA_CDA_FIRST  = _as.CDA_FIRST_DATA_ROW   # 28
AREA_CDA_LAST   = _as.CDA_LAST_DATA_ROW    # 47


def _cda_proposed_sum(cda_cell: str, col: str, crit: str) -> str:
    """SUMIFS of CDA_Proposed area (E) for the CDA in `cda_cell` whose
    <col> matches <crit> (criteria order: CDA_ID, then <col>)."""
    def rng(c):
        return f"'CDA_Proposed'!${c}${CDA_D1}:${c}${CDA_DL}"
    return f"SUMIFS({rng('E')},{rng('A')},{cda_cell},{rng(col)},{crit})"


def _cda_dominant_hsg_formula(cda_cell: str) -> str:
    """Build an Excel formula returning the most conservative HSG present in
    the CDA referenced by `cda_cell` (e.g. "C4").

    Picks D > C > B > A so lined/clay soils are preferred when multiple HSGs
    coexist. Uses nested IF (not IFS) for Excel 2016 compatibility.
    """
    def _sumifs(hsg: str) -> str:
        return _cda_proposed_sum(cda_cell, "D", f'"{hsg}"')
    return (
        f'IF({_sumifs("D")}>0,"D",'
        f'IF({_sumifs("C")}>0,"C",'
        f'IF({_sumifs("B")}>0,"B",'
        f'IF({_sumifs("A")}>0,"A",""))))'
    )


BMP_TYPES = [
    "Permeable Pavement",
    "Bioretention",
    "Dry Swale",
    "Wet Swale",
    "Planted Trees",
    "Preserve Trees",
    "Grass Channel",
    "Rainwater Harvesting",
    "Impervious Surface Disconnection",
    "Green Roof",
    "Infiltration",
]

# (BMP Type, Sub-Type) → (1-based row index within the named range, range).
# PARAMS_BMP covers rows 36-43 on PARAMS sheet (8 BMP sub-type rows). PP
# Standard is appended last (row 43) so the older indices 1-7 never shift.
# PARAMS_BMP2 (rows 95-106, PARAMS Section 12) holds the newer DOEE types;
# each type's task adds its entries here, together with its dropdown names
# (the Sub-Type dropdown is built from this list).
BMP_PARAM_ROWS = [
    ("Permeable Pavement", "Enhanced",                1, "PARAMS_BMP"),
    ("Permeable Pavement", "Underdrained Enhanced",   2, "PARAMS_BMP"),
    ("Bioretention",       "Standard",                3, "PARAMS_BMP"),
    ("Bioretention",       "Enhanced",                4, "PARAMS_BMP"),
    ("Bioretention",       "Enhanced w/ Underdrain",  5, "PARAMS_BMP"),
    ("Dry Swale",          "—",                       6, "PARAMS_BMP"),
    ("Wet Swale",          "—",                       7, "PARAMS_BMP"),
    ("Permeable Pavement", "Standard",                8, "PARAMS_BMP"),
]


def bmp2_entry(bmp_type: str, sub_type: str) -> tuple:
    """BMP_PARAM_ROWS entry for a PARAMS_BMP2 row, indexed from
    params.BMP2_ROWS (k = position + 1), so a type task only chooses which
    rows to activate, e.g. ``bmp2_entry("Grass Channel", "Amended Soils")``.
    Raises KeyError for a (type, sub-type) not on PARAMS Section 12."""
    for i, row in enumerate(_params.BMP2_ROWS):
        if (row[0], row[1]) == (bmp_type, sub_type):
            return (bmp_type, sub_type, i + 1, "PARAMS_BMP2")
    raise KeyError((bmp_type, sub_type))


# Grass Channel (SWMP-BMP Calc '3.9 O-1 Grass Channel' E22): "—" is the
# not-amended channel (Rv = 0.1·Sv), "Amended Soils" the amended one (0.3·Sv).
BMP_PARAM_ROWS += [
    bmp2_entry("Grass Channel", "—"),
    bmp2_entry("Grass Channel", "Amended Soils"),
]

# Rainwater Harvesting (Guidebook §3.3.4; General Retention 'BMP Types'
# factor 1): Rv = 1.0·Sv, Sv from DOEE's separate RWH calculator (col CO).
BMP_PARAM_ROWS += [bmp2_entry("Rainwater Harvesting", "—")]

# Impervious Surface Disconnection (SWMP-BMP Calc '3.4 Impervious Surface
# Discon.' D26:D29; Guidebook §3.4.8 / Table 3-10): Rv = rate·SAp/100 with
# the rate in CF per 100 SF of receiving area (D-1 simple disconnection to a
# pervious compacted cover area on A/B or C/D soils, D-2 to a conserved
# natural cover area, D-3 to a soil compost amended filter path). The Rv is
# held as the row's Sv (col CQ), so the PARAMS_BMP2 multiplier is 1.0.
DISC_TYPE = "Impervious Surface Disconnection"
DISC_RATE = {"D-1 (A/B)": 4, "D-1 (C/D)": 2, "D-2": 6, "D-3": 4}
BMP_PARAM_ROWS += [bmp2_entry(DISC_TYPE, sub) for sub in DISC_RATE]

# Green Roof (SWMP-BMP Calc '3.2 Green Roof' C29:C36; Guidebook §3.2.4
# Eq. 3.1, §3.2.8 Rv = Sv): Sv = SA·(d·ŋ1 + DL·ŋ2)/12, halved for an
# irrigated roof (C35). Only intensive roofs may be irrigated (§3.2.5), so
# the irrigated sub-type is "Intensive Irrigated". The PARAMS_BMP2
# multiplier is 1.0 (Rv = Sv).
GR_TYPE = "Green Roof"
GR_SUBTYPES = ("Extensive", "Intensive", "Intensive Irrigated")
GR_IRRIGATED_SUBTYPE = "Intensive Irrigated"
GR_ETA1_DEFAULT = 0.10     # '3.2' E31: "If unknown, enter 0.10 as a baseline default."
GR_ETA2_DEFAULT = 0.0      # '3.2' E33: "If unknown, enter 0.0 as a baseline default."
GR_IRRIGATED_FACTOR = 0.5  # '3.2' C35: Sv × 0.5 when C34 = "Irrigated"
GR_MIN_MEDIA_IN = 3        # '3.2' E30: "Minimum of 3 inches" (Eq. 3.1)
BMP_PARAM_ROWS += [bmp2_entry(GR_TYPE, sub) for sub in GR_SUBTYPES]

# Infiltration (SWMP-BMP Calc '3.8 Infiltration' C40:C50; Guidebook §3.8.4
# Eqs. 3.11-3.16, §3.8.8 Rv = Sv). Trench: dmax = Ksat·td/ηr, Sv =
# SA·(ηr·d + Ksat·tf); Basin (surface ponding, no stone): dmax = Ksat·td,
# Sv = SA·(d + Ksat·tf) (C47 / C49). DOEE's C46 blank counts as a trench,
# but the template needs a sub-type for any PARAMS credit. PARAMS_BMP2 rows
# 103 / 104: n_reservoir 0.40 (C41), multiplier 1.0 (Rv = Sv), td 3 (C45).
INF_TYPE = "Infiltration"
INF_TRENCH_SUBTYPE = "Trench"
INF_BASIN_SUBTYPE = "Basin"
INF_SUBTYPES = (INF_TRENCH_SUBTYPE, INF_BASIN_SUBTYPE)
INF_TF_DAYS = 0.083        # '3.8' C44: time to fill (days)
INF_TD_DAYS = 3            # '3.8' C45: maximum drawdown (days)
INF_MIN_KSAT = 0.1         # '3.8' E43: "Must exceed 0.1 ft/day"
INF_BASIN_MAX_POND_FT = 2  # Guidebook §3.8.4: basin ponding ≤ 24 in
BMP_PARAM_ROWS += [bmp2_entry(INF_TYPE, sub) for sub in INF_SUBTYPES]


# Sub-types whose Ksat defaults to PARAMS_Ksat of the CDA's most restrictive
# HSG (PP col I, Bio col AB, Infiltration col CT). The apps keep the same
# lists (calc.mjs / bmp-sv.mjs KSAT_SUBTYPES; ksat-subtypes-sync test).
KSAT_SUBTYPES = {
    "Permeable Pavement": ("Enhanced", "Underdrained Enhanced"),
    "Bioretention": ("Enhanced", "Enhanced w/ Underdrain"),
    INF_TYPE: INF_SUBTYPES,
}


def _hsg_ksat_default(r: int, subtypes, other: str = "0") -> str:
    """IF(OR(E=<sub>,...),VLOOKUP(<dominant HSG>,PARAMS_Ksat,2,FALSE),<other>):
    the HSG default Ksat on one of `subtypes`, else `other`."""
    subs = ",".join(f'E{r}="{s}"' for s in subtypes)
    return (f"IF(OR({subs}),"
            f"VLOOKUP({_cda_dominant_hsg_formula(f'C{r}')},PARAMS_Ksat,2,FALSE),"
            f"{other})")


# J (n_reservoir), S (n_media) and Z (n_gravel) read only PARAMS_BMP, so they
# stay byte-identical when newer types are activated; only AP (Ret.
# Multiplier) uses the full BMP_PARAM_ROWS. New arms are appended, so AP keeps
# the PARAMS_BMP arms first and nests the newer ones in place of the "" tail.
_PARAMS_BMP_ONLY = [e for e in BMP_PARAM_ROWS if e[3] == "PARAMS_BMP"]

# ---------------------------------------------------------------------------
# Row 3 zone banners — (start_col, end_col, text)
# ---------------------------------------------------------------------------
ZONE_BANNERS = [
    (1,  5,  "ID"),
    (6,  13, "Permeable Pavement Storage Details"),
    (14, 30, "Bioretention / Bioswale Storage Details"),
    (31, 33, "Wet Swale"),
    (34, 40, "Tree Planting and Tree Preservation"),
    (41, 46, "Storage Volume Information (Outputs)"),
    (47, 48, "Sizing Checks"),
    (49, 57, "Supplemental Bioretention Info"),
    (58, 78, "Supplemental Swale Info"),
    (79, 81, "Swale Pond Method + Sv"),
    (82, 86, "Treatment Train (official General Retention '2. BMP Data' P–U, X)"),
    (87, 92, "Green Roof"),
    (93, 93, "Rainwater Harvesting"),
    (94, 95, "Impervious Surface Disconnection"),
    (96, 101, "Infiltration"),
    (102, 102, "Grass Channel"),
    (103, 104, "Type Checks (Sizing Check helpers)"),
]

# ---------------------------------------------------------------------------
# Row 4 column headers — 104 entries (cols A through CZ)
# ---------------------------------------------------------------------------
HEADERS = [
    # A-E: ID (5)
    "BMP Name", "SDA_ID", "CDA_ID", "BMP Type", "Sub-Type",
    # F-M: Permeable Pavement (8)
    "PP SA Aₚ (SF)", "PP dp (ft)", "PP d_sump (ft)", "PP Ksat (ft/d)",
    "PP n_reservoir", "PP Sv (CF)", "PP Drawdown (d)", "PP ≤ 2d?",
    # N-AD: Bio/Dry Swale stack (17)
    "SA top (SF)", "SA bot (SF)", "SA avg (SF)",
    "d_topsoil (ft)", "d_media (ft)", "n_media",
    "d_choker (ft)", "d_gravel (ft)",
    "Underdrain", "UD Ø (in)", "UD headspace (ft)",
    "d_grv below UD (ft)", "n_gravel", "d_pond (ft)",
    "Ksat (ft/d)", "Bio Sv (CF)", "Drawdown (d)",
    # AE-AG: Wet Swale (3)
    "WS Pool Vol (CF)", "WS ED Vol (CF)", "WS Sv (CF)",
    # AH-AN: Trees (7)
    "# Planted Small", "# Planted Large",
    "# Preserved Small", "# Preserved Large",
    "# Preserved Special", "# Preserved Heritage",
    "Tree Rv Total (CF)",
    # AO-AT: Outputs (6)
    "Sv Total (CF)", "Ret. Multiplier", "Rv Uncapped (CF)",
    "Max BMP Credit (CF)", "Rv Applied (CF)", "Rv Reservoir (CF)",
    # AU-AV: Checks (2)
    "SA:CDA %", "Sizing Check",
    # AW-BE: Supplemental Bioretention (9)
    "Bio surface elev (ft)", "Bio ponding elev (ft)",
    "15-yr head (ft)", "Min sidewalk elev (ft)",
    "Min curb-cut elev (ft)", "UD invert (ft)",
    "Bottom invert (ft)", "Freeboard (ft)",
    "# obs wells / cleanouts",
    # BF-BZ: Supplemental Swale (21)
    "Swale L_s (ft)", "Swale w_s (ft)", "Side slope (H:V)",
    "Top-bank US (ft)", "Top-bank DS (ft)",
    "Top-grade US (ft)", "Top-grade DS (ft)",
    "Curb-cut US (ft)", "Curb-cut DS (ft)",
    "Sidewalk US (ft)", "Sidewalk DS (ft)",
    "Invert US (ft)", "Invert DS (ft)",
    "UD invert (ft)", "15-yr head (ft)",
    "H_cd (ft)", "X_cd (ft)",
    "# obs wells / cleanouts",
    "Slope S (ft/ft)", "N_cd", "Freeboard (ft)",
    # CA-CC: Swale Method + Sv (3)
    "Swale Method", "Pond Sv DOEE (CF)", "Pond Sv Wedge (CF)",
    # CD-CH: Treatment Train (5)
    "Downstream BMP", "Upstream Volume In (CF)", "Max Volume To BMP (CF)",
    "Volume Remaining (CF)", "Train Check",
    # CI-CN: Green Roof (6) — SWMP-BMP Calc '3.2 Green Roof' C29..C35.
    # Keep the symbols exactly as DOEE spells them: "ŋ1" / "ŋ2" use U+014B
    # (eng), as in '3.2 Green Roof' B31 / B33, and "ηr" uses U+03B7 (eta), as
    # in '3.8 Infiltration' B41 (tests/test_bmp_new_types_groundwork.py
    # checks them against populator/blanks/swmp-bmp-calc.xlsm). Do not
    # "normalize" them.
    "GR SA (SF)", "GR media d (in)", "GR ŋ1 media MWR",
    "GR DL drainage layer (in)", "GR ŋ2 drainage MWR", "GR Sv (CF)",
    # CO: Rainwater Harvesting (1) — RWH calculator storage volume
    "RWH Sv (CF)",
    # CP-CQ: Impervious Surface Disconnection (2) — '3.4' C26..D29
    "Disc SAp receiving area (SF)", "Disc Rv (CF)",
    # CR-CW: Infiltration (6) — '3.8 Infiltration' C40..C49
    "Infil SA (SF)", "Infil depth d (ft)", "Infil Ksat (ft/d)",
    "Infil ηr", "Infil dmax (ft)", "Infil Sv (CF)",
    # CX: Grass Channel (1) — '3.9 O-1 Grass Channel' D22
    "GC Design-storm Sv (CF)",
    # CY-CZ: Type Check helpers (2) — the Sizing Check (AV) rules of the
    # types without PARAMS sizing rules: first ✗ / first ⚠ message, else "".
    "Type Check ✗", "Type Check ⚠",
]
assert len(HEADERS) == N_COLS, f"Expected {N_COLS} headers, got {len(HEADERS)}"


# ---------------------------------------------------------------------------
# Row 5 INPUT/AUTO tags — 104 entries (same order as HEADERS)
# ---------------------------------------------------------------------------
ROW5_TAGS = [
    # A-E
    "USER", "DROPDOWN", "DROPDOWN", "DROPDOWN", "DROPDOWN",
    # F-M (PP)
    "USER", "USER", "USER", "AUTO + USER OK", "AUTO ← PARAMS", "AUTO", "AUTO", "AUTO",
    # N-AD (Bio/Swale stack)
    "USER", "USER", "AUTO",
    "USER", "USER", "AUTO ← PARAMS",
    "USER", "USER",
    "DROPDOWN", "USER", "USER",
    "AUTO", "AUTO ← PARAMS", "USER",
    "AUTO + USER OK", "AUTO", "AUTO",
    # AE-AG (Wet Swale)
    "USER", "USER", "AUTO",
    # AH-AN (Trees)
    "USER", "USER", "USER", "USER", "USER", "USER", "AUTO",
    # AO-AT (Outputs)
    "AUTO", "AUTO ← PARAMS", "AUTO", "AUTO ← CDA", "AUTO", "AUTO",
    # AU-AV (Checks)
    "AUTO", "AUTO",
    # AW-BE (Bio Supp)
    "USER", "AUTO", "USER", "USER", "USER", "AUTO", "AUTO", "AUTO", "USER",
    # BF-BZ (Swale Supp)
    "USER", "USER", "USER",
    "USER", "USER", "USER", "USER",
    "USER", "USER", "USER", "USER",
    "USER", "USER",
    "USER", "USER",
    "USER", "USER",
    "USER",
    "AUTO", "AUTO", "AUTO",
    # CA-CC (Swale method + Sv)
    "DROPDOWN", "AUTO", "AUTO",
    # CD-CH (Treatment train)
    "DROPDOWN", "AUTO", "AUTO", "AUTO", "AUTO",
    # CI-CN (Green Roof)
    "USER", "USER", "AUTO + USER OK", "USER", "AUTO + USER OK", "AUTO",
    # CO (Rainwater Harvesting)
    "USER",
    # CP-CQ (Disconnection)
    "USER", "AUTO",
    # CR-CW (Infiltration)
    "USER", "USER", "AUTO + USER OK", "AUTO + USER OK", "AUTO", "AUTO",
    # CX (Grass Channel)
    "USER",
    # CY-CZ (Type Check helpers)
    "AUTO", "AUTO",
]
assert len(ROW5_TAGS) == N_COLS, f"Expected {N_COLS} tags, got {len(ROW5_TAGS)}"


TAG_FILL = {
    "USER":            "INP",            # yellow
    "AUTO":            "CALC",           # blue
    "AUTO ← CDA":      "CDA_TINT",       # orange
    "AUTO ← PARAMS":   "PARAMS_TINT",    # pale green
    "AUTO + USER OK":  "INP",            # yellow (overridable default)
    "DROPDOWN":        "DROPDOWN_TINT",  # amber
}


def _apply_sub_header_tag(ws, row: int, col: int, tag: str) -> None:
    fill_attr = TAG_FILL[tag]
    cell = ws.cell(row=row, column=col, value=tag)
    cell.fill = styles.fill(getattr(styles, fill_attr))
    cell.font = styles.fnt(bold=True, sz=8)
    cell.alignment = styles.ctr()
    cell.border = styles.bord()


def _sa_bot(r: int) -> str:
    """Effective SA_bot: user input O, or SA_top (N) when O is blank."""
    return f'IF(O{r}="",N{r},O{r})'


def _cda_bmp_area(r: int) -> str:
    """CDA_Proposed "BMP" land-cover area for this BMP's SDA (B) + CDA (C)."""
    return (
        f"SUMIFS('CDA_Proposed'!$E${CDA_D1}:$E${CDA_DL},"
        f"'CDA_Proposed'!$C${CDA_D1}:$C${CDA_DL},\"BMP\","
        f"'CDA_Proposed'!$B${CDA_D1}:$B${CDA_DL},B{r},"
        f"'CDA_Proposed'!$A${CDA_D1}:$A${CDA_DL},C{r})"
    )


def _populate_pp_bio_stack(ws, r: int) -> None:
    """Populate PP (F-M) and Bio/Swale stack (N-AD) for row r."""
    # ── A-E: ID input cells ──
    for c in range(1, 6):
        styles.inp(ws, r, c)

    # ── F-H: PP SA, dp, sump — USER ──
    for c in range(6, 9):
        styles.inp(ws, r, c)

    # ── I: PP Ksat — AUTO + USER OK (default from HSG, overridable) ──
    pp_ksat = f"=IFERROR({_hsg_ksat_default(r, KSAT_SUBTYPES['Permeable Pavement'])},0)"
    styles.inp(ws, r, 9)
    ws.cell(row=r, column=9).value = pp_ksat

    # ── J: PP n_reservoir ← PARAMS_BMP col 5 ──
    styles.calc_c(ws, r, 10, _ifs_bmp_param(f"D{r}", f"E{r}", 5,
                                            rows=_PARAMS_BMP_ONLY))

    # ── K: PP Sv = Ap*(dp*eta_r + Ksat*tf), tf = 0.083 d (DOEE Eq 3.4) ──
    styles.calc_c(ws, r, 11, f"=IFERROR(F{r}*(G{r}*J{r}+I{r}*{PP_TF_DAYS}),0)")

    # ── L: PP Drawdown td = d*eta_r/Ksat (DOEE Eq 3.3); d = d_sump (H) for
    #    Underdrained Enhanced (official '3.5 Permeable Pavement'!C63 uses
    #    C59), else dp (G). Standard: official C63/C64 "Not Applicable" → "" ──
    styles.calc_c(ws, r, 12,
        f'=IFERROR(IF(OR(I{r}=0,AND(D{r}="Permeable Pavement",E{r}="Standard")),"",'
        f'IF(E{r}="Underdrained Enhanced",H{r},G{r})*J{r}/I{r}),"")')

    # ── M: PP Drawdown ≤ 2? (numeric L only; "" when Ksat = 0) ──
    styles.calc_c(ws, r, 13,
        f'=IFERROR(IF(NOT(ISNUMBER(L{r})),"",IF(L{r}<=2,"✓","✗")),"")')

    # ── N: SA top — USER ──
    styles.inp(ws, r, 14)

    # ── O: SA bot — USER (blank → SA_bot = SA_top; see _sa_bot) ──
    styles.inp(ws, r, 15)

    # ── P: SA avg = (N + SA_bot)/2 ──
    styles.calc_c(ws, r, 16, f"=IFERROR((N{r}+{_sa_bot(r)})/2,0)")

    # ── Q: d_topsoil — USER ──
    styles.inp(ws, r, 17)

    # ── R: d_media — USER ──
    styles.inp(ws, r, 18)

    # ── S: n_media ← PARAMS_BMP col 3 ──
    styles.calc_c(ws, r, 19, _ifs_bmp_param(f"D{r}", f"E{r}", 3,
                                            rows=_PARAMS_BMP_ONLY))

    # ── T: d_choker — USER ──
    styles.inp(ws, r, 20)

    # ── U: d_gravel — USER ──
    styles.inp(ws, r, 21)

    # ── V: Underdrain (Y/N) — DROPDOWN (handled by data validation later) ──
    styles.inp(ws, r, 22)

    # ── W: UD size (in) — USER ──
    styles.inp(ws, r, 23)

    # ── X: UD headspace (ft) — USER ──
    styles.inp(ws, r, 24)

    # ── Y: Reservoir Portion of Gravel = IF(V="Y", MAX(0, U-X-W/12), U) ──
    y_formula = f'=IF(V{r}="Y",MAX(0,U{r}-X{r}-W{r}/12),U{r})'
    styles.calc_c(ws, r, 25, y_formula)

    # ── Z: n_gravel ← PARAMS_BMP col 4 ──
    styles.calc_c(ws, r, 26, _ifs_bmp_param(f"D{r}", f"E{r}", 4,
                                            rows=_PARAMS_BMP_ONLY))

    # ── AA: d_pond — USER ──
    styles.inp(ws, r, 27)

    # ── AB: Bio Ksat — AUTO + USER OK (Enhanced + Enhanced w/ UD → VLOOKUP) ──
    bio_ksat = f"=IFERROR({_hsg_ksat_default(r, KSAT_SUBTYPES['Bioretention'])},0)"
    styles.inp(ws, r, 28)
    ws.cell(row=r, column=28).value = bio_ksat

    # ── AC: Bio / Dry Swale Sv (DOEE Eq 3.5 / 3.23) ──
    # SAbot*(dmedia*eta_media + dgravel*eta_gravel) + SAavg*dpond, where
    # dmedia includes topsoil/mulch (Q+R) and dgravel includes choker (T+U).
    ac_formula = (f"=IFERROR(IF(O{r}=\"\",N{r},O{r})*((Q{r}+R{r})*S{r}+(T{r}+U{r})*Z{r})"
                  f"+P{r}*AA{r},0)")
    styles.calc_c(ws, r, 29, ac_formula)

    # ── AD: Drawdown = (R + U) / AB ──
    styles.calc_c(ws, r, 30,
        f'=IFERROR(IF(AB{r}=0,"",(R{r}+U{r})/AB{r}),"")')


# Sv Total (AO) term per newer type, gated on ISNUMBER(AP) in AO. Each type
# task appends its (BMP Type, term) here; "{r}" is the row number.
#   Grass Channel: the design-storm volume CX (SWMP-BMP Calc '3.9 O-1' D22,
#   Guidebook Eq. 3.22).
#   Rainwater Harvesting: CO, the Sv from DOEE's Rainwater Harvesting
#   calculator ('Storage Volume Results (in ft3)' row 20, the chosen cistern
#   size; Guidebook §3.3.4). The SWMP-BMP Calc '3.3' sheet has no inputs.
#   Impervious Surface Disconnection: CQ, the Rv rate·SAp/100 ('3.4' D26:D29),
#   held as its Sv (the official sheet has no Sv).
#   Green Roof: CN, the Sv of '3.2 Green Roof' C35 (Eq. 3.1).
#   Infiltration: CW, the Sv of '3.8 Infiltration' C49 (Eqs. 3.12 / 3.16).
NEW_TYPE_SV_TERMS = [
    ("Grass Channel", "N(CX{r})"),
    ("Rainwater Harvesting", "N(CO{r})"),
    (DISC_TYPE, "N(CQ{r})"),
    (GR_TYPE, "N(CN{r})"),
    (INF_TYPE, "N(CW{r})"),
]


def _disc_rv_formula(r: int) -> str:
    """CQ: Disconnection Rv = rate·CP/100 by sub-type ('3.4' D26:D29); "" on
    other types; rate 0 for an unknown sub-type."""
    rate = "0"
    for sub, k in reversed(list(DISC_RATE.items())):
        rate = f'IF(E{r}="{sub}",{k:g},{rate})'
    return f'=IFERROR(IF(D{r}<>"{DISC_TYPE}","",{rate}*CP{r}/100),"")'


def _gr_sv_formula(r: int) -> str:
    """CN: Green Roof Sv = SA·(d·ŋ1 + DL·ŋ2)/12, × 0.5 on "Intensive
    Irrigated" ('3.2' C35). A blank DL / ŋ2 counts 0 (N()); "" on other types."""
    return (f'=IFERROR(IF(D{r}<>"{GR_TYPE}","",'
            f'CI{r}*((CJ{r}*CK{r})+(N(CL{r})*N(CM{r})))/12'
            f'*IF(E{r}="{GR_IRRIGATED_SUBTYPE}",{GR_IRRIGATED_FACTOR:g},1)),"")')


def _populate_green_roof(ws, r: int) -> None:
    """CI-CN (87-92): Green Roof inputs and Sv ('3.2 Green Roof' C29:C35)."""
    for c in (87, 88, 90):            # CI SA, CJ d, CL DL — USER
        styles.inp(ws, r, c)
    # CK ŋ1 / CM ŋ2 — AUTO + USER OK: DOEE's baseline defaults on a Green
    # Roof row ('3.2' E31 / E33), overwritten by the designer's values.
    for c, default in ((89, GR_ETA1_DEFAULT), (91, GR_ETA2_DEFAULT)):
        styles.inp(ws, r, c)
        ws.cell(row=r, column=c).value = f'=IF(D{r}="{GR_TYPE}",{default:g},"")'
    styles.calc_c(ws, r, 92, _gr_sv_formula(r))


def _inf_ksat_formula(r: int) -> str:
    """CT default: as PP col I, PARAMS_Ksat of the CDA's most restrictive HSG
    on an Infiltration Trench / Basin row (0 when the CDA has no HSG); ""
    on another sub-type (no PARAMS row, so no credit: the Sizing Check then
    stays "—" as for every PARAMS type with an unknown sub-type) and on
    other types. The designer overwrites it with the field Ksat (Guidebook
    §3.8.1, Appendix P)."""
    return (f'=IFERROR(IF(D{r}<>"{INF_TYPE}","",'
            f'{_hsg_ksat_default(r, KSAT_SUBTYPES[INF_TYPE], other=chr(34) * 2)}),0)')


def _inf_dmax_formula(r: int) -> str:
    """CV: '3.8' C47 dmax = Ksat·td (Basin) or Ksat·td/ηr (Trench)."""
    return (f'=IFERROR(IF(D{r}<>"{INF_TYPE}","",'
            f'IF(E{r}="{INF_BASIN_SUBTYPE}",CT{r}*{INF_TD_DAYS},'
            f'CT{r}*{INF_TD_DAYS}/CU{r})),"")')


def _inf_sv_formula(r: int) -> str:
    """CW: '3.8' C49 Sv = SA·(d + Ksat·tf) (Basin) or SA·(ηr·d + Ksat·tf)
    (Trench)."""
    return (f'=IFERROR(IF(D{r}<>"{INF_TYPE}","",'
            f'IF(E{r}="{INF_BASIN_SUBTYPE}",CR{r}*(CS{r}+CT{r}*{INF_TF_DAYS}),'
            f'CR{r}*(CU{r}*CS{r}+CT{r}*{INF_TF_DAYS}))),"")')


def _populate_infiltration(ws, r: int) -> None:
    """CR-CW (96-101): Infiltration inputs, defaults, dmax and Sv
    ('3.8 Infiltration' C40:C49)."""
    for c in (96, 97):                # CR SA, CS d — USER
        styles.inp(ws, r, c)
    # CT Ksat / CU ηr — AUTO + USER OK: the HSG default Ksat and the
    # PARAMS_BMP2 n_reservoir (0.40, '3.8' C41), overwritten by the
    # designer's values.
    styles.inp(ws, r, 98)
    ws.cell(row=r, column=98).value = _inf_ksat_formula(r)
    styles.inp(ws, r, 99)
    ws.cell(row=r, column=99).value = _ifs_bmp_param(
        f"D{r}", f"E{r}", 5, rows=[e for e in BMP_PARAM_ROWS if e[0] == INF_TYPE])
    styles.calc_c(ws, r, 100, _inf_dmax_formula(r))
    styles.calc_c(ws, r, 101, _inf_sv_formula(r))


def _populate_outputs(ws, r: int) -> None:
    """Populate Wet Swale (AE-AG), Trees (AH-AN), Outputs (AO-AT) for row r."""
    # ── AE-AF: WS Pool, ED — USER ──
    styles.inp(ws, r, 31)
    styles.inp(ws, r, 32)

    # ── AG: WS Sv = AE + AF ──
    styles.calc_c(ws, r, 33, f"=IFERROR(AE{r}+AF{r},0)")

    # ── AH-AM: Tree counts — USER ──
    for c in range(34, 40):
        styles.inp(ws, r, c)

    # ── AN: Tree Rv Total = Σ count × PARAMS_Trees credit ──
    tree_formula = (
        f"=IFERROR("
        f"AH{r}*INDEX(PARAMS_Trees,1,3)"
        f"+AI{r}*INDEX(PARAMS_Trees,2,3)"
        f"+AJ{r}*INDEX(PARAMS_Trees,3,3)"
        f"+AK{r}*INDEX(PARAMS_Trees,4,3)"
        f"+AL{r}*INDEX(PARAMS_Trees,5,3)"
        f"+AM{r}*INDEX(PARAMS_Trees,6,3),0)"
    )
    styles.calc_c(ws, r, 40, tree_formula)

    # ── AO: Sv Total = K + AC + AG (+ wedge swap for Dry Swale "Actual") ──
    # AC already contains DOEE's pond term SAavg*dpond (= CB on swale rows).
    # In Actual mode the pond term is replaced by check-dam wedge storage:
    # add (CC - CB).  Default "DOEE" mode adds nothing.  ISNUMBER(AP): a
    # Type/Sub-Type with no PARAMS_BMP row leaves AC at 0 (IFERROR), so the
    # swap must not add CC - CB on its own — the row gets no credit.
    # Newer types (NEW_TYPE_SV_TERMS): one ISNUMBER(AP) gate, by the same
    # rule, around a nested IF picking the row type's Sv term.
    new_terms = "0"
    for bmp_type, term in reversed(NEW_TYPE_SV_TERMS):
        new_terms = f'IF(D{r}="{bmp_type}",{term.format(r=r)},{new_terms})'
    ao_formula = (
        f'=IFERROR(K{r}+AC{r}+AG{r}'
        f'+IF(AND(D{r}="Dry Swale",CA{r}="Actual",ISNUMBER(AP{r}),ISNUMBER(CC{r})),'
        f'CC{r}-CB{r},0)'
        f'+IF(ISNUMBER(AP{r}),{new_terms},0),0)'
    )
    styles.calc_c(ws, r, 41, ao_formula)

    # ── AP: Retention Multiplier ← PARAMS_BMP col 6 ──
    styles.calc_c(ws, r, 42, _ifs_bmp_param(f"D{r}", f"E{r}", 6))
    ws.cell(row=r, column=42).fill = styles.fill(styles.PARAMS_TINT)

    # ── AQ: Rv Uncapped = AO*AP + AN; PP uses the official
    #    '3.5 Permeable Pavement'!C67 branches instead: Standard → 5*Ap/100,
    #    Underdrained Enhanced → Ap*(dsump*eta_r + Ksat*tf) + 5*Ap/100 ──
    styles.calc_c(ws, r, 43,
        f'=IFERROR(IF(AND(D{r}="Permeable Pavement",E{r}="Standard"),'
        f'{PP_RV_STANDARD_PCT}*F{r}/100,'
        f'IF(AND(D{r}="Permeable Pavement",E{r}="Underdrained Enhanced"),'
        f'F{r}*(H{r}*J{r}+I{r}*{PP_TF_DAYS})+{PP_RV_STANDARD_PCT}*F{r}/100,'
        f'AO{r}*N(AP{r}))),0)'
        f'+IFERROR(AN{r},0)')
    # N(AP) and the separate IFERROR on AN: tree rows have AP = "" and
    # AO*"" is #VALUE!, which previously zeroed the tree credit too.

    # ── AR: Max BMP Credit — VLOOKUP into Area_Summary CDA section col E ──
    # Area_Summary CDA section: A=CDA_ID … E=Max BMP Credit (CF).
    # Rows CDA_FIRST_DATA_ROW..CDA_LAST_DATA_ROW = 28..47 (N_SUMMARY_ROWS=20).
    # "" (no own-CDA credit) when the row has no CDA or its CDA is not listed; a listed
    # CDA always returns a number, even 0 (an all-natural CDA receives no
    # runoff, so the official MIN(…, R) gives the BMP no structural credit).
    styles.calc_c(ws, r, 44,
        f"=IF(C{r}=\"\",\"\",IFERROR(VLOOKUP(C{r},"
        f"'{AREA_SHEET}'!$A${AREA_CDA_FIRST}:$E${AREA_CDA_LAST},5,FALSE),\"\"))")
    ws.cell(row=r, column=44).fill = styles.fill(styles.CDA_TINT)

    # ── AS: Rv Applied = MIN(structural Rv, R) + tree credit ──
    # Official '2. BMP Data' col T: tree groups earn count × credit with no
    # cap; every other group is MIN(Rv, R), R = P + Q (col CF: own-CDA
    # Max BMP Credit + volume routed from upstream BMPs). Structural Rv =
    # AQ − AN. CF = "" (no CDA, nothing routed in) is DOEE's R = P + Q = 0:
    # no structural credit, the tree credit only (Sizing Check AV says so).
    styles.calc_c(ws, r, 45,
        f'=IFERROR(IF(CF{r}="",N(AN{r}),MIN(AQ{r}-N(AN{r}),CF{r})+N(AN{r})),0)')

    # ── AT: Rv Reservoir = Y * Z * SA_bot (EISA-only credit) ──
    styles.calc_c(ws, r, 46, f"=IFERROR(Y{r}*Z{r}*{_sa_bot(r)},0)")


def _sa_cda_pct_formula(r: int) -> str:
    """SA:CDA % = N (SA_top) / Total CDA Post (SF).
    Pulls the Post Total from Area_Summary CDA section col D via VLOOKUP."""
    return (
        f"=IFERROR(N{r}/VLOOKUP(C{r},"
        f"'{AREA_SHEET}'!$A${AREA_CDA_FIRST}:$D${AREA_CDA_LAST},4,FALSE),0)"
    )


SHARED_CDA_MSG = "⚠ CDA shared with another BMP"
# Footprint warnings: the CDA's "BMP" land cover vs the BMP's plan area
# (bioretention / dry swale: SA top; footprint_rules for the newer types).
NO_BMP_COVER_MSG = "⚠ No BMP land cover in CDA"
FOOTPRINT_MSG_FMT = "⚠ CDA BMP area ≠ {sa}"
BIO_SWALE_FOOTPRINT_MSG = FOOTPRINT_MSG_FMT.format(sa="SA top")
NO_CDA_MSG = "⚠ No CDA: no retention credit"
CDA_NOT_LISTED_MSG = "⚠ CDA not listed on Area_Summary: no retention credit"
TREE_TYPES = ("Planted Trees", "Preserve Trees")

# Guidebook §3.9.1: a grass channel's CDA should not exceed 2.5 ac. A
# Guidebook-only limit (the SWMP-BMP Calc has no check), so a warning.
SQFT_PER_ACRE = 43560
GC_CDA_MAX_SF = 2.5 * SQFT_PER_ACRE
GC_CDA_MSG = "⚠ CDA > 2.5 ac (§3.9.1)"
# A blank (or text) design-storm Sv CX leaves the channel with no Sv
# (SWMP-BMP Calc '3.9 O-1' D22): a ✗, as for RWH Sv / Disconnection SAp.
GC_SV_MISSING_MSG = "✗ GC Sv missing"


def _cda_total(r: int) -> str:
    """Total CDA post area (SF) of row r's CDA: Area_Summary CDA section col D
    (the same lookup SA:CDA % uses); 0 when the CDA is not listed."""
    return (f"IFERROR(VLOOKUP(C{r},"
            f"'{AREA_SHEET}'!$A${AREA_CDA_FIRST}:$D${AREA_CDA_LAST},4,FALSE),0)")


# Rainwater Harvesting: the credit needs the Sv from DOEE's RWH calculator
# (col CO); without it the row gets no Sv, so it is a ✗.
RWH_SV_MISSING_MSG = "✗ RWH Sv missing (DOEE RWH calculator)"

# Structural types with no PARAMS_BMPSizingRules checks share one Sizing
# Check branch: their "fail" (✗) rules first, then the shared CDA, then
# their "warn" (⚠) rules, else "—". A rule is (BMP Type, condition(r),
# message, severity). Each type task appends its rules. The rules are
# evaluated in the Type Check helper columns CY ("fail") and CZ ("warn"),
# each branching on the BMP Type once, so the Sizing Check branch stays a
# fixed size however many rules the types add. Each condition is
# wrapped in IFERROR(...,FALSE) so a rule that errors cannot blank the
# check on every row of the branch. IFERROR catches errors, not blanks: a
# blank input compares as 0 / "" without error, so a condition on an input
# cell must guard blanks itself (e.g. ISNUMBER).
NO_SIZING_PARAMS_TYPES = ("Wet Swale", "Grass Channel", "Rainwater Harvesting")
NO_SIZING_PARAMS_RULES = [
    ("Grass Channel", lambda r: f"NOT(ISNUMBER(CX{r}))", GC_SV_MISSING_MSG, "fail"),
    ("Grass Channel", lambda r: f"{_cda_total(r)}>{GC_CDA_MAX_SF:g}", GC_CDA_MSG, "warn"),
    ("Rainwater Harvesting", lambda r: f"NOT(ISNUMBER(CO{r}))", RWH_SV_MISSING_MSG, "fail"),
]
_SEVERITY_MARK = {"fail": "✗", "warn": "⚠"}


def _check_rules(rules) -> None:
    """Each rule names a NO_SIZING_PARAMS_TYPES type, and its message starts
    with its severity's mark (✗ fail, ⚠ warn)."""
    for bmp_type, _cond, msg, severity in rules:
        assert bmp_type in NO_SIZING_PARAMS_TYPES, bmp_type
        assert msg[:1] == _SEVERITY_MARK[severity], (msg, severity)


# Impervious Surface Disconnection (Guidebook §3.4.1 / Table 3-8). The
# official '3.4' sheet has no checks, so the Guidebook limits are ⚠ only;
# a missing SAp leaves the row with no Rv, so it is a ✗. The receiving
# area is compacted / natural cover, not "BMP" cover: no footprint check.
DISC_SAP_MISSING_MSG = "✗ Disc SAp missing"
DISC_SAP_MIN_SF = 150
DISC_SAP_MIN_MSG = "⚠ SAp < 150 SF (Table 3-8)"
DISC_SOIL_MSG = "⚠ D-1 soil ≠ CDA HSG"
# Table 3-8 limits a rooftop CDA to 1,000 SF per disconnection. CDA land
# cover does not tell roof from other impervious cover, so the warning
# fires on the CDA's impervious area and says the limit is the roof's.
DISC_ROOF_MAX_SF = 1000
DISC_ROOF_MSG = "⚠ CDA impervious > 1,000 SF: rooftop max (Table 3-8)"


def _disc_soil_condition(r: int) -> str:
    """D-1 sub-type soil vs the CDA's dominant HSG — the most conservative
    present (D > C > B > A, as _cda_dominant_hsg_formula picks it): any C/D
    soil makes the CDA C/D (warn on D-1 (A/B)); else any A/B soil makes it
    A/B (warn on D-1 (C/D)). No HSG in the CDA → no warning."""
    cd = "SUM(" + _cda_proposed_sum(f"C{r}", "D", '{"C","D"}') + ")"
    ab = "SUM(" + _cda_proposed_sum(f"C{r}", "D", '{"A","B"}') + ")"
    return f'IF({cd}>0,E{r}="D-1 (A/B)",AND(E{r}="D-1 (C/D)",{ab}>0))'


NO_SIZING_PARAMS_TYPES += (DISC_TYPE,)
NO_SIZING_PARAMS_RULES += [
    (DISC_TYPE, lambda r: f"NOT(ISNUMBER(CP{r}))", DISC_SAP_MISSING_MSG, "fail"),
    (DISC_TYPE, lambda r: f"AND(ISNUMBER(CP{r}),CP{r}<{DISC_SAP_MIN_SF})",
     DISC_SAP_MIN_MSG, "warn"),
    (DISC_TYPE, _disc_soil_condition, DISC_SOIL_MSG, "warn"),
    (DISC_TYPE, lambda r: _cda_proposed_sum(f"C{r}", "C", '"Impervious*"') + f">{DISC_ROOF_MAX_SF}",
     DISC_ROOF_MSG, "warn"),
]

def footprint_rules(bmp_type: str, sa_col: str, label: str) -> list:
    """The bioretention / dry swale footprint warnings as Type Check rules:
    the CDA's "BMP" land cover (CDA_Proposed, this row's SDA + CDA) is 0,
    or differs from the BMP's plan area <sa_col> by more than 1 SF. The
    message names the area as <label> (FOOTPRINT_MSG_FMT)."""
    return [
        (bmp_type, lambda r: f"{_cda_bmp_area(r)}=0", NO_BMP_COVER_MSG, "warn"),
        (bmp_type, lambda r: f"AND(ISNUMBER({sa_col}{r}),ABS({_cda_bmp_area(r)}-{sa_col}{r})>1)",
         FOOTPRINT_MSG_FMT.format(sa=label), "warn"),
    ]


# Green Roof (SWMP-BMP Calc '3.2 Green Roof'; Guidebook §3.2). Missing SA
# or media depth leaves the row with no Sv, and '3.2' E30 / Eq. 3.1 require
# d ≥ 3 in: those are ✗. Text in ŋ1 makes CN #VALUE! (no Sv) and text in
# ŋ2 reads 0 (N()): both ✗, as DOEE's sheet would not compute the value
# meant. §3.2.1 lets a roof take impervious CDA runoff at most 1:1 with its
# own area (a Guidebook limit, warning only; the Max BMP Credit is not
# capped by it). The roof is the CDA's "BMP" land cover, so the footprint
# warnings of bioretention / dry swale apply with the roof area CI. A ŋ1 of
# 0 (or a cleared cell, which reads 0) gives the media no storage: a
# warning naming DOEE's 0.10 baseline.
GR_SA_MISSING_MSG = "✗ GR SA missing"
GR_D_MISSING_MSG = "✗ GR media d missing"
GR_D_MIN_MSG = "✗ GR media d < 3 in (Eq. 3.1)"
GR_ETA1_TEXT_MSG = "✗ GR ŋ1 not a number"
GR_ETA2_TEXT_MSG = "✗ GR ŋ2 not a number"
GR_CDA_RATIO_MSG = "⚠ CDA impervious > GR SA (1:1, §3.2.1)"
GR_FOOTPRINT_MSG = FOOTPRINT_MSG_FMT.format(sa="GR SA")
GR_ETA1_ZERO_MSG = "⚠ GR ŋ1 = 0: DOEE baseline is 0.10"

NO_SIZING_PARAMS_TYPES += (GR_TYPE,)
NO_SIZING_PARAMS_RULES += [
    (GR_TYPE, lambda r: f"NOT(ISNUMBER(CI{r}))", GR_SA_MISSING_MSG, "fail"),
    (GR_TYPE, lambda r: f"NOT(ISNUMBER(CJ{r}))", GR_D_MISSING_MSG, "fail"),
    (GR_TYPE, lambda r: f"AND(ISNUMBER(CJ{r}),CJ{r}<{GR_MIN_MEDIA_IN})", GR_D_MIN_MSG, "fail"),
    (GR_TYPE, lambda r: f'AND(CK{r}<>"",NOT(ISNUMBER(CK{r})))', GR_ETA1_TEXT_MSG, "fail"),
    (GR_TYPE, lambda r: f'AND(CM{r}<>"",NOT(ISNUMBER(CM{r})))', GR_ETA2_TEXT_MSG, "fail"),
    (GR_TYPE, lambda r: (f"AND(ISNUMBER(CI{r}),"
                         + _cda_proposed_sum(f"C{r}", "C", '"Impervious*"') + f">CI{r})"),
     GR_CDA_RATIO_MSG, "warn"),
    *footprint_rules(GR_TYPE, "CI", "GR SA"),
    (GR_TYPE, lambda r: f"AND(OR(ISNUMBER(CK{r}),ISBLANK(CK{r})),N(CK{r})<=0)",
     GR_ETA1_ZERO_MSG, "warn"),
]

# Infiltration (SWMP-BMP Calc '3.8 Infiltration'; Guidebook §3.8). The
# sheet's own checks are ✗: a missing SA or d leaves no Sv; text in Ksat
# (or a trench ηr that is not a positive number) makes C47 / C49 an error;
# E43 Ksat must exceed 0.1 ft/d; C48 "Out of Range" (d > dmax, the 72-hour
# drawdown). The rules read CT / CV, never re-inline the HSG lookup. The
# Guidebook-only limits are ⚠: basin ponding ≤ 24 in (§3.8.4), CDA < 2 ac
# (§3.8.1), and the footprint convention with the infiltration area CR.
INF_SA_MISSING_MSG = "✗ Infil SA missing"
INF_D_MISSING_MSG = "✗ Infil d missing"
INF_KSAT_TEXT_MSG = "✗ Infil Ksat not a number"
INF_ETA_MSG = "✗ Infil ηr ≤ 0 or not a number"
INF_KSAT_MIN_MSG = "✗ Infil Ksat < 0.1 ft/d"
INF_DMAX_MSG = "✗ Infil d > dmax (72-hour)"
INF_BASIN_POND_MSG = "⚠ Basin ponding > 2 ft (§3.8.4)"
INF_CDA_MAX_SF = 2 * SQFT_PER_ACRE
INF_CDA_MSG = "⚠ CDA ≥ 2 ac (§3.8.1)"
INF_FOOTPRINT_MSG = FOOTPRINT_MSG_FMT.format(sa="Infil SA")
# A trench ηr above 1 was likely entered as a percentage (40 for 0.40).
INF_ETA_PCT_MSG = "⚠ Infil ηr > 1 (enter as a decimal)"

NO_SIZING_PARAMS_TYPES += (INF_TYPE,)
NO_SIZING_PARAMS_RULES += [
    (INF_TYPE, lambda r: f"NOT(ISNUMBER(CR{r}))", INF_SA_MISSING_MSG, "fail"),
    (INF_TYPE, lambda r: f"NOT(ISNUMBER(CS{r}))", INF_D_MISSING_MSG, "fail"),
    (INF_TYPE, lambda r: f'AND(CT{r}<>"",NOT(ISNUMBER(CT{r})))', INF_KSAT_TEXT_MSG, "fail"),
    (INF_TYPE, lambda r: f'AND(E{r}="{INF_TRENCH_SUBTYPE}",NOT(N(CU{r})>0))', INF_ETA_MSG, "fail"),
    (INF_TYPE, lambda r: f"AND(OR(ISNUMBER(CT{r}),ISBLANK(CT{r})),N(CT{r})<{INF_MIN_KSAT:g})",
     INF_KSAT_MIN_MSG, "fail"),
    (INF_TYPE, lambda r: f"AND(ISNUMBER(CS{r}),ISNUMBER(CV{r}),CS{r}>CV{r})", INF_DMAX_MSG, "fail"),
    (INF_TYPE, lambda r: (f'AND(E{r}="{INF_BASIN_SUBTYPE}",ISNUMBER(CS{r}),'
                          f'CS{r}>{INF_BASIN_MAX_POND_FT})'), INF_BASIN_POND_MSG, "warn"),
    (INF_TYPE, lambda r: f'AND(E{r}="{INF_TRENCH_SUBTYPE}",N(CU{r})>1)', INF_ETA_PCT_MSG, "warn"),
    (INF_TYPE, lambda r: f"{_cda_total(r)}>={INF_CDA_MAX_SF:g}", INF_CDA_MSG, "warn"),
    *footprint_rules(INF_TYPE, "CR", "Infil SA"),
]

_check_rules(NO_SIZING_PARAMS_RULES)

# Type Check helper columns (1-based): CY = first ✗ message, CZ = first ⚠.
TYPE_CHECK_COLS = {"fail": 103, "warn": 104}
# Row-4 header notes: the helpers are inputs to the Sizing Check, not results.
TYPE_CHECK_HEADER_NOTES = {
    "fail": ("Helper for Sizing Check (AV): the first ✗ rule of this BMP type, "
             "else blank. AV is the result; this column may show a message AV "
             "outranks (No CDA, or CDA not listed on Area_Summary)."),
    "warn": ("Helper for Sizing Check (AV): the first ⚠ rule of this BMP type, "
             "else blank. AV is the result; this column may show a message AV "
             "outranks (No CDA, shared CDA, or a ✗ in CY)."),
}


def type_rule_chain(r: int, rules) -> str:
    """Nested IF over one type's rules: the first failing rule's message,
    else "". Each condition is wrapped in IFERROR(...,FALSE)."""
    out = '""'
    for _t, cond, msg, _sev in reversed(rules):
        out = f'IF(IFERROR({cond(r)},FALSE),"{msg}",{out})'
    return out


def _type_check_formula(r: int, severity: str) -> str:
    """CY (severity "fail") / CZ ("warn"): the row type's first failing rule
    of that severity, else "". Branches on the BMP Type once per type that
    has such rules."""
    out = '""'
    for t in reversed(NO_SIZING_PARAMS_TYPES):
        rules = [x for x in NO_SIZING_PARAMS_RULES if x[0] == t and x[3] == severity]
        if rules:
            out = f'IF(D{r}="{t}",{type_rule_chain(r, rules)},{out})'
    return f'=IFERROR({out},"")'


def first_tree_credit(ref) -> str:
    """DOEE T on a tree row's own official row: count × credit of its first
    tree class (cols AH..AM in PARAMS_Trees order); each further class is a
    separate official row. `ref(col)` returns the cell reference."""
    out = "0"
    for k, col in reversed(list(enumerate(["AH", "AI", "AJ", "AK", "AL", "AM"], 1))):
        out = f"IF({ref(col)}>0,{ref(col)}*INDEX(PARAMS_Trees,{k},3),{out})"
    return out

# Official SWMP-BMP Calc '3.6 Bioretention' C68-C73 (72-hour infiltration):
# E68 Ksat must exceed 0.1 ft/day; C69 td = 3 d; C70 nr = 0.4;
# C72 Sv_infiltrate = SA_bottom*Ksat*td >= Sv (Enhanced);
# C71 d_sump <= Ksat*td/nr (Enhanced with Underdrain).
BIO_MIN_KSAT = 0.1
BIO_TD_DAYS = 3
BIO_SUMP_NR = 0.4
BIO_KSAT_MSG = "✗ Ksat < 0.1 ft/d"
BIO_72H_SV_MSG = "✗ Exceeds 72 hours (Sv > Sv_infiltrate)"
BIO_72H_SUMP_MSG = "✗ Exceeds 72 hours (d_sump > Ksat·3/0.4)"
# Text in Ksat (PP col I / Bio col AB). PP: Sv K is #VALUE! → 0, so the
# pavement gets no Sv (Standard keeps Rv = 5·Ap/100); Bio: Sv AC has no
# Ksat term, but the 72-hour rules would error. ISNUMBER-guarded: a cleared
# cell reads 0 and is left to the Ksat rules.
PP_KSAT_TEXT_MSG = "✗ PP Ksat not a number"
BIO_KSAT_TEXT_MSG = "✗ Bio Ksat not a number"


def _structural_countifs(crit_range: str, crit: str) -> str:
    """COUNTIFS of structural BMP rows (D non-blank and not a tree type)
    whose <crit_range> matches <crit>."""
    d = f"$D${BMP_FIRST}:$D${BMP_LAST}"
    return (f'COUNTIFS({crit_range},{crit},{d},"<>{TREE_TYPES[0]}",'
            f'{d},"<>{TREE_TYPES[1]}",{d},"<>")')


def shared_cda_condition(r: int) -> str:
    """TRUE when row r's CDA_ID (col C) is used by 2+ structural BMP rows."""
    return (f'AND(C{r}<>"",'
            f'{_structural_countifs(f"$C${BMP_FIRST}:$C${BMP_LAST}", f"C{r}")}>1)')


def _sizing_check_formula(r: int) -> str:
    """Build the sizing-check cascade for row r.

    Returns first failing rule string, or '✓' if all pass.
    Uses PARAMS_BMPSizingRules via sub-type INDEX lookups.
    Nested IF cascade keeps Excel 2016 compat.
    """
    # Sub-type → PARAMS_BMPSizingRules row index (1-based within the named range)
    # Row 1: Bio Standard, 2: Bio Enhanced, 3: Bio Enhanced w/ UD,
    # Row 4: Dry Swale, 5: PP Enhanced, 6: PP Underdrained, 7: Wet Swale.
    # PP Standard shares row 5: the PP rules there are min reservoir depth
    # only; the drawdown rule reads L, which is "" for Standard (official
    # C63/C64 "Not Applicable").
    # Each branch below already knows the BMP Type (D), so it carries only
    # its own sub-type lookup — one shared 7-way lookup pasted into every
    # rule pushed the formula near Excel's 8192-character limit. An
    # unlisted sub-type still gives row 0, as before.
    bio_row = (f'IFERROR(IF(E{r}="Standard",1,IF(E{r}="Enhanced",2,'
               f'IF(E{r}="Enhanced w/ Underdrain",3,0))),0)')
    swale_row = '4'
    pp_row = (f'IFERROR(IF(OR(E{r}="Enhanced",E{r}="Standard"),5,'
              f'IF(E{r}="Underdrained Enhanced",6,0)),0)')

    def rule(row_idx: str, col: int) -> str:
        return f'INDEX(PARAMS_BMPSizingRules,{row_idx},{col})'

    # Rule columns: 2 SA:CDA min, 3 SA:CDA max, 4 min pond, 5 min media,
    # 6 min gravel, 7 min freeboard, 8 max slope, 9 min cleanouts.
    def rules(row_idx: str) -> dict:
        return {k: rule(row_idx, c) for k, c in (
            ("sa_cda_min", 2), ("sa_cda_max", 3), ("min_pond", 4),
            ("min_media", 5), ("min_gravel", 6), ("min_fb", 7),
            ("max_slope", 8), ("min_cln", 9))}

    bio, swale = rules(bio_row), rules(swale_row)
    pp_min_gravel = rule(pp_row, 6)

    # Footprint: CDA_Proposed "BMP" land cover should equal SA top (N), the
    # plan footprint. Warning only; placed after the ✗ checks.
    bmp_area = _cda_bmp_area(r)

    # One CDA per structural BMP: two or more structural rows (any type
    # with Sv, i.e. not a tree-only row) on the same CDA_ID. COUNTIFS
    # compares the IDs case-insensitively, as Excel's lookups do.
    shared = shared_cda_condition(r)

    def footprint(rest: str) -> str:
        return (f'IF({shared},"{SHARED_CDA_MSG}",'
                f'IF({bmp_area}=0,"{NO_BMP_COVER_MSG}",'
                f'IF(ABS({bmp_area}-N{r})>1,"{BIO_SWALE_FOOTPRINT_MSG}",{rest})))')

    # Bio checks: SA:CDA, pond, media, gravel, official 72-hour rules
    # (text in Ksat AB, Ksat AB, Sv AC vs SA_bot*Ksat*3, d_sump Y vs Ksat*3/0.4), freeboard
    # (BD), then the footprint / cleanout warnings.
    enh = f'OR(E{r}="Enhanced",E{r}="Enhanced w/ Underdrain")'
    bio_check = (
        f'IF(AU{r}<{bio["sa_cda_min"]},"✗ SA:CDA below min",'
        f'IF(AU{r}>{bio["sa_cda_max"]},"✗ SA:CDA above max",'
        f'IF(AA{r}<{bio["min_pond"]},"✗ d_pond < min",'
        f'IF(R{r}<{bio["min_media"]},"✗ d_media < min",'
        f'IF(U{r}<{bio["min_gravel"]},"✗ d_gravel < min",'
        f'IF(AND(AB{r}<>"",NOT(ISNUMBER(AB{r}))),"{BIO_KSAT_TEXT_MSG}",'
        f'IF(AND({enh},AB{r}<{BIO_MIN_KSAT}),"{BIO_KSAT_MSG}",'
        f'IF(AND(E{r}="Enhanced",AC{r}>{_sa_bot(r)}*AB{r}*{BIO_TD_DAYS}),"{BIO_72H_SV_MSG}",'
        f'IF(AND(E{r}="Enhanced w/ Underdrain",Y{r}>AB{r}*{BIO_TD_DAYS}/{BIO_SUMP_NR}),"{BIO_72H_SUMP_MSG}",'
        f'IF(AND(ISNUMBER(BD{r}),BD{r}<{bio["min_fb"]}),"✗ Freeboard < 3 in",'
        + footprint(f'IF(NOT(ISNUMBER(BD{r})),"⚠ Freeboard not checked",'
                    f'IF(BE{r}<{bio["min_cln"]},"⚠ No cleanout/obs well","✓"))')
        + ')' * 10
    )

    # Dry Swale: SA:CDA, H_cd≈d_pond, media, gravel, freeboard (BZ), cleanouts (BW),
    # Actual mode with slope ≤ 0 (no wedge), slope > max
    swale_check = (
        f'IF(AU{r}<{swale["sa_cda_min"]},"✗ SA:CDA below min",'
        f'IF(AU{r}>{swale["sa_cda_max"]},"✗ SA:CDA above max",'
        f'IF(ABS(BU{r}-AA{r})>0.01,"✗ H_cd ≠ d_pond",'
        f'IF(R{r}<{swale["min_media"]},"✗ d_media < min",'
        f'IF(U{r}<{swale["min_gravel"]},"✗ d_gravel < min",'
        f'IF(AND(ISNUMBER(BZ{r}),BZ{r}<{swale["min_fb"]}),"✗ Freeboard < 3 in",'
        + footprint(f'IF(NOT(ISNUMBER(BZ{r})),"⚠ Freeboard not checked",'
                    f'IF(BW{r}<{swale["min_cln"]},"⚠ No cleanout/obs well",'
                    f'IF(AND(CA{r}="Actual",ISNUMBER(BX{r}),BX{r}<=0),'
                    f'"⚠ Invert DS ≥ US (no wedge)",'
                    f'IF(BX{r}>{swale["max_slope"]},"⚠ Slope > max","✓"))))')
        + '))))))'
    )

    # PP: text in Ksat (I), drawdown (L, numeric only — "" > 2 is TRUE in Excel) and min
    # reservoir depth dp (G ≥ 1.0 ft)
    pp_check = (
        f'IF(AND(I{r}<>"",NOT(ISNUMBER(I{r}))),"{PP_KSAT_TEXT_MSG}",'
        f'IF(AND(ISNUMBER(L{r}),L{r}>2),"✗ Drawdown > 2 d",'
        f'IF(G{r}<{pp_min_gravel},"✗ d_gravel < 1 ft",'
        f'IF({shared},"{SHARED_CDA_MSG}","✓"))))'
    )

    # Top-level: a structural BMP with no CDA and nothing routed in (CF = "")
    # earns no retention (DOEE R = 0) — flagged first: C blank → no CDA;
    # C filled but not listed on Area_Summary (AR = "") → "not listed". Then pick the branch
    # by BMP Type; Wet Swale and Trees → "—".
    # Types without PARAMS sizing rules (NO_SIZING_PARAMS_TYPES): the first
    # ✗ rule (Type Check helper CY), the shared CDA, then the first ⚠ rule
    # (CZ), else "—". The rules are in NO_SIZING_PARAMS_RULES.
    warn_types = ",".join(f'D{r}="{t}"' for t in NO_SIZING_PARAMS_TYPES)
    warn_check = (f'IF(CY{r}<>"",CY{r},'
                  f'IF({shared},"{SHARED_CDA_MSG}",IF(CZ{r}<>"",CZ{r},"—")))')
    top = (
        f'=IFERROR('
        f'IF(D{r}="","",'
        f'IF(AND(CF{r}="",D{r}<>"{TREE_TYPES[0]}",D{r}<>"{TREE_TYPES[1]}"),'
        f'IF(C{r}="","{NO_CDA_MSG}","{CDA_NOT_LISTED_MSG}"),'
        f'IF(D{r}="Bioretention",{bio_check},'
        f'IF(D{r}="Dry Swale",{swale_check},'
        f'IF(D{r}="Permeable Pavement",{pp_check},'
        f'IF(OR({warn_types}),{warn_check},"—"))))))'
        f',"—")'
    )
    return top


def _populate_bio_supp(ws, r: int) -> None:
    """Populate Supplemental Bioretention zone (AW-BE)."""
    # AW: surface elev — USER
    styles.inp(ws, r, 49)

    # AX: ponding elev = AW + d_pond(AA)
    styles.calc_c(ws, r, 50, f'=IFERROR(AW{r}+AA{r},"")')

    # AY: 15-yr head assumed — USER
    styles.inp(ws, r, 51)

    # AZ: min sidewalk elev — USER
    styles.inp(ws, r, 52)

    # BA: min curb-cut elev — USER
    styles.inp(ws, r, 53)

    # BB: UD invert = AW - Q - R - T - X - W/12 (only when underdrain present)
    styles.calc_c(ws, r, 54,
        f'=IFERROR(IF(V{r}="Y",AW{r}-Q{r}-R{r}-T{r}-X{r}-W{r}/12,""),"")')

    # BC: bottom invert = AW - Q - R - T - U
    styles.calc_c(ws, r, 55,
        f'=IFERROR(AW{r}-Q{r}-R{r}-T{r}-U{r},"")')

    # BD: Freeboard = MIN(sidewalk, curb-cut) - (pond_elev + 15-yr head)
    # Only meaningful when Bioretention + containment present
    styles.calc_c(ws, r, 56,
        f'=IFERROR('
        f'IF(D{r}<>"Bioretention","",'
        f'IF(OR(AX{r}="",AW{r}="",AND(AZ{r}="",BA{r}="")),"",'
        f'MIN(IF(AZ{r}="",9E9,AZ{r}),IF(BA{r}="",9E9,BA{r}))'
        f'-(AX{r}+IF(AY{r}="",0,AY{r}))'
        f')),"")')

    # BE: # obs wells / cleanouts — USER
    styles.inp(ws, r, 57)


def _populate_swale_supp(ws, r: int) -> None:
    """Populate Supplemental Swale zone (BF-BZ)."""
    # BF: L_s — USER
    styles.inp(ws, r, 58)
    # BG: w_s — USER
    styles.inp(ws, r, 59)
    # BH: side slope (H:V) — USER
    styles.inp(ws, r, 60)
    # BI-BJ: top-of-bank US/DS — USER
    styles.inp(ws, r, 61)
    styles.inp(ws, r, 62)
    # BK-BL: top-of-grade US/DS — USER
    styles.inp(ws, r, 63)
    styles.inp(ws, r, 64)
    # BM-BN: curb-cut US/DS — USER
    styles.inp(ws, r, 65)
    styles.inp(ws, r, 66)
    # BO-BP: sidewalk US/DS — USER
    styles.inp(ws, r, 67)
    styles.inp(ws, r, 68)
    # BQ-BR: invert US/DS — USER
    styles.inp(ws, r, 69)
    styles.inp(ws, r, 70)
    # BS: UD invert — USER
    styles.inp(ws, r, 71)
    # BT: 15-yr head — USER
    styles.inp(ws, r, 72)
    # BU: H_cd — USER
    styles.inp(ws, r, 73)
    # BV: X_cd — USER
    styles.inp(ws, r, 74)
    # BW: # obs wells / cleanouts — USER
    styles.inp(ws, r, 75)

    # BX: Slope S = (inv_US - inv_DS) / L_s
    styles.calc_c(ws, r, 76,
        f'=IFERROR(IF(OR(D{r}<>"Dry Swale",BF{r}="",BQ{r}="",BR{r}=""),"",'
        f'(BQ{r}-BR{r})/BF{r}),"")')

    # BY: N_cd = FLOOR(L_s / X_cd, 1)
    styles.calc_c(ws, r, 77,
        f'=IFERROR(IF(OR(D{r}<>"Dry Swale",BF{r}="",BV{r}="",BV{r}=0),"",'
        f'FLOOR(BF{r}/BV{r},1)),"")')

    # BZ: Freeboard, evaluated per end — each end's tops against that end's
    # water level (invert + H_cd + 15-yr head):
    #   US: MIN(BI,BK,BM,BO) - (BQ + BU + head)
    #   DS: MIN(BJ,BL,BN,BP) - (BR + BU + head)
    # Blank tops are ignored (9E9); an end with no tops is ignored; if
    # neither end has tops → "".
    head = f'IF(BT{r}="",0,BT{r})'

    def _min_tops(cols):
        return 'MIN(' + ','.join(f'IF({c}{r}="",9E9,{c}{r})' for c in cols) + ')'

    us_tops = _min_tops(["BI", "BK", "BM", "BO"])
    ds_tops = _min_tops(["BJ", "BL", "BN", "BP"])
    # An end with a blank invert is ignored, like an end with no tops.
    us_fb = f'IF(OR({us_tops}=9E9,BQ{r}=""),9E9,{us_tops}-(BQ{r}+BU{r}+{head}))'
    ds_fb = f'IF(OR({ds_tops}=9E9,BR{r}=""),9E9,{ds_tops}-(BR{r}+BU{r}+{head}))'
    styles.calc_c(ws, r, 78,
        f'=IFERROR(IF(OR(D{r}<>"Dry Swale",BU{r}=""),"",'
        f'IF(MIN({us_fb},{ds_fb})=9E9,"",MIN({us_fb},{ds_fb}))'
        f'),"")')


def _populate_swale_method(ws, r: int) -> None:
    """Populate Swale Method + Pond Sv DOEE + Pond Sv Wedge (CA-CC).

    CA defaults to "DOEE": Dry Swale Sv follows DOEE Eq 3.23 exactly (the
    ponding term SAavg*d_pond is already inside AC).  Setting CA to "Actual"
    is a user-approved deviation (2026-12-07): the pond term is replaced by
    check-dam wedge storage, i.e. AO adds (CC - CB).
    """
    # CA: Swale Method — DROPDOWN, default "DOEE"
    styles.inp(ws, r, 79, val="DOEE")
    ws.cell(row=r, column=79).fill = styles.fill(styles.DROPDOWN_TINT)

    # CB: Pond Sv DOEE = SAavg * d_pond (the pond term inside AC / Eq 3.23).
    styles.calc_c(ws, r, 80,
        f'=IFERROR(IF(D{r}<>"Dry Swale","",P{r}*AA{r}),"")')

    # CC: Pond Sv Wedge = N_cd * w_s * (wedge cross-section area).
    # Geometry: water surface is level at the dam crest; depth is H at the
    # dam and falls to 0 at H/S upstream.  If spacing X >= H/S the full
    # triangle fits: area = H^2/(2S).  If X < H/S the wedge is truncated by
    # the next dam upstream: trapezoid with depths H and H-S*X, area
    # X*(H - S*X/2).  S <= 0 (Invert DS >= US) has no wedge → "".
    styles.calc_c(ws, r, 81,
        f'=IFERROR(IF(D{r}<>"Dry Swale","",'
        f'IF(OR(BY{r}="",BX{r}="",BX{r}<=0,BU{r}="",BV{r}="",BG{r}=""),"",'
        f'BY{r}*BG{r}*IF(BV{r}>=BU{r}/BX{r},BU{r}^2/(2*BX{r}),'
        f'BV{r}*(BU{r}-BX{r}*BV{r}/2)))),"")')


# ---------------------------------------------------------------------------
# Treatment train (CD-CH) — official General Retention Compliance Calculator
# '2. BMP Data' rows 7..55:
#   P = 1.7/12*(0*nat + 0.25*comp + 0.95*(imp + BMP))   → our AR
#   Q = SUMIFS(Volume_Remaining, BMP_ID, "<>", DownstreamBMP, B) → our CE
#   R = P + Q                                           → our CF
#   T = trees: count × credit; else MIN(Rv, R)          → our AS
#   U = MAX(R − T, 0)                                   → our CG
#   X = Downstream BMP (dropdown of the BMP IDs)        → our CD
# ---------------------------------------------------------------------------
TRAIN_OK = "✓"
TRAIN_SELF = "⚠ Downstream BMP is itself"
TRAIN_NOT_FOUND = "⚠ Downstream BMP not found"
TRAIN_NOT_UNIQUE = "⚠ Downstream BMP name not unique"
TRAIN_LOOP = "⚠ Treatment-train loop"
TRAIN_TREE_SENDER = "⚠ Tree rows do not route downstream"
TRAIN_TREE_TARGET = "⚠ Downstream BMP is a tree row"
TRAIN_LOOP_DEPTH = 4   # loops of 2..4 BMPs are detected; see TRAIN_HEADER_NOTE

TRAIN_HEADER_NOTE = (
    "Treatment train (official DOEE General Retention Calculator "
    "'2. BMP Data' cols P-U, X). Pick the BMP this BMP overflows to. Its "
    "Volume Remaining (CG = R - structural Rv) is added to the downstream "
    "BMP's Upstream Volume In (CE), raising that BMP's cap R (CF = own-CDA "
    "Max BMP Credit AR + CE). Rv Applied (AS) = MIN(structural Rv, R) + "
    "tree credit. Only rows whose Train Check (CH) is ✓ route volume. "
    "A BMP with no CDA receives R = upstream volume only; with no CDA and "
    "nothing routed in it earns no structural retention (DOEE R = 0). Loops of 2-4 BMPs are flagged and "
    "their members receive no upstream volume. A loop of 5 or more BMPs "
    "is a circular reference in Excel - do not build one."
)


def _train_check_formula(r: int) -> str:
    """Col CH: "" (no downstream), ✓, or the first failing guard."""
    a = f"$A${BMP_FIRST}:$A${BMP_LAST}"
    cd = f"$CD${BMP_FIRST}:$CD${BMP_LAST}"
    d = f"$D${BMP_FIRST}:$D${BMP_LAST}"

    def hop(x: str) -> str:
        return f"INDEX({cd},MATCH({x},{a},0))"

    hops = []
    cur = f"CD{r}"
    for _ in range(TRAIN_LOOP_DEPTH - 1):        # d2, d3, d4
        cur = hop(cur)
        hops.append(f"IFERROR({cur}=A{r},FALSE)")
    loop = "OR(" + ",".join(hops) + ")"
    target_type = f"INDEX({d},MATCH(CD{r},{a},0))"
    trees = lambda x: f'OR({x}="{TREE_TYPES[0]}",{x}="{TREE_TYPES[1]}")'
    return (
        f'=IF(OR(A{r}="",CD{r}=""),"",'
        f'IF({trees(f"D{r}")},"{TRAIN_TREE_SENDER}",'
        f'IF(CD{r}=A{r},"{TRAIN_SELF}",'
        f'IF(COUNTIF({a},CD{r})=0,"{TRAIN_NOT_FOUND}",'
        f'IF(COUNTIF({a},CD{r})>1,"{TRAIN_NOT_UNIQUE}",'
        f'IF(IFERROR({trees(target_type)},FALSE),"{TRAIN_TREE_TARGET}",'
        f'IF({loop},"{TRAIN_LOOP}","{TRAIN_OK}")))))))'
    )


def _populate_treatment_train(ws, r: int) -> None:
    """Populate Treatment Train zone (CD-CH) for row r."""
    cd = f"$CD${BMP_FIRST}:$CD${BMP_LAST}"
    cg = f"$CG${BMP_FIRST}:$CG${BMP_LAST}"
    ch = f"$CH${BMP_FIRST}:$CH${BMP_LAST}"

    # CD: Downstream BMP — DROPDOWN (validation added in build_bmp_sheet)
    styles.inp(ws, r, 82)
    ws.cell(row=r, column=82).fill = styles.fill(styles.DROPDOWN_TINT)

    # CE: Upstream Volume In = official Q: Volume Remaining of every BMP
    # whose Downstream BMP is this row. Only ✓-routed rows count; a row that
    # routes to itself or sits in a loop receives nothing, which also keeps
    # Excel from seeing a circular reference (the IF never evaluates SUMIFS).
    styles.calc_c(ws, r, 83,
        f'=IF(A{r}="","",IF(OR(CH{r}="{TRAIN_SELF}",CH{r}="{TRAIN_LOOP}"),0,'
        f'SUMIFS({cg},{cd},A{r},{ch},"{TRAIN_OK}")))')

    # CF: Max Volume To BMP = official R = P + Q. No CDA (AR = ""): R = Q
    # when a valid upstream BMP routes here (official P = 0), else "". That
    # "" is DOEE's R = P + Q = 0: a structural BMP earns no retention (AS =
    # tree credit only, AV says why) and routes nothing on (CG = "").
    styles.calc_c(ws, r, 84,
        f'=IF(A{r}="","",IF(AR{r}="",'
        f'IF(COUNTIFS({cd},A{r},{ch},"{TRAIN_OK}")>0,CE{r},""),AR{r}+CE{r}))')

    # CG: Volume Remaining = official U = MAX(R − T, 0). Structural row: T is
    # the structural retention MIN(AQ − AN, R), so MAX(R − (AQ − AN), 0); its
    # tree credit (AN) sits on separate official rows and does not consume R.
    # Tree row: T is its first tree class (count × credit, uncapped). Tree
    # rows cannot route (Train Check), so this only mirrors the official U.
    first = first_tree_credit(lambda col: f"{col}{r}")
    styles.calc_c(ws, r, 85,
        f'=IF(OR(A{r}="",CF{r}=""),"",'
        f'IF(OR(D{r}="{TREE_TYPES[0]}",D{r}="{TREE_TYPES[1]}"),MAX(CF{r}-{first},0),'
        f'MAX(CF{r}-(AQ{r}-N(AN{r})),0)))')

    # CH: Train Check
    styles.calc_c(ws, r, 86, _train_check_formula(r))


def _apply_zone_dividers(ws, row_first: int, row_last: int) -> None:
    """Apply a medium right border to zone-dividing columns for the given row range."""
    for col in _ZONE_DIVIDER_COLS:
        for row in range(row_first, row_last + 1):
            cell = ws.cell(row=row, column=col)
            cell.border = Border(
                left=cell.border.left,
                top=cell.border.top,
                bottom=cell.border.bottom,
                right=_MEDIUM_RIGHT,
            )


def _ifs_bmp_param(cell_type: str, cell_sub: str, param_col: int,
                   rows=None) -> str:
    """Emit a nested-IF formula pulling param_col from PARAMS_BMP /
    PARAMS_BMP2, with one nested-IF arm per BMP_PARAM_ROWS entry (or *rows*).

    Each arm checks AND(D{r}="Type", E{r}="SubType") and returns
    INDEX(<range>, row_idx, param_col).  A final TRUE arm returns
    an empty string so blank BMP rows show nothing.

    Wrapped in IFERROR to suppress any residual errors on blank rows.
    """
    # Build a nested IF cascade (not IFS) for compatibility with Excel 2016
    # and earlier, which trigger #NAME? on IFS.
    result = '""'   # innermost fallback — matches old TRUE,"" arm
    for bmp_type, sub_type, idx, rng in reversed(
            BMP_PARAM_ROWS if rows is None else rows):
        condition = f'AND({cell_type}="{bmp_type}",{cell_sub}="{sub_type}")'
        value = f"INDEX({rng},{idx},{param_col})"
        result = f'IF({condition},{value},{result})'
    return f'=IFERROR({result},"")'


def build_bmp_sheet(wb: Workbook, n_rows: int = 50) -> None:
    """Add the BMP sheet to *wb*.

    Layout:
      Row 1: title banner (spans all N_COLS cols)
      Row 2: legend bar (text-only, single wide cell)
      Row 3: zone banners
      Row 4: column headers (N_COLS cols)
      Row 5: INPUT/AUTO tags
      Rows 6..(5+n_rows): one BMP per row — placeholder inputs for now
                          (formulas populated in Tasks 4-9)
    """
    ws = wb.create_sheet("BMP")
    ws.sheet_view.showGridLines = False

    # Column widths: default 12, wider for first 5 and output label cols
    for i in range(1, N_COLS + 1):
        styles.cw(ws, i, 12)
    styles.cw(ws, 1,  18)   # BMP Name
    styles.cw(ws, 4,  20)   # BMP Type
    styles.cw(ws, 5,  22)   # Sub-Type
    styles.cw(ws, 48, 24)   # Sizing Check (wider for text output)
    for col in TYPE_CHECK_COLS.values():
        styles.cw(ws, col, 24)   # Type Check helpers (text output)

    # Row 1: title banner (spans all cols)
    styles.hdr(ws, 1, 1,
               "BMP — Best Management Practices (sizing + retention credits)",
               styles.BH, span=N_COLS)
    ws.row_dimensions[1].height = 24

    # Row 2: legend bar (text-only, single wide cell)
    legend_text = (
        "LEGEND  —  [■ yellow] USER INPUT   "
        "[■ blue] AUTO-CALC   "
        "[■ orange] AUTO ← CDA   "
        "[■ pale green] AUTO ← PARAMS   "
        "[▼ amber] DROPDOWN"
    )
    styles.lbl(ws, 2, 1, legend_text, styles.WARN, span=N_COLS)
    ws.row_dimensions[2].height = 22

    # Row 3: zone banners
    for start, end, text in ZONE_BANNERS:
        styles.hdr(ws, 3, start, text, styles.BS, span=end)
    ws.row_dimensions[3].height = 22

    # Row 4: column headers
    for i, h in enumerate(HEADERS, 1):
        styles.hdr(ws, 4, i, h, styles.BL, white=False)
    ws.row_dimensions[4].height = 42

    # Row 5: INPUT/AUTO tags
    for i, tag in enumerate(ROW5_TAGS, 1):
        _apply_sub_header_tag(ws, 5, i, tag)
    ws.row_dimensions[5].height = 16

    # Data rows 6 to 55
    data_start = 6
    data_end = data_start + n_rows - 1   # 55

    for r in range(data_start, data_end + 1):
        _populate_pp_bio_stack(ws, r)
        _populate_outputs(ws, r)
        # AU (col 47): SA:CDA %
        styles.calc_c(ws, r, 47, _sa_cda_pct_formula(r))
        ws.cell(row=r, column=47).number_format = "0.0%"
        # AV (col 48): Sizing Check
        styles.calc_c(ws, r, 48, _sizing_check_formula(r))
        # AW-BE (49-57): Supplemental Bioretention
        _populate_bio_supp(ws, r)
        # BF-BZ (58-78): Supplemental Swale
        _populate_swale_supp(ws, r)
        # CA-CC (79-81): Swale Method + Sv DOEE + Sv Actual
        _populate_swale_method(ws, r)
        # CD-CH (82-86): Treatment train
        _populate_treatment_train(ws, r)
        # CI-CN (87-92): Green Roof inputs, MWR defaults, Sv
        _populate_green_roof(ws, r)
        # CO (93): RWH calculator Sv — USER, no default
        styles.inp(ws, r, 93)
        # CP-CQ (94-95): Disconnection SAp — USER; Rv = rate·SAp/100
        styles.inp(ws, r, 94)
        styles.calc_c(ws, r, 95, _disc_rv_formula(r))
        # CR-CW (96-101): Infiltration inputs, Ksat / ηr defaults, dmax, Sv
        _populate_infiltration(ws, r)
        # CX (102): Grass Channel design-storm Sv — USER, no default
        styles.inp(ws, r, 102)
        # CY-CZ (103-104): Type Check helpers for the Sizing Check (AV)
        for sev, col in TYPE_CHECK_COLS.items():
            styles.calc_c(ws, r, col, _type_check_formula(r, sev))

    # ── Data Validations ──
    # SDA_ID column B — named range SDA_IDs
    dv_sda = DataValidation(type="list", formula1="=SDA_IDs",
                            allow_blank=True, showDropDown=False)
    ws.add_data_validation(dv_sda)
    dv_sda.sqref = f"B{data_start}:B{data_end}"

    # CDA_ID column C — named range CDA_IDs
    dv_cda = DataValidation(type="list", formula1="=CDA_IDs",
                            allow_blank=True, showDropDown=False)
    ws.add_data_validation(dv_cda)
    dv_cda.sqref = f"C{data_start}:C{data_end}"

    # BMP Type column D — explicit list (BMP_TYPES)
    dv_type = DataValidation(
        type="list",
        formula1='"' + ",".join(BMP_TYPES) + '"',
        allow_blank=True, showDropDown=False)
    ws.add_data_validation(dv_type)
    dv_type.sqref = f"D{data_start}:D{data_end}"

    # Sub-Type column E — DROPDOWN (unique sub-types from PARAMS_BMP rows)
    sub_types = [sub for (_t, sub, _idx, _rng) in BMP_PARAM_ROWS]
    # Preserve order while deduping
    seen = set()
    unique_subs = []
    for s in sub_types:
        if s not in seen:
            seen.add(s)
            unique_subs.append(s)
    dv_sub = DataValidation(
        type="list",
        formula1='"' + ",".join(unique_subs) + '"',
        allow_blank=True, showDropDown=False)
    ws.add_data_validation(dv_sub)
    dv_sub.sqref = f"E{data_start}:E{data_end}"

    # Underdrain Y/N — col V
    dv_ud = DataValidation(type="list", formula1='"Y,N"',
                            allow_blank=True, showDropDown=False)
    ws.add_data_validation(dv_ud)
    dv_ud.sqref = f"V{data_start}:V{data_end}"

    # Swale Method — col CA
    dv_method = DataValidation(type="list", formula1='"DOEE,Actual"',
                                allow_blank=False, showDropDown=False)
    ws.add_data_validation(dv_method)
    dv_method.sqref = f"CA{data_start}:CA{data_end}"

    # Downstream BMP — col CD: dropdown of this sheet's BMP names (col A),
    # like the official '2. BMP Data'!X (list of the BMP IDs in col B).
    dv_down = DataValidation(type="list",
                             formula1=f"=$A${data_start}:$A${data_end}",
                             allow_blank=True, showDropDown=False)
    ws.add_data_validation(dv_down)
    dv_down.sqref = f"CD{data_start}:CD{data_end}"
    ws.cell(row=4, column=82).comment = Comment(TRAIN_HEADER_NOTE, "SWM template")
    ws.cell(row=4, column=82).comment.width = 420
    ws.cell(row=4, column=82).comment.height = 300
    for sev, col in TYPE_CHECK_COLS.items():
        ws.cell(row=4, column=col).comment = Comment(TYPE_CHECK_HEADER_NOTES[sev], "SWM template")
        ws.cell(row=4, column=col).comment.width = 320
        ws.cell(row=4, column=col).comment.height = 120

    # Zone dividers on header rows and data rows
    _apply_zone_dividers(ws, 3, data_end)
