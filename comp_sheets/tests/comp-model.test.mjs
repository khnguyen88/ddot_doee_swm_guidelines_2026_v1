import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadParsed, SAMPLES } from './helpers.mjs';
import { listCompSheetBmps, buildCompContext, buildCompModel, buildCompModels } from '../src/comp-model.mjs';
import { cuLine, cuNum, cuCheck } from '../src/comp-util.mjs';

const two = loadParsed(SAMPLES.two);
const minn = loadParsed(SAMPLES.minnesota);
const trail = loadParsed(SAMPLES.trail);

test('listCompSheetBmps: MinnesotaAve has 9 supported BMPs and lists the tree rows as unsupported', () => {
  const { supported, unsupported } = listCompSheetBmps(minn);
  assert.deepEqual(supported.map(b => b.name),
    ['BMP-02-A', 'BMP-02-B', 'BMP-03-A', 'BMP-04-A', 'BMP-05-A', 'BMP-05-S', 'BMP-06-A', 'BMP-07-A', 'BMP-08-A']);
  assert.ok(unsupported.length > 0);
  for (const u of unsupported) {
    assert.ok(u.reason.length > 0, u.name);
    assert.ok(!['Bioretention', 'Dry Swale', 'Permeable Pavement'].includes(u.type), u.name);
  }
});

test('listCompSheetBmps: TwoMethods 4, Trail 6', () => {
  assert.equal(listCompSheetBmps(two).supported.length, 4);
  assert.deepEqual(listCompSheetBmps(trail).supported.map(b => b.name),
    ['SW-PA-A', 'SW-PA-B', 'SW-PA-C', 'SW-BR-B', 'SW-BR-C', 'SW-BS-B']);
});

test('listCompSheetBmps: a sub-type with no PARAMS row (PP Standard in an old workbook) is unsupported', () => {
  const p = structuredClone(two);
  // Workbooks built before PARAMS row 43 have no Permeable Pavement / Standard row.
  delete p.params.bmpDesign['Permeable Pavement / Standard'];
  p.bmps.push({ name: 'PP-STD', type: 'Permeable Pavement', subType: 'Standard', cdaId: null, sdaId: 'SDA-1',
                downstream: null, blankLabels: [], pp: { sa: 100, dReservoir: 1, dSump: 0, ksat: null } });
  const { unsupported } = listCompSheetBmps(p);
  const u = unsupported.find(x => x.name === 'PP-STD');
  assert.match(u.reason, /not in PARAMS/);
});

test('buildCompModel: header fields and title inputs', () => {
  const ctx = buildCompContext(two);
  const bmp = two.bmps.find(b => b.name === 'BMP-03-SW-DOEE');
  const m = buildCompModel(ctx, bmp);
  assert.equal(m.kind, 'swale');
  assert.equal(m.typeLabel, 'Dry Swale');
  assert.equal(m.bmpName, 'BMP-03-SW-DOEE');
  assert.equal(m.cdaId, 'CDA-3');
  assert.equal(m.legacy, false);
  assert.equal(m.project.number, 'DTA-TM01');
  assert.deepEqual(
    { bmpId: m.inputs.bmpId, cdaId: m.inputs.cdaId, sdaId: m.inputs.sdaId, projectNumber: m.inputs.projectNumber },
    { bmpId: 'BMP-03-SW-DOEE', cdaId: 'CDA-3', sdaId: 'SDA-1', projectNumber: 'DTA-TM01' });
});

test('buildCompModels: one model per supported BMP, in sheet order', () => {
  const { models, unsupported } = buildCompModels(minn);
  assert.equal(models.length, 9);
  assert.equal(models[0].bmpName, 'BMP-02-A');
  assert.ok(Array.isArray(unsupported));
});

test('comp-util: number formatting, line defaults, verdicts', () => {
  assert.equal(cuNum(1234.5), '1,234.50');
  assert.equal(cuNum(null), '—');
  assert.equal(cuNum(0.0833, 3), '0.083');
  assert.equal(cuNum('Y'), 'Y');
  const l = cuLine('givens', { key: 'saTop', cell: 'in', value: 150 });
  assert.deepEqual(Object.keys(l).sort(),
    ['cell', 'check', 'equation', 'key', 'label', 'note', 'section', 'substituted', 'symbol', 'units', 'value'].sort());
  assert.equal(cuCheck(true), 'OK');
  assert.equal(cuCheck(false), 'NG');
  assert.equal(cuCheck(null), null);
});
