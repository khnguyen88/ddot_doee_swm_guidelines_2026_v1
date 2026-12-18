import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { rvProvidedPerSda, rvProvidedPerBmp, swrvComplianceTableRows, swrvComplianceRows, areaSummaryRollup, peakDischargeRollup } from '../src/aggregate.mjs';
import { parseWorkbook } from '../src/parse.mjs';

// A CDA large enough that the Max BMP Credit never binds: these tests check
// Sv / Rv math. (A BMP with no CDA earns no structural credit, DOEE R = 0.)
const BIG = (cdaId) => [{ cdaId, landUse: 'Impervious Vehicular', postIn: 1e6 }];

const approx = (a, b, tol = 1e-3) =>
  assert.ok(Math.abs(a - b) < tol, `${a} !≈ ${b} (tol ${tol})`);

const params = {
  bmpDesign: {
    'Permeable Pavement / Enhanced': { nReservoir: 0.4, retMultiplier: 1.0 },
    'Bioretention / Enhanced':       { nMedia: 0.4, nGravel: 0.4, retMultiplier: 1.0 },
  },
  treeCredits: { 'T-1 Large': 10, 'T-2 Large': 20 },
};

test('rvProvidedPerSda: PP uses sa*d*n * retMultiplier capped by maxBmpCredit', () => {
  const bmps = [
    { name: 'PP-1', sdaId: 'SDA-1', cdaId: 'CDA-1', type: 'Permeable Pavement',
      subType: 'Enhanced', pp: { sa: 100, dReservoir: 1 } },
  ];
  const cdas = [{ cdaId: 'CDA-1', landUse: 'Impervious Vehicular', postIn: 10000 }]; // cap = 10000*0.95*1.7/12 ≈ 1346
  const result = rvProvidedPerSda(bmps, cdas, params);
  // Sv = 100 * 1 * 0.4 = 40; Rv = 40 * 1 = 40; cap = 1416.67 → not capped
  assert.equal(result['SDA-1'], 40);
});

test('rvProvidedPerSda: PP Rv capped by CDA max credit when oversized', () => {
  const bmps = [
    { name: 'PP-1', sdaId: 'SDA-1', cdaId: 'CDA-1', type: 'Permeable Pavement',
      subType: 'Enhanced', pp: { sa: 10000, dReservoir: 5 } }, // Sv = 20000 cf
  ];
  const cdas = [{ cdaId: 'CDA-1', landUse: 'Impervious Vehicular', postIn: 100 }]; // cap = 100*0.95*1.7/12 ≈ 13.46
  const result = rvProvidedPerSda(bmps, cdas, params);
  const expectedCap = 100 * 0.95 * 1.7 / 12;
  assert.ok(Math.abs(result['SDA-1'] - expectedCap) < 1e-9,
    `expected capped Rv ${expectedCap}, got ${result['SDA-1']}`);
});

test('rvProvidedPerSda: sums multiple BMPs within one SDA', () => {
  const bmps = [
    { name: 'T-1', sdaId: 'SDA-1', type: 'Planted Trees', trees: { plantedLarge: 2 } },
    { name: 'T-2', sdaId: 'SDA-1', type: 'Preserve Trees', trees: { preservedLarge: 3 } },
  ];
  const result = rvProvidedPerSda(bmps, [], params);
  // 2*10 + 3*20 = 80
  assert.equal(result['SDA-1'], 80);
});

test('rvProvidedPerSda: BMP without a CDA entry earns no structural credit (DOEE R = 0)', () => {
  const bmps = [
    // saPondTop=null → vertical fallback; saTop unused in vertical path
    { name: 'B-1', sdaId: 'SDA-1', cdaId: 'CDA-X', type: 'Bioretention', subType: 'Enhanced',
      bio: { saBot: 100, saTop: 100, saPondTop: null, dMedia: 2, dGravel: 0.5, dPond: 0.5 } },
  ];
  // Sv = 100 * (2*0.4 + 0.5*0.4 + 0.5) = 100*1.5 = 150, but R = P + Q = 0
  assert.equal(rvProvidedPerSda(bmps, [], params)['SDA-1'], undefined);
  assert.equal(rvProvidedPerSda(bmps, BIG('CDA-X'), params)['SDA-1'], 150);
});

test('rvProvidedPerSda: empty BMP list returns empty object', () => {
  assert.deepEqual(rvProvidedPerSda([], [], params), {});
});

// ─── rvProvidedPerBmp ────────────────────────────────────────────────────────

test('rvProvidedPerBmp: correct shape, CDA-less Bio 0, capped PP, zero for unsupported', () => {
  const bmps = [
    // Bio with no matching CDA → Sv = 100*(2*0.4 + 0.5*0.4 + 0.5) = 150, Rv = 150*1.0 = 150
    { name: 'B-1', sdaId: 'SDA-1', cdaId: 'CDA-X', type: 'Bioretention', subType: 'Enhanced',
      bio: { saBot: 100, saTop: 100, saPondTop: null, dMedia: 2, dGravel: 0.5, dPond: 0.5 } },
    // PP with matching CDA → Sv = 10000*5*0.4 = 20000, capped at 100*0.95*1.7/12 ≈ 13.46
    { name: 'PP-1', sdaId: 'SDA-1', cdaId: 'CDA-1', type: 'Permeable Pavement', subType: 'Enhanced',
      pp: { sa: 10000, dReservoir: 5 } },
    // Unsupported type → rvCf = 0
    { name: 'GR-1', sdaId: 'SDA-2', cdaId: null, type: 'Green Roof', subType: 'Intensive' },
  ];
  const cdas = [{ cdaId: 'CDA-1', landUse: 'Impervious Vehicular', postIn: 100 }];
  const result = rvProvidedPerBmp(bmps, cdas, params);

  // Correct length
  assert.equal(result.length, 3);

  // Each row has the required shape keys
  for (const row of result) {
    for (const key of ['name', 'type', 'subType', 'sdaId', 'cdaId', 'rvCf']) {
      assert.ok(key in row, `row missing key: ${key}`);
    }
  }

  // Bio row — no CDA: Sv 150 but R = 0, so no structural credit
  assert.equal(result[0].name, 'B-1');
  assert.equal(result[0].svCf, 150);
  assert.equal(result[0].rvCf, 0);

  // PP row — capped at 100*0.95*1.7/12
  const expectedCap = 100 * 0.95 * 1.7 / 12;
  assert.ok(Math.abs(result[1].rvCf - expectedCap) < 1e-9,
    `expected capped PP rvCf ${expectedCap}, got ${result[1].rvCf}`);

  // Unsupported type — rvCf = 0
  assert.equal(result[2].rvCf, 0);
});

