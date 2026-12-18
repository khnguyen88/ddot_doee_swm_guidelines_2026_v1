"""Input-consistency checks for the bundled sample workbooks.

Every structural BMP (Bioretention, Dry Swale, Permeable Pavement) in each
sample must be physically consistent so the BMP sheet's Sizing Check (AV)
reads "✓". The checks below re-derive the AV rules from the raw input cells
(no formula evaluation needed):

* Bio / Dry Swale: a CDA_Proposed "BMP" land-cover row for the BMP's
  SDA + CDA whose area equals SA_top (N); SA:CDA = N / CDA post total in
  3%..10%; min media / gravel / pond depths; freeboard >= 0.25 ft;
  >= 1 cleanout.
* Dry Swale: SA_top = L x (w + 2 z d_pond), SA_bot = L x w (explicit),
  d_pond = H_cd, X_cd <= L, slope <= 0.04, freeboard at both ends.
* Bioretention Enhanced / Enhanced w/ Underdrain: Ksat >= 0.1 ft/d and the
  official 72-hour rule (Sv <= SA_bot*Ksat*3, or d_sump <= Ksat*3/0.4). The
  CDA must carry the site's HSG, and a typed Ksat may not exceed that HSG's
  PARAMS_Ksat default.
* Permeable Pavement: reservoir depth G >= 1.0 ft.
* Areas: CDA_Existing totals = CDA_Proposed totals per CDA; SDA Existing
  = Proposed per SDA; PROJECT TotalLOD = SDA total; no "BMP" land use on
  CDA_Existing; each SDA's CDAs fit inside it.
"""
from collections import defaultdict

import pytest
from openpyxl import load_workbook

from workbook import sample, sample_trail, sample_two_methods

# PARAMS_BMPSizingRules (workbook/builders/params.py)
MIN_MEDIA = {"Standard": 1.5, "Enhanced": 2.0, "Enhanced w/ Underdrain": 2.0}
MIN_POND_BIO = 0.5
MIN_POND_SWALE = 0.167
MIN_MEDIA_SWALE = 1.5
MIN_GRAVEL = 1.0
MIN_FB = 0.25
MAX_SLOPE = 0.04
KSAT = {"A": 4.8, "B": 1.0, "C": 0.2, "D": 0.06}
EPS = 1e-9


def _build(mod, tmp_path_factory):
    mod.OUTPUT = tmp_path_factory.mktemp(mod.__name__.split(".")[-1]) / "s.xlsx"
    return load_workbook(mod.build_sample())


@pytest.fixture(scope="module")
def minnesota(tmp_path_factory):
    return _build(sample, tmp_path_factory)


@pytest.fixture(scope="module")
def trail(tmp_path_factory):
    return _build(sample_trail, tmp_path_factory)


@pytest.fixture(scope="module")
def two_methods(tmp_path_factory):
    return _build(sample_two_methods, tmp_path_factory)


def _v(ws, r, c, default=0):
    x = ws.cell(r, c).value
    return default if x in (None, "") else x


def _rows(ws, first=4, last=103):
    """(id, sda, land_use, hsg, area_within) for non-blank input rows."""
    out = []
    for r in range(first, last + 1):
        if ws.cell(r, 1).value in (None, ""):
            continue
        out.append((ws.cell(r, 1).value, ws.cell(r, 2).value,
                    ws.cell(r, 3).value, ws.cell(r, 4).value,
                    _v(ws, r, 5)))
    return out


def _bmps(wb):
    ws = wb["BMP"]
    return [r for r in range(6, 56) if ws.cell(r, 4).value
            in ("Bioretention", "Dry Swale", "Permeable Pavement")]


def _cda_hsg(cda_p, cda_id):
    """Most restrictive HSG (D > C > B > A) tagged in the CDA, or None."""
    hsgs = {h for cid, _s, _lu, h, a in cda_p if cid == cda_id and a > 0}
    return next((h for h in "DCBA" if h in hsgs), None)


def _bio_ksat(ws, r, cda_p, cda_id):
    """Template col AB: a typed number, else PARAMS_Ksat of the most
    restrictive HSG in the CDA (D > C > B > A); no HSG → 0."""
    typed = ws.cell(r, 28).value
    if isinstance(typed, (int, float)):
        return typed
    hsg = _cda_hsg(cda_p, cda_id)
    return KSAT[hsg] if hsg else 0


