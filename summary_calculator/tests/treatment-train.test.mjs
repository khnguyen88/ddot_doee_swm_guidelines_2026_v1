// Treatment trains (template BMP cols CD..CH) and the one-CDA-per-structural-
// BMP rule (col AV). Mirrors the official DOEE General Retention Compliance
// Calculator '2. BMP Data': P (own CDA), Q = Σ upstream U, R = P + Q,
// T = MIN(Rv, R) (+ trees, uncapped), U = MAX(R − T, 0).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  trainOutputs, trainChecks, sharedCdaBmps, bmpWarnings, TRAIN,
  rvProvidedPerBmp, rvProvidedPerSda, swrvComplianceRows, swrvComplianceTableRows,
} from '../src/aggregate.mjs';
import { parseWorkbook } from '../src/parse.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const XLSX = new Function(
  (await readFile(join(__dirname, '..', 'lib', 'sheetjs-bundle.js'), 'utf8')) + '; return XLSX;')();
async function parseRootSample(name) {
  const bytes = await readFile(join(__dirname, '..', '..', name));
  return parseWorkbook(XLSX.read(new Uint8Array(bytes), { type: 'array' }));
}
const approx = (a, b, tol = 1e-3) =>
  assert.ok(Math.abs(a - b) < tol, `${a} !≈ ${b} (tol ${tol})`);

// Wet swale: Sv = pool + ED, Rv = 1.0·Sv here so the numbers are simple.
const params = {
  bmpDesign: { 'Wet Swale / —': { retMultiplier: 1.0 } },
  rv: { 'Impervious Vehicular': 0.95, 'BMP': 0.95, 'Natural (Woods)': 0, 'Compacted (Open Space)': 0.25 },
  treeCredits: { 'T-1 Large': 10 },
};
// Each CDA: 12/1.7/0.95 · P sf of impervious → P = area·0.95·1.7/12.
const cda = (cdaId, sf) => ({ cdaId, landUse: 'Impervious Vehicular', postIn: sf });
const ws = (name, cdaId, sv, downstream = null, sdaId = 'SDA-1') =>
  ({ name, sdaId, cdaId, type: 'Wet Swale', subType: '—',
     wetSwale: { poolVol: sv, edVol: 0 }, downstream });
const P = (sf) => sf * 0.95 * 1.7 / 12;

test('chain A → B: A overflows, B receives U_A, B capped at P_B + Q_B', () => {
  const bmps = [ws('A', 'C1', 100, 'B'), ws('B', 'C2', 1000)];
  const cdas = [cda('C1', 1200), cda('C2', 1200)];
  const [a, b] = trainOutputs(bmps, cdas, params);
  approx(a.maxCredit, P(1200));                 // P_A = 161.5
  approx(a.upstreamIn, 0);
  approx(a.maxToBmp, P(1200));
  approx(a.rvApplied, 100);                      // T_A = MIN(100, 161.5)
  approx(a.remaining, P(1200) - 100);           // U_A = 61.5
  assert.equal(a.trainCheck, TRAIN.OK);
  approx(b.upstreamIn, P(1200) - 100);          // Q_B
  approx(b.maxToBmp, 2 * P(1200) - 100);        // R_B = 223
  approx(b.rvApplied, 2 * P(1200) - 100);       // T_B = MIN(1000, 223)
  approx(b.remaining, 0);
  assert.deepEqual(b.upstreamFrom, ['A']);
  assert.equal(b.trainCheck, '');
});

test('chain order does not matter (downstream listed first)', () => {
  const bmps = [ws('B', 'C2', 1000), ws('A', 'C1', 100, 'b')];   // case-insensitive
  const cdas = [cda('C1', 1200), cda('C2', 1200)];
  const [b] = trainOutputs(bmps, cdas, params);
  approx(b.rvApplied, 2 * P(1200) - 100);
});

test('three-BMP chain sums through', () => {
  const bmps = [ws('A', 'C1', 0, 'B'), ws('B', 'C2', 0, 'C'), ws('C', 'C3', 1e6)];
  const cdas = [cda('C1', 1200), cda('C2', 1200), cda('C3', 1200)];
  const out = trainOutputs(bmps, cdas, params);
  approx(out[2].upstreamIn, 2 * P(1200));
  approx(out[2].rvApplied, 3 * P(1200));
});

test('CDA-less BMP receiving upstream volume: R = upstream only', () => {
  const bmps = [ws('A', 'C1', 100, 'B'), ws('B', null, 1000)];
  const out = trainOutputs(bmps, [cda('C1', 1200)], params);
  approx(out[1].maxToBmp, P(1200) - 100);
  approx(out[1].rvApplied, P(1200) - 100);
});

