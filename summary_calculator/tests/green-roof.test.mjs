// Green Roof — official SWMP-BMP Calc '3.2 Green Roof' C29:C36 (Guidebook
// §3.2.4 Eq. 3.1, §3.2.8 Rv = Sv):
//   C35 Sv = C29·((C30·C31) + (C32·C33))/12, × 0.5 when C34 = "Irrigated"
//   SA (C29), media depth d in inches (C30), media MWR ŋ1 (C31, baseline
//   default 0.10), drainage layer DL in inches (C32, 0 when combined),
//   drainage MWR ŋ2 (C33, baseline default 0.0). C36 Rv = C35.
// General Retention '2. BMP Data' F "Green Roof", T = MIN(1·S, R).
// Template: CI..CM inputs, CN = Sv, AO = CN, AQ = AO·1, AS = MIN(AQ, R).
// Expected values: the BmpTypes sample recalculated in Excel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { rvProvidedPerBmp, bmpParamWarning, PARAM_BMP_TYPES } from '../src/aggregate.mjs';
import {
  greenRoofSv, GR_ETA1_DEFAULT, GR_ETA2_DEFAULT, GR_IRRIGATED_FACTOR, GR_MIN_MEDIA_IN, GR_IRRIGATED_SUBTYPE,
} from '../src/calc.mjs';
import { parseWorkbook } from '../src/parse.mjs';
import {
  renderBmpSheets, GR_SA_MISSING, GR_D_MISSING, GR_D_MIN, GR_CDA_RATIO, GR_NO_BMP_COVER, GR_FOOTPRINT,
  GR_MWR_DEFAULT,
} from '../src/render.mjs';

const approx = (a, b, tol = 1e-3) =>
  assert.ok(Math.abs(a - b) < tol, `${a} !≈ ${b} (tol ${tol})`);

const __dirname = dirname(fileURLToPath(import.meta.url));
const XLSX = new Function(
  (await readFile(join(__dirname, '..', 'lib', 'sheetjs-bundle.js'), 'utf8')) + '; return XLSX;')();
async function parseRootSample(name) {
  const bytes = await readFile(join(__dirname, '..', '..', `SW_Required_Provided_DOEE_EISA438_SAMPLE_${name}.xlsx`));
  return parseWorkbook(XLSX.read(new Uint8Array(bytes), { type: 'array', sheetStubs: true }));
}
const GR = 'Green Roof';
const grOf = (d, name) => d.bmps.find(b => b.name === name);
const esc = (m) => m.replace(/</g, '&lt;').replace(/>/g, '&gt;');

test('calc: Green Roof constants = SWMP-BMP Calc 3.2 E30 / E31 / E33 / C35', () => {
  assert.equal(GR_ETA1_DEFAULT, 0.1);
  assert.equal(GR_ETA2_DEFAULT, 0);
  assert.equal(GR_IRRIGATED_FACTOR, 0.5);
  assert.equal(GR_MIN_MEDIA_IN, 3);
  assert.equal(GR_IRRIGATED_SUBTYPE, 'Intensive Irrigated');
});

test('calc: greenRoofSv for SA 1000, d 4, ŋ1 0.1 → 33.33 / 33.33 / 16.67 (Excel)', () => {
  const g = { sa: 1000, d: 4, eta1: 0.1, dl: 0, eta2: 0 };
  approx(greenRoofSv(g, 'Extensive').value, 33.3333);
  approx(greenRoofSv(g, 'Intensive').value, 33.3333);
  approx(greenRoofSv(g, 'Intensive Irrigated').value, 16.6667);
});

test('calc: greenRoofSv defaults ŋ1 / ŋ2, blank DL = 0, blank SA / d = 0', () => {
  approx(greenRoofSv({ sa: 1000, d: 4, eta1: null, dl: null, eta2: null }, 'Extensive').value, 33.3333);
  // 1000·(4·0.2 + 1·0.15)/12 = 79.1667
  approx(greenRoofSv({ sa: 1000, d: 4, eta1: 0.2, dl: 1, eta2: 0.15 }, 'Intensive').value, 79.1667);
  assert.equal(greenRoofSv({ sa: null, d: 4, eta1: null, dl: null, eta2: null }, 'Extensive').value, 0);
  assert.equal(greenRoofSv({ sa: 1000, d: null, eta1: null, dl: null, eta2: null }, 'Extensive').value, 0);
  // A cleared ŋ1 (typed 0) is 0, as Excel reads the blank cell.
  assert.equal(greenRoofSv({ sa: 1000, d: 4, eta1: 0, dl: 0, eta2: 0 }, 'Extensive').value, 0);
  const t = greenRoofSv({ sa: 2500, d: 12, eta1: 0.2, dl: null, eta2: null }, 'Intensive Irrigated');
  approx(t.steps[0].result, 250);
  assert.match(t.steps[0].expr, /0\.5/);
});

