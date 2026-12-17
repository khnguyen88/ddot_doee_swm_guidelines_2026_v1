// tests/mappings/bmp-sv.test.mjs
//
// DOEE storage volume (Sv) for the compliance cells (General Retention
// '2. BMP Data'!S, SWDB 'BMPs'!V) and the full BMP inputs written to the
// official SWMP-BMP Calc. Expected Sv values are the real-Excel values of the
// template's BMP Sv Total column (AO) for the two bundled samples.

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
const { bmpSv, bmpParamWarnings } = await import('../../src/mappings/bmp-sv.mjs');
const { target: swmpMapping } = await import('../../src/mappings/swmp-bmp-calc.mjs');
const { target: grMapping } = await import('../../src/mappings/general-retention.mjs');
const { target: swdbMapping } = await import('../../src/mappings/swdb-prow.mjs');

const rootSample = (name) => join(__dirname, '..', '..', '..', name);
async function loadWb(name) {
  const bytes = await readFile(rootSample(name));
  return XLSX.read(new Uint8Array(bytes), { type: 'array' });
}
const blank = (f) => readFile(join(__dirname, '..', '..', 'blanks', f));

const twoWb = await loadWb('SW_Required_Provided_DOEE_EISA438_SAMPLE_TwoMethods.xlsx');
const mnWb  = await loadWb('SW_Required_Provided_DOEE_EISA438_SAMPLE_MinnesotaAve.xlsx');
const two = parseWorkbook(twoWb);
const mn  = parseWorkbook(mnWb);

const near = (actual, expected, tol = 1e-3) =>
  assert.ok(Math.abs(actual - expected) < tol, `expected ${expected}, got ${actual}`);
const bmpOf = (parsed, name) => parsed.bmps.find(b => b.name === name);

// ---------- (a) bmpSv matches the real-Excel template values ----------

for (const [name, sv] of [
  ['BMP-01-BIO-A', 234.375],
  ['BMP-03-SW-DOEE', 893.36],
  ['BMP-04-SW-ACT', 589.36],
]) {
  test(`bmpSv: TwoMethods ${name} = ${sv}`, () => near(bmpSv(bmpOf(two, name), two), sv));
}

for (const [name, sv] of [
  ['BMP-02-A', 328.125],
  ['BMP-03-A', 516],
  ['BMP-05-S', 191.675],
  ['BMP-08-A', 1562.5],
]) {
  test(`bmpSv: MinnesotaAve ${name} = ${sv}`, () => near(bmpSv(bmpOf(mn, name), mn), sv));
}

test('bmpSv: tree BMPs carry no Sv', () => {
  assert.equal(bmpSv(bmpOf(mn, 'BMP-04-T'), mn), null);
});

test('bmpSv: Actual swale with incomplete wedge geometry falls back to DOEE', () => {
  const b = structuredClone(bmpOf(two, 'BMP-04-SW-ACT'));
  b.swale.checkDamSpacing = null;
  near(bmpSv(b, two), 893.36);
});

test('bmpSv: Actual swale with Invert DS ≥ US (slope ≤ 0) falls back to DOEE', () => {
  const b = structuredClone(bmpOf(two, 'BMP-04-SW-ACT'));
  [b.swale.invUs, b.swale.invDs] = [b.swale.invDs, b.swale.invUs];
  near(bmpSv(b, two), 893.36);
  b.swale.invDs = b.swale.invUs;
  near(bmpSv(b, two), 893.36);
});

test('bmpSv: Type/Sub-Type not in PARAMS → null (no Sv written), even a blank Dry Swale sub-type', () => {
  const pp = { name: 'PP-X', type: 'Permeable Pavement', subType: 'Foo', cdaId: null,
               pp: { sa: 100, dReservoir: 1, dSump: 0, ksat: 0.5 } };
  assert.equal(bmpSv(pp, two), null);
  const bio = structuredClone(bmpOf(two, 'BMP-01-BIO-A')); bio.subType = 'Foo';
  assert.equal(bmpSv(bio, two), null);
  for (const sub of ['', null]) {
    const sw = structuredClone(bmpOf(two, 'BMP-04-SW-ACT')); sw.subType = sub;
    assert.equal(bmpSv(sw, two), null);
  }
});

