// tests/mappings/trees-any-row.test.mjs
//
// The template's Rv (BMP col AQ) adds the tree credit (col AN) on every BMP
// row with tree counts, not only on Planted / Preserve Trees rows, and DOEE
// gives trees planted inside another BMP (e.g. a bioretention cell) the same
// per-tree retention value. The official workbooks carry one BMP group per
// row, so every tree class on any BMP row is written as its own tree row
// (one class per row, count in the tree cell), in the host BMP's SDA.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const jszipSrc = await readFile(join(__dirname, '..', '..', 'lib', 'jszip.min.js'), 'utf8');
globalThis.JSZip = new Function(jszipSrc + '; return JSZip;')();
const sheetjsSrc = await readFile(join(__dirname, '..', '..', 'lib', 'sheetjs-bundle.js'), 'utf8');
const XLSX = new Function(sheetjsSrc + '; return XLSX;')();

const { parseWorkbook } = await import('../../src/parse.mjs');
const { applyMapping } = await import('../../src/populate.mjs');
const { openXlsx, readCell } = await import('../../src/xlsx-surgical.mjs');
const { target: genRet } = await import('../../src/mappings/general-retention.mjs');
const { target: swdb } = await import('../../src/mappings/swdb-prow.mjs');
const { target: swmp } = await import('../../src/mappings/swmp-bmp-calc.mjs');
const { target: mep } = await import('../../src/mappings/ddot-mep.mjs');

const ROOT = join(__dirname, '..', '..', '..');
const blank = (f) => readFile(join(__dirname, '..', '..', 'blanks', f));

// TwoMethods: BMP-01-BIO-A (row 6, Bioretention, SDA-1 / CDA-1) gets
// 2 new small trees (col AH) + 1 preserved large tree (col AK).
const twBytes = await readFile(join(ROOT, 'SW_Required_Provided_DOEE_EISA438_SAMPLE_TwoMethods.xlsx'));
const twWb = XLSX.read(new Uint8Array(twBytes), { type: 'array', sheetStubs: true });
twWb.Sheets.BMP.AH6 = { t: 'n', v: 2 };
twWb.Sheets.BMP.AK6 = { t: 'n', v: 1 };
const parsed = parseWorkbook(twWb);

async function populate(mapping, blankFile, options) {
  const res = await applyMapping(mapping, parsed, await blank(blankFile), options);
  return res;
}
const open = async (blob) => openXlsx(Buffer.from(await blob.arrayBuffer()));

test('parse: tree counts on a non-tree BMP row are kept', () => {
  const bio = parsed.bmps.find(b => b.name === 'BMP-01-BIO-A');
  assert.equal(bio.type, 'Bioretention');
  assert.deepEqual(bio.trees, {
    plantedSmall: 2, plantedLarge: 0, preservedSmall: 0,
    preservedLarge: 1, preservedSpecial: 0, preservedHeritage: 0,
  });
  assert.equal(parsed.bmps.find(b => b.name === 'BMP-02-BIO-B').trees, undefined);
});

test('General Retention: bioretention trees become tree rows after the host', async () => {
  const wb = await open((await populate(genRet, 'general-retention.xlsx')).blob);
  const S = '2. BMP Data';
  // Host row keeps its own group and no tree count.
  assert.equal(readCell(wb, S, 'E7'), 'BMP-01-BIO-A');
  assert.equal(readCell(wb, S, 'F7'), 'Bioretention - Enhanced');
  assert.equal(readCell(wb, S, 'I7'), null);
  // One row per tree class, same SDA, its own BMP number.
  assert.equal(readCell(wb, S, 'C8'), 1);
  assert.equal(readCell(wb, S, 'F8'), 'Tree Planting - Small Tree');
  assert.equal(readCell(wb, S, 'I8'), 2);
  assert.equal(readCell(wb, S, 'C9'), 1);
  assert.equal(readCell(wb, S, 'F9'), 'Tree Preservation - Large Tree');
  assert.equal(readCell(wb, S, 'I9'), 1);
  assert.notEqual(readCell(wb, S, 'D8'), readCell(wb, S, 'D7'));
  assert.notEqual(readCell(wb, S, 'D9'), readCell(wb, S, 'D8'));
  // Tree rows carry no CDA land cover or Sv (the host row already claims the CDA).
  // (0 is written for a BMP with no CDA, as on the existing tree rows.)
  for (const c of ['J', 'K', 'L', 'M']) {
    assert.ok(!readCell(wb, S, `${c}8`), `${c}8`);
    assert.ok(!readCell(wb, S, `${c}9`), `${c}9`);
  }
  assert.equal(readCell(wb, S, 'S8'), null);
  assert.equal(readCell(wb, S, 'S9'), null);
  // Next BMP follows the tree rows.
  assert.equal(readCell(wb, S, 'E10'), 'BMP-02-BIO-B');
});

