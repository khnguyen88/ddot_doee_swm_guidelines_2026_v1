import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadParsed, SAMPLES, approx } from './helpers.mjs';
import { buildCompContext, buildCompModel } from '../src/comp-model.mjs';

const two = loadParsed(SAMPLES.two);
const ctxTwo = buildCompContext(two);
const model = (ctx, name) => buildCompModel(ctx, ctx.bmps.find(b => b.name === name));
const ret = (m) => m.sections.find(s => s.id === 'retention');
const val = (m, key) => ret(m).lines.find(l => l.key === key).value;

test('retention: TwoMethods BMP-01-BIO-A hand values (Sv, P, U)', () => {
  const m = model(ctxTwo, 'BMP-01-BIO-A');
  approx(val(m, 'saAvg'), 150, 1e-9);
  approx(val(m, 'svMedia'), 159.375, 1e-9);
  approx(val(m, 'svPond'), 75, 1e-9);
  approx(val(m, 'sv'), 234.375, 1e-9);
  approx(val(m, 'rvStruct'), 234.375, 1e-9);
  approx(val(m, 'P'), 423.9375, 1e-9);
  approx(val(m, 'qUpstream'), 0, 1e-9);
  approx(val(m, 'R'), 423.9375, 1e-9);
  approx(val(m, 'rvApplied'), 234.375, 1e-9);
  approx(val(m, 'remaining'), 189.5625, 1e-9);
  assert.equal(val(m, 'downstream'), 'BMP-03-SW-DOEE');
  assert.equal(val(m, 'trainCheck'), '✓');
  assert.equal(val(m, 'capApplies'), 'Y');
  approx(m.values.sv, 234.375, 1e-9);
  approx(m.values.remaining, 189.5625, 1e-9);
});

test('retention: P equation inputs are the CDA land cover and PARAMS Rv', () => {
  const m = model(ctxTwo, 'BMP-01-BIO-A');
  assert.equal(m.inputs.aImpVeh, 3000);
  assert.equal(m.inputs.aBmp, 150);
  assert.equal(m.inputs.rvImpVeh, 0.95);
  assert.equal(m.inputs.rvNatural, 0);
  const p = ret(m).lines.find(l => l.key === 'P');
  assert.match(p.equation, /1\.7 \/ 12/);
});

test('retention: every Excel input line has its key in model.inputs', () => {
  const m = model(ctxTwo, 'BMP-01-BIO-A');
  for (const l of ret(m).lines.filter(l => l.cell === 'in')) assert.ok(l.key in m.inputs, l.key);
  assert.ok(ret(m).lines.every(l => l.key && l.cell));
});

test('retention: no CDA and nothing routed in → no structural credit (capApplies N, R and U blank)', () => {
  const p = structuredClone(two);
  const b = p.bmps.find(x => x.name === 'BMP-01-BIO-A');
  b.cdaId = null;
  b.downstream = null;
  const m = model(buildCompContext(p), 'BMP-01-BIO-A');
  assert.equal(val(m, 'capApplies'), 'N');
  assert.equal(val(m, 'R'), null);
  assert.equal(val(m, 'remaining'), null);
  approx(val(m, 'rvApplied'), 0, 1e-9);
  assert.equal(m.avResult, '⚠ No CDA: no retention credit');
  // A CDA id that is not on CDA_Proposed / Area_Summary: same R = 0, own message.
  b.cdaId = 'CDA-NOT-THERE';
  const m2 = model(buildCompContext(p), 'BMP-01-BIO-A');
  approx(val(m2, 'rvApplied'), 0, 1e-9);
  assert.equal(m2.avResult, '⚠ CDA not listed on Area_Summary: no retention credit');
});
const trail = loadParsed(SAMPLES.trail);

