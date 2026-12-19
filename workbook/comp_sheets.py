"""Excel blanks for the BMP comp sheets app.

    python -m workbook.comp_sheets

writes comp_sheets/blanks/comp-{bioretention,dry-swale,permeable-pavement,green-roof,infiltration}.xlsx.
Each blank is one sheet, 'Comp Sheet'. Inputs are named in_<key>, formula
cells cs_<key>, verdict cells ck_<key>; the keys are the comp-model line keys
(comp_sheets/src/comp-*.mjs), so the app fills a blank by name. Formulas
mirror the template / official DOEE formulas (workbook/builders/bmp.py,
doee.py, eisa_direct.py; SWMP-BMP Calc '3.2 Green Roof', '3.5 Permeable
Pavement', '3.6 Bioretention', '3.8 Infiltration'). Excel 2010 functions only; no sheet protection.
"""
from collections import namedtuple
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Protection
from openpyxl.workbook.defined_name import DefinedName
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.worksheet.properties import PageSetupProperties

from workbook import styles
from workbook.builders.bmp import (
    BIO_KSAT_MSG, BIO_72H_SUMP_MSG, BIO_72H_SV_MSG, BIO_MIN_KSAT, BIO_SUMP_NR, BIO_TD_DAYS,
    SHARED_CDA_MSG, NO_BMP_COVER_MSG,
    GR_SA_MISSING_MSG, GR_D_MISSING_MSG, GR_D_MIN_MSG, GR_ETA1_TEXT_MSG, GR_ETA2_TEXT_MSG,
    GR_CDA_RATIO_MSG, GR_FOOTPRINT_MSG, GR_ETA1_ZERO_MSG, GR_MIN_MEDIA_IN,
    INF_SA_MISSING_MSG, INF_D_MISSING_MSG, INF_KSAT_TEXT_MSG, INF_ETA_MSG, INF_KSAT_MIN_MSG,
    INF_DMAX_MSG, INF_BASIN_POND_MSG, INF_ETA_PCT_MSG, INF_CDA_MSG, INF_FOOTPRINT_MSG,
    INF_MIN_KSAT, INF_TF_DAYS, INF_TD_DAYS, INF_BASIN_MAX_POND_FT, INF_CDA_MAX_SF,
)

PROJECT_ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = PROJECT_ROOT / "comp_sheets" / "blanks"
SHEET = "Comp Sheet"
FILE_NAMES = {
    "bio": "comp-bioretention.xlsx",
    "swale": "comp-dry-swale.xlsx",
    "pp": "comp-permeable-pavement.xlsx",
    "gr": "comp-green-roof.xlsx",
    "inf": "comp-infiltration.xlsx",
}
TITLES = {"bio": "Bioretention", "swale": "Dry Swale", "pp": "Permeable Pavement", "gr": "Green Roof",
          "inf": "Infiltration"}
SUBTYPES = {
    "bio": "Standard,Enhanced,Enhanced w/ Underdrain",
    "swale": "—",
    "pp": "Standard,Enhanced,Underdrained Enhanced",
    "gr": "Extensive,Intensive,Intensive Irrigated",
    "inf": "Trench,Basin",
}
# Rows with no model line (per-end swale freeboard, used by cs_freeboard).
EXCEL_ONLY = {"fbUs", "fbDs"}

# Template _sa_bot: a blank SA_bot means SA_bot = SA_top.
SA_BOT = 'IF(in_saBot="",in_saTop,in_saBot)'

Row = namedtuple("Row", "kind key label units value note check")


def I(key, label, units="", value=None, note=""):          # input
    return Row("in", key, label, units, value, note, None)


def C(key, label, formula, units="", note="", check=None):  # formula (+ verdict)
    return Row("cs", key, label, units, formula, note, check)


def IC(key, label, units="", value=None, note="", check=None):  # input with a verdict
    return Row("in", key, label, units, value, note, check)


def H(title):                                                # section header
    return Row("hdr", None, title, "", None, "", None)


