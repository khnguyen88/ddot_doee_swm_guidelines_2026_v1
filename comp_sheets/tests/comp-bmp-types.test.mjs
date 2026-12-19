// The newer DOEE BMP types (BmpTypes sample) have no comp sheet yet: the app
// lists them as "BMPs without a comp sheet" and still builds the package.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadParsed } from './helpers.mjs';
import { listCompSheetBmps, buildCompModels, buildCompContext, buildCompModel } from '../src/comp-model.mjs';
import { renderCompPackage } from '../src/render-print.mjs';
import {
  trainOutputs, eisaBmpCredits, cdaCoverByLandUse, greenRoofWarnings, SHARED_CDA_WARNING, GR_D_MIN, GR_ETA1_TEXT,
  infiltrationWarnings, INF_DMAX, INF_KSAT_TEXT,
} from '../src/aggregate.mjs';
import { approx, assertClean } from './helpers.mjs';

// Not in helpers' SAMPLES: those tests expect every sample to have comp sheets.
const bt = loadParsed('SW_Required_Provided_DOEE_EISA438_SAMPLE_BmpTypes.xlsx');
const btTrain = trainOutputs(bt.bmps, bt.cdas, bt.params);
const btEisa = eisaBmpCredits(bt.bmps, bt.cdas, bt.params);

// The deck's CDA summary (summary_calculator render.mjs _cdaFor).
function cdaInfo(b) {
  const id = String(b.cdaId ?? '').toLowerCase();
  const rows = bt.cdas.filter(c => String(c.cdaId ?? '').toLowerCase() === id);
  if (!b.cdaId || !rows.length) return null;
  return { cdaId: b.cdaId, postIn: rows.reduce((s, c) => s + ((c.postIn ?? c.areaIn) || 0), 0),
    cover: cdaCoverByLandUse(bt.cdas, b.cdaId), rows };
}

function assertEngineParity(models) {
  for (const m of models) {
    const i = bt.bmps.findIndex(b => b.name === m.bmpName);
    const o = btTrain[i];
    assertClean(m);
    const line = (k) => m.sections[1].lines.find(l => l.key === k).value;
    approx(line('sv'), o.sv, 1e-9, `${m.bmpName} sv`);
    approx(line('rvStruct'), o.structuralRv, 1e-9, `${m.bmpName} rv`);
    assert.equal(m.values.rvApplied, o.rvApplied);
    assert.equal(m.values.R, o.maxToBmp);
    assert.equal(m.values.remaining, o.remaining);
    assert.equal(m.values.eisaCredit, btEisa[i].creditCf);
  }
}

test('BmpTypes: Grass Channel rows are listed as unsupported', () => {
  const { supported, unsupported } = listCompSheetBmps(bt);
  const gc = unsupported.filter(u => u.type === 'Grass Channel');
  assert.deepEqual(gc.map(u => [u.name, u.reason]), [
    ['BMP-01-GC', 'No comp sheet for Grass Channel'],
    ['BMP-02-GC-AM', 'No comp sheet for Grass Channel'],
  ]);
  assert.ok(supported.every(b => b.type !== 'Grass Channel'));
});

test('BmpTypes: building and rendering the comp package does not crash', () => {
  const { models, unsupported } = buildCompModels(bt);
  const html = renderCompPackage(models, { unsupported, project: bt.project, sourceName: 'BmpTypes' });
  assert.match(html, /BMPs without a comp sheet/);
  assert.match(html, /BMP-02-GC-AM/);
  assert.doesNotMatch(html, /undefined|NaN/);
});

test('BmpTypes: the Rainwater Harvesting row is listed as unsupported', () => {
  const { supported, unsupported } = listCompSheetBmps(bt);
  const rwh = unsupported.filter(u => u.type === 'Rainwater Harvesting');
  assert.deepEqual(rwh.map(u => [u.name, u.reason]), [
    ['BMP-03-RWH', 'No comp sheet for Rainwater Harvesting'],
  ]);
  assert.ok(supported.every(b => b.type !== 'Rainwater Harvesting'));
  const { models, unsupported: un } = buildCompModels(bt);
  const html = renderCompPackage(models, { unsupported: un, project: bt.project, sourceName: 'BmpTypes' });
  assert.match(html, /BMP-03-RWH/);
  assert.doesNotMatch(html, /undefined|NaN/);
});

