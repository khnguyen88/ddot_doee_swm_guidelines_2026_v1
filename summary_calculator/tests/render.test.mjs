import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderSheetShell, renderTrace, renderKvTable, renderAreaSummarySheet, renderTcPathSheet, renderPeakDischargeSdaSheet, renderPeakDischargeCdaSheet, renderEisaTimestepSheet } from '../src/render.mjs';

test('renderSheetShell returns HTML with title and sub', () => {
  const html = renderSheetShell({
    title: 'BMP-02-A — Bioretention',
    sub:   'Minnesota Ave · DTA-ZZZ',
    body:  '<p>body</p>',
    footer: 'DOEE Guidebook §3.6',
  });
  assert.ok(html.includes('BMP-02-A'));
  assert.ok(html.includes('Minnesota Ave'));
  assert.ok(html.includes('<p>body</p>'));
  assert.ok(html.includes('DOEE Guidebook'));
  assert.ok(html.includes('class="calc-sheet"'));
});

test('renderSheetShell applies landscape class when flagged', () => {
  const html = renderSheetShell({ title: 'x', sub: '', body: '', landscape: true });
  assert.ok(html.includes('class="calc-sheet landscape"'));
});

test('renderTrace walks steps[] into formula lines', () => {
  const trace = {
    value: 252, units: 'cf',
    steps: [
      { expr: 'Sv = SA (dm·nm + dg·ng + dp)',
        sub:  '210 (2.0·0.40 + 0.5·0.40 + 0.5)',
        eval: '210 (0.80 + 0.20 + 0.50)',
        result: 252 },
    ],
  };
  const html = renderTrace(trace);
  assert.ok(html.includes('Sv ='));
  assert.ok(html.includes('210 (0.80 + 0.20 + 0.50)'));
  assert.ok(html.includes('252 cf'));
});

test('renderKvTable produces label/value rows', () => {
  const html = renderKvTable([
    ['SA_bot', '210 sf'],
    ['d_media', '2.0 ft'],
  ]);
  assert.ok(html.includes('SA_bot'));
  assert.ok(html.includes('210 sf'));
  assert.ok(html.includes('d_media'));
});

import { renderCoverSheet, renderSiteDaSheet, renderSiteSwrvSheet } from '../src/render.mjs';
import { siteAggregateLandCover, siteSwrv } from '../src/calc.mjs';

const sampleProject = {
  name: 'Test Project', number: 'DTA-X', trigger: 'MLD',
  totalLod: 50000, rainfallIn: 1.2, eisa: 'No', ms4: 'Tidal MS4',
};

test('renderCoverSheet: shows project fields and TOC', () => {
  const html = renderCoverSheet(sampleProject, ['Cover', 'Site DA', 'Site SWRv']);
  assert.ok(html.includes('Test Project'));
  assert.ok(html.includes('DTA-X'));
  assert.ok(html.includes('MLD'));
  assert.ok(html.includes('1.2'));
  assert.ok(html.includes('Site SWRv'));
  assert.ok(html.includes('Sewer system (MS4 / CSS)'));
  assert.ok(html.includes('Tidal MS4'));
  assert.ok(!html.includes('Non-MS4'));
});

test('renderSiteDaSheet: shows pre and post totals', () => {
  const sdas = [
    { landUse: 'Impervious Vehicular', preIn: 1000, postIn: 1500 },
    { landUse: 'Natural (Woods)',      preIn: 500,  postIn: 0 },
  ];
  const agg = siteAggregateLandCover(sdas);
  const html = renderSiteDaSheet(sampleProject, agg);
  assert.ok(html.includes('Site DA'));
  assert.ok(html.includes('1,500'));          // post impervious
  assert.ok(html.includes('500'));            // pre natural
});

test('renderSiteSwrvSheet: shows formula with substituted values', () => {
  const sdas = [{ landUse: 'Impervious Vehicular', postIn: 1000, sdaId: 'SDA-1' }];
  const params = { rv: { 'Impervious Vehicular': 0.95 } };
  const trace = siteSwrv(sdas, 1.2, params);
  const html = renderSiteSwrvSheet(sampleProject, trace);
  assert.ok(html.includes('Site SWRv'));
  assert.ok(html.includes('95'));             // final CF
  assert.ok(html.includes('informational'));  // the per-SDA compliance note
});

import { renderBmpSheets } from '../src/render.mjs';

test('renderBmpSheets: one page per BMP with 3-step math', () => {
  const bmps = [{
    name: 'BMP-02-A', sdaId: 'SDA-2', cdaId: 'CDA-2',
    type: 'Bioretention', subType: 'Enhanced',
    bio: { saTop: 210, saBot: 210, dMedia: 2.0, dGravel: 0.5, dPond: 0.5 },
  }];
  const cdas = [{ cdaId: 'CDA-2', sdaId: 'SDA-2', landUse: 'Impervious Vehicular', postIn: 1000 }];
  const params = {
    bmpDesign: { 'Bioretention / Enhanced': { nMedia: 0.40, nGravel: 0.40, retMultiplier: 1.0 } },
    treeCredits: {},
  };
  const pages = renderBmpSheets(sampleProject, bmps, cdas, params);
  assert.equal(pages.length, 1);
  assert.ok(pages[0].includes('BMP-02-A'));
  assert.ok(pages[0].includes('Bioretention'));
  // STEP 1 renamed to STORAGE VOLUME BREAKDOWN with media/gravel/pond lines (geometry schema update)
  assert.ok(pages[0].includes('STORAGE VOLUME BREAKDOWN') || pages[0].includes('STEP 1'));
  assert.ok(pages[0].includes('STEP 2'));
  assert.ok(pages[0].includes('STEP 3'));
});

test('renderBmpSheets: Bio page shows SA_avg pond (DOEE Eq 3.5) + freeboard when geometry provided', () => {
  const bmps = [{
    name: 'B-1', sdaId: 'SDA-1', cdaId: 'CDA-1', type: 'Bioretention', subType: 'Enhanced',
    bio: { saBot: 210, saTop: 294,
           dMedia: 2.0, dGravel: 0.5, dPond: 0.5,
           topElev: 100.0, overflowElev: 100.75,
           sidewalkElev: 100.80, curbCutElev: 100.3 },
  }];
  const cdas = [{ cdaId: 'CDA-1', postIn: 2000 }];
  const params = { bmpDesign: { 'Bioretention / Enhanced': { nMedia: 0.4, nGravel: 0.4, retMultiplier: 1.0 } }, treeCredits: {} };
  const html = renderBmpSheets(sampleProject, bmps, cdas, params)[0];
  assert.ok(html.includes('SA_avg'), 'pond term uses SA_avg');
  assert.ok(html.includes('FREEBOARD'), 'should show freeboard block');
  assert.ok(html.includes('126'), 'should show pond_Sv = (210+294)/2 × 0.5 = 126 cf');
});

