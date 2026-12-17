// Shared test helpers: load vendored SheetJS / JSZip and parse a sample.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { parseWorkbook } from '../src/parse.mjs';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const XLSX = new Function(readFileSync(resolve(ROOT, 'populator/lib/sheetjs-bundle.js'), 'utf8') + '; return XLSX;')();
export const JSZip = new Function(readFileSync(resolve(ROOT, 'populator/lib/jszip.min.js'), 'utf8') + '; return JSZip;')();
globalThis.JSZip = JSZip;

export const SAMPLES = {
  minnesota: 'SW_Required_Provided_DOEE_EISA438_SAMPLE_MinnesotaAve.xlsx',
  trail: 'SW_Required_Provided_DOEE_EISA438_SAMPLE_Trail.xlsx',
  two: 'SW_Required_Provided_DOEE_EISA438_SAMPLE_TwoMethods.xlsx',
};

export function loadParsed(file) {
  const buf = readFileSync(resolve(ROOT, file));
  return parseWorkbook(XLSX.read(buf, { type: 'buffer', sheetStubs: true }));
}

export function approx(actual, expected, tol = 1e-6, msg = '') {
  if (Math.abs(actual - expected) > tol) {
    throw new Error(`${msg} expected ${expected} ± ${tol}, got ${actual}`);
  }
}