test('BmpTypes: the Impervious Surface Disconnection rows are listed as unsupported', () => {
  const DISC = 'Impervious Surface Disconnection';
  const { supported, unsupported } = listCompSheetBmps(bt);
  const disc = unsupported.filter(u => u.type === DISC);
  assert.deepEqual(disc.map(u => [u.name, u.reason]), [
    ['BMP-04-DISC-D1AB', `No comp sheet for ${DISC}`],
    ['BMP-05-DISC-D1CD', `No comp sheet for ${DISC}`],
    ['BMP-06-DISC-D2', `No comp sheet for ${DISC}`],
    ['BMP-07-DISC-D3', `No comp sheet for ${DISC}`],
  ]);
  assert.ok(supported.every(b => b.type !== DISC));
  const { models, unsupported: un } = buildCompModels(bt);
  const html = renderCompPackage(models, { unsupported: un, project: bt.project, sourceName: 'BmpTypes' });
  assert.match(html, /BMP-07-DISC-D3/);
  assert.doesNotMatch(html, /undefined|NaN/);
});

test('BmpTypes: the Green Roof rows get comp sheets whose Sv / Rv equal the engine', () => {
  const GR = 'Green Roof';
  const { supported, unsupported } = listCompSheetBmps(bt);
  assert.ok(unsupported.every(u => u.type !== GR));
  assert.deepEqual(supported.filter(b => b.type === GR).map(b => b.name),
    ['BMP-08-GR-EXT', 'BMP-09-GR-INT', 'BMP-10-GR-IRR']);
  const { models, unsupported: un } = buildCompModels(bt);
  const gr = models.filter(m => m.kind === 'gr');
  assert.equal(gr.length, 3);
  assertEngineParity(gr);
  // Hand values, SWMP-BMP Calc '3.2' C35: SA·(d·ŋ1 + DL·ŋ2)/12, × 0.5 irrigated.
  const sv = (n) => gr.find(m => m.bmpName === n).values.sv;
  approx(sv('BMP-08-GR-EXT'), 2000 * (4 * 0.1) / 12, 1e-9);
  approx(sv('BMP-09-GR-INT'), 3000 * (8 * 0.1 + 1 * 0.15) / 12, 1e-9);
  approx(sv('BMP-10-GR-IRR'), 2500 * (12 * 0.2) / 12 * 0.5, 1e-9);
  const html = renderCompPackage(models, { unsupported: un, project: bt.project, sourceName: 'BmpTypes' });
  assert.match(html, /BMP-10-GR-IRR · Green Roof/);
  assert.match(html, /§3\.2/);
  assert.doesNotMatch(html, /undefined|NaN/);
});

test('BmpTypes: the green roof Sizing Check is the engine rule order (CY, shared CDA, CZ, else —)', () => {
  const ctx = buildCompContext(bt);
  for (const b of bt.bmps.filter(x => x.type === 'Green Roof')) {
    const m = buildCompModel(ctx, b);
    const cda = cdaInfo(b);
    const w = greenRoofWarnings(b, cda, bt.cdas).map(x => x.split(' — ')[0]);
    const expected = w.find(x => x.startsWith('✗'))
      ?? (ctx.shared.has(b) ? SHARED_CDA_WARNING : w.find(x => x.startsWith('⚠')) ?? '—');
    assert.equal(m.avResult, expected, b.name);
    const av = m.sections.find(s => s.id === 'checks').lines.find(l => l.key === 'av');
    assert.equal(av.check, expected === '—' ? 'OK' : expected.startsWith('✗') ? 'NG' : 'WARN');
  }
});

test('BmpTypes: green roof hand cases (all pass; thin media; text ŋ1)', () => {
  assert.deepEqual(buildCompModels(bt).models.filter(m => m.kind === 'gr').map(m => m.avResult), ['—', '—', '—']);
  const p = loadParsed('SW_Required_Provided_DOEE_EISA438_SAMPLE_BmpTypes.xlsx');
  const thin = p.bmps.find(b => b.name === 'BMP-08-GR-EXT');
  thin.greenRoof = { ...thin.greenRoof, d: 2 };
  const text = p.bmps.find(b => b.name === 'BMP-09-GR-INT');
  text.greenRoof = { ...text.greenRoof, eta1: Object.freeze({ invalid: 'text', text: 'abc' }) };
  const { models, unsupported } = buildCompModels(p);
  const m = models.find(x => x.bmpName === 'BMP-08-GR-EXT');
  assert.equal(m.avResult, GR_D_MIN);
  assert.equal(m.sections.find(s => s.id === 'checks').lines.find(l => l.key === 'chkD').check, 'NG');
  const u = unsupported.find(x => x.name === 'BMP-09-GR-INT');
  assert.ok(u && u.reason.startsWith(GR_ETA1_TEXT), u?.reason);
});