# ── Givens ────────────────────────────────────────────────────────────────
STACK = [
    I("saTop", "Surface area, top  SA_top", "sf", note="BMP col N"),
    I("saBot", "Surface area, bottom  SA_bot", "sf", note="BMP col O; blank on the template → SA_top"),
    I("dTopsoil", "Topsoil / mulch depth  d_topsoil", "ft", note="BMP col Q"),
    I("dMedia", "Filter media depth  d_media", "ft", note="BMP col R"),
    I("nMedia", "Media porosity  η_media", "", 0.25, "PARAMS_BMP (typically 0.25)"),
    I("dChoker", "Choker course depth  d_choker", "ft", note="BMP col T"),
    I("dGravel", "Gravel layer depth  d_gravel", "ft", note="BMP col U"),
    I("nGravel", "Gravel porosity  η_gravel", "", 0.40, "PARAMS_BMP (typically 0.40)"),
    I("underdrain", "Underdrain  UD", "Y/N", "N", "BMP col V"),
    I("udDiameter", "Underdrain diameter  Ø_UD", "in", note="BMP col W"),
    I("udHeadspace", "Gravel above the underdrain  h_UD", "ft", note="BMP col X"),
    I("dPond", "Ponding depth  d_pond", "ft", note="BMP col AA; official range 0.25–1.5 ft"),
]
GIVENS = {
    "bio": STACK + [
        I("ksat", "Infiltration rate  Ksat", "ft/d", note="BMP col AB; must exceed 0.1 ft/d"),
        I("retMult", "Retention multiplier  f_Rv", "", 1.0, "PARAMS_BMP (Standard 0.6, Enhanced 1.0)"),
        I("topElev", "Bioretention surface elevation", "ft", note="BMP col AW"),
        I("head15", "15-yr head over the overflow", "ft", note="BMP col AY"),
        I("sidewalkElev", "Lowest adjacent sidewalk", "ft", note="BMP col AZ"),
        I("curbCutElev", "Lowest curb-cut", "ft", note="BMP col BA"),
        I("cleanouts", "Observation wells / cleanouts", "ea", note="BMP col BE"),
    ],
    "swale": STACK + [
        I("retMult", "Retention multiplier  f_Rv", "", 0.6, "PARAMS_BMP (Dry Swale 0.6)"),
        I("method", "Swale Method", "", "DOEE", "BMP col CA: DOEE (Eq. 3.23) or Actual (check-dam wedge)"),
        I("length", "Swale length  L_s", "ft", note="BMP col BF"),
        I("width", "Swale bottom width  w_s", "ft", note="BMP col BG"),
        I("sideSlope", "Side slope  z", "H:V", note="BMP col BH"),
        I("invUs", "Invert, upstream", "ft", note="BMP col BQ"),
        I("invDs", "Invert, downstream", "ft", note="BMP col BR"),
        I("hCd", "Check-dam height  H_cd", "ft", note="BMP col BU; must equal d_pond"),
        I("xCd", "Check-dam spacing  X_cd", "ft", note="BMP col BV"),
        I("topBankUs", "Top of bank, upstream", "ft", note="BMP col BI"),
        I("topBankDs", "Top of bank, downstream", "ft", note="BMP col BJ"),
        I("topUs", "Top of grade, upstream", "ft", note="BMP col BK"),
        I("topDs", "Top of grade, downstream", "ft", note="BMP col BL"),
        I("curbCutUs", "Curb-cut, upstream", "ft", note="BMP col BM"),
        I("curbCutDs", "Curb-cut, downstream", "ft", note="BMP col BN"),
        I("sidewalkUs", "Sidewalk, upstream", "ft", note="BMP col BO"),
        I("sidewalkDs", "Sidewalk, downstream", "ft", note="BMP col BP"),
        I("head15", "15-yr head over the check dam", "ft", note="BMP col BT"),
        I("cleanouts", "Observation wells / cleanouts", "ea", note="BMP col BW"),
    ],
    "pp": [
        I("ap", "Permeable pavement surface area  Ap", "sf", note="Total permeable pavement surface area"),
        I("dp", "Reservoir layer depth  dp", "ft", note="Includes the sump for underdrained Enhanced designs"),
        I("dSump", "Infiltration sump depth  d_sump", "ft", note="Underdrained Enhanced only"),
        I("nr", "Reservoir porosity  η_r", "", 0.4, "0.4 for No. 57 stone"),
        I("ksat", "Infiltration rate  Ksat", "ft/d", note="Field-verified. With impermeable liners, enter 0."),
        I("tf", "Fill time  t_f", "d", 0.083, "Assume 0.083 days (2 hours)"),
        I("retMult", "Retention multiplier  f_Rv", "", 1.0, "PARAMS_BMP; not used for Standard (Rv = 5 × Ap / 100)"),
    ],
    "gr": [
        I("sa", "Green roof area  SA", "sf", note="BMP col CI (official '3.2' C29)"),
        I("d", "Media depth  d", "in", note="BMP col CJ (official C30); at least 3 in"),
        I("eta1", "Media maximum water retention  ŋ1", "", 0.1, "BMP col CK; DOEE baseline default 0.10 (official C31)"),
        I("dl", "Drainage layer depth  DL", "in", note="BMP col CL (official C32); blank = 0"),
        I("eta2", "Drainage layer maximum water retention  ŋ2", "", 0, "BMP col CM; DOEE baseline default 0.0 (official C33)"),
        I("retMult", "Retention multiplier  f_Rv", "", 1.0, "PARAMS_BMP2 (official '3.2' C36: Rv = Sv)"),
    ],
    "inf": [
        I("sa", "Infiltration area  SA", "sf", note="BMP col CR (official '3.8' C40)"),
        I("d", "Depth  d", "ft", note="BMP col CS (official C42)"),
        I("etaR", "Stone reservoir porosity  η_r", "", 0.4, "BMP col CU / PARAMS_BMP2 (official C41, typically 0.40); not used by a basin"),
        I("ksat", "Infiltration rate  Ksat", "ft/d", note="BMP col CT (field-measured) or the HSG default; must exceed 0.1 ft/d"),
        I("tf", "Fill time  t_f", "d", INF_TF_DAYS, "Official C44: 0.083 days (2 hours)"),
        I("td", "Maximum drawdown time  t_d", "d", INF_TD_DAYS, "Official C45: 72 hours"),
        I("retMult", "Retention multiplier  f_Rv", "", 1.0, "PARAMS_BMP2 (official '3.8' C50: Rv = Sv)"),
    ],
}

# ── Retention ─────────────────────────────────────────────────────────────
MEDIA = [
    C("saAvg", "Average surface area  SA_avg", f"(in_saTop+{SA_BOT})/2", "sf", "Template col P"),
    C("svMedia", "Media and gravel storage",
      f"{SA_BOT}*((in_dTopsoil+in_dMedia)*in_nMedia+(in_dChoker+in_dGravel)*in_nGravel)", "cf",
      "Template col AC without the ponding term"),
    C("svPond", "Ponding storage, SA_avg × d_pond", "cs_saAvg*in_dPond", "cf"),
]
RV_STRUCT = C("rvStruct", "Retention value  Rv = Sv × f_Rv", "cs_sv*in_retMult", "cf")
D_SUMP = C("dSump", "Gravel below the underdrain  d_sump",
           'IF(in_underdrain="Y",MAX(0,in_dGravel-in_udHeadspace-in_udDiameter/12),in_dGravel)', "ft",
           "Template col Y")
