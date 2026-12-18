// tests/mappings/rainwater-harvesting.test.mjs
//
// DOEE "Rainwater Harvesting Storage Volume Calculator" (v3.1, May 7 2026),
// populator/blanks/rainwater-harvesting.xlsx, sheet "Input":
//   L4  = Storm Event (pre-filled 1.7") — never written
//   L7  = impervious cover in CDA (SF)   — Rv 0.95 in the calculator
//   L9  = compacted cover in CDA (SF)    — Rv 0.25 in the calculator
//   L15 / L17 = upstream retention / overflow — never written
// One calculator per Rainwater Harvesting BMP (fan-out), filled with that
// BMP's CDA land cover: L7 = impervious + BMP cover (General Retention
// '2. BMP Data' L + M, both 0.95 in DOEE's P), L9 = compacted (K). Natural
// cover (J, Rv 0) has no calculator input. No RWH BMP → the target is
// skipped as before.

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

const { populateAll, applyMapping } = await import('../../src/populate.mjs');
const { openXlsx, readCell } = await import('../../src/xlsx-surgical.mjs');
const { parseWorkbook } = await import('../../src/parse.mjs');
const { target: rwhMapping } = await import('../../src/mappings/rainwater-harvesting.mjs');
const gr = (await import('../../src/mappings/general-retention.mjs')).target;

const sample = async (name) => parseWorkbook(XLSX.read(new Uint8Array(
  await readFile(join(ROOT, `SW_Required_Provided_DOEE_EISA438_SAMPLE_${name}.xlsx`))), { type: 'array' }));
const blankBytes = await readFile(join(__dirname, '..', '..', 'blanks', 'rainwater-harvesting.xlsx'));
const bt = await sample('BmpTypes');

test('rainwater-harvesting: skipped on the samples with no RWH BMP', async () => {
  for (const name of ['MinnesotaAve', 'Trail', 'TwoMethods']) {
    const results = await populateAll(await sample(name), {
      mappings: [rwhMapping], blanks: { 'rainwater-harvesting': blankBytes } });
    assert.equal(results.outputs.length, 0, name);
    assert.equal(results.skipped.length, 1, name);
    assert.match(results.skipped[0].reason, /no rainwater harvesting/i, name);
  }
  assert.match(rwhMapping.skipIf({ bmps: [] }), /no rainwater harvesting/i);
  assert.match(rwhMapping.skipIf({ bmps: [{ name: 'B', type: 'Bioretention' }] }), /no rainwater harvesting/i);
});

test('rainwater-harvesting: BmpTypes → one calculator for its one RWH BMP', async () => {
  assert.equal(rwhMapping.skipIf(bt), null);
  const { fanOut, warnings } = rwhMapping.build(bt);
  assert.deepEqual(fanOut, [{
    filename: 'Rainwater Harvesting Storage Volume Calculator - BMP-03-RWH.xlsx',
    bmpName: 'BMP-03-RWH',
    cells: [
      { sheet: 'Input', ref: 'L7', value: 5000 },
      { sheet: 'Input', ref: 'L9', value: 0 },
    ],
  }]);
  assert.deepEqual(warnings, []);
});

test('rainwater-harvesting: one file per RWH BMP; L7 = impervious + BMP cover, L9 = compacted', () => {
  const parsed = {
    project: {},
    cdas: [
      { cdaId: 'CDA-A', landUse: 'Impervious Non-Vehicular', postIn: 3000 },
      { cdaId: 'CDA-A', landUse: 'Impervious Vehicular', postIn: 1000 },
      { cdaId: 'CDA-A', landUse: 'BMP', postIn: 200 },
      { cdaId: 'CDA-A', landUse: 'Compacted (Open Space)', postIn: 800 },
      { cdaId: 'CDA-A', landUse: 'Natural (Woods)', postIn: 500 },
      { cdaId: 'CDA-B', landUse: 'Impervious Non-Vehicular', postIn: 2500 },
    ],
    bmps: [
      { name: 'RWH/1', type: 'Rainwater Harvesting', cdaId: 'CDA-A' },
      { name: 'BIO-1', type: 'Bioretention', cdaId: 'CDA-C' },
      { name: 'RWH-2', type: 'Rainwater Harvesting', cdaId: 'CDA-B' },
    ],
  };
  const { fanOut } = rwhMapping.build(parsed);
  assert.deepEqual(fanOut.map(f => [f.filename, f.cells.map(c => [c.ref, c.value])]), [
    ['Rainwater Harvesting Storage Volume Calculator - RWH_1.xlsx', [['L7', 4200], ['L9', 800]]],
    ['Rainwater Harvesting Storage Volume Calculator - RWH-2.xlsx', [['L7', 2500], ['L9', 0]]],
  ]);
});

