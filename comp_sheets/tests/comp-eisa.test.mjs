import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadParsed, SAMPLES, approx } from './helpers.mjs';
import { buildCompContext, buildCompModel } from '../src/comp-model.mjs';
import { eisaBmpStorage } from '../src/aggregate.mjs';

const two = loadParsed(SAMPLES.two);
const model = (p, name) => { const ctx = buildCompContext(p); return buildCompModel(ctx, ctx.bmps.find(b => b.name === name)); };
const eisa = (m) => m.sections.find(s => s.id === 'eisa');
const val = (m, key) => eisa(m).lines.find(l => l.key === key).value;

// TwoMethods: BMP-01/02-BIO are Enhanced w/ Underdrain (d_sump 0.417 ft) →
// AT = 0.41667 × 0.4 × 150 = 25; the swales have no underdrain → AS.
const TWO_TOTAL = 25 + 25 + 458.7291666666667 + 353.61600000000016;

test('eisa: underdrained bioretention credits only the storage below the pipe (AT)', () => {
  const m = model(two, 'BMP-01-BIO-A');
  approx(val(m, 'rvReservoir'), (1 - 0.25 - 4 / 12) * 0.4 * 150, 1e-9);
  approx(val(m, 'eisaCredit'), 25, 1e-9);
  approx(val(m, 'eisaSiteTotal'), TWO_TOTAL, 1e-6);
  approx(val(m, 'eisaShare'), 25 / TWO_TOTAL, 1e-9);
  approx(m.values.eisaCredit, 25, 1e-9);
  assert.match(eisa(m).lines.find(l => l.key === 'eisaCredit').substituted, /UD = Y/);
});

test('eisa: no underdrain → credit is Rv applied (AS)', () => {
  const m = model(two, 'BMP-03-SW-DOEE');
  approx(val(m, 'rvReservoir'), 1 * 0.4 * 320, 1e-9);
  approx(val(m, 'eisaCredit'), 458.7291666666667, 1e-9);
  const p = structuredClone(two);
  p.bmps.find(x => x.name === 'BMP-01-BIO-A').bio.underdrain = 'N';
  approx(val(model(p, 'BMP-01-BIO-A'), 'eisaCredit'), 234.375, 1e-9);
});

test('eisa: underdrain → credit is d_sump·η_gravel·SA_bot', () => {
  const p = structuredClone(two);
  const b = p.bmps.find(x => x.name === 'BMP-01-BIO-A');
  b.bio.underdrain = 'Y';
  b.bio.dSump = 0.25;
  const m = model(p, 'BMP-01-BIO-A');
  approx(val(m, 'rvReservoir'), 0.25 * 0.4 * 150, 1e-9);
  approx(val(m, 'eisaCredit'), 15, 1e-9);
});

test('eisa: permeable pavement credits Rv applied', () => {
  const trail = loadParsed(SAMPLES.trail);
  const m = model(trail, 'SW-PA-A');
  approx(val(m, 'eisaCredit'), 4099.946667, 1e-5);
});

test('eisa: site total is the same credit the summary deck uses (eisaBmpStorage)', () => {
  for (const f of Object.values(SAMPLES)) {
    const p = loadParsed(f);
    const ctx = buildCompContext(p);
    const deckTotal = eisaBmpStorage(p.bmps, p.cdas, p.params).reduce((s, r) => s + r.rvCf, 0);
    const m = buildCompModel(ctx, ctx.bmps.find(b => ['Bioretention', 'Dry Swale', 'Permeable Pavement'].includes(b.type)));
    approx(val(m, 'eisaSiteTotal'), deckTotal, 1e-9, f);
  }
});