test('PARAM_BMP_TYPES includes Green Roof', () => {
  assert.ok(PARAM_BMP_TYPES.has(GR));
});

test('parse: BmpTypes Green Roof rows read CI..CM by header label; default ŋ cells read null', async () => {
  const d = await parseRootSample('BmpTypes');
  const gr = d.bmps.filter(b => b.type === GR);
  assert.deepEqual(gr.map(b => [b.name, b.cdaId, b.subType, b.greenRoof]), [
    ['BMP-08-GR-EXT', 'CDA-GR-1', 'Extensive',           { sa: 2000, d: 4,  eta1: null, dl: null, eta2: null }],
    ['BMP-09-GR-INT', 'CDA-GR-2', 'Intensive',           { sa: 3000, d: 8,  eta1: null, dl: 1,    eta2: 0.15 }],
    ['BMP-10-GR-IRR', 'CDA-GR-3', 'Intensive Irrigated', { sa: 2500, d: 12, eta1: 0.2,  dl: null, eta2: null }],
  ]);
});

test('parse: older samples have no greenRoof sub-object', async () => {
  for (const name of ['MinnesotaAve', 'Trail', 'TwoMethods']) {
    const d = await parseRootSample(name);
    assert.ok(d.bmps.every(b => b.greenRoof === undefined), name);
  }
});

test('Excel parity: BmpTypes Green Roof Sv (AO), Rv (AQ), Max Credit (AR), Rv applied (AS)', async () => {
  const d = await parseRootSample('BmpTypes');
  const out = rvProvidedPerBmp(d.bmps, d.cdas, d.params);
  const want = {
    'BMP-08-GR-EXT': [66.66667, 403.75],
    'BMP-09-GR-INT': [237.5, 672.91667],
    'BMP-10-GR-IRR': [250, 538.33333],
  };
  for (const [name, [sv, max]] of Object.entries(want)) {
    const o = out.find(b => b.name === name);
    approx(o.svCf, sv);
    approx(o.rvUncappedCf, sv);
    approx(o.maxCreditCf, max);
    approx(o.rvCf, sv);
    assert.equal(bmpParamWarning(grOf(d, name), d.params), null);
  }
});

test('Green Roof: Rv is capped at the Max BMP Credit; unknown sub-type → no credit', async () => {
  const d = await parseRootSample('BmpTypes');
  const base = grOf(d, 'BMP-08-GR-EXT');
  const [o] = rvProvidedPerBmp([{ ...base, greenRoof: { ...base.greenRoof, d: 100 } }], d.cdas, d.params);
  approx(o.svCf, 2000 * 10 / 12);
  approx(o.rvCf, 403.75);
  const bad = { ...base, subType: 'Semi-Intensive' };
  assert.match(bmpParamWarning(bad, d.params), /not in PARAMS — no credit/);
  const [o2] = rvProvidedPerBmp([bad], d.cdas, d.params);
  assert.equal(o2.rvCf, 0);
});

test('deck: one Green Roof page per BMP with Eq. 3.1, the irrigation factor and citations', async () => {
  const d = await parseRootSample('BmpTypes');
  const pages = renderBmpSheets(d.project, d.bmps, d.cdas, d.params).filter(p => p.includes('— Green Roof'));
  assert.equal(pages.length, 3);
  const irr = pages.find(x => x.includes('BMP-10-GR-IRR'));
  assert.match(irr, /Eq\. 3\.1/);
  assert.match(irr, /× 0\.5/);
  assert.match(irr, /= 250\.00 cf/);
  assert.match(irr, /Only intensive roofs may be irrigated \(§3\.2\.5\)/);
  assert.match(irr, /authoritative/);
  assert.match(irr, /§3\.2/);
  assert.match(irr, /C35/);
  const int = pages.find(x => x.includes('BMP-09-GR-INT'));
  assert.match(int, /= 237\.50 cf/);
  for (const pg of pages) assert.doesNotMatch(pg, /null|undefined|NaN/);
});

