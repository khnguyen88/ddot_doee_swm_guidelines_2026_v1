import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ROOT, XLSX, SAMPLES, loadParsed } from './helpers.mjs';
import { buildCompModels } from '../src/comp-model.mjs';
import { KIND_FILE } from '../src/comp-util.mjs';
import { SIZING_RULES, SIZING_RULE_ROWS } from '../src/comp-checks.mjs';

const EXCEL_ONLY = new Set(['fbUs', 'fbDs']);     // workbook/comp_sheets.py EXCEL_ONLY
const TITLE_ONLY = ['by', 'checked', 'date'];

function blankNames(kind) {
  const buf = readFileSync(resolve(ROOT, 'comp_sheets', 'blanks', `comp-${KIND_FILE[kind]}.xlsx`));
  const names = (XLSX.read(buf, { type: 'buffer' }).Workbook?.Names || []).map(n => n.Name);
  const pick = (p) => new Set(names.filter(n => n.startsWith(p)).map(n => n.slice(p.length)));
  return { in: pick('in_'), cs: pick('cs_'), ck: pick('ck_') };
}

const sorted = (it) => [...it].sort();

// BmpTypes holds the Green Roof / Infiltration rows (not in SAMPLES).
const BMP_TYPES = 'SW_Required_Provided_DOEE_EISA438_SAMPLE_BmpTypes.xlsx';
const models = [...Object.values(SAMPLES), BMP_TYPES].flatMap(f => buildCompModels(loadParsed(f)).models);

for (const kind of ['bio', 'swale', 'pp', 'gr', 'inf']) {
  test(`blank-sync: ${kind} blank names equal the model keys`, () => {
    const b = blankNames(kind);
    // A BMP with no CDA has no detention lines (one text line), so compare
    // only BMPs with a CDA; fill-xlsx still accepts the smaller input set.
    const ofKind = models.filter(m => m.kind === kind && m.cdaId);
    assert.ok(ofKind.length > 0, `no ${kind} model in the samples`);
    for (const m of ofKind) {
      const lines = m.sections.flatMap(s => s.lines).filter(l => l.key);
      assert.deepEqual(sorted(new Set([...Object.keys(m.inputs), ...TITLE_ONLY])), sorted(b.in), `${m.bmpName} in_`);
      const cs = new Set(lines.filter(l => l.cell === 'cs').map(l => l.key));
      assert.deepEqual(sorted(cs), sorted([...b.cs].filter(k => !EXCEL_ONLY.has(k))), `${m.bmpName} cs_`);
      const ck = new Set(lines.filter(l => l.check !== null).map(l => l.key));
      assert.deepEqual(sorted(ck), sorted(b.ck), `${m.bmpName} ck_`);
    }
  });
}

test('blank-sync: SIZING_RULES equals PARAMS_BMPSizingRules (template PARAMS rows 85–90)', () => {
  const wb = XLSX.read(readFileSync(resolve(ROOT, SAMPLES.two)), { type: 'buffer' });
  const ws = wb.Sheets.PARAMS;
  const cols = ['saCdaMin', 'saCdaMax', 'minPond', 'minMedia', 'minGravel', 'minFb', 'maxSlope', 'minCleanouts'];
  SIZING_RULE_ROWS.forEach((key, k) => {
    const r = 85 + k;
    const fromSheet = Object.fromEntries(cols.map((c, j) => {
      const v = ws[XLSX.utils.encode_cell({ r: r - 1, c: j + 1 })]?.v;
      return [c, typeof v === 'number' ? v : null];
    }));
    assert.deepEqual(SIZING_RULES[key], fromSheet, `PARAMS row ${r} (${key})`);
  });
  // PP Standard shares the "PP Enhanced / Standard" row (template AV pp_row).
  assert.deepEqual(SIZING_RULES['Permeable Pavement / Standard'], SIZING_RULES['Permeable Pavement / Enhanced']);
  assert.ok(!SIZING_RULE_ROWS.includes('Permeable Pavement / Standard'));
});
