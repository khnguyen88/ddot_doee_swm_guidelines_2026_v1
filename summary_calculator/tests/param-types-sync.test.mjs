// The apps' PARAM_BMP_TYPES (types credited through PARAMS_BMP / PARAMS_BMP2,
// whose unknown sub-type gets the "not in PARAMS — no credit" warning) must
// be exactly the types in the template's BMP_PARAM_ROWS. The template's own
// list is read from the generated blank: every Type in the BMP col AP
// (Ret. Multiplier) lookup, which has one arm per BMP_PARAM_ROWS entry.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { PARAM_BMP_TYPES as APP_TYPES } from '../src/aggregate.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..', '..');
const XLSX = new Function(
  (await readFile(join(__dirname, '..', 'lib', 'sheetjs-bundle.js'), 'utf8')) + '; return XLSX;')();
const { PARAM_BMP_TYPES: POP_TYPES, BMP_TYPE_SPECS } = await import(
  pathToFileURL(join(ROOT, 'populator', 'src', 'mappings', 'bmp-sv.mjs')).href);

const wb = XLSX.read(await readFile(join(ROOT, 'SW_Required_Provided_DOEE_EISA438.xlsx')), { type: 'buffer', sheetStubs: true, cellFormula: true });
const ap6 = wb.Sheets.BMP.AP6.f;
const templateTypes = [...new Set([...ap6.matchAll(/AND\(D6="([^"]+)",E6=/g)].map(m => m[1]))].sort();

test('template BMP_PARAM_ROWS types were read from BMP!AP6', () => {
  assert.ok(templateTypes.includes('Permeable Pavement') && templateTypes.includes('Grass Channel'),
    JSON.stringify(templateTypes));
});

test('summary engine PARAM_BMP_TYPES = template BMP_PARAM_ROWS types', () => {
  assert.deepEqual([...APP_TYPES].sort(), templateTypes);
});

test('populator PARAM_BMP_TYPES = template BMP_PARAM_ROWS types', () => {
  assert.deepEqual([...POP_TYPES].sort(), templateTypes);
});

test('populator BMP_TYPE_SPECS: every PARAMS type has a spec; params flag matches', () => {
  for (const t of templateTypes) assert.equal(BMP_TYPE_SPECS[t]?.params, true, t);
  for (const [t, s] of Object.entries(BMP_TYPE_SPECS)) {
    assert.equal(!!s.params, templateTypes.includes(t), t);
  }
});