// ─── swrvComplianceTableRows ─────────────────────────────────────────────────

test('swrvComplianceTableRows: perRow + siteTotal with pass/fail and %', () => {
  const rows = [
    { sdaId: 'SDA-1', swrvReqCf: 100, rvProvidedCf: 150 },
    { sdaId: 'SDA-2', swrvReqCf: 200, rvProvidedCf: 100 },
  ];
  const { perRow, siteTotal } = swrvComplianceTableRows(rows);
  assert.equal(perRow.length, 2);
  assert.equal(perRow[0].pass, true);
  assert.equal(perRow[1].pass, false);
  assert.equal(siteTotal.swrvReqCf, 300);
  assert.equal(siteTotal.rvProvidedCf, 250);
  assert.equal(siteTotal.pass, false);
  assert.equal(siteTotal.status, '✗ FAIL');
});

test('swrvComplianceTableRows: shortStatus=true returns bare ✓/✗ per row', () => {
  const rows = [{ sdaId: 'SDA-1', swrvReqCf: 100, rvProvidedCf: 150 }];
  const { perRow } = swrvComplianceTableRows(rows, true);
  assert.equal(perRow[0].status, '✓');
});

test('rvProvidedPerSda: Bio pond uses SAavg·d_pond (DOEE Eq 3.5)', () => {
  const bmps = [
    { name: 'B-1', sdaId: 'SDA-1', cdaId: 'CDA-1', type: 'Bioretention', subType: 'Enhanced',
      bio: { saBot: 210, saTop: 294, dMedia: 2.0, dGravel: 0.5, dPond: 0.5 } },
  ];
  const result = rvProvidedPerSda(bmps, BIG('CDA-1'), params);
  // media_gravel = 210 × (2·0.4 + 0.5·0.4) = 210; pond = (210+294)/2 × 0.5 = 126
  assert.equal(result['SDA-1'], 336);
});

test('rvProvidedPerSda: Dry Swale defaults to DOEE ponding', () => {
  const bmps = [
    { name: 'S-1', sdaId: 'SDA-1', cdaId: 'CDA-1', type: 'Dry Swale', subType: '—',
      swale: {
        saTop: 400, saBot: 400, dMedia: 2.0, dGravel: 0.5, dPond: 1.0,
        length: 100, bottomWidth: 4, invUs: 100.0, invDs: 98.0,
        checkDamHeight: 1.0, checkDamSpacing: 50,
      } },
  ];
  const p = { bmpDesign: { 'Dry Swale / —': { nMedia: 0.40, nGravel: 0.40, retMultiplier: 1.0 } },
              treeCredits: {} };
  // media_gravel = 400; DOEE pond = 400 × 1.0 = 400; Sv = 800
  assert.equal(rvProvidedPerSda(bmps, BIG('CDA-1'), p)['SDA-1'], 800);
  // Actual: wedge S=0.02, H/S=50 = X → full triangle 1/(0.04)=25 × 4 × 2 dams = 200
  bmps[0].swale.method = 'Actual';
  assert.equal(rvProvidedPerSda(bmps, BIG('CDA-1'), p)['SDA-1'], 600);
});

test('rvProvidedPerBmp: tree credit is added even on a structural row', () => {
  const bmps = [
    { name: 'B-1', sdaId: 'SDA-1', cdaId: 'CDA-1', type: 'Bioretention', subType: 'Enhanced',
      bio: { saBot: 100, saTop: 100, dMedia: 2, dGravel: 0.5, dPond: 0.5 },
      trees: { plantedLarge: 1 } },
  ];
  assert.equal(rvProvidedPerBmp(bmps, BIG('CDA-1'), params)[0].rvCf, 160);
  // No CDA: the tree credit alone (structural R = 0)
  bmps[0].cdaId = null;
  assert.equal(rvProvidedPerBmp(bmps, [], params)[0].rvCf, 10);
});

test('rvProvidedPerBmp: CDA cap sums the Rv-weighted runoff of every land-cover row', () => {
  const bmps = [
    { name: 'PP-1', sdaId: 'SDA-1', cdaId: 'CDA-1', type: 'Permeable Pavement',
      subType: 'Enhanced', pp: { sa: 1000, dReservoir: 1, ksat: 0 } },
  ];
  const cdas = [
    { cdaId: 'CDA-1', landUse: 'Impervious Vehicular', postIn: 2000 },
    { cdaId: 'CDA-1', landUse: 'BMP', postIn: 1000 },
  ];
  // Sv = 400; cap = 3000 × 0.95 × 1.7/12 = 403.75 → not capped (first row alone would cap at 269.2)
  assert.equal(rvProvidedPerBmp(bmps, cdas, params)[0].rvCf, 400);
  assert.ok(Math.abs(rvProvidedPerBmp(bmps, cdas, params)[0].maxCreditCf - 403.75) < 1e-9);
});

test('rvProvidedPerBmp: natural and compacted cover cap at 0 and 0.25 (official col P)', () => {
  const bmps = [
    { name: 'PP-1', sdaId: 'SDA-1', cdaId: 'CDA-1', type: 'Permeable Pavement',
      subType: 'Enhanced', pp: { sa: 1000, dReservoir: 1, ksat: 0 } },
  ];
  const cdas = [
    { cdaId: 'CDA-1', landUse: 'Impervious Non-Vehicular', postIn: 1000 },
    { cdaId: 'CDA-1', landUse: 'BMP', postIn: 200 },
    { cdaId: 'CDA-1', landUse: 'Compacted (Open Space)', postIn: 400 },
    { cdaId: 'CDA-1', landUse: 'Natural (Woods)', postIn: 400 },
  ];
  // Sv = 400; cap = 1.7/12 × (0.95 × 1200 + 0.25 × 400) = 175.67 → capped (old 2000 × 1.7/12 = 283.3)
  const r = rvProvidedPerBmp(bmps, cdas, params)[0];
  approx(r.maxCreditCf, 175.6667);
  approx(r.rvCf, 175.6667);
});

