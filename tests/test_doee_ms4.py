"""DOEE MS4 minimum-requirement checks on the DOEE_* mirror sheets.

Mirrors the official DOEE General Retention Compliance Calculator
(populator/blanks/general-retention.xlsx), with MS4 := '1. Site Drainage
Areas'!D4 in {"Tidal MS4", "Non-tidal MS4"} (template PROJECT_MS4):

  '1. Site Drainage Areas' (per SDA, row 9)
    AK  WQTv = IF(AWDZ, 1.7/12*(U*Y+AE*AI) - AJ, "N/A")
    AL  Vehicular Access Volume = IF(MS4, IF(E="yes", 0, P/12*veh*0.95), 0)
    AT  Volume Treated = SUMIF(BMP V)
    AX  At least 50% of SWRv retained = IF(MS4, IF(AS>=0.5*AJ, Yes, No), N/A)
    AY  Vehicular access retained/treated = IF(AL>0, IF(AND(SUMIF(BMP N)>=veh,
          COUNTIFS(BMP Y="No")=0), Yes, No), N/A)
    AZ  Treatment required for 50% = IF(not MS4, No, IF(AX=Yes, No, Yes))
    BA  Volume remaining to treat 50% = IF(AZ=Yes, MAX(AJ*0.5-AT-AS, 0), 0)
    BB  WQTv met = IF(AWDZ, IF(AS+AT>=AJ+AK, Yes, No), N/A)
    BC  Volume remaining to treat WQTv = IF(BB=No, AJ+AK-AS-AT, N/A)
    BD  Minimum requirements met = IF(AND(AX<>No, AY<>No, AZ<>Yes, BB<>No), Yes, No)
  '2. BMP Data' (per BMP, row 7)
    O   Minimum vehicular access volume = IF(AND(MS4, SDA in PROW = "No"),
          N19/12*0.95*N*0.5, "N/A")
    V   Additional treatment = IF(T<S, MAX(MIN(R,S)-T, 0), 0)
    W   Total retained and treated = T + V
    Y   Vehicular access volume addressed = IF(O="N/A", N/A, IF(O>0,
          IF(W>=O, Yes, No), N/A))
  '3. Detention' AD (2-yr only) = IF(D4="Tidal MS4", "No", ...)
"""
import pytest

from workbook.__main__ import build_workbook
from workbook.builders import doee

MS4 = 'OR(PROJECT_MS4="Tidal MS4",PROJECT_MS4="Non-tidal MS4")'
LAST = doee.SDA_ROWS_LAST          # 23
BMP_LAST_ROW = 4 + doee.BMP_LAST - doee.BMP_FIRST   # 53


@pytest.fixture(scope="module")
def wb():
    return build_workbook()


def _hdr(ws, col):
    return ws.cell(3, col).value


def _f(ws, ref):
    v = ws[ref].value
    assert isinstance(v, str) and v.startswith("="), f"{ws.title}!{ref}: {v!r}"
    return v


# ── DOEE_SDA ──────────────────────────────────────────────────────────────

def test_doee_sda_new_headers(wb):
    ws = wb["DOEE_SDA"]
    assert _hdr(ws, 14) == "Veh. Access Vol (CF)"
    assert _hdr(ws, 15) == "WQTv (CF)"
    assert ws.cell(3, 16).value is None


def test_doee_sda_vehicular_access_volume(wb):
    """AL: MS4 only; 0 in the PROW; rainfall (DOEE N19 / U19 role) × veh × 0.95."""
    assert _f(wb["DOEE_SDA"], "N4") == (
        f'=IF($A4="","",IF({MS4},IF(B4="yes",0,'
        f'PROJECT_Rainfall_Retention/12*K4*0.95),0))')


