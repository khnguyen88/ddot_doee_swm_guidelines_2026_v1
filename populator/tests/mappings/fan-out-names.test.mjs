// Per-BMP fan-out files (SWMP-BMP Calc, Rainwater Harvesting calculator) share
// one naming helper (src/mappings/fan-out.mjs): the BMP name with characters
// Windows forbids replaced by "_", "-2", "-3" … on a repeat. Each fan-out
// entry and each orchestrator output carries `bmpName`, so tools map a file
// back to its BMP without parsing the filename (two names can sanitize to the
// same text: "RWH/1" and "RWH_1").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const POP = join(__dirname, '..', '..');
const jszipSrc = await readFile(join(POP, 'lib', 'jszip.min.js'), 'utf8');
globalThis.JSZip = new Function(jszipSrc + '; return JSZip;')();

const { sanitizeFilename, fanOutNamer } = await import('../../src/mappings/fan-out.mjs');
const { populateAll } = await import('../../src/populate.mjs');
const rwh = (await import('../../src/mappings/rainwater-harvesting.mjs')).target;
const swmp = (await import('../../src/mappings/swmp-bmp-calc.mjs')).target;

test('sanitizeFilename replaces the characters Windows forbids', () => {
  assert.equal(sanitizeFilename('A/B\\C:D*E?F"G<H>I|J'), 'A_B_C_D_E_F_G_H_I_J');
  assert.equal(sanitizeFilename(''), 'unnamed');
  assert.equal(sanitizeFilename(null), 'unnamed');
});

test('fanOutNamer: "<base> - <name>.xlsx", numbered on a repeat', () => {
  const name = fanOutNamer('Calc');
  assert.equal(name('RWH/1'), 'Calc - RWH_1.xlsx');
  assert.equal(name('RWH_1'), 'Calc - RWH_1-2.xlsx');
  assert.equal(name('RWH:1'), 'Calc - RWH_1-3.xlsx');
  assert.equal(fanOutNamer('Calc')('RWH_1'), 'Calc - RWH_1.xlsx');   // a fresh namer starts over
});

test('fanOutNamer: names differing only in case do not clash (Windows / zip are case-insensitive)', () => {
  const name = fanOutNamer('Calc');
  assert.equal(name('BMP-a'), 'Calc - BMP-a.xlsx');      // first keeps its own casing
  assert.equal(name('BMP-A'), 'Calc - BMP-A-2.xlsx');
  assert.equal(name('bmp-A-2'), 'Calc - bmp-A-2-2.xlsx'); // clashes with the suffixed one too
  assert.equal(name('bmp-a'), 'Calc - bmp-a-3.xlsx');
});

const parsed = {
  project: {},
  cdas: [{ cdaId: 'CDA-A', landUse: 'Impervious Non-Vehicular', postIn: 1000 },
         { cdaId: 'CDA-B', landUse: 'Impervious Non-Vehicular', postIn: 2000 }],
  bmps: [{ name: 'RWH/1', type: 'Rainwater Harvesting', cdaId: 'CDA-A' },
         { name: 'RWH_1', type: 'Rainwater Harvesting', cdaId: 'CDA-B' }],
};

test('RWH: RWH/1 and RWH_1 get distinct files, each entry naming its BMP', () => {
  const { fanOut } = rwh.build(parsed);
  assert.deepEqual(fanOut.map(f => [f.filename, f.bmpName, f.cells[0].value]), [
    ['Rainwater Harvesting Storage Volume Calculator - RWH_1.xlsx', 'RWH/1', 1000],
    ['Rainwater Harvesting Storage Volume Calculator - RWH_1-2.xlsx', 'RWH_1', 2000],
  ]);
});

test('populateAll: each fan-out output carries its bmpName (and the .xlsm copy too)', async () => {
  const blank = await readFile(join(POP, 'blanks', 'rainwater-harvesting.xlsx'));
  const { outputs } = await populateAll(parsed, { mappings: [rwh], blanks: { 'rainwater-harvesting': blank } });
  assert.deepEqual(outputs.map(o => [o.filename, o.bmpName]), [
    ['Rainwater Harvesting Storage Volume Calculator - RWH_1.xlsx', 'RWH/1'],
    ['Rainwater Harvesting Storage Volume Calculator - RWH_1-2.xlsx', 'RWH_1'],
  ]);
  const swmpBlank = await readFile(join(POP, 'blanks', 'swmp-bmp-calc.xlsm'));
  const ww = { project: {}, cdas: [], params: {}, bmps: [
    { name: 'WS/1', type: 'Wet Swale', subType: '—', wetSwale: { poolVol: 10, edVol: 5 } },
    { name: 'WS_1', type: 'Wet Swale', subType: '—', wetSwale: { poolVol: 20, edVol: 5 } }] };
  const res = await populateAll(ww, { mappings: [swmp], blanks: { 'swmp-bmp-calc': swmpBlank }, options: { xlsm: true } });
  assert.deepEqual(res.outputs.map(o => [o.filename, o.bmpName]), [
    ['SWMP-BMP Calc Spreadsheet - WS_1.xlsx', 'WS/1'],
    ['SWMP-BMP Calc Spreadsheet - WS_1.xlsm', 'WS/1'],
    ['SWMP-BMP Calc Spreadsheet - WS_1-2.xlsx', 'WS_1'],
    ['SWMP-BMP Calc Spreadsheet - WS_1-2.xlsm', 'WS_1'],
  ]);
});

test('build.js bundles every shared helper module in src/mappings', async () => {
  const build = await readFile(join(POP, 'build.js'), 'utf8');
  const dir = join(POP, 'src', 'mappings');
  for (const f of (await readdir(dir)).filter(n => n.endsWith('.mjs'))) {
    const src = await readFile(join(dir, f), 'utf8');
    if (/^export const target = /m.test(src)) continue;   // a mapping target
    assert.ok(build.includes(`sharedModule('${f}'`), `${f} is not bundled by build.js`);
  }
});
