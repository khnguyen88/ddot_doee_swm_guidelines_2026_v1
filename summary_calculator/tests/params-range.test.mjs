// Drift guard: the parser's PARAMS_BMP row range must match the template's
// PARAMS_BMP defined name (workbook/builders/params.py). The engine copies in
// education/ and comp_sheets/ are byte-identical (engine-parity tests).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { PARAMS_BMP_ROWS } from '../src/parse.mjs';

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
