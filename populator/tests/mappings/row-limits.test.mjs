// tests/mappings/row-limits.test.mjs
//
// Every official workbook table has a fixed number of data rows; a row past
// the last one would land outside DOEE's formulas (General Retention, SWDB) or
// overwrite the DDOT MEP DATOTAL row 45. Each table declares `maxRows`;
// populate.mjs writes only that many rows and adds ONE warning per table
// naming the rows it dropped and the official limit.
//
//   General Retention '1. Site Drainage Areas' rows 9–25  = 17 SDAs
//   General Retention '2. BMP Data'            rows 7–55  = 49 BMP rows
//   General Retention '3. Detention'           rows 8–24  = 17 SDAs
//   SWDB 'Drainage Areas' / 'BMPs'             rows 4–503 = 500 each
//   DDOT MEP (each phase)                      rows 12–44 = 33 DAs
//
// DOEE quirk: General Retention '2. BMP Data' O7 looks the SDA up in
// '1. Site Drainage Areas'!$D$5:$E$21 (13 SDA rows), so under an MS4 sewer
// system a BMP in the 14th–17th SDA gets #N/A: warn, still produce the file.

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
const { applyMapping } = await import('../../src/populate.mjs');
const { openXlsx, readCell } = await import('../../src/xlsx-surgical.mjs');
const { target: genRet } = await import('../../src/mappings/general-retention.mjs');
const { target: swdb } = await import('../../src/mappings/swdb-prow.mjs');
const { target: mep } = await import('../../src/mappings/ddot-mep.mjs');

const ROOT = join(__dirname, '..', '..', '..');
const blank = (f) => readFile(join(__dirname, '..', '..', 'blanks', f));
const open = async (blob) => openXlsx(Buffer.from(await blob.arrayBuffer()));
const parseSample = async (name) => {
  const bytes = await readFile(join(ROOT, `SW_Required_Provided_DOEE_EISA438_SAMPLE_${name}.xlsx`));
  return parseWorkbook(XLSX.read(new Uint8Array(bytes), { type: 'array', sheetStubs: true }));
};

const base = await parseSample('MinnesotaAve');
const bmp0 = base.bmps.find(b => b.type === 'Bioretention');

// A synthetic project: `nSda` SDAs (each with impervious + natural cover) and
// `nBmp` bioretention BMPs, the first carrying one planted small tree (one
// extra General Retention / SWDB tree row right after it).
function project({ nSda, nBmp, ms4 = base.project.ms4, firstHasTree = false, bmpSda = () => 'SDA-1' }) {
  const sdas = [];
  for (let i = 1; i <= nSda; i++) {
    sdas.push({ sdaId: `SDA-${i}`, inProw: 'Yes', landUse: 'Impervious Vehicular', hsg: 'D',
      preIn: 1000, preOut: 0, postIn: 1000, postOut: 0 });
    sdas.push({ sdaId: `SDA-${i}`, inProw: 'Yes', landUse: 'Natural (Woods)', hsg: 'D',
      preIn: 500, preOut: 0, postIn: 500, postOut: 0 });
  }
  const bmps = [];
  for (let i = 1; i <= nBmp; i++) {
    const b = { ...bmp0, name: `BMP-${i}`, sdaId: bmpSda(i), cdaId: null, downstream: null };
    if (i === 1 && firstHasTree) b.trees = { plantedSmall: 1 };
    bmps.push(b);
  }
  return { ...base, project: { ...base.project, ms4 }, sdas, cdas: [], bmps };
}

const limitWarnings = (warnings) => warnings.filter(w => typeof w === 'string' && /not written/.test(w));
const vlookupWarnings = (warnings) => warnings.filter(w => typeof w === 'string' && w.includes("'1. Site Drainage Areas'!$D$5:$E$21"));

test('General Retention: 18 SDAs + 50 BMP rows → one warning per table, nothing past the last row', async () => {
  // BMP-1 + its tree row + BMP-2..BMP-49 = 50 rows; BMP-49 is the 50th.
  const p = project({ nSda: 18, nBmp: 49, firstHasTree: true, ms4: 'CSS w/ GI' });
  const res = await applyMapping(genRet, p, await blank('general-retention.xlsx'));
  const lim = limitWarnings(res.warnings);
  assert.equal(lim.length, 3, lim.join('\n'));
  assert.ok(lim.some(w => w.includes("'1. Site Drainage Areas'") && w.includes('17 SDAs (rows 9–25)')
    && w.includes('1 row not written') && w.includes('SDA-18')), lim.join('\n'));
  assert.ok(lim.some(w => w.includes("'3. Detention'") && w.includes('17 SDAs (rows 8–24)')
    && w.includes('SDA-18')), lim.join('\n'));
  assert.ok(lim.some(w => w.includes("'2. BMP Data'") && w.includes('49 BMP rows (rows 7–55)')
    && w.includes('1 row not written') && w.includes('BMP-49')), lim.join('\n'));

  const out = await open(res.blob);
  assert.equal(readCell(out, '1. Site Drainage Areas', 'D25'), 17);
  assert.equal(readCell(out, '1. Site Drainage Areas', 'D26'), null);
  assert.equal(readCell(out, '1. Site Drainage Areas', 'F26'), null);
  assert.equal(readCell(out, '1. Site Drainage Areas', 'R26'), null);
  assert.equal(readCell(out, '2. BMP Data', 'E55'), 'BMP-48');
  assert.equal(readCell(out, '2. BMP Data', 'C56'), null);
  assert.equal(readCell(out, '2. BMP Data', 'E56'), null);
});

