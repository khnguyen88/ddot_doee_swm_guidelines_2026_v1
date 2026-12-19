// Grass Channel — DOEE SWMP-BMP Calc '3.9 O-1 Grass Channel' row 22:
//   D22 Sv = design-storm volume (template BMP col CX, Guidebook Eq. 3.22)
//   E22 Rv = IF(C22="Yes", D22*0.3, D22*0.1)
// The template credits it through PARAMS_BMP2 rows 105 / 106 (Ret. Multiplier
// 0.1 for "—" = not amended, 0.3 for "Amended Soils"), AO = CX, AQ = AO·AP,
// AS = MIN(AQ, R). Expected values: the BmpTypes sample recalculated in Excel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { grassChannelRv, GC_RV_FACTOR, GC_RV_FACTOR_AMENDED } from '../src/calc.mjs';
import { rvProvidedPerBmp, bmpParamWarning, swrvComplianceRows, swrvComplianceTableRows,
  grassChannelWarnings, GC_CDA, GC_SV_MISSING } from '../src/aggregate.mjs';
import { parseWorkbook } from '../src/parse.mjs';
import { renderBmpSheets, paramsMultiplierWarning } from '../src/render.mjs';

const approx = (a, b, tol = 1e-3) =>
  assert.ok(Math.abs(a - b) < tol, `${a} !≈ ${b} (tol ${tol})`);

const __dirname = dirname(fileURLToPath(import.meta.url));
const XLSX = new Function(
  (await readFile(join(__dirname, '..', 'lib', 'sheetjs-bundle.js'), 'utf8')) + '; return XLSX;')();
async function parseRootSample(name) {
  const bytes = await readFile(join(__dirname, '..', '..', `SW_Required_Provided_DOEE_EISA438_SAMPLE_${name}.xlsx`));
  return parseWorkbook(XLSX.read(new Uint8Array(bytes), { type: 'array' }));
}

test('grassChannelRv: official E22 = 0.3·Sv amended, else 0.1·Sv', () => {
  assert.equal(GC_RV_FACTOR, 0.1);
  assert.equal(GC_RV_FACTOR_AMENDED, 0.3);
  approx(grassChannelRv(1000, true).value, 300);
  approx(grassChannelRv(1000, false).value, 100);
  approx(grassChannelRv(0, true).value, 0);
  assert.match(grassChannelRv(1000, true).steps[0].sub, /1000 × 0\.3/);
});

test('parse: BmpTypes grass channels read the design-storm Sv from CX by header label', async () => {
  const d = await parseRootSample('BmpTypes');
  const gc = d.bmps.filter(b => b.type === 'Grass Channel');
  assert.deepEqual(gc.map(b => [b.name, b.subType, b.grassChannel]), [
    ['BMP-01-GC', '—', { sv: 2050 }],
    ['BMP-02-GC-AM', 'Amended Soils', { sv: 1240 }],
  ]);
});

test('parse: older samples have no grassChannel sub-object', async () => {
  for (const name of ['MinnesotaAve', 'Trail', 'TwoMethods']) {
    const d = await parseRootSample(name);
    assert.ok(d.bmps.every(b => b.grassChannel === undefined), name);
  }
});

test('Excel parity: BmpTypes grass channel Sv (AO), Max Credit (AR), Rv applied (AS)', async () => {
  const d = await parseRootSample('BmpTypes');
  const per = Object.fromEntries(rvProvidedPerBmp(d.bmps, d.cdas, d.params).map(b => [b.name, b]));
  approx(per['BMP-01-GC'].svCf, 2050);
  approx(per['BMP-01-GC'].rvUncappedCf, 205);
  approx(per['BMP-01-GC'].maxCreditCf, 2904.16667);
  approx(per['BMP-01-GC'].rvCf, 205);
  approx(per['BMP-02-GC-AM'].svCf, 1240);
  approx(per['BMP-02-GC-AM'].rvUncappedCf, 372);
  approx(per['BMP-02-GC-AM'].maxCreditCf, 1756.66667);
  approx(per['BMP-02-GC-AM'].rvCf, 372);
  for (const b of d.bmps) assert.equal(bmpParamWarning(b, d.params), null, b.name);
});