test('rainwater-harvesting: an RWH BMP with no CDA gets a calculator with no area and a warning', () => {
  const { fanOut, warnings } = rwhMapping.build({ project: {}, cdas: [],
    bmps: [{ name: 'RWH-X', type: 'Rainwater Harvesting', cdaId: null }] });
  assert.deepEqual(fanOut, [{ filename: 'Rainwater Harvesting Storage Volume Calculator - RWH-X.xlsx',
    bmpName: 'RWH-X', cells: [] }]);
  assert.ok(warnings.some(w => /RWH-X.*no CDA/.test(w)), JSON.stringify(warnings));
});

test('rainwater-harvesting: L7 / L9 match General Retention K / L + M for the same BMP', async () => {
  const d = gr.derivations;
  const bmp = bt.bmps.find(b => b.type === 'Rainwater Harvesting');
  const { fanOut } = rwhMapping.build(bt);
  const v = Object.fromEntries(fanOut[0].cells.map(c => [c.ref, c.value]));
  assert.equal(v.L7, d.cdaImperviousSf(bmp, bt) + d.cdaBmpSf(bmp, bt));
  assert.equal(v.L9, d.cdaCompactedSf(bmp, bt));
});

test('rainwater-harvesting: populated file has L7 / L9 written, L4 / L15 / L17 untouched', async () => {
  const res = await applyMapping(rwhMapping, bt, blankBytes);
  assert.equal(res.outputs.length, 1);
  assert.equal(res.outputs[0].filename, 'Rainwater Harvesting Storage Volume Calculator - BMP-03-RWH.xlsx');
  const pop = await openXlsx(Buffer.from(await res.outputs[0].blob.arrayBuffer()));
  const blank = await openXlsx(blankBytes);
  assert.equal(readCell(pop, 'Input', 'L7'), 5000);
  assert.equal(readCell(pop, 'Input', 'L9'), 0);
  for (const ref of ['A1', 'L4', 'L15', 'L17', 'L11']) {
    assert.deepEqual(readCell(pop, 'Input', ref), readCell(blank, 'Input', ref), ref);
  }
  assert.equal(readCell(pop, 'Input', 'L4'), 1.7);
});

test('rainwater-harvesting: populateAll lists one output per RWH BMP', async () => {
  const results = await populateAll(bt, { mappings: [rwhMapping], blanks: { 'rainwater-harvesting': blankBytes } });
  assert.deepEqual(results.skipped, []);
  assert.deepEqual(results.outputs.map(o => o.filename),
    ['Rainwater Harvesting Storage Volume Calculator - BMP-03-RWH.xlsx']);
});

// ── The RWH BMP in the other official workbooks ─────────────────────────
const swmp = (await import('../../src/mappings/swmp-bmp-calc.mjs')).target;
const swdb = (await import('../../src/mappings/swdb-prow.mjs')).target;
const { bmpSv, bmpParamWarnings } = await import('../../src/mappings/bmp-sv.mjs');
const blank = (f) => readFile(join(__dirname, '..', '..', 'blanks', f));

test('parse + bmpSv: the RWH BMP carries the calculator Sv (template CO); blank → 0', () => {
  const bmp = bt.bmps.find(b => b.type === 'Rainwater Harvesting');
  assert.deepEqual(bmp.rwh, { sv: 100.41 });
  assert.equal(bmpSv(bmp, bt), 100.41);
  assert.equal(bmpSv({ ...bmp, rwh: { sv: null } }, bt), 0);
  assert.deepEqual(bmpParamWarnings(bt), []);
});