test('deck: MWR defaults are flagged only when not overridden', async () => {
  const d = await parseRootSample('BmpTypes');
  const render = (bmp) => renderBmpSheets(d.project, [bmp], d.cdas, d.params)[0];
  const ext = render(grOf(d, 'BMP-08-GR-EXT'));   // ŋ1 default, DL blank
  assert.ok(ext.includes(GR_MWR_DEFAULT));
  assert.match(ext, /ŋ1/);
  assert.doesNotMatch(ext, /ŋ2 = 0 is DOEE/);      // ŋ2 does not matter with no drainage layer
  // ŋ1 default on the intensive roof; ŋ2 entered.
  const int = render(grOf(d, 'BMP-09-GR-INT'));
  assert.ok(int.includes(GR_MWR_DEFAULT));
  // ŋ1 entered, no drainage layer: no flag, and no warning at all.
  const irr = render(grOf(d, 'BMP-10-GR-IRR'));
  assert.ok(!irr.includes(GR_MWR_DEFAULT));
  assert.doesNotMatch(irr, /cs-warn/);
  // A drainage layer with the default ŋ2 is flagged.
  const b = grOf(d, 'BMP-10-GR-IRR');
  const dl = render({ ...b, greenRoof: { ...b.greenRoof, dl: 1 } });
  assert.ok(dl.includes(GR_MWR_DEFAULT));
  assert.match(dl, /ŋ2/);
});

test('deck: Green Roof ✗ / ⚠ checks', async () => {
  const d = await parseRootSample('BmpTypes');
  const base = grOf(d, 'BMP-10-GR-IRR');
  const g = base.greenRoof;
  const render = (bmp, cdas = d.cdas) => renderBmpSheets(d.project, [bmp], cdas, d.params)[0];
  assert.ok(render({ ...base, greenRoof: { ...g, sa: null } }).includes(GR_SA_MISSING));
  assert.ok(render({ ...base, greenRoof: { ...g, d: null } }).includes(GR_D_MISSING));
  assert.ok(render({ ...base, greenRoof: { ...g, d: 2.5 } }).includes(esc(GR_D_MIN)));
  assert.ok(!render({ ...base, greenRoof: { ...g, d: 3 } }).includes(esc(GR_D_MIN)));
  // SA 1,400 < 1,500 SF impervious: over 1:1; and the BMP cover (2,500) ≠ SA.
  const small = render({ ...base, greenRoof: { ...g, sa: 1400 } });
  assert.ok(small.includes(esc(GR_CDA_RATIO)));
  assert.ok(small.includes(GR_FOOTPRINT));
  // No BMP land cover in the CDA.
  const noBmp = d.cdas.filter(c => !(c.cdaId === 'CDA-GR-3' && c.landUse === 'BMP'));
  assert.ok(render(base, noBmp).includes(GR_NO_BMP_COVER));
});

test('deck Green Roof messages are the ones in the template Type Checks (BMP!CY ✗ / CZ ⚠)', async () => {
  const wb = XLSX.read(await readFile(join(__dirname, '..', '..', 'SW_Required_Provided_DOEE_EISA438.xlsx')),
    { type: 'buffer', sheetStubs: true, cellFormula: true });
  for (const r of ['6', '55']) {
    for (const m of [GR_SA_MISSING, GR_D_MISSING, GR_D_MIN]) {
      assert.ok(wb.Sheets.BMP[`CY${r}`].f.includes(`"${m}"`), `${r}: ${m}`);
    }
    for (const m of [GR_CDA_RATIO, GR_NO_BMP_COVER, GR_FOOTPRINT]) {
      assert.ok(wb.Sheets.BMP[`CZ${r}`].f.includes(`"${m}"`), `${r}: ${m}`);
    }
  }
});

test('calc Green Roof constants are the template ones (BMP!CK / CM / CN formulas)', async () => {
  const wb = XLSX.read(await readFile(join(__dirname, '..', '..', 'SW_Required_Provided_DOEE_EISA438.xlsx')),
    { type: 'buffer', sheetStubs: true, cellFormula: true });
  const s = wb.Sheets.BMP;
  assert.equal(s.CK6.f, `IF(D6="${GR}",${GR_ETA1_DEFAULT},"")`);
  assert.equal(s.CM6.f, `IF(D6="${GR}",${GR_ETA2_DEFAULT},"")`);
  assert.ok(s.CN6.f.includes(`IF(E6="${GR_IRRIGATED_SUBTYPE}",${GR_IRRIGATED_FACTOR},1)`));
  assert.ok(s.CY6.f.includes(`CJ6<${GR_MIN_MEDIA_IN}`));
});
