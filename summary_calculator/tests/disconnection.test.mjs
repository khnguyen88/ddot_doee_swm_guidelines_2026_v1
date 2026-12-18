// Impervious Surface Disconnection — official SWMP-BMP Calc '3.4 Impervious
// Surface Discon.' rows 26-29: D = rate·C/100 with C = SAp (receiving area)
// and rate 4 / 2 / 6 / 4 CF per 100 SF for D-1 (A/B) / D-1 (C/D) / D-2 / D-3
// (Guidebook §3.4.8 / Table 3-10). General Retention '2. BMP Data'
// T = MIN(rate·G, R). The template holds the Rv as the row's Sv (col CQ;
// PARAMS_BMP2 multiplier 1.0): AO = CQ, AQ = AO·AP, AS = MIN(AQ, R).
// Expected values: the BmpTypes sample recalculated in Excel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { rvProvidedPerBmp, bmpParamWarning, PARAM_BMP_TYPES } from '../src/aggregate.mjs';
import { disconnectionRv, DISC_RATE, DISC_SWMP_ROW } from '../src/calc.mjs';
import { parseWorkbook } from '../src/parse.mjs';
import {
  renderBmpSheets, DISC_SAP_MISSING, DISC_SAP_MIN, DISC_SOIL, DISC_ROOF, DISC_IMPERVIOUS_LAND_USES,
} from '../src/render.mjs';

const approx = (a, b, tol = 1e-3) =>
  assert.ok(Math.abs(a - b) < tol, `${a} !≈ ${b} (tol ${tol})`);

const __dirname = dirname(fileURLToPath(import.meta.url));
const XLSX = new Function(
  (await readFile(join(__dirname, '..', 'lib', 'sheetjs-bundle.js'), 'utf8')) + '; return XLSX;')();
async function parseRootSample(name) {
  const bytes = await readFile(join(__dirname, '..', '..', `SW_Required_Provided_DOEE_EISA438_SAMPLE_${name}.xlsx`));
  return parseWorkbook(XLSX.read(new Uint8Array(bytes), { type: 'array' }));
}
const DISC = 'Impervious Surface Disconnection';
const discOf = (d, name) => d.bmps.find(b => b.name === name);

test('calc: DISC_RATE = SWMP-BMP Calc 3.4 D26:D29 rates', () => {
  assert.deepEqual(DISC_RATE, { 'D-1 (A/B)': 4, 'D-1 (C/D)': 2, 'D-2': 6, 'D-3': 4 });
});

test('calc: DISC_SWMP_ROW = the official 3.4 row per type', () => {
  assert.deepEqual(DISC_SWMP_ROW, { 'D-1 (A/B)': 26, 'D-1 (C/D)': 27, 'D-2': 28, 'D-3': 29 });
  assert.deepEqual(Object.keys(DISC_SWMP_ROW), Object.keys(DISC_RATE));
});

test('calc: disconnectionRv for SAp 1000 → 40 / 20 / 60 / 40 (Excel)', () => {
  assert.equal(disconnectionRv('D-1 (A/B)', 1000).value, 40);
  assert.equal(disconnectionRv('D-1 (C/D)', 1000).value, 20);
  assert.equal(disconnectionRv('D-2', 1000).value, 60);
  assert.equal(disconnectionRv('D-3', 1000).value, 40);
  assert.equal(disconnectionRv('D-9', 1000).value, 0);
  assert.equal(disconnectionRv('D-2', null).value, 0);
  const t = disconnectionRv('D-2', 600);
  assert.equal(t.steps[0].result, 36);
  assert.match(t.steps[0].expr, /6/);
});

test('PARAM_BMP_TYPES includes Disconnection', () => {
  assert.ok(PARAM_BMP_TYPES.has(DISC));
});

test('parse: BmpTypes Disconnection rows read SAp from CP by header label', async () => {
  const d = await parseRootSample('BmpTypes');
  const disc = d.bmps.filter(b => b.type === DISC);
  assert.deepEqual(disc.map(b => [b.name, b.cdaId, b.subType, b.disc]), [
    ['BMP-04-DISC-D1AB', 'CDA-DISC-1', 'D-1 (A/B)', { sap: 400 }],
    ['BMP-05-DISC-D1CD', 'CDA-DISC-2', 'D-1 (C/D)', { sap: 400 }],
    ['BMP-06-DISC-D2',   'CDA-DISC-3', 'D-2',       { sap: 600 }],
    ['BMP-07-DISC-D3',   'CDA-DISC-4', 'D-3',       { sap: 400 }],
  ]);
});

test('parse: older samples have no disc sub-object', async () => {
  for (const name of ['MinnesotaAve', 'Trail', 'TwoMethods']) {
    const d = await parseRootSample(name);
    assert.ok(d.bmps.every(b => b.disc === undefined), name);
  }
});