STORAGE = {
    "bio": MEDIA + [
        C("sv", "Storage volume  Sv (DOEE Eq. 3.5)", "cs_svMedia+cs_svPond", "cf"),
        RV_STRUCT, D_SUMP,
    ],
    "swale": MEDIA + [
        C("svDoee", "Storage volume, DOEE Eq. 3.23", "cs_svMedia+cs_svPond", "cf"),
        C("slope", "Longitudinal slope  S", 'IF(OR(in_length="",in_invUs="",in_invDs=""),"",(in_invUs-in_invDs)/in_length)', "ft/ft", "Template col BX"),
        C("nCd", "Number of check dams  N_cd", 'IF(OR(in_length="",in_xCd="",in_xCd=0),"",FLOOR(in_length/in_xCd,1))', "ea", "Template col BY"),
        C("fullBase", "Full wedge length  H/S", 'IF(OR(cs_slope="",in_hCd=""),"",IF(cs_slope<=0,"",in_hCd/cs_slope))', "ft"),
        C("wedge", "Ponding storage, check-dam wedge",
          'IF(OR(cs_nCd="",cs_slope="",in_hCd="",in_xCd="",in_width=""),"",IF(cs_slope<=0,"",'
          'cs_nCd*in_width*IF(in_xCd>=in_hCd/cs_slope,in_hCd^2/(2*cs_slope),in_xCd*(in_hCd-cs_slope*in_xCd/2))))',
          "cf", "Template col CC; geometric refinement, used only when Method = Actual"),
        C("sv", "Storage volume  Sv (follows Swale Method)",
          'cs_svMedia+IF(AND(in_method="Actual",ISNUMBER(cs_wedge)),cs_wedge,cs_svPond)', "cf",
          "Template col AO. Actual: confirm acceptance with the DOEE reviewer"),
        RV_STRUCT, D_SUMP,
    ],
    "pp": [
        C("sv", "Storage volume  Sv (DOEE Eq. 3.4)", "in_ap*(in_dp*in_nr+in_ksat*in_tf)", "cf"),
        C("rvStruct", "Retention value  Rv",
          'IF(in_subType="Standard",5*in_ap/100,'
          'IF(in_subType="Underdrained Enhanced",in_ap*(in_dSump*in_nr+in_ksat*in_tf)+5*in_ap/100,'
          'cs_sv*in_retMult))', "cf",
          "Template col AQ; Standard and Underdrained Enhanced: official '3.5 Permeable Pavement' C67"),
    ],
    "gr": [
        C("fIrr", "Irrigation factor  f_irr", 'IF(in_subType="Intensive Irrigated",0.5,1)', "",
          "Official '3.2' C34 / C35: × 0.5 when irrigated"),
        C("sv", "Storage volume  Sv (DOEE Eq. 3.1)", "in_sa*((in_d*in_eta1)+(in_dl*in_eta2))/12*cs_fIrr", "cf",
          "Official '3.2 Green Roof' C35 (template col CN)"),
        RV_STRUCT,
    ],
    "inf": [
        C("sv", "Storage volume  Sv (DOEE Eq. 3.12 Trench / 3.16 Basin)",
          'IF(in_subType="Basin",in_sa*(in_d+in_ksat*in_tf),in_sa*(in_etaR*in_d+in_ksat*in_tf))', "cf",
          "Official '3.8 Infiltration' C49 (template col CW)"),
        RV_STRUCT,
    ],
}
TRAIN = [
    I("treeRv", "Tree credit on this row", "cf", 0, "BMP col AN; not capped by R"),
    I("aNatural", "CDA Natural (Woods)", "sf", 0), I("rvNatural", "Rv coefficient, Natural", "", 0, "PARAMS_Rv"),
    I("aCompacted", "CDA Compacted (Open Space)", "sf", 0), I("rvCompacted", "Rv coefficient, Compacted", "", 0.25, "PARAMS_Rv"),
    I("aImpVeh", "CDA Impervious Vehicular", "sf", 0), I("rvImpVeh", "Rv coefficient, Imp. Vehicular", "", 0.95, "PARAMS_Rv"),
    I("aImpNonVeh", "CDA Impervious Non-Vehicular", "sf", 0), I("rvImpNonVeh", "Rv coefficient, Imp. Non-Vehicular", "", 0.95, "PARAMS_Rv"),
    I("aBmp", "CDA BMP", "sf", 0), I("rvBmp", "Rv coefficient, BMP", "", 0.95, "PARAMS_Rv"),
    I("capApplies", "Cap applies (CDA or routed volume)", "Y/N", "Y"),
    C("P", "Max BMP credit from own CDA  P",
      "1.7/12*(in_rvNatural*in_aNatural+in_rvCompacted*in_aCompacted+in_rvImpVeh*in_aImpVeh"
      "+in_rvImpNonVeh*in_aImpNonVeh+in_rvBmp*in_aBmp)", "cf",
      "Official General Retention '2. BMP Data' col P"),
    I("qUpstream", "Volume routed in from upstream  Q", "cf", 0, "Σ U of the upstream BMPs"),
    I("upstreamBmps", "Upstream BMPs", "", "—"),
    C("R", "Max volume to this BMP  R = P + Q", 'IF(in_capApplies="N","",cs_P+in_qUpstream)', "cf"),
    C("rvApplied", "Retention credit applied", 'IF(in_capApplies="N",0,MIN(cs_rvStruct,cs_R))+in_treeRv', "cf",
      "MIN(Rv, R) + trees (template col AS); no CDA and nothing routed in: R = 0"),
    C("remaining", "Volume passed downstream  U", 'IF(in_capApplies="N","",MAX(cs_R-cs_rvStruct,0))', "cf"),
    I("downstream", "Downstream BMP", "", "—", "Template col CD"),
    I("trainCheck", "Train Check", "", "—", "Template col CH"),
]

# ── Checks ────────────────────────────────────────────────────────────────
def _verdict(cond_ok, bad="NG"):
    return f'IF({cond_ok},"OK","{bad}")'