def _bio_72h_failures(ws, r, name, sub, cda_p, cda_id):
    """Official '3.6 Bioretention' C68-C73 (the template AV 72-hour rules)."""
    if sub not in ("Enhanced", "Enhanced w/ Underdrain"):
        return []
    fails = []
    ksat = _bio_ksat(ws, r, cda_p, cda_id)
    hsg = _cda_hsg(cda_p, cda_id)
    if hsg is None:
        fails.append(f"{name}: no HSG tagged in {cda_id} (Ksat lookup needs the soil)")
    elif ksat > KSAT[hsg] + EPS:
        fails.append(f"{name}: typed Ksat {ksat} > HSG {hsg} default {KSAT[hsg]}")
    if ksat < 0.1:
        fails.append(f"{name}: Ksat {ksat} < 0.1 ft/d")
    n = _v(ws, r, 14)
    sa_bot = _v(ws, r, 15) or n
    gravel = _v(ws, r, 21)
    if sub == "Enhanced":
        sv = (sa_bot * ((_v(ws, r, 17) + _v(ws, r, 18)) * 0.25
                        + (_v(ws, r, 20) + gravel) * 0.40)
              + (n + sa_bot) / 2 * _v(ws, r, 27))
        if sv > sa_bot * ksat * 3 + EPS:
            fails.append(f"{name}: exceeds 72 hours (Sv {sv:.1f} > "
                         f"Sv_infiltrate {sa_bot * ksat * 3:.1f})")
    else:
        ud = ws.cell(r, 22).value == "Y"
        d_sump = max(0, gravel - _v(ws, r, 24) - _v(ws, r, 23) / 12) if ud else gravel
        if d_sump > ksat * 3 / 0.4 + EPS:
            fails.append(f"{name}: exceeds 72 hours (d_sump {d_sump} > {ksat * 3 / 0.4:.2f})")
    return fails


def _structural_failures(wb):
    """Return a list of human-readable failures (empty = every AV is ✓)."""
    fails = []
    ws = wb["BMP"]
    cda_p = _rows(wb["CDA_Proposed"])
    cda_total = defaultdict(float)
    for cid, _s, _lu, _h, a in cda_p:
        cda_total[cid] += a

    for r in _bmps(wb):
        name, sda_id, cda_id = (ws.cell(r, c).value for c in (1, 2, 3))
        typ, sub = ws.cell(r, 4).value, ws.cell(r, 5).value
        if typ == "Permeable Pavement":
            if _v(ws, r, 7) < MIN_GRAVEL:
                fails.append(f"{name}: PP reservoir G < 1.0")
            hsgs = {h for cid, _s, _lu, h, a in cda_p if cid == cda_id and a > 0}
            hsg = next((h for h in "DCBA" if h in hsgs), None)
            if hsg:
                td = _v(ws, r, 7) * 0.40 / KSAT[hsg]
                if td > 2 + EPS:
                    fails.append(f"{name}: PP drawdown {td:.2f} d > 2")
            continue

        n = _v(ws, r, 14)
        bmp_area = sum(a for cid, s, lu, _h, a in cda_p
                       if cid == cda_id and s == sda_id and lu == "BMP")
        if bmp_area == 0:
            fails.append(f"{name}: no CDA_Proposed BMP land cover")
        elif abs(bmp_area - n) > 1:
            fails.append(f"{name}: CDA BMP area {bmp_area} != SA_top {n}")
        ratio = n / cda_total[cda_id] if cda_total[cda_id] else 0
        if not (0.03 - EPS <= ratio <= 0.10 + EPS):
            fails.append(f"{name}: SA:CDA {ratio:.3%} outside 3-10%")
        media, gravel, pond = _v(ws, r, 18), _v(ws, r, 21), _v(ws, r, 27)
        if gravel < MIN_GRAVEL:
            fails.append(f"{name}: d_gravel {gravel} < 1.0")

        if typ == "Bioretention":
            fails.extend(_bio_72h_failures(ws, r, name, sub, cda_p, cda_id))
            if pond < MIN_POND_BIO:
                fails.append(f"{name}: d_pond < 0.5")
            if media < MIN_MEDIA[sub]:
                fails.append(f"{name}: d_media < min")
            pond_elev = _v(ws, r, 49) + pond + _v(ws, r, 51)
            tops = [x for x in (ws.cell(r, 52).value, ws.cell(r, 53).value)
                    if x not in (None, "")]
            if not tops or min(tops) - pond_elev < MIN_FB - EPS:
                fails.append(f"{name}: bio freeboard < 0.25")
            if _v(ws, r, 57) < 1:
                fails.append(f"{name}: no cleanout")
        else:  # Dry Swale
            L, w, z = _v(ws, r, 58), _v(ws, r, 59), _v(ws, r, 60)
            h_cd, x_cd = _v(ws, r, 73), _v(ws, r, 74)
            inv_us, inv_ds = _v(ws, r, 69), _v(ws, r, 70)
            head = _v(ws, r, 72)
            if abs(h_cd - pond) > 0.01:
                fails.append(f"{name}: H_cd != d_pond")
            if media < MIN_MEDIA_SWALE:
                fails.append(f"{name}: d_media < 1.5")
            if pond < MIN_POND_SWALE:
                fails.append(f"{name}: d_pond < 0.167")
            if abs(n - L * (w + 2 * z * pond)) > 1:
                fails.append(f"{name}: SA_top {n} != L(w+2 z d) "
                             f"{L * (w + 2 * z * pond)}")
            if ws.cell(r, 15).value is None or abs(_v(ws, r, 15) - L * w) > 1:
                fails.append(f"{name}: SA_bot must be set to L x w")
            if not (0 < x_cd <= L):
                fails.append(f"{name}: X_cd must be in (0, L]")
            slope = (inv_us - inv_ds) / L
            if slope > MAX_SLOPE + EPS:
                fails.append(f"{name}: slope {slope} > 0.04")
            for tops_cols, inv, end in (((61, 63, 65, 67), inv_us, "US"),
                                         ((62, 64, 66, 68), inv_ds, "DS")):
                tops = [ws.cell(r, c).value for c in tops_cols
                        if ws.cell(r, c).value not in (None, "")]
                if not tops:
                    fails.append(f"{name}: no top elevations at {end}")
                elif min(tops) - (inv + h_cd + head) < MIN_FB - EPS:
                    fails.append(f"{name}: swale freeboard {end} < 0.25")
            if _v(ws, r, 75) < 1:
                fails.append(f"{name}: no cleanout")
    return fails


