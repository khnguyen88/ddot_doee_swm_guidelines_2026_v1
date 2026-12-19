// Green Roof BMPs (template BMP cols CI..CM inputs, CN = Sv) in the official
// workbooks, from the BmpTypes root sample:
//   SWMP-BMP Calc '3.2 Green Roof': C29 SA, C30 d, C31 ŋ1, C32 DL, C33 ŋ2,
//     C34 Irrigation ("Irrigated" / "Non-irrigated", the list in I4:I5);
//     C35 Sv / C36 Rv / C37 gal are formulas.
//   General Retention '2. BMP Data': F "Green Roof", S = Sv (template AO);
//     T = MIN(1·S, R).
//   SWDB 'BMPs': J "Green Roof", K "Extensive green roof" (Extensive) or
//     "Intensive green roof" (both intensive sub-types), V = Sv.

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
const { parseWorkbook } = await import('../../src/parse.mjs');
const {
  bmpSv, bmpParamWarnings, BMP_TYPE_SPECS, GR_ETA1_DEFAULT, GR_ETA2_DEFAULT, GR_IRRIGATED_FACTOR,
  GR_IRRIGATED_SUBTYPE, GR_SWDB_TYPE, greenRoofMwrWarning,
} = await import('../../src/mappings/bmp-sv.mjs');
const calc = await import('../../../summary_calculator/src/calc.mjs');
const gr = (await import('../../src/mappings/general-retention.mjs')).target;
const swmp = (await import('../../src/mappings/swmp-bmp-calc.mjs')).target;
const swdb = (await import('../../src/mappings/swdb-prow.mjs')).target;

const bytes = await readFile(join(ROOT, 'SW_Required_Provided_DOEE_EISA438_SAMPLE_BmpTypes.xlsx'));
const parsed = parseWorkbook(XLSX.read(new Uint8Array(bytes), { type: 'array', sheetStubs: true }));
const blank = (f) => readFile(join(__dirname, '..', '..', 'blanks', f));
const GR = 'Green Roof';
const SHEET = '3.2 Green Roof';
const roofs = parsed.bmps.filter(b => b.type === GR);
const approx = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) < tol, `${a} !≈ ${b}`);

test('parse: the green roofs carry CI..CM; default ŋ cells read null', () => {
  assert.deepEqual(roofs.map(b => [b.name, b.subType, b.greenRoof]), [
    ['BMP-08-GR-EXT', 'Extensive',           { sa: 2000, d: 4,  eta1: null, dl: null, eta2: null }],
    ['BMP-09-GR-INT', 'Intensive',           { sa: 3000, d: 8,  eta1: null, dl: 1,    eta2: 0.15 }],
    ['BMP-10-GR-IRR', 'Intensive Irrigated', { sa: 2500, d: 12, eta1: 0.2,  dl: null, eta2: null }],
  ]);
});

test('spec: Green Roof is a PARAMS type filling SWMP-BMP Calc 3.2', () => {
  assert.deepEqual(BMP_TYPE_SPECS[GR], { params: true, swmpSheet: SHEET });
});

test('constants are the summary engine’s (calc.mjs)', () => {
  assert.equal(GR_ETA1_DEFAULT, calc.GR_ETA1_DEFAULT);
  assert.equal(GR_ETA2_DEFAULT, calc.GR_ETA2_DEFAULT);
  assert.equal(GR_IRRIGATED_FACTOR, calc.GR_IRRIGATED_FACTOR);
  assert.equal(GR_IRRIGATED_SUBTYPE, calc.GR_IRRIGATED_SUBTYPE);
});

test('bmpSv: Eq. 3.1 with the irrigation factor; unknown sub-type → null with the no-credit warning', () => {
  const sv = roofs.map(b => bmpSv(b, parsed));
  approx(sv[0], 2000 * 0.4 / 12);
  approx(sv[1], 3000 * (0.8 + 0.15) / 12);
  approx(sv[2], 250);
  for (const b of roofs) approx(bmpSv(b, parsed), calc.greenRoofSv(b.greenRoof, b.subType).value);
  assert.deepEqual(bmpParamWarnings(parsed), []);
  const bad = { ...roofs[0], name: 'GR-X', subType: 'Semi-Intensive' };
  assert.equal(bmpSv(bad, parsed), null);
  assert.deepEqual(bmpParamWarnings({ ...parsed, bmps: [bad] }),
    ["GR-X: Type/Sub-Type 'Green Roof / Semi-Intensive' not in PARAMS — no credit"]);
});

