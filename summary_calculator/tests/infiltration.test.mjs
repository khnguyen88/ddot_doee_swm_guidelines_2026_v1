// Infiltration — official SWMP-BMP Calc '3.8 Infiltration' C40:C50
// (Guidebook §3.8.4 Eqs. 3.11-3.16, §3.8.8 Rv = Sv):
//   C47 dmax = IF(C46="Basin", Ksat·td, Ksat·td/ηr)       td = 3 d (C45)
//   C48 = IF(d <= dmax, "Within range", "Out of Range")
//   C49 Sv = IF(C46="Basin", SA·(d + Ksat·tf), SA·(ηr·d + Ksat·tf))   tf = 0.083 d (C44)
//   C50 Rv = C49. E43: Ksat must exceed 0.1 ft/d.
// General Retention '2. BMP Data' F "Infiltration", S = Sv, T = MIN(S, R).
// Template: CR SA, CS d, CT Ksat (HSG default), CU ηr (PARAMS_BMP2 0.40),
// CV dmax, CW Sv; AO = CW, AQ = AO·1, AS = MIN(AQ, R).
// Expected values: the BmpTypes sample recalculated in Excel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  rvProvidedPerBmp, bmpParamWarning, PARAM_BMP_TYPES, infiltrationInputs,
} from '../src/aggregate.mjs';
import {
  infiltrationDmax, infiltrationSv, defaultKsat,
  INF_TF_DAYS, INF_TD_DAYS, INF_MIN_KSAT, INF_BASIN_SUBTYPE, INF_TRENCH_SUBTYPE, INF_BASIN_MAX_POND_FT, INF_CDA_MAX_AC,
} from '../src/calc.mjs';
import { parseWorkbook, isInvalidNumber } from '../src/parse.mjs';
import {
  renderBmpSheets, INF_SA_MISSING, INF_D_MISSING, INF_KSAT_TEXT, INF_ETA, INF_KSAT_MIN, INF_DMAX,
  INF_BASIN_POND, INF_CDA, INF_FOOTPRINT, INF_KSAT_DEFAULT, NO_BMP_COVER, INF_ETA_PCT,
} from '../src/render.mjs';

const approx = (a, b, tol = 1e-3) =>
  assert.ok(Math.abs(a - b) < tol, `${a} !≈ ${b} (tol ${tol})`);

const __dirname = dirname(fileURLToPath(import.meta.url));
const XLSX = new Function(
  (await readFile(join(__dirname, '..', 'lib', 'sheetjs-bundle.js'), 'utf8')) + '; return XLSX;')();
async function readRootSample(name) {
  const bytes = await readFile(join(__dirname, '..', '..', `SW_Required_Provided_DOEE_EISA438_SAMPLE_${name}.xlsx`));
  return XLSX.read(new Uint8Array(bytes), { type: 'array', sheetStubs: true });
}
const parseRootSample = async (name) => parseWorkbook(await readRootSample(name));
const template = async () => XLSX.read(
  await readFile(join(__dirname, '..', '..', 'SW_Required_Provided_DOEE_EISA438.xlsx')),
  { type: 'buffer', sheetStubs: true, cellFormula: true });
const INF = 'Infiltration';
const of = (d, name) => d.bmps.find(b => b.name === name);
const esc = (m) => m.replace(/</g, '&lt;').replace(/>/g, '&gt;');
const BAD = Object.freeze({ invalid: 'text', text: 'n/a' });

test('calc: Infiltration constants = SWMP-BMP Calc 3.8 C44 / C45 / E43; Guidebook §3.8.1 / §3.8.4', () => {
  assert.equal(INF_TF_DAYS, 0.083);
  assert.equal(INF_TD_DAYS, 3);
  assert.equal(INF_MIN_KSAT, 0.1);
  assert.equal(INF_BASIN_SUBTYPE, 'Basin');
  assert.equal(INF_TRENCH_SUBTYPE, 'Trench');
  assert.equal(INF_BASIN_MAX_POND_FT, 2);
  assert.equal(INF_CDA_MAX_AC, 2);
});

test('calc: SA 500, d 2, Ksat 0.5, ηr 0.4 → Trench 3.75 / 420.75, Basin 1.5 / 1020.75 (Excel)', () => {
  const i = { sa: 500, d: 2, ksat: 0.5, etaR: 0.4 };
  approx(infiltrationDmax({ ...i, subType: 'Trench' }).value, 3.75);
  approx(infiltrationSv({ ...i, subType: 'Trench' }).value, 420.75);
  approx(infiltrationDmax({ ...i, subType: 'Basin' }).value, 1.5);
  approx(infiltrationSv({ ...i, subType: 'Basin' }).value, 1020.75);
  assert.equal(infiltrationDmax({ ...i, subType: 'Trench' }).withinRange, true);
  assert.equal(infiltrationDmax({ ...i, subType: 'Basin' }).withinRange, false);
});

