// Impervious Surface Disconnection BMPs (template BMP col CP = SAp, CQ = Rv
// = rate·SAp/100 held as the Sv) in the official workbooks, from the
// BmpTypes root sample:
//   General Retention '2. BMP Data': F one of the four disconnection groups
//     ('BMP Types' A4:A7), G = Disconnection Area (SAp), S = Sv (template AO);
//     T = MIN(0.04·G / 0.02·G / 0.06·G / 0.04·G, R).
//   SWMP-BMP Calc '3.4 Impervious Surface Discon.': C26..C29 (one row per
//     disconnection type) = SAp; D = rate·C/100 is a formula.
//   SWDB 'BMPs': J "Impervious Surface Disconnection", K the SWDB type name,
//     V = Sv, W = Disconnection Receiving area (SAp).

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
const { bmpSv, bmpParamWarnings, BMP_TYPE_SPECS, DISC_RATE, DISC_SWMP_ROW, DISC_SWDB_TYPE, discReceivingArea } =
  await import('../../src/mappings/bmp-sv.mjs');
const calc = await import('../../../summary_calculator/src/calc.mjs');
const gr = (await import('../../src/mappings/general-retention.mjs')).target;
const swmp = (await import('../../src/mappings/swmp-bmp-calc.mjs')).target;
const swdb = (await import('../../src/mappings/swdb-prow.mjs')).target;

const bytes = await readFile(join(ROOT, 'SW_Required_Provided_DOEE_EISA438_SAMPLE_BmpTypes.xlsx'));
const parsed = parseWorkbook(XLSX.read(new Uint8Array(bytes), { type: 'array' }));
const blank = (f) => readFile(join(__dirname, '..', '..', 'blanks', f));
const DISC = 'Impervious Surface Disconnection';
const SHEET = '3.4 Impervious Surface Discon.';
const discs = parsed.bmps.filter(b => b.type === DISC);

test('parse: the disconnections carry their receiving area SAp', () => {
  assert.deepEqual(discs.map(b => [b.name, b.subType, b.disc?.sap]), [
    ['BMP-04-DISC-D1AB', 'D-1 (A/B)', 400],
    ['BMP-05-DISC-D1CD', 'D-1 (C/D)', 400],
    ['BMP-06-DISC-D2', 'D-2', 600],
    ['BMP-07-DISC-D3', 'D-3', 400],
  ]);
});

test('spec: Disconnection is a PARAMS type filling SWMP-BMP Calc 3.4', () => {
  assert.deepEqual(BMP_TYPE_SPECS[DISC], { params: true, swmpSheet: SHEET });
});

test('bmpSv: Sv = rate·SAp/100; unknown sub-type → null with the no-credit warning', () => {
  assert.deepEqual(discs.map(b => bmpSv(b, parsed)), [16, 8, 36, 16]);
  assert.equal(bmpSv({ ...discs[0], disc: { sap: null } }, parsed), 0);
  assert.deepEqual(bmpParamWarnings(parsed), []);
  const bad = { ...discs[0], name: 'DISC-X', subType: 'D-9' };
  assert.equal(bmpSv(bad, parsed), null);
  assert.deepEqual(bmpParamWarnings({ ...parsed, bmps: [bad] }),
    ["DISC-X: Type/Sub-Type 'Impervious Surface Disconnection / D-9' not in PARAMS — no credit"]);
});

test('General Retention: F names the DOEE group, G = SAp, S = Sv', async () => {
  const res = await applyMapping(gr, parsed, await blank('general-retention.xlsx'));
  const pop = await openXlsx(Buffer.from(await res.blob.arrayBuffer()));
  const S = '2. BMP Data';
  const rows = {};
  for (let r = 7; r <= 55; r++) {
    const e = readCell(pop, S, `E${r}`);
    if (e) rows[e] = ['F', 'G', 'S'].map(c => readCell(pop, S, `${c}${r}`));
  }
  assert.deepEqual(rows['BMP-04-DISC-D1AB'], ['Disconnection to a Pervious Area (A/B Soils)', 400, 16]);
  assert.deepEqual(rows['BMP-05-DISC-D1CD'], ['Disconnection to a Pervious Area (C/D Soils)', 400, 8]);
  assert.deepEqual(rows['BMP-06-DISC-D2'], ['Disconnection to a Conservation Area', 600, 36]);
  assert.deepEqual(rows['BMP-07-DISC-D3'], ['Disconnection to Amended Soils', 400, 16]);
  // Other BMPs leave G blank.
  assert.equal(rows['BMP-01-GC'][1], null);
  // The four names are 'BMP Types' A4:A7, the rows DOEE's T reads for G.
  const names = [4, 5, 6, 7].map(r => readCell(pop, 'BMP Types', `A${r}`));
  assert.deepEqual(names, ['Disconnection to a Pervious Area (A/B Soils)',
    'Disconnection to a Pervious Area (C/D Soils)', 'Disconnection to a Conservation Area',
    'Disconnection to Amended Soils']);
  assert.ok(!res.warnings.some(w => /no credit/.test(typeof w === 'string' ? w : w.reason)));
});

test('General Retention: an unknown sub-type leaves F, G and S blank', async () => {
  const bad = { ...discs[0], name: 'DISC-X', subType: 'D-9' };
  const res = await applyMapping(gr, { ...parsed, bmps: [bad] }, await blank('general-retention.xlsx'));
  const pop = await openXlsx(Buffer.from(await res.blob.arrayBuffer()));
  assert.equal(readCell(pop, '2. BMP Data', 'E7'), 'DISC-X');
  assert.deepEqual(['F7', 'G7', 'S7'].map(r => readCell(pop, '2. BMP Data', r) ?? null), [null, null, null]);
});

