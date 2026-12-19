// Drift guard: the parser's PARAMS_BMP row range must match the template's
// PARAMS_BMP defined name (workbook/builders/params.py). The engine copies in
// education/ and comp_sheets/ are byte-identical (engine-parity tests).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { PARAMS_BMP_ROWS, PARAMS_BMP2_ROWS, parseWorkbook } from '../src/parse.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const XLSX = new Function(await readFile(join(__dirname, '..', 'lib', 'sheetjs-bundle.js'), 'utf8') + '; return XLSX;')();

test('PARAMS_BMP_ROWS matches the template PARAMS_BMP defined name', async () => {
  const bytes = await readFile(join(__dirname, '..', '..', 'SW_Required_Provided_DOEE_EISA438.xlsx'));
  const wb = XLSX.read(new Uint8Array(bytes), { type: 'array' });
  const name = (wb.Workbook?.Names || []).find(n => n.Name === 'PARAMS_BMP');
  assert.ok(name, 'PARAMS_BMP defined name present');
  const m = /^'?PARAMS'?!\$?A\$?(\d+):\$?G\$?(\d+)$/.exec(name.Ref);
  assert.ok(m, `unexpected PARAMS_BMP ref ${name.Ref}`);
  assert.deepEqual(PARAMS_BMP_ROWS, [Number(m[1]), Number(m[2])]);
});

// PARAMS Section 12 (PARAMS_BMP2 = PARAMS!A95:G106) holds the five newer DOEE
// BMP types; parseParams reads it into bmpDesign next to PARAMS_BMP.
test('PARAMS_BMP2_ROWS matches the template PARAMS_BMP2 defined name', async () => {
  const bytes = await readFile(join(__dirname, '..', '..', 'SW_Required_Provided_DOEE_EISA438.xlsx'));
  const wb = XLSX.read(new Uint8Array(bytes), { type: 'array' });
  const name = (wb.Workbook?.Names || []).find(n => n.Name === 'PARAMS_BMP2');
  assert.ok(name, 'PARAMS_BMP2 defined name present');
  const m = /^'?PARAMS'?!\$?A\$?(\d+):\$?G\$?(\d+)$/.exec(name.Ref);
  assert.ok(m, `unexpected PARAMS_BMP2 ref ${name.Ref}`);
  assert.deepEqual(PARAMS_BMP2_ROWS, [Number(m[1]), Number(m[2])]);
});

test('parseParams reads PARAMS_BMP2 rows into bmpDesign', async () => {
  const bytes = await readFile(join(__dirname, '..', '..', 'SW_Required_Provided_DOEE_EISA438.xlsx'));
  const { params } = parseWorkbook(XLSX.read(new Uint8Array(bytes), { type: 'array' }));
  const d = params.bmpDesign;
  assert.equal(d['Green Roof / Extensive'].retMultiplier, 1);
  assert.equal(d['Green Roof / Intensive Irrigated'].retMultiplier, 1);
  assert.equal(d['Rainwater Harvesting / —'].retMultiplier, 1);
  assert.equal(d['Impervious Surface Disconnection / D-3'].retMultiplier, 1);
  assert.equal(d['Infiltration / Trench'].nReservoir, 0.4);
  assert.equal(d['Infiltration / Basin'].maxDrawdownDays, 3);
  assert.equal(d['Grass Channel / —'].retMultiplier, 0.1);
  assert.equal(d['Grass Channel / Amended Soils'].retMultiplier, 0.3);
  assert.equal(d['Grass Channel / Amended Soils'].nReservoir, null);
  // PARAMS_BMP is still read as before.
  assert.equal(d['Bioretention / Standard'].retMultiplier, 0.6);
  assert.equal(Object.keys(d).length, 8 + 12);
});

test('parseParams: a workbook without PARAMS_BMP2 rows still parses', async () => {
  const bytes = await readFile(join(__dirname, 'fixtures', 'minnesota-ave-pre-81col.xlsx'));
  const { params } = parseWorkbook(XLSX.read(new Uint8Array(bytes), { type: 'array' }));
  assert.ok(params.bmpDesign['Bioretention / Standard']);
  assert.equal(params.bmpDesign['Grass Channel / —'], undefined);
});

test('parseParams: numeric-only multiplier / drawdown; "—" placeholders read as null', async () => {
  const bytes = await readFile(join(__dirname, '..', '..', 'SW_Required_Provided_DOEE_EISA438.xlsx'));
  const { params } = parseWorkbook(XLSX.read(new Uint8Array(bytes), { type: 'array' }));
  const d = params.bmpDesign;
  assert.equal(d['Permeable Pavement / Standard'].retMultiplier, null);
  assert.equal(d['Permeable Pavement / Standard'].maxDrawdownDays, null);
  assert.equal(d['Wet Swale / —'].maxDrawdownDays, null);
  assert.equal(d['Green Roof / Extensive'].maxDrawdownDays, null);
  assert.equal(d['Bioretention / Enhanced'].maxDrawdownDays, 3);
});

test('parseParams: a duplicate (type, sub-type) keeps the first row, like the nested IF', async () => {
  const bytes = await readFile(join(__dirname, '..', '..', 'SW_Required_Provided_DOEE_EISA438.xlsx'));
  const wb = XLSX.read(new Uint8Array(bytes), { type: 'array' });
  const ws = wb.Sheets.PARAMS;
  ws.A95 = { t: 's', v: 'Permeable Pavement' };
  ws.B95 = { t: 's', v: 'Enhanced' };
  ws.F95 = { t: 'n', v: 0.5 };
  const { params } = parseWorkbook(wb);
  assert.equal(params.bmpDesign['Permeable Pavement / Enhanced'].retMultiplier, 1);
});
