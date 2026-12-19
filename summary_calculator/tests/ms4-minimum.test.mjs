// DOEE MS4 minimum requirements: JS mirror of the template's DOEE_BMP_DATA
// L..R and DOEE_COMPLIANCE G..N, which mirror the official DOEE General
// Retention Compliance Calculator ('1. Site Drainage Areas' AK, AL, AT,
// AX..BD; '2. BMP Data' O, T, V, W, Y). MS4 := Tidal MS4 or Non-tidal MS4.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  doeeMinimumRequirements, swrvComplianceRows, swrvComplianceTableRows,
  detentionBmpRollup,
} from '../src/aggregate.mjs';
import { detentionBmpRequired, detentionSummary } from '../src/calc.mjs';
import { parseWorkbook } from '../src/parse.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const XLSX = new Function(
  (await readFile(join(__dirname, '..', 'lib', 'sheetjs-bundle.js'), 'utf8')) + '; return XLSX;')();
async function parseRootSample(name) {
  const bytes = await readFile(join(__dirname, '..', '..', `SW_Required_Provided_DOEE_EISA438_SAMPLE_${name}.xlsx`));
  return parseWorkbook(XLSX.read(new Uint8Array(bytes), { type: 'array' }));
}
const approx = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) < tol, `${a} !≈ ${b}`);

const params = {
  bmpDesign: { 'Wet Swale / —': { retMultiplier: 0.5 } },
  rv: { 'Impervious Vehicular': 0.95, 'Impervious Non-Vehicular': 0.95, 'BMP': 0.95,
        'Natural (Woods)': 0, 'Compacted (Open Space)': 0.25 },
  treeCredits: { 'T-1 Small': 5, 'T-1 Large': 10, 'T-2 Small': 10 },
};
const sda = (sdaId, inProw, landUse, postIn) => ({ sdaId, inProw, landUse, preIn: postIn, postIn });
const cda = (cdaId, landUse, postIn) => ({ cdaId, landUse, postIn });
// Wet swale: Sv = pool, Rv = 0.5·Sv (structural), so the BMP stores more than it retains.
const ws = (name, sdaId, cdaId, sv, extra = {}) =>
  ({ name, sdaId, cdaId, type: 'Wet Swale', subType: '—', wetSwale: { poolVol: sv, edVol: 0 }, ...extra });

function run(project, sdas, bmps, cdas) {
  return doeeMinimumRequirements(project, sdas, bmps, cdas, params);
}
const MS4 = (ms4, extra = {}) => ({ ms4, awdz: 'No', trigger: 'MLD', rainfallRetention: 1.2, ...extra });

test('BMP O/T/V/W/Y: min vehicular volume, additional treatment, addressed', () => {
  // CDA: 1000 sf vehicular → P (max credit) = 1.7/12·0.95·1000 = 134.58
  const sdas = [sda('SDA-1', 'No', 'Impervious Vehicular', 1000)];
  const cdas = [cda('CDA-1', 'Impervious Vehicular', 1000)];
  const bmps = [ws('B1', 'SDA-1', 'CDA-1', 100)];
  const r = run(MS4('Non-tidal MS4'), sdas, bmps, cdas);
  const b = r.bmps[0];
  assert.equal(b.sdaInProw, 'No');
  assert.equal(b.vehAreaSf, 1000);
  approx(b.minVehVolCf, 1.2 / 12 * 0.95 * 1000 * 0.5);          // O = 47.5
  approx(b.retainedCf, 50);                                    // T = MIN(0.5·100, R)
  approx(b.treatmentCf, 50);                                   // V = MIN(R, S) − T = 100 − 50
  approx(b.totalCf, 100);                                      // W
  assert.equal(b.vehAddressed, 'Yes');                         // 100 ≥ 47.5
});

test('BMP O is N/A outside MS4 and in the PROW; 0 for an MSI project (N19 = 0)', () => {
  const sdasNo = [sda('SDA-1', 'No', 'Impervious Vehicular', 1000)];
  const sdasYes = [sda('SDA-1', 'Yes', 'Impervious Vehicular', 1000)];
  const cdas = [cda('CDA-1', 'Impervious Vehicular', 1000)];
  const bmps = [ws('B1', 'SDA-1', 'CDA-1', 100)];
  assert.equal(run(MS4('CSS w/ GI'), sdasNo, bmps, cdas).bmps[0].minVehVolCf, 'N/A');
  assert.equal(run(MS4('Tidal MS4'), sdasYes, bmps, cdas).bmps[0].minVehVolCf, 'N/A');
  const msi = run(MS4('Tidal MS4', { trigger: 'MSI' }), sdasNo, bmps, cdas).bmps[0];
  assert.equal(msi.minVehVolCf, 0);
  assert.equal(msi.vehAddressed, 'N/A');                       // O = 0 → N/A
});