// PARAMS row 43 = Permeable Pavement / Standard (official '3.5 Permeable
// Pavement' C60 ηr 0.4, C65 Sv = Ap·(dp·ηr + Ksat·tf)).
test('parse: PARAMS row 43 gives PP Standard n_reservoir 0.4', () => {
  assert.equal(two.params.bmpDesign['Permeable Pavement / Standard']?.nReservoir, 0.4);
});

test('bmpSv: PP Standard = Ap·(dp·0.4 + Ksat·0.083) = 441.5; no PARAMS warning', () => {
  const p = structuredClone(two);
  p.bmps.push({ name: 'PP-S', sdaId: 'SDA-1', type: 'Permeable Pavement', subType: 'Standard', cdaId: null,
                pp: { sa: 1000, dReservoir: 1, dSump: 0, ksat: 0.5 } });
  near(bmpSv(p.bmps.at(-1), p), 441.5);
  assert.deepEqual(bmpParamWarnings(p), []);
});

test('bmpSv: Wet Swale Sv = pool + ED even without a PARAMS row (template AG needs none)', () => {
  const ws = { name: 'WS-X', type: 'Wet Swale', subType: null, wetSwale: { poolVol: 300, edVol: 200 } };
  assert.equal(bmpSv(ws, two), 500);
  assert.equal(bmpSv({ ...ws, subType: '—' }, two), 500);
});

test('bmpParamWarnings: one warning per unmatched Type/Sub-Type; mappings surface it', () => {
  const p = structuredClone(two);
  p.bmps.find(b => b.name === 'BMP-03-SW-DOEE').subType = '';
  const want = "BMP-03-SW-DOEE: Type/Sub-Type 'Dry Swale / ' not in PARAMS — no credit";
  assert.deepEqual(bmpParamWarnings(p), [want]);
  assert.deepEqual(bmpParamWarnings(two), []);
  for (const m of [grMapping, swdbMapping, swmpMapping]) {
    assert.ok(m.build(p, {}).warnings.includes(want), `${m.id} warning`);
  }
});

test('bmpSv: PP Ksat defaults from the most restrictive HSG of its CDA', () => {
  const parsed = {
    params: { bmpDesign: { 'Permeable Pavement / Enhanced': { nReservoir: 0.4 } }, ksatByHsg: { A: 4.8, B: 1, C: 0.2, D: 0.06 } },
    cdaProposed: [
      { cdaId: 'CDA-9', landUse: 'Impervious Vehicular', hsg: 'B', areaIn: 500 },
      { cdaId: 'CDA-9', landUse: 'Compacted (Open Space)', hsg: 'C', areaIn: 100 },
      { cdaId: 'CDA-X', landUse: 'Compacted (Open Space)', hsg: 'D', areaIn: 100 },
    ],
  };
  const bmp = { name: 'PP', type: 'Permeable Pavement', subType: 'Enhanced', cdaId: 'CDA-9',
                pp: { sa: 100, dReservoir: 1, dSump: 0, ksat: null } };
  // Ksat = 0.2 (HSG C) → 100 × (1 × 0.4 + 0.2 × 0.083)
  near(bmpSv(bmp, parsed), 100 * (0.4 + 0.2 * 0.083));
});

// ---------- SWMP-BMP Calc fan-out on TwoMethods ----------

const swmp = await applyMapping(swmpMapping, twoWb, await blank('swmp-bmp-calc.xlsm'));
async function swmpFile(name) {
  const o = swmp.outputs.find(x => x.filename.includes(name));
  assert.ok(o, `${name} output not found`);
  return openXlsx(Buffer.from(await o.blob.arrayBuffer()));
}

// ---------- (b) Bioretention inputs reproduce the template Sv ----------

