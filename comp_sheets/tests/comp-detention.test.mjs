import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadParsed, SAMPLES, approx } from './helpers.mjs';
import { buildCompContext, buildCompModel } from '../src/comp-model.mjs';

const two = loadParsed(SAMPLES.two);
const model = (p, name) => { const ctx = buildCompContext(p); return buildCompModel(ctx, ctx.bmps.find(b => b.name === name)); };
const det = (m) => m.sections.find(s => s.id === 'detention');
const val = (m, key) => det(m).lines.find(l => l.key === key).value;

test('detention: TwoMethods CDA-1 (BMP-01-BIO-A)', () => {
  const m = model(two, 'BMP-01-BIO-A');
  approx(val(m, 'cnPre'), 98, 1e-9);
  approx(val(m, 'cnPost'), 98, 1e-9);
  approx(val(m, 'daDet'), 3150, 1e-9);
  approx(val(m, 'svCda'), 234.375, 1e-9);
  approx(val(m, 'sPost'), 1000 / 98 - 10, 1e-12);
  approx(val(m, 'q2Post'), 2.90771, 1e-5);
  approx(val(m, 'q2Adj'), 2.01485, 1e-5);
  approx(val(m, 'cn2Adj'), 88.8586, 1e-4);
  assert.equal(val(m, 'det2'), 'Yes');
  approx(val(m, 'q15Adj'), 4.09997, 1e-5);
  approx(val(m, 'cn15Adj'), 90.0144, 1e-4);
  assert.equal(val(m, 'det15'), 'No');
  assert.ok(det(m).lines.every(l => l.check === null));
});

test('detention: TwoMethods CDA-3 storage covers the 2-yr runoff (AdjQ 0, AdjCN 0)', () => {
  const m = model(two, 'BMP-03-SW-DOEE');
  approx(val(m, 'cnPost'), 76.588, 1e-3);
  approx(val(m, 'q2Adj'), 0, 1e-12);
  assert.equal(val(m, 'cn2Adj'), 0);
  assert.equal(val(m, 'det2'), 'No');
  approx(val(m, 'q15Adj'), 1.5180, 1e-4);
  approx(val(m, 'cn15Adj'), 61.1206, 1e-4);
});

test('detention: no CDA → one text line, no inputs', () => {
  const p = structuredClone(two);
  p.bmps.find(b => b.name === 'BMP-01-BIO-A').cdaId = null;
  const m = model(p, 'BMP-01-BIO-A');
  assert.equal(det(m).lines.length, 1);
  assert.match(det(m).lines[0].note, /No CDA/);
});

test('detention: Tidal MS4 waives the 2-yr check only (official 3. Detention AD7)', () => {
  const p = structuredClone(two);
  p.project.ms4 = 'Tidal MS4';
  const m = model(p, 'BMP-01-BIO-A');
  assert.equal(val(m, 'ms4'), 'Tidal MS4');
  assert.equal(val(m, 'det2'), 'No');           // AdjCN 88.9 > 70, but waived
  assert.equal(val(m, 'det15'), 'No');
  const line = det(m).lines.find(l => l.key === 'det2');
  assert.match(line.equation, /Tidal MS4/);
  assert.equal(val(model(two, 'BMP-01-BIO-A'), 'ms4'), 'Non-tidal MS4');
});