test('calc: invalid or zero inputs behave as the template CV / CW do', () => {
  const i = { sa: 500, d: 2, ksat: 0.5, etaR: 0.4, subType: 'Trench' };
  // Text Ksat: CV / CW #VALUE! → "" (no dmax, Sv 0 under N()).
  assert.equal(infiltrationDmax({ ...i, ksat: BAD }).value, null);
  assert.equal(infiltrationSv({ ...i, ksat: BAD }).value, 0);
  // Text ηr on a trench: same; a basin does not use ηr.
  assert.equal(infiltrationSv({ ...i, etaR: BAD }).value, 0);
  approx(infiltrationSv({ ...i, etaR: BAD, subType: 'Basin' }).value, 1020.75);
  // ηr 0 on a trench: dmax #DIV/0! → "", Sv = SA·Ksat·tf.
  assert.equal(infiltrationDmax({ ...i, etaR: 0 }).value, null);
  approx(infiltrationSv({ ...i, etaR: 0 }).value, 500 * 0.5 * 0.083);
  // Blank SA / d read 0.
  assert.equal(infiltrationSv({ ...i, sa: null }).value, 0);
  for (const k of ['sub', 'eval']) {
    assert.doesNotMatch(infiltrationSv({ ...i, sa: 333.3, d: 1.1 }).steps[0][k], /\d\.\d{7,}/);
  }
});

test('calc: defaultKsat covers Infiltration Trench / Basin (template CT)', () => {
  const cdaRows = [{ cdaId: 'C', hsg: 'B', postIn: 10 }, { cdaId: 'C', hsg: 'C', postIn: 5 }];
  const ksatTable = { A: 4.8, B: 1, C: 0.2, D: 0.06 };
  for (const subType of ['Trench', 'Basin']) {
    assert.equal(defaultKsat({ bmpType: INF, subType, cdaId: 'C', cdaRows, ksatTable }), 0.2);
  }
  assert.equal(defaultKsat({ bmpType: INF, subType: '', cdaId: 'C', cdaRows, ksatTable }), 0);
});

test('PARAM_BMP_TYPES includes Infiltration', () => {
  assert.ok(PARAM_BMP_TYPES.has(INF));
});

test('parse: BmpTypes Infiltration rows read CR..CU by header label; default cells read null', async () => {
  const d = await parseRootSample('BmpTypes');
  const rows = d.bmps.filter(b => b.type === INF);
  assert.deepEqual(rows.map(b => [b.name, b.cdaId, b.subType, b.downstream, b.infiltration]), [
    ['BMP-11-INF-TR', 'CDA-INF-1', 'Trench', null, { sa: 600, d: 4, ksat: null, etaR: null }],
    ['BMP-12-INF-BA', 'CDA-INF-2', 'Basin', null, { sa: 1000, d: 1.2, ksat: 0.5, etaR: null }],
  ]);
  assert.equal(of(d, 'BMP-01-GC').downstream, 'BMP-11-INF-TR');
});

test('parse: older samples have no infiltration sub-object', async () => {
  for (const name of ['MinnesotaAve', 'Trail', 'TwoMethods']) {
    const d = await parseRootSample(name);
    assert.ok(d.bmps.every(b => b.infiltration === undefined), name);
  }
});

test('parse: text in Ksat / ηr is an invalid number; a user formula reads its cached value', async () => {
  const wb = await readRootSample('BmpTypes');
  const s = wb.Sheets.BMP;
  // Rows 16 / 17 are the trench and the basin.
  s.CT16 = { t: 's', v: 'n/a' };
  s.CU17 = { t: 's', v: 'abc' };
  const d = parseWorkbook(wb);
  assert.ok(isInvalidNumber(of(d, 'BMP-11-INF-TR').infiltration.ksat));
  assert.ok(isInvalidNumber(of(d, 'BMP-12-INF-BA').infiltration.etaR));
  const wb2 = await readRootSample('BmpTypes');
  wb2.Sheets.BMP.CT16 = { t: 'n', v: 0.8, f: '1.6/2' };          // the user's own formula
  wb2.Sheets.BMP.CU16 = { t: 'n', v: 0.35, f: '0.7/2' };
  wb2.Sheets.BMP.CT17 = { t: 'n', v: 0.2, f: 'IFERROR(VLOOKUP("C",PARAMS_Ksat,2,FALSE),0)' };
  const d2 = parseWorkbook(wb2);
  assert.deepEqual(of(d2, 'BMP-11-INF-TR').infiltration, { sa: 600, d: 4, ksat: 0.8, etaR: 0.35 });
  assert.equal(of(d2, 'BMP-12-INF-BA').infiltration.ksat, null);   // mentions PARAMS_Ksat: the default
});

