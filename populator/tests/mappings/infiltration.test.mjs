// Infiltration BMPs (template BMP cols CR..CU inputs, CV dmax, CW = Sv) in
// the official workbooks, from the BmpTypes root sample:
//   SWMP-BMP Calc '3.8 Infiltration': C40 SA, C41 ηr, C42 d, C43 Ksat,
//     C46 Type ("Trench" / "Basin"); C44 tf / C45 td keep the blank's
//     defaults; C47 dmax / C48 range / C49 Sv / C50 Rv are formulas.
//   General Retention '2. BMP Data': F "Infiltration", S = Sv (template AO);
//     T = MIN(S, R).
//   SWDB 'BMPs': J "Infiltration", K "Infiltration trench" / "Infiltration
//     basin" by sub-type, V = Sv.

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
const { parseWorkbook, isInvalidNumber } = await import('../../src/parse.mjs');
const {
  bmpSv, bmpParamWarnings, BMP_TYPE_SPECS, INF_SWDB_TYPE, INF_TF_DAYS, INF_TD_DAYS, INF_BASIN_SUBTYPE,
  infiltrationInputs, defaultKsatWarning, ksatFor, INF_ETA_PCT,
} = await import('../../src/mappings/bmp-sv.mjs');
const engine = await import('../../../summary_calculator/src/aggregate.mjs');
const calc = await import('../../../summary_calculator/src/calc.mjs');
const gr = (await import('../../src/mappings/general-retention.mjs')).target;
const swmp = (await import('../../src/mappings/swmp-bmp-calc.mjs')).target;
const swdb = (await import('../../src/mappings/swdb-prow.mjs')).target;

const bytes = await readFile(join(ROOT, 'SW_Required_Provided_DOEE_EISA438_SAMPLE_BmpTypes.xlsx'));
const parsed = parseWorkbook(XLSX.read(new Uint8Array(bytes), { type: 'array', sheetStubs: true }));
const blank = (f) => readFile(join(__dirname, '..', '..', 'blanks', f));
const INF = 'Infiltration';
const SHEET = '3.8 Infiltration';
const rows = parsed.bmps.filter(b => b.type === INF);
const [trench, basin] = rows;
const approx = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) < tol, `${a} !≈ ${b}`);
const BAD = Object.freeze({ invalid: 'text', text: 'n/a' });
const w = (b, x) => ({ ...b, infiltration: { ...b.infiltration, ...x } });

test('parse: the infiltration rows carry CR..CU; default Ksat / ηr cells read null', () => {
  assert.deepEqual(rows.map(b => [b.name, b.subType, b.infiltration]), [
    ['BMP-11-INF-TR', 'Trench', { sa: 600, d: 4, ksat: null, etaR: null }],
    ['BMP-12-INF-BA', 'Basin', { sa: 1000, d: 1.2, ksat: 0.5, etaR: null }],
  ]);
});

test('parse: text in Ksat reads as an invalid number', () => {
  const wb = XLSX.read(new Uint8Array(bytes), { type: 'array', sheetStubs: true });
  wb.Sheets.BMP.CT17 = { t: 's', v: 'n/a' };
  const p = parseWorkbook(wb);
  assert.ok(isInvalidNumber(p.bmps.find(b => b.name === 'BMP-12-INF-BA').infiltration.ksat));
});

test('spec: Infiltration is a PARAMS type filling SWMP-BMP Calc 3.8', () => {
  assert.deepEqual(BMP_TYPE_SPECS[INF], { params: true, swmpSheet: SHEET, ksatSub: 'infiltration' });
  assert.equal(BMP_TYPE_SPECS['Permeable Pavement'].ksatSub, 'pp');
  assert.equal(BMP_TYPE_SPECS['Bioretention'].ksatSub, 'bio');
});

test('constants are the summary engine’s (calc.mjs)', () => {
  assert.equal(INF_TF_DAYS, calc.INF_TF_DAYS);
  assert.equal(INF_TD_DAYS, calc.INF_TD_DAYS);
  assert.equal(INF_BASIN_SUBTYPE, calc.INF_BASIN_SUBTYPE);
});

