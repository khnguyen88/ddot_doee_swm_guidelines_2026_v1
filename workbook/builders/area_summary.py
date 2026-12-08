"""Build the Area_Summary sheet.

Consolidates SDA and CDA rollups + Area Match checks onto a single sheet so
the input sheets (SDA_Existing / SDA_Proposed / CDA_Existing / CDA_Proposed)
stay pure-input. Row-aligned cross-sheet Area Match formulas are replaced
with VLOOKUP-by-ID so reordering or extending a summary section cannot
silently desynchronize the check.

Layout:
    Row 1       : workbook-wide banner
    Row 2       : Existing-ID coverage checks (SDA in A2, CDA in G2) and
                  the CDA-vs-SDA land-cover check (M2, rolls up col K
                  of CDA_Proposed and CDA_Existing), the one-CDA-per-
                  structural-BMP check (N2) and the treatment-train check
                  (O2, BMP col CH)
    Row 3       : SDA section banner (merged A3:L3)
    Row 4       : SDA section column headers
    Rows 5..24  : SDA summary data rows (N_SUMMARY_ROWS = 20)
    Row 26      : CDA section banner (merged A26:F26)
    Row 27      : CDA section column headers
    Rows 28..47 : CDA summary data rows

SDA section columns (A..L):
    A: SDA_ID (auto-listed: distinct IDs used on SDA_Proposed, first-
       appearance order, "" when exhausted; every other column is blank
       on an empty slot)
    B..D: Pre Imp / Comp / Nat totals Within LOD  (from SDA_Existing)
    E:   Pre Total Within        (= B + C + D)
    F..I: Post Imp / Comp / Nat / BMP totals Within LOD  (from SDA_Proposed)
    J:   Post Total Within       (= F + G + H + I)
    K:   SWRv Required (CF)      (sum of SDA_Proposed col I)
    L:   Area Match? (OK vs. MISMATCH, ±1 SF tolerance)

CDA section columns (A..F):
    A: CDA_ID (auto-listed from CDA_Proposed, same rules as SDA)
    B: SDA_ID (INDEX/MATCH into CDA_Proposed inputs)
    C: Pre Total Within          (from CDA_Existing)
    D: Post Total Within         (from CDA_Proposed)
    E: Max BMP Credit (CF)       (= 1.7/12 × Σ Rv_lu × CDA_Proposed area_lu,
                                  the official General Retention Calculator
                                  '2. BMP Data' col P; Rv from PARAMS_Rv)
    F: Area Match?               (VLOOKUP-by-ID; D vs. C, ±1 SF tolerance)

Downstream builders (bmp.py, doee.py, correct_mep_summary.py) read from
these sections — they must import the row/column constants from this
module and never hard-code row numbers.
"""
from openpyxl import Workbook
from openpyxl.workbook.defined_name import DefinedName

from workbook import styles


# ── Section row anchors ──
N_SUMMARY_ROWS = 20

SDA_BANNER_ROW       = 3
SDA_HEADER_ROW       = 4
SDA_FIRST_DATA_ROW   = 5
SDA_LAST_DATA_ROW    = SDA_FIRST_DATA_ROW + N_SUMMARY_ROWS - 1   # 24
SDA_LAST_COL         = 12   # L

# Two blank rows between sections to keep the sheet readable.
CDA_BANNER_ROW       = SDA_LAST_DATA_ROW + 2                     # 26
CDA_HEADER_ROW       = CDA_BANNER_ROW + 1                        # 27
CDA_FIRST_DATA_ROW   = CDA_HEADER_ROW + 1                        # 28
CDA_LAST_DATA_ROW    = CDA_FIRST_DATA_ROW + N_SUMMARY_ROWS - 1   # 47
CDA_LAST_COL         = 6    # F

# ── Input sheet data ranges (must match n_rows=100 default in sda.py/cda.py) ──
INPUT_FIRST_ROW = 4
INPUT_LAST_ROW  = 103