test('SWMP-BMP Calc: one file per green roof with C29..C34', () => {
  const { fanOut } = swmp.build(parsed);
  const cellsOf = (name) => fanOut.find(f => f.bmpName === name)?.cells;
  const c = (ref, value) => ({ sheet: SHEET, ref, value });
  assert.deepEqual(cellsOf('BMP-08-GR-EXT'),
    [c('C29', 2000), c('C30', 4), c('C31', 0.1), c('C32', 0), c('C33', 0), c('C34', 'Non-irrigated')]);
  assert.deepEqual(cellsOf('BMP-09-GR-INT'),
    [c('C29', 3000), c('C30', 8), c('C31', 0.1), c('C32', 1), c('C33', 0.15), c('C34', 'Non-irrigated')]);
  assert.deepEqual(cellsOf('BMP-10-GR-IRR'),
    [c('C29', 2500), c('C30', 12), c('C31', 0.2), c('C32', 0), c('C33', 0), c('C34', 'Irrigated')]);
  assert.equal(fanOut.find(f => f.bmpName === 'BMP-10-GR-IRR').filename,
    'SWMP-BMP Calc Spreadsheet - BMP-10-GR-IRR.xlsx');
});

test('SWMP-BMP Calc: the 3.2 input cells and the C34 list exist on the official blank', async () => {
  const pop = await openXlsx(await blank('swmp-bmp-calc.xlsm'));
  assert.ok(SHEET in pop.sheetMap);
  assert.deepEqual([29, 30, 32, 34].map(r => readCell(pop, SHEET, `B${r}`)),
    ['SA', 'd', 'DL', 'Irrigation']);
  // C34's dropdown is $I$3:$I$5: the two spellings the populator writes.
  assert.deepEqual(['I4', 'I5'].map(r => readCell(pop, SHEET, r)), ['Irrigated', 'Non-irrigated']);
});

test('SWMP-BMP Calc: MWR defaults give an informational warning (ŋ2 only with a drainage layer)', () => {
  const { warnings } = swmp.build(parsed);
  const mine = warnings.filter(w => /GR-/.test(w));
  assert.equal(mine.length, 2);
  assert.match(mine[0], /^BMP-08-GR-EXT: MWR defaults used \(SWMP-BMP Calc '3\.2' C31 \/ C33 baseline\): ŋ1 = 0\.1/);
  assert.doesNotMatch(mine[0], /ŋ2/);
  assert.match(mine[1], /^BMP-09-GR-INT: .*ŋ1 = 0\.1/);
  assert.equal(greenRoofMwrWarning(roofs[2]), null);
  assert.match(greenRoofMwrWarning({ ...roofs[2], greenRoof: { ...roofs[2].greenRoof, dl: 2 } }), /ŋ2 = 0 /);
});

test('SWMP-BMP Calc: a missing SA or d writes no file and warns; an unknown sub-type writes no file', () => {
  for (const [k, label] of [['sa', 'SA (BMP col CI)'], ['d', 'media depth d (BMP col CJ)']]) {
    const b = { ...roofs[2], greenRoof: { ...roofs[2].greenRoof, [k]: null } };
    const r = swmp.build({ ...parsed, bmps: [b] });
    assert.equal(r.fanOut.length, 0, k);
    assert.deepEqual(r.warnings, [`BMP-10-GR-IRR: ${label} blank — no SWMP-BMP Calc file.`]);
  }
  const bad = { ...roofs[0], name: 'GR-X', subType: 'Semi-Intensive' };
  const r = swmp.build({ ...parsed, bmps: [bad] });
  assert.equal(r.fanOut.length, 0);
  assert.ok(r.warnings.some(w => /GR-X.*no credit/.test(w)));
});

test('General Retention: F "Green Roof", S = Sv; the group is on BMP Types with factor 1', async () => {
  const res = await applyMapping(gr, parsed, await blank('general-retention.xlsx'));
  const pop = await openXlsx(Buffer.from(await res.blob.arrayBuffer()));
  const S = '2. BMP Data';
  const rows = {};
  for (let r = 7; r <= 60; r++) {
    const e = readCell(pop, S, `E${r}`);
    if (e) rows[e] = ['F', 'S'].map(c => readCell(pop, S, `${c}${r}`));
  }
  assert.equal(rows['BMP-08-GR-EXT'][0], GR);
  approx(rows['BMP-08-GR-EXT'][1], 2000 * 0.4 / 12);
  approx(rows['BMP-09-GR-INT'][1], 237.5);
  approx(rows['BMP-10-GR-IRR'][1], 250);
  // 'BMP Types': A = the F dropdown list; C:D = the factor table T reads.
  const groups = [], factor = {};
  for (let r = 2; r <= 30; r++) {
    groups.push(readCell(pop, 'BMP Types', `A${r}`));
    factor[readCell(pop, 'BMP Types', `C${r}`)] = readCell(pop, 'BMP Types', `D${r}`);
  }
  assert.ok(groups.includes(GR));
  assert.equal(factor[GR], 1);
});

