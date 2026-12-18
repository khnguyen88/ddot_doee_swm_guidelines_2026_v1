"""BMP sheet: one CDA per structural BMP + treatment trains.

Treatment trains follow the official DOEE General Retention Compliance
Calculator, '2. BMP Data' rows 7..55:
    P = own-CDA 1.7" runoff            (our col AR, Max BMP Credit)
    Q = SUMIFS(U, DownstreamBMP, B)    (our col CE, Upstream Volume In)
    R = P + Q                          (our col CF, Max Volume To BMP)
    T = MIN(Rv, R) (+ trees, uncapped) (our col AS, Rv Applied)
    U = MAX(R - T, 0)                  (our col CG, Volume Remaining)
X (Downstream BMP) is our col CD; col CH (Train Check) guards the routing.
"""
import pytest

from workbook.builders import bmp


CD, CE, CF, CG, CH = 82, 83, 84, 85, 86


def _f(wb, col, r=6):
    return wb["BMP"].cell(row=r, column=col).value


def _ns(s):
    return str(s).replace(" ", "")


# ── Headers / layout ───────────────────────────────────────────────────────

def test_train_headers(wb):
    ws = wb["BMP"]
    assert ws.cell(4, CD).value == "Downstream BMP"
    assert ws.cell(4, CE).value == "Upstream Volume In (CF)"
    assert ws.cell(4, CF).value == "Max Volume To BMP (CF)"
    assert ws.cell(4, CG).value == "Volume Remaining (CF)"
    assert ws.cell(4, CH).value == "Train Check"
    assert len(bmp.HEADERS) == bmp.N_COLS and len(bmp.ROW5_TAGS) == bmp.N_COLS


def test_header_labels_unique(wb):
    # The apps resolve columns by row-4 label; the new labels must not clash.
    labels = [wb["BMP"].cell(4, c).value for c in range(CD, CH + 1)]
    others = [wb["BMP"].cell(4, c).value for c in range(1, CD)]
    assert not set(labels) & set(others)


def test_downstream_is_dropdown_of_bmp_names(wb):
    ws = wb["BMP"]
    dvs = [dv for dv in ws.data_validations.dataValidation
           if "CD6:CD55" in str(dv.sqref)]
    assert dvs, "no data validation on CD6:CD55"
    assert dvs[0].type == "list"
    assert dvs[0].formula1 == "=$A$6:$A$55"


def test_downstream_is_user_input(wb):
    assert _f(wb, CD) is None
    assert wb["BMP"].cell(5, CD).value == "DROPDOWN"


# ── Q / R / U ──────────────────────────────────────────────────────────────

def test_upstream_volume_in_is_official_q(wb):
    f = _ns(_f(wb, CE))
    assert 'SUMIFS($CG$6:$CG$55,$CD$6:$CD$55,A6,$CH$6:$CH$55,"✓")' in f
    # Loop members and self-routed rows receive nothing (breaks the cycle).
    assert 'CH6="⚠DownstreamBMPisitself"' in f
    assert 'CH6="⚠Treatment-trainloop"' in f


def test_max_volume_to_bmp_is_p_plus_q(wb):
    f = _ns(_f(wb, CF))
    assert "AR6+CE6" in f
    # No CDA (AR blank): R = upstream only when a valid upstream BMP routes
    # here, otherwise "" (DOEE R = 0: AS gives no structural credit).
    assert 'IF(AR6="",IF(COUNTIFS($CD$6:$CD$55,A6,$CH$6:$CH$55,"✓")>0,CE6,"")' in f


def test_volume_remaining_is_official_u(wb):
    f = _ns(_f(wb, CG))
    assert "MAX(CF6-(AQ6-N(AN6)),0)" in f
    assert 'CF6=""' in f


def test_rv_applied_caps_at_r_not_ar(wb):
    f = _ns(_f(wb, 45))
    # CF = "" (no CDA, nothing routed in): DOEE R = 0, so trees only.
    assert 'IF(CF6="",N(AN6),MIN(AQ6-N(AN6),CF6)+N(AN6))' in f
    assert "AR6" not in f


# ── Guards (col CH) ────────────────────────────────────────────────────────

@pytest.mark.parametrize("msg", [
    "⚠ Downstream BMP is itself",
    "⚠ Downstream BMP not found",
    "⚠ Downstream BMP name not unique",
    "⚠ Treatment-train loop",
    "⚠ Tree rows do not route downstream",
    "⚠ Downstream BMP is a tree row",
])
def test_train_check_messages(wb, msg):
    assert msg in _f(wb, CH)


def test_train_check_detects_loops_up_to_four(wb):
    f = _ns(_f(wb, CH))
    # d2, d3, d4: follow Downstream BMP two, three and four hops.
    assert f.count("MATCH(") >= 4
    assert '"✓"' in f


def test_train_formulas_short_and_excel_2010(wb):
    for col in (CE, CF, CG, CH, 45):
        f = _f(wb, col)
        assert len(f) < 8192
        for bad in ("IFS(", "XLOOKUP", "FILTER(", "UNIQUE(", "LET("):
            assert bad not in f.replace("COUNTIFS(", "").replace("SUMIFS(", "")


# ── Area_Summary row-2 roll-up ─────────────────────────────────────────────

def test_area_summary_train_check(wb):
    f = wb["Area_Summary"].cell(2, 15).value
    assert "'BMP'!$CH$6:$CH$55" in f
    assert "✓" in f and "⚠" in f


def test_volume_remaining_on_tree_row_subtracts_first_tree_class(wb):
    """Official U = MAX(R - T, 0). On a tree row T is the first tree class's
    count x credit (each further class is its own official row), so a tree
    row with its own CDA passes on R minus that credit."""
    f = _ns(_f(wb, CG))
    assert 'IF(OR(D6="PlantedTrees",D6="PreserveTrees"),MAX(CF6-IF(AH6>0,AH6*INDEX(PARAMS_Trees,1,3),' in f
    assert "MAX(CF6-(AQ6-N(AN6)),0)" in f
