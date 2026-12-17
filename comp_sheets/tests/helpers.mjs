// Shared test helpers: load vendored SheetJS / JSZip and parse a sample.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import assert from 'node:assert/strict';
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

// Model hygiene: section order, finite numbers, no NaN/undefined text,
// unique keys, inputs present, check in the allowed enum.
const SECTION_ORDER = ['givens', 'retention', 'checks', 'detention', 'eisa'];

export function assertClean(m) {
  assert.deepEqual(m.sections.map(s => s.id), SECTION_ORDER, m.bmpName);
  const keys = new Set();
  for (const s of m.sections) {
    for (const l of s.lines) {
      assert.equal(l.section, s.id, `${m.bmpName} ${l.key}`);
      if (typeof l.value === 'number') assert.ok(Number.isFinite(l.value), `${m.bmpName} ${l.key} = ${l.value}`);
      for (const f of ['label', 'equation', 'substituted', 'note']) {
        assert.ok(!/NaN|undefined|Infinity/.test(l[f]), `${m.bmpName} ${l.key}.${f}: ${l[f]}`);
      }
      if (l.key) {
        assert.ok(!keys.has(l.key), `${m.bmpName}: duplicate key ${l.key}`);
        keys.add(l.key);
        assert.ok(l.cell === 'in' || l.cell === 'cs', `${m.bmpName} ${l.key} cell`);
      }
      if (l.cell === 'in') assert.ok(l.key in m.inputs, `${m.bmpName} ${l.key} missing from inputs`);
      assert.ok([null, 'OK', 'NG', 'WARN', 'N/A'].includes(l.check), `${m.bmpName} ${l.key} check ${l.check}`);
    }
  }
}