AV_VERDICT = ('IF(OR(cs_av="—",cs_av="Select Sub-type"),"N/A",'
              'IF(cs_av="✓","OK",IF(LEFT(cs_av,1)="✗","NG","WARN")))')
FOOTPRINT = [
    IC("sharedCda", "CDA shared with another BMP", "Y/N", "N", "One CDA per structural BMP",
       'IF(in_sharedCda="Y","WARN","OK")'),
    IC("footprintArea", "CDA \"BMP\" land cover", "sf", None, "Should equal SA_top (±1 sf)",
       'IF(OR(in_footprintArea=0,ABS(in_footprintArea-in_saTop)>1),"WARN","OK")'),
    I("minCleanouts", "Minimum cleanouts", "ea", 1, "PARAMS_BMPSizingRules"),
    C("chkCleanouts", "Observation wells / cleanouts", "in_cleanouts", "ea",
      check=_verdict("in_cleanouts>=in_minCleanouts", "WARN")),
]


def _stack_checks(sa_min, sa_max, min_media, min_gravel):
    return [
        I("daSf", "CDA area (CDA_Proposed total)", "sf"),
        I("saCdaMin", "SA:CDA minimum", "", sa_min, "PARAMS_BMPSizingRules"),
        I("saCdaMax", "SA:CDA maximum", "", sa_max, "PARAMS_BMPSizingRules"),
        C("saCda", "SA:CDA = SA_top / A_CDA", "IF(in_daSf>0,in_saTop/in_daSf,0)", "",
          "Template col AU", _verdict("AND(cs_saCda>=in_saCdaMin,cs_saCda<=in_saCdaMax)")),
        I("minMedia", "Minimum media depth", "ft", min_media, "PARAMS_BMPSizingRules"),
        C("chkMedia", "Media depth ≥ minimum", "in_dMedia", "ft", check=_verdict("in_dMedia>=in_minMedia")),
        I("minGravel", "Minimum gravel depth", "ft", min_gravel, "PARAMS_BMPSizingRules"),
        C("chkGravel", "Gravel depth ≥ minimum", "in_dGravel", "ft", check=_verdict("in_dGravel>=in_minGravel")),
    ]


def _cascade(rules, last="✓"):
    """Nested IF from [(condition, message), …]; Excel 2010, no IFS."""
    out = f'"{last}"'
    for cond, msg in reversed(rules):
        out = f'IF({cond},"{msg}",{out})'
    return out


NO_CDA_MSG = "⚠ No CDA: no retention credit"
CDA_NOT_LISTED_MSG = "⚠ CDA not listed on Area_Summary: no retention credit"


def _no_cda(cascade):
    """Template AV checks a structural BMP with no CDA (CF = "") first."""
    return f'IF(in_capApplies="N",IF(in_cdaId="","{NO_CDA_MSG}","{CDA_NOT_LISTED_MSG}"),{cascade})'


def _needs_subtype(cascade):
    """The template's AV looks the rules up by sub-type; with none it has no rule."""
    return f'IF(in_subType="","Select Sub-type",{cascade})'


ENH = 'OR(in_subType="Enhanced",in_subType="Enhanced w/ Underdrain")'
FOOTPRINT_RULES = [
    ('in_sharedCda="Y"', SHARED_CDA_MSG),
    ("in_footprintArea=0", "⚠ No BMP land cover in CDA"),
    ("ABS(in_footprintArea-in_saTop)>1", "⚠ CDA BMP area ≠ SA top"),
]
BIO_AV = _cascade([
    ("cs_saCda<in_saCdaMin", "✗ SA:CDA below min"),
    ("cs_saCda>in_saCdaMax", "✗ SA:CDA above max"),
    ("in_dPond<in_minPond", "✗ d_pond < min"),
    ("in_dMedia<in_minMedia", "✗ d_media < min"),
    ("in_dGravel<in_minGravel", "✗ d_gravel < min"),
    (f"AND({ENH},in_ksat<in_ksatMin)", BIO_KSAT_MSG),
    (f'AND(in_subType="Enhanced",cs_sv>{SA_BOT}*in_ksat*in_td72)', BIO_72H_SV_MSG),
    ('AND(in_subType="Enhanced w/ Underdrain",cs_dSump>in_ksat*in_td72/in_nrSump)', BIO_72H_SUMP_MSG),
    ("AND(ISNUMBER(cs_freeboard),cs_freeboard<in_minFb)", "✗ Freeboard < 3 in"),
    *FOOTPRINT_RULES,
    ("NOT(ISNUMBER(cs_freeboard))", "⚠ Freeboard not checked"),
    ("in_cleanouts<in_minCleanouts", "⚠ No cleanout/obs well"),
])
SWALE_AV = _cascade([
    ("cs_saCda<in_saCdaMin", "✗ SA:CDA below min"),
    ("cs_saCda>in_saCdaMax", "✗ SA:CDA above max"),
    ("ABS(in_hCd-in_dPond)>0.01", "✗ H_cd ≠ d_pond"),
    ("in_dMedia<in_minMedia", "✗ d_media < min"),
    ("in_dGravel<in_minGravel", "✗ d_gravel < min"),
    ("AND(ISNUMBER(cs_freeboard),cs_freeboard<in_minFb)", "✗ Freeboard < 3 in"),
    *FOOTPRINT_RULES,
    ("NOT(ISNUMBER(cs_freeboard))", "⚠ Freeboard not checked"),
    ("in_cleanouts<in_minCleanouts", "⚠ No cleanout/obs well"),
    ('AND(in_method="Actual",ISNUMBER(cs_slope),cs_slope<=0)', "⚠ Invert DS ≥ US (no wedge)"),
    # Template quirk kept: a blank slope ("") > max is TRUE in Excel.
    ("cs_slope>in_maxSlope", "⚠ Slope > max"),
])
# Newer BMP types (template Type Checks): the first ✗ rule (CY), the shared
# CDA, then the first ⚠ rule (CZ), else "—" (workbook/builders/bmp.py).
TYPE_AV_VERDICT = 'IF(cs_av="—","OK",IF(LEFT(cs_av,1)="✗","NG","WARN"))'
GR_AV = _cascade([
    ("NOT(ISNUMBER(in_sa))", GR_SA_MISSING_MSG),
    ("NOT(ISNUMBER(in_d))", GR_D_MISSING_MSG),
    ("AND(ISNUMBER(in_d),in_d<in_minD)", GR_D_MIN_MSG),
    ('AND(in_eta1<>"",NOT(ISNUMBER(in_eta1)))', GR_ETA1_TEXT_MSG),
    ('AND(in_eta2<>"",NOT(ISNUMBER(in_eta2)))', GR_ETA2_TEXT_MSG),
    ('in_sharedCda="Y"', SHARED_CDA_MSG),
    ("AND(ISNUMBER(in_sa),in_aImpCda>in_sa)", GR_CDA_RATIO_MSG),
    ("in_footprintArea=0", NO_BMP_COVER_MSG),
    ("AND(ISNUMBER(in_sa),ABS(in_footprintArea-in_sa)>1)", GR_FOOTPRINT_MSG),
    ("AND(OR(ISNUMBER(in_eta1),ISBLANK(in_eta1)),N(in_eta1)<=0)", GR_ETA1_ZERO_MSG),
], last="—")