test('rvProvidedPerBmp: an all-natural CDA caps structural Rv at 0', () => {
  const bmps = [
    { name: 'PP-1', sdaId: 'SDA-1', cdaId: 'CDA-1', type: 'Permeable Pavement',
      subType: 'Enhanced', pp: { sa: 1000, dReservoir: 1, ksat: 0 } },
  ];
  const cdas = [{ cdaId: 'CDA-1', landUse: 'Natural (Woods)', postIn: 5000 }];
  assert.equal(rvProvidedPerBmp(bmps, cdas, params)[0].rvCf, 0);
});

test('rvProvidedPerBmp: tree credit on a BMP row is added after the cap (official col T)', () => {
  const bmps = [
    { name: 'PP-1', sdaId: 'SDA-1', cdaId: 'CDA-1', type: 'Permeable Pavement',
      subType: 'Enhanced', pp: { sa: 1000, dReservoir: 1, ksat: 0 },
      trees: { plantedLarge: 3 } },
  ];
  const cdas = [{ cdaId: 'CDA-1', landUse: 'Impervious Vehicular', postIn: 1000 }];
  // structural 400 capped at 1000 × 0.95 × 1.7/12 = 134.58; + 3 × 10 tree credit uncapped
  const r = rvProvidedPerBmp(bmps, cdas, params)[0];
  approx(r.rvCf, 134.5833 + 30);
  approx(r.rvUncappedCf, 430);
});

test('rvProvidedPerBmp: PP Ksat null → default from CDA HSG; typed 0 is an override', () => {
  const p = { ...params, ksatByHsg: { A: 4.8, B: 1.0, C: 0.2, D: 0.06 } };
  const cdas = [{ cdaId: 'CDA-1', landUse: 'Compacted (Open Space)', hsg: 'B', postIn: 100000 }];
  const mk = (ksat) => [{ name: 'PP-1', sdaId: 'SDA-1', cdaId: 'CDA-1', type: 'Permeable Pavement',
    subType: 'Enhanced', pp: { sa: 1000, dReservoir: 1, dSump: 0, ksat } }];
  approx(rvProvidedPerBmp(mk(null), cdas, p)[0].rvCf, 1000 * (0.4 + 1.0 * 0.083));
  approx(rvProvidedPerBmp(mk(0), cdas, p)[0].rvCf, 400);
});

// ─── Sample workbooks vs REAL-EXCEL recalculated values (authoritative) ─────

const __dirname = dirname(fileURLToPath(import.meta.url));
const XLSX = new Function(
  (await readFile(join(__dirname, '..', 'lib', 'sheetjs-bundle.js'), 'utf8')) + '; return XLSX;')();
async function parseRootSample(name) {
  const bytes = await readFile(join(__dirname, '..', '..', name));
  return parseWorkbook(XLSX.read(new Uint8Array(bytes), { type: 'array' }));
}

test('Excel parity: TwoMethods per-BMP Sv and Rv applied', async () => {
  const d = await parseRootSample('SW_Required_Provided_DOEE_EISA438_SAMPLE_TwoMethods.xlsx');
  const per = Object.fromEntries(rvProvidedPerBmp(d.bmps, d.cdas, d.params).map(b => [b.name, b]));
  approx(per['BMP-01-BIO-A'].rvCf, 234.375);
  approx(per['BMP-02-BIO-B'].rvCf, 234.375);
  approx(per['BMP-03-SW-DOEE'].svCf, 893.36);
  // Rv 536.016 capped at R = P + Q = 269.1667 + 189.5625 (BIO-A overflow).
  approx(per['BMP-03-SW-DOEE'].rvCf, 458.72917);
  approx(per['BMP-04-SW-ACT'].svCf, 589.36);
  approx(per['BMP-04-SW-ACT'].rvCf, 353.616);
});

test('Excel parity: MinnesotaAve per-BMP Rv applied (col AS) and per-SDA totals', async () => {
  const d = await parseRootSample('SW_Required_Provided_DOEE_EISA438_SAMPLE_MinnesotaAve.xlsx');
  // The four planters are Standard bioretention (HSG D), Rv = 0.6·Sv.
  const expected = [
    ['BMP-02-A', 196.875], ['BMP-02-B', 60], ['BMP-03-A', 516], ['BMP-04-A', 372],
    // BMP-05-A is capped at the Rv-weighted Max BMP Credit
    // (was CDA area × 1.7/12 = 529.8333).
    ['BMP-04-T', 20], ['BMP-05-A', 503.3417], ['BMP-05-S', 115.005], ['BMP-05-T', 120],
    ['BMP-06-A', 210.9375], ['BMP-06-T', 20], ['BMP-07-A', 206.25], ['BMP-07-T', 10],
    ['BMP-08-A', 937.5], ['BMP-08-T', 30], ['BMP-09-T', 30], ['BMP-10-T', 20],
  ];
  const per = rvProvidedPerBmp(d.bmps, d.cdas, d.params);
  assert.deepEqual(per.map(b => b.name), expected.map(e => e[0]), 'sheet order');
  per.forEach((b, i) => approx(b.rvCf, expected[i][1]));
  const sda = rvProvidedPerSda(d.bmps, d.cdas, d.params);
  const expSda = { 'SDA-2': 256.875, 'SDA-3': 516, 'SDA-4': 392, 'SDA-5': 738.3467,
    'SDA-6': 230.9375, 'SDA-7': 216.25, 'SDA-8': 967.5, 'SDA-9': 30, 'SDA-10': 20 };
  assert.deepEqual(Object.keys(sda).sort(), Object.keys(expSda).sort());
  for (const [k, v] of Object.entries(expSda)) approx(sda[k], v);
});

test('Excel parity: Trail per-BMP Max BMP Credit (col AR) and Rv applied (col AS)', async () => {
  const d = await parseRootSample('SW_Required_Provided_DOEE_EISA438_SAMPLE_Trail.xlsx');
  const expected = [
    ['SW-PA-A', 4099.9467, 4099.9467], ['SW-PA-B', 6399.5721, 6399.5721],
    ['SW-PA-C', 13349.0517, 13349.0517], ['SW-BR-B', 802.23, 802.23],
    ['SW-BR-C', 1987.6258, 1987.6258], ['SW-BS-B', 531.25, 335.01],
  ];
  const per = rvProvidedPerBmp(d.bmps, d.cdas, d.params);
  assert.deepEqual(per.map(b => b.name), expected.map(e => e[0]), 'sheet order');
  per.forEach((b, i) => { approx(b.maxCreditCf, expected[i][1]); approx(b.rvCf, expected[i][2]); });
});