test('renderBmpSheets: Dry Swale page shows channel geometry + wedge + freeboard', () => {
  const bmps = [{
    name: 'S-1', sdaId: 'SDA-1', cdaId: null, type: 'Dry Swale', subType: '—',
    swale: {
      saBot: 400, saTop: 4,
      dMedia: 2.0, dGravel: 0.5, dPond: 1.0,
      length: 100, bottomWidth: 4,
      invUs: 100.0, invDs: 98.0, topUs: 102.0, topDs: 100.0,
      checkDamHeight: 1.0, checkDamSpacing: 50, method: 'Actual',
    },
  }];
  const params = { bmpDesign: { 'Dry Swale / —': { nMedia: 0.40, nGravel: 0.40, retMultiplier: 1.0 } }, treeCredits: {} };
  const html = renderBmpSheets(sampleProject, bmps, [], params)[0];
  // Wedge geometry is shown in "Actual" mode: S = 0.02, H/S = 50 = X → full
  // triangle 1²/(2·0.02) = 25 sf × w 4 × N_cd 2 = 200 cf
  assert.ok(html.includes('CHANNEL GEOMETRY'));
  assert.ok(html.includes('wedge'));
  assert.ok(html.includes('FREEBOARD'));
  assert.ok(html.includes('N_cd'));
  assert.ok(html.includes('200'));
});

test('renderBmpSheets: Dry Swale page falls back to flat-pond when geometry absent', () => {
  const bmps = [{
    name: 'S-1', sdaId: 'SDA-1', cdaId: null, type: 'Dry Swale', subType: '—',
    swale: {
      saBot: 400, saTop: 4,
      dMedia: 2.0, dGravel: 0.5, dPond: 1.0,
      length: null, bottomWidth: null,
      invUs: null, invDs: null, topUs: null, topDs: null,
      checkDamHeight: null, checkDamSpacing: null,
    },
  }];
  const params = { bmpDesign: { 'Dry Swale / —': { nMedia: 0.40, nGravel: 0.40, retMultiplier: 1.0 } }, treeCredits: {} };
  const html = renderBmpSheets(sampleProject, bmps, [], params)[0];
  assert.ok(!html.includes('CHANNEL GEOMETRY'));
  assert.ok(!html.includes('FREEBOARD'));
});

test('renderBmpSheets: Bio page shows SA_avg pond + omits freeboard when geometry absent', () => {
  const bmps = [{
    name: 'B-1', sdaId: 'SDA-1', cdaId: 'CDA-1', type: 'Bioretention', subType: 'Enhanced',
    bio: { saBot: 210, saTop: 210, saPondTop: null,
           dMedia: 2.0, dGravel: 0.5, dPond: 0.5,
           topElev: null, overflowElev: null, sidewalkElev: null, curbCutElev: null },
  }];
  const cdas = [{ cdaId: 'CDA-1', postIn: 2000 }];
  const params = { bmpDesign: { 'Bioretention / Enhanced': { nMedia: 0.4, nGravel: 0.4, retMultiplier: 1.0 } }, treeCredits: {} };
  const html = renderBmpSheets(sampleProject, bmps, cdas, params)[0];
  assert.ok(!html.includes('FREEBOARD'), 'no freeboard block without elevations');
  assert.ok(html.includes('SA_avg'), 'pond term uses SA_avg');
});

import { renderMepSheet } from '../src/render.mjs';

const paramsForMep = {
  bmpDesign: { 'Bioretention / Enhanced': { nMedia: 0.4, nGravel: 0.4, retMultiplier: 1.0 } },
  treeCredits: {},
};

test('renderMepSheet: shows MEP steps in all cases', () => {
  const sdas = [
    { sdaId: 'SDA-1', inProw: 'Yes', landUse: 'Impervious Vehicular', hsg: 'D',
      preIn: 0, preOut: 0, postIn: 1000, postOut: 0 },
    { sdaId: 'SDA-2', inProw: 'No', landUse: 'Impervious Vehicular', hsg: 'D',
      preIn: 0, preOut: 0, postIn: 500, postOut: 0 },
  ];
  const html = renderMepSheet(sampleProject, sdas, [], [], paramsForMep);
  assert.ok(html.includes('MEP'));
  assert.ok(html.includes('SDA-1'));
  assert.ok(html.includes('Step 1'));
  assert.ok(html.includes('Step 4'));
});


import { renderDetentionSheet, renderCompliancePage } from '../src/render.mjs';

test('renderDetentionSheet: empty state when no SDA triggers', () => {
  const html = renderDetentionSheet(sampleProject, { perSda: [], anyRequired: false }, 3.14, 5.23);
  assert.ok(html.includes('No detention required'));
  assert.ok(html.includes('3.14'));
  assert.ok(html.includes('5.23'));
});

test('renderDetentionSheet: shows only triggered SDAs, applies landscape', () => {
  const summary = {
    anyRequired: true,
    perSda: [
      { sdaId: 'SDA-1', preCn: 70, postCn: 95, p2PreQ: 0.5, p2PostQ: 2.5, p2Required: true,
        p15PreQ: 1.5, p15PostQ: 4.1, p15Required: true },
      { sdaId: 'SDA-2', preCn: 70, postCn: 70, p2PreQ: 0.5, p2PostQ: 0.5, p2Required: false,
        p15PreQ: 1.5, p15PostQ: 1.5, p15Required: false },
    ],
  };
  const html = renderDetentionSheet(sampleProject, summary, 3.14, 5.23);
  assert.ok(html.includes('landscape'));
  assert.ok(html.includes('SDA-1'));
  assert.ok(!html.includes('SDA-2'));   // filtered out
});

test('renderCompliancePage: PASS when Rv_provided ≥ SWRv_req per SDA', () => {
  const rows = [
    { sdaId: 'SDA-1', swrvReqCf: 500, rvProvidedCf: 600 },
    { sdaId: 'SDA-2', swrvReqCf: 300, rvProvidedCf: 250 },
  ];
  const html = renderCompliancePage(sampleProject, rows);
  assert.ok(html.includes('SDA-1'));
  assert.ok(html.includes('SDA-2'));
  assert.ok(html.includes('PASS'));
  assert.ok(html.includes('FAIL'));
});

import {
  renderSdaPreSheet, renderSdaPostSheet,
  renderCdaPreSheet, renderCdaPostSheet,
} from '../src/render.mjs';

const sampleSdas = [
  { sdaId: 'SDA-1', inProw: 'Yes', landUse: 'Impervious Vehicular', hsg: 'D',
    preIn: 3200, preOut: 450, postIn: 2800, postOut: 500 },
  { sdaId: 'SDA-2', inProw: 'No', landUse: 'Natural (Woods)', hsg: 'C',
    preIn: 800, preOut: 1100, postIn: 0, postOut: 1100 },
];
const sampleCdas = [
  { cdaId: 'CDA-1', sdaId: 'SDA-1', landUse: 'Impervious Vehicular',
    preIn: 2000, preOut: 300, postIn: 1600, postOut: 400 },
];

test('renderSdaPreSheet: title says Pre, columns show Inside/Outside LOD', () => {
  const [html] = renderSdaPreSheet(sampleProject, sampleSdas);
  assert.ok(html.includes('Pre-development'));
  assert.ok(html.includes('Inside LOD'));
  assert.ok(html.includes('Outside LOD'));
  assert.ok(html.includes('3,200')); // preIn SDA-1
  assert.ok(html.includes('450'));   // preOut SDA-1
  assert.ok(!html.includes('Pre In')); // old header must be gone
});

test('renderSdaPostSheet: title says Post, shows post values not pre', () => {
  const [html] = renderSdaPostSheet(sampleProject, sampleSdas);
  assert.ok(html.includes('Post-development'));
  assert.ok(html.includes('2,800')); // postIn SDA-1
  assert.ok(html.includes('500'));   // postOut SDA-1
  // Pre-development values must NOT appear in the post sheet.
  assert.ok(!html.includes('3,200')); // SDA-1 preIn
  assert.ok(!html.includes('450'));   // SDA-1 preOut
});