test('swmp-bmp-calc: BMP-01-BIO-A writes DOEE dmedia/dgravel/dsump/dponding', async () => {
  const x = await swmpFile('BMP-01-BIO-A');
  const S = '3.6 Bioretention';
  const c = (r) => readCell(x, S, r);
  // Enhanced w/ Underdrain on HSG C: 4-in pipe, 0.25 ft stone above it.
  const dSump = 1 - 0.25 - 4 / 12;
  assert.equal(c('C57'), 'Enhanced with Underdrain');
  assert.equal(c('C58'), 150);
  assert.equal(c('C59'), 150);
  near(c('C61'), 2.25, 1e-9);           // d_topsoil + d_media
  near(c('C63'), 1.25 - dSump, 1e-9);   // d_choker + d_gravel − d_sump (stone above the sump)
  near(c('C64'), dSump, 1e-9);          // d_sump = gravel below the underdrain
  near(c('C66'), 0.5, 1e-9);
  near(c('C68'), 0.2, 1e-9);            // HSG C default Ksat; C71 = 0.2·3/0.4 = 1.5 ≥ d_sump
  // Official C67: C59*((C61*C62)+((C63+C64)*C65))+C60*C66, C60=(C58+C59)/2, C62=0.25, C65=0.4
  const C60 = (c('C58') + c('C59')) / 2;
  const C67 = c('C59') * ((c('C61') * 0.25) + ((c('C63') + c('C64')) * 0.4)) + C60 * c('C66');
  near(C67, 234.375);
});

// ---------- (c) Dry Swale inputs reproduce the template Sv ----------

test('swmp-bmp-calc: BMP-03-SW-DOEE writes DOEE dmedia/dgravel and official Sv = 893.36', async () => {
  const x = await swmpFile('BMP-03-SW-DOEE');
  const S = '3.9 O-2 Dry Swale';
  const c = (r) => readCell(x, S, r);
  assert.equal(c('C29'), 800);
  assert.equal(c('C30'), 320);
  near(c('C32'), 2.167, 1e-9);  // d_topsoil + d_media
  near(c('C34'), 1.25, 1e-9);   // d_choker + d_gravel
  assert.equal(c('C36'), 1);
  // Official C37: C30*((C32*C33)+(C34*C35))+C31*C36, C31=(C29+C30)/2
  const C31 = (c('C29') + c('C30')) / 2;
  const C37 = c('C30') * ((c('C32') * 0.25) + (c('C34') * 0.4)) + C31 * c('C36');
  near(C37, 893.36);
});

// ---------- (d) Actual-method swale warning ----------

const actualWarn = (name) =>
  `${name}: Swale Method = Actual (check-dam wedge ponding). The official SWMP-BMP Calc ` +
  `computes DOEE Eq. 3.23 (SAavg × d_pond); its Sv will differ from the value written ` +
  `to General Retention / SWDB.`;

test('swmp-bmp-calc: Actual swale emits the method warning; DOEE swale does not', () => {
  assert.ok(swmp.warnings.includes(actualWarn('BMP-04-SW-ACT')),
    `warning missing: ${JSON.stringify(swmp.warnings)}`);
  assert.ok(!swmp.warnings.some(w => typeof w === 'string' && w.startsWith('BMP-03-SW-DOEE')));
});

// ---------- (e) General Retention S / SWDB V use DOEE Sv ----------

test('general-retention: swale Sv in "2. BMP Data"!S = 893.36 / 589.36', async () => {
  const r = await applyMapping(grMapping, twoWb, await blank('general-retention.xlsx'));
  const x = await openXlsx(Buffer.from(await r.blob.arrayBuffer()));
  const row = (name) => 7 + two.bmps.findIndex(b => b.name === name);
  near(readCell(x, '2. BMP Data', `S${row('BMP-03-SW-DOEE')}`), 893.36);
  near(readCell(x, '2. BMP Data', `S${row('BMP-04-SW-ACT')}`), 589.36);
  near(readCell(x, '2. BMP Data', `S${row('BMP-01-BIO-A')}`), 234.375);
});