def _sumifs_sda(exist_or_prop: str, land_use: str, r: int, input_sheet: str) -> str:
    """SUMIFS over SDA_Existing/SDA_Proposed col E (Area Within LOD) by SDA_ID + Land Use."""
    return (
        f"SUMIFS('{input_sheet}'!$E${INPUT_FIRST_ROW}:$E${INPUT_LAST_ROW},"
        f"'{input_sheet}'!$A${INPUT_FIRST_ROW}:$A${INPUT_LAST_ROW},A{r},"
        f"'{input_sheet}'!$C${INPUT_FIRST_ROW}:$C${INPUT_LAST_ROW},\"{land_use}\")"
    )


def _distinct_id_formula(input_sheet: str, header_row: int, r: int) -> str:
    """Distinct non-blank IDs from '<input_sheet>'!A4:A103 in first-appearance
    order; "" once exhausted. Non-CSE (INDEX(...,0) forces array evaluation)
    so it works in Excel 2010/2016 without dynamic arrays."""
    rng = f"'{input_sheet}'!$A${INPUT_FIRST_ROW}:$A${INPUT_LAST_ROW}"
    return (
        f"=IFERROR(INDEX({rng},MATCH(0,INDEX("
        f"COUNTIF($A${header_row}:A{r - 1},{rng})+({rng}=\"\"),0),0)),\"\")"
    )


def _guard(r: int, body: str) -> str:
    """Blank the cell when the auto-listed ID slot in col A is empty, so a
    SUMIFS on criterion "" cannot sum blank-ID input rows and Area Match
    cannot flag an unused slot."""
    return f'=IF($A{r}="","",{body})'


def _missing_ids_check(kind: str) -> str:
    """COUNTIF check: rows on <kind>_Existing whose ID never appears on
    <kind>_Proposed get no Area_Summary row (the summary lists Proposed IDs)."""
    ex = f"'{kind}_Existing'!$A${INPUT_FIRST_ROW}:$A${INPUT_LAST_ROW}"
    pr = f"'{kind}_Proposed'!$A${INPUT_FIRST_ROW}:$A${INPUT_LAST_ROW}"
    n = f"SUMPRODUCT(({ex}<>\"\")*(COUNTIF({pr},{ex})=0))"
    return (
        f'=IF({n}>0,"⚠ "&{n}&" {kind}_Existing row(s) use a {kind}_ID not on '
        f'{kind}_Proposed — excluded from this summary",'
        f'"✓ All {kind}_Existing IDs appear on {kind}_Proposed")'
    )


def _cda_land_cover_check() -> str:
    """Roll-up of col K (Fits SDA Land Cover?) on CDA_Proposed and
    CDA_Existing: any ⚠ row means some land cover summed over an SDA's CDAs
    exceeds the SDA's own area on the matching SDA sheet."""
    def n(sheet):
        k = f"'{sheet}'!$K${INPUT_FIRST_ROW}:$K${INPUT_LAST_ROW}"
        return f'COUNTIF({k},"⚠*")'
    n_p, n_e = n("CDA_Proposed"), n("CDA_Existing")
    return (
        f'=IF({n_p}+{n_e}>0,"⚠ CDA land cover exceeds its SDA land cover '
        f'(or no SDA_ID): "&{n_p}&" CDA_Proposed row(s), "&{n_e}&'
        f'" CDA_Existing row(s) — see col K on those sheets",'
        f'"✓ CDA land cover fits inside each SDA land cover (Existing and Proposed)")'
    )


# BMP sheet data rows (bmp.py build_bmp_sheet n_rows=50 → rows 6..55). Not
# imported from bmp.py, which imports this module.
BMP_FIRST_ROW = 6
BMP_LAST_ROW  = 55


def _bmp_rng(col: str) -> str:
    return f"'BMP'!${col}${BMP_FIRST_ROW}:${col}${BMP_LAST_ROW}"


