"""Build the four DOEE Compliance Calc mirror sheets.

One module, four builder functions — mirrors the DOEE Compliance Calc
workbook layout so a DOEE reviewer can compare side-by-side.

Sheet order:
  1. DOEE_SDA        — Sheet 1: SDA land cover + SWRv
  2. DOEE_BMP_DATA   — Sheet 2: BMP + CDA land cover
  3. DOEE_DETENTION  — Sheet 3: 2-yr / 15-yr CN detention check
  4. DOEE_COMPLIANCE — Final Pass/Fail summary

All rows are auto-populated via SUMIFS and cross-sheet references.
No user input on any of these sheets.
"""
import openpyxl
from openpyxl import Workbook
from openpyxl.comments import Comment

from workbook import styles

# Data range constants matching the defaults in sda.py / cda.py / bmp.py.
# BMP range shifted to 6-55 per the new 81-col BMP schema.
# SDA/CDA input ranges bumped to 4..103 (DEFAULT_N_ROWS=100 in sda.py).
SDA_FIRST = 4
SDA_LAST = 103
BMP_FIRST = 6
BMP_LAST = 55

# Area_Summary section anchors (mirrors workbook.builders.area_summary).
from workbook.builders import area_summary as _as
from workbook.builders import bmp as _bmp
AREA_SHEET          = "Area_Summary"
AREA_SDA_FIRST      = _as.SDA_FIRST_DATA_ROW   # 5
AREA_SDA_LAST       = _as.SDA_LAST_DATA_ROW    # 24
AREA_CDA_FIRST      = _as.CDA_FIRST_DATA_ROW   # 28
AREA_CDA_LAST       = _as.CDA_LAST_DATA_ROW    # 47


# ── 2020 DOEE detention helpers ──
#
# SCS runoff eq:   Q = (P - 0.2S)² / (P + 0.8S)
# Closed-form inverse (positive root, used for adjusted CN after BMP storage):
#   S_adj = 5·(P + 2Q − √(Q·(4Q + 5P)))
#   CN_adj = 1000 / (S_adj + 10)


def _scs_runoff_formula(p_expr: str, s_expr: str) -> str:
    """Return Excel formula body for SCS runoff Q(P,S)."""
    return (f"IF({p_expr}>0.2*{s_expr},"
            f"({p_expr}-0.2*{s_expr})^2/({p_expr}+0.8*{s_expr}),0)")


def _adjusted_cn_formula(q_expr: str, p_expr: str) -> str:
    """Return Excel formula body for CN back-computed from adjusted runoff Q.

    S_adj = 5·(P + 2Q − √(Q·(4Q + 5P)))
    CN_adj = 1000 / (S_adj + 10)
    Returns 0 when Q=0 (sufficient storage — no runoff, no CN needed).
    """
    s_adj = f"5*({p_expr}+2*{q_expr}-SQRT({q_expr}*(4*{q_expr}+5*{p_expr})))"
    return f"IF({q_expr}<=0,0,1000/({s_adj}+10))"

# Summary now lives on Area_Summary. Keep legacy names pointing to the
# Area_Summary rows so DOEE_SDA and DOEE_DETENTION_BMP iterate correctly.
SDA_SUMMARY_FIRST = AREA_SDA_FIRST   # row of SDA-1 on Area_Summary
# One DOEE_SDA / DOEE_DETENTION / DOEE_COMPLIANCE row per Area_Summary SDA
# slot (20); data rows 4..SDA_ROWS_LAST.
N_SDA_SLOTS = AREA_SDA_LAST - AREA_SDA_FIRST + 1
SDA_ROWS_LAST = 4 + N_SDA_SLOTS - 1


def _blank_safe(ws, first_row: int, last_row: int, last_col: int) -> None:
    """Wrap every formula in cols B..last_col so it shows "" when the row's
    ID (col A) is blank — unused slots neither SUMIFS blank-ID inputs nor
    flag anything."""
    for r in range(first_row, last_row + 1):
        for c in range(2, last_col + 1):
            cell = ws.cell(row=r, column=c)
            v = cell.value
            if isinstance(v, str) and v.startswith("="):
                cell.value = f'=IF($A{r}="","",{v[1:]})'

# CDA data table range (used by DOEE_DETENTION_BMP SUMIFS).
CDA_FIRST = 4
CDA_LAST = 103
CDA_SUMMARY_FIRST = AREA_CDA_FIRST   # row of CDA-1 on Area_Summary
# One DOEE_DETENTION_BMP row per Area_Summary CDA slot (20).
N_CDA_SLOTS = AREA_CDA_LAST - AREA_CDA_FIRST + 1

# DOEE General Retention Compliance Calculator MS4 test: '1. Site Drainage
# Areas'!D4 = "Tidal MS4" or "Non-tidal MS4" (template PROJECT_MS4). Every
# other value (CSS w/ GI, CSS w/ tunnels, blank) behaves as CSS.
MS4_TEST = 'OR(PROJECT_MS4="Tidal MS4",PROJECT_MS4="Non-tidal MS4")'
# DOEE '1. Site Drainage Areas' AK: AWDZ WQTv depth, hard-coded 1.7" by DOEE.
AWDZ_WQTV_DEPTH_IN = 1.7
# DOEE_BMP_DATA data rows 4..BMP_DATA_LAST (one per BMP sheet row).
BMP_DATA_LAST = 4 + BMP_LAST - BMP_FIRST


def _blank_safe_cols(ws, first_row: int, last_row: int, cols) -> None:
    """_blank_safe for the listed columns only."""
    for r in range(first_row, last_row + 1):
        for c in cols:
            cell = ws.cell(row=r, column=c)
            v = cell.value
            if isinstance(v, str) and v.startswith("="):
                cell.value = f'=IF($A{r}="","",{v[1:]})'


DETENTION_USER_NOTE = (
    "Note: Pre/Post CN composites and runoff depths use land cover "
    "Within LOD per DOEE compliance convention. Physical catchment runoff "
    "may also include flow from Outside LOD or existing PROW; project-specific "
    "exceptions apply. For projects where Outside-LOD contribution is material "
    "(offsite inflow, retrofit along existing ROW, etc.), consult the project's "
    "drainage study and adjust detention sizing accordingly."
)


def _area_sumifs(area_col: str, sda_cell: str, lu: str, sheet: str = "SDA_Proposed") -> str:
    """Return a SUMIFS fragment aggregating area_col from the given SDA sheet by SDA_ID and Land Use."""
    return (
        f"SUMIFS('{sheet}'!${area_col}${SDA_FIRST}:${area_col}${SDA_LAST},"
        f"'{sheet}'!$A${SDA_FIRST}:$A${SDA_LAST},{sda_cell},"
        f"'{sheet}'!$C${SDA_FIRST}:$C${SDA_LAST},\"{lu}\")"
    )