test('Excel parity: BmpTypes SITE TOTAL SWRv required / Rv provided', async () => {
  const d = await parseRootSample('BmpTypes');
  const rows = swrvComplianceRows(d.sdas, d.bmps, d.cdas, d.params, d.project.rainfallRetention);
  const { siteTotal } = swrvComplianceTableRows(rows);
  // + the RWH cistern's 5,000 SF roof (tests/rainwater-harvesting.test.mjs)
  // + the four disconnections' roofs and receiving areas (tests/disconnection.test.mjs)
  // + the three green roofs and the roofs draining onto them (tests/green-roof.test.mjs)
  // + the two infiltration practices, their CDAs and the trench fed by BMP-01-GC (tests/infiltration.test.mjs)
  approx(siteTotal.swrvReqCf, 6552.5);
  approx(siteTotal.rvProvidedCf, 3558.87667);
  assert.equal(siteTotal.status, '✗ FAIL');
});

test('grass channel: an unknown sub-type gets the "not in PARAMS — no credit" warning and Sv 0', async () => {
  const d = await parseRootSample('BmpTypes');
  const bad = { ...d.bmps[0], name: 'GC-X', subType: 'Enhanced' };
  assert.match(bmpParamWarning(bad, d.params), /not in PARAMS — no credit/);
  const [o] = rvProvidedPerBmp([bad], d.cdas, d.params);
  assert.equal(o.svCf, 0);
  assert.equal(o.rvCf, 0);
});

test('deck: one Grass Channel page per channel with Sv, Rv and the TSS note', async () => {
  const d = await parseRootSample('BmpTypes');
  const pages = renderBmpSheets(d.project, d.bmps, d.cdas, d.params);
  const gc = pages.filter(p => p.includes('Grass Channel'));
  assert.equal(gc.length, 2);
  const [plain, amended] = gc;
  assert.match(plain, /BMP-01-GC/);
  assert.match(plain, /not amended/i);
  assert.match(plain, /0\.1 × 2050\.00 = 205\.00/);
  assert.match(amended, /0\.3 × 1240\.00 = 372\.00/);
  for (const p of gc) {
    assert.match(p, /§3\.9 O-1 Grass Channel/);
    assert.match(p, /SWMP-BMP Calc '3\.9 O-1' E22/);
    assert.match(p, /§3\.9\.8/);
    assert.match(p, /authoritative/);
    assert.doesNotMatch(p, /null|undefined|NaN/);
  }
});

test('paramsMultiplierWarning: silent when PARAMS matches the official factor, else names both', () => {
  assert.equal(paramsMultiplierWarning(0.1, 0.1, 2050), '');
  assert.equal(paramsMultiplierWarning(0.1 + 1e-12, 0.1, 2050), '');
  const w = paramsMultiplierWarning(0.2, 0.1, 2050);
  assert.match(w, /cs-warn/);
  assert.ok(w.includes('⚠ PARAMS Ret. Multiplier 0.2 differs from the official SWMP-BMP Calc ' +
    'factor 0.1; the official calculator will report 205.00 cf.'), w);
  assert.match(paramsMultiplierWarning(null, 0.3, 1000), /Multiplier — differs.*300\.00 cf/);
});

test('deck: a grass channel page warns when the PARAMS multiplier is not the official factor', async () => {
  const d = await parseRootSample('BmpTypes');
  const key = 'Grass Channel / Amended Soils';
  const params = { ...d.params, bmpDesign: { ...d.params.bmpDesign,
    [key]: { ...d.params.bmpDesign[key], retMultiplier: 0.25 } } };
  const pages = renderBmpSheets(d.project, d.bmps, d.cdas, params).filter(p => p.includes('Grass Channel'));
  assert.doesNotMatch(pages[0], /differs from the official/);
  assert.match(pages[1], /Multiplier 0\.25 differs from the official SWMP-BMP Calc factor 0\.3; the official calculator will report 372\.00 cf/);
});