// SITE TOTAL row of the compliance table, checked against the values Excel
// shows after recalculating each sample (retention storm 1.2"). Required SWRv
// counts BMP surface as impervious (Rv 0.95, PARAMS_Rv; DOEE SWMG Ch. 2:
// "The surface area of a BMP shall be calculated as part of the impervious
// cover"). MinnesotaAve: (65816 + 1905)·0.95 + 4478·0.25 = 65454.45 → ×1.2/12.
for (const [name, req, prov, status] of [
  ['SW_Required_Provided_DOEE_EISA438_SAMPLE_MinnesotaAve.xlsx', 6545.445, 3367.90917, '✗ FAIL'],
  ['SW_Required_Provided_DOEE_EISA438_SAMPLE_Trail.xlsx',        26025.795, 26973.436, '✓ PASS'],
  ['SW_Required_Provided_DOEE_EISA438_SAMPLE_TwoMethods.xlsx',   1615, 1281.09517, '✗ FAIL'],
]) {
  test(`Excel parity: SITE TOTAL SWRv required / Rv provided — ${name.replace(/.*SAMPLE_|\.xlsx/g, '')}`, async () => {
    const d = await parseRootSample(name);
    const rows = swrvComplianceRows(d.sdas, d.bmps, d.cdas, d.params, d.project.rainfallRetention);
    const { siteTotal } = swrvComplianceTableRows(rows);
    approx(siteTotal.swrvReqCf, req);
    approx(siteTotal.rvProvidedCf, prov);
    assert.equal(siteTotal.status, status);
  });
}

// ─── areaSummaryRollup ───────────────────────────────────────────────────────

test('areaSummaryRollup: splits Pre/Post by land use and flags Area Match', () => {
  const sdaExisting = [
    { sdaId: 'SDA-1', landUse: 'Impervious Vehicular',     areaIn: 1000 },
    { sdaId: 'SDA-1', landUse: 'Impervious Non-Vehicular', areaIn: 500 },
    { sdaId: 'SDA-1', landUse: 'Compacted (Open Space)',   areaIn: 200 },
    { sdaId: 'SDA-1', landUse: 'Natural (Woods)',          areaIn: 100 },
  ];
  const sdaProposed = [
    { sdaId: 'SDA-1', landUse: 'Impervious Vehicular',     areaIn: 1000 },
    { sdaId: 'SDA-1', landUse: 'Impervious Non-Vehicular', areaIn: 500 },
    { sdaId: 'SDA-1', landUse: 'Compacted (Open Space)',   areaIn: 200 },
    { sdaId: 'SDA-1', landUse: 'Natural (Woods)',          areaIn: 100 },
    { sdaId: 'SDA-1', landUse: 'BMP',                      areaIn: 0   },
  ];
  const cdaExisting = [{ cdaId: 'CDA-1', sdaId: 'SDA-1', areaIn: 500 }];
  const cdaProposed = [
    { cdaId: 'CDA-1', sdaId: 'SDA-1', landUse: 'Impervious Vehicular',   areaIn: 300 },
    { cdaId: 'CDA-1', sdaId: 'SDA-1', landUse: 'Compacted (Open Space)', areaIn: 200 },
  ];
  const r = areaSummaryRollup(sdaExisting, sdaProposed, cdaExisting, cdaProposed);
  assert.equal(r.sdaRows.length, 1);
  assert.equal(r.sdaRows[0].preImp, 1500);
  assert.equal(r.sdaRows[0].preTotal, 1800);
  assert.equal(r.sdaRows[0].postTotal, 1800);
  assert.equal(r.sdaRows[0].areaMatch, 'OK');
  approx(r.cdaRows[0].maxBmpCredit, 1.7 / 12 * (0.95 * 300 + 0.25 * 200));
  assert.equal(r.cdaRows[0].areaMatch, 'OK');
});

test('areaSummaryRollup: flags MISMATCH when Pre differs from Post by > 1 SF', () => {
  const sdaExisting = [{ sdaId: 'SDA-2', landUse: 'Impervious Vehicular', areaIn: 1000 }];
  const sdaProposed = [{ sdaId: 'SDA-2', landUse: 'Impervious Vehicular', areaIn: 1100 }];
  const r = areaSummaryRollup(sdaExisting, sdaProposed, [], []);
  assert.equal(r.sdaRows[0].areaMatch, 'MISMATCH');
});

test('areaSummaryRollup: em-dash when Pre or Post missing', () => {
  const r = areaSummaryRollup(
    [{ sdaId: 'SDA-3', landUse: 'Impervious Vehicular', areaIn: 500 }],
    [],
    [], [],
  );
  assert.equal(r.sdaRows[0].areaMatch, '—');
});

test('areaSummaryRollup: numeric ID order (SDA-2 before SDA-10)', () => {
  const e = [
    { sdaId: 'SDA-10', landUse: 'Impervious Vehicular', areaIn: 10 },
    { sdaId: 'SDA-2',  landUse: 'Impervious Vehicular', areaIn: 20 },
    { sdaId: 'SDA-1',  landUse: 'Impervious Vehicular', areaIn: 30 },
  ];
  const r = areaSummaryRollup(e, e, [], []);
  assert.deepEqual(r.sdaRows.map(x => x.sdaId), ['SDA-1', 'SDA-2', 'SDA-10']);
});

test('areaSummaryRollup: ±1 SF tolerance boundary is OK', () => {
  const r = areaSummaryRollup(
    [{ sdaId: 'SDA-1', landUse: 'Impervious Vehicular', areaIn: 1000 }],
    [{ sdaId: 'SDA-1', landUse: 'Impervious Vehicular', areaIn: 1001 }],
    [], [],
  );
  assert.equal(r.sdaRows[0].areaMatch, 'OK');
});