def build_doee_sda(wb: Workbook) -> None:
    """Add DOEE_SDA — Compliance Calc Sheet 1 mirror (one row per SDA).

    Columns A-M:
      A  SDA Number
      B  In PROW? (from SDA summary row via lookup)
      C  Pre Natural (SF)    — SUMIFS col E, Land Use = "Natural (Woods)"
      D  Pre Compacted (SF)  — SUMIFS col E, Land Use = "Compacted (Open Space)"
      E  Pre Impervious (SF) — SUMIFS col E, Vehicular + Non-Vehicular
      F  Pre BMP (SF)        — SUMIFS col E, Land Use = "BMP"
      G  Post Natural (SF)
      H  Post Compacted (SF)
      I  Post Impervious (SF)
      J  Post BMP (SF)
      K  Post Vehicular (SF) — subset of Impervious
      L  SWRv Required (CF)  — pulled from SDA summary col J
      M  Has Veh. Area?      — "Yes" if Post Vehicular (K) > 0
      N  Veh. Access Vol (CF) — DOEE '1. Site Drainage Areas' AL (MS4 only)
      O  WQTv (CF)            — DOEE AK (AWDZ only)
    """
    ws = wb.create_sheet("DOEE_SDA")
    ws.sheet_view.showGridLines = False

    widths = [12, 10, 12, 12, 12, 12, 12, 12, 12, 12, 12, 15, 10, 14, 12]
    for i, w in enumerate(widths, 1):
        styles.cw(ws, i, w)

    styles.hdr(ws, 1, 1, "DOEE_SDA — Compliance Calc Sheet 1 mirror",
               styles.BH, span=15)
    ws.row_dimensions[1].height = 24

    headers = [
        "SDA Number", "In PROW?",
        "Pre Nat (SF)", "Pre Comp (SF)", "Pre Imp (SF)", "Pre BMP (SF)",
        "Post Nat (SF)", "Post Comp (SF)", "Post Imp (SF)", "Post BMP (SF)",
        "Post Veh (SF)", "SWRv Required (CF)", "Has Veh. Area?",
        "Veh. Access Vol (CF)", "WQTv (CF)",
    ]
    for i, h in enumerate(headers, 1):
        styles.hdr(ws, 3, i, h, styles.BS)
    ws.row_dimensions[3].height = 36

    for i in range(N_SDA_SLOTS):
        r = 4 + i
        sda_summary_row = SDA_SUMMARY_FIRST + i
        sda_cell = f"'{AREA_SHEET}'!A{sda_summary_row}"

        # Col A: SDA Number (label from Area_Summary SDA section; "" once
        # the auto-listed IDs are exhausted)
        styles.calc_c(ws, r, 1, f'=IF({sda_cell}="","",{sda_cell})')

        # Col B: In PROW? — first "Yes/No" value in SDA_Proposed data rows for this SDA
        styles.calc_c(ws, r, 2,
                      f"=IFERROR(INDEX('SDA_Proposed'!$B${SDA_FIRST}:$B${SDA_LAST},"
                      f"MATCH(A{r},'SDA_Proposed'!$A${SDA_FIRST}:$A${SDA_LAST},0)),\"\")")

        # Cols C-F: Pre land cover from SDA_Existing (col E = Area Within LOD SF)
        styles.calc_c(ws, r, 3,
                      "=" + _area_sumifs("E", f"A{r}", "Natural (Woods)", "SDA_Existing"))
        styles.calc_c(ws, r, 4,
                      "=" + _area_sumifs("E", f"A{r}", "Compacted (Open Space)", "SDA_Existing"))
        styles.calc_c(ws, r, 5,
                      "=" + _area_sumifs("E", f"A{r}", "Impervious Vehicular", "SDA_Existing")
                      + "+" + _area_sumifs("E", f"A{r}", "Impervious Non-Vehicular", "SDA_Existing"))
        styles.calc_c(ws, r, 6,
                      "=" + _area_sumifs("E", f"A{r}", "BMP", "SDA_Existing"))

        # Cols G-J: Post land cover from SDA_Proposed (col E = Area Within LOD SF)
        styles.calc_c(ws, r, 7,
                      "=" + _area_sumifs("E", f"A{r}", "Natural (Woods)"))
        styles.calc_c(ws, r, 8,
                      "=" + _area_sumifs("E", f"A{r}", "Compacted (Open Space)"))
        styles.calc_c(ws, r, 9,
                      "=" + _area_sumifs("E", f"A{r}", "Impervious Vehicular")
                      + "+" + _area_sumifs("E", f"A{r}", "Impervious Non-Vehicular"))
        styles.calc_c(ws, r, 10,
                      "=" + _area_sumifs("E", f"A{r}", "BMP"))

        # Col K: Post Vehicular only
        styles.calc_c(ws, r, 11,
                      "=" + _area_sumifs("E", f"A{r}", "Impervious Vehicular"))

        # Col L: SWRv Required (CF) — from Area_Summary SDA section col K (11)
        styles.calc_c(ws, r, 12, f"='{AREA_SHEET}'!K{sda_summary_row}")

        # Col M: WQTv flag
        styles.calc_c(ws, r, 13, f'=IF(K{r}>0,"Yes","No")')

        # Col N: Vehicular Access Volume — DOEE AL =
        #   IF(MS4, IF(E="yes", 0, N19/12*S*0.95 + U19/12*AC*0.95), 0).
        # S / AC hold the SDA's vehicular area in the MLD/PROW or MSI columns
        # (one group per project), N19 / U19 that group's retention depth:
        # the template's PROJECT_Rainfall_Retention.
        styles.calc_c(ws, r, 14,
                      f'=IF({MS4_TEST},IF(B{r}="yes",0,'
                      f'PROJECT_Rainfall_Retention/12*K{r}*0.95),0)')

        # Col O: WQTv — DOEE AK = IF(AWDZ, 1.7/12*(U*Y + AE*AI) − AJ, "N/A"),
        # U*Y = the Rv-weighted post cover (PARAMS_Rv = DOEE's 0/0.25/0.95).
        rv = lambda lu: f'VLOOKUP("{lu}",PARAMS_Rv,2,FALSE)'
        styles.calc_c(ws, r, 15,
                      f'=IF(PROJECT_AWDZ="Yes",{AWDZ_WQTV_DEPTH_IN}/12*('
                      f'{rv("Natural (Woods)")}*G{r}'
                      f'+{rv("Compacted (Open Space)")}*H{r}'
                      f'+{rv("Impervious Vehicular")}*K{r}'
                      f'+{rv("Impervious Non-Vehicular")}*(I{r}-K{r})'
                      f'+{rv("BMP")}*J{r})-L{r},"N/A")')

    _blank_safe(ws, 4, SDA_ROWS_LAST, len(headers))


