"""The committed repo-root workbooks must match what the generator builds.

The three browser apps' tests load these files directly (they are the single
source of truth for test fixtures), so a stale committed sample means the app
tests exercise old template behaviour. openpyxl output is not byte-stable
(docProps timestamps), so this compares sheet names plus every cell's value or
formula text, sheet by sheet.

If this fails, regenerate and commit:

    python -m workbook
    python -m workbook.sample
    python -m workbook.sample_trail
    python -m workbook.sample_two_methods
    python -m workbook.sample_bmp_types
"""
from pathlib import Path

import pytest
from openpyxl import load_workbook

from workbook import sample, sample_trail, sample_two_methods, sample_bmp_types
from workbook.__main__ import DEFAULT_OUTPUT, build_workbook


def _cell_text(v):
    # ArrayFormula / DataTableFormula objects carry the formula in .text.
    return getattr(v, "text", v)


def _snapshot(wb):
    out = {}
    for ws in wb.worksheets:
        cells = {}
        for row in ws.iter_rows():
            for c in row:
                if c.value is not None:
                    cells[c.coordinate] = _cell_text(c.value)
        out[ws.title] = cells
    return out


def _diff(committed, fresh):
    msgs = []
    if list(committed) != list(fresh):
        msgs.append(f"sheet order: committed={list(committed)} fresh={list(fresh)}")
    for name in fresh:
        a, b = committed.get(name, {}), fresh[name]
        for coord in sorted(set(a) | set(b)):
            if a.get(coord) != b.get(coord):
                msgs.append(f"{name}!{coord}: committed={a.get(coord)!r} fresh={b.get(coord)!r}")
    return msgs


def _build_sample(mod, tmp_path):
    original = mod.OUTPUT
    mod.OUTPUT = tmp_path / original.name
    try:
        return load_workbook(mod.build_sample()), original
    finally:
        mod.OUTPUT = original


@pytest.mark.parametrize("mod", [sample, sample_trail, sample_two_methods, sample_bmp_types],
                         ids=["MinnesotaAve", "Trail", "TwoMethods", "BmpTypes"])
def test_committed_sample_matches_generator(mod, tmp_path):
    fresh, committed_path = _build_sample(mod, tmp_path)
    assert committed_path.exists(), f"missing {committed_path.name}"
    diffs = _diff(_snapshot(load_workbook(committed_path)), _snapshot(fresh))
    assert not diffs, (f"{committed_path.name} is stale ({len(diffs)} cells differ); "
                       "regenerate it. First diffs:\n" + "\n".join(diffs[:20]))


def test_committed_blank_template_matches_generator(tmp_path):
    out = tmp_path / "blank.xlsx"
    build_workbook().save(out)
    committed = Path(DEFAULT_OUTPUT)
    assert committed.exists()
    diffs = _diff(_snapshot(load_workbook(committed)), _snapshot(load_workbook(out)))
    assert not diffs, (f"{committed.name} is stale ({len(diffs)} cells differ); "
                       "regenerate it. First diffs:\n" + "\n".join(diffs[:20]))