test('renderCdaPreSheet: has CDA, SDA, Land Use columns and pre values', () => {
  const [html] = renderCdaPreSheet(sampleProject, sampleCdas);
  assert.ok(html.includes('CDA'));
  assert.ok(html.includes('Pre-development'));
  assert.ok(html.includes('2,000')); // preIn CDA-1
  assert.ok(html.includes('300'));   // preOut CDA-1
  assert.ok(html.includes('Inside LOD'));
  assert.ok(html.includes('Outside LOD'));
});

test('renderCdaPostSheet: shows post values', () => {
  const [html] = renderCdaPostSheet(sampleProject, sampleCdas);
  assert.ok(html.includes('Post-development'));
  assert.ok(html.includes('1,600')); // postIn CDA-1
  assert.ok(html.includes('400'));   // postOut CDA-1
});

test('renderSdaPreSheet: chunks when more than SDA_ROWS_PER_PAGE rows', () => {
  const many = Array.from({ length: 35 }, (_, i) => ({
    sdaId: `SDA-${i+1}`, inProw: 'No', landUse: 'Natural (Woods)', hsg: 'C',
    preIn: 100, preOut: 50, postIn: 100, postOut: 50,
  }));
  const pages = renderSdaPreSheet(sampleProject, many);
  assert.equal(pages.length, 2);
  assert.ok(pages[0].includes('part 1/2'));
  assert.ok(pages[1].includes('part 2/2'));
});

test('renderCdaPreSheet: chunks when more than SDA_ROWS_PER_PAGE rows', () => {
  const many = Array.from({ length: 35 }, (_, i) => ({
    cdaId: `CDA-${i+1}`, sdaId: 'SDA-1', landUse: 'Impervious Vehicular',
    preIn: 100, preOut: 50, postIn: 100, postOut: 50,
  }));
  const pages = renderCdaPreSheet(sampleProject, many);
  assert.equal(pages.length, 2);
  assert.ok(pages[0].includes('part 1/2'));
  assert.ok(pages[1].includes('part 2/2'));
});

test('renderCdaPreSheet: returns [] when no CDAs', () => {
  assert.deepEqual(renderCdaPreSheet(sampleProject, []), []);
});

test('renderMepSheet: shows derived table when PROW SDAs exist', () => {
  const sdas = [
    { sdaId: 'SDA-1', inProw: 'Yes', landUse: 'Impervious Vehicular', hsg: 'D',
      preIn: 0, preOut: 0, postIn: 10000, postOut: 0 },
  ];
  const bmps = [
    { name: 'B-1', sdaId: 'SDA-1', cdaId: 'CDA-1', type: 'Bioretention', subType: 'Enhanced',
      bio: { saTop: 500, saBot: 500, dMedia: 2, dGravel: 0.5, dPond: 0.5 } },
  ];
  const cdas = [{ cdaId: 'CDA-1', landUse: 'Impervious Vehicular', postIn: 10000 }];
  const html = renderMepSheet(sampleProject, sdas, bmps, cdas, paramsForMep);
  // MEP target: 10000 * 1.2 / 12 = 1000 cf
  assert.ok(html.includes('1,000'), `target 1000 not found; got: ${html.slice(0, 400)}`);
  // Rv provided: 500 * (2*0.4 + 0.5*0.4 + 0.5) = 500*1.5 = 750 cf
  assert.ok(html.includes('750'));
  // Deficit: 1000-750 = 250
  assert.ok(html.includes('250'));
  assert.ok(html.includes('DEFICIT') || html.includes('✓'));
  // The old placeholder text must be absent.
  assert.ok(!html.includes('Documented'));
});

test('renderMepSheet: shows "No PROW SDAs" note when none are in PROW', () => {
  const sdas = [
    { sdaId: 'SDA-1', inProw: 'No', landUse: 'Impervious Vehicular', hsg: 'D',
      preIn: 0, preOut: 0, postIn: 1000, postOut: 0 },
  ];
  const html = renderMepSheet(sampleProject, sdas, [], [], paramsForMep);
  assert.ok(html.includes('No PROW SDAs'));
});

test('renderMepSheet: aggregates impervious across land-use rows in same PROW SDA', () => {
  const sdas = [
    { sdaId: 'SDA-1', inProw: 'Yes', landUse: 'Impervious Vehicular', hsg: 'D',
      preIn: 0, preOut: 0, postIn: 6000, postOut: 0 },
    { sdaId: 'SDA-1', inProw: 'Yes', landUse: 'Impervious Non-Vehicular', hsg: 'D',
      preIn: 0, preOut: 0, postIn: 4000, postOut: 0 },
    { sdaId: 'SDA-1', inProw: 'Yes', landUse: 'Natural (Woods)', hsg: 'C',
      preIn: 0, preOut: 0, postIn: 2000, postOut: 0 }, // not counted toward MEP target
  ];
  const html = renderMepSheet(sampleProject, sdas, [], [], paramsForMep);
  // Impervious inside LOD = 6000 + 4000 = 10000; target = 10000*1.2/12 = 1000
  assert.ok(html.includes('10,000'));
  assert.ok(html.includes('1,000'));
});

test('renderMepSheet: all-pervious PROW SDA still appears with imp=0, target=0, status ✓ MET', () => {
  const sdas = [
    { sdaId: 'SDA-1', inProw: 'Yes', landUse: 'Natural (Woods)', hsg: 'C',
      preIn: 0, preOut: 0, postIn: 5000, postOut: 0 },
  ];
  const html = renderMepSheet(sampleProject, sdas, [], [], paramsForMep);
  // Should NOT trigger the "MEP does not apply" fallback.
  assert.ok(!html.includes('No PROW SDAs'));
  // SDA-1 row should be present with ✓ MET.
  assert.ok(html.includes('SDA-1'));
  assert.ok(html.includes('✓ MET'));
});

test('renderMepSheet: non-PROW SDAs do not appear in the per-PROW-SDA table', () => {
  const sdas = [
    { sdaId: 'SDA-1', inProw: 'Yes', landUse: 'Impervious Vehicular', hsg: 'D',
      preIn: 0, preOut: 0, postIn: 1000, postOut: 0 },
    { sdaId: 'SDA-2', inProw: 'No', landUse: 'Impervious Vehicular', hsg: 'D',
      preIn: 0, preOut: 0, postIn: 9999, postOut: 0 },
  ];
  const html = renderMepSheet(sampleProject, sdas, [], [], paramsForMep);
  assert.ok(html.includes('SDA-1'));
  assert.ok(!html.includes('SDA-2'));
  assert.ok(!html.includes('9,999'));
});

import {
  renderEisaDirectSheet, renderEisaTr55Sheet, renderEisaComplianceSheet,
} from '../src/render.mjs';
import { eisaDirectVolumeTraceCf, tr55VolumeTraceCf } from '../src/calc.mjs';

const eisaRows = [
  { area: 10000, landUse: 'Impervious Vehicular', hsg: 'D' },
  { area:  5000, landUse: 'Natural (Woods)',      hsg: 'C' },
];
const preDirect  = eisaDirectVolumeTraceCf(eisaRows, 1.7);
const postDirect = eisaDirectVolumeTraceCf(eisaRows, 1.7);
const preTr55    = tr55VolumeTraceCf(eisaRows, 1.7);
const postTr55   = tr55VolumeTraceCf(eisaRows, 1.7);