test('Excel parity: BmpTypes Disconnection Sv (AO), Rv (AQ), Max Credit (AR), Rv applied (AS)', async () => {
  const d = await parseRootSample('BmpTypes');
  const out = rvProvidedPerBmp(d.bmps, d.cdas, d.params);
  const want = {
    'BMP-04-DISC-D1AB': [16, 135.29167],
    'BMP-05-DISC-D1CD': [8, 135.29167],
    'BMP-06-DISC-D2':   [36, 107.66667],
    'BMP-07-DISC-D3':   [16, 135.29167],
  };
  for (const [name, [rv, max]] of Object.entries(want)) {
    const o = out.find(b => b.name === name);
    approx(o.svCf, rv);
    approx(o.rvUncappedCf, rv);
    approx(o.maxCreditCf, max);
    approx(o.rvCf, rv);
    assert.equal(bmpParamWarning(discOf(d, name), d.params), null);
  }
});

test('Disconnection: Rv is capped at the Max BMP Credit', async () => {
  const d = await parseRootSample('BmpTypes');
  const big = { ...discOf(d, 'BMP-06-DISC-D2'), disc: { sap: 10000 } };
  const [o] = rvProvidedPerBmp([big], d.cdas, d.params);
  approx(o.svCf, 600);
  approx(o.rvCf, 107.66667);
});

test('Disconnection: missing SAp → 0; unknown sub-type → PARAMS warning and no credit', async () => {
  const d = await parseRootSample('BmpTypes');
  const base = discOf(d, 'BMP-04-DISC-D1AB');
  const [o] = rvProvidedPerBmp([{ ...base, disc: { sap: null } }], d.cdas, d.params);
  assert.equal(o.rvCf, 0);
  const bad = { ...base, subType: 'D-9' };
  assert.match(bmpParamWarning(bad, d.params), /not in PARAMS — no credit/);
  const [o2] = rvProvidedPerBmp([bad], d.cdas, d.params);
  assert.equal(o2.rvCf, 0);
});

test('deck: one Disconnection page per BMP with the rate table and citations', async () => {
  const d = await parseRootSample('BmpTypes');
  const pages = renderBmpSheets(d.project, d.bmps, d.cdas, d.params)
    .filter(p => p.includes('Impervious Surface Disconnection'));
  assert.equal(pages.length, 4);
  const p = pages.find(x => x.includes('BMP-06-DISC-D2'));
  assert.match(p, /6 × 600 \/ 100 = 36/);
  assert.match(p, /Table 3-10/);
  assert.match(p, /natural cover/);
  assert.match(p, /compacted cover/);
  assert.match(p, /§3\.4/);
  assert.match(p, /D26:D29/);
  assert.match(p, /authoritative/);
  for (const pg of pages) {
    assert.doesNotMatch(pg, /cs-warn/);
    assert.doesNotMatch(pg, /null|undefined|NaN/);
  }
});

test('deck: Disconnection ⚠ / ✗ checks', async () => {
  const d = await parseRootSample('BmpTypes');
  const base = discOf(d, 'BMP-04-DISC-D1AB');
  const render = (bmp) => renderBmpSheets(d.project, [bmp], d.cdas, d.params)[0];
  const esc = (m) => m.replace(/</g, '&lt;').replace(/>/g, '&gt;');
  assert.ok(render({ ...base, disc: { sap: null } }).includes(DISC_SAP_MISSING));
  assert.ok(render({ ...base, disc: { sap: 100 } }).includes(esc(DISC_SAP_MIN)));
  assert.ok(!render({ ...base, disc: { sap: 150 } }).includes('cs-warn'));
  // CDA-DISC-1 is on B soils: D-1 (C/D) does not match; D-2 has no soil rule.
  assert.ok(render({ ...base, subType: 'D-1 (C/D)' }).includes(DISC_SOIL));
  assert.ok(!render({ ...base, subType: 'D-2' }).includes(DISC_SOIL));
  // A CDA with more than 1,000 SF impervious.
  const cdas = d.cdas.map(c => (c.cdaId === 'CDA-DISC-1' && /^Impervious/.test(c.landUse)
    ? { ...c, postIn: 1200, areaIn: 1200 } : c));
  const p = renderBmpSheets(d.project, [base], cdas, d.params)[0];
  assert.ok(p.includes(esc(DISC_ROOF)));
});