test('infiltrationInputs / ksatFor: HSG default Ksat (B → 1.0) and PARAMS ηr 0.4 unless entered', () => {
  assert.deepEqual(infiltrationInputs(trench, parsed),
    { sa: 600, d: 4, ksat: 1, etaR: 0.4, ksatInvalid: null, etaRInvalid: null });
  assert.deepEqual(infiltrationInputs(basin, parsed),
    { sa: 1000, d: 1.2, ksat: 0.5, etaR: 0.4, ksatInvalid: null, etaRInvalid: null });
  assert.equal(ksatFor(trench, parsed), 1);
  assert.equal(ksatFor(basin, parsed), 0.5);
  assert.equal(infiltrationInputs(w(basin, { ksat: BAD }), parsed).ksatInvalid, 'n/a');
});

test('bmpSv: the official C49 for both designs; invalid inputs give 0; unknown sub-type → null', () => {
  approx(bmpSv(trench, parsed), 600 * (0.4 * 4 + 1 * 0.083));
  approx(bmpSv(basin, parsed), 1000 * (1.2 + 0.5 * 0.083));
  for (const b of [trench, basin, w(trench, { etaR: 0.3 }), w(basin, { ksat: 2 })]) {
    const i = infiltrationInputs(b, parsed);
    approx(bmpSv(b, parsed), calc.infiltrationSv({ subType: b.subType, ...i }).value);
  }
  assert.equal(bmpSv(w(basin, { ksat: BAD }), parsed), 0);
  assert.equal(bmpSv(w(trench, { etaR: BAD }), parsed), 0);
  approx(bmpSv(w(basin, { etaR: BAD }), parsed), 1041.5 + 200);   // a basin does not use ηr
  assert.deepEqual(bmpParamWarnings(parsed), []);
  const bad = { ...trench, name: 'INF-X', subType: '' };
  assert.equal(bmpSv(bad, parsed), null);
  assert.deepEqual(bmpParamWarnings({ ...parsed, bmps: [bad] }),
    ["INF-X: Type/Sub-Type 'Infiltration / ' not in PARAMS — no credit"]);
});

test('SWMP-BMP Calc: one file per practice with C40..C43 and C46', () => {
  const { fanOut } = swmp.build(parsed);
  const cellsOf = (name) => fanOut.find(f => f.bmpName === name)?.cells;
  const c = (ref, value) => ({ sheet: SHEET, ref, value });
  assert.deepEqual(cellsOf('BMP-11-INF-TR'),
    [c('C40', 600), c('C41', 0.4), c('C42', 4), c('C43', 1), c('C46', 'Trench')]);
  assert.deepEqual(cellsOf('BMP-12-INF-BA'),
    [c('C40', 1000), c('C41', 0.4), c('C42', 1.2), c('C43', 0.5), c('C46', 'Basin')]);
  assert.equal(fanOut.find(f => f.bmpName === 'BMP-12-INF-BA').filename,
    'SWMP-BMP Calc Spreadsheet - BMP-12-INF-BA.xlsx');
});

test('SWMP-BMP Calc: the 3.8 input cells and the C46 list exist on the official blank', async () => {
  const pop = await openXlsx(await blank('swmp-bmp-calc.xlsm'));
  assert.ok(SHEET in pop.sheetMap);
  const labels = [40, 41, 42, 43, 46].map(r => String(readCell(pop, SHEET, `B${r}`) ?? '').trim());
  assert.deepEqual(labels.map(l => l.split(/\s/)[0]), ['SA', 'ηr', 'd', 'Ksat', 'Type']);
  assert.equal(readCell(pop, SHEET, 'C44'), 0.083);
  assert.equal(readCell(pop, SHEET, 'C45'), 3);
});

