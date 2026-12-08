// tests/mappings/general-retention-train.test.mjs
//
// Treatment trains in the official General Retention Compliance Calculator,
// '2. BMP Data' rows 7..55:
//   B = CONCATENATE(C, "-", D)                    (BMP ID)
//   P = 1.7/12*(0*J + 0.25*K + 0.95*SUM(L:M))
//   Q = SUMIFS(Volume_Remaining (U), BMP_ID (B), "<>", DownstreamBMP (X), B)
//   R = P + Q
//   T = trees: count × 5/10/10/20/30/40; PP Standard 0.05*M; PP Enhanced w/
//       Underdrain 0.05*M + H; else MIN(VLOOKUP(F,'BMP Types'!C2:D15,2)*S, R)
//   U = MAX(R − T, 0)
// The populator writes C, D, F, I, J..M, S and X; this test evaluates the
// official formulas over the written cells and compares R / T / U with the
// template (hand-checked TwoMethods values, see workbook/sample_two_methods.py).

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
const { trainChecks, officialDownstreamId, TRAIN } = await import('../../src/mappings/train.mjs');

const blankBytes = await readFile(join(__dirname, '..', '..', 'blanks', 'general-retention.xlsx'));
const approx = (a, b, tol = 1e-3) =>
  assert.ok(Math.abs(a - b) < tol, `${a} !≈ ${b} (tol ${tol})`);

const TREE_CREDIT = {
  'Tree Planting - Small Tree': 5, 'Tree Planting - Large Tree': 10,
  'Tree Preservation - Small Tree': 10, 'Tree Preservation - Large Tree': 20,
  'Tree Preservation - Special Tree': 30, 'Tree Preservation - Heritage Tree': 40,
};

// Evaluate the official P..U columns over the populated workbook.
function officialRows(pop) {
  const S = '2. BMP Data';
  const factor = {};
  for (let r = 2; r <= 15; r++) {
    const g = readCell(pop, 'BMP Types', `C${r}`);
    if (g) factor[g] = Number(readCell(pop, 'BMP Types', `D${r}`)) || 0;
  }
  const n = (ref) => Number(readCell(pop, S, ref)) || 0;
  const rows = [];
  for (let r = 7; r <= 55; r++) {
    const c = readCell(pop, S, `C${r}`), d = readCell(pop, S, `D${r}`);
    if (c == null || c === '' || d == null || d === '') continue;
    rows.push({
      r, id: `${c}-${d}`, name: readCell(pop, S, `E${r}`), group: readCell(pop, S, `F${r}`),
      trees: n(`I${r}`), H: n(`H${r}`), M: n(`M${r}`), Sv: n(`S${r}`),
      X: readCell(pop, S, `X${r}`) ?? null,
      P: 1.7 / 12 * (0 * n(`J${r}`) + 0.25 * n(`K${r}`) + 0.95 * (n(`L${r}`) + n(`M${r}`))),
    });
  }
  // Iterate Q/R/T/U to a fixed point (the sheet's own recalculation).
  for (const row of rows) row.U = 0;
  for (let pass = 0; pass < rows.length + 1; pass++) {
    for (const row of rows) {
      row.Q = rows.filter(o => o.X != null && String(o.X).toLowerCase() === row.id.toLowerCase())
                  .reduce((s, o) => s + o.U, 0);
      row.R = row.P + row.Q;
      const g = row.group;
      if (g in TREE_CREDIT) row.T = TREE_CREDIT[g] * row.trees;
      else if (g === 'Permeable Pavement - Standard') row.T = Math.min(0.05 * row.M, row.R);
      else if (g === 'Permeable Pavement - Enhanced w/ Underdrain') row.T = Math.min(0.05 * row.M + row.H, row.R);
      else row.T = Math.min((factor[g] ?? 0) * row.Sv, row.R);
      row.U = Math.max(row.R - row.T, 0);
    }
  }
  return Object.fromEntries(rows.map(o => [o.name, o]));
}

async function populate(sampleName, mutate = null) {
  const bytes = await readFile(join(ROOT, sampleName));
  const wb = XLSX.read(new Uint8Array(bytes), { type: 'array' });
  const parsed = parseWorkbook(wb);
  if (mutate) mutate(parsed);
  const result = await applyMapping(mapping, parsed, blankBytes);
  const pop = await openXlsx(Buffer.from(await result.blob.arrayBuffer()));
  return { pop, parsed, warnings: result.warnings };
}

test('TwoMethods: X = official ID of the downstream row', async () => {
  const { pop } = await populate('SW_Required_Provided_DOEE_EISA438_SAMPLE_TwoMethods.xlsx');
  const rows = officialRows(pop);
  assert.equal(rows['BMP-01-BIO-A'].X, rows['BMP-03-SW-DOEE'].id);
  assert.equal(rows['BMP-02-BIO-B'].X, rows['BMP-04-SW-ACT'].id);
  assert.equal(rows['BMP-01-BIO-A'].X, '1-DOEE');
  assert.equal(rows['BMP-03-SW-DOEE'].X, null);
  assert.equal(rows['BMP-04-SW-ACT'].X, null);
});

