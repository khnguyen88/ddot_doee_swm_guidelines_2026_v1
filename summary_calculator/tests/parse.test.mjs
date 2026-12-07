import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

// SheetJS loaded via dynamic import of the vendored CJS bundle.
const __dirname = dirname(fileURLToPath(import.meta.url));
const sheetjsPath = join(__dirname, '..', 'lib', 'sheetjs-bundle.js');
const sheetjsSrc = await readFile(sheetjsPath, 'utf8');
// Evaluate SheetJS in this scope so `XLSX` becomes available.
const XLSX = new Function(sheetjsSrc + '; return XLSX;')();

import { parseWorkbook, optionalSheet, parseTcPath } from '../src/parse.mjs';

const fixtureBytes = await readFile(
  join(__dirname, 'fixtures', 'minnesota-ave.xlsx'),
);
const wb = XLSX.read(new Uint8Array(fixtureBytes), { type: 'array' });

test('parse: project info', () => {
  const result = parseWorkbook(wb);
  assert.equal(result.project.name, 'Minnesota Ave Great Street Test Case');
  assert.equal(result.project.number, 'DTA-ZZZ');
  // Retention target is the DOEE SWRv storm (1.2" for MLD). EISA depth stays 1.7".
  assert.equal(result.project.rainfallRetention, 1.2);
  assert.equal(result.project.rainfallEisa, 1.7);
  // rainfallIn is a compat alias pointing at retention.
  assert.equal(result.project.rainfallIn, 1.2);
  assert.equal(result.project.trigger, 'MLD');
  assert.equal(result.project.totalLod, 222300);
});

test('parse: SDA rows', () => {
  const { sdas } = parseWorkbook(wb);
  assert.ok(sdas.length >= 10, `expected at least 10 SDA rows, got ${sdas.length}`);
  const first = sdas[0];
  assert.equal(first.sdaId, 'SDA-1');
  assert.equal(first.landUse, 'Impervious Vehicular');
  // Minnesota Ave fixture: pre impervious < post impervious (greenfield → paved).
  assert.ok(first.preIn > 0 && first.preIn < first.postIn,
    `expected 0 < preIn < postIn, got pre=${first.preIn} post=${first.postIn}`);
  assert.equal(first.postIn, 6910);
});

test('parse: CDA rows have pre/post land-cover fields', () => {
  const { cdas } = parseWorkbook(wb);
  assert.ok(cdas.length >= 1);
  const first = cdas[0];
  assert.ok(first.cdaId, 'cdaId required');
  assert.ok(first.sdaId, 'sdaId required');
  // Sample doesn't set HSG on CDA rows — field may be null; just assert all numeric fields are numbers.
  assert.equal(typeof first.preIn,  'number');
  assert.equal(typeof first.preOut, 'number');
  assert.equal(typeof first.postIn, 'number');
  assert.equal(typeof first.postOut,'number');
  // Sample now populates Area Within on BOTH Existing and Proposed so Area Match stays "OK".
  assert.ok(first.postIn > 0, 'sample CDA Post Within LOD must be populated');
  assert.equal(first.preIn, first.postIn, 'Existing and Proposed carry the same Area Within for Area Match');
});

test('parse: BMP rows (bio + pp + trees)', () => {
  const { bmps } = parseWorkbook(wb);
  const byName = Object.fromEntries(bmps.map(b => [b.name, b]));

  // Bioretention
  const bio = byName['BMP-02-A'];
  assert.equal(bio.type, 'Bioretention');
  assert.equal(bio.subType, 'Enhanced');
  assert.equal(bio.bio.saBot, 210);
  assert.equal(bio.bio.dMedia, 2.0);

  // Permeable Pavement
  const pp = byName['BMP-02-B'];
  assert.equal(pp.type, 'Permeable Pavement');
  assert.equal(pp.pp.sa, 150);
  assert.equal(pp.pp.dReservoir, 1.0);

  // Trees
  const trees = byName['BMP-05-T'];
  assert.equal(trees.type, 'Planted Trees');
  assert.equal(trees.trees.plantedLarge, 8);
  assert.equal(trees.trees.preservedLarge, 2);
});