def test_doee_sda_wqtv(wb):
    """AK: AWDZ only; 1.7″ over the Rv-weighted post cover, less SWRv."""
    f = _f(wb["DOEE_SDA"], "O4")
    assert f.startswith('=IF($A4="","",IF(PROJECT_AWDZ="Yes",1.7/12*(')
    for lu, cell in [("Natural (Woods)", "G4"), ("Compacted (Open Space)", "H4"),
                     ("Impervious Vehicular", "K4"), ("BMP", "J4")]:
        assert f'VLOOKUP("{lu}",PARAMS_Rv,2,FALSE)*{cell}' in f
    assert 'VLOOKUP("Impervious Non-Vehicular",PARAMS_Rv,2,FALSE)*(I4-K4)' in f
    assert f.endswith(')-L4,"N/A"))')


# ── DOEE_BMP_DATA ─────────────────────────────────────────────────────────

BMP_HEADERS = {
    12: "SDA In PROW?", 13: "CDA Veh (SF)", 14: "Min Veh Access Vol (CF)",
    15: "Retained (CF)", 16: "Add'l Treatment (CF)",
    17: "Retained + Treated (CF)", 18: "Veh Access Addressed?",
}


def test_doee_bmp_data_new_headers(wb):
    ws = wb["DOEE_BMP_DATA"]
    for c, h in BMP_HEADERS.items():
        assert _hdr(ws, c) == h, c
    assert ws.cell(3, 19).value is None


def test_doee_bmp_data_new_columns_blank_safe_every_row(wb):
    ws = wb["DOEE_BMP_DATA"]
    for r in range(4, BMP_LAST_ROW + 1):
        for c in BMP_HEADERS:
            v = ws.cell(r, c).value
            assert isinstance(v, str) and v.startswith(f'=IF($A{r}="","",'), (r, c, v)
    assert ws.cell(BMP_LAST_ROW + 1, 12).value is None


def test_doee_bmp_data_sda_in_prow(wb):
    assert _f(wb["DOEE_BMP_DATA"], "L4") == (
        f"=IF($A4=\"\",\"\",IFERROR(INDEX('DOEE_SDA'!$B$4:$B${LAST},"
        f"MATCH(B4,'DOEE_SDA'!$A$4:$A${LAST},0)),\"\"))")


def test_doee_bmp_data_cda_vehicular(wb):
    assert _f(wb["DOEE_BMP_DATA"], "M4") == (
        "=IF($A4=\"\",\"\",SUMIFS('CDA_Proposed'!$E$4:$E$103,"
        "'CDA_Proposed'!$A$4:$A$103,'BMP'!C6,"
        "'CDA_Proposed'!$C$4:$C$103,\"Impervious Vehicular\"))")


def test_doee_bmp_data_min_vehicular_access_volume(wb):
    """O: N19 is the MLD/PROW depth; an MSI project's areas sit in DOEE's MSI
    columns, so N19 = 0 there."""
    assert _f(wb["DOEE_BMP_DATA"], "N4") == (
        f'=IF($A4="","",IF(AND({MS4},L4="No"),'
        f'IF(PROJECT_Trigger="MSI",0,PROJECT_Rainfall_Retention)/12*0.95*M4*0.5,"N/A"))')


def test_doee_bmp_data_retained_is_official_t(wb):
    """T on the BMP's own official row: a tree-type row keeps its first tree
    class (the others go on their own rows); any other row the structural
    retention AS − AN (its trees go on their own rows)."""
    f = _f(wb["DOEE_BMP_DATA"], "O4")
    assert f.startswith(
        "=IF($A4=\"\",\"\",IF(OR('BMP'!D6=\"Planted Trees\",'BMP'!D6=\"Preserve Trees\"),"
        "IF('BMP'!AH6>0,'BMP'!AH6*INDEX(PARAMS_Trees,1,3),")
    assert "IF('BMP'!AM6>0,'BMP'!AM6*INDEX(PARAMS_Trees,6,3),0)" in f
    assert f.endswith(",N('BMP'!AS6)-N('BMP'!AN6)))")