INF_AV = _cascade([
    ("NOT(ISNUMBER(in_sa))", INF_SA_MISSING_MSG),
    ("NOT(ISNUMBER(in_d))", INF_D_MISSING_MSG),
    ('AND(in_ksat<>"",NOT(ISNUMBER(in_ksat)))', INF_KSAT_TEXT_MSG),
    ('AND(in_subType="Trench",NOT(N(in_etaR)>0))', INF_ETA_MSG),
    ("AND(OR(ISNUMBER(in_ksat),ISBLANK(in_ksat)),N(in_ksat)<in_ksatMin)", INF_KSAT_MIN_MSG),
    ("AND(ISNUMBER(in_d),ISNUMBER(cs_dmax),in_d>cs_dmax)", INF_DMAX_MSG),
    ('in_sharedCda="Y"', SHARED_CDA_MSG),
    ('AND(in_subType="Basin",ISNUMBER(in_d),in_d>in_maxPond)', INF_BASIN_POND_MSG),
    ('AND(in_subType="Trench",N(in_etaR)>1)', INF_ETA_PCT_MSG),
    ("in_daSf>=in_maxCdaSf", INF_CDA_MSG),
    ("in_footprintArea=0", NO_BMP_COVER_MSG),
    ("AND(ISNUMBER(in_sa),ABS(in_footprintArea-in_sa)>1)", INF_FOOTPRINT_MSG),
], last="—")


def _type_footprint(sa):
    return [
        IC("sharedCda", "CDA shared with another BMP", "Y/N", "N", "One CDA per structural BMP",
           'IF(in_sharedCda="Y","WARN","OK")'),
        IC("footprintArea", "CDA \"BMP\" land cover", "sf", None, f"Should equal {sa} (±1 sf)",
           f'IF(OR(in_footprintArea=0,AND(ISNUMBER(in_{sa.lower()}),ABS(in_footprintArea-in_{sa.lower()})>1)),"WARN","OK")'),
    ]


PP_AV = _cascade([
    ("AND(ISNUMBER(cs_td),cs_td>in_maxTd)", "✗ Drawdown > 2 d"),
    ("in_dp<in_minGravel", "✗ d_gravel < 1 ft"),
    ('in_sharedCda="Y"', SHARED_CDA_MSG),
])


def _pond_range(sheet):
    """Official ponding note (0.25–1.5 ft): '3.6 Bioretention', '3.9 O-2 Dry Swale' E36."""
    return C("chkPondRange", "Ponding depth, official 0.25–1.5 ft", "in_dPond", "ft",
             f"{sheet} note; not in the template Sizing Check",
             _verdict("AND(in_dPond>=0.25,in_dPond<=1.5)", "WARN"))


def _end_fb(end):
    tops = [f"in_topBank{end}", f"in_top{end}", f"in_curbCut{end}", f"in_sidewalk{end}"]
    blank = "AND(" + ",".join(f'{t}=""' for t in tops) + ")"
    mins = ",".join(f'IF({t}="",9E9,{t})' for t in tops)
    return (f'IF(OR(in_inv{end}="",{blank}),"",'
            f'MIN({mins})-(in_inv{end}+in_hCd+in_head15))')


