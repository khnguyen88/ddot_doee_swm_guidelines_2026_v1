// Wet Swale BMPs fill the official '3.9 O-3 Wet Swale' sheet:
// C20 = permanent pool Spool (BMP col AE), D20 = 24-hr extended detention
// (BMP col AF). The official sheet computes Sv = C + D and Rv = 0.1·Sv,
// the same 0.1 as the template's PARAMS Wet Swale retention multiplier.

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
const { target: mapping } = await import('../../src/mappings/swmp-bmp-calc.mjs');

const fixture = await readFile(join(__dirname, '..', '..', '..', 'SW_Required_Provided_DOEE_EISA438_SAMPLE_MinnesotaAve.xlsx'));
const parsed = parseWorkbook(XLSX.read(new Uint8Array(fixture), { type: 'array' }));

const WS = '3.9 O-3 Wet Swale';
const wetSwale = { name: 'BMP-WS-01', type: 'Wet Swale', subType: '—', sdaId: 'SDA-1', cdaId: 'CDA-WS',
  wetSwale: { poolVol: 1200, edVol: 350 } };

test('wet swale: one output with pool and ED volumes on the official sheet', () => {
  const { fanOut } = mapping.build({ ...parsed, bmps: [...parsed.bmps, wetSwale] });
  const out = fanOut.filter(f => f.filename.includes('BMP-WS-01'));
  assert.equal(out.length, 1);
  assert.deepEqual(out[0].cells.filter(c => c.sheet === WS), [
    { sheet: WS, ref: 'C20', value: 1200 },
    { sheet: WS, ref: 'D20', value: 350 },
  ]);
});

test('wet swale only: the mapping is not skipped', () => {
  assert.equal(mapping.skipIf({ ...parsed, bmps: [wetSwale] }), null);
});
