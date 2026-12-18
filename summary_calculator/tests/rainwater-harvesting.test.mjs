// Rainwater Harvesting — the Sv comes from DOEE's separate Rainwater Harvesting
// calculator ('Storage Volume Results (in ft3)' row 20, the chosen cistern;
// template BMP col CO). Guidebook §3.3.4: enter it in General Retention S;
// 'BMP Types' factor 1, so Rv = MIN(Sv, R). The template credits it through
// PARAMS_BMP2 row 98 (Ret. Multiplier 1.0): AO = CO, AQ = AO·AP, AS = MIN(AQ, R).
// Expected values: the BmpTypes sample recalculated in Excel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { rvProvidedPerBmp, bmpParamWarning, swrvComplianceRows, swrvComplianceTableRows } from '../src/aggregate.mjs';
import { parseWorkbook } from '../src/parse.mjs';
import { renderBmpSheets, RWH_SV_MISSING } from '../src/render.mjs';

const approx = (a, b, tol = 1e-3) =>
  assert.ok(Math.abs(a - b) < tol, `${a} !≈ ${b} (tol ${tol})`);

const __dirname = dirname(fileURLToPath(import.meta.url));
const XLSX = new Function(
  (await readFile(join(__dirname, '..', 'lib', 'sheetjs-bundle.js'), 'utf8')) + '; return XLSX;')();
async function parseRootSample(name) {
  const bytes = await readFile(join(__dirname, '..', '..', `SW_Required_Provided_DOEE_EISA438_SAMPLE_${name}.xlsx`));
  return parseWorkbook(XLSX.read(new Uint8Array(bytes), { type: 'array' }));
}
const rwhOf = (d) => d.bmps.find(b => b.type === 'Rainwater Harvesting');

test('parse: BmpTypes RWH reads the calculator Sv from CO by header label', async () => {
  const d = await parseRootSample('BmpTypes');
  const rwh = d.bmps.filter(b => b.type === 'Rainwater Harvesting');
  assert.deepEqual(rwh.map(b => [b.name, b.cdaId, b.subType, b.rwh]), [
    ['BMP-03-RWH', 'CDA-RWH-1', '—', { sv: 100.41 }],
  ]);
});

test('parse: older samples have no rwh sub-object', async () => {
  for (const name of ['MinnesotaAve', 'Trail', 'TwoMethods']) {
    const d = await parseRootSample(name);
    assert.ok(d.bmps.every(b => b.rwh === undefined), name);
  }
});

test('Excel parity: BmpTypes RWH Sv (AO), Rv uncapped (AQ), Max Credit (AR), Rv applied (AS)', async () => {
  const d = await parseRootSample('BmpTypes');
  const o = rvProvidedPerBmp(d.bmps, d.cdas, d.params).find(b => b.name === 'BMP-03-RWH');
  approx(o.svCf, 100.41);
  approx(o.rvUncappedCf, 100.41);
  approx(o.maxCreditCf, 672.91667);
  approx(o.rvCf, 100.41);
  assert.equal(bmpParamWarning(rwhOf(d), d.params), null);
});

test('RWH: Rv is capped at the Max BMP Credit (AS = MIN(AQ, CF))', async () => {
  const d = await parseRootSample('BmpTypes');
  const big = { ...rwhOf(d), rwh: { sv: 1000 } };
  const [o] = rvProvidedPerBmp([big], d.cdas, d.params);
  approx(o.svCf, 1000);
  approx(o.rvCf, 672.91667);
});

test('RWH: a missing Sv gives Sv 0 and no credit', async () => {
  const d = await parseRootSample('BmpTypes');
  const [o] = rvProvidedPerBmp([{ ...rwhOf(d), rwh: { sv: null } }], d.cdas, d.params);
  assert.equal(o.svCf, 0);
  assert.equal(o.rvCf, 0);
});

test('Excel parity: BmpTypes SITE TOTAL SWRv required / Rv provided', async () => {
  const d = await parseRootSample('BmpTypes');
  const rows = swrvComplianceRows(d.sdas, d.bmps, d.cdas, d.params, d.project.rainfallRetention);
  const { siteTotal } = swrvComplianceTableRows(rows);
  // + the four disconnections' roofs and receiving areas (tests/disconnection.test.mjs)
  // + the three green roofs and the roofs draining onto them (tests/green-roof.test.mjs)
  // + the two infiltration practices, their CDAs and the trench fed by BMP-01-GC (tests/infiltration.test.mjs)
  approx(siteTotal.swrvReqCf, 6552.5);
  approx(siteTotal.rvProvidedCf, 3558.87667);
});

test('deck: one RWH page with the entered Sv, the cap and the citations', async () => {
  const d = await parseRootSample('BmpTypes');
  const pages = renderBmpSheets(d.project, d.bmps, d.cdas, d.params)
    .filter(p => p.includes('Rainwater Harvesting'));
  assert.equal(pages.length, 1);
  const [p] = pages;
  assert.match(p, /BMP-03-RWH/);
  assert.match(p, /100\.41 cf/);
  assert.match(p, /Storage Volume Results \(in ft3\)/);
  assert.match(p, /row 20/);
  assert.match(p, /§3\.3\.4/);
  assert.match(p, /§3\.3\.8/);
  assert.match(p, /TSS/);
  assert.match(p, /authoritative/);
  assert.doesNotMatch(p, /RWH Sv missing/);
  assert.doesNotMatch(p, /null|undefined|NaN/);
});

test('deck: a missing RWH Sv puts a warning on the page', async () => {
  const d = await parseRootSample('BmpTypes');
  const bmp = { ...rwhOf(d), rwh: { sv: null } };
  const [p] = renderBmpSheets(d.project, [bmp], d.cdas, d.params);
  assert.match(p, /cs-warn/);
  assert.match(p, /✗ RWH Sv missing/);
  assert.doesNotMatch(p, /null|undefined|NaN/);
});

test('deck RWH_SV_MISSING is the message in the template Type Check ✗ (BMP!CY, read by AV)', async () => {
  const wb = XLSX.read(await readFile(join(__dirname, '..', '..', 'SW_Required_Provided_DOEE_EISA438.xlsx')),
    { type: 'buffer', sheetStubs: true, cellFormula: true });
  for (const r of ['6', '55']) {
    const f = wb.Sheets.BMP[`CY${r}`].f;
    assert.ok(f.includes(`IFERROR(NOT(ISNUMBER(CO${r})),FALSE),"${RWH_SV_MISSING}"`), r);
    assert.ok(wb.Sheets.BMP[`AV${r}`].f.includes(`IF(CY${r}<>"",CY${r},`), r);
  }
});
