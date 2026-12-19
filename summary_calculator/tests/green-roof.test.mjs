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
import { parseWorkbook, isInvalidNumber } from '../src/parse.mjs';
import {
  renderBmpSheets, GR_SA_MISSING, GR_D_MISSING, GR_D_MIN, GR_CDA_RATIO, NO_BMP_COVER, GR_FOOTPRINT,
  GR_MWR_DEFAULT, GR_ETA1_TEXT, GR_ETA2_TEXT, GR_ETA1_ZERO, cdaFootprintWarnings, FOOTPRINT_MSG_FMT,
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
async function parseRootSample(name) {
  return parseWorkbook(await readRootSample(name));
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
  assert.ok(render(base, noBmp).includes(NO_BMP_COVER));
});

test('deck Green Roof messages are the ones in the template Type Checks (BMP!CY ✗ / CZ ⚠)', async () => {
  const wb = XLSX.read(await readFile(join(__dirname, '..', '..', 'SW_Required_Provided_DOEE_EISA438.xlsx')),
    { type: 'buffer', sheetStubs: true, cellFormula: true });
  for (const r of ['6', '55']) {
    for (const m of [GR_SA_MISSING, GR_D_MISSING, GR_D_MIN, GR_ETA1_TEXT, GR_ETA2_TEXT]) {
      assert.ok(wb.Sheets.BMP[`CY${r}`].f.includes(`"${m}"`), `${r}: ${m}`);
    }
    for (const m of [GR_CDA_RATIO, NO_BMP_COVER, GR_FOOTPRINT, GR_ETA1_ZERO]) {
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


// ── Typed "AUTO + USER OK" cells (CK / CM) ──────────────────────────────

test('parse: text in ŋ1 / ŋ2 is an invalid number; a user formula reads its cached value', async () => {
  const wb = await readRootSample('BmpTypes');
  const s = wb.Sheets.BMP;
  // Rows 13 / 14 / 15 are the three roofs.
  s.CK13 = { t: 's', v: 'n/a' };                 // text typed over the default
  s.CM14 = { t: 's', v: 'abc' };
  s.CK15 = { t: 'n', v: 0.25, f: '0.5/2' };      // the user's own formula, cached 0.25
  s.CM15 = { t: 'n', v: 0, f: 'IF(D15="Green Roof",0,"")' };   // the template default: null
  const d = parseWorkbook(wb);
  const g = (n) => d.bmps.find(b => b.name === n).greenRoof;
  assert.ok(isInvalidNumber(g('BMP-08-GR-EXT').eta1));
  assert.ok(isInvalidNumber(g('BMP-09-GR-INT').eta2));
  assert.equal(g('BMP-10-GR-IRR').eta1, 0.25);
  assert.equal(g('BMP-10-GR-IRR').eta2, null);
  assert.ok(!isInvalidNumber(null) && !isInvalidNumber(0) && !isInvalidNumber(0.1));
});

test('parse: an uncached user formula in ŋ1 falls back to the default; an error value is invalid', async () => {
  const wb = await readRootSample('BmpTypes');
  wb.Sheets.BMP.CK13 = { t: 'n', f: 'Z1*2' };
  wb.Sheets.BMP.CK14 = { t: 'e', v: 15, w: '#VALUE!', f: '"a"*2' };
  const d = parseWorkbook(wb);
  assert.equal(d.bmps.find(b => b.name === 'BMP-08-GR-EXT').greenRoof.eta1, null);
  assert.ok(isInvalidNumber(d.bmps.find(b => b.name === 'BMP-09-GR-INT').greenRoof.eta1));
});

test('calc: an invalid ŋ1 gives Sv 0 (template CN #VALUE! → ""); an invalid ŋ2 reads 0 (N())', () => {
  const bad = { invalid: 'text', text: 'x' };
  assert.ok(isInvalidNumber(bad));
  assert.equal(greenRoofSv({ sa: 1000, d: 4, eta1: bad, dl: 1, eta2: 0.2 }, 'Intensive').value, 0);
  approx(greenRoofSv({ sa: 1000, d: 4, eta1: 0.1, dl: 1, eta2: bad }, 'Intensive').value, 33.3333);
});

test('calc: greenRoofSv step strings carry no float noise', () => {
  const t = greenRoofSv({ sa: 1000, d: 3, eta1: 0.1, dl: 0.1, eta2: 0.2 }, 'Intensive');
  for (const k of ['sub', 'eval']) assert.doesNotMatch(t.steps[0][k], /\d\.\d{7,}/, t.steps[0][k]);
});

test('deck: ŋ1 / ŋ2 not a number (✗) and ŋ1 = 0 (⚠)', async () => {
  const d = await parseRootSample('BmpTypes');
  const base = grOf(d, 'BMP-09-GR-INT');
  const g = base.greenRoof;
  const bad = { invalid: 'text', text: 'n/a' };
  const render = (gr) => renderBmpSheets(d.project, [{ ...base, greenRoof: { ...g, ...gr } }], d.cdas, d.params)[0];
  const p1 = render({ eta1: bad });
  assert.ok(p1.includes(GR_ETA1_TEXT));
  assert.doesNotMatch(p1, /null|undefined|NaN|\[object Object\]/);
  assert.match(p1, /= 0\.00 cf/);
  const p2 = render({ eta2: bad });
  assert.ok(p2.includes(GR_ETA2_TEXT));
  assert.doesNotMatch(p2, /\[object Object\]/);
  assert.ok(render({ eta1: 0 }).includes(GR_ETA1_ZERO));
  assert.ok(render({ eta1: -0.1 }).includes(GR_ETA1_ZERO));
  assert.ok(!render({ eta1: 0.05 }).includes(GR_ETA1_ZERO));
  assert.ok(!render({ eta1: bad }).includes(GR_ETA1_ZERO));
});

// ── Footprint: SDA + CDA scoped like the template's _cda_bmp_area ───────

test('deck footprint: BMP cover counts only this SDA and matches the CDA_ID case-insensitively', async () => {
  assert.equal(FOOTPRINT_MSG_FMT.replace('{sa}', 'GR SA'), GR_FOOTPRINT);
  const d = await parseRootSample('BmpTypes');
  const base = grOf(d, 'BMP-10-GR-IRR');   // CDA-GR-3: 2,500 SF BMP cover in SDA-1
  const render = (cdas) => renderBmpSheets(d.project, [base], cdas, d.params)[0];
  // The roof's BMP cover listed under another SDA: the template's SUMIFS
  // (SDA + CDA) sees none.
  const otherSda = d.cdas.map(c => (c.cdaId === 'CDA-GR-3' && c.landUse === 'BMP' ? { ...c, sdaId: 'SDA-2' } : c));
  assert.ok(render(otherSda).includes(NO_BMP_COVER));
  // Split across two SDAs: only SDA-1's 1,500 SF counts → ≠ SA.
  const split = [...d.cdas.filter(c => !(c.cdaId === 'CDA-GR-3' && c.landUse === 'BMP')),
    { cdaId: 'CDA-GR-3', sdaId: 'SDA-1', landUse: 'BMP', hsg: null, preIn: 0, preOut: 0, postIn: 1500, postOut: 0 },
    { cdaId: 'CDA-GR-3', sdaId: 'SDA-2', landUse: 'BMP', hsg: null, preIn: 0, preOut: 0, postIn: 1000, postOut: 0 }];
  const p = render(split);
  assert.ok(p.includes(GR_FOOTPRINT));
  assert.match(p, /1,500 SF of “BMP” land cover/);
  // A lower-case CDA_ID on the land-cover row still matches.
  const lower = d.cdas.map(c => (c.cdaId === 'CDA-GR-3' && c.landUse === 'BMP' ? { ...c, cdaId: 'cda-gr-3' } : c));
  assert.ok(!render(lower).includes(NO_BMP_COVER));
  assert.ok(!render(lower).includes(GR_FOOTPRINT));
});

test('cdaFootprintWarnings: the shared helper', () => {
  const bmp = { sdaId: 'SDA-1', cdaId: 'CDA-X' };
  const rows = [{ cdaId: 'cda-x', sdaId: 'SDA-1', landUse: 'BMP', postIn: 400 },
                { cdaId: 'CDA-X', sdaId: 'SDA-2', landUse: 'BMP', postIn: 100 }];
  assert.deepEqual(cdaFootprintWarnings(bmp, rows, 400, 'SA top'), []);
  const [w] = cdaFootprintWarnings(bmp, rows, 500, 'SA top');
  assert.ok(w.startsWith(FOOTPRINT_MSG_FMT.replace('{sa}', 'SA top')));
  const [w2] = cdaFootprintWarnings(bmp, rows.slice(1), 500, 'SA top');
  assert.ok(w2.startsWith(NO_BMP_COVER));
  assert.deepEqual(cdaFootprintWarnings(bmp, rows, 400.5, 'SA top'), []);   // within 1 SF
});

test('parse: CDA land cover of one CDA_ID in two SDAs stays split by SDA', async () => {
  const wb = await readRootSample('BmpTypes');
  const s = wb.Sheets.CDA_Proposed;
  // Find a free row and add CDA-GR-3 BMP cover in SDA-2.
  let r = 4;
  while (s[`A${r}`] && s[`A${r}`].v != null && s[`A${r}`].v !== '') r++;
  s[`A${r}`] = { t: 's', v: 'CDA-GR-3' };
  s[`B${r}`] = { t: 's', v: 'SDA-2' };
  s[`C${r}`] = { t: 's', v: 'BMP' };
  s[`E${r}`] = { t: 'n', v: 100 };
  const range = XLSX.utils.decode_range(s['!ref']);
  if (range.e.r < r - 1) { range.e.r = r - 1; s['!ref'] = XLSX.utils.encode_range(range); }
  const d = parseWorkbook(wb);
  const bmpRows = d.cdas.filter(c => c.cdaId === 'CDA-GR-3' && c.landUse === 'BMP');
  assert.deepEqual(bmpRows.map(c => [c.sdaId, c.postIn]).sort(), [['SDA-1', 2500], ['SDA-2', 100]]);
});