def build_doee_bmp_data(wb: Workbook) -> None:
    """Add DOEE_BMP_DATA — Compliance Calc Sheet 2 mirror (one row per BMP).

    Columns A-K:
      A  BMP ID (sequential label)
      B  SDA Number  (from BMP col B)
      C  BMP # within SDA (COUNTIF of SDA matches up to this row)
      D  BMP Name    (from BMP col A)
      E  BMP Group / Sub-Type (D & " / " & E from BMP)
      F  CDA Natural (SF)
      G  CDA Compacted (SF)
      H  CDA Impervious (SF)
      I  CDA BMP (SF)
      J  Sv (CF)     — BMP col AO (41) in new 81-col schema
      K  Rv Applied (CF) — BMP col AS (45) in new 81-col schema

    DOEE MS4 checks (official '2. BMP Data'; L..R blank on an empty row):
      L  SDA In PROW?            — the SDA's DOEE_SDA col B
      M  CDA Veh (SF)            — DOEE N: CDA vehicular access area
      N  Min Veh Access Vol (CF) — DOEE O
      O  Retained (CF)           — DOEE T on the BMP's own official row
      P  Add'l Treatment (CF)    — DOEE V
      Q  Retained + Treated (CF) — DOEE W
      R  Veh Access Addressed?   — DOEE Y
    The official sheet puts each tree class of a BMP on its own row (no CDA
    land cover, no Sv): those rows add retention only, so O..R here cover
    every vehicular / treatment value DOEE computes.
    """
    ws = wb.create_sheet("DOEE_BMP_DATA")
    ws.sheet_view.showGridLines = False

    widths = [10, 12, 10, 20, 20, 12, 12, 12, 12, 12, 12,
              10, 12, 14, 12, 14, 14, 13]
    for i, w in enumerate(widths, 1):
        styles.cw(ws, i, w)

    styles.hdr(ws, 1, 1, "DOEE_BMP_DATA — Compliance Calc Sheet 2 mirror",
               styles.BH, span=18)
    ws.row_dimensions[1].height = 24

    headers = [
        "BMP ID", "SDA Number", "BMP # in SDA", "BMP Name",
        "BMP Group / Sub-Type",
        "CDA Nat (SF)", "CDA Comp (SF)", "CDA Imp (SF)", "CDA BMP (SF)",
        "Sv (CF)", "Rv Applied (CF)",
        "SDA In PROW?", "CDA Veh (SF)", "Min Veh Access Vol (CF)",
        "Retained (CF)", "Add'l Treatment (CF)", "Retained + Treated (CF)",
        "Veh Access Addressed?",
    ]
    for i, h in enumerate(headers, 1):
        styles.hdr(ws, 3, i, h, styles.BS)
    ws.row_dimensions[3].height = 36
    ws.cell(3, 15).comment = Comment(
        "DOEE '2. BMP Data' T on the BMP's own row. Structural BMP: "
        "MIN(structural Rv, R), R = P + Q (0 with no CDA and nothing routed "
        "in); its tree credit sits on DOEE's separate tree rows. Tree row: "
        "the credit of its first tree class (each further class is another "
        "DOEE row, outside this BMP's Y check).", "SWM template")

    for i in range(BMP_LAST - BMP_FIRST + 1):
        r = 4 + i
        src = BMP_FIRST + i          # corresponding row in BMP sheet

        # Col A: BMP ID label — blank if BMP Name is empty
        styles.calc_c(ws, r, 1,
                      f'=IF(\'BMP\'!A{src}="","","BMP-"&TEXT(ROW()-3,"0"))')

        # Col B: SDA Number from BMP col B
        styles.calc_c(ws, r, 2, f"='BMP'!B{src}")

        # Col C: BMP number within SDA (how many times this SDA appears up to here)
        styles.calc_c(ws, r, 3,
                      f"=IFERROR(COUNTIF('BMP'!$B${BMP_FIRST}:$B${src},'BMP'!B{src}),\"\")")

        # Col D: BMP Name
        styles.calc_c(ws, r, 4, f"='BMP'!A{src}")

        # Col E: Type / Sub-Type concatenated
        styles.calc_c(ws, r, 5,
                      f'=IFERROR(\'BMP\'!D{src}&" / "&\'BMP\'!E{src},"")')

        # CDA land cover — SUMIFS from CDA_Proposed sheet by CDA_ID (BMP col C) + Land Use
        # col E = Area Within LOD (SF) on CDA_Proposed (post data)
        cda_cell = f"'BMP'!C{src}"
        styles.calc_c(ws, r, 6,
                      f"=SUMIFS('CDA_Proposed'!$E${CDA_FIRST}:$E${CDA_LAST},"
                      f"'CDA_Proposed'!$A${CDA_FIRST}:$A${CDA_LAST},{cda_cell},"
                      f"'CDA_Proposed'!$C${CDA_FIRST}:$C${CDA_LAST},\"Natural (Woods)\")")
        styles.calc_c(ws, r, 7,
                      f"=SUMIFS('CDA_Proposed'!$E${CDA_FIRST}:$E${CDA_LAST},"
                      f"'CDA_Proposed'!$A${CDA_FIRST}:$A${CDA_LAST},{cda_cell},"
                      f"'CDA_Proposed'!$C${CDA_FIRST}:$C${CDA_LAST},\"Compacted (Open Space)\")")
        styles.calc_c(ws, r, 8,
                      f"=SUMIFS('CDA_Proposed'!$E${CDA_FIRST}:$E${CDA_LAST},"
                      f"'CDA_Proposed'!$A${CDA_FIRST}:$A${CDA_LAST},{cda_cell},"
                      f"'CDA_Proposed'!$C${CDA_FIRST}:$C${CDA_LAST},\"Impervious Vehicular\")"
                      f"+SUMIFS('CDA_Proposed'!$E${CDA_FIRST}:$E${CDA_LAST},"
                      f"'CDA_Proposed'!$A${CDA_FIRST}:$A${CDA_LAST},{cda_cell},"
                      f"'CDA_Proposed'!$C${CDA_FIRST}:$C${CDA_LAST},\"Impervious Non-Vehicular\")")
        styles.calc_c(ws, r, 9,
                      f"=SUMIFS('CDA_Proposed'!$E${CDA_FIRST}:$E${CDA_LAST},"
                      f"'CDA_Proposed'!$A${CDA_FIRST}:$A${CDA_LAST},{cda_cell},"
                      f"'CDA_Proposed'!$C${CDA_FIRST}:$C${CDA_LAST},\"BMP\")")

        # Col J: Sv Total — BMP col AO (41) in new 81-col schema.
        styles.calc_c(ws, r, 10, f"='BMP'!AO{src}")

        # Col K: Rv Applied — BMP col AS (45) in new 81-col schema.
        styles.calc_c(ws, r, 11, f"='BMP'!AS{src}")

        _bmp_ms4_columns(ws, r, src)

    _blank_safe_cols(ws, 4, BMP_DATA_LAST, range(12, 19))