test('General Retention: F "Rainwater Harvesting" and S = Sv', async () => {
  const res = await applyMapping(gr, bt, await blank('general-retention.xlsx'));
  const pop = await openXlsx(Buffer.from(await res.blob.arrayBuffer()));
  const S = '2. BMP Data';
  let row = null;
  for (let r = 7; r <= 55; r++) if (readCell(pop, S, `E${r}`) === 'BMP-03-RWH') row = r;
  assert.ok(row, 'RWH row written');
  assert.equal(readCell(pop, S, `F${row}`), 'Rainwater Harvesting');
  assert.equal(readCell(pop, S, `S${row}`), 100.41);
  assert.equal(readCell(pop, S, `L${row}`), 5000);
  const factor = {};
  for (let r = 2; r <= 15; r++) factor[readCell(pop, 'BMP Types', `C${r}`)] = readCell(pop, 'BMP Types', `D${r}`);
  assert.equal(Number(factor['Rainwater Harvesting']), 1);
});

test('SWDB: J / K Rainwater Harvesting, V = Sv', async () => {
  const res = await applyMapping(swdb, bt, await blank('swdb-prow.xlsx'));
  const pop = await openXlsx(Buffer.from(await res.blob.arrayBuffer()));
  const rows = {};
  for (let r = 4; r <= 20; r++) {
    const i = readCell(pop, 'BMPs', `I${r}`);
    if (i) rows[i] = ['J', 'K', 'V'].map(c => readCell(pop, 'BMPs', `${c}${r}`));
  }
  assert.deepEqual(rows['BMP-03-RWH'], ['Rainwater Harvesting', 'Rainwater harvesting', 100.41]);
});

test('SWMP-BMP Calc: no file for the RWH BMP (the 3.3 sheet has no inputs)', () => {
  const { fanOut } = swmp.build(bt);
  assert.ok(!fanOut.some(f => /BMP-03-RWH/.test(f.filename)), JSON.stringify(fanOut.map(f => f.filename)));
  assert.equal(swmp.skipIf({ bmps: [{ name: 'R', type: 'Rainwater Harvesting' }] }),
    'no supported-type BMPs in template');
  // A tree count on an RWH row still gives that row its tree-sheet file.
  const rwh = bt.bmps.find(b => b.type === 'Rainwater Harvesting');
  const withTree = { ...rwh, trees: { plantedSmall: 0, plantedLarge: 2, preservedSmall: 0,
    preservedLarge: 0, preservedSpecial: 0, preservedHeritage: 0 } };
  const out = swmp.build({ ...bt, bmps: [withTree] }).fanOut;
  assert.equal(out.length, 1);
  assert.ok(out[0].cells.every(c => c.sheet === '3.14 Tree Planting Preservation'), JSON.stringify(out[0].cells));
});

test('rainwater-harvesting: a CDA with no impervious / compacted cover warns that L7 / L9 are 0', () => {
  const cdas = [{ cdaId: 'CDA-WOODS', landUse: 'Natural (Woods)', postIn: 4000 }];
  const { fanOut, warnings } = rwhMapping.build({ project: {}, cdas, bmps: [
    { name: 'RWH-U', type: 'Rainwater Harvesting', cdaId: 'CDA-NOPE' },     // not listed
    { name: 'RWH-N', type: 'Rainwater Harvesting', cdaId: 'CDA-WOODS' },    // natural cover only
  ] });
  assert.deepEqual(fanOut.map(f => f.cells.map(c => c.value)), [[0, 0], [0, 0]]);
  assert.deepEqual(warnings, [
    'RWH-U: CDA CDA-NOPE has no impervious/compacted cover on CDA_Proposed — RWH calculator Input L7 / L9 are 0 (TS!C9 will show #DIV/0!).',
    'RWH-N: CDA CDA-WOODS has no impervious/compacted cover on CDA_Proposed — RWH calculator Input L7 / L9 are 0 (TS!C9 will show #DIV/0!).',
  ]);
  assert.deepEqual(rwhMapping.build(bt).warnings, []);
});