test('areaSummaryRollup: BMP area counts only toward Post total', () => {
  const e = [{ sdaId: 'SDA-1', landUse: 'Impervious Vehicular', areaIn: 1000 }];
  const p = [
    { sdaId: 'SDA-1', landUse: 'Impervious Vehicular', areaIn: 800 },
    { sdaId: 'SDA-1', landUse: 'BMP', areaIn: 200 },
  ];
  const r = areaSummaryRollup(e, p, [], []);
  assert.equal(r.sdaRows[0].preTotal, 1000);
  assert.equal(r.sdaRows[0].postBmp, 200);
  assert.equal(r.sdaRows[0].postTotal, 1000);
});

test('areaSummaryRollup: fills swrvReq from the optional swrvBySda map', () => {
  const e = [{ sdaId: 'SDA-1', landUse: 'Impervious Vehicular', areaIn: 1000 }];
  const r = areaSummaryRollup(e, e, [], [], { 'SDA-1': 180 });
  assert.equal(r.sdaRows[0].swrvReq, 180);
});

// ─── peakDischargeRollup ─────────────────────────────────────────────────────

const FULL_TR55 = [
  [0.10,2.55323,-0.61512,-0.16403],[0.30,2.46532,-0.62257,-0.11657],
  [0.35,2.41896,-0.61594,-0.08820],[0.40,2.36409,-0.59857,-0.05621],
  [0.45,2.29238,-0.57005,-0.02281],[0.50,2.20282,-0.51599,-0.01259],
];
const peakExisting = [{ sdaId:'SDA-1', landUse:'Natural (Woods)', areaIn:43560, areaOut:0 }];
const peakProposed = [
  { sdaId:'SDA-1', landUse:'Impervious Vehicular', areaIn:21780, areaOut:0 },
  { sdaId:'SDA-1', landUse:'Compacted (Open Space)', areaIn:21780, areaOut:0 },
];
const peakTcPaths = [{ pathId:'SDA-1', tcDirectMin:30, segments:[] }];
const peakParams = {
  detention: { p2In:3.14, p15In:5.23 },
  detentionCn: { Natural:70, Compacted:74, Impervious:98, BMP:98 },
  tr55: FULL_TR55,
};
test('peakDischargeRollup: per-SDA CN, qu, Q, Qp for 2yr and 15yr', () => {
  const [r] = peakDischargeRollup(peakExisting, peakProposed, peakTcPaths, peakParams);
  assert.equal(r.areaId, 'SDA-1');
  assert.equal(r.areaSf, 43560);
  assert.ok(Math.abs(r.areaMi2 - 0.0015625) < 1e-9);
  assert.ok(Math.abs(r.tcHr - 0.5) < 1e-9);
  assert.ok(Math.abs(r.cnPre - 70) < 1e-9);
  assert.ok(Math.abs(r.cnPost - 86) < 1e-9);
  // Hand-computed from the Excel formulas (tolerance 0.01):
  assert.ok(Math.abs(r.iaOverP2yrPre  - 0.27298) < 1e-4, `iaP2pre=${r.iaOverP2yrPre}`);
  assert.ok(Math.abs(r.qu2yrPre       - 449.949) < 0.01, `qu2pre=${r.qu2yrPre}`);
  assert.ok(Math.abs(r.qPre2yr        - 0.79339) < 1e-4, `Q2pre=${r.qPre2yr}`);
  assert.ok(Math.abs(r.qpPre2yr       - 0.55779) < 1e-4, `Qp2pre=${r.qpPre2yr}`);
  assert.ok(Math.abs(r.qu2yrPost      - 527.272) < 0.01, `qu2post=${r.qu2yrPost}`);
  assert.ok(Math.abs(r.qPost2yr       - 1.78306) < 1e-4, `Q2post=${r.qPost2yr}`);
  assert.ok(Math.abs(r.qpPost2yr      - 1.46900) < 1e-4, `Qp2post=${r.qpPost2yr}`);
  assert.ok(Math.abs(r.qu15yrPre      - 498.360) < 0.01, `qu15pre=${r.qu15yrPre}`);
  assert.ok(Math.abs(r.qpPre15yr      - 1.71968) < 1e-4, `Qp15pre=${r.qpPre15yr}`);
  assert.ok(Math.abs(r.qu15yrPost     - 529.097) < 0.01, `qu15post=${r.qu15yrPost}`);
  assert.ok(Math.abs(r.qpPost15yr     - 3.04413) < 1e-4, `Qp15post=${r.qpPost15yr}`);
});

test('peakDischargeRollup: no TC_PATH row falls back to 0.1 hr', () => {
  const [r] = peakDischargeRollup(peakExisting, peakProposed, [], peakParams);
  assert.equal(r.tcHr, 0.1);
});

test('peakDischargeRollup: missing Existing rows model a zero baseline', () => {
  // No existing-condition rows for SDA-1 → pre areas are all zero → composite
  // CN 0 → zero pre run-off (Q) and zero pre Qp. This treats a missing existing
  // condition as a zero-runoff baseline.
  const [r] = peakDischargeRollup([], peakProposed, peakTcPaths, peakParams);
  assert.equal(r.cnPre, 0);
  assert.equal(r.qPre2yr, 0);
  assert.equal(r.qpPre2yr, 0);
});

test('peakDischargeRollup: existing-only SDA included, IDs ordered numerically', () => {
  const existing = [{ sdaId: 'SDA-2', landUse: 'Natural (Woods)', areaIn: 43560 }];
  const proposed = [{ sdaId: 'SDA-10', landUse: 'Impervious Vehicular', areaIn: 21780 }];
  const rows = peakDischargeRollup(existing, proposed, [], peakParams);
  assert.deepEqual(rows.map(r => r.areaId), ['SDA-2', 'SDA-10']);
});

test('peakDischargeRollup: fewer than 2 TR-55 bins → null qu/Qp, row still returned', () => {
  const params = { ...peakParams, tr55: [FULL_TR55[0]] };
  const rows = peakDischargeRollup(peakExisting, peakProposed, peakTcPaths, params);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].qu2yrPre, null);
  assert.equal(rows[0].qpPre2yr, null);
});