def _bmp_ms4_columns(ws, r: int, src: int) -> None:
    """DOEE_BMP_DATA L..R: the official '2. BMP Data' MS4 columns."""
    b = lambda col: f"'BMP'!{col}{src}"

    # L: the BMP's SDA In PROW? (DOEE VLOOKUP(C, SDA table D:E, 2)).
    styles.calc_c(ws, r, 12,
                  f"=IFERROR(INDEX('DOEE_SDA'!$B$4:$B${SDA_ROWS_LAST},"
                  f"MATCH(B{r},'DOEE_SDA'!$A$4:$A${SDA_ROWS_LAST},0)),\"\")")

    # M: DOEE N, Vehicular Access Area of the BMP's CDA (subset of col H).
    styles.calc_c(ws, r, 13,
                  f"=SUMIFS('CDA_Proposed'!$E${CDA_FIRST}:$E${CDA_LAST},"
                  f"'CDA_Proposed'!$A${CDA_FIRST}:$A${CDA_LAST},{b('C')},"
                  f"'CDA_Proposed'!$C${CDA_FIRST}:$C${CDA_LAST},\"Impervious Vehicular\")")

    # N: DOEE O = IF(AND(MS4, SDA in PROW = "No"), N19/12*0.95*N*0.5, "N/A").
    # N19 is DOEE's MLD/PROW depth; an MSI project's areas go in DOEE's MSI
    # columns (K–N / Z–AD), which leaves N19 = 0.
    styles.calc_c(ws, r, 14,
                  f'=IF(AND({MS4_TEST},L{r}="No"),'
                  f'IF(PROJECT_Trigger="MSI",0,PROJECT_Rainfall_Retention)'
                  f'/12*0.95*M{r}*0.5,"N/A")')

    # O: DOEE T on the BMP's own official row. A tree-type row keeps its
    # first tree class (count × credit, uncapped; each further class is its
    # own official row); any other row holds the structural retention
    # MIN(Rv, R) = AS − AN (its trees sit on their own official rows).
    first_tree = _bmp.first_tree_credit(b)
    styles.calc_c(ws, r, 15,
                  f'=IF(OR({b("D")}="Planted Trees",{b("D")}="Preserve Trees"),'
                  f'{first_tree},N({b("AS")})-N({b("AN")}))')

    # P: DOEE V = IF(T < S, MAX(MIN(R, S) − T, 0), 0), S = Sv (AO),
    # R = Max Volume To BMP (CF). CF = "" (no CDA, nothing routed in) is
    # DOEE's R = 0, which leaves V = 0.
    styles.calc_c(ws, r, 16,
                  f'=IF({b("CF")}="",0,IF(O{r}<N({b("AO")}),'
                  f'MAX(MIN({b("CF")},N({b("AO")}))-O{r},0),0))')

    # Q: DOEE W = T + V.
    styles.calc_c(ws, r, 17, f"=O{r}+P{r}")

    # R: DOEE Y.
    styles.calc_c(ws, r, 18,
                  f'=IF(N{r}="N/A","N/A",IF(N{r}>0,IF(Q{r}>=N{r},"Yes","No"),"N/A"))')