test('swdb-prow: swale Sv in BMPs!V = 893.36 / 589.36', async () => {
  const r = await applyMapping(swdbMapping, twoWb, await blank('swdb-prow.xlsx'));
  const x = await openXlsx(Buffer.from(await r.blob.arrayBuffer()));
  const row = (name) => 4 + two.bmps.findIndex(b => b.name === name);
  near(readCell(x, 'BMPs', `V${row('BMP-03-SW-DOEE')}`), 893.36);
  near(readCell(x, 'BMPs', `V${row('BMP-04-SW-ACT')}`), 589.36);
  near(readCell(x, 'BMPs', `V${row('BMP-01-BIO-A')}`), 234.375);
});

// ---------- (f) Permeable Pavement dsump / Ksat ----------

function ppParsed(subType, pp, extra = {}) {
  return {
    params: { bmpDesign: {}, ksatByHsg: { A: 4.8, B: 1, C: 0.2, D: 0.06 } },
    cdaProposed: [], cdas: [], sdas: [],
    bmps: [{ name: 'BMP-09-P', sdaId: 'SDA-9', cdaId: 'CDA-9', type: 'Permeable Pavement', subType, pp }],
    ...extra,
  };
}
const cellsOf = (built) => Object.fromEntries(built.fanOut[0].cells.map(c => [c.ref, c.value]));

test('swmp-bmp-calc: PP Underdrained Enhanced writes dsump to C59', () => {
  const cells = cellsOf(swmpMapping.build(ppParsed('Underdrained Enhanced',
    { sa: 500, dReservoir: 1.5, dSump: 0.5, ksat: null })));
  assert.equal(cells.C56, 'Underdrained Enhanced');
  assert.equal(cells.C57, 500);
  assert.equal(cells.C58, 1.5);
  assert.equal(cells.C59, 0.5);
  assert.ok(!('C61' in cells), 'no HSG → Ksat 0 → official Ksat cell untouched');
  assert.ok(!('C60' in cells), 'porosity cell C60 is never written');
});

test('swmp-bmp-calc: PP Standard writes Design Type "Standard", Ap, dp, Ksat (official C65 / C67 compute Sv, Rv)', () => {
  const parsed = ppParsed('Standard', { sa: 1000, dReservoir: 1, dSump: 0, ksat: 0.5 });
  parsed.params.bmpDesign['Permeable Pavement / Standard'] = { nReservoir: 0.4, retMultiplier: '—' };
  const built = swmpMapping.build(parsed);
  const cells = cellsOf(built);
  assert.equal(cells.C56, 'Standard');
  assert.equal(cells.C57, 1000);
  assert.equal(cells.C58, 1);
  assert.equal(cells.C61, 0.5);
  assert.ok(!('C59' in cells), 'no dsump for Standard');
  assert.ok(!built.warnings.some(w => /not in PARAMS/.test(w)));
});

test('swmp-bmp-calc: PP Enhanced does not write dsump', () => {
  const cells = cellsOf(swmpMapping.build(ppParsed('Enhanced',
    { sa: 500, dReservoir: 1.5, dSump: 0.5, ksat: null })));
  assert.ok(!('C59' in cells));
});

test('swmp-bmp-calc: PP typed Ksat is written to the official Ksat cell C61', () => {
  const cells = cellsOf(swmpMapping.build(ppParsed('Enhanced',
    { sa: 500, dReservoir: 1.5, dSump: 0, ksat: 0.5 })));
  assert.equal(cells.C61, 0.5);
  assert.ok(!('C60' in cells));
});

test('swmp-bmp-calc: PP default Ksat (CDA HSG) is written to C61', () => {
  const cells = cellsOf(swmpMapping.build(ppParsed('Enhanced',
    { sa: 500, dReservoir: 1.5, dSump: 0, ksat: null },
    { cdaProposed: [{ cdaId: 'CDA-9', landUse: 'Impervious Vehicular', hsg: 'B', areaIn: 800 }] })));
  assert.equal(cells.C61, 1);
});