test('SWDB: K by sub-type is on the official blank’s BMP Types list; V = Sv', async () => {
  assert.deepEqual(GR_SWDB_TYPE, {
    'Extensive': 'Extensive green roof',
    'Intensive': 'Intensive green roof',
    'Intensive Irrigated': 'Intensive green roof',
  });
  const b = await openXlsx(await blank('swdb-prow.xlsx'));
  const names = new Set();
  for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    for (let r = 1; r <= 30; r++) {
      const v = readCell(b, 'BMP Types', `${c}${r}`);
      if (typeof v === 'string') names.add(v);
    }
  }
  assert.ok(names.has(GR));
  for (const k of Object.values(GR_SWDB_TYPE)) assert.ok(names.has(k), k);

  const res = await applyMapping(swdb, parsed, await blank('swdb-prow.xlsx'));
  const pop = await openXlsx(Buffer.from(await res.blob.arrayBuffer()));
  const rows = {};
  for (let r = 4; r <= 40; r++) {
    const i = readCell(pop, 'BMPs', `I${r}`);
    if (i) rows[i] = ['J', 'K', 'V'].map(c => readCell(pop, 'BMPs', `${c}${r}`));
  }
  assert.deepEqual(rows['BMP-08-GR-EXT'].slice(0, 2), [GR, 'Extensive green roof']);
  assert.deepEqual(rows['BMP-09-GR-INT'].slice(0, 2), [GR, 'Intensive green roof']);
  assert.deepEqual(rows['BMP-10-GR-IRR'].slice(0, 2), [GR, 'Intensive green roof']);
  approx(rows['BMP-10-GR-IRR'][2], 250);
});

// ── Non-numeric MWR values ───────────────────────────────────────────────

const { isInvalidNumber } = await import('../../src/parse.mjs');
const BAD = Object.freeze({ invalid: 'text', text: 'n/a' });

test('parse: text in CK reads as an invalid number; a user formula reads its cached value', () => {
  const wb = XLSX.read(new Uint8Array(bytes), { type: 'array', sheetStubs: true });
  wb.Sheets.BMP.CK13 = { t: 's', v: 'n/a' };
  wb.Sheets.BMP.CK14 = { t: 'n', v: 0.3, f: '0.6/2' };
  const p = parseWorkbook(wb);
  const g = (n) => p.bmps.find(b => b.name === n).greenRoof;
  assert.ok(isInvalidNumber(g('BMP-08-GR-EXT').eta1));
  assert.equal(g('BMP-09-GR-INT').eta1, 0.3);
  assert.equal(g('BMP-08-GR-EXT').eta2, null);   // the template default formula
});

test('bmpSv: a non-numeric ŋ1 gives Sv 0 (C35 #VALUE!); a non-numeric ŋ2 reads 0, as the template does', () => {
  const b = roofs[1];   // intensive, DL 1 in, ŋ2 0.15
  assert.equal(bmpSv({ ...b, greenRoof: { ...b.greenRoof, eta1: BAD } }, parsed), 0);
  approx(bmpSv({ ...b, greenRoof: { ...b.greenRoof, eta2: BAD } }, parsed), 3000 * 0.8 / 12);
  for (const gr of [{ eta1: BAD }, { eta2: BAD }]) {
    const x = { ...b, greenRoof: { ...b.greenRoof, ...gr } };
    approx(bmpSv(x, parsed), calc.greenRoofSv(x.greenRoof, x.subType).value);
  }
});

test('SWMP-BMP Calc: a non-numeric ŋ1 / ŋ2 warns and writes no file', () => {
  for (const [k, col] of [['eta1', 'ŋ1 (BMP col CK)'], ['eta2', 'ŋ2 (BMP col CM)']]) {
    const b = { ...roofs[1], greenRoof: { ...roofs[1].greenRoof, [k]: BAD } };
    const r = swmp.build({ ...parsed, bmps: [b] });
    assert.equal(r.fanOut.length, 0, k);
    assert.deepEqual(r.warnings, [`BMP-09-GR-INT: ${col} is not a number (“n/a”) — no SWMP-BMP Calc file.`]);
  }
});

// ── MWR-default flag: the deck and the populator agree ───────────────────

test('MWR-default flag: deck and populator fire for the same inputs', async () => {
  const { renderBmpSheets, GR_MWR_DEFAULT } = await import('../../../summary_calculator/src/render.mjs');
  const base = roofs[2];
  for (const eta1 of [null, 0.2]) {
    for (const eta2 of [null, 0.1]) {
      for (const dl of [null, 0, 1]) {
        const b = { ...base, greenRoof: { ...base.greenRoof, eta1, eta2, dl } };
        const page = renderBmpSheets(parsed.project, [b], parsed.cdas, parsed.params)[0];
        const deck = page.includes(GR_MWR_DEFAULT);
        const pop = greenRoofMwrWarning(b);
        const label = JSON.stringify({ eta1, eta2, dl });
        assert.equal(deck, pop != null, label);
        const deckEta2 = deck && /ŋ2 = 0 \(C33\)/.test(page);
        assert.equal(deckEta2, pop != null && /ŋ2 = 0 \(C33\)/.test(pop), label);
        assert.equal(deck && /ŋ1 = 0\.1 \(C31\)/.test(page), pop != null && /ŋ1 = 0\.1 \(C31\)/.test(pop), label);
      }
    }
  }
  // DL = 0 with the default ŋ2: neither flags ŋ2.
  const b0 = { ...base, greenRoof: { ...base.greenRoof, eta2: null, dl: 0 } };
  assert.equal(greenRoofMwrWarning(b0), null);
});