test('General Retention: exactly 17 SDAs + 49 BMP rows → no limit warning', async () => {
  const p = project({ nSda: 17, nBmp: 48, firstHasTree: true, ms4: 'CSS w/ GI' });
  const res = await applyMapping(genRet, p, await blank('general-retention.xlsx'));
  assert.deepEqual(limitWarnings(res.warnings), []);
});

test('General Retention: a written BMP routed to a dropped BMP gets no col X and a warning naming both', async () => {
  // 50 BMP rows: BMP-50 is dropped. BMP-2 → BMP-50 (dropped), BMP-3 → BMP-4 (written).
  const p = project({ nSda: 1, nBmp: 50, ms4: 'CSS w/ GI' });
  p.bmps[1].downstream = 'bmp-50';
  p.bmps[2].downstream = 'BMP-4';
  const res = await applyMapping(genRet, p, await blank('general-retention.xlsx'));
  const out = await open(res.blob);
  assert.equal(readCell(out, '2. BMP Data', 'E8'), 'BMP-2');
  assert.equal(readCell(out, '2. BMP Data', 'X8'), null);
  assert.equal(readCell(out, '2. BMP Data', 'E9'), 'BMP-3');
  assert.equal(readCell(out, '2. BMP Data', 'X9'), '1-4');
  const w = res.warnings.filter(x => typeof x === 'string' && /Downstream BMP/.test(x) && /BMP-50/.test(x));
  assert.deepEqual(w, ["BMP-2: Downstream BMP BMP-50 is past the 49 rows of General Retention " +
    "'2. BMP Data' and was not written — col X left blank, so DOEE routes none of BMP-2's leftover volume"]);
});

test('General Retention: no dropped-downstream warning when every routed BMP fits', async () => {
  const p = project({ nSda: 1, nBmp: 49, ms4: 'CSS w/ GI' });
  p.bmps[1].downstream = 'BMP-49';
  const res = await applyMapping(genRet, p, await blank('general-retention.xlsx'));
  assert.equal(readCell(await open(res.blob), '2. BMP Data', 'X8'), '1-49');
  assert.ok(!res.warnings.some(x => typeof x === 'string' && /was not written — col X/.test(x)));
});

test('General Retention: MS4 + a BMP in SDA-14 → O7 VLOOKUP range warning naming it, file still produced', async () => {
  for (const ms4 of ['Tidal MS4', 'Non-tidal MS4']) {
    const p = project({ nSda: 14, nBmp: 2, ms4, bmpSda: (i) => (i === 2 ? 'SDA-14' : 'SDA-1') });
    const res = await applyMapping(genRet, p, await blank('general-retention.xlsx'));
    const v = vlookupWarnings(res.warnings);
    assert.equal(v.length, 1, `${ms4}: ${res.warnings.join('\n')}`);
    assert.match(v[0], /BMP-2\b/);
    assert.doesNotMatch(v[0], /BMP-1\b/);
    assert.ok(res.blob, 'file still produced');
  }
});

test('General Retention: MS4 + 14 SDAs with every BMP in SDA-1 → no VLOOKUP warning', async () => {
  const res = await applyMapping(genRet, project({ nSda: 14, nBmp: 3, ms4: 'Tidal MS4' }), await blank('general-retention.xlsx'));
  assert.deepEqual(vlookupWarnings(res.warnings), []);
});

test('General Retention: BMPs in a dropped SDA are named', async () => {
  const p = project({ nSda: 18, nBmp: 3, ms4: 'CSS w/ GI', bmpSda: (i) => (i === 3 ? 'SDA-18' : 'SDA-1') });
  const res = await applyMapping(genRet, p, await blank('general-retention.xlsx'));
  const w = res.warnings.filter(x => typeof x === 'string' && x.includes('no SDA credit'));
  assert.equal(w.length, 1, res.warnings.join('\n'));
  assert.match(w[0], /BMP-3\b/);
  assert.match(w[0], /SDA-18/);
  assert.doesNotMatch(w[0], /BMP-1\b/);
});