test('renderEisaDirectSheet: shows pre and post tables and non-zero Δ', () => {
  const preRowsDirect  = [{ area:  5000, landUse: 'Impervious Vehicular', hsg: 'D' }];
  const postRowsDirect = [{ area: 10000, landUse: 'Impervious Vehicular', hsg: 'D' }];
  const pre  = eisaDirectVolumeTraceCf(preRowsDirect,  1.7);
  const post = eisaDirectVolumeTraceCf(postRowsDirect, 1.7);
  const html = renderEisaDirectSheet(sampleProject, pre, post);
  assert.ok(html.includes('EISA §438'));
  assert.ok(html.includes('Direct Determination'));
  assert.ok(html.includes('Impervious Vehicular'));
  // Pre volume ≈ 5000 * 1.6 / 12 ≈ 667 cf
  assert.ok(html.includes('667'));
  // Post volume ≈ 10000 * 1.6 / 12 ≈ 1,333 cf
  assert.ok(html.includes('1,333'));
  // Δ = 1333-667 = 667 cf (positive — fails pre-BMP) → should show relies on BMP storage
  assert.ok(html.includes('relies on BMP storage'));
});

test('renderEisaTr55Sheet: shows CN column and TR-55 formulas', () => {
  const html = renderEisaTr55Sheet(sampleProject, preTr55, postTr55);
  assert.ok(html.includes('TR-55'));
  assert.ok(html.includes('CN'));
  // Impervious CN = 98
  assert.ok(html.includes('98'));
});

test('renderEisaComplianceSheet: lists BMP storage, both methods, applies note', () => {
  const bmpStorage = [
    { name: 'B-1', type: 'Bioretention', sdaId: 'SDA-1', rvCf: 500 },
    { name: 'T-1', type: 'Planted Trees', sdaId: 'SDA-1', rvCf: 40 },
  ];
  const html = renderEisaComplianceSheet(
    sampleProject,
    { preCf: 100, postCf: 150, deltaCf: 50 },  // direct
    { preCf: 120, postCf: 180, deltaCf: 60 },  // tr55
    bmpStorage,
    'Yes',
  );
  assert.ok(html.includes('B-1'));
  assert.ok(html.includes('T-1'));
  assert.ok(html.includes('540'));           // total BMP storage
  assert.ok(html.includes('TR-55'));                   // still appears in method comparison
  assert.ok(html.includes('EISA §438 applies'));       // new note phrasing
});

test('renderEisaComplianceSheet: BMP column is the EISA credit and explains the underdrain rule', () => {
  const html = renderEisaComplianceSheet(
    sampleProject,
    { preCf: 100, postCf: 150, deltaCf: 50 },
    { preCf: 120, postCf: 180, deltaCf: 60 },
    [{ name: 'B-1', type: 'Bioretention', sdaId: 'SDA-1', rvCf: 14, underdrain: 'Y' }],
    'Yes',
  );
  assert.ok(html.includes('EISA credit (cf)'));
  assert.ok(!html.includes('Rv Provided (cf)'));
  assert.ok(html.includes('below the underdrain'));
});

test('renderEisaComplianceSheet: pass with BMP credits, correct messaging', () => {
  const bmpStorage = [{ name: 'B-1', type: 'Bioretention', sdaId: 'SDA-1', rvCf: 100 }];
  const html = renderEisaComplianceSheet(
    sampleProject,
    { preCf: 100, postCf: 150, deltaCf: 50 },   // direct: Δ=50, net=50-100=-50 → PASS
    { preCf: 100, postCf: 160, deltaCf: 60 },   // tr55:   Δ=60, net=60-100=-40 → PASS
    bmpStorage,
    'Yes',
  );
  assert.ok(html.includes('Both methods pass'));
  assert.ok(html.includes('EISA §438 applies: Yes'));
});

test('renderEisaComplianceSheet: EISA does not apply when PROJECT!B11 = No', () => {
  const html = renderEisaComplianceSheet(
    sampleProject,
    { preCf: 100, postCf: 150, deltaCf: 50 },
    { preCf: 100, postCf: 160, deltaCf: 60 },
    [],
    'No',
  );
  assert.ok(html.includes('does not apply'));
});

import { renderExecutiveSummarySheet } from '../src/render.mjs';

test('renderExecutiveSummarySheet: shows DA block, SWRv per-SDA, EISA block when Yes', () => {
  const agg = {
    pre:  { natural: 500, compacted: 0, impervious: 1000, bmp: 0 },
    post: { natural: 0,   compacted: 0, impervious: 1500, bmp: 0 },
    preTotal: 1500, postTotal: 1500, impPctPre: 66.7, impPctPost: 100,
  };
  const complianceRows = [
    { sdaId: 'SDA-1', swrvReqCf: 100, rvProvidedCf: 150 },
    { sdaId: 'SDA-2', swrvReqCf: 200, rvProvidedCf: 100 },
  ];
  const direct = { preCf: 50, postCf: 80, deltaCf: 30, netCf: -20, pass: true };
  const tr55   = { preCf: 60, postCf: 90, deltaCf: 30, netCf: -20, pass: true };
  const html = renderExecutiveSummarySheet(sampleProject, agg, complianceRows,
                                            direct, tr55, 'Yes');
  assert.ok(html.includes('Executive Summary'));
  assert.ok(html.includes('SDA-1'));
  assert.ok(html.includes('SDA-2'));
  assert.ok(html.includes('66.7%') || html.includes('67%'));
  assert.ok(html.includes('Direct —'));
  assert.ok(html.includes('TR-55 —'));
  assert.ok(html.includes('EISA §438 applies'));
});

test('renderExecutiveSummarySheet: EISA block shows "No" when PROJECT!B11 = No', () => {
  const agg = {
    pre: { natural:0, compacted:0, impervious:1000, bmp:0 },
    post:{ natural:0, compacted:0, impervious:1500, bmp:0 },
    preTotal: 1000, postTotal: 1500, impPctPre: 100, impPctPost: 100,
  };
  const direct = { preCf:0, postCf:0, deltaCf:0, netCf:0, pass:true };
  const tr55   = { preCf:0, postCf:0, deltaCf:0, netCf:0, pass:true };
  const html = renderExecutiveSummarySheet(sampleProject, agg, [], direct, tr55, 'No');
  assert.ok(html.includes('EISA §438 applies'));
  assert.ok(html.includes('No'));
  // Direct/TR-55 numbers should NOT appear when EISA does not apply
  assert.ok(!html.includes('Net after BMP storage'));
});

test('renderAreaSummarySheet: emits both section headers and Area Match badges', () => {
  const project = { name: 'Test Project', number: 'T-001' };
  const areaSummary = {
    sdaRows: [
      { sdaId: 'SDA-1', preImp: 1500, preComp: 200, preNat: 100, preTotal: 1800,
        postImp: 1500, postComp: 200, postNat: 100, postBmp: 0, postTotal: 1800,
        swrvReq: 180, areaMatch: 'OK' },
    ],
    cdaRows: [
      { cdaId: 'CDA-1', sdaId: 'SDA-1', preTotal: 500, postTotal: 600,
        maxBmpCredit: 85, areaMatch: 'MISMATCH' },
    ],
  };
  const html = renderAreaSummarySheet(project, areaSummary);
  assert.ok(html.includes('SDA Summary'), 'SDA section header missing');
  assert.ok(html.includes('CDA Summary'), 'CDA section header missing');
  assert.ok(html.includes('SDA-1'));
  assert.ok(html.includes('CDA-1'));
  assert.ok(html.includes('MISMATCH'));
});

