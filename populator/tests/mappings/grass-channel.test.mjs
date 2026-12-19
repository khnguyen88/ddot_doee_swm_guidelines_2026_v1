// Grass Channel BMPs (template BMP col CX = design-storm Sv) in the official
// workbooks, from the BmpTypes root sample:
//   General Retention '2. BMP Data': F "Grass Channel" / "Grass Channel -
//     Amended Soils" ('BMP Types' C:D → 0.1 / 0.3), S = Sv (template AO).
//   SWMP-BMP Calc '3.9 O-1 Grass Channel': C22 Amended? "Yes" / "No",
//     D22 Sv; E22 = IF(C22="Yes", D22*0.3, D22*0.1).
//   SWDB 'BMPs': J "Open Channel", K "Grass channel" / "Grass channel -
//     amended soils", V = Sv.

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
const { bmpSv, bmpParamWarnings } = await import('../../src/mappings/bmp-sv.mjs');
const gr = (await import('../../src/mappings/general-retention.mjs')).target;
const swmp = (await import('../../src/mappings/swmp-bmp-calc.mjs')).target;
const swdb = (await import('../../src/mappings/swdb-prow.mjs')).target;

const bytes = await readFile(join(ROOT, 'SW_Required_Provided_DOEE_EISA438_SAMPLE_BmpTypes.xlsx'));
const parsed = parseWorkbook(XLSX.read(new Uint8Array(bytes), { type: 'array' }));
const blank = (f) => readFile(join(__dirname, '..', '..', 'blanks', f));

test('parse: the grass channels carry their design-storm Sv', () => {
  const gc = parsed.bmps.filter(b => b.type === 'Grass Channel');
  assert.deepEqual(gc.map(b => [b.name, b.subType, b.grassChannel?.sv]), [
    ['BMP-01-GC', '—', 2050],
    ['BMP-02-GC-AM', 'Amended Soils', 1240],
  ]);
});

test('bmpSv: grass channel Sv = CX; unknown sub-type → null with the no-credit warning', () => {
  const [a, b] = parsed.bmps;
  assert.equal(bmpSv(a, parsed), 2050);
  assert.equal(bmpSv(b, parsed), 1240);
  assert.deepEqual(bmpParamWarnings(parsed), []);
  const bad = { ...a, name: 'GC-X', subType: 'Enhanced' };
  assert.equal(bmpSv(bad, parsed), null);
  assert.deepEqual(bmpParamWarnings({ ...parsed, bmps: [bad] }),
    ["GC-X: Type/Sub-Type 'Grass Channel / Enhanced' not in PARAMS — no credit"]);
});

test('General Retention: F names the DOEE group and S = Sv', async () => {
  const res = await applyMapping(gr, parsed, await blank('general-retention.xlsx'));
  const pop = await openXlsx(Buffer.from(await res.blob.arrayBuffer()));
  const S = '2. BMP Data';
  const rows = {};
  for (let r = 7; r <= 55; r++) {
    const e = readCell(pop, S, `E${r}`);
    if (e) rows[e] = { F: readCell(pop, S, `F${r}`), S: readCell(pop, S, `S${r}`) };
  }
  assert.deepEqual(rows['BMP-01-GC'], { F: 'Grass Channel', S: 2050 });
  assert.deepEqual(rows['BMP-02-GC-AM'], { F: 'Grass Channel - Amended Soils', S: 1240 });
  // Both names are on the official 'BMP Types' list with DOEE's factors.
  const factor = {};
  for (let r = 2; r <= 15; r++) factor[readCell(pop, 'BMP Types', `C${r}`)] = readCell(pop, 'BMP Types', `D${r}`);
  assert.equal(Number(factor['Grass Channel']), 0.1);
  assert.equal(Number(factor['Grass Channel - Amended Soils']), 0.3);
  assert.ok(!res.warnings.some(w => /no credit/.test(typeof w === 'string' ? w : w.reason)));
});

test('SWMP-BMP Calc: one file per channel with C22 Amended? and D22 Sv', () => {
  assert.equal(swmp.skipIf(parsed), null);
  // Only this type's rows, so other types' warnings cannot leak in.
  const { fanOut, warnings } = swmp.build({ ...parsed, bmps: parsed.bmps.filter(b => b.type === 'Grass Channel') });
  const sheet = '3.9 O-1 Grass Channel';
  const cellsOf = (name) => fanOut.find(f => f.filename.endsWith(` - ${name}.xlsx`))?.cells;
  assert.deepEqual(cellsOf('BMP-01-GC'), [
    { sheet, ref: 'C22', value: 'No' }, { sheet, ref: 'D22', value: 2050 }]);
  assert.deepEqual(cellsOf('BMP-02-GC-AM'), [
    { sheet, ref: 'C22', value: 'Yes' }, { sheet, ref: 'D22', value: 1240 }]);
  assert.deepEqual(warnings, []);
});

test('SWMP-BMP Calc: the grass channel cells exist on the official blank', async () => {
  const pop = await openXlsx(await blank('swmp-bmp-calc.xlsm'));
  assert.ok('3.9 O-1 Grass Channel' in pop.sheetMap);
});

test('SWMP-BMP Calc: an unknown sub-type writes no grass channel file', () => {
  const bad = { ...parsed.bmps[0], name: 'GC-X', subType: 'Enhanced' };
  const { fanOut, warnings } = swmp.build({ ...parsed, bmps: [bad] });
  assert.equal(fanOut.length, 0);
  assert.ok(warnings.some(w => /GC-X.*no credit/.test(w)));
});

test('SWMP-BMP Calc: a blank Sv writes no grass channel file and warns (template "✗ GC Sv missing")', () => {
  const blankSv = { ...parsed.bmps[0], grassChannel: { sv: null } };
  const { fanOut, warnings } = swmp.build({ ...parsed, bmps: [blankSv] });
  assert.equal(fanOut.length, 0);
  assert.deepEqual(warnings, ['BMP-01-GC: GC Sv (BMP col CX) blank — no SWMP-BMP Calc file.']);
  assert.equal(bmpSv(blankSv, parsed), 0);
});

test('parse: a blank CX reads as null (no Sv entered), not 0', () => {
  const wb = XLSX.read(new Uint8Array(bytes), { type: 'array' });
  const ws = wb.Sheets.BMP;
  const r = parsed.bmps.findIndex(b => b.name === 'BMP-01-GC') + 6;
  delete ws[`CX${r}`];
  const p = parseWorkbook(wb);
  assert.equal(p.bmps.find(b => b.name === 'BMP-01-GC').grassChannel.sv, null);
});

test('SWDB: J Open Channel, K grass channel type, V = Sv', async () => {
  const res = await applyMapping(swdb, parsed, await blank('swdb-prow.xlsx'));
  const pop = await openXlsx(Buffer.from(await res.blob.arrayBuffer()));
  const rows = {};
  for (let r = 4; r <= 20; r++) {
    const i = readCell(pop, 'BMPs', `I${r}`);
    if (i) rows[i] = ['J', 'K', 'V'].map(c => readCell(pop, 'BMPs', `${c}${r}`));
  }
  assert.deepEqual(rows['BMP-01-GC'], ['Open Channel', 'Grass channel', 2050]);
  assert.deepEqual(rows['BMP-02-GC-AM'], ['Open Channel', 'Grass channel - amended soils', 1240]);
});
