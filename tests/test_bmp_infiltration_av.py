"""Sizing Check (AV) of Infiltration rows, evaluated from the template's own
formulas (CT..CW, CY, CZ, AV) with a small Excel-subset evaluator.

Cross-sheet lookups (VLOOKUP into Area_Summary, SUMIFS / COUNTIFS over
CDA_Proposed and the BMP sheet, INDEX into PARAMS) are stubbed with the
values Excel returns for the case; everything on the BMP row is evaluated
as Excel does (lazy IF / IFERROR, blank = 0 or "", text arithmetic =
#VALUE!). The cases were also checked in real Excel.
"""
import re

import pytest

from workbook.builders import bmp

ROW = 6


class Err(Exception):
    """An Excel error value (#VALUE!, #DIV/0!, ...)."""


class _ErrVal:
    def __init__(self, name):
        self.name = name


class Rng:
    def __init__(self, text):
        self.text = text


_TOKEN = re.compile(r'''
    (?P<str>"(?:[^"]|"")*")
  | (?P<sref>'[^']+'![$A-Z]+[$0-9]+(?::[$A-Z]+[$0-9]+)?)
  | (?P<ref>\$?[A-Z]{1,3}\$?[0-9]+(?::\$?[A-Z]{1,3}\$?[0-9]+)?)(?![A-Za-z_(])
  | (?P<num>[0-9]+(?:\.[0-9]+)?(?:[eE][-+]?[0-9]+)?)
  | (?P<name>[A-Za-z_][A-Za-z0-9_.]*)
  | (?P<op><>|<=|>=|[-+*/&=<>(),{}])
  | (?P<ws>\s+)
''', re.X)


def _tokens(f):
    pos, out = 0, []
    while pos < len(f):
        m = _TOKEN.match(f, pos)
        assert m, f"cannot tokenize at {f[pos:pos + 30]!r}"
        pos = m.end()
        if m.lastgroup != "ws":
            out.append((m.lastgroup, m.group()))
    return out


class _Parser:
    def __init__(self, f):
        self.t = _tokens(f[1:] if f.startswith("=") else f)
        self.i = 0

    def peek(self):
        return self.t[self.i] if self.i < len(self.t) else (None, None)

    def take(self, val=None):
        tok = self.peek()
        assert val is None or tok[1] == val, (tok, val)
        self.i += 1
        return tok

    def parse(self):
        e = self.cmp()
        assert self.i == len(self.t), self.t[self.i:]
        return e

    def cmp(self):
        e = self.cat()
        while self.peek()[1] in ("=", "<>", "<", ">", "<=", ">="):
            op = self.take()[1]
            e = ("cmp", op, e, self.cat())
        return e

    def cat(self):
        e = self.add()
        while self.peek()[1] == "&":
            self.take()
            e = ("cat", e, self.add())
        return e

    def add(self):
        e = self.mul()
        while self.peek()[1] in ("+", "-"):
            op = self.take()[1]
            e = ("bin", op, e, self.mul())
        return e

    def mul(self):
        e = self.unary()
        while self.peek()[1] in ("*", "/"):
            op = self.take()[1]
            e = ("bin", op, e, self.unary())
        return e

    def unary(self):
        if self.peek()[1] == "-":
            self.take()
            return ("neg", self.unary())
        return self.primary()

    def primary(self):
        kind, val = self.take()
        if kind == "num":
            return ("lit", float(val))
        if kind == "str":
            return ("lit", val[1:-1].replace('""', '"'))
        if kind == "sref":
            return ("rng", val)
        if kind == "ref":
            return ("rng", val) if ":" in val else ("ref", val.replace("$", ""))
        if val == "(":
            e = self.cmp()
            self.take(")")
            return e
        if val == "{":
            items = [self.cmp()]
            while self.peek()[1] == ",":
                self.take()
                items.append(self.cmp())
            self.take("}")
            return ("arr", items)
        if kind == "name":
            if self.peek()[1] == "(":
                self.take("(")
                args = []
                if self.peek()[1] != ")":
                    args.append(self.cmp())
                    while self.peek()[1] == ",":
                        self.take()
                        args.append(self.cmp())
                self.take(")")
                return ("fn", val.upper(), args)
            if val.upper() in ("TRUE", "FALSE"):
                return ("lit", val.upper() == "TRUE")
            return ("rng", val)                    # a named range
        raise AssertionError((kind, val))