test('peakDischargeRollup: CDA grouping with idKey="cdaId" and sdaId join', () => {
  const exCda = [{ cdaId:'CDA-1', sdaId:'SDA-1', landUse:'Natural (Woods)', areaIn:21780, areaOut:0 }];
  const prCda = [{ cdaId:'CDA-1', sdaId:'SDA-1', landUse:'Impervious Vehicular', areaIn:21780 }];
  const tc = [{ pathId:'CDA-1', tcDirectMin:18, segments:[] }];
  const [r] = peakDischargeRollup(exCda, prCda, tc, peakParams, 'cdaId');
  assert.equal(r.areaId, 'CDA-1');
  assert.equal(r.sdaId, 'SDA-1');
  assert.equal(r.areaSf, 21780);
  assert.ok(Math.abs(r.areaMi2 - 0.00078125) < 1e-12);
  assert.ok(Math.abs(r.tcHr - 0.3) < 1e-9);
  assert.ok(Math.abs(r.cnPre - 70) < 1e-9);
  assert.ok(Math.abs(r.cnPost - 98) < 1e-9);
  // Hand-computed from the Excel formulas (Tc=0.3 hr, P2=3.14, P15=5.23):
  assert.ok(Math.abs(r.qu2yrPre   - 586.918) < 0.01, `qu2pre=${r.qu2yrPre}`);
  assert.ok(Math.abs(r.qpPre2yr   - 0.363792) < 1e-4, `Qp2pre=${r.qpPre2yr}`);
  assert.ok(Math.abs(r.qu2yrPost  - 676.110) < 0.01, `qu2post=${r.qu2yrPost}`);
  assert.ok(Math.abs(r.qpPost2yr  - 1.535883) < 1e-4, `Qp2post=${r.qpPost2yr}`);
  assert.ok(Math.abs(r.qu15yrPre  - 641.688) < 0.01, `qu15pre=${r.qu15yrPre}`);
  assert.ok(Math.abs(r.qpPre15yr  - 1.107129) < 1e-4, `Qp15pre=${r.qpPre15yr}`);
  assert.ok(Math.abs(r.qu15yrPost - 676.110) < 0.01, `qu15post=${r.qu15yrPost}`);
  assert.ok(Math.abs(r.qpPost15yr - 2.637262) < 1e-4, `Qp15post=${r.qpPost15yr}`);
});

test('peakDischargeRollup: existing-only CDA uses the SDA join from existing rows', () => {
  // CDA-1 exists only in the Existing rows — no Proposed rows at all.
  const exCda = [{ cdaId:'CDA-1', sdaId:'SDA-1', landUse:'Natural (Woods)', areaIn:21780, areaOut:0 }];
  const prCda = [];
  const tc = [{ pathId:'CDA-1', tcDirectMin:18, segments:[] }];
  const rows = peakDischargeRollup(exCda, prCda, tc, peakParams, 'cdaId');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].areaId, 'CDA-1');
  assert.equal(rows[0].sdaId, 'SDA-1');
  assert.equal(rows[0].cnPre, 70);
});

test('peakDischargeRollup: two CDAs sharing one parent SDA both report that sdaId', () => {
  const exCda = [
    { cdaId:'CDA-1', sdaId:'SDA-1', landUse:'Natural (Woods)', areaIn:10890, areaOut:0 },
    { cdaId:'CDA-2', sdaId:'SDA-1', landUse:'Natural (Woods)', areaIn:10890, areaOut:0 },
  ];
  const prCda = [
    { cdaId:'CDA-1', sdaId:'SDA-1', landUse:'Impervious Vehicular', areaIn:10890 },
    { cdaId:'CDA-2', sdaId:'SDA-1', landUse:'Impervious Vehicular', areaIn:10890 },
  ];
  const tc = [
    { pathId:'CDA-1', tcDirectMin:18, segments:[] },
    { pathId:'CDA-2', tcDirectMin:18, segments:[] },
  ];
  const rows = peakDischargeRollup(exCda, prCda, tc, peakParams, 'cdaId');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].areaId, 'CDA-1');
  assert.equal(rows[1].areaId, 'CDA-2');
  assert.equal(rows[0].sdaId, 'SDA-1');
  assert.equal(rows[1].sdaId, 'SDA-1');
});

test('peakDischargeRollup: SDA rollup sets sdaId equal to areaId', () => {
  const [r] = peakDischargeRollup(peakExisting, peakProposed, peakTcPaths, peakParams);
  assert.equal(r.areaId, 'SDA-1');
  assert.equal(r.sdaId, r.areaId);
});

// ─── 2020 DOEE CDA-level detention (BMP-adjusted) ──────────────────────────

import { detentionBmpRollup } from '../src/aggregate.mjs';

const dParams = {
  detentionCn: { Natural: 70, Compacted: 74, Impervious: 98, BMP: 98 },
  detention: { p2In: 3.14, p15In: 5.23, p100In: 7.0 },
  bmpDesign: { 'Permeable Pavement / Porous Asphalt': { nReservoir: 0.4, retMultiplier: 1.0 } },
  treeCredits: {},
};
const dCdaExisting = [
  { cdaId: 'CDA-1', sdaId: 'SDA-1', landUse: 'Natural (Woods)', hsg: 'C', areaIn: 10000, areaOut: 0 },
];
const dCdaProposed = [
  { cdaId: 'CDA-1', sdaId: 'SDA-1', landUse: 'Impervious Vehicular', hsg: 'C', areaIn: 5000, areaOut: 0 },
  { cdaId: 'CDA-1', sdaId: 'SDA-1', landUse: 'Natural (Woods)', hsg: 'C', areaIn: 5000, areaOut: 0 },
];
const dBmps = [
  { name: 'PP-1', cdaId: 'CDA-1', sdaId: 'SDA-1', type: 'Permeable Pavement',
    subType: 'Porous Asphalt', pp: { sa: 2000, dReservoir: 0.5 } },
];

test('detentionBmpRollup: per-CDA storm blocks mirror the builder formulas', () => {
  const rows = detentionBmpRollup(dCdaExisting, dCdaProposed, dBmps, dParams);
  assert.equal(rows.length, 1);
  const r = rows[0];
  assert.equal(r.cdaId, 'CDA-1');
  assert.equal(r.sdaId, 'SDA-1');
  assert.equal(r.bmpName, 'PP-1');
  assert.equal(r.cnPre, 70);
  assert.equal(r.cnPost, 84);
  assert.equal(r.daSf, 10000);
  assert.equal(r.bmpSvCf, 400);           // 2000 · 0.5 · 0.4
  assert.deepEqual(r.storms.map(s => s.label), ['2-yr', '15-yr', '100-yr']);

  const [p2, p15, p100] = r.storms;
  assert.ok(Math.abs(p2.qPreIn  - 0.7934) < 1e-3, `qPre2=${p2.qPreIn}`);
  assert.ok(Math.abs(p2.qPostIn - 1.6322) < 1e-3, `qPost2=${p2.qPostIn}`);
  assert.ok(Math.abs(p2.adjQIn  - 1.1522) < 1e-3, `adjQ2=${p2.adjQIn}`);
  assert.ok(Math.abs(p2.adjCn   - 76.7)   < 0.2,  `adjCn2=${p2.adjCn}`);
  assert.equal(p2.detRequired, 'Yes');
  assert.equal(p15.detRequired, 'Yes');
  assert.equal(p100.detRequired, '—');
});