def test_doee_bmp_data_additional_treatment(wb):
    """V = IF(T<S, MAX(MIN(R,S)−T, 0), 0); R = 0 (template CF = "") → 0."""
    assert _f(wb["DOEE_BMP_DATA"], "P4") == (
        "=IF($A4=\"\",\"\",IF('BMP'!CF6=\"\",0,IF(O4<N('BMP'!AO6),"
        "MAX(MIN('BMP'!CF6,N('BMP'!AO6))-O4,0),0)))")


def test_doee_bmp_data_total_and_addressed(wb):
    ws = wb["DOEE_BMP_DATA"]
    assert _f(ws, "Q4") == '=IF($A4="","",O4+P4)'
    assert _f(ws, "R4") == (
        '=IF($A4="","",IF(N4="N/A","N/A",IF(N4>0,IF(Q4>=N4,"Yes","No"),"N/A")))')


# ── DOEE_COMPLIANCE ───────────────────────────────────────────────────────

CMP_HEADERS = {
    7: "≥50% SWRv Retained?", 8: "Veh. Access Addressed?",
    9: "Volume Treated (CF)", 10: "Treatment Req'd for 50%?",
    11: "Vol. to Treat 50% (CF)", 12: "WQTv Met?",
    13: "Vol. to Treat WQTv (CF)", 14: "Min. Req. Met?",
}


def test_doee_compliance_existing_columns_keep_positions(wb):
    ws = wb["DOEE_COMPLIANCE"]
    assert [ws.cell(3, c).value for c in range(1, 7)] == [
        "SDA Number", "SWRv Required (CF)", "Rv Provided (CF)",
        "% Met", "Status", "Detention Req'd?"]


def test_doee_compliance_new_headers(wb):
    ws = wb["DOEE_COMPLIANCE"]
    for c, h in CMP_HEADERS.items():
        assert _hdr(ws, c) == h, c
    assert ws.cell(3, 15).value is None


def test_doee_compliance_50pct_retained(wb):
    assert _f(wb["DOEE_COMPLIANCE"], "G4") == (
        f'=IF($A4="","",IF({MS4},IF(C4>=0.5*B4,"Yes","No"),"N/A"))')


def test_doee_compliance_vehicular_addressed(wb):
    rng = lambda c: f"'DOEE_BMP_DATA'!${c}$4:${c}${BMP_LAST_ROW}"
    assert _f(wb["DOEE_COMPLIANCE"], "H4") == (
        f"=IF($A4=\"\",\"\",IF(N('DOEE_SDA'!N4)>0,IF(AND("
        f"SUMIFS({rng('M')},{rng('B')},A4)>='DOEE_SDA'!K4,"
        f"COUNTIFS({rng('B')},A4,{rng('R')},\"No\")=0),\"Yes\",\"No\"),\"N/A\"))")


def test_doee_compliance_treated_and_50pct_treatment(wb):
    ws = wb["DOEE_COMPLIANCE"]
    assert _f(ws, "I4") == (
        f"=IF($A4=\"\",\"\",SUMIFS('DOEE_BMP_DATA'!$P$4:$P${BMP_LAST_ROW},"
        f"'DOEE_BMP_DATA'!$B$4:$B${BMP_LAST_ROW},A4))")
    assert _f(ws, "J4") == (
        f'=IF($A4="","",IF({MS4},IF(G4="Yes","No","Yes"),"No"))')
    assert _f(ws, "K4") == '=IF($A4="","",IF(J4="Yes",MAX(B4*0.5-I4-C4,0),0))'


def test_doee_compliance_wqtv(wb):
    ws = wb["DOEE_COMPLIANCE"]
    assert _f(ws, "L4") == (
        "=IF($A4=\"\",\"\",IF(PROJECT_AWDZ=\"Yes\","
        "IF(C4+I4>=B4+'DOEE_SDA'!O4,\"Yes\",\"No\"),\"N/A\"))")
    assert _f(ws, "M4") == (
        "=IF($A4=\"\",\"\",IF(L4=\"No\",B4+'DOEE_SDA'!O4-C4-I4,\"N/A\"))")