def build_doee_detention(wb: Workbook) -> None:
    """Add DOEE_DETENTION — 2020 Compliance Calc methodology, one row per SDA.

    Columns A-V (22 cols):
      A  SDA Number
      B  Pre CN (composite)
      C  Post CN (no BMP) (composite)
      D  DA total (SF)
      E  BMP Sv total (CF)
      F  2-yr rain (in)
      G  2-yr Pre Q (in)
      H  2-yr Post Q no BMP (in)
      I  2-yr Adj Q (in)
      J  2-yr Adj CN
      K  2-yr Det Req'd?    (trigger: Adj CN > 70)
      L  15-yr rain (in)
      M-Q 15-yr block (Pre Q, Post Q, Adj Q, Adj CN, Det Req'd?)  (trigger: Adj CN > Pre CN)
      R  100-yr rain (in)
      S-V 100-yr block (Pre Q, Post Q, Adj Q, Adj CN)             (reported only)

    Adjusted runoff Q_adj = MAX(0, Q_post − Sv*12/DA_SF); adjusted CN via
    closed-form inverse of the SCS runoff equation (see _adjusted_cn_formula).
    """
    ws = wb.create_sheet("DOEE_DETENTION")
    ws.sheet_view.showGridLines = False

    widths = [12, 10, 10, 12, 14, 10, 12, 12, 12, 10, 12,
              10, 12, 12, 12, 10, 12,
              10, 12, 12, 12, 10]
    for i, w in enumerate(widths, 1):
        styles.cw(ws, i, w)

    styles.hdr(ws, 1, 1, "DOEE_DETENTION — 2020 Compliance Calc Methodology",
               styles.BH, span=22)
    ws.row_dimensions[1].height = 24

    styles.lbl(ws, 2, 1, DETENTION_USER_NOTE, styles.BL, bold=False)
    ws.cell(row=2, column=1).alignment = openpyxl.styles.Alignment(
        wrap_text=True, vertical="top")
    ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=22)
    ws.row_dimensions[2].height = 48

    headers = [
        "SDA Number", "Pre CN", "Post CN (no BMP)", "DA (SF)", "BMP Sv (CF)",
        "2-yr Rain (in)", "2-yr Pre Q (in)", "2-yr Post Q (in)", "2-yr Adj Q (in)",
        "2-yr Adj CN", "2-yr Det Req'd?",
        "15-yr Rain (in)", "15-yr Pre Q (in)", "15-yr Post Q (in)", "15-yr Adj Q (in)",
        "15-yr Adj CN", "15-yr Det Req'd?",
        "100-yr Rain (in)", "100-yr Pre Q (in)", "100-yr Post Q (in)", "100-yr Adj Q (in)",
        "100-yr Adj CN",
    ]
    for i, h in enumerate(headers, 1):
        styles.hdr(ws, 3, i, h, styles.BS)
    ws.row_dimensions[3].height = 42

    for i in range(N_SDA_SLOTS):
        r = 4 + i
        sr = r   # DOEE_SDA row is 4+i too

        # A: SDA Number ("" on an unused slot)
        styles.calc_c(ws, r, 1, f"=IF('DOEE_SDA'!A{sr}=\"\",\"\",'DOEE_SDA'!A{sr})")

        # B: Pre CN composite (DOEE_SDA cols C-F)
        pre_nat  = f"'DOEE_SDA'!C{sr}"
        pre_comp = f"'DOEE_SDA'!D{sr}"
        pre_imp  = f"'DOEE_SDA'!E{sr}"
        pre_bmp  = f"'DOEE_SDA'!F{sr}"
        pre_area = f"({pre_nat}+{pre_comp}+{pre_imp}+{pre_bmp})"
        pre_num  = (f"({pre_nat}*INDEX(PARAMS_DetentionCN,1,2)"
                    f"+{pre_comp}*INDEX(PARAMS_DetentionCN,2,2)"
                    f"+{pre_imp}*INDEX(PARAMS_DetentionCN,3,2)"
                    f"+{pre_bmp}*INDEX(PARAMS_DetentionCN,4,2))")
        styles.calc_c(ws, r, 2, f"=IFERROR({pre_num}/{pre_area},0)")

        # C: Post CN composite (DOEE_SDA cols G-J)
        post_nat  = f"'DOEE_SDA'!G{sr}"
        post_comp = f"'DOEE_SDA'!H{sr}"
        post_imp  = f"'DOEE_SDA'!I{sr}"
        post_bmp  = f"'DOEE_SDA'!J{sr}"
        post_area = f"({post_nat}+{post_comp}+{post_imp}+{post_bmp})"
        post_num  = (f"({post_nat}*INDEX(PARAMS_DetentionCN,1,2)"
                     f"+{post_comp}*INDEX(PARAMS_DetentionCN,2,2)"
                     f"+{post_imp}*INDEX(PARAMS_DetentionCN,3,2)"
                     f"+{post_bmp}*INDEX(PARAMS_DetentionCN,4,2))")
        styles.calc_c(ws, r, 3, f"=IFERROR({post_num}/{post_area},0)")

        # D: DA total SF = post_area (within-LOD total)
        styles.calc_c(ws, r, 4, f"={post_area}")

        # E: BMP Sv total — SUMIFS BMP AO (Sv Total) by SDA_ID (BMP col B)
        styles.calc_c(ws, r, 5,
            f"=SUMIFS('BMP'!$AO${BMP_FIRST}:$AO${BMP_LAST},"
            f"'BMP'!$B${BMP_FIRST}:$B${BMP_LAST},A{r})")

        s_pre  = f"(1000/B{r}-10)"
        s_post = f"(1000/C{r}-10)"

        # Per-storm blocks: (rain_col, pre_q_col, post_q_col, adj_q_col,
        #                    adj_cn_col, req_col, params_row)
        for storm_idx, (rain_col, pre_q_col, post_q_col, adj_q_col,
                        adj_cn_col, req_col, params_row) in enumerate([
            (6, 7, 8, 9, 10, 11, 1),      # 2-yr
            (12, 13, 14, 15, 16, 17, 2),  # 15-yr
            (18, 19, 20, 21, 22, None, 3),  # 100-yr (no Det Req'd?)
        ]):
            # Rain depth from PARAMS_Detention row params_row col 2
            p_expr = f"INDEX(PARAMS_Detention,{params_row},2)"
            styles.calc_c(ws, r, rain_col, f"={p_expr}")
            p_ref = f"{styles.cl(rain_col)}{r}"

            # Pre Q
            styles.calc_c(ws, r, pre_q_col,
                f"=IFERROR({_scs_runoff_formula(p_ref, s_pre)},0)")
            # Post Q (no BMP)
            styles.calc_c(ws, r, post_q_col,
                f"=IFERROR({_scs_runoff_formula(p_ref, s_post)},0)")
            # Adj Q = MAX(0, Post Q − BMP_Sv × 12 / DA_SF)
            post_q_ref = f"{styles.cl(post_q_col)}{r}"
            styles.calc_c(ws, r, adj_q_col,
                f"=IFERROR(MAX(0,{post_q_ref}-E{r}*12/D{r}),{post_q_ref})")
            # Adj CN (closed-form back-compute)
            adj_q_ref = f"{styles.cl(adj_q_col)}{r}"
            styles.calc_c(ws, r, adj_cn_col,
                f"=IFERROR({_adjusted_cn_formula(adj_q_ref, p_ref)},0)")

            # Det Req'd? (skipped for 100-yr)
            if req_col is None:
                continue
            adj_cn_ref = f"{styles.cl(adj_cn_col)}{r}"
            if storm_idx == 0:   # 2-yr: trigger when Adj CN > 70 (Natural baseline)
                # DOEE '3. Detention' AD7: a Tidal MS4 site needs no 2-yr
                # detention (the 15-yr AI7 has no such exemption).
                styles.calc_c(ws, r, req_col,
                    f'=IF(PROJECT_MS4="Tidal MS4","No",IF({adj_cn_ref}>70,"Yes","No"))')
            else:                # 15-yr: trigger when Adj CN > Pre CN
                styles.calc_c(ws, r, req_col,
                    f'=IF({adj_cn_ref}>B{r},"Yes","No")')

    _blank_safe(ws, 4, SDA_ROWS_LAST, len(headers))

    # Column-group dividers
    last_row = SDA_ROWS_LAST
    styles.apply_right_divider(ws, 5, 3, last_row)    # end of ID+CN+DA+Sv
    styles.apply_right_divider(ws, 11, 3, last_row)   # end of 2-yr block
    styles.apply_right_divider(ws, 17, 3, last_row)   # end of 15-yr block


