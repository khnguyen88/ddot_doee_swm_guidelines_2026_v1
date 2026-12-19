// Excel's =, VLOOKUP, SUMIFS, COUNTIF and MATCH compare text without regard
// to case, so a user who types "dry swale", "actual", "y" or "cda-1" gets the
// same template result as the dropdown spelling. The parser canonicalizes
// enumerated fields to the dropdown spelling and joins IDs case-insensitively.
// Excel does NOT trim: " Actual" is not "Actual" in a template formula.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const sheetjsSrc = await readFile(join(__dirname, '..', 'lib', 'sheetjs-bundle.js'), 'utf8');
const XLSX = new Function(sheetjsSrc + '; return XLSX;')();

const { parseWorkbook } = await import('../src/parse.mjs');
const { rvProvidedPerBmp, rvProvidedPerSda, areaSummaryRollup } = await import('../src/aggregate.mjs');

const SAMPLE = join(__dirname, '..', '..', 'SW_Required_Provided_DOEE_EISA438_SAMPLE_TwoMethods.xlsx');
const bytes = new Uint8Array(await readFile(SAMPLE));
const load = () => XLSX.read(bytes, { type: 'array', sheetStubs: true });
const put = (wb, sheet, ref, v) => { wb.Sheets[sheet][ref] = { t: 's', v }; };

// TwoMethods rows: BMP 6 = BMP-01-BIO-A (Bioretention / Enhanced w/ Underdrain, CDA-1),
// BMP 9 = BMP-04-SW-ACT (Dry Swale / —, CDA-4, method Actual).
function canonical() {
  const wb = load();
  put(wb, 'BMP', 'V6', 'Y');
  wb.Sheets.BMP.W6 = { t: 'n', v: 4 };
  wb.Sheets.BMP.X6 = { t: 'n', v: 0.25 };
  return wb;
}

function variant() {
  const wb = canonical();
  put(wb, 'BMP', 'D6', 'BIORETENTION');
  put(wb, 'BMP', 'E6', 'enhanced w/ underdrain');
  put(wb, 'BMP', 'V6', 'y');
  put(wb, 'BMP', 'C6', 'cda-1');
  put(wb, 'BMP', 'B6', 'sda-1');
  put(wb, 'BMP', 'D9', 'dry swale');
  put(wb, 'BMP', 'CA9', 'actual');
  put(wb, 'CDA_Proposed', 'A4', 'cda-1');
  put(wb, 'CDA_Proposed', 'A10', 'Cda-1');
  put(wb, 'CDA_Proposed', 'C4', 'impervious vehicular');
  put(wb, 'CDA_Proposed', 'C10', 'bmp');
  put(wb, 'SDA_Proposed', 'A5', 'sda-1');
  put(wb, 'SDA_Proposed', 'C6', 'Bmp');
  put(wb, 'SDA_Existing', 'D5', 'c');
  put(wb, 'SDA_Existing', 'B4', 'no');
  return wb;
}

test('case-insensitive: enum spellings canonicalize to the dropdown value', () => {
  const p = parseWorkbook(variant());
  const bio = p.bmps.find(b => b.name === 'BMP-01-BIO-A');
  assert.equal(bio.type, 'Bioretention');
  assert.equal(bio.subType, 'Enhanced w/ Underdrain');
  assert.equal(bio.bio.underdrain, 'Y');
  assert.equal(bio.bio.dSump, 1 - 0.25 - 4 / 12, 'underdrain "y" drives the template col Y sump depth');
  const sw = p.bmps.find(b => b.name === 'BMP-04-SW-ACT');
  assert.equal(sw.type, 'Dry Swale');
  assert.equal(sw.subType, '—');
  assert.ok(sw.swale, 'swale sub-object parsed for "dry swale"');
  assert.equal(sw.swale.method, 'Actual');
  assert.equal(p.sdaExisting[1].hsg, 'C');
  assert.equal(p.sdaExisting[0].inProw, 'No');
  assert.equal(p.sdaProposed[2].landUse, 'BMP');
  assert.equal(p.cdaProposed[0].landUse, 'Impervious Vehicular');
});

test('case-insensitive: IDs join like SUMIFS and keep the first-seen spelling', () => {
  const p = parseWorkbook(variant());
  const bio = p.bmps.find(b => b.name === 'BMP-01-BIO-A');
  // CDA_Existing (read before CDA_Proposed) spells it "CDA-1".
  assert.equal(bio.cdaId, 'CDA-1');
  assert.equal(bio.sdaId, 'SDA-1');
  assert.equal(p.cdaProposed[0].cdaId, 'CDA-1');
  assert.equal(p.sdaProposed[1].sdaId, 'SDA-1');
});

test('case-insensitive: Sv / Rv / caps match the canonical spelling exactly', () => {
  const c = parseWorkbook(canonical());
  const v = parseWorkbook(variant());
  assert.deepEqual(v.bmps, c.bmps);
  assert.deepEqual(v.cdas, c.cdas);
  assert.deepEqual(v.sdas, c.sdas);
  assert.deepEqual(rvProvidedPerBmp(v.bmps, v.cdas, v.params),
                   rvProvidedPerBmp(c.bmps, c.cdas, c.params));
  assert.deepEqual(rvProvidedPerSda(v.bmps, v.cdas, v.params),
                   rvProvidedPerSda(c.bmps, c.cdas, c.params));
  assert.deepEqual(
    areaSummaryRollup(v.sdaExisting, v.sdaProposed, v.cdaExisting, v.cdaProposed),
    areaSummaryRollup(c.sdaExisting, c.sdaProposed, c.cdaExisting, c.cdaProposed));
  const act = rvProvidedPerBmp(v.bmps, v.cdas, v.params).find(r => r.name === 'BMP-04-SW-ACT');
  assert.ok(act.svCf > 0 && act.maxCreditCf > 0);
});