test('SWDB PROW: bioretention trees become tree rows with the DOEE spread class', async () => {
  const wb = await open((await populate(swdb, 'swdb-prow.xlsx')).blob);
  const S = 'BMPs';
  assert.equal(readCell(wb, S, 'I4'), 'BMP-01-BIO-A');
  assert.equal(readCell(wb, S, 'AB4'), null);
  assert.equal(readCell(wb, S, 'C5'), 1);
  assert.equal(readCell(wb, S, 'J5'), 'Tree Planting and Preservation');
  assert.equal(readCell(wb, S, 'K5'), 'Tree planting - Average spread < 40 feet');
  assert.equal(readCell(wb, S, 'AB5'), 2);
  assert.equal(readCell(wb, S, 'K6'), 'Tree preservation - Average spread > 40 feet');
  assert.equal(readCell(wb, S, 'AB6'), 1);
  assert.equal(readCell(wb, S, 'V5'), null);
  assert.equal(readCell(wb, S, 'I7'), 'BMP-02-BIO-B');
});

test('SWMP-BMP Calc: the bioretention file also fills the tree sheet', async () => {
  const res = await populate(swmp, 'swmp-bmp-calc.xlsm');
  const file = res.outputs.find(o => o.filename.includes('BMP-01-BIO-A'));
  const wb = await open(file.blob);
  assert.equal(readCell(wb, '3.6 Bioretention', 'C58'), 150);
  assert.equal(readCell(wb, '3.14 Tree Planting Preservation', 'C37'), 2);
  assert.equal(readCell(wb, '3.14 Tree Planting Preservation', 'C40'), 1);
  assert.equal(readCell(wb, '3.14 Tree Planting Preservation', 'C38'), null);
  const other = await open(res.outputs.find(o => o.filename.includes('BMP-02-BIO-B')).blob);
  assert.equal(readCell(other, '3.14 Tree Planting Preservation', 'C37'), null);
});

test('DDOT MEP: preserved trees on a bioretention row count toward the SDA', async () => {
  const wb = await open((await populate(mep, 'ddot-mep.xlsx')).blob);
  assert.equal(readCell(wb, '30% Phase', 'A12'), 1);
  assert.equal(readCell(wb, '30% Phase', 'P12'), 1);
});

// Official General Retention T for tree groups (2. BMP Data col T).
const OFFICIAL_TREE_CF = {
  'Tree Planting - Small Tree': 5, 'Tree Planting - Large Tree': 10,
  'Tree Preservation - Small Tree': 10, 'Tree Preservation - Large Tree': 20,
  'Tree Preservation - Special Tree': 30, 'Tree Preservation - Heritage Tree': 40,
};
// Template col AN: Σ count × PARAMS_Trees credit.
const TEMPLATE_CODES = {
  plantedSmall: 'T-1 Small', plantedLarge: 'T-1 Large', preservedSmall: 'T-2 Small',
  preservedLarge: 'T-2 Large', preservedSpecial: 'T-2 Special', preservedHeritage: 'T-2 Heritage',
};

async function officialTreeCfBySda(p, bytes) {
  const res = await applyMapping(genRet, p, bytes);
  const wb = await open(res.blob);
  const out = {};
  for (let r = 7; r <= 60; r++) {
    const g = readCell(wb, '2. BMP Data', `F${r}`);
    if (!(g in OFFICIAL_TREE_CF)) continue;
    const sda = readCell(wb, '2. BMP Data', `C${r}`);
    out[sda] = (out[sda] || 0) + OFFICIAL_TREE_CF[g] * readCell(wb, '2. BMP Data', `I${r}`);
  }
  return out;
}
function templateTreeCfBySda(p) {
  const out = {};
  for (const b of p.bmps) {
    if (!b.trees) continue;
    const cf = Object.entries(TEMPLATE_CODES)
      .reduce((s, [k, code]) => s + (b.trees[k] || 0) * p.params.treeCredits[code], 0);
    if (!cf) continue;
    const sda = Number(/(\d+)/.exec(b.sdaId)[1]);
    out[sda] = (out[sda] || 0) + cf;
  }
  return out;
}

test('General Retention tree credit per SDA equals the template col AN total (synthetic)', async () => {
  const bytes = await blank('general-retention.xlsx');
  assert.deepEqual(await officialTreeCfBySda(parsed, bytes), templateTreeCfBySda(parsed));
  assert.deepEqual(templateTreeCfBySda(parsed), { 1: 2 * 5 + 1 * 20 });
});

test('General Retention tree credit per SDA equals the template for MinnesotaAve (SDA-5 mixed classes)', async () => {
  const mBytes = await readFile(join(ROOT, 'SW_Required_Provided_DOEE_EISA438_SAMPLE_MinnesotaAve.xlsx'));
  const p = parseWorkbook(XLSX.read(new Uint8Array(mBytes), { type: 'array', sheetStubs: true }));
  const official = await officialTreeCfBySda(p, await blank('general-retention.xlsx'));
  const template = templateTreeCfBySda(p);
  assert.deepEqual(official, template);
  assert.equal(template[5], 8 * 10 + 2 * 20, 'BMP-05-T: 8 planted large + 2 preserved large');
  assert.equal(template[8], 3 * 10);
});