test('infiltrationInputs: entered values, else the HSG Ksat and the PARAMS ηr', async () => {
  const d = await parseRootSample('BmpTypes');
  const tr = infiltrationInputs(of(d, 'BMP-11-INF-TR'), d.cdas, d.params);
  assert.deepEqual(tr, { sa: 600, d: 4, ksat: 1, etaR: 0.4, ksatDefault: true, etaRDefault: true });
  const ba = infiltrationInputs(of(d, 'BMP-12-INF-BA'), d.cdas, d.params);
  assert.deepEqual(ba, { sa: 1000, d: 1.2, ksat: 0.5, etaR: 0.4, ksatDefault: false, etaRDefault: true });
});

test('Excel parity: BmpTypes Infiltration Sv (AO), Rv (AQ), Max Credit (AR), R (CF), Rv applied (AS)', async () => {
  const d = await parseRootSample('BmpTypes');
  const out = rvProvidedPerBmp(d.bmps, d.cdas, d.params);
  const want = {
    // The trench receives the grass channel's U = 2,904.1667 − 205.
    'BMP-11-INF-TR': [1009.8, 403.75, 403.75 + 2699.16667],
    'BMP-12-INF-BA': [1241.5, 1416.66667, 1416.66667],
  };
  for (const [name, [sv, max, r]] of Object.entries(want)) {
    const o = out.find(b => b.name === name);
    approx(o.svCf, sv);
    approx(o.rvUncappedCf, sv);
    approx(o.maxCreditCf, max);
    approx(o.maxToBmpCf, r);
    approx(o.rvCf, sv);
    assert.equal(bmpParamWarning(of(d, name), d.params), null);
  }
  approx(out.find(b => b.name === 'BMP-01-GC').remainingCf, 2699.16667);
});

test('Infiltration: unknown sub-type → no credit; without the train the trench is capped at its own P', async () => {
  const d = await parseRootSample('BmpTypes');
  const base = of(d, 'BMP-11-INF-TR');
  const bad = { ...base, subType: '' };
  assert.match(bmpParamWarning(bad, d.params), /not in PARAMS — no credit/);
  assert.equal(rvProvidedPerBmp([bad], d.cdas, d.params)[0].rvCf, 0);
  approx(rvProvidedPerBmp([base], d.cdas, d.params)[0].rvCf, 403.75);
});

test('deck: one Infiltration page per BMP with the dmax / Sv equations and citations', async () => {
  const d = await parseRootSample('BmpTypes');
  const pages = renderBmpSheets(d.project, d.bmps, d.cdas, d.params).filter(p => p.includes('— Infiltration'));
  assert.equal(pages.length, 2);
  const tr = pages.find(x => x.includes('BMP-11-INF-TR'));
  assert.match(tr, /Eq\. 3\.11/);
  assert.match(tr, /Eq\. 3\.12/);
  assert.match(tr, /= 7\.50 ft/);
  assert.match(tr, /= 1009\.80 cf/);
  assert.match(tr, /Within range/);
  assert.ok(tr.includes(INF_KSAT_DEFAULT));          // HSG B default
  assert.match(tr, /HSG B/);
  assert.match(tr, /authoritative/);
  assert.match(tr, /§3\.8/);
  assert.match(tr, /C47/);
  assert.match(tr, /C49/);
  const ba = pages.find(x => x.includes('BMP-12-INF-BA'));
  assert.match(ba, /Eq\. 3\.15/);
  assert.match(ba, /Eq\. 3\.16/);
  assert.match(ba, /= 1\.50 ft/);
  assert.match(ba, /= 1241\.50 cf/);
  assert.ok(!ba.includes(INF_KSAT_DEFAULT));
  assert.doesNotMatch(ba, /cs-warn/);
  for (const pg of pages) assert.doesNotMatch(pg, /null|undefined|NaN/);
});