test('BmpTypes: the Infiltration rows get comp sheets whose Sv / Rv equal the engine', () => {
  const INF = 'Infiltration';
  const { supported, unsupported } = listCompSheetBmps(bt);
  assert.ok(unsupported.every(u => u.type !== INF));
  assert.deepEqual(supported.filter(b => b.type === INF).map(b => b.name), ['BMP-11-INF-TR', 'BMP-12-INF-BA']);
  const { models, unsupported: un } = buildCompModels(bt);
  const inf = models.filter(m => m.kind === 'inf');
  assert.equal(inf.length, 2);
  assertEngineParity(inf);
  const m = (n) => inf.find(x => x.bmpName === n);
  // SWMP-BMP Calc '3.8' C49: Trench SA·(ηr·d + Ksat·tf), Basin SA·(d + Ksat·tf).
  const trKsat = m('BMP-11-INF-TR').inputs.ksat;
  approx(m('BMP-11-INF-TR').values.sv, 600 * (0.4 * 4 + trKsat * 0.083), 1e-9);
  approx(m('BMP-12-INF-BA').values.sv, 1000 * (1.2 + 0.5 * 0.083), 1e-9);
  // C47 dmax: Trench Ksat·3/ηr, Basin Ksat·3.
  const chk = (x, k) => x.sections.find(s => s.id === 'checks').lines.find(l => l.key === k);
  approx(chk(m('BMP-12-INF-BA'), 'dmax').value, 1.5, 1e-9);
  approx(chk(m('BMP-11-INF-TR'), 'dmax').value, trKsat * 3 / 0.4, 1e-9);
  const html = renderCompPackage(models, { unsupported: un, project: bt.project, sourceName: 'BmpTypes' });
  assert.match(html, /BMP-12-INF-BA · Infiltration/);
  assert.match(html, /§3\.8/);
  assert.doesNotMatch(html, /undefined|NaN/);
});

test('BmpTypes: the infiltration Sizing Check is the engine rule order (CY, shared CDA, CZ, else —)', () => {
  const ctx = buildCompContext(bt);
  for (const b of bt.bmps.filter(x => x.type === 'Infiltration')) {
    const m = buildCompModel(ctx, b);
    const w = infiltrationWarnings(b, cdaInfo(b), bt.cdas, bt.params).map(x => x.split(' — ')[0]);
    const expected = w.find(x => x.startsWith('✗'))
      ?? (ctx.shared.has(b) ? SHARED_CDA_WARNING : w.find(x => x.startsWith('⚠')) ?? '—');
    assert.equal(m.avResult, expected, b.name);
  }
});

test('BmpTypes: infiltration hand cases (too deep; text Ksat)', () => {
  const p = loadParsed('SW_Required_Provided_DOEE_EISA438_SAMPLE_BmpTypes.xlsx');
  const deep = p.bmps.find(b => b.name === 'BMP-12-INF-BA');
  deep.infiltration = { ...deep.infiltration, d: 1.8 };
  const text = p.bmps.find(b => b.name === 'BMP-11-INF-TR');
  text.infiltration = { ...text.infiltration, ksat: Object.freeze({ invalid: 'text', text: 'abc' }) };
  const { models, unsupported } = buildCompModels(p);
  const m = models.find(x => x.bmpName === 'BMP-12-INF-BA');
  assert.equal(m.avResult, INF_DMAX);
  const chk = m.sections.find(s => s.id === 'checks').lines.find(l => l.key === 'chkDmax');
  assert.equal(chk.check, 'NG');
  assert.equal(chk.value, 'Out of Range');
  const u = unsupported.find(x => x.name === 'BMP-11-INF-TR');
  assert.ok(u && u.reason.startsWith(INF_KSAT_TEXT), u?.reason);
});