test('parse: PARAMS lookup tables', () => {
  const { params } = parseWorkbook(wb);
  assert.equal(params.rv['Impervious Vehicular'], 0.95);
  assert.equal(params.rv['Natural (Woods)'], 0.00);
  assert.equal(params.cn['Compacted (Open Space)'].D, 80);
  assert.equal(params.detention.p2In, 3.14);
  assert.equal(params.detention.p15In, 5.23);
  assert.equal(params.detentionCn.Impervious, 98);
  assert.equal(params.bmpDesign['Bioretention / Enhanced'].retMultiplier, 1.0);
  assert.equal(params.treeCredits['T-1 Large'], 10);
  // Horton table (PARAMS rows 22-24, HSG B/C columns)
  assert.equal(params.horton.B.fMax, 5);
  assert.equal(params.horton.B.fMin, 0.3);
  assert.equal(params.horton.B.k, 2);
  assert.equal(params.horton.C.fMax, 3);
  assert.equal(params.horton.C.fMin, 0.1);
  assert.equal(params.horton.C.k, 3.5);
});

test('parse: SDA loop does not read SUMIFS summary rows', () => {
  // The workbook SDA sheet has a summary block starting at row 56 whose
  // first value column also contains strings like "SDA-1". Verify the parser
  // stops at DATA_LAST_ROW=53 so these can never be mistaken for data rows.
  const { sdas } = parseWorkbook(wb);
  for (const r of sdas) {
    // Every parsed SDA row must have come from an input row — assert that
    // none has a landUse of null/undefined/empty, which would be the case
    // if the parser had read a summary header row.
    assert.ok(r.landUse, `parsed SDA row has no landUse: ${JSON.stringify(r)}`);
  }
});

test('parse: throws on missing sheet', () => {
  const bogus = { SheetNames: ['PROJECT'], Sheets: { PROJECT: {} } };
  assert.throws(() => parseWorkbook(bogus), /Missing sheet: SDA/);
});

test('parse: Bio BMPs populate bmp.bio with new optional geometry fields', () => {
  const { bmps } = parseWorkbook(wb);
  const bio = bmps.find(b => b.type === 'Bioretention');
  assert.ok(bio, 'at least one Bioretention BMP expected');
  assert.ok(bio.bio, 'bmp.bio sub-object present');
  // New optional fields: null when blank, number when provided.
  assert.equal(typeof bio.bio.saPondTop,    'number', 'saPondTop populated for Minnesota Ave Bio BMPs');
  assert.equal(typeof bio.bio.topElev,      'number');
  assert.equal(typeof bio.bio.overflowElev, 'number');
  assert.equal(typeof bio.bio.sidewalkElev, 'number');
  assert.equal(typeof bio.bio.curbCutElev,  'number');
});

test('parse: Dry Swale BMPs populate bmp.swale (NOT bmp.bio)', () => {
  const { bmps } = parseWorkbook(wb);
  const swale = bmps.find(b => b.type === 'Dry Swale');
  assert.ok(swale, 'at least one Dry Swale BMP expected (Minnesota Ave has BMP-05-S)');
  assert.ok(swale.swale, 'bmp.swale sub-object present');
  assert.ok(!swale.bio,  'bmp.bio must NOT be set for Dry Swale (regression guard)');
  assert.equal(swale.swale.length,          100);
  assert.equal(swale.swale.bottomWidth,     4);
  assert.equal(swale.swale.invUs,           100);
  assert.equal(swale.swale.invDs,           98);
  assert.equal(swale.swale.topUs,           102);
  assert.equal(swale.swale.topDs,           100);
  assert.equal(swale.swale.checkDamHeight,  1);
  assert.equal(swale.swale.checkDamSpacing, 50);
});

test('optionalSheet: returns the sheet when present', () => {
  const fakeWb = { SheetNames: ['FOO'], Sheets: { FOO: { '!ref': 'A1:A1' } } };
  assert.equal(optionalSheet(fakeWb, 'FOO'), fakeWb.Sheets.FOO);
});

test('optionalSheet: returns null when missing (does not throw)', () => {
  const fakeWb = { SheetNames: ['FOO'], Sheets: { FOO: {} } };
  assert.equal(optionalSheet(fakeWb, 'MISSING'), null);
});

test('optionalSheet: null when SheetNames lists a name but Sheets lacks it', () => {
  const fakeWb = { SheetNames: ['FOO'], Sheets: {} };
  assert.equal(optionalSheet(fakeWb, 'FOO'), null);
});

const tcFixtureBytes = await readFile(
  join(__dirname, 'fixtures', 'tc-path-sample.xlsx'),
);
const tcWb = XLSX.read(new Uint8Array(tcFixtureBytes), { type: 'array' });

