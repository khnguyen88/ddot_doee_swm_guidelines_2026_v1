import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const sheetjsSrc = await readFile(join(__dirname, '..', 'lib', 'sheetjs-bundle.js'), 'utf8');
const XLSX = new Function(sheetjsSrc + '; return XLSX;')();

const { parseWorkbook } = await import('../src/parse.mjs');

async function load(path) {
  const bytes = await readFile(path);
  return XLSX.read(new Uint8Array(bytes), { type: 'array' });
}
const rootSample = (name) => join(__dirname, '..', '..', name);

// 81-column BMP layout: row 4 labels, row 5 USER/AUTO tags, data from row 6.
// Fields are read by header label; only USER-input cells are asserted because
// the openpyxl-written samples carry no cached formula values.
test('parse (81-col): TwoMethods bioretention reads by header label', async () => {
  const { bmps } = parseWorkbook(await load(rootSample('SW_Required_Provided_DOEE_EISA438_SAMPLE_TwoMethods.xlsx')));
  const b = bmps.find(x => x.name === 'BMP-01-BIO-A');
  assert.equal(b.bio.saTop, 150);
  assert.equal(b.bio.saBot, 150, 'blank SA bot defaults to SA top');
  assert.equal(b.bio.dTopsoil, 0.25);
  assert.equal(b.bio.dMedia, 2);
  assert.equal(b.bio.dChoker, 0.25);
  assert.equal(b.bio.dGravel, 1);
  assert.equal(b.bio.dPond, 0.5);
  assert.equal(b.bio.underdrain, 'Y');
  assert.equal(b.bio.dSump, 1 - 0.25 - 4 / 12);   // gravel − headspace − 4-in pipe
  assert.equal(b.bio.topElev, 100);
  assert.equal(b.bio.sidewalkElev, 101.25);
  assert.equal(b.bio.curbCutElev, 101);
  assert.equal(b.bio.saPondTop, null);
});

test('parse (81-col): TwoMethods dry swales read by header label', async () => {
  const { bmps } = parseWorkbook(await load(rootSample('SW_Required_Provided_DOEE_EISA438_SAMPLE_TwoMethods.xlsx')));
  for (const [name, method] of [['BMP-03-SW-DOEE', 'DOEE'], ['BMP-04-SW-ACT', 'Actual']]) {
    const s = bmps.find(x => x.name === name);
    assert.equal(s.swale.saTop, 800);
    assert.equal(s.swale.saBot, 320);
    assert.equal(s.swale.dTopsoil, 0.167);
    assert.equal(s.swale.dMedia, 2);
    assert.equal(s.swale.dChoker, 0.25);
    assert.equal(s.swale.dGravel, 1);
    assert.equal(s.swale.dPond, 1);
    assert.equal(s.swale.length, 80);
    assert.equal(s.swale.bottomWidth, 4);
    assert.equal(s.swale.invUs, 100);
    assert.equal(s.swale.invDs, 99.2);
    assert.equal(s.swale.checkDamHeight, 1);
    assert.equal(s.swale.checkDamSpacing, 40);
    assert.equal(s.swale.method, method);
  }
});

test('parse (81-col): MinnesotaAve trees and PP read by header label', async () => {
  const { bmps } = parseWorkbook(await load(rootSample('SW_Required_Provided_DOEE_EISA438_SAMPLE_MinnesotaAve.xlsx')));
  const byName = Object.fromEntries(bmps.map(b => [b.name, b]));
  assert.equal(byName['BMP-05-T'].trees.plantedLarge, 8);
  assert.equal(byName['BMP-05-T'].trees.preservedLarge, 2);
  assert.equal(byName['BMP-03-A'].pp.sa, 1290);
  assert.equal(byName['BMP-03-A'].pp.dReservoir, 1);
  assert.equal(byName['BMP-05-S'].swale.head15, 0.25);
});

// Frozen copy of the sample from before the 81-column BMP sheet (57-col,
// fixed-position layout). Do not refresh: it exists to cover the old layout.
test('parse (old schema): Minnesota Ave fixture keeps fixed-position reads', async () => {
  const { bmps } = parseWorkbook(await load(join(__dirname, 'fixtures', 'minnesota-ave-pre-81col.xlsx')));
  const byName = Object.fromEntries(bmps.map(b => [b.name, b]));
  assert.equal(byName['BMP-02-A'].bio.saBot, 210);
  assert.equal(byName['BMP-02-A'].bio.dMedia, 2);
  assert.equal(byName['BMP-02-A'].bio.dTopsoil, 0);
  assert.equal(byName['BMP-05-S'].swale.length, 100);
  assert.equal(byName['BMP-05-S'].swale.method, 'DOEE');
});