CHECKS = {
    "bio": _stack_checks(0.03, 0.10, 2.0, 1.0) + [
        I("minPond", "Minimum ponding depth", "ft", 0.5, "PARAMS_BMPSizingRules"),
        C("chkPond", "Ponding depth ≥ minimum (template)", "in_dPond", "ft", check=_verdict("in_dPond>=in_minPond")),
        _pond_range("'3.6 Bioretention'"),
        I("ksatMin", "Minimum Ksat", "ft/d", BIO_MIN_KSAT, "'3.6 Bioretention' E68"),
        C("chkKsat", "Ksat ≥ 0.1 ft/d (Enhanced designs)", "in_ksat", "ft/d",
          check=f'IF({ENH},IF(in_ksat>=in_ksatMin,"OK","NG"),"N/A")'),
        I("td72", "Drawdown time  t_d", "d", BIO_TD_DAYS, "'3.6 Bioretention' C69"),
        I("nrSump", "Sump porosity  η_r", "", BIO_SUMP_NR, "'3.6 Bioretention' C70"),
        C("svInf", "Sv_infiltrate = SA_bot × Ksat × t_d", f"{SA_BOT}*in_ksat*in_td72", "cf", "Official C72"),
        C("dSumpMax", "d_sump,max = Ksat × t_d / η_r",
          'IF(in_subType="Enhanced w/ Underdrain",in_ksat*in_td72/in_nrSump,"N/A")', "ft", "Official C71"),
        C("chk72h", "72-hour drawdown (official C73)",
          'IF(in_subType="Enhanced w/ Underdrain",IF(cs_dSump<=cs_dSumpMax,"Drains within 72 hours","Exceeds 72 hours"),'
          'IF(in_subType="Enhanced",IF(cs_sv<=cs_svInf,"Drains within 72 hours","Exceeds 72 hours"),"N/A"))', "",
          check='IF(cs_chk72h="N/A","N/A",IF(cs_chk72h="Drains within 72 hours","OK","NG"))'),
        I("minFb", "Minimum freeboard", "ft", 0.25, "DDOT §33.14.5.5: 3 in"),
        C("freeboard", "Freeboard = MIN(sidewalk, curb-cut) − (surface + d_pond + h_15)",
          'IF(OR(in_topElev="",AND(in_sidewalkElev="",in_curbCutElev="")),"",'
          'MIN(IF(in_sidewalkElev="",9E9,in_sidewalkElev),IF(in_curbCutElev="",9E9,in_curbCutElev))'
          '-(in_topElev+in_dPond+in_head15))', "ft", "Template col BD",
          'IF(cs_freeboard="","WARN",IF(cs_freeboard>=in_minFb,"OK","NG"))'),
    ] + FOOTPRINT + [
        C("av", "Template Sizing Check (BMP col AV)", _no_cda(_needs_subtype(BIO_AV)), "",
          "First failing rule; ✓ when none fails", AV_VERDICT),
    ],
    "swale": _stack_checks(0.03, 0.10, 1.5, 1.0) + [
        C("chkHcd", "Check-dam height = ponding depth", "in_hCd", "ft", check=_verdict("ABS(in_hCd-in_dPond)<=0.01")),
        _pond_range("'3.9 O-2 Dry Swale' E36"),
        I("minFb", "Minimum freeboard", "ft", 0.25, "DDOT §33.14.5.5: 3 in"),
        C("fbUs", "Freeboard, upstream end", _end_fb("Us"), "ft"),
        C("fbDs", "Freeboard, downstream end", _end_fb("Ds"), "ft"),
        C("freeboard", "Freeboard (lower end)",
          'IF(in_hCd="","",IF(AND(cs_fbUs="",cs_fbDs=""),"",MIN(IF(cs_fbUs="",9E9,cs_fbUs),IF(cs_fbDs="",9E9,cs_fbDs))))',
          "ft", "Template col BZ", 'IF(cs_freeboard="","WARN",IF(cs_freeboard>=in_minFb,"OK","NG"))'),
    ] + FOOTPRINT + [
        C("chkWedgeInvert", "Wedge needs a falling invert", "cs_slope", "ft/ft",
          check='IF(in_method<>"Actual","N/A",IF(AND(ISNUMBER(cs_slope),cs_slope<=0),"WARN","OK"))'),
        I("maxSlope", "Maximum slope", "ft/ft", 0.04, "PARAMS_BMPSizingRules"),
        C("chkSlope", "Longitudinal slope ≤ maximum", "cs_slope", "ft/ft",
          "Blank slope: the template reports ⚠ Slope > max",
          'IF(AND(ISNUMBER(cs_slope),cs_slope<=in_maxSlope),"OK","WARN")'),
        C("av", "Template Sizing Check (BMP col AV)", _no_cda(SWALE_AV), "", "First failing rule; ✓ when none fails", AV_VERDICT),
    ],
    "pp": [
        C("td", "Drawdown time  t_d = d × η_r / Ksat",
          'IF(OR(in_ksat=0,in_subType="Standard"),"",IF(in_subType="Underdrained Enhanced",in_dSump,in_dp)*in_nr/in_ksat)', "d",
          "DOEE Eq. 3.3 (template col L); Standard: not applicable (official C63/C64)"),
        I("maxTd", "Maximum drawdown time", "d", 2, "Within 2 days"),
        C("chkTd", "Drawdown within 2 days",
          'IF(cs_td="","N/A",IF(cs_td<=in_maxTd,"Within time","Not within time"))', "",
          check='IF(cs_td="","N/A",IF(cs_td<=in_maxTd,"OK","NG"))'),
        I("minGravel", "Minimum reservoir depth", "ft", 1.0, "PARAMS_BMPSizingRules"),
        C("chkReservoir", "Reservoir depth ≥ minimum", "in_dp", "ft", check=_verdict("in_dp>=in_minGravel")),
        IC("sharedCda", "CDA shared with another BMP", "Y/N", "N", "One CDA per structural BMP",
           'IF(in_sharedCda="Y","WARN","OK")'),
        C("av", "Template Sizing Check (BMP col AV)", _no_cda(_needs_subtype(PP_AV)), "",
          "First failing rule; ✓ when none fails", AV_VERDICT),
    ],
    "gr": [
        C("chkSa", "Green roof area entered  SA", "in_sa", "sf", check='IF(ISNUMBER(in_sa),"OK","NG")'),
        I("minD", "Minimum media depth", "in", GR_MIN_MEDIA_IN, "Official '3.2' E30 / Eq. 3.1"),
        C("chkD", "Media depth ≥ minimum", "in_d", "in", check='IF(AND(ISNUMBER(in_d),in_d>=in_minD),"OK","NG")'),
        C("chkEta1", "Media maximum water retention ŋ1 > 0", "in_eta1", "",
          "DOEE baseline is 0.10 (official C31)", 'IF(N(in_eta1)<=0,"WARN","OK")'),
        I("aImpCda", "CDA impervious cover  A_imp", "sf", 0, "CDA_Proposed Impervious Vehicular + Non-Vehicular"),
        C("chkCdaRatio", "Impervious CDA ≤ roof area (1:1, Guidebook §3.2.1)", "in_aImpCda", "sf",
          "Warning only: the Max BMP Credit is not reduced",
          'IF(AND(ISNUMBER(in_sa),in_aImpCda>in_sa),"WARN","OK")'),
    ] + _type_footprint("SA") + [
        C("av", "Template Sizing Check (BMP col AV)", _no_cda(GR_AV), "",
          "First failing rule (Type Checks CY, shared CDA, CZ); — when none fails", TYPE_AV_VERDICT),
    ],
    "inf": [
        C("chkSa", "Infiltration area entered  SA", "in_sa", "sf", check='IF(ISNUMBER(in_sa),"OK","NG")'),
        C("chkD", "Depth entered  d", "in_d", "ft", check='IF(ISNUMBER(in_d),"OK","NG")'),
        I("ksatMin", "Minimum Ksat", "ft/d", INF_MIN_KSAT, "Official '3.8' E43: must exceed 0.1 ft/day"),
        C("chkKsat", "Ksat ≥ 0.1 ft/d", "N(in_ksat)", "ft/d", check='IF(N(in_ksat)>=in_ksatMin,"OK","NG")'),
        C("chkEta", "Trench stone porosity η_r > 0", 'IF(in_subType="Trench",N(in_etaR),"N/A")', "",
          check='IF(in_subType<>"Trench","N/A",IF(N(in_etaR)>0,"OK","NG"))'),
        C("chkEtaPct", "Trench stone porosity η_r ≤ 1 (a decimal)", 'IF(in_subType="Trench",N(in_etaR),"N/A")', "",
          check='IF(in_subType<>"Trench","N/A",IF(N(in_etaR)>1,"WARN","OK"))'),
        C("dmax", "Maximum depth  d_max = Ksat × t_d (/ η_r for a trench)",
          'IF(in_subType="Basin",in_ksat*in_td,IF(N(in_etaR)=0,"",in_ksat*in_td/in_etaR))', "ft",
          "DOEE Eq. 3.11 Trench / 3.15 Basin; official C47"),
        C("chkDmax", "Depth within the 72-hour maximum (official C48)",
          'IF(OR(NOT(ISNUMBER(cs_dmax)),NOT(ISNUMBER(in_d))),"N/A",IF(in_d<=cs_dmax,"Within range","Out of Range"))', "",
          check='IF(OR(NOT(ISNUMBER(cs_dmax)),NOT(ISNUMBER(in_d))),"N/A",IF(in_d<=cs_dmax,"OK","NG"))'),
        I("maxPond", "Maximum basin ponding depth", "ft", INF_BASIN_MAX_POND_FT, "Guidebook §3.8.4: 24 in"),
        C("chkBasinPond", "Basin ponding depth ≤ maximum", 'IF(in_subType="Basin",N(in_d),"N/A")', "ft",
          check='IF(in_subType<>"Basin","N/A",IF(AND(ISNUMBER(in_d),in_d>in_maxPond),"WARN","OK"))'),
        I("daSf", "CDA area (CDA_Proposed total)", "sf", 0),
        I("maxCdaSf", "CDA area limit", "sf", INF_CDA_MAX_SF, "Guidebook §3.8.1: under 2 ac"),
        C("chkCda", "CDA area < 2 ac", "in_daSf", "sf", check='IF(in_daSf>=in_maxCdaSf,"WARN","OK")'),
    ] + _type_footprint("SA") + [
        C("av", "Template Sizing Check (BMP col AV)", _no_cda(INF_AV), "",
          "First failing rule (Type Checks CY, shared CDA, CZ); — when none fails", TYPE_AV_VERDICT),
    ],
}