test('parseTcPath: reads paths, maps segment fields, tolerates a blank gap row', () => {
  const sheet = optionalSheet(tcWb, 'TC_PATH');
  assert.ok(sheet);
  const paths = parseTcPath(sheet);
  assert.equal(paths.length, 4);
  assert.equal(paths[0].pathId, 'SDA-1');
  assert.equal(paths[0].segments.length, 3);
  assert.deepEqual(paths[0].segments[0],
    { type: 'sheet', length: 100, slope: 0.01, n: 0.15, P2: 3.1 });
  assert.deepEqual(paths[0].segments[1],
    { type: 'shallow', length: 500, slope: 0.02, surface: 'paved' });
  assert.deepEqual(paths[0].segments[2],
    { type: 'channel', length: 1000, velocity: 3 });
  assert.equal(paths[1].tcDirectMin, 12.5);
  assert.equal(paths[2].segments.length, 1);
  assert.equal(paths[3].pathId, 'SDA-4');
});

test('parseTcPath: absent sheet returns empty array', () => {
  assert.deepEqual(parseTcPath(null), []);
});

const tr55Bytes = await readFile(
  join(__dirname, 'fixtures', 'params-tr55-sample.xlsx'),
);

test('parse: params.tr55 reads the 6 Appendix F coefficient rows', () => {
  const pWb = XLSX.read(new Uint8Array(tr55Bytes), { type:'array' });
  const { params } = parseWorkbook(pWb);
  assert.equal(params.tr55.length, 6);
  assert.deepEqual(params.tr55[0], [0.10, 2.55323, -0.61512, -0.16403]);
  assert.equal(params.tr55[5][3], -0.01259);
  assert.equal(params.detention.p2In, 3.14);
});

// ---------------------------------------------------------------------------
// 81-column BMP layout (row 4 = labels, row 5 = USER/AUTO tags, data row 6).
// Fields are read by header label, not by fixed column position. The repo-root
// samples are written by openpyxl and carry no cached formula values, so only
// USER-input columns are asserted here.
// ---------------------------------------------------------------------------
async function loadRootSample(name) {
  const bytes = await readFile(join(__dirname, '..', '..', name));
  return XLSX.read(new Uint8Array(bytes), { type: 'array' });
}

test('parse (81-col): TwoMethods bioretention reads by header label', async () => {
  const twb = await loadRootSample('SW_Required_Provided_DOEE_EISA438_SAMPLE_TwoMethods.xlsx');
  const { bmps } = parseWorkbook(twb);
  const b = bmps.find(x => x.name === 'BMP-01-BIO-A');
  assert.ok(b && b.bio, 'BMP-01-BIO-A bio sub-object');
  assert.equal(b.bio.saTop, 150);
  assert.equal(b.bio.saBot, 150, 'blank SA bot defaults to SA top');
  assert.equal(b.bio.dTopsoil, 0.25);
  assert.equal(b.bio.dMedia, 2);
  assert.equal(b.bio.dChoker, 0.25);
  assert.equal(b.bio.dGravel, 1);
  assert.equal(b.bio.dPond, 0.5);
  assert.equal(b.bio.underdrain, 'N');
  assert.equal(b.bio.dSump, 1, 'no underdrain: sump depth = full gravel depth');
  assert.equal(b.bio.topElev, 100);
  assert.equal(b.bio.head15, 0.25);
  assert.equal(b.bio.sidewalkElev, 101.25);
  assert.equal(b.bio.curbCutElev, 101);
  assert.equal(b.bio.saPondTop, null);
  assert.equal(b.bio.overflowElev, null);
  assert.equal(b.bio.ksat, null, 'formula Ksat with no cached value reads as null (engine default applies)');
});

test('parse (81-col): TwoMethods dry swales read by header label', async () => {
  const twb = await loadRootSample('SW_Required_Provided_DOEE_EISA438_SAMPLE_TwoMethods.xlsx');
  const { bmps } = parseWorkbook(twb);
  for (const [name, method] of [['BMP-03-SW-DOEE', 'DOEE'], ['BMP-04-SW-ACT', 'Actual']]) {
    const s = bmps.find(x => x.name === name);
    assert.ok(s && s.swale, `${name} swale sub-object`);
    assert.equal(s.swale.saTop, 800);
    assert.equal(s.swale.saBot, 320);
    assert.equal(s.swale.dTopsoil, 0.167);
    assert.equal(s.swale.dMedia, 2);
    assert.equal(s.swale.dChoker, 0.25);
    assert.equal(s.swale.dGravel, 1);
    assert.equal(s.swale.dPond, 1);
    assert.equal(s.swale.length, 80);
    assert.equal(s.swale.bottomWidth, 4);
    assert.equal(s.swale.sideSlope, 3);
    assert.equal(s.swale.topUs, 102);
    assert.equal(s.swale.topDs, 101.2);
    assert.equal(s.swale.invUs, 100);
    assert.equal(s.swale.invDs, 99.2);
    assert.equal(s.swale.topBankUs, null);
    assert.equal(s.swale.checkDamHeight, 1);
    assert.equal(s.swale.checkDamSpacing, 40);
    assert.equal(s.swale.method, method);
  }
});

