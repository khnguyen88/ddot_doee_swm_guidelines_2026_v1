// tests/mappings/general-retention-sda.test.mjs
//
// The official General Retention Calculator computes each SDA's SWRv itself,
// '1. Site Drainage Areas' rows 9..25:
//   U  = SUM(P:T) − S          (S "Vehicular Access Area" is INCLUDED in R)
//   Y  = 0.25·Q/U + 0.95·(R+T)/U
//   AE = SUM(Z:AD) − AC        (AC is INCLUDED in AB; MSI columns)
//   AI = 0.25·AA/AE + 0.95·(AB+AD)/AE
//   AJ = 'Site Data'!N19/12·U·Y + 'Site Data'!U19/12·AE·AI
// with the retention depths N19 (Major Land Disturbing / PROW) and U19
// (Major Substantial Improvement) computed on the hidden 'Site Data' sheet
// from the same table. This test evaluates those formulas over the cells the
// populator wrote and compares AJ with the template's SWRv (DOEE_SDA col L,
// real-Excel recalculated values).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..', '..', '..');

const jszipSrc = await readFile(join(__dirname, '..', '..', 'lib', 'jszip.min.js'), 'utf8');
globalThis.JSZip = new Function(jszipSrc + '; return JSZip;')();
const sheetjsSrc = await readFile(join(__dirname, '..', '..', 'lib', 'sheetjs-bundle.js'), 'utf8');
const XLSX = new Function(sheetjsSrc + '; return XLSX;')();

const { applyMapping } = await import('../../src/populate.mjs');
const { openXlsx, readCell } = await import('../../src/xlsx-surgical.mjs');
const { parseWorkbook } = await import('../../src/parse.mjs');
const { target: mapping } = await import('../../src/mappings/general-retention.mjs');

const blankBytes = await readFile(join(__dirname, '..', '..', 'blanks', 'general-retention.xlsx'));
const SDA = '1. Site Drainage Areas';
const approx = (a, b, tol = 1e-3) =>
  assert.ok(Math.abs(a - b) < tol, `${a} !≈ ${b} (tol ${tol})`);

async function parsedSample(name) {
  const bytes = await readFile(join(ROOT, `SW_Required_Provided_DOEE_EISA438_SAMPLE_${name}.xlsx`));
  return parseWorkbook(XLSX.read(new Uint8Array(bytes), { type: 'array' }));
}

async function populate(parsed) {
  const result = await applyMapping(mapping, parsed, blankBytes);
  return { pop: await openXlsx(Buffer.from(await result.blob.arrayBuffer())), warnings: result.warnings };
}

// Official '1. Site Drainage Areas' + 'Site Data' N19/U19 over the written cells.
function officialSwrv(pop) {
  const v = (ref) => readCell(pop, SDA, ref);
  const n = (ref) => Number(v(ref)) || 0;
  const rows = [];
  for (let r = 9; r <= 25; r++) {
    if (v(`D${r}`) == null || v(`D${r}`) === '') continue;
    const prow = String(v(`E${r}`) ?? '').toLowerCase();
    const U = n(`P${r}`) + n(`Q${r}`) + n(`R${r}`) + n(`S${r}`) + n(`T${r}`) - n(`S${r}`);
    const Y = U ? (0.25 * n(`Q${r}`) + 0.95 * (n(`R${r}`) + n(`T${r}`))) / U : 0;
    const AE = n(`Z${r}`) + n(`AA${r}`) + n(`AB${r}`) + n(`AC${r}`) + n(`AD${r}`) - n(`AC${r}`);
    const AI = AE ? (0.25 * n(`AA${r}`) + 0.95 * (n(`AB${r}`) + n(`AD${r}`))) / AE : 0;
    rows.push({ r, sda: v(`D${r}`), prow, U, Y, AE, AI,
      postMld: n(`P${r}`) + n(`Q${r}`) + n(`R${r}`) + n(`T${r}`),
      imp: n(`R${r}`) + n(`AB${r}`), bmp: n(`T${r}`) + n(`AD${r}`),
      preNat: n(`F${r}`) + n(`K${r}`),
      postMsi: n(`Z${r}`) + n(`AA${r}`) + n(`AB${r}`) + n(`AD${r}`) });
  }
  const sum = (f, pred = () => true) => rows.filter(pred).reduce((s, x) => s + f(x), 0);
  const F19 = sum(x => x.postMld, x => x.prow === 'yes');
  const M19 = sum(x => x.postMld, x => x.prow === 'no');
  const T19 = sum(x => x.postMsi);
  const AA19 = F19 + M19 + T19;
  const cond = sum(x => x.imp + x.bmp) >= 2500 || sum(x => x.preNat) > 0;
  const awdz = v('C4') === 'Yes';
  const N19 = (M19 + F19 >= 5000 && cond) ? 1.2 : (M19 > 0 && AA19 >= 5000 && cond) ? (awdz ? 1 : 0.8) : 0;
  const U19 = (T19 > 0 && AA19 >= 5000 && cond) ? (awdz ? 1 : 0.8) : 0;
  const out = {};
  for (const x of rows) out[x.sda] = N19 / 12 * x.U * x.Y + U19 / 12 * x.AE * x.AI;
  return { swrv: out, N19, U19 };
}