test('renderAreaSummarySheet: empty data shows a note, not empty tables', () => {
  const html = renderAreaSummarySheet({ name: 'T' }, { sdaRows: [], cdaRows: [] });
  assert.ok(html.includes('No SDA/CDA summary data entered yet'));
});

test('renderTcPathSheet: one row per path, includes Tc min column', () => {
  const html = renderTcPathSheet({ name: 'T', number: 'T-001' }, [
    { pathId: 'SDA-1', name: 'Full', tcDirectMin: null, segments: [
      { type: 'sheet',   length: 100, slope: 0.01, n: 0.15, P2: 3.1 },
      { type: 'channel', length: 1000, velocity: 3 },
    ], tcMin: 18.5 },
    { pathId: 'SDA-2', name: 'Direct', tcDirectMin: 12.5, segments: [], tcMin: 12.5 },
  ]);
  assert.ok(html.includes('SDA-1'));
  assert.ok(html.includes('SDA-2'));
  assert.ok(html.includes('18.5'));
  assert.ok(html.includes('Tc'));
});

test('renderTcPathSheet: empty input returns empty string; page is portrait', () => {
  assert.equal(renderTcPathSheet({ name: 'T' }, []), '');
  const html = renderTcPathSheet({ name: 'T' }, [
    { pathId: 'SDA-1', name: 'x', tcDirectMin: null, segments: [], tcMin: null },
  ]);
  assert.ok(!html.includes('landscape'));
});

test('renderPeakDischargeSdaSheet: renders 2-yr and 15-yr blocks per SDA', () => {
  const rows = [{
    areaId:'SDA-1', areaSf:43560, tcHr:0.5, cnPre:70, cnPost:86,
    qu2yrPre:450, qu2yrPost:527, qPre2yr:0.793, qPost2yr:1.783, qpPre2yr:0.558, qpPost2yr:1.469,
    qu15yrPre:498, qu15yrPost:529, qPre15yr:2.208, qPost15yr:3.682, qpPre15yr:1.720, qpPost15yr:3.044,
  }];
  const html = renderPeakDischargeSdaSheet({ name:'T', number:'T-001' }, rows);
  assert.ok(html.includes('SDA-1'));
  assert.ok(html.includes('2-yr'));
  assert.ok(html.includes('15-yr'));
  assert.ok(!html.includes('landscape'));
});

test('renderPeakDischargeCdaSheet: includes CDA_ID and SDA_ID join columns', () => {
  const rows = [{
    areaId:'CDA-1', sdaId:'SDA-1', areaSf:21780, tcHr:0.3, cnPre:70, cnPost:98,
    qu2yrPre:587, qu2yrPost:676, qPre2yr:0.793, qPost2yr:2.908, qpPre2yr:0.364, qpPost2yr:1.536,
    qu15yrPre:642, qu15yrPost:676, qPre15yr:2.208, qPost15yr:4.993, qpPre15yr:1.107, qpPost15yr:2.637,
  }];
  const html = renderPeakDischargeCdaSheet({ name:'T', number:'T-001' }, rows);
  assert.ok(html.includes('CDA_ID'));
  assert.ok(html.includes('SDA_ID'));
  assert.ok(html.includes('CDA-1'));
  assert.ok(html.includes('SDA-1'));
  assert.ok(html.includes('Peak Discharge — CDA'));
  assert.ok(!html.includes('landscape'));
});

test('renderPeakDischargeCdaSheet: null sdaId renders an em-dash', () => {
  const rows = [{
    areaId:'CDA-1', sdaId:null, areaSf:21780, tcHr:0.3, cnPre:70, cnPost:98,
    qu2yrPre:587, qu2yrPost:676, qPre2yr:0.793, qPost2yr:2.908, qpPre2yr:0.364, qpPost2yr:1.536,
    qu15yrPre:642, qu15yrPost:676, qPre15yr:2.208, qPost15yr:4.993, qpPre15yr:1.107, qpPost15yr:2.637,
  }];
  const html = renderPeakDischargeCdaSheet({ name:'T', number:'T-001' }, rows);
  assert.ok(html.includes('—'));
});

// ─── 2020 DOEE CDA-level detention (BMP-adjusted) ──────────────────────────

import { renderDoeeDetentionBmpSheet } from '../src/render.mjs';

test('renderDoeeDetentionBmpSheet: 3 storm blocks, portrait, plain-text triggers', () => {
  const rows = [{
    cdaId: 'CDA-1', bmpName: 'BMP-1', sdaId: 'SDA-1',
    cnPre: 65, cnPost: 85, daSf: 10000, bmpSvCf: 100,
    storms: [
      { label: '2-yr',   rainIn: 3.14, qPreIn: 0.5, qPostIn: 1.8, adjQIn: 1.68, adjCn: 82, detRequired: 'Yes' },
      { label: '15-yr',  rainIn: 5.23, qPreIn: 1.5, qPostIn: 3.2, adjQIn: 3.08, adjCn: 86, detRequired: 'Yes' },
      { label: '100-yr', rainIn: 7.00, qPreIn: 2.7, qPostIn: 4.5, adjQIn: 4.38, adjCn: 88, detRequired: '—' },
    ],
  }];
  const html = renderDoeeDetentionBmpSheet({ name: 'T', number: 'T-001' }, rows);
  assert.ok(html.includes('CDA-1'));
  assert.ok(html.includes('2-yr'));
  assert.ok(html.includes('15-yr'));
  assert.ok(html.includes('100-yr'));
  assert.ok(html.includes('Yes'));
  assert.ok(html.includes('class="calc-sheet"'));
  assert.ok(!html.includes('landscape'));
  assert.ok(!html.includes('<span'));
});

test('renderEisaTimestepSheet: summary + hourly pages, portrait, plain text', () => {
  const trace = {
    lossModelUsed: 'horton',
    timeSteps: Array.from({ length: 240 }, (_, i) => ({
      tMin: i * 6, rainIn: 1.7 / 240, infilIn: 0.003,
      excessPreIn: 0.002, excessPostIn: 0.005,
      bmpStorageUsedCf: 1.25, netPostIn: 0.004,
    })),
    areaSf: { pre: 10000, post: 10000 },
    bmpSvCf: 500, bmpSvUsedCf: 300, stepMin: 6,
    peaks: { preIn: 0.02, postIn: 0.05, postWithBmpIn: 0.04 },
    totals: { preCf: 100, postCf: 300, netPostCf: 250 },
  };
  const pages = renderEisaTimestepSheet({ name: 'T', number: 'T-001' }, trace);
  assert.equal(pages.length, 2);
  const html = pages.join('');
  assert.ok(html.includes('Direct Determination Timestep'));
  assert.ok(html.includes('horton'));
  assert.ok(html.includes('Peak'));
  assert.ok(html.includes('HOURLY SUMMARY'));
  assert.ok(html.includes('class="calc-sheet"'));
  assert.ok(!html.includes('landscape'));
  assert.ok(!html.includes('<span'));
  assert.deepEqual(renderEisaTimestepSheet({ name: 'T' }, { timeSteps: [] }), []);
});