test('parse (81-col): Ksat is null unless typed; PARAMS_Ksat exposed', async () => {
  const wb = await load(rootSample('SW_Required_Provided_DOEE_EISA438_SAMPLE_MinnesotaAve.xlsx'));
  let { bmps, params } = parseWorkbook(wb);
  const byName = (n) => bmps.find(b => b.name === n);
  assert.equal(byName('BMP-03-A').pp.ksat, null, 'formula Ksat → null (template default applies)');
  assert.equal(byName('BMP-02-A').bio.ksat, null);
  assert.deepEqual(params.ksatByHsg, { A: 4.8, B: 1.0, C: 0.2, D: 0.06 });
  wb.Sheets['BMP']['I8'] = { t: 'n', v: 0 };   // BMP-03-A PP Ksat typed 0 (liner)
  ({ bmps } = parseWorkbook(wb));
  assert.equal(byName('BMP-03-A').pp.ksat, 0);
});

test('parse (81-col): Wet Swale pool / ED volumes read by header label', async () => {
  const wb = await load(rootSample('SW_Required_Provided_DOEE_EISA438_SAMPLE_TwoMethods.xlsx'));
  const ws = wb.Sheets.BMP;
  let r = 6;
  while (ws[`A${r}`]?.v !== 'BMP-01-BIO-A') r++;
  ws[`D${r}`] = { t: 's', v: 'Wet Swale' };
  ws[`E${r}`] = { t: 's', v: '—' };
  ws[`AE${r}`] = { t: 'n', v: 300 };
  ws[`AF${r}`] = { t: 'n', v: 200 };
  const parsed = parseWorkbook(wb);
  const b = parsed.bmps.find(x => x.name === 'BMP-01-BIO-A');
  assert.deepEqual(b.wetSwale, { poolVol: 300, edVol: 200 });
  const { bmpSv } = await import('../src/mappings/bmp-sv.mjs');
  assert.equal(bmpSv(b, parsed), 500, 'template AO = AG = pool + ED');
});

test('parse (81-col): cleared Ksat cell (stub / empty string, no formula) → 0; formula → null', async () => {
  const bytes = await readFile(rootSample('SW_Required_Provided_DOEE_EISA438_SAMPLE_MinnesotaAve.xlsx'));
  const wb = XLSX.read(new Uint8Array(bytes), { type: 'array', sheetStubs: true });
  const byName = (bmps, n) => bmps.find(b => b.name === n);
  assert.equal(byName(parseWorkbook(wb).bmps, 'BMP-03-A').pp.ksat, null, 'formula stub → null');
  wb.Sheets['BMP']['I8'] = { t: 'z' };            // cleared in Excel
  assert.equal(byName(parseWorkbook(wb).bmps, 'BMP-03-A').pp.ksat, 0);
  wb.Sheets['BMP']['I8'] = { t: 's', v: '' };
  assert.equal(byName(parseWorkbook(wb).bmps, 'BMP-03-A').pp.ksat, 0);
  const plain = parseWorkbook(XLSX.read(new Uint8Array(bytes), { type: 'array' }));
  const stubs = parseWorkbook(XLSX.read(new Uint8Array(bytes), { type: 'array', sheetStubs: true }));
  assert.deepEqual(stubs, plain, 'sheetStubs read leaves every field unchanged');
});

test('parse: duplicate CDA / SDA rows are summed in the merged cdas / sdas, not overwritten', async () => {
  const wb = await load(rootSample('SW_Required_Provided_DOEE_EISA438_SAMPLE_MinnesotaAve.xlsx'));
  const dup = (sheetName) => {
    const sh = wb.Sheets[sheetName];
    let last = 4;
    while (sh[`A${last + 1}`] && sh[`A${last + 1}`].v != null) last++;
    for (const col of ['A', 'B', 'C', 'D', 'E', 'F']) {
      if (sh[`${col}4`]) sh[`${col}${last + 1}`] = { ...sh[`${col}4`] };
    }
  };
  for (const n of ['CDA_Existing', 'CDA_Proposed', 'SDA_Existing', 'SDA_Proposed']) dup(n);
  const p = parseWorkbook(wb);
  const sum = (rows, key, id, f) => rows.filter(r => r[key] === id).reduce((s, r) => s + (r[f] || 0), 0);
  for (const id of new Set(p.cdaProposed.map(r => r.cdaId))) {
    assert.equal(sum(p.cdas, 'cdaId', id, 'postIn'), sum(p.cdaProposed, 'cdaId', id, 'areaIn'), id);
    assert.equal(sum(p.cdas, 'cdaId', id, 'preIn'), sum(p.cdaExisting, 'cdaId', id, 'areaIn'), id);
  }
  for (const id of new Set(p.sdaProposed.map(r => r.sdaId))) {
    assert.equal(sum(p.sdas, 'sdaId', id, 'postIn'), sum(p.sdaProposed, 'sdaId', id, 'areaIn'), id);
    assert.equal(sum(p.sdas, 'sdaId', id, 'preIn'), sum(p.sdaExisting, 'sdaId', id, 'areaIn'), id);
  }
});