class Sheet:
    """cells: {"CR6": 600, "CT6": "=formula", ...}; stubs: {FN: f(args)}."""

    def __init__(self, cells, stubs):
        self.cells, self.stubs, self.memo = cells, stubs, {}

    def value(self, ref):
        if ref in self.memo:
            return self.memo[ref]
        v = self.cells.get(ref)
        if isinstance(v, str) and v.startswith("="):
            try:
                v = self.ev(_Parser(v).parse())
            except Err as e:
                v = _ErrVal(str(e))
        self.memo[ref] = v
        return v

    # ── coercion ──
    @staticmethod
    def num(v):
        if isinstance(v, _ErrVal):
            raise Err(v.name)
        if v is None:
            return 0.0
        if isinstance(v, bool):
            return float(v)
        if isinstance(v, (int, float)):
            return float(v)
        try:
            return float(v)
        except ValueError:
            raise Err("#VALUE!")

    @staticmethod
    def truth(v):
        if isinstance(v, _ErrVal):
            raise Err(v.name)
        if isinstance(v, str):
            raise Err("#VALUE!")
        return bool(v)

    @staticmethod
    def compare(op, a, b):
        for v in (a, b):
            if isinstance(v, _ErrVal):
                raise Err(v.name)
        if a is None:
            a = "" if isinstance(b, str) else (False if isinstance(b, bool) else 0.0)
        if b is None:
            b = "" if isinstance(a, str) else (False if isinstance(a, bool) else 0.0)

        def rank(v):
            return 2 if isinstance(v, bool) else 1 if isinstance(v, str) else 0
        ka, kb = rank(a), rank(b)
        if ka != kb:
            x, y = ka, kb
        elif isinstance(a, str):
            x, y = a.lower(), b.lower()
        else:
            x, y = a, b
        return {"=": x == y, "<>": x != y, "<": x < y, ">": x > y,
                "<=": x <= y, ">=": x >= y}[op]

    # ── evaluation ──
    def ev(self, e):
        k = e[0]
        if k == "lit":
            return e[1]
        if k == "ref":
            v = self.value(e[1])
            if isinstance(v, _ErrVal):
                raise Err(v.name)
            return v
        if k == "rng":
            return Rng(e[1])
        if k == "arr":
            return [self.ev(x) for x in e[1]]
        if k == "neg":
            return -self.num(self.ev(e[1]))
        if k == "cat":
            return f"{self.ev(e[1])}{self.ev(e[2])}"
        if k == "cmp":
            return self.compare(e[1], self.ev(e[2]), self.ev(e[3]))
        if k == "bin":
            a, b = self.num(self.ev(e[2])), self.num(self.ev(e[3]))
            if e[1] == "/" and b == 0:
                raise Err("#DIV/0!")
            return {"+": a + b, "-": a - b, "*": a * b, "/": a / b if b else 0}[e[1]]
        if k == "fn":
            return self.fn(e[1], e[2])
        raise AssertionError(e)

    def fn(self, name, args):
        if name == "IF":
            c = self.truth(self.ev(args[0]))
            if c:
                return self.ev(args[1])
            return self.ev(args[2]) if len(args) > 2 else False
        if name == "IFERROR":
            try:
                v = self.ev(args[0])
                if isinstance(v, _ErrVal):
                    raise Err(v.name)
                return v
            except Err:
                return self.ev(args[1])
        if name in ("AND", "OR"):
            vals = [self.truth(self.ev(a)) for a in args]
            return all(vals) if name == "AND" else any(vals)
        if name == "NOT":
            return not self.truth(self.ev(args[0]))
        if name in ("ISNUMBER", "ISBLANK", "ISTEXT"):
            a = args[0]
            try:
                v = self.value(a[1]) if a[0] == "ref" else self.ev(a)
            except Err:
                return False
            if isinstance(v, _ErrVal):
                return False
            if name == "ISNUMBER":
                return isinstance(v, (int, float)) and not isinstance(v, bool)
            if name == "ISBLANK":
                return v is None
            return isinstance(v, str)
        if name == "N":
            v = self.ev(args[0])
            if isinstance(v, bool):
                return float(v)
            return float(v) if isinstance(v, (int, float)) else 0.0
        if name == "ABS":
            return abs(self.num(self.ev(args[0])))
        if name in self.stubs:
            return self.stubs[name]([self.ev(a) for a in args])
        raise AssertionError(f"no stub for {name}")