test('case-insensitive: Excel does not trim, so " Actual" / " Y" stay non-matching', () => {
  const wb = canonical();
  put(wb, 'BMP', 'CA9', ' Actual');
  put(wb, 'BMP', 'V6', ' Y');
  const p = parseWorkbook(wb);
  assert.equal(p.bmps.find(b => b.name === 'BMP-04-SW-ACT').swale.method, 'DOEE');
  const bio = p.bmps.find(b => b.name === 'BMP-01-BIO-A').bio;
  assert.notEqual(bio.underdrain, 'Y');
  assert.equal(bio.dSump, 1, 'IF(V="Y",…) is FALSE for " Y": sump = full gravel depth');
});

test('case-insensitive: PROJECT dropdown fields canonicalize', () => {
  const wb = canonical();
  put(wb, 'PROJECT', 'B11', 'mld');
  put(wb, 'PROJECT', 'B12', 'yes');
  const p = parseWorkbook(wb);
  assert.equal(p.project.trigger, 'MLD');
  assert.equal(p.project.eisa438Applies, 'Yes');
});

test('case-insensitive: Downstream BMP matches the BMP name like MATCH / SUMIFS', () => {
  const c = parseWorkbook(canonical());
  const wb = canonical();
  put(wb, 'BMP', 'CD6', 'bmp-03-sw-doee');
  const v = parseWorkbook(wb);
  assert.deepEqual(rvProvidedPerBmp(v.bmps, v.cdas, v.params).map(r => r.rvCf),
                   rvProvidedPerBmp(c.bmps, c.cdas, c.params).map(r => r.rvCf));
});

// PROJECT B5 = DOEE General Retention '1. Site Drainage Areas' D4 list.
test('case-insensitive: PROJECT sewer system canonicalizes to the DOEE spelling', () => {
  for (const [typed, want] of [
    ['tidal ms4', 'Tidal MS4'], ['NON-TIDAL MS4', 'Non-tidal MS4'],
    ['css W/ gi', 'CSS w/ GI'], ['CSS w/ Tunnels', 'CSS w/ tunnels'],
  ]) {
    const wb = canonical();
    put(wb, 'PROJECT', 'B5', typed);
    assert.equal(parseWorkbook(wb).project.ms4, want, typed);
  }
});

test('PROJECT sewer system: legacy MS4 / CSS / Non-MS4 values are kept as typed', () => {
  for (const legacy of ['MS4', 'CSS', 'Non-MS4', 'ms4']) {
    const wb = canonical();
    put(wb, 'PROJECT', 'B5', legacy);
    assert.equal(parseWorkbook(wb).project.ms4, legacy);
  }
});

// The engine and the deck pages take parsed objects, but a caller (or an
// older parse) may hand them IDs / Type / Sub-Type in another case. The
// template's VLOOKUP / SUMIFS ignore case, so these lookups must too.
const { bmpDesignFor, cdaCoverByLandUse } = await import('../src/aggregate.mjs');
const { defaultKsat } = await import('../src/calc.mjs');
const { renderBmpSheets } = await import('../src/render.mjs');

test('case-insensitive: bmpDesignFor finds the PARAMS row whatever the Type / Sub-Type case', () => {
  const p = parseWorkbook(canonical());
  const want = bmpDesignFor({ type: 'Bioretention', subType: 'Enhanced w/ Underdrain' }, p.params);
  assert.ok(want);
  assert.equal(bmpDesignFor({ type: 'BIORETENTION', subType: 'enhanced W/ underdrain' }, p.params), want);
  assert.equal(bmpDesignFor({ type: 'dry swale', subType: '—' }, p.params),
    bmpDesignFor({ type: 'Dry Swale', subType: '—' }, p.params));
});

test('case-insensitive: CDA cover and default Ksat join the CDA_ID like SUMIFS', () => {
  const p = parseWorkbook(canonical());
  assert.deepEqual(cdaCoverByLandUse(p.cdas, 'cda-1'), cdaCoverByLandUse(p.cdas, 'CDA-1'));
  const rows = [{ cdaId: 'CDA-1', hsg: 'B', postIn: 100 }];
  const k = (cdaId) => defaultKsat({ bmpType: 'Bioretention', subType: 'Enhanced', cdaId,
    cdaRows: rows, ksatTable: { A: 2, B: 1, C: 0.5, D: 0.1 } });
  assert.equal(k('CDA-1'), 1);
  assert.equal(k('cda-1'), 1);
});

test('case-insensitive: a deck BMP page whose CDA_ID differs only in case keeps its CDA (cap trace)', () => {
  const p = parseWorkbook(canonical());
  const bio = p.bmps.find(b => b.name === 'BMP-01-BIO-A');
  const [canon] = renderBmpSheets(p.project, [bio], p.cdas, p.params);
  const [lower] = renderBmpSheets(p.project, [{ ...bio, cdaId: 'cda-1' }], p.cdas, p.params);
  assert.match(canon, /Max BMP Credit/);
  assert.equal(lower.replaceAll('cda-1', 'CDA-1'), canon);
});