test('row-limit warning lists at most 10 names, then "… and N more"', async () => {
  const res = await applyMapping(genRet, project({ nSda: 30, nBmp: 1, ms4: 'CSS w/ GI' }), await blank('general-retention.xlsx'));
  const w = limitWarnings(res.warnings).find(x => x.includes("'1. Site Drainage Areas'"));
  assert.ok(w, res.warnings.join('\n'));
  assert.match(w, /13 rows not written: SDA-18, SDA-19, .*SDA-27 … and 3 more$/);
  assert.doesNotMatch(w, /SDA-28/);
});

test('General Retention: VLOOKUP warning only for MS4 projects with a BMP past the 13th SDA', async () => {
  const b = await blank('general-retention.xlsx');
  const inSda = (n) => () => `SDA-${n}`;
  assert.deepEqual(vlookupWarnings((await applyMapping(genRet, project({ nSda: 13, nBmp: 1, ms4: 'Tidal MS4', bmpSda: inSda(13) }), b)).warnings), []);
  assert.deepEqual(vlookupWarnings((await applyMapping(genRet, project({ nSda: 14, nBmp: 1, ms4: 'CSS w/ GI', bmpSda: inSda(14) }), b)).warnings), []);
});

test('DDOT MEP: 34 DAs leave the DATOTAL row 45 intact on every phase', async () => {
  const phases = ['30% Phase', '65% Phase', '90% Phase'];
  const res = await applyMapping(mep, project({ nSda: 34, nBmp: 1 }), await blank('ddot-mep.xlsx'), { phases });
  const lim = limitWarnings(res.warnings);
  assert.equal(lim.length, 3, lim.join('\n'));
  for (const ph of phases) {
    assert.ok(lim.some(w => w.includes(`'${ph}'`) && w.includes('33 drainage areas (rows 12–44)')
      && w.includes('SDA-34')), lim.join('\n'));
  }
  const out = await open(res.blob);
  for (const ph of phases) {
    assert.equal(readCell(out, ph, 'D45'), 'DATOTAL', ph);
    assert.equal(readCell(out, ph, 'A44'), 33, ph);
    assert.equal(readCell(out, ph, 'A45'), null, ph);
  }
});

test('SWDB: 501 drainage areas and 501 BMP rows → one warning per sheet', async () => {
  const res = await applyMapping(swdb, project({ nSda: 501, nBmp: 501 }), await blank('swdb-prow.xlsx'));
  const lim = limitWarnings(res.warnings);
  assert.equal(lim.length, 2, lim.join('\n'));
  assert.ok(lim.some(w => w.includes("'Drainage Areas'") && w.includes('500 SDAs (rows 4–503)')
    && w.includes('SDA-501')), lim.join('\n'));
  assert.ok(lim.some(w => w.includes("'BMPs'") && w.includes('500 BMP rows (rows 4–503)')
    && w.includes('BMP-501')), lim.join('\n'));
  const out = await open(res.blob);
  assert.equal(readCell(out, 'Drainage Areas', 'C504'), null);
  assert.equal(readCell(out, 'BMPs', 'C504'), null);
  assert.equal(readCell(out, 'BMPs', 'I504'), null);
});

test('root samples: no row-limit or VLOOKUP-range warnings', async () => {
  for (const name of ['MinnesotaAve', 'Trail', 'TwoMethods', 'BmpTypes']) {
    const p = await parseSample(name);
    for (const [m, f, opts] of [[genRet, 'general-retention.xlsx'], [swdb, 'swdb-prow.xlsx'],
      [mep, 'ddot-mep.xlsx', { phases: ['30% Phase', '65% Phase', '90% Phase'] }]]) {
      const res = await applyMapping(m, p, await blank(f), opts);
      assert.deepEqual([...limitWarnings(res.warnings), ...vlookupWarnings(res.warnings)], [], `${name} ${m.id}`);
    }
  }
});

// Each maxRows must end on the blank's last formula row (the next row has no
// formula in the auto column), so the cap matches what DOEE's formulas cover.
const hasFormula = (x, sheet, ref) =>
  new RegExp(`<c r="${ref}"[^>]*>(?:(?!</c>).)*<f[ >/]`, 's').test(x.sheetXml[sheet]);

test('maxRows matches the last formula row of each official blank', async () => {
  const gr = await openXlsx(await blank('general-retention.xlsx'));
  const sw = await openXlsx(await blank('swdb-prow.xlsx'));
  const check = (x, mapping, sheet, col) => {
    const t = mapping.tables.find(tb => tb.sheet === sheet);
    const last = t.firstDataRow + t.maxRows - 1;
    assert.ok(hasFormula(x, sheet, `${col}${last}`), `${sheet} ${col}${last} should hold a formula`);
    assert.ok(!hasFormula(x, sheet, `${col}${last + 1}`), `${sheet} ${col}${last + 1} should hold no formula`);
  };
  check(gr, genRet, '2. BMP Data', 'B');
  check(gr, genRet, '1. Site Drainage Areas', 'U');
  check(gr, genRet, '3. Detention', 'B');
  check(sw, swdb, 'Drainage Areas', 'B');
  check(sw, swdb, 'BMPs', 'B');
});