test('parse (81-col): MinnesotaAve trees, PP and swale 15-yr head read by label', async () => {
  const mwb = await loadRootSample('SW_Required_Provided_DOEE_EISA438_SAMPLE_MinnesotaAve.xlsx');
  const { bmps } = parseWorkbook(mwb);
  const byName = Object.fromEntries(bmps.map(b => [b.name, b]));
  const t = byName['BMP-05-T'];
  assert.equal(t.trees.plantedLarge, 8);
  assert.equal(t.trees.preservedLarge, 2);
  assert.equal(t.trees.plantedSmall, 0);
  const pp = byName['BMP-03-A'];
  assert.equal(pp.pp.sa, 1290);
  assert.equal(pp.pp.dReservoir, 1);
  assert.equal(pp.pp.dSump, 0);
  assert.equal(pp.pp.ksat, null, 'formula Ksat with no cached value reads as null');
  const sw = byName['BMP-05-S'];
  assert.equal(sw.swale.head15, 0.25, 'swale 15-yr head is the occurrence after Swale L_s');
  assert.equal(sw.swale.length, 50);
  assert.equal(sw.swale.checkDamSpacing, 25);
});

test('parse (81-col): PARAMS_Ksat exposed as ksatByHsg', async () => {
  const twb = await loadRootSample('SW_Required_Provided_DOEE_EISA438_SAMPLE_TwoMethods.xlsx');
  const { params } = parseWorkbook(twb);
  assert.deepEqual(params.ksatByHsg, { A: 4.8, B: 1.0, C: 0.2, D: 0.06 });
});

test('parse (81-col): a typed Ksat number (incl. 0 = liner) is an override', async () => {
  const twb = await loadRootSample('SW_Required_Provided_DOEE_EISA438_SAMPLE_TwoMethods.xlsx');
  const sh = twb.Sheets['BMP'];
  sh['AB6'] = { t: 'n', v: 0 };       // BMP-01-BIO-A bio Ksat typed 0 (liner)
  // BMP-02-BIO-B: an Excel-saved formula keeps its cached value; that is
  // still the template default, not an override.
  sh['AB7'] = { t: 'n', v: 0.2, f: 'IFERROR(1,0)' };
  let { bmps } = parseWorkbook(twb);
  assert.equal(bmps[0].bio.ksat, 0);
  assert.equal(bmps[1].bio.ksat, null);
  sh['AB7'] = { t: 'n', v: 0.5 };     // typed 0.5
  ({ bmps } = parseWorkbook(twb));
  assert.equal(bmps[1].bio.ksat, 0.5);
});

test('parse (old schema): new BMP fields get neutral defaults', () => {
  const { bmps } = parseWorkbook(wb);
  const bio = bmps.find(b => b.type === 'Bioretention');
  assert.equal(bio.bio.dTopsoil, 0);
  assert.equal(bio.bio.dChoker, 0);
  assert.equal(bio.bio.dSump, 0);
  assert.equal(bio.bio.ksat, 0);
  const sw = bmps.find(b => b.type === 'Dry Swale');
  assert.equal(sw.swale.method, 'DOEE');
  assert.equal(sw.swale.dTopsoil, 0);
});