test('deck: a grass channel CDA over 2.5 ac (108,900 SF) gets the §3.9.1 warning', async () => {
  const d = await parseRootSample('BmpTypes');
  const bmp = { ...d.bmps[0], cdaId: 'CDA-BIG' };
  const cdas = [...d.cdas, { cdaId: 'CDA-BIG', sdaId: 'SDA-1', landUse: 'Compacted (Open Space)', postIn: 108901 }];
  const [page] = renderBmpSheets(d.project, [bmp], cdas, d.params);
  assert.ok(page.includes(`${GC_CDA.replace('>', '&gt;')} — CDA CDA-BIG is 2.50 ac, over the 2.5 ac limit (Guidebook §3.9.1).`), page);
  const [ok] = renderBmpSheets(d.project, [{ ...bmp }],
    [...d.cdas, { cdaId: 'CDA-BIG', sdaId: 'SDA-1', landUse: 'Compacted (Open Space)', postIn: 108900 }], d.params);
  assert.doesNotMatch(ok, /over the 2\.5 ac limit/);
});

const template = async () => XLSX.read(
  await readFile(join(__dirname, '..', '..', 'SW_Required_Provided_DOEE_EISA438.xlsx')),
  { type: 'buffer', sheetStubs: true, cellFormula: true });

test('GC_CDA is the template Sizing Check text verbatim (BMP!CZ) and leads the CDA warning', async () => {
  assert.equal(GC_CDA, '⚠ CDA > 2.5 ac (§3.9.1)');
  const wb = await template();
  for (const r of ['6', '55']) assert.ok(wb.Sheets.BMP[`CZ${r}`].f.includes(`"${GC_CDA}"`), r);
  const [w] = grassChannelWarnings({ name: 'GC', cdaId: 'CDA-BIG', grassChannel: { sv: 100 } },
    { cdaId: 'CDA-BIG', postIn: 108901 });
  assert.ok(w.startsWith(`${GC_CDA} — `), w);
});

test('GC_SV_MISSING is the template Type Check ✗ text (BMP!CY); a blank or text Sv gets it in the deck', async () => {
  assert.equal(GC_SV_MISSING, '✗ GC Sv missing');
  const wb = await template();
  for (const r of ['6', '55']) assert.ok(wb.Sheets.BMP[`CY${r}`].f.includes(`"${GC_SV_MISSING}"`), r);
  const d = await parseRootSample('BmpTypes');
  assert.deepEqual(grassChannelWarnings(d.bmps[0], null), []);
  const blank = { ...d.bmps[0], grassChannel: { sv: null } };
  const [w] = grassChannelWarnings(blank, null);
  assert.ok(w.startsWith(`${GC_SV_MISSING} — `), w);
  const [page] = renderBmpSheets(d.project, [blank], d.cdas, d.params);
  assert.ok(page.includes(w), 'deck shows the shared warning');
  const [o] = rvProvidedPerBmp([blank], d.cdas, d.params);
  assert.equal(o.svCf, 0);
  assert.equal(o.rvCf, 0);
});

test('parse: a blank CX reads as null (no Sv entered)', async () => {
  const bytes = await readFile(join(__dirname, '..', '..', 'SW_Required_Provided_DOEE_EISA438_SAMPLE_BmpTypes.xlsx'));
  const wb = XLSX.read(new Uint8Array(bytes), { type: 'array' });
  const d0 = parseWorkbook(wb);
  const r = d0.bmps.findIndex(b => b.name === 'BMP-01-GC') + 6;
  delete wb.Sheets.BMP[`CX${r}`];
  assert.equal(parseWorkbook(wb).bmps.find(b => b.name === 'BMP-01-GC').grassChannel.sv, null);
});