def _area_failures(wb):
    fails = []
    cda_e, cda_p = _rows(wb["CDA_Existing"]), _rows(wb["CDA_Proposed"])
    sda_e, sda_p = _rows(wb["SDA_Existing"]), _rows(wb["SDA_Proposed"])
    if any(r[2] == "BMP" for r in cda_e):
        fails.append("CDA_Existing carries BMP land use")

    def tot(rows):
        d = defaultdict(float)
        for i, _s, _lu, _h, a in rows:
            d[i] += a
        return d

    te, tp = tot(cda_e), tot(cda_p)
    for cid in set(te) | set(tp):
        if abs(te[cid] - tp[cid]) > 1:
            fails.append(f"{cid}: CDA Existing {te[cid]} != Proposed {tp[cid]}")
    se, sp = tot(sda_e), tot(sda_p)
    for sid in set(se) | set(sp):
        if abs(se[sid] - sp[sid]) > 1:
            fails.append(f"{sid}: SDA Existing {se[sid]} != Proposed {sp[sid]}")
    lod = wb["PROJECT"].cell(8, 2).value
    if abs(sum(sp.values()) - lod) > 1:
        fails.append(f"TotalLOD {lod} != SDA total {sum(sp.values())}")
    # Each SDA's CDAs fit inside it (total area), and every CDA "BMP"
    # footprint is also BMP land cover on SDA_Proposed.
    for sid in sp:
        cda_sum = sum(a for _c, s, _l, _h, a in cda_p if s == sid)
        if cda_sum > sp[sid] + 1:
            fails.append(f"{sid}: CDA total {cda_sum} > SDA total {sp[sid]}")
        in_cda = sum(a for _c, s, l, _h, a in cda_p if s == sid and l == "BMP")
        in_sda = sum(a for s, _p, l, _h, a in sda_p if s == sid and l == "BMP")
        if in_cda > in_sda + 1:
            fails.append(f"{sid}: CDA BMP area {in_cda} > SDA BMP area {in_sda}")
    return fails


# Land uses whose HSG does not change Rv or CN (the EISA sheets treat them as
# "any HSG"). CDA rows may still tag the underlying soil for the BMP Ksat
# lookup, so HSG is not part of the key for these.
HSG_FREE = ("Impervious Vehicular", "Impervious Non-Vehicular", "BMP")


def _cover_key(land_use, hsg):
    return (land_use, "" if land_use in HSG_FREE else (hsg or ""))