def _row_cells(r, inputs):
    """The template's formulas for row r (CT..CW, CY, CZ, AV) plus inputs;
    an input given for CT / CU replaces the default formula."""
    from openpyxl import Workbook
    wb = Workbook()
    ws = wb.active
    bmp._populate_infiltration(ws, r)
    for sev, col in bmp.TYPE_CHECK_COLS.items():
        ws.cell(r, col).value = bmp._type_check_formula(r, sev)
    cells = {f"{c}{r}": ws[f"{c}{r}"].value for c in ("CT", "CU", "CV", "CW", "CY", "CZ")}
    cells[f"AV{r}"] = bmp._sizing_check_formula(r)
    cells.update({f"{k}{r}": v for k, v in inputs.items()})
    return cells


CDA = "CDA-INF"
SDA = "SDA-1"
CDA_P = "'CDA_Proposed'!$%s$4:$%s$103"
KSAT_BY_HSG = {"A": 4.8, "B": 1.0, "C": 0.2, "D": 0.06}    # PARAMS_Ksat
BMP2_K = {9: "Trench", 10: "Basin"}                         # PARAMS_BMP2 rows


def _stubs(cda_total=3000, bmp_area=600, structural_on_cda=1, hsg="B", eta_r=0.4):
    """Each stub asserts on its ranges and criteria, so a formula change
    cannot silently get a plausible value meant for another lookup."""
    def col(c):
        return CDA_P % (c, c)

    def index(args):
        rng, k, c = args[0], args[1], args[2]
        assert rng.text == "PARAMS_BMP2" and c == 5 and k in BMP2_K, (rng.text, k, c)
        return eta_r

    def vlookup(args):
        key, rng, c, exact = args[0], args[1].text, args[2], args[3]
        assert exact is False, args
        if rng == "PARAMS_Ksat":
            assert c == 2, args
            if key not in KSAT_BY_HSG:
                raise Err("#N/A")
            return KSAT_BY_HSG[key]
        assert (key, rng, c) == (CDA, "'Area_Summary'!$A$28:$D$47", 4), args
        return cda_total

    def sumifs(args):
        assert isinstance(args[0], Rng) and args[0].text == col("E"), args
        pairs = {args[i].text: args[i + 1] for i in range(1, len(args), 2)}
        if pairs == {col("C"): "BMP", col("B"): SDA, col("A"): CDA}:
            return bmp_area                          # the CDA's BMP land cover
        assert set(pairs) == {col("A"), col("D")} and pairs[col("A")] == CDA, args
        assert pairs[col("D")] in KSAT_BY_HSG, args  # the CDA's area on one HSG
        return cda_total if pairs[col("D")] == hsg else 0.0

    def countifs(args):
        assert [a.text if isinstance(a, Rng) else a for a in args] == [
            "$C$6:$C$55", CDA, "$D$6:$D$55", "<>Planted Trees",
            "$D$6:$D$55", "<>Preserve Trees", "$D$6:$D$55", "<>"], args
        return structural_on_cda

    return {"INDEX": index, "VLOOKUP": vlookup, "SUMIFS": sumifs, "COUNTIFS": countifs}


def _av(inputs, **stub_kw):
    base = {"A": "INF-1", "B": SDA, "C": CDA, "D": bmp.INF_TYPE, "CF": 403.75}
    base.update(inputs)
    sheet = Sheet(_row_cells(ROW, base), _stubs(**stub_kw))
    return sheet.value(f"AV{ROW}"), sheet