test('SWMP-BMP Calc: the HSG-default Ksat gives the default-Ksat warning (trench only)', () => {
  const { warnings } = swmp.build(parsed);
  const mine = warnings.filter(x => /INF-/.test(x));
  assert.equal(mine.length, 1);
  assert.match(mine[0], /^BMP-11-INF-TR: Ksat 1 ft\/d is the HSG B default, not a field-verified value/);
  assert.equal(defaultKsatWarning(basin, parsed), null);
});

test('SWMP-BMP Calc: a missing SA / d or a non-numeric Ksat / trench ηr writes no file and warns', () => {
  const cases = [
    [w(basin, { sa: null }), 'BMP-12-INF-BA: SA (BMP col CR) blank — no SWMP-BMP Calc file.'],
    [w(basin, { d: null }), 'BMP-12-INF-BA: depth d (BMP col CS) blank — no SWMP-BMP Calc file.'],
    [w(basin, { ksat: BAD }), 'BMP-12-INF-BA: Ksat (BMP col CT) is not a number (“n/a”) — no SWMP-BMP Calc file.'],
    [w(trench, { etaR: BAD, ksat: 0.8 }), 'BMP-11-INF-TR: ηr (BMP col CU) is not a number (“n/a”) — no SWMP-BMP Calc file.'],
    [w(trench, { etaR: 0, ksat: 0.8 }),
      'BMP-11-INF-TR: ηr (BMP col CU) is 0 or less; the official C47 / C48 would show #DIV/0! — no SWMP-BMP Calc file.'],
  ];
  for (const [b, msg] of cases) {
    const r = swmp.build({ ...parsed, bmps: [b] });
    assert.equal(r.fanOut.length, 0, msg);
    assert.deepEqual(r.warnings, [msg]);
  }
  // A basin with a non-numeric ηr: C41 is left at the blank's 0.40 (unused).
  const r = swmp.build({ ...parsed, bmps: [w(basin, { etaR: BAD })] });
  assert.deepEqual(r.fanOut[0].cells.map(c => c.ref), ['C40', 'C42', 'C43', 'C46']);
  // Ksat written whenever it is a finite number (a negative entry too, so
  // the official sheet computes what the template does), 0 included.
  const neg = swmp.build({ ...parsed, bmps: [w(basin, { ksat: -0.2 })] });
  assert.deepEqual(neg.fanOut[0].cells.find(c => c.ref === 'C43'), { sheet: SHEET, ref: 'C43', value: -0.2 });
  const zero = swmp.build({ ...parsed, bmps: [w(basin, { ksat: 0 })] });
  assert.deepEqual(zero.fanOut[0].cells.find(c => c.ref === 'C43'), { sheet: SHEET, ref: 'C43', value: 0 });
  // Unknown sub-type: no file, the no-credit warning.
  const r2 = swmp.build({ ...parsed, bmps: [{ ...trench, name: 'INF-X', subType: '' }] });
  assert.equal(r2.fanOut.length, 0);
  assert.ok(r2.warnings.some(x => /INF-X.*no credit/.test(x)));
});

test('SWMP-BMP Calc: a trench ηr > 1 warns with the template text and still writes the file', async () => {
  assert.equal(INF_ETA_PCT, engine.INF_ETA_PCT);
  const tpl = XLSX.read(await readFile(join(ROOT, 'SW_Required_Provided_DOEE_EISA438.xlsx')),
    { type: 'buffer', cellFormula: true, sheetStubs: true });
  assert.ok(tpl.Sheets.BMP.CZ6.f.includes(`"${INF_ETA_PCT}"`));
  const r = swmp.build({ ...parsed, bmps: [w(trench, { etaR: 40, ksat: 0.8 })] });
  assert.equal(r.fanOut.length, 1);
  assert.deepEqual(r.fanOut[0].cells.find(c => c.ref === 'C41'), { sheet: SHEET, ref: 'C41', value: 40 });
  assert.deepEqual(r.warnings, [`BMP-11-INF-TR: ${INF_ETA_PCT} — ηr (BMP col CU) = 40 looks like a ` +
    'percentage; enter the porosity as a decimal (0.40, ‘3.8’ C41).']);
  // A basin does not use ηr (template rule is trench-only); ηr = 1 is not over 1.
  assert.deepEqual(swmp.build({ ...parsed, bmps: [w(basin, { etaR: 40 })] }).warnings, []);
  assert.deepEqual(swmp.build({ ...parsed, bmps: [w(trench, { etaR: 1, ksat: 0.8 })] }).warnings, []);
});

