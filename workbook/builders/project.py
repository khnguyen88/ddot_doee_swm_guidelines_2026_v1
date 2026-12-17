"""Build the PROJECT sheet — project header + named ranges."""
from openpyxl import Workbook
from openpyxl.comments import Comment
from openpyxl.workbook.defined_name import DefinedName
from openpyxl.worksheet.datavalidation import DataValidation

from workbook import styles


FIELDS = [
    (3,  "Project Name",                   "PROJECT_Name",               None),
    (4,  "Project Number",                 "PROJECT_Number",             None),
    (5,  "Sewer System (DOEE MS4 / CSS)",  "PROJECT_MS4",
     '"Tidal MS4,Non-tidal MS4,CSS w/ GI,CSS w/ tunnels"'),
    (6,  "In AWDZ?",                       "PROJECT_AWDZ",               '"Yes,No"'),
    (7,  "DOEE Plan Review No.",           "PROJECT_DOEEReview",         None),
    (8,  "Total LOD Area (SF)",            "PROJECT_TotalLOD",           None),
    (9,  "Retention Target (in)",          "PROJECT_Rainfall_Retention", None),
    (10, "EISA 438 Depth (in)",            "PROJECT_Rainfall_EISA",      None),
    (11, "Trigger Type",                   "PROJECT_Trigger",            '"MLD,MSI,PROW"'),
    (12, "EISA Section 438 Applies?",      "PROJECT_EISA",               '"Yes,No"'),
]

FIELD_COMMENTS = {
    5:  "DOEE General Retention '1. Site Drainage Areas' D4 list. Tidal and "
        "Non-tidal MS4 turn on DOEE's Minimum Requirements checks "
        "(DOEE_COMPLIANCE G-N): at least 50% of the SWRv retained, and "
        "vehicular access runoff retained or treated in each SDA outside the "
        "PROW. Only Tidal MS4 waives the 2-yr detention check ('3. Detention' "
        "AD7); Non-tidal MS4 and CSS w/ GI or w/ tunnels do not.",
    9:  "1.2\" MLD · 0.8\" MSI · higher for AWDZ. Edit per project.",
    10: "95th percentile storm for DC. Fixed per EISA 438.",
}


def build_project_sheet(wb: Workbook) -> None:
    ws = wb.create_sheet("PROJECT")
    ws.sheet_view.showGridLines = False

    styles.cw(ws, 1, 40)
    styles.cw(ws, 2, 32)

    styles.hdr(ws, 1, 1, "PROJECT — Project Header (enter once)", styles.BH, span=2)
    ws.row_dimensions[1].height = 24

    defaults = {9: 1.2, 10: 1.7}
    for row, label, _name, dv_formula in FIELDS:
        styles.lbl(ws, row, 1, label, styles.GRY, bold=True)
        styles.inp(ws, row, 2, defaults.get(row))
        if row in defaults:
            ws.cell(row=row, column=2).number_format = "0.0"
        if row in FIELD_COMMENTS:
            ws.cell(row=row, column=2).comment = Comment(
                FIELD_COMMENTS[row], "SWM Workbook")
        if dv_formula:
            dv = DataValidation(
                type="list", formula1=dv_formula, allow_blank=True,
                showErrorMessage=True, errorTitle="Invalid entry",
                error="Pick a value from the dropdown list.")
            ws.add_data_validation(dv)
            dv.sqref = f"B{row}"

    for row, _label, name, _dv in FIELDS:
        wb.defined_names.add(DefinedName(name, attr_text=f"'PROJECT'!$B${row}"))