def build_doee_compliance(wb: Workbook) -> None:
    """Add DOEE_COMPLIANCE — final Pass/Fail summary (one row per SDA + site total).

    Columns A-N:
      A  SDA Number
      B  SWRv Required (CF)  — from DOEE_SDA col L
      C  Rv Provided (CF)    — SUMIFS BMP AS by SDA_ID
      D  % Met               — C / B
      E  Status              — "✓ PASS"; "✗ FAIL" (SWRv not retained);
                               "✗ FAIL — min. req." (SWRv retained but DOEE's
                               Minimum Requirements Met, col N, is "No")
      F  Detention Req'd?    — Yes if 2-yr or 15-yr detention triggered
    DOEE General Retention '1. Site Drainage Areas' minimum requirements:
      G  ≥50% SWRv Retained?       — AX (MS4 only)
      H  Veh. Access Addressed?    — AY
      I  Volume Treated (CF)       — AT = Σ DOEE_BMP_DATA P
      J  Treatment Req'd for 50%?  — AZ
      K  Vol. to Treat 50% (CF)    — BA
      L  WQTv Met?                 — BB (AWDZ only)
      M  Vol. to Treat WQTv (CF)   — BC
      N  Min. Req. Met?            — BD (Compliance Check Summary col H)
    """
    ws = wb.create_sheet("DOEE_COMPLIANCE")
    ws.sheet_view.showGridLines = False

    widths = [12, 15, 15, 10, 18, 15, 13, 13, 13, 13, 13, 11, 13, 12]
    for i, w in enumerate(widths, 1):
        styles.cw(ws, i, w)

    styles.hdr(ws, 1, 1, "DOEE_COMPLIANCE — Final Pass/Fail Summary",
               styles.BH, span=len(widths))
    ws.row_dimensions[1].height = 24

    headers = [
        "SDA Number", "SWRv Required (CF)", "Rv Provided (CF)",
        "% Met", "Status", "Detention Req'd?",
        "≥50% SWRv Retained?", "Veh. Access Addressed?",
        "Volume Treated (CF)", "Treatment Req'd for 50%?",
        "Vol. to Treat 50% (CF)", "WQTv Met?",
        "Vol. to Treat WQTv (CF)", "Min. Req. Met?",
    ]
    for i, h in enumerate(headers, 1):
        styles.hdr(ws, 3, i, h, styles.BS)
    ws.row_dimensions[3].height = 36

    for i in range(N_SDA_SLOTS):
        r = 4 + i
        sr = 4 + i          # same row in DOEE_SDA / DOEE_DETENTION

        # Col A: SDA Number ("" on an unused slot)
        styles.calc_c(ws, r, 1, f"=IF('DOEE_SDA'!A{sr}=\"\",\"\",'DOEE_SDA'!A{sr})")

        # Col B: SWRv Required (CF) — DOEE_SDA col L
        styles.calc_c(ws, r, 2, f"='DOEE_SDA'!L{sr}")

        # Col C: Rv Provided — sum of BMP AS (Rv Applied) for this SDA.
        # (AS in the new 81-col BMP schema; was AM in the old 39-col layout.)
        styles.calc_c(ws, r, 3,
                      f"=SUMIFS('BMP'!$AS${BMP_FIRST}:$AS${BMP_LAST},"
                      f"'BMP'!$B${BMP_FIRST}:$B${BMP_LAST},A{r})")

        # Col D: % Met
        styles.calc_c(ws, r, 4, f"=IFERROR(C{r}/B{r},0)")
        ws.cell(row=r, column=4).number_format = "0%"

        # Col E: Status — SWRv retained AND DOEE's minimum requirements (N).
        styles.calc_c(ws, r, 5, _status_formula(r))

        # Col F: Detention Required? — col K on DOEE_DETENTION is 2-yr trigger,
        # col Q is 15-yr trigger in the new 22-col 2020 methodology layout.
        styles.calc_c(ws, r, 6,
                      f'=IF(OR(\'DOEE_DETENTION\'!K{sr}="Yes",'
                      f'\'DOEE_DETENTION\'!Q{sr}="Yes"),"Yes","No")')

        _compliance_ms4_columns(ws, r, sr)

    _blank_safe(ws, 4, SDA_ROWS_LAST, len(headers))

    # Site total row — one blank row below the last SDA slot; styled as a
    # prominent BH header-bar for closure. SUM skips the "" of unused slots.
    total_r = SDA_ROWS_LAST + 2
    styles.hdr(ws, total_r, 1, "SITE TOTAL", styles.BH)
    styles.calc_c(ws, total_r, 2, f"=SUM(B4:B{SDA_ROWS_LAST})")
    styles.calc_c(ws, total_r, 3, f"=SUM(C4:C{SDA_ROWS_LAST})")
    styles.calc_c(ws, total_r, 4, f"=IFERROR(C{total_r}/B{total_r},0)")
    ws.cell(row=total_r, column=4).number_format = "0%"
    styles.calc_c(ws, total_r, 5, _status_formula(total_r))
    # DOEE's Total Site row ('1. Site Drainage Areas' row 8): AX8 is not
    # gated on MS4; AY8 / BB8 / BD8 are "No" when any SDA is "No"; AT8 sums;
    # AZ8 and BA8 are the text "N/A"; BC8 = IF(BB8="No", AJ8+AK8-AS8-AT8,
    # "N/A") with AK8 = SUM(AK9:AK25) (DOEE_SDA col O; text adds nothing).
    t, last = total_r, SDA_ROWS_LAST
    no_any = lambda c: f'=IF(COUNTIF({c}4:{c}{last},"No")>0,"No","Yes")'
    styles.calc_c(ws, t, 7, f'=IFERROR(IF(C{t}>=0.5*B{t},"Yes","No"),"")')
    ws.cell(t, 7).comment = Comment(
        "Site-total 50% retention test on the summed SWRv and retention. As in "
        "DOEE '1. Site Drainage Areas' row 8 (AX8), it is not gated on MS4: it "
        "shows Yes/No for every sewer system. Compliance is per SDA (rows above).",
        "SWM template")
    styles.calc_c(ws, t, 8, no_any("H"))
    styles.calc_c(ws, t, 9, f"=SUM(I4:I{last})")
    styles.calc_c(ws, t, 10, "N/A")
    styles.calc_c(ws, t, 11, "N/A")
    styles.calc_c(ws, t, 12, no_any("L"))
    styles.calc_c(ws, t, 13,
                  f"=IF(L{t}=\"No\",B{t}+SUM('DOEE_SDA'!O4:O{last})-C{t}-I{t},\"N/A\")")
    styles.calc_c(ws, t, 14, no_any("N"))
    # Promote the total-row's B-N cells to bold + BH fill (matching the SITE TOTAL label).
    for col in range(2, len(headers) + 1):
        cell = ws.cell(row=total_r, column=col)
        cell.fill = styles.fill(styles.BH)
        cell.font = styles.fnt(bold=True, white=True)
        cell.alignment = styles.ctr()
    # Thick separator above the total row.
    styles.apply_top_divider(ws, total_r, 1, len(headers))
    # Row banding on the data rows (alternating light gray for scanability).
    for i in range(N_SDA_SLOTS):
        if i % 2 == 1:
            for col in range(1, len(headers) + 1):
                cell = ws.cell(row=4 + i, column=col)
                # Only re-fill cells currently using the default CALC bg (preserves label fills)
                try:
                    cur = cell.fill.fgColor.rgb or ""
                except Exception:
                    cur = ""
                if str(cur).endswith(styles.CALC) or str(cur).endswith("DEEAF1"):
                    cell.fill = styles.fill(styles.GRY)


def _status_formula(r: int) -> str:
    """DOEE_COMPLIANCE col E: SWRv pass/fail, then DOEE minimum requirements."""
    return (f'=IF(B{r}=0,"—",IF(C{r}<B{r},"✗ FAIL",'
            f'IF(N{r}="No","✗ FAIL — min. req.","✓ PASS")))')