// Ksat "AUTO + USER OK" cells: formula (untouched) or absent → null (HSG
// default); an existing blank cell with no formula (the user cleared it) → 0,
// because Excel reads a blank cell as 0 in the Sv formula.
test('parse (81-col): cleared Ksat cell (stub / empty string, no formula) → 0; formula → null', async () => {
  const bytes = await readFile(join(__dirname, '..', '..', 'SW_Required_Provided_DOEE_EISA438_SAMPLE_TwoMethods.xlsx'));
  const twb = XLSX.read(new Uint8Array(bytes), { type: 'array', sheetStubs: true });
  const sh = twb.Sheets['BMP'];
  // Untouched openpyxl formula cell comes through as a stub that keeps .f
  assert.equal(sh['AB6'].t, 'z');
  assert.ok(sh['AB6'].f, 'formula stub keeps .f');
  let { bmps } = parseWorkbook(twb);
  assert.equal(bmps[0].bio.ksat, null, 'formula stub → null (template default)');
  sh['AB6'] = { t: 'z' };                 // cleared in Excel: styled stub, no formula
  sh['AB7'] = { t: 's', v: '' };          // cleared to an empty string
  ({ bmps } = parseWorkbook(twb));
  assert.equal(bmps[0].bio.ksat, 0);
  assert.equal(bmps[1].bio.ksat, 0);
  delete sh['AB7'];                       // absent cell → template default
  ({ bmps } = parseWorkbook(twb));
  assert.equal(bmps[1].bio.ksat, null);
});

test('parse (81-col): sheetStubs read leaves every other field unchanged', async () => {
  const bytes = await readFile(join(__dirname, '..', '..', 'SW_Required_Provided_DOEE_EISA438_SAMPLE_MinnesotaAve.xlsx'));
  const plain = parseWorkbook(XLSX.read(new Uint8Array(bytes), { type: 'array' }));
  const stubs = parseWorkbook(XLSX.read(new Uint8Array(bytes), { type: 'array', sheetStubs: true }));
  assert.deepEqual(stubs, plain);
});

test('all three apps read the user template with sheetStubs: true (cleared Ksat → 0)', async () => {
  for (const app of ['summary_calculator', 'education', 'populator']) {
    const src = await readFile(join(__dirname, '..', '..', app, 'src', 'ui.mjs'), 'utf8');
    const reads = src.match(/XLSX\.read\(bytes, \{[^}]*\}\);\s*\n\s*state\.parsed/g) || [];
    assert.ok(reads.length >= 1, `${app}: template read found`);
    for (const r of reads) assert.ok(r.includes('sheetStubs: true'), `${app}: ${r}`);
  }
});

test('parse: duplicate CDA / SDA rows (same id + land use + HSG) are summed, not overwritten', async () => {
  const bytes = await readFile(join(__dirname, '..', '..', 'SW_Required_Provided_DOEE_EISA438_SAMPLE_TwoMethods.xlsx'));
  const twb = XLSX.read(new Uint8Array(bytes), { type: 'array', sheetStubs: true });
  const dup = (sheetName) => {
    const sh = twb.Sheets[sheetName];
    let last = 4;
    while (sh[`A${last + 1}`] && sh[`A${last + 1}`].v != null && sh[`A${last + 1}`].t !== 'z') last++;
    for (const col of ['A', 'B', 'C', 'D', 'E', 'F']) {
      if (sh[`${col}4`]) sh[`${col}${last + 1}`] = { ...sh[`${col}4`] };
    }
  };
  for (const n of ['CDA_Existing', 'CDA_Proposed', 'SDA_Existing', 'SDA_Proposed']) dup(n);
  const p = parseWorkbook(twb);
  const sum = (rows, key, id, f) => rows.filter(r => r[key] === id).reduce((s, r) => s + (r[f] || 0), 0);
  const cdaId = p.cdaProposed[0].cdaId;
  assert.equal(p.cdaProposed.filter(r => r.cdaId === cdaId && r.landUse === p.cdaProposed[0].landUse
    && r.hsg === p.cdaProposed[0].hsg).length >= 2, true, 'fixture has the duplicate');
  // Area_Summary col D (CDA total post) = SUMIFS over every CDA_Proposed row
  assert.equal(sum(p.cdas, 'cdaId', cdaId, 'postIn'), sum(p.cdaProposed, 'cdaId', cdaId, 'areaIn'));
  assert.equal(sum(p.cdas, 'cdaId', cdaId, 'preIn'), sum(p.cdaExisting, 'cdaId', cdaId, 'areaIn'));
  assert.equal(sum(p.cdas, 'cdaId', cdaId, 'postOut'), sum(p.cdaProposed, 'cdaId', cdaId, 'areaOut'));
  const sdaId = p.sdaProposed[0].sdaId;
  assert.equal(sum(p.sdas, 'sdaId', sdaId, 'postIn'), sum(p.sdaProposed, 'sdaId', sdaId, 'areaIn'));
  assert.equal(sum(p.sdas, 'sdaId', sdaId, 'preIn'), sum(p.sdaExisting, 'sdaId', sdaId, 'areaIn'));
});