test('BMP with no CDA and nothing routed in: V = 0 (DOEE R = 0)', () => {
  const sdas = [sda('SDA-1', 'No', 'Impervious Vehicular', 1000)];
  const b = run(MS4('Tidal MS4'), sdas, [ws('B1', 'SDA-1', null, 100)], []).bmps[0];
  assert.equal(b.treatmentCf, 0);
  assert.equal(b.vehAreaSf, 0);
  assert.equal(b.vehAddressed, 'N/A');
});

test('tree-type row keeps its first tree class as T; a structural row excludes trees', () => {
  const sdas = [sda('SDA-1', 'No', 'Compacted (Open Space)', 1000)];
  const cdas = [cda('CDA-1', 'Compacted (Open Space)', 1000), cda('CDA-2', 'Impervious Vehicular', 1000)];
  const bmps = [
    { name: 'T1', sdaId: 'SDA-1', cdaId: 'CDA-1', type: 'Planted Trees',
      trees: { plantedSmall: 2, plantedLarge: 3 } },
    ws('B1', 'SDA-1', 'CDA-2', 100, { trees: { preservedSmall: 1 } }),
  ];
  const r = run(MS4('Tidal MS4'), sdas, bmps, cdas);
  approx(r.bmps[0].retainedCf, 2 * 5);       // first class only (plantedSmall)
  approx(r.bmps[1].retainedCf, 50);          // structural only, tree credit excluded
});

test('SDA AL/AX/AY/AZ/BA/BD: MS4 SDA with half the SWRv retained', () => {
  // SDA: 1000 sf vehicular + 1000 sf compacted. SWRv = 1.2/12·(950 + 250) = 120.
  const sdas = [sda('SDA-1', 'No', 'Impervious Vehicular', 1000),
                sda('SDA-1', 'No', 'Compacted (Open Space)', 1000)];
  const cdas = [cda('CDA-1', 'Impervious Vehicular', 1000)];
  const bmps = [ws('B1', 'SDA-1', 'CDA-1', 100)];   // T = 50 < 60, V = 50
  const r = run(MS4('Tidal MS4'), sdas, bmps, cdas);
  const s = r.sdas[0];
  approx(s.swrvCf, 120);
  approx(s.vehVolCf, 1.2 / 12 * 1000 * 0.95);       // AL = 95
  approx(s.retainedCf, 50);
  approx(s.treatedCf, 50);
  assert.equal(s.halfRetained, 'No');               // 50 < 60
  assert.equal(s.vehAddressed, 'Yes');              // Σ N 1000 ≥ 1000, no Y = No
  assert.equal(s.treatmentRequired, 'Yes');
  approx(s.treat50Cf, 0);                           // MAX(60 − 50 − 50, 0)
  assert.equal(s.wqtvMet, 'N/A');
  assert.equal(s.wqtvRemainingCf, 'N/A');
  assert.equal(s.met, 'No');                        // AZ = Yes fails BD
  assert.equal(r.siteMet, 'No');
});

test('SDA in the PROW: AL = 0 → AY N/A; AX still applies under MS4', () => {
  const sdas = [sda('SDA-1', 'Yes', 'Impervious Vehicular', 1000)];
  const r = run(MS4('Tidal MS4'), sdas, [], []);
  const s = r.sdas[0];
  assert.equal(s.vehVolCf, 0);
  assert.equal(s.vehAddressed, 'N/A');
  assert.equal(s.halfRetained, 'No');
  assert.equal(s.met, 'No');
});

test('vehicular area not fully covered by BMP CDAs → AY = No', () => {
  const sdas = [sda('SDA-1', 'No', 'Impervious Vehicular', 2000)];
  const cdas = [cda('CDA-1', 'Impervious Vehicular', 1000)];
  const bmps = [ws('B1', 'SDA-1', 'CDA-1', 10000)];
  const s = run(MS4('Non-tidal MS4'), sdas, bmps, cdas).sdas[0];
  assert.equal(s.vehAddressed, 'No');
});

test('CSS: AX N/A, AZ No, AY N/A (AL = 0) → minimum requirements met', () => {
  const sdas = [sda('SDA-1', 'No', 'Impervious Vehicular', 1000)];
  const s = run(MS4('CSS w/ tunnels'), sdas, [], []).sdas[0];
  assert.equal(s.halfRetained, 'N/A');
  assert.equal(s.vehVolCf, 0);
  assert.equal(s.vehAddressed, 'N/A');
  assert.equal(s.treatmentRequired, 'No');
  assert.equal(s.met, 'Yes');
});

test('AWDZ: WQTv = 1.7/12·ΣA·Rv − SWRv; BB / BC', () => {
  const sdas = [sda('SDA-1', 'No', 'Impervious Non-Vehicular', 1200)];
  const s = run(MS4('CSS w/ GI', { awdz: 'Yes' }), sdas, [], []).sdas[0];
  const swrv = 1.2 / 12 * 0.95 * 1200;
  approx(s.wqtvCf, 1.7 / 12 * 0.95 * 1200 - swrv);
  assert.equal(s.wqtvMet, 'No');
  approx(s.wqtvRemainingCf, 1.7 / 12 * 0.95 * 1200);
  assert.equal(s.met, 'No');
});