def _compliance_ms4_columns(ws, r: int, sr: int) -> None:
    """DOEE_COMPLIANCE G..N: official '1. Site Drainage Areas' AX..BD."""
    bd = lambda col: f"'DOEE_BMP_DATA'!${col}$4:${col}${BMP_DATA_LAST}"
    swrv, kept = f"B{r}", f"C{r}"
    wqtv = f"'DOEE_SDA'!O{sr}"

    # G: AX = IF(MS4, IF(AS >= 0.5·AJ, "Yes", "No"), "N/A")
    styles.calc_c(ws, r, 7,
                  f'=IF({MS4_TEST},IF({kept}>=0.5*{swrv},"Yes","No"),"N/A")')
    # H: AY = IF(AL > 0, IF(AND(Σ BMP N >= S + AC, no BMP Y = "No"), ...), "N/A")
    styles.calc_c(ws, r, 8,
                  f"=IF(N('DOEE_SDA'!N{sr})>0,IF(AND("
                  f"SUMIFS({bd('M')},{bd('B')},A{r})>='DOEE_SDA'!K{sr},"
                  f"COUNTIFS({bd('B')},A{r},{bd('R')},\"No\")=0),\"Yes\",\"No\"),\"N/A\")")
    # I: AT = Σ BMP V
    styles.calc_c(ws, r, 9, f"=SUMIFS({bd('P')},{bd('B')},A{r})")
    # J: AZ = IF(not MS4, "No", IF(AX = "Yes", "No", "Yes"))
    styles.calc_c(ws, r, 10, f'=IF({MS4_TEST},IF(G{r}="Yes","No","Yes"),"No")')
    # K: BA = IF(AZ = "Yes", MAX(AJ·0.5 − AT − AS, 0), 0)
    styles.calc_c(ws, r, 11,
                  f'=IF(J{r}="Yes",MAX({swrv}*0.5-I{r}-{kept},0),0)')
    # L: BB = IF(AWDZ, IF(AS + AT >= AJ + AK, "Yes", "No"), "N/A")
    styles.calc_c(ws, r, 12,
                  f'=IF(PROJECT_AWDZ="Yes",IF({kept}+I{r}>={swrv}+{wqtv},"Yes","No"),"N/A")')
    # M: BC = IF(BB = "No", AJ + AK − AS − AT, "N/A")
    styles.calc_c(ws, r, 13, f'=IF(L{r}="No",{swrv}+{wqtv}-{kept}-I{r},"N/A")')
    # N: BD = IF(AND(AX<>"No", AY<>"No", AZ<>"Yes", BB<>"No"), "Yes", "No")
    styles.calc_c(ws, r, 14,
                  f'=IF(AND(G{r}<>"No",H{r}<>"No",J{r}<>"Yes",L{r}<>"No"),"Yes","No")')


