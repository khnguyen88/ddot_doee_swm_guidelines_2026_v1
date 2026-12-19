// Text typed into PP Ksat (template BMP col I) or Bio Ksat (col AB).
// Real Excel, MinnesotaAve sample with "abc" typed in the Ksat cell:
//   PP Enhanced BMP-02-B (row 7): K Sv = 0 (#VALUE! → IFERROR 0), AS = 0.
//   PP Standard (row 7, Sub-Type Standard): Sv 0, AQ = AS = 5·Ap/100 = 7.5.
//   PP Underdrained Enhanced: AQ = 0 (the whole C67 branch errors → 0).
//   Bio Enhanced BMP-02-A (row 6, Sub-Type Enhanced): AC Sv = 328.125 and
//     AS = 328.125, unchanged (Eq. 3.5 has no Ksat term); AV "—" before
//     the template named the bad input (the 72-hour rules error).
// The apps no longer fall back to the HSG default Ksat for such a cell.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { parseWorkbook } from '../src/parse.mjs';
import { rvProvidedPerBmp, ksatTextWarnings, PP_KSAT_TEXT, BIO_KSAT_TEXT } from '../src/aggregate.mjs';
import { renderBmpSheets } from '../src/render.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const XLSX = new Function(
  (await readFile(join(__dirname, '..', 'lib', 'sheetjs-bundle.js'), 'utf8')) + '; return XLSX;')();
const read = async (f) => XLSX.read(await readFile(join(__dirname, '..', '..', f)),
  { type: 'buffer', sheetStubs: true, cellFormula: true });
const d = parseWorkbook(await read('SW_Required_Provided_DOEE_EISA438_SAMPLE_MinnesotaAve.xlsx'));
const BAD = Object.freeze({ invalid: 'text', text: 'abc' });
const of = (name) => d.bmps.find(b => b.name === name);
const pp = (patch) => ({ ...of('BMP-02-B'), ...patch, pp: { ...of('BMP-02-B').pp, ksat: BAD } });
const bio = (patch) => ({ ...of('BMP-02-A'), ...patch, bio: { ...of('BMP-02-A').bio, ksat: BAD } });
const one = (b) => rvProvidedPerBmp([b], d.cdas, d.params)[0];
const approx = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} !≈ ${b}`);
const esc = (m) => m.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

test('parse: text in the Ksat cell is the invalid marker', async () => {
  const wb = await read('SW_Required_Provided_DOEE_EISA438_SAMPLE_MinnesotaAve.xlsx');
  wb.Sheets.BMP.I7 = { t: 's', v: 'abc' };
  wb.Sheets.BMP.AB6 = { t: 's', v: 'abc' };
  const p = parseWorkbook(wb);
  assert.deepEqual(p.bmps.find(b => b.name === 'BMP-02-B').pp.ksat, { invalid: 'text', text: 'abc' });
  assert.deepEqual(p.bmps.find(b => b.name === 'BMP-02-A').bio.ksat, { invalid: 'text', text: 'abc' });
});

test('PP with text Ksat: Sv 0 and no credit (Enhanced / Underdrained); Standard keeps 5·Ap/100', () => {
  const e = one(pp({}));
  approx(e.svCf, 0);
  approx(e.rvCf, 0);
  const u = one(pp({ subType: 'Underdrained Enhanced' }));
  approx(u.svCf, 0);
  approx(u.rvCf, 0);
  const s = one(pp({ subType: 'Standard' }));
  approx(s.svCf, 0);
  approx(s.rvCf, 7.5);
});

test('Bio with text Ksat: Sv and credit unchanged (Eq. 3.5 has no Ksat term)', () => {
  const b = one(bio({ subType: 'Enhanced' }));
  approx(b.svCf, 328.125);
  approx(b.rvCf, 328.125);
});

test('ksatTextWarnings: the template AV messages, verbatim, only for text', async () => {
  const s = (await read('SW_Required_Provided_DOEE_EISA438.xlsx')).Sheets.BMP;
  assert.equal(PP_KSAT_TEXT, '✗ PP Ksat not a number');
  assert.equal(BIO_KSAT_TEXT, '✗ Bio Ksat not a number');
  for (const r of ['6', '55']) {
    assert.ok(s[`AV${r}`].f.includes(`"${PP_KSAT_TEXT}"`), r);
    assert.ok(s[`AV${r}`].f.includes(`"${BIO_KSAT_TEXT}"`), r);
  }
  assert.ok(ksatTextWarnings(pp({}))[0].startsWith(`${PP_KSAT_TEXT} — `));
  assert.ok(ksatTextWarnings(bio({}))[0].startsWith(`${BIO_KSAT_TEXT} — `));
  assert.deepEqual(ksatTextWarnings(of('BMP-02-B')), []);
  assert.deepEqual(ksatTextWarnings(of('BMP-02-A')), []);
  assert.deepEqual(ksatTextWarnings({ ...of('BMP-02-B'), pp: { ...of('BMP-02-B').pp, ksat: 0 } }), []);
});

test('deck: PP / Bio pages show the ✗ and no HSG-default Ksat for a text Ksat', () => {
  const [p] = renderBmpSheets(d.project, [pp({})], d.cdas, d.params);
  assert.ok(p.includes(esc(ksatTextWarnings(pp({}))[0])), 'PP warning');
  assert.ok(!/default from most restrictive HSG/.test(p));
  assert.doesNotMatch(p, /NaN|undefined|\[object Object\]/);
  const b = bio({ subType: 'Enhanced' });
  const [q] = renderBmpSheets(d.project, [b], d.cdas, d.params);
  assert.ok(q.includes(esc(ksatTextWarnings(b)[0])), 'Bio warning');
  assert.doesNotMatch(q, /Ksat = \d/);
  assert.doesNotMatch(q, /NaN|undefined|\[object Object\]/);
});
