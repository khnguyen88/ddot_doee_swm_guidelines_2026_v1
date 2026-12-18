// The sub-types whose Ksat defaults to the CDA's most restrictive HSG must
// be the same in the template (BMP col I PP, AB Bio, CT Infiltration; Python
// KSAT_SUBTYPES), the summary engine (calc.mjs) and the populator
// (bmp-sv.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { KSAT_SUBTYPES as ENGINE } from '../src/calc.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..', '..');
const XLSX = new Function(
  (await readFile(join(__dirname, '..', 'lib', 'sheetjs-bundle.js'), 'utf8')) + '; return XLSX;')();
const { KSAT_SUBTYPES: POP } = await import(
  pathToFileURL(join(ROOT, 'populator', 'src', 'mappings', 'bmp-sv.mjs')).href);

const wb = XLSX.read(await readFile(join(ROOT, 'SW_Required_Provided_DOEE_EISA438.xlsx')),
  { type: 'buffer', sheetStubs: true, cellFormula: true });
const subsIn = (f) => {
  const or = /IF\(OR\(((?:E6="[^"]+",?)+)\),VLOOKUP\(/.exec(f);
  assert.ok(or, f.slice(0, 120));
  return [...or[1].matchAll(/E6="([^"]+)"/g)].map(m => m[1]);
};
const TEMPLATE = {
  'Permeable Pavement': subsIn(wb.Sheets.BMP.I6.f),
  'Bioretention':       subsIn(wb.Sheets.BMP.AB6.f),
  'Infiltration':       subsIn(wb.Sheets.BMP.CT6.f),
};

test('template KSAT_SUBTYPES were read from BMP!I6 / AB6 / CT6', () => {
  assert.deepEqual(TEMPLATE['Infiltration'], ['Trench', 'Basin']);
});

test('summary engine KSAT_SUBTYPES = template', () => {
  assert.deepEqual(ENGINE, TEMPLATE);
});

test('populator KSAT_SUBTYPES = template', () => {
  assert.deepEqual(POP, TEMPLATE);
});