def build_doee_detention_bmp(wb: Workbook) -> None:
    """Add DOEE_DETENTION_BMP — 2020 methodology at CDA level (24 cols).

    Columns A-X:
      A  CDA Number (label)
      B  BMP Name (reverse-lookup by CDA_ID)
      C  SDA Number (from CDA_Proposed summary)
      D  Pre CN  (area-weighted from CDA_Existing)
      E  Post CN (area-weighted from CDA_Proposed)
      F  DA (SF)  (from CDA_Proposed summary col C)
      G  BMP Sv (CF) (SUMIFS BMP AO by CDA_ID)
      H-M  2-yr block (Rain, Pre Q, Post Q, Adj Q, Adj CN, Det Req'd?)
      N-S  15-yr block (Rain, Pre Q, Post Q, Adj Q, Adj CN, Det Req'd?)
      T-X  100-yr block (Rain, Pre Q, Post Q, Adj Q, Adj CN — no Det flag)

    Adj Q = MAX(0, Post Q − BMP_Sv × 12 / DA_SF); Adj CN via closed-form
    inverse (see _adjusted_cn_formula).  2-yr trigger when Adj CN > 70;
    15-yr trigger when Adj CN > Pre CN.
    """
    ws = wb.create_sheet("DOEE_DETENTION_BMP")
    ws.sheet_view.showGridLines = False

    widths = [12, 18, 12, 10, 10, 12, 14,
              10, 12, 12, 12, 10, 12,     # 2-yr block (H-M)
              10, 12, 12, 12, 10, 12,     # 15-yr block (N-S)
              10, 12, 12, 12, 10]         # 100-yr block (T-X)
    for i, w in enumerate(widths, 1):
        styles.cw(ws, i, w)

    styles.hdr(ws, 1, 1,
               "DOEE_DETENTION_BMP — 2020 Compliance Calc Methodology (per CDA)",
               styles.BH, span=24)
    ws.row_dimensions[1].height = 24

    styles.lbl(ws, 2, 1, DETENTION_USER_NOTE, styles.BL, bold=False)
    ws.cell(row=2, column=1).alignment = openpyxl.styles.Alignment(
        wrap_text=True, vertical="top")
    ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=24)
    ws.row_dimensions[2].height = 48

    headers = [
        "CDA Number", "BMP Name", "SDA Number",
        "Pre CN", "Post CN", "DA (SF)", "BMP Sv (CF)",
        "2-yr Rain (in)", "2-yr Pre Q (in)", "2-yr Post Q (in)", "2-yr Adj Q (in)",
        "2-yr Adj CN", "2-yr Det Req'd?",
        "15-yr Rain (in)", "15-yr Pre Q (in)", "15-yr Post Q (in)", "15-yr Adj Q (in)",
        "15-yr Adj CN", "15-yr Det Req'd?",
        "100-yr Rain (in)", "100-yr Pre Q (in)", "100-yr Post Q (in)", "100-yr Adj Q (in)",
        "100-yr Adj CN",
    ]
    for i, h in enumerate(headers, 1):
        styles.hdr(ws, 3, i, h, styles.BS)
    ws.row_dimensions[3].height = 42

    # One row per Area_Summary CDA slot, so every CDA listed there appears.
    cda_summary_last = AREA_CDA_LAST
    first_row = 4
    last_row = first_row + N_CDA_SLOTS - 1

    def _sumifs_cda_landuse(area_col: str, cda_cell: str, land_use: str,
                            sheet: str = "CDA_Proposed") -> str:
        return (
            f"SUMIFS('{sheet}'!${area_col}${CDA_FIRST}:${area_col}${CDA_LAST},"
            f"'{sheet}'!$A${CDA_FIRST}:$A${CDA_LAST},{cda_cell},"
            f"'{sheet}'!$C${CDA_FIRST}:$C${CDA_LAST},\"{land_use}\")"
        )

    def _cn_composite(area_col: str, cda_cell: str, sheet: str = "CDA_Proposed") -> str:
        """Area-weighted CN composite for the given CDA sheet/area column."""
        nat  = _sumifs_cda_landuse(area_col, cda_cell, "Natural (Woods)", sheet)
        comp = _sumifs_cda_landuse(area_col, cda_cell, "Compacted (Open Space)", sheet)
        imp  = (_sumifs_cda_landuse(area_col, cda_cell, "Impervious Vehicular", sheet)
                + "+" + _sumifs_cda_landuse(area_col, cda_cell, "Impervious Non-Vehicular", sheet))
        bmp_ = _sumifs_cda_landuse(area_col, cda_cell, "BMP", sheet)
        total = f"({nat}+{comp}+{imp}+{bmp_})"
        num = (f"({nat}*INDEX(PARAMS_DetentionCN,1,2)"
               f"+{comp}*INDEX(PARAMS_DetentionCN,2,2)"
               f"+({imp})*INDEX(PARAMS_DetentionCN,3,2)"
               f"+{bmp_}*INDEX(PARAMS_DetentionCN,4,2))")
        return f"=IFERROR({num}/{total},0)"

    for i in range(N_CDA_SLOTS):
        r = first_row + i
        cda_cell = f"A{r}"

        # A: CDA_ID — mirrors the i-th Area_Summary CDA slot, which auto-lists
        # the distinct IDs used on CDA_Proposed (any naming works). "" once
        # the IDs are exhausted; every other column then blanks out too.
        slot = f"'{AREA_SHEET}'!A{CDA_SUMMARY_FIRST + i}"
        styles.calc_c(ws, r, 1, f'=IF({slot}="","",{slot})')
        ws.cell(row=r, column=1).font = styles.fnt(bold=True)
        ws.cell(row=r, column=1).fill = styles.fill(styles.BL)

        # B: BMP Name — reverse lookup by CDA_ID into BMP col A (data rows 6-55).
        styles.calc_c(ws, r, 2,
                      f"=IFERROR(INDEX('BMP'!$A${BMP_FIRST}:$A${BMP_LAST},"
                      f"MATCH({cda_cell},'BMP'!$C${BMP_FIRST}:$C${BMP_LAST},0)),\"\")")

        # C: SDA Number — from Area_Summary CDA section col B.
        styles.calc_c(ws, r, 3,
                      f"=IFERROR(INDEX('{AREA_SHEET}'!$B${CDA_SUMMARY_FIRST}:$B${cda_summary_last},"
                      f"MATCH({cda_cell},'{AREA_SHEET}'!$A${CDA_SUMMARY_FIRST}:$A${cda_summary_last},0)),\"\")")

        # D: Pre CN composite — CDA_Existing col E (Area Within LOD).
        styles.calc_c(ws, r, 4, _cn_composite("E", cda_cell, "CDA_Existing"))

        # E: Post CN composite — CDA_Proposed col E (Area Within LOD).
        styles.calc_c(ws, r, 5, _cn_composite("E", cda_cell, "CDA_Proposed"))

        # F: DA total SF — from Area_Summary CDA section col D (Post Total Within).
        styles.calc_c(ws, r, 6,
                      f"=IFERROR(INDEX('{AREA_SHEET}'!$D${CDA_SUMMARY_FIRST}:$D${cda_summary_last},"
                      f"MATCH({cda_cell},'{AREA_SHEET}'!$A${CDA_SUMMARY_FIRST}:$A${cda_summary_last},0)),0)")

        # G: BMP Sv total — SUMIFS BMP AO by CDA_ID (BMP col C).
        styles.calc_c(ws, r, 7,
                      f"=SUMIFS('BMP'!$AO${BMP_FIRST}:$AO${BMP_LAST},"
                      f"'BMP'!$C${BMP_FIRST}:$C${BMP_LAST},{cda_cell})")

        s_pre  = f"(1000/D{r}-10)"
        s_post = f"(1000/E{r}-10)"

        # Per-storm blocks: (rain_col, pre_q_col, post_q_col, adj_q_col,
        #                    adj_cn_col, req_col, params_row)
        for storm_idx, (rain_col, pre_q_col, post_q_col, adj_q_col,
                        adj_cn_col, req_col, params_row) in enumerate([
            (8,  9,  10, 11, 12, 13, 1),    # 2-yr   (H-M)
            (14, 15, 16, 17, 18, 19, 2),    # 15-yr  (N-S)
            (20, 21, 22, 23, 24, None, 3),  # 100-yr (T-X)
        ]):
            p_expr = f"INDEX(PARAMS_Detention,{params_row},2)"
            styles.calc_c(ws, r, rain_col, f"={p_expr}")
            p_ref = f"{styles.cl(rain_col)}{r}"

            # Pre Q
            styles.calc_c(ws, r, pre_q_col,
                f"=IFERROR({_scs_runoff_formula(p_ref, s_pre)},0)")
            # Post Q (no BMP)
            styles.calc_c(ws, r, post_q_col,
                f"=IFERROR({_scs_runoff_formula(p_ref, s_post)},0)")
            # Adj Q = MAX(0, Post Q − BMP_Sv × 12 / DA_SF)
            post_q_ref = f"{styles.cl(post_q_col)}{r}"
            styles.calc_c(ws, r, adj_q_col,
                f"=IFERROR(MAX(0,{post_q_ref}-G{r}*12/F{r}),{post_q_ref})")
            # Adj CN (closed-form)
            adj_q_ref = f"{styles.cl(adj_q_col)}{r}"
            styles.calc_c(ws, r, adj_cn_col,
                f"=IFERROR({_adjusted_cn_formula(adj_q_ref, p_ref)},0)")

            if req_col is None:
                continue
            adj_cn_ref = f"{styles.cl(adj_cn_col)}{r}"
            if storm_idx == 0:   # 2-yr: Adj CN > 70; Tidal MS4 exempt (DOEE AD7)
                styles.calc_c(ws, r, req_col,
                    f'=IF(PROJECT_MS4="Tidal MS4","No",IF({adj_cn_ref}>70,"Yes","No"))')
            else:                # 15-yr: Adj CN > Pre CN
                styles.calc_c(ws, r, req_col,
                    f'=IF({adj_cn_ref}>D{r},"Yes","No")')

    # Blank-safe: every computed column shows "" when the CDA_ID slot is
    # empty, so unused rows neither SUMIFS blank-ID inputs nor flag
    # detention as required.
    _blank_safe(ws, first_row, last_row, len(headers))

    # Column-group dividers.
    styles.apply_right_divider(ws, 3,  3, last_row)   # end of ID block
    styles.apply_right_divider(ws, 7,  3, last_row)   # end of CN+DA+Sv
    styles.apply_right_divider(ws, 13, 3, last_row)   # end of 2-yr block
    styles.apply_right_divider(ws, 19, 3, last_row)   # end of 15-yr block