# ── Detention (template DOEE_DETENTION_BMP) ───────────────────────────────
def _storm(n, p):
    return [
        I(p, f"{n}-yr rainfall  P_{n}", "in", {"2": 3.14, "15": 5.23}[n], "PARAMS detention depth"),
        C(f"q{n}Pre", f"{n}-yr runoff, existing",
          f'IF({"in_" + p}>0.2*cs_sPre,({"in_" + p}-0.2*cs_sPre)^2/({"in_" + p}+0.8*cs_sPre),0)', "in"),
        C(f"q{n}Post", f"{n}-yr runoff, proposed",
          f'IF({"in_" + p}>0.2*cs_sPost,({"in_" + p}-0.2*cs_sPost)^2/({"in_" + p}+0.8*cs_sPost),0)', "in"),
        C(f"q{n}Adj", f"{n}-yr runoff after BMP storage  AdjQ",
          f'IF(ISNUMBER(cs_q{n}Post),IF(in_daDet>0,MAX(0,cs_q{n}Post-in_svCda*12/in_daDet),cs_q{n}Post),"—")',
          "in"),
        C(f"cn{n}Adj", f"{n}-yr adjusted CN",
          f'IF(ISNUMBER(cs_q{n}Adj),IF(OR(cs_q{n}Adj<=0,{"in_" + p}<=0),0,1000/(5*({"in_" + p}+2*cs_q{n}Adj'
          f'-SQRT(cs_q{n}Adj*(4*cs_q{n}Adj+5*{"in_" + p})))+10)),"—")', ""),
        # ISNUMBER first: a BMP with no CDA leaves the inputs blank, AdjCN is
        # "—", and Excel ranks text above numbers ("—" > 70 is TRUE).
        # 2-yr: a Tidal MS4 site needs no 2-yr detention (official General
        # Retention '3. Detention' AD7); the 15-yr check has no exemption.
        C(f"det{n}", f"{n}-yr detention required",
          'IF(in_ms4="Tidal MS4","No",IF(ISNUMBER(cs_cn2Adj),IF(cs_cn2Adj>70,"Yes","No"),"—"))'
          if n == "2" else
          'IF(AND(ISNUMBER(cs_cn15Adj),ISNUMBER(in_cnPre)),IF(cs_cn15Adj>in_cnPre,"Yes","No"),"—")', "",
          "Yes if AdjCN > 70; No for a Tidal MS4 site" if n == "2" else "Yes if AdjCN > CN_pre"),
    ]