test('retention: Trail SW-PA-A (PP Enhanced) hand values', () => {
  const m = model(buildCompContext(trail), 'SW-PA-A');
  // Sv = 21,964 × (1 × 0.4 + 4.8 × 0.083) = 17,536.0576
  approx(val(m, 'sv'), 17536.0576, 1e-6);
  approx(val(m, 'rvStruct'), 17536.0576, 1e-6);
  approx(val(m, 'P'), 4099.946667, 1e-5);
  approx(val(m, 'rvApplied'), 4099.946667, 1e-5);
  approx(val(m, 'remaining'), 0, 1e-9);
  assert.match(ret(m).lines.find(l => l.key === 'sv').equation, /Ap × \(dp × η_r \+ Ksat × t_f\)/);
});

test('retention: PP Underdrained Enhanced uses the official C67 form', () => {
  const p = structuredClone(trail);
  const b = p.bmps.find(x => x.name === 'SW-PA-A');
  b.subType = 'Underdrained Enhanced';
  b.pp.dSump = 0.5;
  const m = model(buildCompContext(p), 'SW-PA-A');
  // 21,964 × (0.5 × 0.4 + 4.8 × 0.083) + 5 × 21,964 / 100 = 14,241.4576
  approx(val(m, 'rvStruct'), 14241.4576, 1e-6);
  assert.match(ret(m).lines.find(l => l.key === 'rvStruct').equation, /5 × Ap \/ 100/);
});
test('retention: TwoMethods BMP-03-SW-DOEE (DOEE Eq. 3.23) hand values', () => {
  const m = model(ctxTwo, 'BMP-03-SW-DOEE');
  approx(val(m, 'saAvg'), 560, 1e-9);
  approx(val(m, 'svMedia'), 333.36, 1e-9);
  approx(val(m, 'svPond'), 560, 1e-9);
  approx(val(m, 'svDoee'), 893.36, 1e-9);
  approx(val(m, 'slope'), 0.01, 1e-12);
  assert.equal(val(m, 'nCd'), 2);
  approx(val(m, 'fullBase'), 100, 1e-9);
  approx(val(m, 'wedge'), 256, 1e-9);
  approx(val(m, 'sv'), 893.36, 1e-9);
  approx(val(m, 'rvStruct'), 536.016, 1e-9);
  approx(val(m, 'qUpstream'), 189.5625, 1e-9);
  approx(val(m, 'R'), 458.729166667, 1e-6);
  approx(val(m, 'rvApplied'), 458.729166667, 1e-6);
  approx(val(m, 'remaining'), 0, 1e-9);
  assert.match(ret(m).lines.find(l => l.key === 'qUpstream').note, /BMP-01-BIO-A/);
});

test('retention: TwoMethods BMP-04-SW-ACT (Actual, truncated wedge) hand values', () => {
  const m = model(ctxTwo, 'BMP-04-SW-ACT');
  // wedge = N·w·X·(H − S·X/2) = 2·4·40·(1 − 0.01·40/2) = 256
  approx(val(m, 'wedge'), 256, 1e-9);
  approx(val(m, 'sv'), 589.36, 1e-9);
  approx(val(m, 'rvStruct'), 353.616, 1e-9);
  approx(val(m, 'R'), 458.729166667, 1e-6);
  approx(val(m, 'rvApplied'), 353.616, 1e-9);
  approx(val(m, 'remaining'), 105.113166667, 1e-6);
  assert.match(ret(m).lines.find(l => l.key === 'wedge').equation, /X·\(H − S·X\/2\)/);
  assert.match(ret(m).lines.find(l => l.key === 'sv').note, /confirm acceptance with the DOEE reviewer/);
});

test('retention: Actual with invert DS ≥ US falls back to DOEE and warns', () => {
  const p = structuredClone(two);
  const b = p.bmps.find(x => x.name === 'BMP-04-SW-ACT');
  b.swale.invDs = 100.5;
  const m = model(buildCompContext(p), 'BMP-04-SW-ACT');
  assert.equal(val(m, 'wedge'), null);
  approx(val(m, 'sv'), 893.36, 1e-9);
  assert.ok(m.warnings.some(w => /no check-dam wedge/.test(w)));
});