def test_doee_compliance_minimum_requirements_met(wb):
    assert _f(wb["DOEE_COMPLIANCE"], "N4") == (
        '=IF($A4="","",IF(AND(G4<>"No",H4<>"No",J4<>"Yes",L4<>"No"),"Yes","No"))')


def test_doee_compliance_status_reflects_minimum_requirements(wb):
    assert _f(wb["DOEE_COMPLIANCE"], "E4") == (
        '=IF($A4="","",IF(B4=0,"—",IF(C4<B4,"✗ FAIL",'
        'IF(N4="No","✗ FAIL — min. req.","✓ PASS"))))')


def test_doee_compliance_site_total_mirrors_doee_row_8(wb):
    """Official '1. Site Drainage Areas' row 8 (Total Site): AX8 is not gated
    on MS4; AY8 / BB8 / BD8 are "No" when any SDA is "No"; AZ8 and BA8 are
    the text "N/A"; AT8 sums; BC8 = IF(BB8="No", AJ8+AK8-AS8-AT8, "N/A")
    with AK8 = SUM(AK9:AK25) (text "N/A" adds nothing)."""
    ws = wb["DOEE_COMPLIANCE"]
    t = LAST + 2
    no_any = lambda c: f'=IF(COUNTIF({c}4:{c}{LAST},"No")>0,"No","Yes")'
    assert ws.cell(t, 7).value == f'=IFERROR(IF(C{t}>=0.5*B{t},"Yes","No"),"")'
    assert ws.cell(t, 8).value == no_any("H")
    assert ws.cell(t, 9).value == f"=SUM(I4:I{LAST})"
    assert ws.cell(t, 10).value == "N/A"
    assert ws.cell(t, 11).value == "N/A"
    assert ws.cell(t, 12).value == no_any("L")
    assert ws.cell(t, 13).value == (
        f"=IF(L{t}=\"No\",B{t}+SUM('DOEE_SDA'!O4:O{LAST})-C{t}-I{t},\"N/A\")")
    assert ws.cell(t, 14).value == no_any("N")
    assert ws.cell(t, 5).value == (
        f'=IF(B{t}=0,"—",IF(C{t}<B{t},"✗ FAIL",'
        f'IF(N{t}="No","✗ FAIL — min. req.","✓ PASS")))')


# ── Detention: Tidal MS4 waives the 2-yr check only ───────────────────────

def test_doee_detention_2yr_tidal_ms4_exempt(wb):
    ws = wb["DOEE_DETENTION"]
    assert _f(ws, "K4") == (
        '=IF($A4="","",IF(PROJECT_MS4="Tidal MS4","No",IF(J4>70,"Yes","No")))')
    assert "MS4" not in _f(ws, "Q4")


def test_doee_detention_bmp_2yr_tidal_ms4_exempt(wb):
    ws = wb["DOEE_DETENTION_BMP"]
    assert _f(ws, "M4") == (
        '=IF($A4="","",IF(PROJECT_MS4="Tidal MS4","No",IF(L4>70,"Yes","No")))')
    assert "MS4" not in _f(ws, "S4")


def test_doee_sda_col_m_header_says_what_it_tests(wb):
    """M is K > 0 (any vehicular area), not a WQTv test: the WQTv is col O."""
    ws = wb["DOEE_SDA"]
    assert _hdr(ws, 13) == "Has Veh. Area?"
    assert "K4>0" in ws.cell(4, 13).value.replace(" ", "")


def test_doee_bmp_data_retained_header_note(wb):
    c = wb["DOEE_BMP_DATA"].cell(3, 15)
    assert c.value == "Retained (CF)"
    assert c.comment is not None and "own row" in c.comment.text and "T" in c.comment.text


def test_doee_compliance_total_ax_note(wb):
    c = wb["DOEE_COMPLIANCE"].cell(25, 7)
    assert c.comment is not None
    assert "not gated on MS4" in c.comment.text and "row 8" in c.comment.text