test('compliance status: SWRv met but DOEE minimum requirements not met', () => {
  const sdas = [sda('SDA-1', 'Yes', 'Impervious Vehicular', 100)];
  const cdas = [cda('CDA-1', 'Impervious Vehicular', 100)];
  const bmps = [ws('B1', 'SDA-1', 'CDA-1', 100)];
  const project = MS4('Tidal MS4');
  const rows = swrvComplianceRows(sdas, bmps, cdas, params, 1.2);
  const min = run(project, sdas, bmps, cdas);
  assert.equal(min.sdas[0].met, 'Yes');
  const ok = swrvComplianceTableRows(rows, false, min);
  assert.equal(ok.perRow[0].status, '✓ PASS');
  const fake = { ...min, sdas: [{ ...min.sdas[0], met: 'No' }], siteMet: 'No' };
  const bad = swrvComplianceTableRows(rows, false, fake);
  assert.equal(bad.perRow[0].status, '✗ FAIL — min. req.');
  assert.equal(bad.perRow[0].minReqMet, 'No');
  assert.equal(bad.siteTotal.status, '✗ FAIL — min. req.');
  assert.equal(swrvComplianceTableRows(rows, true, fake).perRow[0].status, '✗ min. req.');
  // Without the DOEE result the status is the SWRv pass/fail alone.
  assert.equal(swrvComplianceTableRows(rows, false).perRow[0].status, '✓ PASS');
});

test('detention: Tidal MS4 waives the 2-yr check only (DOEE 3. Detention AD7)', () => {
  assert.equal(detentionBmpRequired(90, 60, '2-yr', 'Tidal MS4'), 'No');
  assert.equal(detentionBmpRequired(90, 60, '2-yr', 'Non-tidal MS4'), 'Yes');
  assert.equal(detentionBmpRequired(90, 60, '15-yr', 'Tidal MS4'), 'Yes');
  const det = { p2In: 3.14, p15In: 5.23, p100In: 8.34 };
  const pr = { ...params, detention: det,
    detentionCn: { Natural: 70, Compacted: 74, Impervious: 98, BMP: 98 } };
  const ex = [{ cdaId: 'C1', landUse: 'Natural (Woods)', areaIn: 1000 }];
  const po = [{ cdaId: 'C1', landUse: 'Impervious Vehicular', areaIn: 1000 }];
  const tidal = detentionBmpRollup(ex, po, [], pr, 'Tidal MS4')[0].storms;
  assert.equal(tidal[0].detRequired, 'No');
  assert.equal(tidal[1].detRequired, 'Yes');
  assert.equal(detentionBmpRollup(ex, po, [], pr)[0].storms[0].detRequired, 'Yes');
  const s = [{ sdaId: 'S1', landUse: 'Natural (Woods)', preIn: 1000, postIn: 0 },
             { sdaId: 'S1', landUse: 'Impervious Vehicular', preIn: 0, postIn: 1000 }];
  // The pre-2020 Post Q vs Pre Q page (Guidebook §2.4) is the app's own
  // check, not a DOEE mirror: no Tidal MS4 waiver there.
  const sum = detentionSummary(s, 3.14, 5.23, pr.detentionCn);
  assert.equal(sum.perSda[0].p2Required, true);
  assert.equal(sum.perSda[0].p15Required, true);
});

test('root samples: per-SDA Minimum Requirements Met', async () => {
  const expected = {
    MinnesotaAve: { 'SDA-1': 'No', 'SDA-2': 'No', 'SDA-6': 'No', 'SDA-7': 'No', 'SDA-9': 'No', 'SDA-10': 'No' },
    TwoMethods: null,   // filled below: every SDA "No"
    BmpTypes: { 'SDA-1': 'Yes' },   // 3,558.88 of 6,552.5 CF retained (≥ 50 %), all
                                    // vehicular area in BMP CDAs, every BMP's Y = Yes
    Trail: null,        // CSS w/ GI, not AWDZ: every SDA "Yes"
  };
  for (const name of Object.keys(expected)) {
    const p = await parseRootSample(name);
    const r = doeeMinimumRequirements(p.project, p.sdas, p.bmps, p.cdas, p.params);
    const met = Object.fromEntries(r.sdas.map(s => [s.sdaId, s.met]));
    if (name === 'MinnesotaAve') {
      for (const [k, v] of Object.entries(expected[name])) assert.equal(met[k], v, `${name} ${k}`);
      assert.equal(r.siteMet, 'No');
    } else if (name === 'BmpTypes') {
      assert.deepEqual(met, expected[name]);
    } else if (name === 'TwoMethods') {
      assert.ok(Object.values(met).every(v => v === 'No'), JSON.stringify(met));
    } else {
      assert.ok(Object.values(met).every(v => v === 'Yes'), JSON.stringify(met));
      assert.equal(r.siteMet, 'Yes');
    }
  }
});
