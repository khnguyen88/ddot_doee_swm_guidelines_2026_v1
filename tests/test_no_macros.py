"""Every workbook this repo generates must be macro-free.

Enterprise endpoint protection (Microsoft Defender for Endpoint ASR rules,
mail gateways, Office's "block macros from the internet") blocks or
quarantines files carrying VBA, XLM macro sheets, ActiveX, external links or
data connections. The template, the samples and the comp-sheet blanks are
handed to users and agencies directly, so none of them may contain those parts.
The populator's outputs are covered by populator/tests/macro-free.test.mjs.
"""
import re
import zipfile
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
WORKBOOKS = sorted(ROOT.glob("SW_Required_Provided_DOEE_EISA438*.xlsx")) + sorted(
    (ROOT / "comp_sheets" / "blanks").glob("*.xlsx")
)

ACTIVE_PART = re.compile(
    r"vbaProject|vbaData|customUI|activeX|macrosheets|dialogsheets|externalLinks|connections\.xml",
    re.I,
)


@pytest.mark.parametrize("path", WORKBOOKS, ids=lambda p: p.name)
def test_workbook_has_no_active_content(path):
    with zipfile.ZipFile(path) as z:
        names = z.namelist()
        assert [n for n in names if ACTIVE_PART.search(n)] == []
        ct = z.read("[Content_Types].xml").decode("utf-8")
        assert not re.search(r"macroEnabled|vbaProject", ct, re.I)
        for n in names:
            if re.match(r"xl/(drawings|worksheets)/.*\.(xml|vml)$", n):
                assert not re.search(r'\bmacro="[^"]+"', z.read(n).decode("utf-8", "replace")), n


def test_guard_found_workbooks():
    assert len(WORKBOOKS) >= 7
