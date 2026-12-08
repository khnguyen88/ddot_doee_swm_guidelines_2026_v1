"""BMP sheet: every structural BMP (any type with Sv, i.e. not a tree-only
row) must have its own contributing drainage area. Two or more structural
rows sharing a CDA_ID (compared case-insensitively, as COUNTIFS does) get
"⚠ CDA shared with another BMP" in the Sizing Check (col AV) and an
Area_Summary row-2 roll-up (N2)."""


def _f(wb, col, r=6):
    return wb["BMP"].cell(row=r, column=col).value


def _ns(s):
    return str(s).replace(" ", "")


# ── One CDA per structural BMP (col AV) ────────────────────────────────────

def test_sizing_check_flags_shared_cda(wb):
    f = _f(wb, 48)
    assert "⚠ CDA shared with another BMP" in f
    g = _ns(f)
    assert ('COUNTIFS($C$6:$C$55,C6,$D$6:$D$55,"<>PlantedTrees",'
            '$D$6:$D$55,"<>PreserveTrees",$D$6:$D$55,"<>")>1') in g.replace("Planted Trees", "PlantedTrees")
    assert len(f) < 8192


def test_sizing_check_shared_cda_on_every_structural_branch(wb):
    f = _f(wb, 48)
    # Bio + swale (shared helper), PP, Wet Swale.
    assert f.count("⚠ CDA shared with another BMP") >= 4


def test_area_summary_shared_cda_check(wb):
    f = wb["Area_Summary"].cell(2, 14).value
    assert "CDA shared" in f and "'BMP'!" in f and "COUNTIFS" in f
    assert "✓" in f