def _shared_cda_check() -> str:
    """Roll-up of the one-CDA-per-structural-BMP rule (BMP col AV warning
    "⚠ CDA shared with another BMP"): structural rows (type set, not a tree
    type) whose CDA_ID is used by another structural row. Counted directly,
    not from col AV, which shows only the first failing check."""
    c, d = _bmp_rng("C"), _bmp_rng("D")
    countifs = (f'COUNTIFS({c},{c},{d},"<>Planted Trees",'
                f'{d},"<>Preserve Trees",{d},"<>")')
    n = (f'SUMPRODUCT(({c}<>"")*({d}<>"")*({d}<>"Planted Trees")'
         f'*({d}<>"Preserve Trees")*({countifs}>1))')
    return (
        f'=IF({n}>0,"⚠ "&{n}&" structural BMP row(s) on a CDA shared with '
        f'another BMP — give each structural BMP its own CDA (BMP col AV)",'
        f'"✓ Each structural BMP has its own CDA")'
    )


def _train_check() -> str:
    """Roll-up of BMP col CH (Train Check): rows whose Downstream BMP
    cannot route (itself, not found, not unique, loop, tree row)."""
    ch = _bmp_rng("CH")
    n = f'COUNTIF({ch},"⚠*")'
    return (
        f'=IF({n}>0,"⚠ "&{n}&" BMP row(s) with a Downstream BMP problem — '
        f'their volume is not routed (BMP col CH)",'
        f'"✓ Treatment trains route cleanly (or none set)")'
    )


# Land covers summed into the Max BMP Credit, each weighted by its PARAMS_Rv
# coefficient (0 / 0.25 / 0.95 / 0.95 / 0.95). Matches the official
# '2. BMP Data'!P = 1.7/12*(0*J + 0.25*K + 0.95*SUM(L:M)), where J..M are the
# BMP's CDA natural / compacted / impervious (vehicular + non-vehicular) /
# BMP cover inside the LOD.
MAX_CREDIT_LAND_USES = (
    "Natural (Woods)",
    "Compacted (Open Space)",
    "Impervious Vehicular",
    "Impervious Non-Vehicular",
    "BMP",
)


def max_bmp_credit_formula(r: int) -> str:
    """Area_Summary CDA col E body: 1.7″ runoff from the CDA's proposed land
    cover (Within LOD) — the most retention the BMP can receive."""
    def rng(col):
        return f"'CDA_Proposed'!${col}${INPUT_FIRST_ROW}:${col}${INPUT_LAST_ROW}"
    terms = [
        f'VLOOKUP("{lu}",PARAMS_Rv,2,FALSE)*'
        f'SUMIFS({rng("E")},{rng("A")},A{r},{rng("C")},"{lu}")'
        for lu in MAX_CREDIT_LAND_USES
    ]
    return "1.7/12*(" + "+".join(terms) + ")"