test('deck: Infiltration ✗ / ⚠ checks', async () => {
  const d = await parseRootSample('BmpTypes');
  const tr = of(d, 'BMP-11-INF-TR');
  const ba = of(d, 'BMP-12-INF-BA');
  const render = (bmp, cdas = d.cdas) => renderBmpSheets(d.project, [bmp], cdas, d.params)[0];
  const w = (b, x) => ({ ...b, infiltration: { ...b.infiltration, ...x } });
  assert.ok(render(w(ba, { sa: null })).includes(INF_SA_MISSING));
  assert.ok(render(w(ba, { d: null })).includes(INF_D_MISSING));
  assert.ok(render(w(ba, { ksat: BAD })).includes(INF_KSAT_TEXT));
  assert.ok(render(w(tr, { etaR: BAD })).includes(esc(INF_ETA)));
  assert.ok(render(w(tr, { etaR: 0 })).includes(esc(INF_ETA)));
  assert.ok(!render(w(ba, { etaR: BAD })).includes(esc(INF_ETA)));    // a basin does not use ηr
  // ηr typed as a percentage (40 for 0.40): ⚠ on a trench only.
  assert.ok(render(w(tr, { etaR: 40, ksat: 100 })).includes(esc(INF_ETA_PCT)));
  assert.ok(!render(w(tr, { etaR: 0.4 })).includes(esc(INF_ETA_PCT)));
  assert.ok(!render(w(ba, { etaR: 40 })).includes(esc(INF_ETA_PCT)));
  assert.ok(render(w(ba, { ksat: 0.09 })).includes(esc(INF_KSAT_MIN)));
  assert.ok(render(w(ba, { ksat: 0 })).includes(esc(INF_KSAT_MIN)));
  assert.ok(!render(w(ba, { ksat: 0.1 })).includes(esc(INF_KSAT_MIN)));
  // Basin d 1.6 > dmax 1.5: Out of Range; ponding ≤ 2 ft still.
  const deep = render(w(ba, { d: 1.6 }));
  assert.ok(deep.includes(esc(INF_DMAX)));
  assert.match(deep, /Out of Range/);
  assert.ok(!deep.includes(esc(INF_BASIN_POND)));
  // Basin d 2.5 with Ksat 1: dmax 3 OK, ponding > 2 ft.
  const pond = render(w(ba, { d: 2.5, ksat: 1 }));
  assert.ok(pond.includes(esc(INF_BASIN_POND)));
  assert.ok(!pond.includes(esc(INF_DMAX)));
  assert.ok(!render(w(tr, { d: 2.5 })).includes(esc(INF_BASIN_POND)));
  // Footprint and CDA size.
  assert.ok(render(w(ba, { sa: 900 })).includes(INF_FOOTPRINT));
  const noBmp = d.cdas.filter(c => !(c.cdaId === 'CDA-INF-2' && c.landUse === 'BMP'));
  assert.ok(render(ba, noBmp).includes(NO_BMP_COVER));
  const big = d.cdas.map(c => (c.cdaId === 'CDA-INF-2' && c.landUse === 'Compacted (Open Space)'
    ? { ...c, postIn: 2 * 43560 } : c));
  assert.ok(render(ba, big).includes(esc(INF_CDA)));
});

test('deck: a blank Infiltration sub-type shows no Ksat / ηr check (template CT "", AV "—")', async () => {
  const d = await parseRootSample('BmpTypes');
  const tr = of(d, 'BMP-11-INF-TR');
  const html = renderBmpSheets(d.project, [{ ...tr, subType: '' }], d.cdas, d.params)[0];
  assert.ok(html.includes('BMP-11-INF-TR'));
  for (const m of [INF_KSAT_MIN, INF_ETA, INF_ETA_PCT, INF_DMAX]) assert.ok(!html.includes(esc(m)), m);
});

test('deck Infiltration messages are the ones in the template Type Checks (BMP!CY ✗ / CZ ⚠)', async () => {
  const wb = await template();
  for (const r of ['6', '55']) {
    for (const m of [INF_SA_MISSING, INF_D_MISSING, INF_KSAT_TEXT, INF_ETA, INF_KSAT_MIN, INF_DMAX]) {
      assert.ok(wb.Sheets.BMP[`CY${r}`].f.includes(`"${m}"`), `${r}: ${m}`);
    }
    for (const m of [INF_BASIN_POND, INF_ETA_PCT, INF_CDA, NO_BMP_COVER, INF_FOOTPRINT]) {
      assert.ok(wb.Sheets.BMP[`CZ${r}`].f.includes(`"${m}"`), `${r}: ${m}`);
    }
  }
});

test('calc Infiltration constants are the template ones (BMP!CV / CW / CY / CZ formulas)', async () => {
  const s = (await template()).Sheets.BMP;
  assert.ok(s.CV6.f.includes(`IF(E6="${INF_BASIN_SUBTYPE}",CT6*${INF_TD_DAYS},CT6*${INF_TD_DAYS}/CU6)`));
  assert.ok(s.CW6.f.includes(`CR6*(CS6+CT6*${INF_TF_DAYS})`));
  assert.ok(s.CW6.f.includes(`CR6*(CU6*CS6+CT6*${INF_TF_DAYS})`));
  assert.ok(s.CY6.f.includes(`N(CT6)<${INF_MIN_KSAT}`));
  assert.ok(s.CZ6.f.includes(`CS6>${INF_BASIN_MAX_POND_FT}`));
  assert.ok(s.CZ6.f.includes(`>=${INF_CDA_MAX_AC * 43560}`));
});