test('renderEisaTimestepSheet: hourly roll-up has 24 buckets totalling the storm', () => {
  const trace = {
    lossModelUsed: 'horton',
    timeSteps: Array.from({ length: 240 }, (_, i) => ({
      tMin: i * 6, rainIn: 1.7 / 240, infilIn: 0.003,
      excessPreIn: 0.002, excessPostIn: 0.005,
      bmpStorageUsedCf: 1.25, netPostIn: 0.004,
    })),
    areaSf: { pre: 10000, post: 10000 },
    bmpSvCf: 500, bmpSvUsedCf: 300, stepMin: 6,
    peaks: { preIn: 0.02, postIn: 0.05, postWithBmpIn: 0.04 },
    totals: { preCf: 100, postCf: 300, netPostCf: 250 },
  };
  const [, detail] = renderEisaTimestepSheet({ name: 'T', number: 'T-001' }, trace);

  // Exactly the 24 data rows, and no more, in the hourly table's tbody.
  const tbody = detail.slice(detail.indexOf('<tbody>') + 7, detail.indexOf('</tbody>'));
  const cells = [...tbody.matchAll(/<tr>(.*?)<\/tr>/g)].map(m =>
    [...m[1].matchAll(/<td>(.*?)<\/td>/g)].map(c => c[1]));
  assert.equal(cells.length, 24);
  assert.deepEqual(cells.map(r => r[0]), Array.from({ length: 24 }, (_, i) => String(i)));
  assert.ok(detail.includes('<td>0</td>'), 'first hour label 0 present');
  assert.ok(detail.includes('<td>23</td>'), 'last hour label 23 present');

  const colSum = (idx) => cells.reduce((s, r) => s + Number(r[idx].replace(/,/g, '')), 0);
  assert.ok(Math.abs(colSum(1) - 1.7) < 0.01, `rain sum ${colSum(1)} ~= 1.7 in`);
  assert.ok(Math.abs(colSum(5) - trace.bmpSvUsedCf) < 1,
    `BMP-used sum ${colSum(5)} ~= ${trace.bmpSvUsedCf} CF`);

  // Uniform per-step rain/BMP use means every hour must aggregate exactly ten
  // six-minute steps. This pins the bucket boundaries: shifting them by even
  // one step (e.g. floor -> ceil) changes these per-hour values.
  assert.ok(cells.every(r => r[1] === '0.071'),
    `each hour holds ten 6-min rain steps: ${cells.map(r => r[1]).join(',')}`);
  assert.ok(cells.every(r => r[5] === '12.5'),
    `each hour holds ten 6-min BMP steps: ${cells.map(r => r[5]).join(',')}`);
});

// ─── TwoMethods sample: DOEE Eq 3.23 vs check-dam wedge (Actual) ─────────────
import { readFile as _tmReadFile } from 'node:fs/promises';
import { fileURLToPath as _tmFileUrl } from 'node:url';
import { dirname as _tmDirname, join as _tmJoin } from 'node:path';
import { parseWorkbook as _tmParse } from '../src/parse.mjs';

const _tmDir = _tmDirname(_tmFileUrl(import.meta.url));
const _TM_XLSX = new Function(
  (await _tmReadFile(_tmJoin(_tmDir, '..', 'lib', 'sheetjs-bundle.js'), 'utf8')) + '; return XLSX;')();
const _tm = _tmParse(_TM_XLSX.read(new Uint8Array(await _tmReadFile(
  _tmJoin(_tmDir, '..', '..', 'SW_Required_Provided_DOEE_EISA438_SAMPLE_TwoMethods.xlsx'))), { type: 'array' }));
const _tmPage = (name) => renderBmpSheets(_tm.project,
  _tm.bmps.filter(b => b.name === name), _tm.cdas, _tm.params)[0];
const DEVIATION_NOTE = 'Actual mode replaces DOEE’s SA_avg × d_pond with check-dam wedge storage';

test('TwoMethods Actual swale: wedge (truncated) drives Sv, DOEE line still shown, deviation note', () => {
  const html = _tmPage('BMP-04-SW-ACT');
  assert.ok(html.includes('589'), 'Actual Sv 589.36');
  assert.ok(html.includes('256'), 'wedge 256');
  assert.ok(html.includes('893'), 'DOEE Sv shown for comparison');
  assert.ok(html.includes('560'), 'DOEE SA_avg·d_pond 560');
  assert.ok(/truncated/i.test(html));
  assert.ok(html.includes('X_cd &lt; H/S') || html.includes('X_cd < H/S'), 'branch reason');
  assert.ok(html.includes('Eq. 3.23'));
  assert.ok(html.includes(DEVIATION_NOTE), 'deviation note');
  assert.ok(html.includes('confirm acceptance with the DOEE reviewer'));
});

test('TwoMethods DOEE swale: Eq 3.23 drives Sv, no deviation note', () => {
  const html = _tmPage('BMP-03-SW-DOEE');
  assert.ok(html.includes('893'));
  assert.ok(html.includes('560'));
  assert.ok(html.includes('Eq. 3.23'));
  assert.ok(!html.includes(DEVIATION_NOTE));
  assert.ok(!html.includes('NaN'));
});

test('TwoMethods bio: DOEE Eq 3.5 with mulch and choker terms', () => {
  const html = _tmPage('BMP-01-BIO-A');
  assert.ok(html.includes('Eq. 3.5'));
  assert.ok(html.includes('d_mulch'));
  assert.ok(html.includes('d_choker'));
  assert.ok(html.includes('SA_avg'));
  assert.ok(html.includes('234'));
});

test('Swale freeboard detail uses per-end tops; no NaN with only top-bank / curb-cut', () => {
  const bmps = [{
    name: 'S-FB', sdaId: 'SDA-1', cdaId: null, type: 'Dry Swale', subType: '—',
    swale: { saTop: 400, saBot: 400, dMedia: 2, dGravel: 0.5, dPond: 1,
      length: 100, bottomWidth: 4, invUs: 100, invDs: 98, checkDamHeight: 1, checkDamSpacing: 50,
      topBankUs: 101.8, curbCutUs: 102.5, topUs: null, topDs: null, topBankDs: null, head15: 0.1 },
  }];
  // PARAMS row supplied explicitly: an unmatched Type/Sub-Type now renders the
  // no-credit page (template behaviour) instead of a default design.
  const params = { bmpDesign: { 'Dry Swale / —': { nMedia: 0.25, nGravel: 0.4, retMultiplier: 0.6 } }, treeCredits: {} };
  const html = renderBmpSheets(sampleProject, bmps, [], params)[0];
  assert.ok(html.includes('FREEBOARD'));
  assert.ok(!html.includes('NaN'));
  assert.ok(html.includes('0.70'), 'US: 101.8 − (100 + 1 + 0.1) = 0.70');
  assert.ok(!html.includes('-101') && !html.includes('−101'), 'blank top-grade must not read as 0');
  assert.ok(/DS freeboard[^<]*—/.test(html), 'DS end without tops shows a dash');
});