test('detentionBmpRollup: BMP Sv sums every BMP assigned to the same CDA', () => {
  // Two Permeable Pavement BMPs on CDA-1: 2000·0.5·0.4 = 400 cf and
  // 1000·0.5·0.4 = 200 cf. The rollup must sum them (600), not take the first.
  const bmps = [
    { name: 'PP-1', cdaId: 'CDA-1', sdaId: 'SDA-1', type: 'Permeable Pavement',
      subType: 'Porous Asphalt', pp: { sa: 2000, dReservoir: 0.5 } },
    { name: 'PP-2', cdaId: 'CDA-1', sdaId: 'SDA-1', type: 'Permeable Pavement',
      subType: 'Porous Asphalt', pp: { sa: 1000, dReservoir: 0.5 } },
  ];
  const [r] = detentionBmpRollup(dCdaExisting, dCdaProposed, bmps, dParams);
  assert.equal(r.cdaId, 'CDA-1');
  // BMP name shows the first BMP assigned to the CDA.
  assert.equal(r.bmpName, 'PP-1');
  assert.ok(Math.abs(r.bmpSvCf - 600) < 1e-6, `bmpSvCf=${r.bmpSvCf}`);
});

test('detentionBmpRollup: tree BMPs add no Sv, so Adj Q equals Post Q', () => {
  const ex = [{ cdaId: 'CDA-2', sdaId: 'SDA-1', landUse: 'Natural (Woods)', hsg: 'C', areaIn: 5000 }];
  const pr = [{ cdaId: 'CDA-2', sdaId: 'SDA-1', landUse: 'Impervious Vehicular', hsg: 'C', areaIn: 5000 }];
  const bmps = [{
    name: 'Trees-1', cdaId: 'CDA-2', sdaId: 'SDA-1', type: 'Planted Trees',
    trees: { plantedLarge: 3 },   // 3 large planted trees
  }];
  const [r] = detentionBmpRollup(ex, pr, bmps, dParams);
  assert.equal(r.bmpSvCf, 0);
  for (const s of r.storms) {
    assert.ok(Math.abs(s.adjQIn - s.qPostIn) < 1e-12, `${s.label}: adjQ=${s.adjQIn} postQ=${s.qPostIn}`);
  }
});

// ─── Unmatched Type / Sub-Type (template _ifs_bmp_param → "", Sv = Rv = 0) ──

test('rvProvidedPerBmp: Type/Sub-Type not in PARAMS → Sv 0, Rv 0, warning (no default design)', () => {
  const p = { bmpDesign: {
    'Permeable Pavement / Enhanced': { nReservoir: 0.4, retMultiplier: 1 },
    'Dry Swale / —': { nMedia: 0.25, nGravel: 0.4, retMultiplier: 0.6 },
    'Wet Swale / —': { retMultiplier: 0.1 },
  }, treeCredits: { 'T-1 Large': 10 } };
  const swale = { saTop: 800, saBot: 320, dTopsoil: 0.167, dMedia: 2, dChoker: 0.25, dGravel: 1, dPond: 1,
    length: 80, bottomWidth: 4, invUs: 100, invDs: 99.2, checkDamHeight: 1, checkDamSpacing: 40 };
  const bmps = [
    { name: 'PP-X', sdaId: 'SDA-1', cdaId: null, type: 'Permeable Pavement', subType: 'Standard',
      pp: { sa: 1000, dReservoir: 1, dSump: 0, ksat: 0.5 } },
    { name: 'BIO-X', sdaId: 'SDA-1', cdaId: null, type: 'Bioretention', subType: 'Enhanced',
      bio: { saTop: 100, saBot: 100, dMedia: 2, dGravel: 1, dPond: 0.5 } },
    { name: 'SW-DOEE', sdaId: 'SDA-1', cdaId: null, type: 'Dry Swale', subType: null,
      swale: { ...swale, method: 'DOEE' } },
    { name: 'SW-ACT', sdaId: 'SDA-1', cdaId: null, type: 'Dry Swale', subType: '',
      swale: { ...swale, method: 'Actual' } },
    { name: 'WS-X', sdaId: 'SDA-1', cdaId: null, type: 'Wet Swale', subType: null,
      wetSwale: { poolVol: 300, edVol: 200 } },
    { name: 'BIO-T', sdaId: 'SDA-1', cdaId: null, type: 'Bioretention', subType: 'Foo',
      bio: { saTop: 100, saBot: 100, dMedia: 2, dGravel: 1, dPond: 0.5 },
      trees: { plantedSmall: 0, plantedLarge: 2, preservedSmall: 0, preservedLarge: 0, preservedSpecial: 0, preservedHeritage: 0 } },
  ];
  const out = Object.fromEntries(rvProvidedPerBmp(bmps, [], p).map(r => [r.name, r]));
  for (const n of ['PP-X', 'BIO-X', 'SW-DOEE', 'SW-ACT']) {
    assert.equal(out[n].svCf, 0, `${n} Sv`);
    assert.equal(out[n].rvCf, 0, `${n} Rv`);
  }
  // Wet Swale: template AG = pool + ED regardless of PARAMS; AQ = AO·N("") = 0
  assert.equal(out['WS-X'].svCf, 500);
  assert.equal(out['WS-X'].rvCf, 0);
  // Tree credit on the row is kept (AQ adds IFERROR(AN,0) separately)
  assert.equal(out['BIO-T'].rvCf, 20);
  assert.equal(out['PP-X'].warning,
    "PP-X: Type/Sub-Type 'Permeable Pavement / Standard' not in PARAMS — no credit");
  assert.equal(out['SW-DOEE'].warning,
    "SW-DOEE: Type/Sub-Type 'Dry Swale / ' not in PARAMS — no credit");
  assert.equal(rvProvidedPerSda(bmps, [], p)['SDA-1'], 20);
});