def test_blank_sub_type_has_no_type_check_message():
    """A blank sub-type has no PARAMS row (no credit, as for every PARAMS
    type): CT reads "" (not the HSG default), CV / CW are "", no Type Check
    rule fires, and AV is "—"."""
    av, sh = _av({"E": None, "CR": 600, "CS": 4})
    assert sh.value(f"CT{ROW}") == ""
    assert sh.value(f"CU{ROW}") == ""
    assert (sh.value(f"CV{ROW}"), sh.value(f"CW{ROW}")) == ("", "")
    assert (sh.value(f"CY{ROW}"), sh.value(f"CZ{ROW}")) == ("", "")
    assert av == "—"


@pytest.mark.parametrize("inputs,want", [
    # The BmpTypes trench: HSG B default Ksat 1.0, ηr 0.40 → no message.
    ({"E": "Trench", "CR": 600, "CS": 4}, "—"),
    # Real Excel: trench Ksat 0.05 → Ksat < 0.1.
    ({"E": "Trench", "CR": 600, "CS": 4, "CT": 0.05}, bmp.INF_KSAT_MIN_MSG),
    # Real Excel: basin d 1.6 > dmax 0.5·3 = 1.5.
    ({"E": "Basin", "CR": 1000, "CS": 1.6, "CT": 0.5}, bmp.INF_DMAX_MSG),
    # Real Excel: trench ηr 0 → ηr ≤ 0.
    ({"E": "Trench", "CR": 600, "CS": 4, "CU": 0}, bmp.INF_ETA_MSG),
    # Real Excel: text Ksat.
    ({"E": "Trench", "CR": 600, "CS": 4, "CT": "abc"}, bmp.INF_KSAT_TEXT_MSG),
    # Real Excel: basin d 2.5, Ksat 1 → dmax 3, ponding > 2 ft.
    ({"E": "Basin", "CR": 600, "CS": 2.5, "CT": 1}, bmp.INF_BASIN_POND_MSG),
    # ηr typed as a percentage: Ksat 100 keeps d ≤ dmax, so the ⚠ shows.
    ({"E": "Trench", "CR": 600, "CS": 4, "CT": 100, "CU": 40}, bmp.INF_ETA_PCT_MSG),
    # A basin ignores ηr.
    ({"E": "Basin", "CR": 600, "CS": 1, "CT": 1, "CU": 40}, "—"),
    ({"E": "Basin", "CR": None, "CS": 1, "CT": 1}, bmp.INF_SA_MISSING_MSG),
])
def test_sizing_check(inputs, want):
    assert _av(inputs)[0] == want


def test_cda_and_footprint_warnings():
    row = {"E": "Basin", "CR": 600, "CS": 1, "CT": 1}
    assert _av(row, cda_total=2 * 43560)[0] == bmp.INF_CDA_MSG
    assert _av(row, bmp_area=0)[0] == bmp.NO_BMP_COVER_MSG
    assert _av(row, bmp_area=500)[0] == bmp.INF_FOOTPRINT_MSG
    assert _av(row, structural_on_cda=2)[0] == bmp.SHARED_CDA_MSG


def test_trench_values_match_excel():
    _av_, sh = _av({"E": "Trench", "CR": 500, "CS": 2, "CT": 0.5})
    assert sh.value(f"CV{ROW}") == pytest.approx(3.75)
    assert sh.value(f"CW{ROW}") == pytest.approx(420.75)
    _av_, sh = _av({"E": "Basin", "CR": 500, "CS": 2, "CT": 0.5})
    assert sh.value(f"CV{ROW}") == pytest.approx(1.5)
    assert sh.value(f"CW{ROW}") == pytest.approx(1020.75)


def test_default_ksat_follows_the_cda_hsg():
    """CT's default is PARAMS_Ksat for the CDA's worst HSG: on C soil the
    trench's Ksat is 0.2, so dmax = 0.2·3/0.4 = 1.5 < d 4."""
    av, sh = _av({"E": "Trench", "CR": 600, "CS": 4}, hsg="C")
    assert sh.value(f"CT{ROW}") == pytest.approx(0.2)
    assert av == bmp.INF_DMAX_MSG
    _av_, sh = _av({"E": "Trench", "CR": 600, "CS": 4}, hsg=None)
    assert sh.value(f"CT{ROW}") == 0        # no HSG: VLOOKUP #N/A → IFERROR 0