test('CDA-less BMP with nothing routed in: DOEE R = 0 → no structural credit', () => {
  const out = trainOutputs([ws('B', null, 1000)], [], params);
  assert.equal(out[0].maxToBmp, null);
  assert.equal(out[0].remaining, null);
  approx(out[0].rvApplied, 0);
  // Trees keep their credit (DOEE tree rows are uncapped).
  const t = { ...ws('B', null, 1000), trees: { plantedLarge: 2 } };
  approx(trainOutputs([t], [], { ...params, treeCredits: { 'T-1 Large': 10 } })[0].rvApplied, 20);
});

test('trees stay outside the cap and do not consume R', () => {
  const b = { ...ws('B', 'C2', 1000), trees: { plantedSmall: 0, plantedLarge: 0,
    preservedSmall: 0, preservedLarge: 0, preservedSpecial: 0, preservedHeritage: 0 } };
  const bmps = [ws('A', 'C1', 100, 'B'), b];
  const out = trainOutputs(bmps, [cda('C1', 1200), cda('C2', 1200)],
    { ...params, treeCredits: { 'T-1 Small': 5 } });
  approx(out[1].rvApplied, 2 * P(1200) - 100);
});

test('guards: itself, not found, not unique, tree sender, tree target', () => {
  const tree = { name: 'T', sdaId: 'SDA-1', cdaId: null, type: 'Planted Trees',
    trees: { plantedSmall: 1 }, downstream: 'A' };
  const bmps = [
    ws('A', 'C1', 100, 'a'), ws('B', 'C2', 100, 'Nope'), ws('D', 'C3', 100, 'Dup'),
    ws('Dup', 'C4', 100), ws('dup', 'C5', 100), tree, ws('E', 'C6', 100, 'T'),
  ];
  assert.deepEqual(trainChecks(bmps), [
    TRAIN.SELF, TRAIN.NOT_FOUND, TRAIN.NOT_UNIQUE, '', '', TRAIN.TREE_SENDER, TRAIN.TREE_TARGET,
  ]);
  assert.equal(TRAIN.SELF, '⚠ Downstream BMP is itself');
  assert.equal(TRAIN.NOT_FOUND, '⚠ Downstream BMP not found');
  assert.equal(TRAIN.LOOP, '⚠ Treatment-train loop');
});

test('self-routed row receives nothing and stays capped at P', () => {
  const out = trainOutputs([ws('A', 'C1', 1000, 'A')], [cda('C1', 1200)], params);
  approx(out[0].upstreamIn, 0);
  approx(out[0].rvApplied, P(1200));
});

test('2-loop and 5-loop: members flagged, receive no upstream volume', () => {
  const two = [ws('A', 'C1', 1000, 'B'), ws('B', 'C2', 1000, 'A')];
  assert.deepEqual(trainChecks(two), [TRAIN.LOOP, TRAIN.LOOP]);
  const out = trainOutputs(two, [cda('C1', 1200), cda('C2', 1200)], params);
  approx(out[0].upstreamIn, 0); approx(out[1].upstreamIn, 0);
  const names = ['A', 'B', 'C', 'D', 'E'];
  const five = names.map((n, i) => ws(n, `C${i}`, 10, names[(i + 1) % 5]));
  assert.deepEqual(trainChecks(five), names.map(() => TRAIN.LOOP));
});

test('a row leading into a loop is ✓ but the loop member receives nothing', () => {
  const bmps = [ws('X', 'C0', 0, 'A'), ws('A', 'C1', 1000, 'B'), ws('B', 'C2', 1000, 'A')];
  assert.deepEqual(trainChecks(bmps), [TRAIN.OK, TRAIN.LOOP, TRAIN.LOOP]);
  const out = trainOutputs(bmps, [cda('C0', 1200), cda('C1', 1200), cda('C2', 1200)], params);
  approx(out[1].upstreamIn, 0);
});

test('cross-SDA train: retention counts in each BMP\'s own SDA', () => {
  const bmps = [ws('A', 'C1', 100, 'B', 'SDA-1'), ws('B', 'C2', 1000, null, 'SDA-2')];
  const per = rvProvidedPerSda(bmps, [cda('C1', 1200), cda('C2', 1200)], params);
  approx(per['SDA-1'], 100);
  approx(per['SDA-2'], 2 * P(1200) - 100);
});

test('no downstream anywhere: identical to the old per-BMP cap', () => {
  const bmps = [ws('A', 'C1', 1000), ws('B', 'C2', 10)];
  const out = rvProvidedPerBmp(bmps, [cda('C1', 1200), cda('C2', 1200)], params);
  approx(out[0].rvCf, P(1200));
  approx(out[1].rvCf, 10);
});

test('sharedCdaBmps: structural rows on one CDA (case-insensitive); trees exempt', () => {
  const tree = { name: 'T', sdaId: 'SDA-1', cdaId: 'C1', type: 'Planted Trees', trees: {} };
  const bmps = [ws('A', 'C1', 1), ws('B', 'c1', 1), ws('C', 'C2', 1), tree, ws('D', null, 1)];
  assert.deepEqual(sharedCdaBmps(bmps).map(b => b.name), ['A', 'B']);
  const w = bmpWarnings(bmps, [], params);
  assert.ok(w.some(s => s.startsWith('A: ⚠ CDA shared with another BMP')));
  assert.ok(!w.some(s => s.startsWith('T:')));
});