test('SWMP-BMP Calc: one file per disconnection with SAp in its type row', () => {
  assert.equal(swmp.skipIf(parsed), null);
  const { fanOut, warnings } = swmp.build(parsed);
  const cellsOf = (name) => fanOut.find(f => f.bmpName === name)?.cells;
  assert.deepEqual(cellsOf('BMP-04-DISC-D1AB'), [{ sheet: SHEET, ref: 'C26', value: 400 }]);
  assert.deepEqual(cellsOf('BMP-05-DISC-D1CD'), [{ sheet: SHEET, ref: 'C27', value: 400 }]);
  assert.deepEqual(cellsOf('BMP-06-DISC-D2'), [{ sheet: SHEET, ref: 'C28', value: 600 }]);
  assert.deepEqual(cellsOf('BMP-07-DISC-D3'), [{ sheet: SHEET, ref: 'C29', value: 400 }]);
  assert.equal(fanOut.find(f => f.bmpName === 'BMP-07-DISC-D3').filename,
    'SWMP-BMP Calc Spreadsheet - BMP-07-DISC-D3.xlsx');
  // The sample's green roofs add their MWR-default notes (green-roof.test.mjs).
  assert.deepEqual(warnings.filter(w => /DISC/.test(w)), []);
  assert.ok(warnings.every(w => /GR-.*MWR defaults used/.test(w)), warnings.join(' | '));
});

test('SWMP-BMP Calc: the 3.4 rows exist on the official blank', async () => {
  const pop = await openXlsx(await blank('swmp-bmp-calc.xlsm'));
  assert.ok(SHEET in pop.sheetMap);
  assert.deepEqual([26, 27, 28, 29].map(r => readCell(pop, SHEET, `B${r}`)),
    ['D-1 (A/B)', 'D-1 (C/D)', 'D-2', 'D-3']);
});

test('SWMP-BMP Calc: an unknown sub-type or a missing SAp writes no file', () => {
  const bad = { ...discs[0], name: 'DISC-X', subType: 'D-9' };
  const r1 = swmp.build({ ...parsed, bmps: [bad] });
  assert.equal(r1.fanOut.length, 0);
  assert.ok(r1.warnings.some(w => /DISC-X.*no credit/.test(w)));
  const r2 = swmp.build({ ...parsed, bmps: [{ ...discs[0], disc: { sap: null } }] });
  assert.equal(r2.fanOut.length, 0);
  assert.deepEqual(r2.warnings, ['BMP-04-DISC-D1AB: SAp (BMP col CP) blank — no SWMP-BMP Calc file.']);
});

test('DISC_RATE / DISC_SWMP_ROW are the summary engine’s (calc.mjs)', () => {
  assert.deepEqual(DISC_RATE, calc.DISC_RATE);
  assert.deepEqual(DISC_SWMP_ROW, calc.DISC_SWMP_ROW);
});

test('discReceivingArea: SAp on a disconnection row with a known sub-type only', () => {
  assert.deepEqual(discs.map(discReceivingArea), [400, 400, 600, 400]);
  assert.equal(discReceivingArea({ ...discs[0], subType: 'D-9' }), null);
  assert.equal(discReceivingArea({ ...discs[0], disc: { sap: null } }), null);
  assert.equal(discReceivingArea({ ...discs[0], treeClass: { count: 1 } }), null);
  assert.equal(discReceivingArea(parsed.bmps.find(b => b.type === 'Grass Channel')), null);
});

test('SWDB: the four K names are on the official blank’s BMP Types list', async () => {
  const pop = await openXlsx(await blank('swdb-prow.xlsx'));
  const names = new Set();
  for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    for (let r = 1; r <= 30; r++) {
      const v = readCell(pop, 'BMP Types', `${c}${r}`);
      if (typeof v === 'string') names.add(v);
    }
  }
  assert.ok(names.has(DISC));
  for (const k of Object.values(DISC_SWDB_TYPE)) assert.ok(names.has(k), k);
});

test('SWDB: J / K disconnection names, V = Sv, W = SAp', async () => {
  const res = await applyMapping(swdb, parsed, await blank('swdb-prow.xlsx'));
  const pop = await openXlsx(Buffer.from(await res.blob.arrayBuffer()));
  const rows = {};
  for (let r = 4; r <= 30; r++) {
    const i = readCell(pop, 'BMPs', `I${r}`);
    if (i) rows[i] = ['J', 'K', 'V', 'W'].map(c => readCell(pop, 'BMPs', `${c}${r}`));
  }
  assert.deepEqual(rows['BMP-04-DISC-D1AB'], [DISC, 'Simple disconnection to a pervious area - A/B Soils', 16, 400]);
  assert.deepEqual(rows['BMP-05-DISC-D1CD'], [DISC, 'Simple disconnection to a pervious area - C/D Soils', 8, 400]);
  assert.deepEqual(rows['BMP-06-DISC-D2'], [DISC, 'Simple disconnection to a conservation area', 36, 600]);
  assert.deepEqual(rows['BMP-07-DISC-D3'], [DISC, 'Simple disconnection to amended soils', 16, 400]);
  assert.equal(rows['BMP-01-GC'][3] ?? null, null);
});
