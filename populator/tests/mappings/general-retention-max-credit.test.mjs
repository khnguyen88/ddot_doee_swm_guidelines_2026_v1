// tests/mappings/general-retention-max-credit.test.mjs
//
// The official General Retention Calculator computes each BMP's
// "Maximum Retention Volume Received by BMP" itself:
//   '2. BMP Data'!P = 1.7/12*(0*J + 0.25*K + 0.95*SUM(L:M))
// from the CDA land cover the populator writes to J..M. That P must equal
// the template's Max BMP Credit (Area_Summary CDA col E, BMP col AR).
// Expected values are the template's real-Excel recalculated col AR.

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
const { target: mapping } = await import('../../src/mappings/general-retention.mjs');

const blankBytes = await readFile(join(__dirname, '..', '..', 'blanks', 'general-retention.xlsx'));

// Official col P, evaluated on the cells the populator wrote.
function officialP(pop, r) {
  const n = (ref) => Number(readCell(pop, '2. BMP Data', ref)) || 0;
  return 1.7 / 12 * (0 * n(`J${r}`) + 0.25 * n(`K${r}`) + 0.95 * (n(`L${r}`) + n(`M${r}`)));
}

async function populatedRows(sampleName) {
  const bytes = await readFile(join(ROOT, sampleName));
  const wb = XLSX.read(new Uint8Array(bytes), { type: 'array' });
  const result = await applyMapping(mapping, wb, blankBytes);
  const pop = await openXlsx(Buffer.from(await result.blob.arrayBuffer()));
  const rows = {};
  for (let r = 7; r <= 24; r++) {
    const name = readCell(pop, '2. BMP Data', `E${r}`);
    if (name) rows[name] = officialP(pop, r);
  }
  return rows;
}

const approx = (a, b, tol = 1e-3) =>
  assert.ok(Math.abs(a - b) < tol, `${a} !≈ ${b} (tol ${tol})`);

test('official P from written J..M = template Max BMP Credit (MinnesotaAve)', async () => {
  const p = await populatedRows('SW_Required_Provided_DOEE_EISA438_SAMPLE_MinnesotaAve.xlsx');
  const templateAR = {
    'BMP-02-A': 403.75, 'BMP-02-B': 60.5625, 'BMP-03-A': 520.8375, 'BMP-04-A': 375.4875,
    'BMP-05-A': 503.341667, 'BMP-05-S': 403.75, 'BMP-06-A': 403.75, 'BMP-07-A': 403.75,
    'BMP-08-A': 1438.022917,
  };
  for (const [name, ar] of Object.entries(templateAR)) approx(p[name], ar);
});

test('official P from written J..M = template Max BMP Credit (Trail, grass at 0.25)', async () => {
  const p = await populatedRows('SW_Required_Provided_DOEE_EISA438_SAMPLE_Trail.xlsx');
  const templateAR = {
    'SW-PA-A': 4099.946667, 'SW-PA-B': 6399.572083, 'SW-PA-C': 13349.051667,
    'SW-BR-B': 802.23, 'SW-BR-C': 1987.625833, 'SW-BS-B': 531.25,
  };
  for (const [name, ar] of Object.entries(templateAR)) approx(p[name], ar);
});

test('J..M derivations: 1000 imp + 200 BMP + 400 compacted + 400 natural → P = 175.67 CF', () => {
  const cdas = [
    { cdaId: 'CDA-1', landUse: 'Impervious Vehicular',     postIn: 600 },
    { cdaId: 'CDA-1', landUse: 'Impervious Non-Vehicular', postIn: 400 },
    { cdaId: 'CDA-1', landUse: 'BMP',                      postIn: 200 },
    { cdaId: 'CDA-1', landUse: 'Compacted (Open Space)',   postIn: 400 },
    { cdaId: 'CDA-1', landUse: 'Natural (Woods)',          postIn: 400 },
  ];
  const bmp = { cdaId: 'CDA-1' };
  const d = mapping.derivations;
  const J = d.cdaNaturalSf(bmp, { cdas });
  const K = d.cdaCompactedSf(bmp, { cdas });
  const L = d.cdaImperviousSf(bmp, { cdas });
  const M = d.cdaBmpSf(bmp, { cdas });
  assert.deepEqual([J, K, L, M], [400, 400, 1000, 200]);
  approx(1.7 / 12 * (0 * J + 0.25 * K + 0.95 * (L + M)), 175.6667);
});