test('swmp-bmp-calc: Bioretention typed Ksat is written to C68', () => {
  const parsed = ppParsed('Enhanced', null);
  parsed.bmps = [{ name: 'BMP-09-B', sdaId: 'SDA-9', cdaId: 'CDA-9', type: 'Bioretention', subType: 'Enhanced',
    bio: { saTop: 100, saBot: 80, dTopsoil: 0.25, dMedia: 2, dChoker: 0.25, dGravel: 1,
           dSump: 1, dPond: 0.5, ksat: 0.7 } }];
  const cells = cellsOf(swmpMapping.build(parsed));
  assert.equal(cells.C68, 0.7);
});

test('swmp-bmp-calc: HSG-default Ksat written to C61 / C68 carries a field-verification warning', () => {
  const extra = { cdaProposed: [{ cdaId: 'CDA-9', landUse: 'Impervious Vehicular', hsg: 'B', areaIn: 800 }] };
  const built = swmpMapping.build(ppParsed('Enhanced', { sa: 500, dReservoir: 1.5, dSump: 0, ksat: null }, extra));
  assert.ok(built.warnings.includes(
    'BMP-09-P: Ksat 1 ft/d is the HSG B default, not a field-verified value — replace with the measured Ksat in the official calc.'),
    JSON.stringify(built.warnings));
  const typed = swmpMapping.build(ppParsed('Enhanced', { sa: 500, dReservoir: 1.5, dSump: 0, ksat: 0.5 }, extra));
  assert.ok(!typed.warnings.some(w => /HSG .* default/.test(w)), 'typed Ksat → no warning');
  const bio = ppParsed('Enhanced', null, extra);
  bio.bmps = [{ name: 'BMP-09-B', sdaId: 'SDA-9', cdaId: 'CDA-9', type: 'Bioretention', subType: 'Enhanced',
    bio: { saTop: 100, saBot: 80, dTopsoil: 0.25, dMedia: 2, dChoker: 0.25, dGravel: 1,
           dSump: 1, dPond: 0.5, ksat: null } }];
  const b = swmpMapping.build(bio);
  assert.equal(cellsOf(b).C68, 1);
  assert.ok(b.warnings.includes(
    'BMP-09-B: Ksat 1 ft/d is the HSG B default, not a field-verified value — replace with the measured Ksat in the official calc.'));
});

// ---------- (g) Bioretention gravel / sump split (C63 / C64) ----------

function bioParsed(subType, underdrain, dSump) {
  const p = ppParsed('Enhanced', null);
  p.bmps = [{ name: 'BMP-09-B', sdaId: 'SDA-9', cdaId: 'CDA-9', type: 'Bioretention', subType,
    bio: { saTop: 100, saBot: 80, dTopsoil: 0.25, dMedia: 2, dChoker: 0.25, dGravel: 1.5,
           underdrain, dSump, dPond: 0.5, ksat: 0.7 } }];
  return p;
}
const officialC67 = (c) => c.C59 * (c.C61 * 0.25 + (c.C63 + c.C64) * 0.4) + (c.C58 + c.C59) / 2 * c.C66;

test('swmp-bmp-calc: Bio Enhanced w/ Underdrain + underdrain Y splits gravel into C63 / C64', () => {
  const c = cellsOf(swmpMapping.build(bioParsed('Enhanced w/ Underdrain', 'Y', 0.5)));
  near(c.C63, 1.25, 1e-9);   // 0.25 + 1.5 − 0.5
  near(c.C64, 0.5, 1e-9);
  near(officialC67(c), 80 * (2.25 * 0.25 + 1.75 * 0.4) + 90 * 0.5);
});

for (const [sub, ud] of [['Standard', 'N'], ['Enhanced', 'N'], ['Enhanced w/ Underdrain', 'N'],
                         ['Enhanced', 'Y'], ['Standard', null]]) {
  test(`swmp-bmp-calc: Bio ${sub} / underdrain ${ud} writes C63 = choker + gravel, C64 = 0; C67 unchanged`, () => {
    const c = cellsOf(swmpMapping.build(bioParsed(sub, ud, ud === 'Y' ? 0.5 : 1.5)));
    near(c.C63, 1.75, 1e-9);
    assert.equal(c.C64, 0);
    near(officialC67(c), 80 * (2.25 * 0.25 + 1.75 * 0.4) + 90 * 0.5);
  });
}