test('bmpParamWarning: matched rows and tree rows carry no warning', async () => {
  const { bmpParamWarning } = await import('../src/aggregate.mjs');
  assert.equal(bmpParamWarning({ name: 'A', type: 'Permeable Pavement', subType: 'Enhanced' }, params), null);
  assert.equal(bmpParamWarning({ name: 'T', type: 'Planted Trees', subType: null }, params), null);
});

import { bmpKsat, eisaBmpCredits } from '../src/aggregate.mjs';

test('bmpKsat: typed value wins, else the HSG default (template PP col I / Bio col AB)', () => {
  const params = { ksatByHsg: { A: 4.8, B: 1.0, C: 0.2, D: 0.06 } };
  const cdas = [{ cdaId: 'C1', landUse: 'Natural', hsg: 'C', postIn: 100 }];
  assert.equal(bmpKsat({ type: 'Bioretention', subType: 'Enhanced', cdaId: 'C1', bio: { ksat: 1.5 } }, cdas, params), 1.5);
  assert.equal(bmpKsat({ type: 'Bioretention', subType: 'Enhanced', cdaId: 'C1', bio: { ksat: null } }, cdas, params), 0.2);
  assert.equal(bmpKsat({ type: 'Dry Swale', subType: 'Dry Swale', cdaId: 'C1', swale: {} }, cdas, params), null);
});

test('eisaBmpCredits: underdrain rows credit Y·Z·SA_bot (AT), others Rv applied (AS)', () => {
  const params = { bmpDesign: {
    'Bioretention / Enhanced w/ Underdrain': { nMedia: 0.25, nGravel: 0.4, retMultiplier: 1 },
    'Bioretention / Enhanced': { nMedia: 0.25, nGravel: 0.4, retMultiplier: 1 } },
    treeCredits: {}, rv: {}, ksatByHsg: {} };
  const bmps = [
    { name: 'U', type: 'Bioretention', subType: 'Enhanced w/ Underdrain', cdaId: 'CU',
      bio: { saTop: 100, saBot: 80, dMedia: 2, dGravel: 1, underdrain: 'Y', dSump: 0.5, dPond: 0.5, ksat: 1 } },
    { name: 'N', type: 'Bioretention', subType: 'Enhanced', cdaId: 'CN',
      bio: { saTop: 100, saBot: 100, dMedia: 2, dGravel: 1, underdrain: 'N', dSump: 1, dPond: 0.5, ksat: 1 } },
  ];
  const [u, n] = eisaBmpCredits(bmps, [...BIG('CU'), ...BIG('CN')], params);
  assert.equal(u.rvReservoirCf, 0.5 * 0.4 * 80);
  assert.equal(u.creditCf, u.rvReservoirCf);
  assert.equal(n.creditCf, n.rvAppliedCf);
  assert.ok(n.rvAppliedCf > 0);
});

// ─── EISA 438 BMP credit for the deck (template EISA_DIRECT / EISA_TR55) ────
import { eisaBmpStorage } from '../src/aggregate.mjs';

test('eisaBmpStorage: underdrained rows credit AT (storage below the pipe), others AS', async () => {
  const d = await parseRootSample('SW_Required_Provided_DOEE_EISA438_SAMPLE_MinnesotaAve.xlsx');
  const rows = eisaBmpStorage(d.bmps, d.cdas, d.params);
  const by = Object.fromEntries(rows.map(r => [r.name, r]));
  // BMP-02-A: Standard bio with underdrain: AT = d_sump · η_gravel · SA_bot, not Rv applied 196.875.
  approx(by['BMP-02-A'].rvCf, 14);
  approx(by['BMP-02-A'].rvAppliedCf, 196.875);
  assert.equal(by['BMP-02-A'].underdrain, 'Y');
  approx(by['BMP-05-S'].rvCf, 115.005);   // dry swale, no underdrain → AS
  approx(by['BMP-04-T'].rvCf, 20);        // tree row → AS
  approx(rows.reduce((s, r) => s + r.rvCf, 0), 1926.680, 1e-3);
  assert.ok(rows.every(r => r.rvCf > 0));
  assert.ok(rows.every(r => 'sdaId' in r && 'type' in r));
});

test('eisaBmpStorage: Trail total = Σ AS for non-underdrain rows + AT for SW-BR-C', async () => {
  const d = await parseRootSample('SW_Required_Provided_DOEE_EISA438_SAMPLE_Trail.xlsx');
  const rows = eisaBmpStorage(d.bmps, d.cdas, d.params);
  approx(rows.find(r => r.name === 'SW-BR-C').rvCf, 1876 * 0.4 * (1 - 0.25 - 4 / 12));
  approx(rows.reduce((s, r) => s + r.rvCf, 0), 25298.477, 1e-3);
});

test('summary deck and education credit EISA 438 with eisaBmpStorage, not Rv applied', async () => {
  for (const app of ['summary_calculator', 'education']) {
    const src = await readFile(join(__dirname, '..', '..', app, 'src', 'ui.mjs'), 'utf8');
    assert.match(src, /const bmpStorage = eisaBmpStorage\(bmps, cdas, params\);/, app);
    assert.doesNotMatch(src, /const bmpStorage = rvProvidedPerBmp/, app);
  }
});

// ─── PP Standard (official '3.5 Permeable Pavement' C65 / C67) ─────────────
test('PP Standard: Sv = Ap·(dp·0.4 + Ksat·0.083), Rv = 5·Ap/100, no PARAMS warning (template K / AQ / AS)', async () => {
  const d = await parseRootSample('SW_Required_Provided_DOEE_EISA438.xlsx');
  const bmps = [{ name: 'PP-S', sdaId: 'SDA-1', cdaId: 'CDA-1', type: 'Permeable Pavement', subType: 'Standard',
    pp: { sa: 1000, dReservoir: 1, dSump: 0, ksat: 0.5 } }];
  const [o] = rvProvidedPerBmp(bmps, BIG('CDA-1'), d.params);
  approx(o.svCf, 441.5, 1e-9);
  approx(o.rvUncappedCf, 50, 1e-9);
  approx(o.rvCf, 50, 1e-9);
  assert.equal(o.warning, null);
});