test('bmpWarnings lists treatment-train problems', () => {
  const w = bmpWarnings([ws('A', 'C1', 1, 'Nope')], [cda('C1', 1200)], params);
  assert.deepEqual(w, ['A: ⚠ Downstream BMP not found (Downstream BMP = "Nope")']);
  // A CDA that is not listed: R = 0, reported like template col AV.
  assert.deepEqual(bmpWarnings([ws('A', 'C1', 1)], [], params),
    ['A: ⚠ CDA not listed on Area_Summary: no retention credit']);
});

// ─── TwoMethods sample — hand-checked (see workbook/sample_two_methods.py) ──

test('TwoMethods: P, Q, R, T, U for both trains', async () => {
  const d = await parseRootSample('SW_Required_Provided_DOEE_EISA438_SAMPLE_TwoMethods.xlsx');
  const by = Object.fromEntries(trainOutputs(d.bmps, d.cdas, d.params).map((o, i) => [d.bmps[i].name, o]));
  for (const n of ['BMP-01-BIO-A', 'BMP-02-BIO-B']) {
    approx(by[n].maxCredit, 423.9375);
    approx(by[n].upstreamIn, 0);
    approx(by[n].maxToBmp, 423.9375);
    approx(by[n].rvApplied, 234.375);
    approx(by[n].remaining, 189.5625);
    assert.equal(by[n].trainCheck, TRAIN.OK);
  }
  approx(by['BMP-03-SW-DOEE'].maxCredit, 269.16667);
  approx(by['BMP-03-SW-DOEE'].upstreamIn, 189.5625);
  approx(by['BMP-03-SW-DOEE'].maxToBmp, 458.72917);
  approx(by['BMP-03-SW-DOEE'].rvUncapped, 536.016);
  approx(by['BMP-03-SW-DOEE'].rvApplied, 458.72917);
  approx(by['BMP-03-SW-DOEE'].remaining, 0);
  assert.deepEqual(by['BMP-03-SW-DOEE'].upstreamFrom, ['BMP-01-BIO-A']);
  approx(by['BMP-04-SW-ACT'].maxToBmp, 458.72917);
  approx(by['BMP-04-SW-ACT'].rvUncapped, 353.616);
  approx(by['BMP-04-SW-ACT'].rvApplied, 353.616);
  approx(by['BMP-04-SW-ACT'].remaining, 105.11317);
  assert.deepEqual(bmpWarnings(d.bmps, d.cdas, d.params), []);
});

test('TwoMethods: SITE TOTAL 1,615 required / 1,281.095 provided', async () => {
  const d = await parseRootSample('SW_Required_Provided_DOEE_EISA438_SAMPLE_TwoMethods.xlsx');
  const rows = swrvComplianceRows(d.sdas, d.bmps, d.cdas, d.params, d.project.rainfallRetention);
  const { siteTotal } = swrvComplianceTableRows(rows);
  approx(siteTotal.swrvReqCf, 1615);
  approx(siteTotal.rvProvidedCf, 1281.09517);
});

test('structural BMP without a usable CDA carries the template AV warning', async () => {
  const { NO_CDA_WARNING, CDA_NOT_LISTED_WARNING } = await import('../src/aggregate.mjs');
  assert.equal(NO_CDA_WARNING, '⚠ No CDA: no retention credit');
  assert.equal(CDA_NOT_LISTED_WARNING, '⚠ CDA not listed on Area_Summary: no retention credit');
  const tree = { name: 'T', sdaId: 'SDA-1', cdaId: null, type: 'Planted Trees', trees: { plantedLarge: 1 } };
  const out = trainOutputs([ws('A', null, 100), ws('B', 'CX', 100), ws('C', 'C1', 100), tree],
    [cda('C1', 1200)], params);
  assert.deepEqual(out.map(o => o.noCreditWarning),
    [NO_CDA_WARNING, CDA_NOT_LISTED_WARNING, null, null]);
  // Fed from upstream: R = Q, no warning.
  const fed = trainOutputs([ws('U', 'C1', 100, 'D'), ws('D', null, 1000)], [cda('C1', 1200)], params);
  assert.equal(fed[1].noCreditWarning, null);
});

test('tree row with its own CDA: U = R − first tree class credit (official T on that row)', () => {
  const tree = { name: 'T', sdaId: 'SDA-1', cdaId: 'C1', type: 'Planted Trees', trees: { plantedLarge: 2, plantedSmall: 1 } };
  const [o] = trainOutputs([tree], [cda('C1', 1200)], { ...params, treeCredits: { 'T-1 Small': 5, 'T-1 Large': 10 } });
  // DOEE order: planted small first → T on the tree's own row = 1 × 5.
  approx(o.remaining, P(1200) - 5);
});
