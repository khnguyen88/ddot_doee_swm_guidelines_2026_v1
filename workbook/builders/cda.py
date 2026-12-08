"""Build CDA sheets — pure-input sheets after the Area_Summary refactor.

Summary rollups + Area Match checks moved to `workbook.builders.area_summary`.
"""
from openpyxl import Workbook
from openpyxl.worksheet.datavalidation import DataValidation

from workbook import styles
from workbook.builders.sda import (LAND_USES_EXISTING, LAND_USES_PROPOSED,
                                   DEFAULT_N_ROWS)


HEADERS = [
    "CDA_ID", "SDA_ID", "Land Use", "HSG",
    "Area Within LOD (SF)", "Area Outside LOD (SF)",
    "Rv", "Rainfall (in)",
    "SWRv Within (CF)", "SWRv Outside (CF)",
]


# Land uses whose HSG changes neither Rv nor CN (the EISA sheets treat them
# as "any HSG"). CDA rows may still tag the underlying soil for the BMP
# Ksat lookup, so the land-cover check ignores HSG for these.
HSG_FREE_LAND_USES = ("Impervious Vehicular", "Impervious Non-Vehicular", "BMP")

LAND_COVER_CHECK_HEADER = "Fits SDA Land Cover?"
LAND_COVER_CHECK_COL = 11   # K


def land_cover_check_formula(r: int, data_start: int, data_end: int,
                             sda_sheet: str = "SDA_Proposed") -> str:
    """CDA_<phase> col K: for this row's SDA + land use (+ HSG for pervious
    covers), the CDA area summed over every CDA in that SDA must not exceed
    the SDA_<phase> area for the same cover (±1 SF). Non-CSE SUMIFS only,
    so it works in Excel 2010/2016. The HSG criterion is $D&"" so a blank
    HSG matches blank cells (a bare reference to an empty cell matches 0)."""
    def rng(col, sheet=""):
        return f"{sheet}${col}${data_start}:${col}${data_end}"
    sp = f"'{sda_sheet}'!"
    cda_lu = f"SUMIFS({rng('E')},{rng('B')},$B{r},{rng('C')},$C{r}"
    sda_lu = (f"SUMIFS({rng('E', sp)},{rng('A', sp)},$B{r},"
              f"{rng('C', sp)},$C{r}")
    hsg_c = f',{rng("D")},$D{r}&"")'
    hsg_s = f',{rng("D", sp)},$D{r}&"")'
    free = "OR(" + ",".join(f'$C{r}="{lu}"' for lu in HSG_FREE_LAND_USES) + ")"
    excess = (f"IF({free},{cda_lu})-{sda_lu}),"
              f"{cda_lu}{hsg_c}-{sda_lu}{hsg_s})")
    return (f'=IF(OR($A{r}="",$C{r}=""),"",'
            f'IF($B{r}="","⚠ No SDA_ID",'
            f'IF({excess}>1,"⚠ Exceeds SDA land cover","✓")))')


def _list_dv(formula1: str) -> DataValidation:
    return DataValidation(
        type="list", formula1=formula1, allow_blank=True,
        showErrorMessage=True, errorTitle="Invalid entry",
        error="Pick a value from the dropdown list.")


def _build_data_rows(ws, data_start: int, data_end: int) -> None:
    for r in range(data_start, data_end + 1):
        for c in range(1, 7):
            styles.inp(ws, r, c)
        styles.calc_c(ws, r, 7, f'=IFERROR(VLOOKUP(C{r},PARAMS_Rv,2,FALSE),"")')
        styles.calc_c(ws, r, 8, "=PROJECT_Rainfall_Retention")
        styles.calc_c(ws, r, 9,  f"=IFERROR(E{r}*G{r}*H{r}/12,0)")
        styles.calc_c(ws, r, 10, f"=IFERROR(F{r}*G{r}*H{r}/12,0)")


def _add_dropdowns(ws, data_start: int, data_end: int, land_uses: list[str]) -> None:
    dv_sda = _list_dv("=SDA_IDs")
    ws.add_data_validation(dv_sda)
    dv_sda.sqref = f"B{data_start}:B{data_end}"

    dv_lu = _list_dv('"' + ",".join(land_uses) + '"')
    ws.add_data_validation(dv_lu)
    dv_lu.sqref = f"C{data_start}:C{data_end}"

    dv_hsg = _list_dv('"A,B,C,D"')
    ws.add_data_validation(dv_hsg)
    dv_hsg.sqref = f"D{data_start}:D{data_end}"


def build_cda_existing_sheet(wb: Workbook, n_rows: int = DEFAULT_N_ROWS) -> None:
    _build_cda_sheet(wb, "CDA_Existing",
                     "CDA_Existing — Pre-development makeup of contributing "
                     "drainage areas (audit trail — one row per CDA × Land Use × HSG)",
                     LAND_USES_EXISTING, n_rows, check_sda_sheet="SDA_Existing")


def build_cda_proposed_sheet(wb: Workbook, n_rows: int = DEFAULT_N_ROWS) -> None:
    _build_cda_sheet(wb, "CDA_Proposed",
                     "CDA_Proposed — Proposed contributing drainage areas "
                     "(one row per CDA × Land Use × HSG)",
                     LAND_USES_PROPOSED, n_rows, check_sda_sheet="SDA_Proposed")


def _build_cda_sheet(wb: Workbook, sheet_name: str, banner: str,
                     land_uses: list[str], n_rows: int,
                     check_sda_sheet: str) -> None:
    ws = wb.create_sheet(sheet_name)
    ws.sheet_view.showGridLines = False

    headers = HEADERS + [LAND_COVER_CHECK_HEADER]
    n_cols = len(headers)

    widths = [14, 12, 24, 8, 14, 14, 8, 11, 14, 14, 24]
    for i, w in enumerate(widths[:n_cols], 1):
        styles.cw(ws, i, w)

    styles.hdr(ws, 1, 1, banner, styles.BH, span=n_cols)
    ws.row_dimensions[1].height = 24

    for i, h in enumerate(headers, 1):
        styles.hdr(ws, 3, i, h, styles.BS)
    ws.row_dimensions[3].height = 36

    data_start = 4
    data_end = data_start + n_rows - 1

    _build_data_rows(ws, data_start, data_end)
    for r in range(data_start, data_end + 1):
        styles.calc_c(ws, r, LAND_COVER_CHECK_COL,
                      land_cover_check_formula(r, data_start, data_end,
                                               check_sda_sheet))
    _add_dropdowns(ws, data_start, data_end, land_uses)
    styles.apply_bottom_divider(ws, data_end, 1, n_cols)