test('TwoMethods: official P, Q, R, T, U = template (hand-checked)', async () => {
  const { pop, warnings } = await populate('SW_Required_Provided_DOEE_EISA438_SAMPLE_TwoMethods.xlsx');
  const o = officialRows(pop);
  for (const n of ['BMP-01-BIO-A', 'BMP-02-BIO-B']) {
    approx(o[n].P, 423.9375); approx(o[n].Q, 0); approx(o[n].R, 423.9375);
    approx(o[n].T, 234.375); approx(o[n].U, 189.5625);
  }
  approx(o['BMP-03-SW-DOEE'].P, 269.16667);
  approx(o['BMP-03-SW-DOEE'].Q, 189.5625);
  approx(o['BMP-03-SW-DOEE'].R, 458.72917);
  approx(o['BMP-03-SW-DOEE'].T, 458.72917);
  approx(o['BMP-03-SW-DOEE'].U, 0);
  approx(o['BMP-04-SW-ACT'].R, 458.72917);
  approx(o['BMP-04-SW-ACT'].T, 353.616);
  approx(o['BMP-04-SW-ACT'].U, 105.11317);
  approx(Object.values(o).reduce((s, x) => s + x.T, 0), 1281.09517);
  assert.ok(!warnings.some(w => String(w).includes('⚠')), JSON.stringify(warnings));
});

test('MinnesotaAve (no trains, tree rows inserted): X blank, official T = template col AS', async () => {
  const { pop } = await populate('SW_Required_Provided_DOEE_EISA438_SAMPLE_MinnesotaAve.xlsx');
  const o = officialRows(pop);
  assert.ok(Object.values(o).every(x => x.X == null));
  // Template col AS: structural rows. The planters are Standard bioretention
  // (HSG D), so AS = 0.6·Sv: 0.6·328.125, 0.6·351.5625, 0.6·1562.5.
  const templateAS = { 'BMP-02-A': 196.875, 'BMP-03-A': 516, 'BMP-06-A': 210.9375, 'BMP-08-A': 937.5 };
  for (const [name, as] of Object.entries(templateAS)) approx(o[name].T, as);
});

test('a train into a BMP that has tree rows inserted after it targets the host row', async () => {
  const { pop, parsed } = await populate('SW_Required_Provided_DOEE_EISA438_SAMPLE_MinnesotaAve.xlsx',
    (p) => { p.bmps.find(b => b.name === 'BMP-07-A').downstream = 'bmp-06-a'; });
  const o = officialRows(pop);
  assert.equal(o['BMP-07-A'].X, '6-A');
  assert.equal(o['BMP-06-A'].id, '6-A');
  // Inserted tree rows (BMP-06-T has its own row) never route.
  assert.ok(Object.values(o).filter(x => x.X != null).length === 1);
  assert.equal(trainChecks(parsed.bmps)[parsed.bmps.findIndex(b => b.name === 'BMP-07-A')], TRAIN.OK);
});

test('guarded rows (not found / loop) are not routed and warn', async () => {
  const { pop, warnings } = await populate('SW_Required_Provided_DOEE_EISA438_SAMPLE_TwoMethods.xlsx',
    (p) => {
      p.bmps[0].downstream = 'Nope';
      p.bmps[2].downstream = 'BMP-04-SW-ACT';
      p.bmps[3].downstream = 'BMP-03-SW-DOEE';
    });
  const o = officialRows(pop);
  assert.ok(Object.values(o).every(x => x.X == null || x.name === 'BMP-02-BIO-B'));
  const text = warnings.map(String).join('\n');
  assert.ok(text.includes('BMP-01-BIO-A: ⚠ Downstream BMP not found'));
  assert.ok(text.includes('BMP-03-SW-DOEE: ⚠ Treatment-train loop'));
});

test('shared CDA between structural BMPs warns', async () => {
  const { warnings } = await populate('SW_Required_Provided_DOEE_EISA438_SAMPLE_TwoMethods.xlsx',
    (p) => { p.bmps[1].cdaId = 'CDA-1'; });
  assert.ok(warnings.map(String).some(w => w.includes('⚠ CDA shared with another BMP')));
});

test('officialDownstreamId: tree-row copies resolve through the parsed list', () => {
  const parsed = { bmps: [
    { name: 'BMP-01-A', sdaId: 'SDA-1', type: 'Bioretention', downstream: 'BMP-02-B' },
    { name: 'BMP-02-B', sdaId: 'SDA-2', type: 'Dry Swale' },
  ] };
  assert.equal(officialDownstreamId({ ...parsed.bmps[0] }, parsed), '2-B');
  assert.equal(officialDownstreamId({ ...parsed.bmps[0], treeHost: 'BMP-01-A' }, parsed), null);
});

test('SWDB build warns on a shared CDA too (one CDA land-cover row per BMP)', async () => {
  const { target: swdb } = await import('../../src/mappings/swdb-prow.mjs');
  const bytes = await readFile(join(ROOT, 'SW_Required_Provided_DOEE_EISA438_SAMPLE_TwoMethods.xlsx'));
  const parsed = parseWorkbook(XLSX.read(new Uint8Array(bytes), { type: 'array' }));
  assert.deepEqual(swdb.build(parsed).warnings, []);
  parsed.bmps[1].cdaId = 'cda-1';
  assert.ok(swdb.build(parsed).warnings.some(w => w.includes('⚠ CDA shared with another BMP')));
});