def build_area_summary(wb: Workbook) -> None:
    ws = wb.create_sheet("Area_Summary")
    ws.sheet_view.showGridLines = False

    # Column widths (A..L): generous for stacked SDA section headers, tighter for CDA.
    widths = [12, 12, 12, 12, 14, 12, 12, 12, 12, 14, 14, 14]
    for i, w in enumerate(widths, 1):
        styles.cw(ws, i, w)

    styles.hdr(ws, 1, 1,
               "Area_Summary — SDA + CDA rollups and Area Match checks",
               styles.BH, span=SDA_LAST_COL)
    ws.row_dimensions[1].height = 24

    # Row 2: Existing-vs-Proposed ID coverage checks (IDs listed below come
    # from the Proposed sheets only).
    styles.calc_c(ws, 2, 1, _missing_ids_check("SDA"))
    ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=6)
    styles.calc_c(ws, 2, 7, _missing_ids_check("CDA"))
    ws.merge_cells(start_row=2, start_column=7, end_row=2, end_column=12)
    # CDA-vs-SDA land-cover containment (per SDA × land use × HSG).
    styles.calc_c(ws, 2, 13, _cda_land_cover_check())
    styles.cw(ws, 13, 80)
    # One CDA per structural BMP (BMP col AV).
    styles.calc_c(ws, 2, 14, _shared_cda_check())
    styles.cw(ws, 14, 60)
    # Treatment-train routing problems (BMP col CH).
    styles.calc_c(ws, 2, 15, _train_check())
    styles.cw(ws, 15, 60)
    ws.row_dimensions[2].height = 20

    # ── SDA section ──
    styles.hdr(ws, SDA_BANNER_ROW, 1,
               "SDA Summary — Pre vs. Post land cover + SWRv per SDA_ID",
               styles.BH, span=SDA_LAST_COL)
    ws.row_dimensions[SDA_BANNER_ROW].height = 22
    sda_hdrs = [
        "SDA_ID",
        "Pre Imp (SF)", "Pre Comp (SF)", "Pre Nat (SF)",
        "Pre Total Within (SF)",
        "Post Imp (SF)", "Post Comp (SF)", "Post Nat (SF)", "Post BMP (SF)",
        "Post Total Within (SF)",
        "SWRv Required (CF)",
        "Area Match?",
    ]
    for i, h in enumerate(sda_hdrs, 1):
        styles.hdr(ws, SDA_HEADER_ROW, i, h, styles.BS)
    ws.row_dimensions[SDA_HEADER_ROW].height = 36

    for i in range(N_SUMMARY_ROWS):
        r = SDA_FIRST_DATA_ROW + i
        styles.calc_c(ws, r, 1, _distinct_id_formula("SDA_Proposed", SDA_HEADER_ROW, r))
        ws.cell(row=r, column=1).font = styles.fnt(bold=True)
        ws.cell(row=r, column=1).fill = styles.fill(styles.BL)

        # Pre: SDA_Existing cols B/C/D
        imp_pre = (
            _sumifs_sda("Pre", "Impervious Vehicular", r, "SDA_Existing")
            + "+" + _sumifs_sda("Pre", "Impervious Non-Vehicular", r, "SDA_Existing")
        )
        styles.calc_c(ws, r, 2, _guard(r, imp_pre))
        styles.calc_c(ws, r, 3,
            _guard(r, _sumifs_sda("Pre", "Compacted (Open Space)", r, "SDA_Existing")))
        styles.calc_c(ws, r, 4,
            _guard(r, _sumifs_sda("Pre", "Natural (Woods)", r, "SDA_Existing")))
        styles.calc_c(ws, r, 5, _guard(r, f"B{r}+C{r}+D{r}"))

        # Post: SDA_Proposed cols F/G/H/I
        imp_post = (
            _sumifs_sda("Post", "Impervious Vehicular", r, "SDA_Proposed")
            + "+" + _sumifs_sda("Post", "Impervious Non-Vehicular", r, "SDA_Proposed")
        )
        styles.calc_c(ws, r, 6, _guard(r, imp_post))
        styles.calc_c(ws, r, 7,
            _guard(r, _sumifs_sda("Post", "Compacted (Open Space)", r, "SDA_Proposed")))
        styles.calc_c(ws, r, 8,
            _guard(r, _sumifs_sda("Post", "Natural (Woods)", r, "SDA_Proposed")))
        styles.calc_c(ws, r, 9,
            _guard(r, _sumifs_sda("Post", "BMP", r, "SDA_Proposed")))
        styles.calc_c(ws, r, 10, _guard(r, f"F{r}+G{r}+H{r}+I{r}"))

        # SWRv Required (CF) — SUMIFS on SDA_Proposed col I (SWRv Within)
        styles.calc_c(ws, r, 11, _guard(r,
            f"SUMIFS('SDA_Proposed'!$I${INPUT_FIRST_ROW}:$I${INPUT_LAST_ROW},"
            f"'SDA_Proposed'!$A${INPUT_FIRST_ROW}:$A${INPUT_LAST_ROW},A{r})"))

        # Area Match? — Pre vs. Post totals (±1 SF)
        styles.calc_c(ws, r, 12,
            _guard(r, f'IF(ABS(J{r}-E{r})<=1,"OK","⚠ MISMATCH")'))

    # ── CDA section ──
    styles.hdr(ws, CDA_BANNER_ROW, 1,
               "CDA Summary — Max BMP Credit per CDA (DOEE 1.7\" cap)",
               styles.BH, span=CDA_LAST_COL)
    ws.row_dimensions[CDA_BANNER_ROW].height = 22
    cda_hdrs = [
        "CDA_ID", "SDA_ID",
        "Pre Total Within (SF)", "Post Total Within (SF)",
        "Max BMP Credit (CF) — 1.7″ runoff", "Area Match?",
    ]
    for i, h in enumerate(cda_hdrs, 1):
        styles.hdr(ws, CDA_HEADER_ROW, i, h, styles.BS)
    ws.row_dimensions[CDA_HEADER_ROW].height = 36

    for i in range(N_SUMMARY_ROWS):
        r = CDA_FIRST_DATA_ROW + i
        styles.calc_c(ws, r, 1, _distinct_id_formula("CDA_Proposed", CDA_HEADER_ROW, r))
        ws.cell(row=r, column=1).font = styles.fnt(bold=True)
        ws.cell(row=r, column=1).fill = styles.fill(styles.BL)

        # SDA_ID — INDEX/MATCH into CDA_Proposed inputs (col B = SDA_ID)
        styles.calc_c(ws, r, 2, _guard(r,
            f"IFERROR(INDEX('CDA_Proposed'!$B${INPUT_FIRST_ROW}:$B${INPUT_LAST_ROW},"
            f"MATCH(A{r},'CDA_Proposed'!$A${INPUT_FIRST_ROW}:$A${INPUT_LAST_ROW},0)),\"\")"))

        # Pre Total Within — SUMIFS CDA_Existing col E
        styles.calc_c(ws, r, 3, _guard(r,
            f"SUMIFS('CDA_Existing'!$E${INPUT_FIRST_ROW}:$E${INPUT_LAST_ROW},"
            f"'CDA_Existing'!$A${INPUT_FIRST_ROW}:$A${INPUT_LAST_ROW},A{r})"))

        # Post Total Within — SUMIFS CDA_Proposed col E
        styles.calc_c(ws, r, 4, _guard(r,
            f"SUMIFS('CDA_Proposed'!$E${INPUT_FIRST_ROW}:$E${INPUT_LAST_ROW},"
            f"'CDA_Proposed'!$A${INPUT_FIRST_ROW}:$A${INPUT_LAST_ROW},A{r})"))

        # Max BMP Credit — 1.7″ runoff from the CDA land cover, Rv-weighted
        # (official '2. BMP Data' col P). Not D × 1.7/12: natural cover
        # yields no runoff and compacted cover only 0.25.
        styles.calc_c(ws, r, 5, _guard(r, max_bmp_credit_formula(r)))

        # Area Match? — Pre vs. Post totals (±1 SF); IFERROR→"—" if no match
        styles.calc_c(ws, r, 6, _guard(r,
            f'IFERROR(IF(ABS(D{r}-C{r})<=1,"OK","⚠ MISMATCH"),"—")'))

    # Defined names: point SDA_IDs/CDA_IDs at the new summary sections so
    # dropdowns on BMP sheet and anywhere else keep working.
    _redefine(wb, "SDA_IDs",
              f"'Area_Summary'!$A${SDA_FIRST_DATA_ROW}:$A${SDA_LAST_DATA_ROW}")
    _redefine(wb, "CDA_IDs",
              f"'Area_Summary'!$A${CDA_FIRST_DATA_ROW}:$A${CDA_LAST_DATA_ROW}")

    styles.apply_top_divider(ws, SDA_BANNER_ROW, 1, SDA_LAST_COL)
    styles.apply_bottom_divider(ws, SDA_LAST_DATA_ROW, 1, SDA_LAST_COL)
    styles.apply_top_divider(ws, CDA_BANNER_ROW, 1, CDA_LAST_COL)
    styles.apply_bottom_divider(ws, CDA_LAST_DATA_ROW, 1, CDA_LAST_COL)


def _redefine(wb: Workbook, name: str, attr_text: str) -> None:
    """Replace a defined name if present; add if not. Lets sda.py/cda.py
    create the initial name and this builder update the target."""
    if name in wb.defined_names:
        del wb.defined_names[name]
    wb.defined_names[name] = DefinedName(name, attr_text=attr_text)