test('Bio page adds tree credit on a mixed row; cap = 1.7/12 × Rv-weighted CDA cover', () => {
  const bmps = [{
    name: 'B-T', sdaId: 'SDA-1', cdaId: 'CDA-1', type: 'Bioretention', subType: 'Enhanced',
    bio: { saTop: 100, saBot: 100, dMedia: 2, dGravel: 1, dPond: 0.5 },
    trees: { plantedSmall: 0, plantedLarge: 2, preservedSmall: 0, preservedLarge: 0, preservedSpecial: 0, preservedHeritage: 0 },
  }];
  const cdas = [{ cdaId: 'CDA-1', landUse: 'Impervious Vehicular', postIn: 3000 },
                { cdaId: 'CDA-1', landUse: 'BMP', postIn: 1000 }];
  const params = { bmpDesign: { 'Bioretention / Enhanced': { nMedia: 0.25, nGravel: 0.4, retMultiplier: 1 } },
    treeCredits: { 'T-1 Large': 10 } };
  const html = renderBmpSheets(sampleProject, bmps, cdas, params)[0];
  // Sv = 100·(2·0.25 + 1·0.4) + 100·0.5 = 140; Rv = 140 + 20 = 160; cap = 1.7/12·0.95·4000 = 538.33
  assert.ok(html.includes('Tree credit'));
  assert.ok(html.includes('160'));
  assert.ok(html.includes('538.33'), 'cap = 1.7/12 × 0.95 × 4000');
  assert.ok(html.includes('0.95 × 3000'), 'cap substitution shows the Rv weights');
});

test('Bio page: tree credit is added after the cap (official col T, trees uncapped)', () => {
  const bmps = [{
    name: 'B-T', sdaId: 'SDA-1', cdaId: 'CDA-1', type: 'Bioretention', subType: 'Enhanced',
    bio: { saTop: 100, saBot: 100, dMedia: 2, dGravel: 1, dPond: 0.5 },
    trees: { plantedSmall: 0, plantedLarge: 2, preservedSmall: 0, preservedLarge: 0, preservedSpecial: 0, preservedHeritage: 0 },
  }];
  // cap = 1.7/12 × (0.95 × 600 + 0.25 × 400) = 94.92 < structural 140
  const cdas = [{ cdaId: 'CDA-1', landUse: 'Impervious Non-Vehicular', postIn: 600 },
                { cdaId: 'CDA-1', landUse: 'Compacted (Open Space)', postIn: 400 },
                { cdaId: 'CDA-1', landUse: 'Natural (Woods)', postIn: 500 }];
  const params = { bmpDesign: { 'Bioretention / Enhanced': { nMedia: 0.25, nGravel: 0.4, retMultiplier: 1 } },
    treeCredits: { 'T-1 Large': 10 } };
  const html = renderBmpSheets(sampleProject, bmps, cdas, params)[0];
  assert.ok(html.includes('94.92'), 'Max Credit');
  assert.ok(html.includes('min(140.00, 94.92) + 20.00 = 114.92'), 'structural capped, then + tree credit');
});

test('PP page shows Ksat·t_f term, HSG default and drawdown', () => {
  const bmps = [{
    name: 'P-1', sdaId: 'SDA-1', cdaId: 'CDA-1', type: 'Permeable Pavement', subType: 'Enhanced',
    pp: { sa: 1000, dReservoir: 1, dSump: 0, ksat: null },
  }];
  const cdas = [{ cdaId: 'CDA-1', postIn: 5000, hsg: 'C' }];
  const params = { bmpDesign: { 'Permeable Pavement / Enhanced': { nReservoir: 0.4, retMultiplier: 1 } },
    treeCredits: {}, ksatByHsg: { A: 4.8, B: 1, C: 0.2, D: 0.06 } };
  const html = renderBmpSheets(sampleProject, bmps, cdas, params)[0];
  assert.ok(html.includes('Ksat'));
  assert.ok(html.includes('t_f') || html.includes('tf'));
  assert.ok(/HSG C/.test(html), 'Ksat defaulted from HSG C');
  assert.ok(/[Dd]rawdown/.test(html));
});

test('PP page: Underdrained Enhanced drawdown uses d_sump (DOEE Eq 3.3)', () => {
  const bmps = [{
    name: 'P-UD', sdaId: 'SDA-1', cdaId: null, type: 'Permeable Pavement', subType: 'Underdrained Enhanced',
    pp: { sa: 1000, dReservoir: 1.5, dSump: 0.5, ksat: 0.5 },
  }];
  const params = { bmpDesign: { 'Permeable Pavement / Underdrained Enhanced': { nReservoir: 0.4, retMultiplier: 0.6 } },
    treeCredits: {}, ksatByHsg: {} };
  const html = renderBmpSheets(sampleProject, bmps, [], params)[0];
  assert.ok(html.includes('d_sump × η_r / Ksat'), 'drawdown formula names d_sump');
  assert.ok(html.includes('= 0.5 × 0.4 / 0.5 = 0.40 d'), '0.5 × 0.4 / 0.5 = 0.40 d, not dp 1.20 d');
});

test('PP page: Standard credits Rv = 5·A_p/100 and shows drawdown not applicable', () => {
  const bmps = [{
    name: 'P-S', sdaId: 'SDA-1', cdaId: null, type: 'Permeable Pavement', subType: 'Standard',
    pp: { sa: 1000, dReservoir: 1, dSump: 0, ksat: 0.5 },
  }];
  const params = { bmpDesign: { 'Permeable Pavement / Standard': { nReservoir: 0.4, retMultiplier: '—', maxDrawdownDays: '—' } },
    treeCredits: {}, ksatByHsg: {} };
  const html = renderBmpSheets(sampleProject, bmps, [], params)[0];
  assert.ok(!html.includes('not in PARAMS'), 'no no-credit page');
  assert.ok(html.includes('5 × Ap / 100'), 'Rv formula 5·Ap/100');
  assert.ok(/Standard: DOEE credits Rv = 5·A_p\/100/.test(html), 'Standard note');
  assert.ok(/[Dd]rawdown[^<]*[Nn]ot applicable/.test(html), 'drawdown N/A');
  assert.ok(!html.includes('= 1 × 0.4 / 0.5'), 'no drawdown number');
});

test('Dry Swale page: freeboard not checked when H_cd blank; blank-invert end shows a dash', () => {
  const base = { saTop: 400, saBot: 400, dMedia: 2, dGravel: 0.5, dPond: 1,
    length: 100, bottomWidth: 4, invUs: 100, invDs: null, checkDamSpacing: 50,
    topUs: 101.8, topDs: 101.5, head15: 0 };
  const params = { bmpDesign: { 'Dry Swale / —': { nMedia: 0.25, nGravel: 0.4, retMultiplier: 0.6 } }, treeCredits: {} };
  const mk = (s) => renderBmpSheets(sampleProject,
    [{ name: 'S-NC', sdaId: 'SDA-1', cdaId: null, type: 'Dry Swale', subType: '—', swale: s }], [], params)[0];
  const noH = mk({ ...base, checkDamHeight: null });
  assert.ok(noH.includes('Freeboard not checked'), 'blank H_cd → not checked');
  const oneEnd = mk({ ...base, checkDamHeight: 1 });
  assert.ok(oneEnd.includes('0.80'), 'US: 101.8 − (100 + 1 + 0) = 0.80');
  assert.ok(/DS freeboard[^<]*—/.test(oneEnd), 'DS end with blank invert shows a dash');
  assert.ok(!oneEnd.includes('101.50 − 1.00'), 'blank DS invert must not read as 0');
});