test('MinnesotaAve: official AJ per SDA = template SWRv (vehicular included in R)', async () => {
  const { pop } = await populate(await parsedSample('MinnesotaAve'));
  const { swrv } = officialSwrv(pop);
  const template = { 1: 660.7, 2: 644.18, 3: 654.2, 4: 559.65, 5: 683.9, 6: 807.895,
    7: 588.715, 8: 1045.7, 9: 634.79, 10: 265.715 };
  for (const [k, want] of Object.entries(template)) approx(swrv[k], want);
});

test('Trail and TwoMethods: official AJ = template SWRv', async () => {
  approx(officialSwrv((await populate(await parsedSample('Trail'))).pop).swrv[1], 26025.795);
  approx(officialSwrv((await populate(await parsedSample('TwoMethods'))).pop).swrv[1], 1615);
});

test('R = total impervious incl. vehicular, S = the vehicular subset', async () => {
  const { pop } = await populate(await parsedSample('MinnesotaAve'));
  // SDA-1 post: Impervious Vehicular 6910, no non-vehicular impervious.
  assert.equal(readCell(pop, SDA, 'R9'), 6910);
  assert.equal(readCell(pop, SDA, 'S9'), 6910);
});

test('DOEE example inputs (L9, AB9 = 10000) are cleared; MLD leaves MSI columns blank', async () => {
  const { pop } = await populate(await parsedSample('TwoMethods'));
  for (let r = 9; r <= 25; r++) {
    for (const c of ['K', 'L', 'M', 'N', 'Z', 'AA', 'AB', 'AC', 'AD']) {
      assert.equal(readCell(pop, SDA, `${c}${r}`), null, `${c}${r}`);
    }
  }
});

test('no SDA rows → the example SDA Number / In PROW (D9, E9) are cleared too', async () => {
  const parsed = await parsedSample('TwoMethods');
  parsed.sdas = [];
  const { pop } = await populate(parsed);
  assert.equal(readCell(pop, SDA, 'D9'), null);
  assert.equal(readCell(pop, SDA, 'E9'), null);
});

test('MSI trigger: land cover goes to K–N / Z–AD (AC vehicular), MLD columns blank', async () => {
  const parsed = await parsedSample('TwoMethods');
  parsed.project.trigger = 'MSI';
  parsed.project.rainfallRetention = 0.8;
  const { pop, warnings } = await populate(parsed);
  const c = (ref) => readCell(pop, SDA, ref);
  // Existing: Imp Veh 14000, Compacted 2000, Natural 14000.
  assert.equal(c('K9'), 14000); assert.equal(c('L9'), 2000);
  assert.equal(c('M9'), 14000); assert.equal(c('N9'), 0);
  // Proposed: Imp Veh 15100, Natural 13000, BMP 1900.
  assert.equal(c('Z9'), 13000); assert.equal(c('AA9'), 0);
  assert.equal(c('AB9'), 15100); assert.equal(c('AC9'), 15100); assert.equal(c('AD9'), 1900);
  for (const col of ['F', 'G', 'H', 'I', 'P', 'Q', 'R', 'S', 'T']) assert.equal(c(`${col}9`), null, col);
  const { swrv, U19 } = officialSwrv(pop);
  assert.equal(U19, 0.8);
  approx(swrv[1], 0.8 / 12 * 0.95 * (15100 + 1900));   // template SWRv at 0.8″
  assert.ok(!warnings.some(w => /retention depth/.test(String(w))), JSON.stringify(warnings));
});

