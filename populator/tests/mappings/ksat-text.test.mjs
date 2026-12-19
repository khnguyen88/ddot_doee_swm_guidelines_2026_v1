// Text typed in PP Ksat (template col I) / Bio Ksat (col AB). Real Excel
// (MinnesotaAve): PP Sv K = #VALUE! → 0 (so General Retention S = 0), Bio Sv
// unchanged (Eq. 3.5 has no Ksat). No HSG default is used for such a cell;
// the SWMP-BMP Calc file is not written (its C61 / C68 would hold text) and
// a warning names the cell.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..', '..', '..');
const XLSX = new Function(
  (await readFile(join(__dirname, '..', '..', 'lib', 'sheetjs-bundle.js'), 'utf8')) + '; return XLSX;')();
const { parseWorkbook } = await import('../../src/parse.mjs');
const { bmpSv, ksatFor, defaultKsatWarning } = await import('../../src/mappings/bmp-sv.mjs');
const swmp = (await import('../../src/mappings/swmp-bmp-calc.mjs')).target;

const parsed = parseWorkbook(XLSX.read(await readFile(join(ROOT,
  'SW_Required_Provided_DOEE_EISA438_SAMPLE_MinnesotaAve.xlsx')), { type: 'buffer', sheetStubs: true }));
const BAD = Object.freeze({ invalid: 'text', text: 'abc' });
const of = (name) => parsed.bmps.find(b => b.name === name);
const pp = { ...of('BMP-02-B'), pp: { ...of('BMP-02-B').pp, ksat: BAD } };
const bio = { ...of('BMP-02-A'), subType: 'Enhanced', bio: { ...of('BMP-02-A').bio, ksat: BAD } };

test('bmpSv: PP with a text Ksat has Sv 0; Bio keeps its Sv; no HSG default', () => {
  assert.equal(bmpSv(pp, parsed), 0);
  assert.equal(bmpSv(bio, parsed), 328.125);
  assert.equal(ksatFor(pp, parsed), 0);
  assert.equal(defaultKsatWarning(pp, parsed), null);
  assert.equal(defaultKsatWarning(bio, parsed), null);
});

test('SWMP-BMP Calc: a text Ksat writes no PP / Bio file and warns', () => {
  const r = swmp.build({ ...parsed, bmps: [pp, bio] });
  assert.equal(r.fanOut.length, 0);
  assert.deepEqual(r.warnings, [
    'BMP-02-B: Ksat (BMP col I) is not a number (“abc”) — no SWMP-BMP Calc file.',
    'BMP-02-A: Ksat (BMP col AB) is not a number (“abc”) — no SWMP-BMP Calc file.',
  ]);
});