test('deck Disconnection messages are the ones in the template Type Checks (BMP!CY ✗ / CZ ⚠)', async () => {
  const wb = XLSX.read(await readFile(join(__dirname, '..', '..', 'SW_Required_Provided_DOEE_EISA438.xlsx')),
    { type: 'buffer', sheetStubs: true, cellFormula: true });
  for (const r of ['6', '55']) {
    assert.ok(wb.Sheets.BMP[`CY${r}`].f.includes(`"${DISC_SAP_MISSING}"`), r);
    for (const m of [DISC_SAP_MIN, DISC_SOIL, DISC_ROOF]) {
      assert.ok(wb.Sheets.BMP[`CZ${r}`].f.includes(`"${m}"`), `${r}: ${m}`);
    }
  }
});

test('deck: the page cites the official 3.4 row of its type (DISC_SWMP_ROW)', async () => {
  const d = await parseRootSample('BmpTypes');
  for (const b of d.bmps.filter(x => x.type === DISC)) {
    const [p] = renderBmpSheets(d.project, [b], d.cdas, d.params);
    assert.ok(p.includes(`D${DISC_SWMP_ROW[b.subType]};`), b.name);
  }
});

test('deck: D-1 (A/B) on C/D soils and a CDA with no soil group', async () => {
  const d = await parseRootSample('BmpTypes');
  const render = (bmp, cdas = d.cdas) => renderBmpSheets(d.project, [bmp], cdas, d.params)[0];
  // CDA-DISC-2 is on C soils: D-1 (A/B) does not match, D-1 (C/D) does.
  const cd = discOf(d, 'BMP-05-DISC-D1CD');
  assert.ok(render({ ...cd, subType: 'D-1 (A/B)' }).includes(DISC_SOIL));
  assert.ok(!render(cd).includes(DISC_SOIL));
  // No soil group anywhere in the CDA: no soil warning for either D-1.
  const noHsg = d.cdas.map(c => (c.cdaId === 'CDA-DISC-2' ? { ...c, hsg: null } : c));
  assert.ok(!render({ ...cd, subType: 'D-1 (A/B)' }, noHsg).includes(DISC_SOIL));
  assert.ok(!render(cd, noHsg).includes(DISC_SOIL));
});

// The CDA_Proposed land-use dropdown (col C list validation) of the template.
async function cdaProposedLandUses() {
  const JSZip = new Function((await readFile(join(__dirname, '..', '..', 'populator', 'lib', 'jszip.min.js'), 'utf8')) +
    '; return JSZip;')();
  const zip = await JSZip.loadAsync(await readFile(join(__dirname, '..', '..', 'SW_Required_Provided_DOEE_EISA438.xlsx')));
  const wbXml = await zip.file('xl/workbook.xml').async('string');
  const rels = await zip.file('xl/_rels/workbook.xml.rels').async('string');
  const rid = /<sheet [^>]*name="CDA_Proposed"[^>]*r:id="([^"]+)"/.exec(wbXml)[1];
  const target = new RegExp(`<Relationship [^>]*Id="${rid}"[^>]*Target="([^"]+)"`).exec(rels)
    ?? new RegExp(`<Relationship [^>]*Target="([^"]+)"[^>]*Id="${rid}"`).exec(rels);
  const path = target[1].replace(/^\/?(xl\/)?/, 'xl/');
  const xml = await zip.file(path).async('string');
  const dv = [...xml.matchAll(/<dataValidation [^>]*sqref="([^"]+)"[^>]*>\s*<formula1>([^<]*)<\/formula1>/g)]
    .find(m => /^C4:/.test(m[1]));
  return dv[2].replace(/&quot;/g, '"').replace(/^"|"$/g, '').split(',');
}

test('deck: the rooftop check sums both impervious land uses, like the template’s "Impervious*"', async () => {
  const impervious = (await cdaProposedLandUses()).filter(lu => lu.startsWith('Impervious'));
  assert.ok(impervious.length >= 2, impervious.join(', '));
  assert.deepEqual([...DISC_IMPERVIOUS_LAND_USES].sort(), impervious.sort());
  const d = await parseRootSample('BmpTypes');
  const base = discOf(d, 'BMP-04-DISC-D1AB');
  // 900 SF roof + 200 SF vehicular = 1,100 SF impervious.
  const cdas = [...d.cdas, { ...d.cdas.find(c => c.cdaId === 'CDA-DISC-1'),
    landUse: 'Impervious Vehicular', hsg: null, postIn: 200, areaIn: 200, preIn: 0 }];
  const p = renderBmpSheets(d.project, [base], cdas, d.params)[0];
  const esc = (m) => m.replace(/</g, '&lt;').replace(/>/g, '&gt;');
  assert.ok(p.includes(esc(DISC_ROOF)));
  // The note says the template cannot tell a roof from other impervious cover.
  assert.match(p, /cannot tell a roof from other impervious cover/);
  assert.match(p, /sidewalk/);
});