test('BMP Data N = the vehicular subset of the CDA impervious (L)', async () => {
  const { pop } = await populate(await parsedSample('MinnesotaAve'));
  // BMP-02-A: CDA-2-1 = 2790 Impervious Vehicular + 210 BMP.
  assert.equal(readCell(pop, '2. BMP Data', 'E7'), 'BMP-02-A');
  assert.equal(readCell(pop, '2. BMP Data', 'L7'), 2790);
  assert.equal(readCell(pop, '2. BMP Data', 'N7'), 2790);
});

test('warns when DOEE Site Data retention depth differs from PROJECT Retention Target', async () => {
  const msi = await parsedSample('TwoMethods');
  msi.project.trigger = 'MSI';                     // rainfall left at 1.2″
  const w1 = (await populate(msi)).warnings.map(String);
  assert.ok(w1.some(w => /retention depth 0\.8″.*1\.2″/.test(w)), JSON.stringify(w1));

  const mld = await parsedSample('TwoMethods');
  mld.project.rainfallRetention = 0.8;            // MLD at 0.8″
  const w2 = (await populate(mld)).warnings.map(String);
  assert.ok(w2.some(w => /retention depth 1\.2″.*0\.8″/.test(w)), JSON.stringify(w2));

  for (const s of ['MinnesotaAve', 'Trail', 'TwoMethods', 'BmpTypes']) {
    const w = (await populate(await parsedSample(s))).warnings.map(String);
    assert.ok(!w.some(x => /retention depth/.test(x)), `${s}: ${JSON.stringify(w)}`);
  }
});

// DOEE's D4 dropdown: "Tidal MS4", "Non-tidal MS4", "CSS w/ GI", "CSS w/ tunnels".
test("D4 gets the sample's DOEE sewer system and no MS4 warning", async () => {
  for (const [s, want] of [['MinnesotaAve', 'Tidal MS4'], ['Trail', 'CSS w/ GI'],
                           ['TwoMethods', 'Non-tidal MS4'], ['BmpTypes', 'Non-tidal MS4']]) {
    const { pop, warnings } = await populate(await parsedSample(s));
    assert.equal(readCell(pop, SDA, 'D4'), want, s);
    const w = warnings.map(x => (typeof x === 'string' ? x : JSON.stringify(x)));
    assert.ok(!w.some(x => /D4/.test(x)), `${s}: ${JSON.stringify(w)}`);
  }
});

test("D4 is left blank with a warning for a value not on DOEE's list", async () => {
  for (const legacy of ['MS4', 'CSS', 'Non-MS4', null]) {
    const p = await parsedSample('MinnesotaAve');
    p.project.ms4 = legacy;
    const { pop, warnings } = await populate(p);
    assert.equal(readCell(pop, SDA, 'D4') ?? null, null, String(legacy));
    const w = warnings.map(x => (typeof x === 'string' ? x : JSON.stringify(x)));
    const d4 = w.filter(x => /D4/.test(x));
    assert.equal(d4.length, 1, JSON.stringify(d4));
    assert.match(d4[0], /not on DOEE's list/);
    assert.ok(d4[0].includes('PROJECT B5 "Sewer System (DOEE MS4 / CSS)"'), d4[0]);
    assert.match(d4[0], /Non-tidal MS4/);
  }
});

// ----- DOEE 'Site Data' N19 / U19: frozen real-Excel values -----
const { DEPTH_CASES, caseProject } = await import('./retention-depth-cases.mjs');

for (const c of DEPTH_CASES) {
  test(`retention depths match Excel 'Site Data' N19/U19: ${c.name}`, async () => {
    const p = caseProject(await parsedSample('TwoMethods'), c);
    assert.deepEqual(mapping.retentionDepths(p), { mld: c.excel.N19, msi: c.excel.U19 });
    const depth = c.trigger === 'MSI' ? c.excel.U19 : c.excel.N19;
    p.project.rainfallRetention = depth === 0 ? 1.2 : depth;
    const w = mapping.build(p).warnings.map(String).filter(x => /retention depth/.test(x));
    if (depth === 0) {
      assert.equal(w.length, 1, JSON.stringify(w));
      assert.match(w[0], /below DOEE's area thresholds, so DOEE requires no retention volume/);
    } else {
      assert.deepEqual(w, []);
    }
  });
}