test('General Retention: F "Infiltration", S = Sv; the group is on BMP Types with factor 1', async () => {
  const res = await applyMapping(gr, parsed, await blank('general-retention.xlsx'));
  const pop = await openXlsx(Buffer.from(await res.blob.arrayBuffer()));
  const S = '2. BMP Data';
  const got = {};
  const ids = {};
  for (let r = 7; r <= 60; r++) {
    const e = readCell(pop, S, `E${r}`);
    if (e) { got[e] = ['F', 'S', 'X'].map(c => readCell(pop, S, `${c}${r}`)); ids[e] = readCell(pop, S, `B${r}`); }
  }
  assert.equal(got['BMP-11-INF-TR'][0], INF);
  assert.equal(got['BMP-12-INF-BA'][0], INF);
  approx(got['BMP-11-INF-TR'][1], 1009.8);
  approx(got['BMP-12-INF-BA'][1], 1241.5);
  // The grass channel routes to the trench: official X = the trench's row ID.
  assert.ok(got['BMP-01-GC'][2], 'BMP-01-GC X written');
  const factor = {};
  for (let r = 2; r <= 30; r++) factor[readCell(pop, 'BMP Types', `C${r}`)] = readCell(pop, 'BMP Types', `D${r}`);
  assert.equal(factor[INF], 1);
});

test('SWDB: K by sub-type is on the official blank’s BMP Types list; V = Sv', async () => {
  assert.deepEqual(INF_SWDB_TYPE, { 'Trench': 'Infiltration trench', 'Basin': 'Infiltration basin' });
  const b = await openXlsx(await blank('swdb-prow.xlsx'));
  const names = new Set();
  for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    for (let r = 1; r <= 30; r++) {
      const v = readCell(b, 'BMP Types', `${c}${r}`);
      if (typeof v === 'string') names.add(v);
    }
  }
  assert.ok(names.has(INF));
  for (const k of Object.values(INF_SWDB_TYPE)) assert.ok(names.has(k), k);

  const res = await applyMapping(swdb, parsed, await blank('swdb-prow.xlsx'));
  const pop = await openXlsx(Buffer.from(await res.blob.arrayBuffer()));
  const got = {};
  for (let r = 4; r <= 40; r++) {
    const i = readCell(pop, 'BMPs', `I${r}`);
    if (i) got[i] = ['J', 'K', 'V'].map(c => readCell(pop, 'BMPs', `${c}${r}`));
  }
  assert.deepEqual(got['BMP-11-INF-TR'].slice(0, 2), [INF, 'Infiltration trench']);
  assert.deepEqual(got['BMP-12-INF-BA'].slice(0, 2), [INF, 'Infiltration basin']);
  approx(got['BMP-11-INF-TR'][2], 1009.8);
  approx(got['BMP-12-INF-BA'][2], 1241.5);
});

test('default-Ksat flag: deck and populator fire for the same inputs', async () => {
  const { renderBmpSheets, INF_KSAT_DEFAULT } = await import('../../../summary_calculator/src/render.mjs');
  for (const b of [trench, basin, w(trench, { ksat: 0.7 }), w(basin, { ksat: null })]) {
    const page = renderBmpSheets(parsed.project, [b], parsed.cdas, parsed.params)[0];
    assert.equal(page.includes(INF_KSAT_DEFAULT), defaultKsatWarning(b, parsed) != null,
      JSON.stringify(b.infiltration));
  }
});