test('renderBmpSheets: Type/Sub-Type not in PARAMS → no-credit page with warning', () => {
  const bmps = [{ name: 'SW-X', sdaId: 'SDA-1', cdaId: null, type: 'Dry Swale', subType: '',
    swale: { saTop: 400, saBot: 400, dMedia: 2, dGravel: 0.5, dPond: 1, method: 'DOEE' } }];
  const params = { bmpDesign: { 'Dry Swale / —': { nMedia: 0.25, nGravel: 0.4, retMultiplier: 0.6 } }, treeCredits: {} };
  const html = renderBmpSheets(sampleProject, bmps, [], params)[0];
  assert.ok(html.includes("SW-X: Type/Sub-Type 'Dry Swale / ' not in PARAMS — no credit"));
  assert.ok(/Sv[^<]*0\.00 cf/.test(html) || html.includes('0 cf'), 'Sv shown as 0');
  assert.ok(!html.includes('STORAGE VOLUME — DOEE'), 'no DOEE trace with fallback porosities');
});

test('Dry Swale Actual note: wedge assumes a rectangular channel (conservative)', () => {
  const bmps = [{ name: 'S-A', sdaId: 'SDA-1', cdaId: null, type: 'Dry Swale', subType: '—',
    swale: { saTop: 400, saBot: 400, dMedia: 2, dGravel: 0.5, dPond: 1, method: 'Actual',
      length: 100, bottomWidth: 4, invUs: 100, invDs: 98, checkDamHeight: 1, checkDamSpacing: 50 } }];
  const params = { bmpDesign: { 'Dry Swale / —': { nMedia: 0.25, nGravel: 0.4, retMultiplier: 0.6 } }, treeCredits: {} };
  const html = renderBmpSheets(sampleProject, bmps, [], params)[0];
  assert.ok(html.includes('The wedge assumes a rectangular channel of bottom width w_s (side slopes ignored), so it is conservative relative to the trapezoidal section.'));
});

// ─── Treatment trains + one CDA per structural BMP ──────────────────────────
const _tmAll = (name) => renderBmpSheets(_tm.project,
  _tm.bmps.filter(b => b.name === name), _tm.cdas, _tm.params, _tm.bmps)[0];

test('TwoMethods DOEE swale page: P, Q from BIO-A, R, Rv applied', () => {
  const html = _tmAll('BMP-03-SW-DOEE');
  assert.ok(html.includes('treatment train'), 'train step title');
  assert.ok(html.includes('BMP-01-BIO-A'), 'lists the upstream BMP');
  assert.ok(html.includes('189.56'), 'Q');
  assert.ok(html.includes('269.17'), 'P');
  assert.ok(html.includes('458.73'), 'R and Rv applied');
  assert.ok(html.includes("col Q") && html.includes('col R'));
});

test('TwoMethods bio page: remaining volume → downstream swale', () => {
  const html = _tmAll('BMP-01-BIO-A');
  assert.ok(html.includes('189.56'), 'U');
  assert.ok(html.includes('→ BMP-03-SW-DOEE'));
  assert.ok(html.includes('col U'));
});

test('BMP page warns on a shared CDA and on a bad Downstream BMP', () => {
  const bmps = _tm.bmps.map(b => b.name === 'BMP-02-BIO-B'
    ? { ...b, cdaId: 'CDA-1', downstream: 'Nope' } : b);
  const html = renderBmpSheets(_tm.project, bmps.filter(b => b.name === 'BMP-02-BIO-B'),
    _tm.cdas, _tm.params, bmps)[0];
  assert.ok(html.includes('⚠ CDA shared with another BMP'));
  assert.ok(html.includes('⚠ Downstream BMP not found'));
});

test('Executive Summary lists BMP warnings when given', () => {
  const html = renderExecutiveSummarySheet({ name: 'X' },
    { pre: {}, post: {}, impPctPre: 0, impPctPost: 0 }, [], null, null, 'No',
    ['A: ⚠ CDA shared with another BMP (CDA-1)']);
  assert.ok(html.includes('BMP WARNINGS'));
  assert.ok(html.includes('A: ⚠ CDA shared with another BMP (CDA-1)'));
  const none = renderExecutiveSummarySheet({ name: 'X' },
    { pre: {}, post: {}, impPctPre: 0, impPctPost: 0 }, [], null, null, 'No');
  assert.ok(!none.includes('BMP WARNINGS'));
});

test('renderBmpSheets: Bio Enhanced page shows the official 72-hour check (C68–C73)', () => {
  const mk = (ksat) => [{
    name: 'B-1', sdaId: 'SDA-1', cdaId: 'CDA-1', type: 'Bioretention', subType: 'Enhanced',
    bio: { saTop: 100, saBot: 100, dTopsoil: 0, dMedia: 2, dChoker: 0, dGravel: 1,
           underdrain: 'N', dSump: 1, dPond: 0.5, ksat },
  }];
  const cdas = [{ cdaId: 'CDA-1', landUse: 'Impervious Vehicular', postIn: 2000 }];
  const params = { bmpDesign: { 'Bioretention / Enhanced': { nMedia: 0.25, nGravel: 0.4, retMultiplier: 1.0 } }, treeCredits: {} };
  // Sv = 100·(2·0.25 + 1·0.4) + 100·0.5 = 140 cf; Sv_infiltrate = 100·Ksat·3.
  const pass = renderBmpSheets(sampleProject, mk(1), cdas, params)[0];
  assert.ok(pass.includes('72-HOUR'));
  assert.ok(pass.includes('Drains within 72 hours'));
  assert.ok(pass.includes('300.00'));
  const fail = renderBmpSheets(sampleProject, mk(0.2), cdas, params)[0];
  assert.ok(fail.includes('Exceeds 72 hours'));
  assert.ok(fail.includes('60.00'));
});

test('renderBmpSheets: no 72-hour block for Standard bioretention or old layouts', () => {
  const cdas = [{ cdaId: 'CDA-1', landUse: 'Impervious Vehicular', postIn: 2000 }];
  const params = { bmpDesign: {
    'Bioretention / Standard': { nMedia: 0.25, nGravel: 0.4, retMultiplier: 0.6 },
    'Bioretention / Enhanced': { nMedia: 0.25, nGravel: 0.4, retMultiplier: 1.0 } }, treeCredits: {} };
  const bio = { saTop: 100, saBot: 100, dMedia: 2, dGravel: 1, dPond: 0.5, ksat: 1 };
  const std = renderBmpSheets(sampleProject, [{ name: 'B-1', sdaId: 'SDA-1', cdaId: 'CDA-1',
    type: 'Bioretention', subType: 'Standard', bio: { ...bio, underdrain: 'N' } }], cdas, params)[0];
  assert.ok(!std.includes('72-HOUR'));
  // Old 57/66-col layouts have no Underdrain / Ksat columns (no `underdrain` key).
  const old = renderBmpSheets(sampleProject, [{ name: 'B-2', sdaId: 'SDA-1', cdaId: 'CDA-1',
    type: 'Bioretention', subType: 'Enhanced', bio }], cdas, params)[0];
  assert.ok(!old.includes('72-HOUR'));
});

test('PP page: a null Ret. Multiplier (PARAMS em-dash) shows "—", never "null"', () => {
  const bmps = [{
    name: 'P-S', sdaId: 'SDA-1', cdaId: null, type: 'Permeable Pavement', subType: 'Standard',
    pp: { sa: 1000, dReservoir: 1, dSump: 0, ksat: 0.5 },
  }];
  const params = { bmpDesign: { 'Permeable Pavement / Standard': { nReservoir: 0.4, retMultiplier: null, maxDrawdownDays: null } },
    treeCredits: {}, ksatByHsg: {} };
  const html = renderBmpSheets(sampleProject, bmps, [], params)[0];
  assert.ok(!html.includes('null'), 'no "null" text');
  assert.ok(html.includes('5 × Ap / 100'));
});