def _cover_overlaps(wb, phase):
    """For each SDA: the CDA_<phase> area per (land use, HSG), summed over
    the SDA's CDAs, must not exceed the SDA_<phase> area for that cover."""
    sda_area, cda_area = defaultdict(float), defaultdict(float)
    for sid, _p, lu, h, a in _rows(wb[f"SDA_{phase}"]):
        sda_area[(sid,) + _cover_key(lu, h)] += a
    for _c, sid, lu, h, a in _rows(wb[f"CDA_{phase}"]):
        cda_area[(sid,) + _cover_key(lu, h)] += a
    return [f"{k}: CDA {cda_area[k]:,.0f} > SDA {sda_area[k]:,.0f}"
            for k in sorted(cda_area) if cda_area[k] > sda_area[k] + 1]


@pytest.mark.parametrize("phase", ["Proposed", "Existing"])
@pytest.mark.parametrize("fixture", ["minnesota", "trail", "two_methods"])
def test_cda_land_cover_fits_inside_sda_land_cover(fixture, phase, request):
    assert _cover_overlaps(request.getfixturevalue(fixture), phase) == []


@pytest.mark.parametrize("fixture", ["minnesota", "trail", "two_methods"])
def test_structural_bmps_pass_sizing_rules(fixture, request):
    wb = request.getfixturevalue(fixture)
    assert _bmps(wb), "sample has no structural BMPs"
    assert _structural_failures(wb) == []


@pytest.mark.parametrize("fixture", ["minnesota", "trail", "two_methods"])
def test_areas_consistent(fixture, request):
    assert _area_failures(request.getfixturevalue(fixture)) == []


@pytest.mark.parametrize("fixture", ["minnesota", "trail"])
def test_swale_sa_top_is_not_bottom_width(fixture, request):
    ws = request.getfixturevalue(fixture)["BMP"]
    swales = [r for r in _bmps(request.getfixturevalue(fixture))
              if ws.cell(r, 4).value == "Dry Swale"]
    assert swales
    for r in swales:
        assert ws.cell(r, 14).value != ws.cell(r, 59).value
        assert ws.cell(r, 15).value is not None      # SA_bot explicit
        assert ws.cell(r, 15).value < ws.cell(r, 14).value


def test_trail_bioretention_is_sloped_with_explicit_sa_bot(trail):
    ws = trail["BMP"]
    bios = [r for r in _bmps(trail) if ws.cell(r, 4).value == "Bioretention"]
    assert len(bios) == 2
    for r in bios:
        assert ws.cell(r, 15).value is not None
        assert ws.cell(r, 15).value < ws.cell(r, 14).value


def test_trail_pp_footprint_is_bmp_land_cover(trail):
    """Porous-asphalt surfaces are BMP land cover (= Ap) in their CDA, and
    each PP CDA keeps a row tagged with the underlying HSG for Ksat."""
    ws = trail["BMP"]
    cda_p = _rows(trail["CDA_Proposed"])
    pps = [r for r in _bmps(trail) if ws.cell(r, 4).value == "Permeable Pavement"]
    assert len(pps) == 3
    for r in pps:
        cda_id, ap = ws.cell(r, 3).value, ws.cell(r, 6).value
        bmp_area = sum(a for c, _s, lu, _h, a in cda_p if c == cda_id and lu == "BMP")
        assert bmp_area == ap, f"{cda_id}: BMP land cover {bmp_area} != Ap {ap}"
        hsgs = {h for c, _s, _lu, h, _a in cda_p if c == cda_id and h}
        assert hsgs == {ws.cell(r, 1).value[-1]}, f"{cda_id}: HSGs {hsgs}"


def test_minnesota_planters_vertical_walled(minnesota):
    """PROW streetscape bioretention = vertical-walled planters: SA_bot
    blank (→ SA_top) and SA_top = the DDOT bio opportunity area."""
    ws = minnesota["BMP"]
    got = {ws.cell(r, 1).value: (ws.cell(r, 14).value, ws.cell(r, 15).value)
           for r in _bmps(minnesota) if ws.cell(r, 4).value == "Bioretention"}
    assert got == {"BMP-02-A": (210, None), "BMP-06-A": (225, None),
                   "BMP-07-A": (220, None), "BMP-08-A": (1000, None)}


# DOEE General Retention '1. Site Drainage Areas' D4 dropdown.
DOEE_SEWER = ("Tidal MS4", "Non-tidal MS4", "CSS w/ GI", "CSS w/ tunnels")


@pytest.mark.parametrize("name,expected", [
    ("minnesota", "Tidal MS4"),
    ("trail", "CSS w/ GI"),
    ("two_methods", "Non-tidal MS4"),
])
def test_sample_sewer_system_is_a_doee_value(name, expected, request):
    ws = request.getfixturevalue(name)["PROJECT"]
    assert ws["B5"].value in DOEE_SEWER
    assert ws["B5"].value == expected