DETENTION = [
    I("cnPre", "Curve number, existing  CN_pre"),
    I("cnPost", "Curve number, proposed  CN_post"),
    I("daDet", "CDA area, proposed  DA", "sf"),
    I("svCda", "BMP storage in the CDA  Sv_CDA", "cf", note="Σ Sv of every BMP on the CDA"),
    I("ms4", "Sewer system (DOEE)", "", note="PROJECT Sewer System; Tidal MS4 waives the 2-yr check"),
    C("sPre", "S_pre = 1000 / CN_pre − 10", 'IF(in_cnPre>0,1000/in_cnPre-10,"")', "in"),
    C("sPost", "S_post = 1000 / CN_post − 10", 'IF(in_cnPost>0,1000/in_cnPost-10,"")', "in"),
] + _storm("2", "p2") + _storm("15", "p15")

# ── EISA 438 ──────────────────────────────────────────────────────────────
EISA_TAIL = [
    I("eisaSiteTotal", "Volume infiltrated in all BMPs", "cf", note="EISA_Direct / EISA_TR55"),
    C("eisaShare", "Share of the site EISA credit", 'IF(in_eisaSiteTotal>0,cs_eisaCredit/in_eisaSiteTotal,"")', ""),
]
EISA = {
    "bio": [C("rvReservoir", "Storage below the underdrain = d_sump × η_gravel × SA_bot",
              f"cs_dSump*in_nGravel*{SA_BOT}", "cf", "Template col AT"),
            C("eisaCredit", "EISA 438 credit", 'IF(in_underdrain="Y",cs_rvReservoir,cs_rvApplied)', "cf",
              "Underdrained BMPs earn only the storage below the pipe")] + EISA_TAIL,
    "pp": [C("eisaCredit", "EISA 438 credit", "cs_rvApplied", "cf")] + EISA_TAIL,
}
EISA["swale"] = EISA["bio"]
EISA["gr"] = EISA["pp"]
EISA["inf"] = EISA["pp"]


def rows_for(kind):
    return ([H("Givens")] + GIVENS[kind]
            + [H("Retention (SWRv credit)")] + STORAGE[kind] + TRAIN
            + [H("Sizing and design checks")] + CHECKS[kind]
            + [H("Detention (DOEE adjusted CN)")] + DETENTION
            + [H("EISA 438 credit")] + EISA[kind])


TITLE_CELLS = [  # (label cell, label, value cell, key)
    ("A2", "Project", "B2", "projectName"), ("C2", "Project No.", "D2", "projectNumber"),
    ("A3", "BMP ID", "B3", "bmpId"), ("C3", "Sub-type", "D3", "subType"),
    ("A4", "SDA", "B4", "sdaId"), ("C4", "CDA", "D4", "cdaId"),
    ("A5", "Prepared by", "B5", "by"), ("C5", "Checked by", "D5", "checked"),
    ("A6", "Date", "B6", "date"),
]
FIRST_ROW = 9
UNLOCKED = Protection(locked=False)


def _name(wb, name, coord):
    col = "".join(ch for ch in coord if ch.isalpha())
    row = "".join(ch for ch in coord if ch.isdigit())
    wb.defined_names.add(DefinedName(name, attr_text=f"'{SHEET}'!${col}${row}"))


def build_blank(kind):
    wb = Workbook()
    ws = wb.active
    ws.title = SHEET
    for c, w in zip(range(1, 6), (46, 16, 9, 60, 9)):
        styles.cw(ws, c, w)
    styles.hdr(ws, 1, 1, f"BMP Computation Sheet — {TITLES[kind]}", styles.BH, span=5)
    for lcell, label, vcell, key in TITLE_CELLS:
        ws[lcell] = label
        ws[lcell].font = styles.fnt(bold=True)
        cell = styles.inp(ws, ws[vcell].row, ws[vcell].column)
        cell.protection = UNLOCKED
        _name(wb, f"in_{key}", vcell)
    dv = DataValidation(type="list", formula1=f'"{SUBTYPES[kind]}"', allow_blank=True)
    ws.add_data_validation(dv)
    dv.add("D3")
    for c, h in enumerate(("Variable", "Value", "Units", "Notes on use", "Check"), start=1):
        styles.hdr(ws, 8, c, h, styles.BS)

    r = FIRST_ROW
    for row in rows_for(kind):
        if row.kind == "hdr":
            styles.hdr(ws, r, 1, row.label, styles.BL, white=False, span=5)
            r += 1
            continue
        styles.lbl(ws, r, 1, row.label)
        if row.kind == "in":
            cell = styles.inp(ws, r, 2, row.value)
            cell.protection = UNLOCKED
            _name(wb, f"in_{row.key}", f"B{r}")
        else:
            styles.calc_c(ws, r, 2, f'=IFERROR({row.value},"—")')
            _name(wb, f"cs_{row.key}", f"B{r}")
        ws.cell(row=r, column=3, value=row.units or None)
        ws.cell(row=r, column=4, value=row.note or None)
        if row.check:
            styles.calc_c(ws, r, 5, f'=IFERROR({row.check},"—")')
            _name(wb, f"ck_{row.key}", f"E{r}")
        r += 1
    ws.freeze_panes = "A9"
    ws.print_title_rows = "8:8"
    ws.page_setup.orientation = "portrait"
    ws.sheet_properties.pageSetUpPr = PageSetupProperties(fitToPage=True)
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    return wb


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for kind, name in FILE_NAMES.items():
        path = OUT_DIR / name
        build_blank(kind).save(path)
        print(f"wrote {path.relative_to(PROJECT_ROOT)}")


if __name__ == "__main__":
    main()
