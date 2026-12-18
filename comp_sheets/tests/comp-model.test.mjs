import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadParsed, SAMPLES, assertClean } from './helpers.mjs';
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

// PP Standard on the current template: PARAMS row 43 (n_reservoir 0.4; the
// retention multiplier and drawdown are "—"), official '3.5 Permeable
// Pavement' C65 Sv, C67 Rv = 5·Ap/100, C63/C64 drawdown "Not Applicable".
const blankParams = loadParsed('SW_Required_Provided_DOEE_EISA438.xlsx').params;
function ppStandard(dReservoir) {
  const p = structuredClone(two);
  p.params = structuredClone(blankParams);
  p.bmps.push({ name: 'PP-STD', type: 'Permeable Pavement', subType: 'Standard', cdaId: 'CDA-PPSTD', sdaId: 'SDA-1',
                downstream: null, blankLabels: ['PP d_sump (ft)'],
                pp: { sa: 1000, dReservoir, dSump: 0, ksat: 0.5 } });
  // Its own CDA, large enough that the Max BMP Credit does not bind (a BMP
  // with no CDA earns no structural credit: DOEE R = 0).
  const row = { cdaId: 'CDA-PPSTD', sdaId: 'SDA-1', landUse: 'Impervious Vehicular', hsg: 'D', postIn: 1e6, areaIn: 1e6 };
  p.cdas.push(row);
  p.cdaProposed.push({ ...row });
  return p;
}
const ppLine = (m, key) => m.sections.flatMap(s => s.lines).find(l => l.key === key);

test('buildCompModels: PP Standard (current template PARAMS) builds a comp sheet', () => {
  assert.ok(blankParams.bmpDesign['Permeable Pavement / Standard'], 'template has PARAMS row 43');
  const { models, unsupported } = buildCompModels(ppStandard(1.0));
  assert.ok(!unsupported.some(u => u.name === 'PP-STD'));
  const m = models.find(x => x.bmpName === 'PP-STD');
  assert.equal(m.kind, 'pp');
  assertClean(m);
  // Sv = 1000 × (1.0 × 0.4 + 0.5 × 0.083) = 441.5; Rv = 5 × 1000 / 100 = 50
  assert.ok(Math.abs(ppLine(m, 'sv').value - 441.5) < 1e-9);
  assert.ok(Math.abs(ppLine(m, 'rvStruct').value - 50) < 1e-9);
  assert.match(ppLine(m, 'rvStruct').equation, /Rv = 5 × Ap \/ 100/);
  assert.match(ppLine(m, 'rvStruct').note, /C67 \(Standard\)/);
  assert.equal(ppLine(m, 'rvApplied').value, 50);
  const td = ppLine(m, 'td');
  assert.equal(td.value, null);
  assert.match(td.substituted, /Not applicable \(Standard\)/);
  assert.doesNotMatch(td.substituted, /Ksat = 0/);
  assert.equal(ppLine(m, 'chkTd').check, 'N/A');
  assert.equal(ppLine(m, 'chkReservoir').check, 'OK');
  assert.equal(m.avResult, '✓');
  assert.equal(ppLine(m, 'av').check, 'OK');
  // The PARAMS multiplier is "—" for Standard and not used: blank, not a stray "—" string.
  assert.equal(m.inputs.retMult, null);
  assert.match(ppLine(m, 'retMult').note, /not used for Standard/i);
});

test('buildCompModels: PP Standard with dp 0.5 fails the 1 ft reservoir depth', () => {
  const m = buildCompModels(ppStandard(0.5)).models.find(x => x.bmpName === 'PP-STD');
  assertClean(m);
  assert.equal(ppLine(m, 'chkReservoir').check, 'NG');
  assert.equal(m.avResult, '✗ d_gravel < 1 ft');
});

test('buildCompModels: PP Standard in an old workbook (no PARAMS row 43) is listed, not a crash', () => {
  const p = ppStandard(1.0);
  delete p.params.bmpDesign['Permeable Pavement / Standard'];
  const { models, unsupported } = buildCompModels(p);
  assert.ok(!models.some(x => x.bmpName === 'PP-STD'));
  assert.match(unsupported.find(x => x.name === 'PP-STD').reason, /not in PARAMS/);
});
