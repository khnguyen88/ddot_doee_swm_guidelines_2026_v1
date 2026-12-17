import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  renderCoverPage, renderComplianceLandscapePage, renderProjectTriggersPage,
  renderSiteDaPage, renderSdaCdaExplainedPage, renderRvValuesPage, renderSwrvPerSdaPage,
} from '../src/render-edu.mjs';
import { siteAggregateLandCover } from '../src/calc.mjs';

export const sampleProject = {
  name: 'Minnesota Ave', number: 'DTA-ABC', trigger: 'MLD',
  totalLod: 150000, rainfallIn: 1.2, eisa: 'Yes', ms4: 'Non-tidal MS4',
};

export const sampleSdas = [
  { sdaId: 'SDA-1', inProw: 'Yes', landUse: 'Impervious Vehicular', hsg: 'D',
    preIn: 5000, preOut: 0, postIn: 4000, postOut: 0 },
  { sdaId: 'SDA-1', inProw: 'Yes', landUse: 'Natural (Woods)', hsg: 'C',
    preIn: 2000, preOut: 0, postIn: 1000, postOut: 0 },
  { sdaId: 'SDA-2', inProw: 'No', landUse: 'Impervious Non-Vehicular', hsg: 'D',
    preIn: 0, preOut: 0, postIn: 3000, postOut: 500 },
];

export const sampleCdas = [
  { cdaId: 'CDA-1', sdaId: 'SDA-1', landUse: 'Impervious Vehicular',
    preIn: 3000, preOut: 0, postIn: 2500, postOut: 0 },
];

export const sampleParams = {
  rv: { 'Impervious Vehicular': 0.95, 'Natural (Woods)': 0.0,
        'Compacted (Open Space)': 0.25, 'Impervious Non-Vehicular': 0.95, 'BMP': 0.95 },
};

test('renderCoverPage: shows project info and the "what this teaches" overview', () => {
  const html = renderCoverPage(sampleProject, ['Cover', 'Compliance Landscape', 'EISA 438']);
  assert.ok(html.includes('SWM Education'));
  assert.ok(html.includes('Minnesota Ave'));
  assert.ok(html.includes('DTA-ABC'));
  assert.ok(html.includes('Walkthrough contents'));
  assert.ok(html.includes('Compliance Landscape'));
  assert.ok(html.includes('Sewer system (MS4 / CSS)'));
  assert.ok(html.includes('Non-tidal MS4'));
});

test('renderComplianceLandscapePage: lists 21 DCMR, EISA 438, DDOT MEP', () => {
  const html = renderComplianceLandscapePage(sampleProject);
  assert.ok(html.includes('21 DCMR'));
  assert.ok(html.includes('EISA'));
  assert.ok(html.includes('DDOT'));
  assert.ok(html.includes('MEP'));
  assert.ok(html.includes('Overview'));
  assert.ok(html.includes('Why it matters'));
  assert.ok(html.includes('Sewer system (MS4 / CSS)'));
  assert.ok(html.includes('Non-tidal MS4'));
});

test('renderProjectTriggersPage: lights the row matching project.trigger', () => {
  const html = renderProjectTriggersPage({ ...sampleProject, trigger: 'MLD' });
  assert.ok(html.includes('MLD'));
  assert.ok(html.includes('✓')); // trigger-matched row has a checkmark
});

test('renderSiteDaPage: shows aggregate pre vs post and impervious %', () => {
  const agg = siteAggregateLandCover(sampleSdas);
  const html = renderSiteDaPage({ ...sampleProject }, agg);
  assert.ok(html.includes('Site Drainage Area'));
  assert.ok(html.includes('Overview'));
  assert.ok(html.includes('Impervious'));
  assert.ok(html.includes('%'));
});

test('renderSdaCdaExplainedPage: explains compliance unit vs contributing area', () => {
  const html = renderSdaCdaExplainedPage(sampleProject);
  assert.ok(html.includes('SDA'));
  assert.ok(html.includes('CDA'));
  assert.ok(html.includes('1.7'));
  assert.ok(html.includes('compliance unit') || html.includes('per SDA'));
});

test('renderRvValuesPage: shows Rv table with 0.95 / 0.25 / 0.00', () => {
  const html = renderRvValuesPage(sampleParams);
  assert.ok(html.includes('0.95'));
  assert.ok(html.includes('0.25'));
  assert.ok(html.includes('0.00') || html.includes('0'));
});

test('renderRvValuesPage: BMP surface counts as impervious cover (Rv 0.95, DOEE Ch. 2)', () => {
  const html = renderRvValuesPage(sampleParams);
  const row = html.slice(html.indexOf('BMP (as land cover)'));
  assert.match(row.slice(0, 400), /0\.95/);
  assert.match(row.slice(0, 400), /impervious cover/i);
  assert.ok(!html.includes('zero contribution'), 'BMP surface is not a zero-Rv cover');
});

test('renderSwrvPerSdaPage: walks through SWRv formula per SDA', () => {
  const html = renderSwrvPerSdaPage(sampleProject, sampleSdas, sampleParams);
  assert.ok(html.includes('SWRv'));
  assert.ok(html.includes('P × ΣA·Rv') || html.includes('P/12'));
  assert.ok(html.includes('SDA-1'));
});

import {
  renderBmpCatalogPage, renderPpSizingPage, renderBioSizingPage,
  renderTreeCreditPage, renderRvProvidedPage,
} from '../src/render-edu.mjs';

export const sampleBmps = [
  { name: 'BMP-02-B', sdaId: 'SDA-1', cdaId: 'CDA-1', type: 'Permeable Pavement',
    subType: 'Enhanced', pp: { sa: 150, dReservoir: 1 } },
  { name: 'BMP-02-A', sdaId: 'SDA-1', cdaId: 'CDA-1', type: 'Bioretention',
    subType: 'Enhanced', bio: { saTop: 210, saBot: 210, dMedia: 2, dGravel: 0.5, dPond: 0.5 } },
  { name: 'BMP-04-T', sdaId: 'SDA-1', type: 'Planted Trees',
    trees: { plantedSmall: 0, plantedLarge: 2, preservedSmall: 0, preservedLarge: 0,
             preservedSpecial: 0, preservedHeritage: 0 } },
];
export const bmpParams = {
  bmpDesign: {
    'Permeable Pavement / Enhanced': { nReservoir: 0.4, retMultiplier: 1.0 },
    'Bioretention / Enhanced':       { nMedia: 0.4, nGravel: 0.4, retMultiplier: 1.0 },
  },
  treeCredits: { 'T-1 Large': 30 },
};

test('renderBmpCatalogPage: lists the BMP types present in project', () => {
  const html = renderBmpCatalogPage(sampleProject, sampleBmps);
  assert.ok(html.includes('Permeable Pavement'));
  assert.ok(html.includes('Bioretention'));
  assert.ok(html.includes('Planted Trees'));
  assert.ok(html.includes('BMP-02-A'));
});

test('renderPpSizingPage: shows Sv formula + per-BMP numeric trace', () => {
  const html = renderPpSizingPage(sampleProject, sampleBmps, sampleCdas, bmpParams);
  assert.ok(html.includes('Sv = A_p × (d_p × η_r + Ksat × t_f)'));
  assert.ok(html.includes('BMP-02-B'));
  assert.ok(html.includes('150'));
  assert.ok(html.includes('60'));  // Sv = 150*1*0.4 = 60
});

test('renderBioSizingPage: shows the three-layer Sv formula + trace', () => {
  const html = renderBioSizingPage(sampleProject, sampleBmps, sampleCdas, bmpParams);
  assert.ok(html.includes('d_media'));
  assert.ok(html.includes('d_gravel'));
  assert.ok(html.includes('d_pond'));
  assert.ok(html.includes('BMP-02-A'));
});

test('renderTreeCreditPage: shows the credit per tree-type table', () => {
  const html = renderTreeCreditPage(sampleProject, sampleBmps, bmpParams);
  assert.ok(html.includes('T-1 Large'));
  assert.ok(html.includes('BMP-04-T'));
  assert.ok(html.includes('30'));  // credit = 30 cf
});

test('renderRvProvidedPage: rolls up Rv per SDA', () => {
  const html = renderRvProvidedPage(sampleProject, sampleBmps, sampleCdas, bmpParams);
  assert.ok(html.includes('SDA-1'));
  assert.ok(html.includes('Rv Provided'));
});

import { renderMepEduPage, renderEisaIntroPage } from '../src/render-edu.mjs';

test('renderMepEduPage: shows 4-step process + per-PROW-SDA table', () => {
  const html = renderMepEduPage(sampleProject, sampleSdas, sampleBmps, sampleCdas, bmpParams);
  assert.ok(html.includes('4-Step') || html.includes('4-STEP') || html.includes('Step 1'));
  assert.ok(html.includes('Step 1'));
  assert.ok(html.includes('SDA-1'));
  assert.ok(html.includes('MEP'));
});

test('renderMepEduPage: "No PROW SDAs" when none in PROW', () => {
  const noProw = [{ sdaId: 'SDA-X', inProw: 'No', landUse: 'Impervious Vehicular', hsg: 'D',
    preIn: 0, preOut: 0, postIn: 1000, postOut: 0 }];
  const html = renderMepEduPage(sampleProject, noProw, [], [], bmpParams);
  assert.ok(html.includes('No PROW SDAs'));
});

test('renderEisaIntroPage: explains 95th percentile + 1.7"', () => {
  const html = renderEisaIntroPage(sampleProject);
  assert.ok(html.includes('95th'));
  assert.ok(html.includes('1.7'));
  assert.ok(html.includes('METF'));
});

import {
  renderEisaDirectEduPage, renderEisaTr55EduPage,
  renderEisaTr16EduPage, renderEisaComparisonEduPage,
} from '../src/render-edu.mjs';
import {
  eisaDirectVolumeTraceCf, tr55VolumeTraceCf, HORTON_INFIL_LOSS_B, HORTON_INFIL_LOSS_C,
} from '../src/calc.mjs';
import { renderDetentionEduPage, renderSiteComplianceEduPage } from '../src/render-edu.mjs';
import { detentionSummary, swrvVolume } from '../src/calc.mjs';

const eisaRows = [
  { area: 10000, landUse: 'Impervious Vehicular', hsg: 'D' },
  { area:  5000, landUse: 'Natural (Woods)',      hsg: 'C' },
];

test('renderEisaDirectEduPage: shows depression + Horton with numerical constants', () => {
  const pre  = eisaDirectVolumeTraceCf(eisaRows, 1.7);
  const post = eisaDirectVolumeTraceCf(eisaRows, 1.7);
  const html = renderEisaDirectEduPage(sampleProject, pre, post);
  assert.ok(html.includes('Direct Determination'));
  assert.ok(html.includes('0.1'));                 // depression (impervious)
  assert.ok(html.includes('0.2'));                 // depression (pervious)
  assert.ok(html.includes('Horton'));
  assert.ok(html.includes(HORTON_INFIL_LOSS_B.toFixed(2)));
  assert.ok(html.includes(HORTON_INFIL_LOSS_C.toFixed(2)));
});

test('renderEisaTr55EduPage: derives S / Ia / Q with CN column', () => {
  const pre  = tr55VolumeTraceCf(eisaRows, 1.7);
  const post = tr55VolumeTraceCf(eisaRows, 1.7);
  const html = renderEisaTr55EduPage(sampleProject, pre, post);
  assert.ok(html.includes('S  = 1000'));
  assert.ok(html.includes('Ia'));
  assert.ok(html.includes('CN'));
  assert.ok(html.includes('98'));                  // impervious CN
});

test('renderEisaTr16EduPage: renders lookup table for distinct project CNs with P=1.7 highlighted', () => {
  const parsed = { sdas: eisaRows.map(r => ({ ...r, sdaId: 'SDA-1' })) };
  const paramsForTr16 = {
    cn: {
      'Impervious Vehicular': { A: 98, B: 98, C: 98, D: 98 },
      'Natural (Woods)':      { A: 25, B: 55, C: 70, D: 77 },
    },
  };
  const html = renderEisaTr16EduPage(sampleProject, parsed, paramsForTr16);
  assert.ok(html.includes('CN = 98'));
  assert.ok(html.includes('CN = 70'));
  assert.ok(html.includes('tr16-highlight'));
  assert.ok(html.includes('1.48'));                 // CN 98 at P=1.7
});

test('renderEisaComparisonEduPage: shows all three method totals + BMP storage', () => {
  const bmpStorage = [{ name: 'B-1', type: 'Bioretention', sdaId: 'SDA-1', rvCf: 100 }];
  const html = renderEisaComparisonEduPage(sampleProject,
    { preCf: 100, postCf: 150, deltaCf: 50 },
    { preCf: 110, postCf: 160, deltaCf: 50 },
    { preCf: 108, postCf: 158, deltaCf: 50 },     // TR-16 totals (rounded)
    bmpStorage,
    'Yes',
  );
  assert.ok(html.includes('Direct Determination'));
  assert.ok(html.includes('TR-55'));
  assert.ok(html.includes('TR-16'));
  assert.ok(html.includes('BMP'));
  assert.ok(html.includes('B-1'));
  assert.ok(html.includes('EISA credit (cf)'));
  assert.ok(html.includes('below the underdrain'));
});

test('renderDetentionEduPage: shows SCS CN formula + per-SDA table', () => {
  const params = {
    detention: { p2In: 3.14, p15In: 5.23 },
    detentionCn: { Natural: 70, Compacted: 74, Impervious: 98, BMP: 98 },
  };
  const summary = detentionSummary(sampleSdas, params.detention.p2In, params.detention.p15In, params.detentionCn);
  const html = renderDetentionEduPage(sampleProject, summary, params.detention.p2In, params.detention.p15In);
  assert.ok(html.includes('Detention'));
  assert.ok(html.includes('CN'));
  assert.ok(html.includes('2-yr'));
  assert.ok(html.includes('15-yr'));
});

test('renderSiteComplianceEduPage: per-SDA SWRv required vs provided with status', () => {
  const complianceRows = [
    { sdaId: 'SDA-1', swrvReqCf: 500, rvProvidedCf: 600 },
    { sdaId: 'SDA-2', swrvReqCf: 300, rvProvidedCf: 100 },
  ];
  const html = renderSiteComplianceEduPage(sampleProject, complianceRows);
  assert.ok(html.includes('SDA-1'));
  assert.ok(html.includes('SDA-2'));
  assert.ok(html.includes('SITE TOTAL'));
  assert.ok(html.includes('✓') || html.includes('PASS'));
  assert.ok(html.includes('✗') || html.includes('FAIL'));
});

import { renderTr16AppendixPages, renderGlossaryPage } from '../src/render-edu.mjs';

test('renderTr16AppendixPages: returns array; every CN present somewhere', () => {
  const pages = renderTr16AppendixPages();
  assert.ok(Array.isArray(pages));
  assert.ok(pages.length >= 4);
  const joined = pages.join('');
  for (const cn of [60, 61, 68, 69, 70, 74, 75, 76, 80, 81, 82, 98]) {
    assert.ok(joined.includes(`CN = ${cn}`), `missing CN=${cn} in appendix`);
  }
  // Should be landscape
  for (const p of pages) assert.ok(p.includes('class="calc-sheet landscape"'));
});

test('renderGlossaryPage: contains core terms', () => {
  const html = renderGlossaryPage();
  for (const term of ['SWRv', 'SDA', 'CDA', 'HSG', 'LOD', 'MEP', 'METF', 'PROW',
                      'Ia', 'CN', 'Rv', 'Sv', '95th percentile']) {
    assert.ok(html.includes(term), `glossary missing ${term}`);
  }
});

import { renderArithmeticTrace } from '../src/render-edu.mjs';

test('renderArithmeticTrace: emits <pre> with four-line pattern per step', () => {
  const html = renderArithmeticTrace([
    { label: 'Maximum potential retention', formula: 'S = 1000 / CN − 10', substitution: '1000 / 98 − 10', result: '0.204 in' },
    { label: 'Initial abstraction',         formula: 'Ia = 0.2 × S',         substitution: '0.2 × 0.204',    result: '0.041 in' },
  ]);
  assert.ok(html.includes('<pre'));
  assert.ok(html.includes('Maximum potential retention'));
  assert.ok(html.includes('S = 1000 / CN − 10'));
  assert.ok(html.includes('1000 / 98 − 10'));
  assert.ok(html.includes('0.204 in'));
  assert.ok(html.includes('Initial abstraction'));
});

// ── Task 7.1 — Area_Summary pedagogy page ──────────────────────────────────

import { renderAreaSummaryEduPage } from '../src/render-edu.mjs';
import { buildEduFixture } from './fixtures/edu-fixture.mjs';

test('renderAreaSummaryEduPage: emits all four narrative blocks', () => {
  const { project, areaSummary } = buildEduFixture();
  const html = renderAreaSummaryEduPage(project, areaSummary);
  assert.match(html, /Overview/);
  assert.match(html, /Why it matters/);
  assert.match(html, /Formula/);
  assert.match(html, /Worked/);
});

test('renderAreaSummaryEduPage: renders a per-SDA table with pre+post+SWRv columns', () => {
  const { project, areaSummary } = buildEduFixture();
  const html = renderAreaSummaryEduPage(project, areaSummary);
  assert.ok(html.includes('<table'));
  assert.ok(html.includes('SDA'));
  assert.ok(html.includes('Pre Imp'));
  assert.ok(html.includes('Post Imp'));
  assert.ok(html.includes('Post BMP'));
  assert.ok(html.includes('SWRv'));
});

test('renderAreaSummaryEduPage: includes a Match? column for area reconciliation', () => {
  const { project, areaSummary } = buildEduFixture();
  const html = renderAreaSummaryEduPage(project, areaSummary);
  assert.match(html, /Match\?/);
});

test('renderAreaSummaryEduPage: shows the SDA-1 row from the fixture', () => {
  const { project, areaSummary } = buildEduFixture();
  const html = renderAreaSummaryEduPage(project, areaSummary);
  assert.ok(html.includes('SDA-1'));
  assert.ok(html.includes('21 DCMR'));           // regulatory anchor
});

test('renderAreaSummaryEduPage: empty rollup renders without crashing', () => {
  const html = renderAreaSummaryEduPage(
    { name: 'Empty' },
    { sdaRows: [], cdaRows: [] },
  );
  assert.ok(html.includes('Area Summary'));
});

// ── Task 7.2 — TC_PATH pedagogy page ───────────────────────────────────────

import { renderTcPathEduPage } from '../src/render-edu.mjs';

test('renderTcPathEduPage: emits all four narrative blocks', () => {
  const { project, tcPaths } = buildEduFixture();
  const html = renderTcPathEduPage(project, tcPaths);
  assert.match(html, /Overview/);
  assert.match(html, /Why it matters/);
  assert.match(html, /Formula/);
  assert.match(html, /Worked/);
});

test('renderTcPathEduPage: lists each segment type + Tc total row', () => {
  const { project, tcPaths } = buildEduFixture();
  const html = renderTcPathEduPage(project, tcPaths);
  // fixture contains sheet + shallow + channel on at least one path
  assert.ok(html.includes('sheet'));
  assert.ok(html.includes('shallow'));
  assert.ok(html.includes('channel'));
  // Tc final row (header or label)
  assert.ok(html.toLowerCase().includes('tc'));
  assert.ok(html.includes('Tt'));
});

test('renderTcPathEduPage: cites TR-55 and the 0.1 hr Tc floor', () => {
  const { project, tcPaths } = buildEduFixture();
  const html = renderTcPathEduPage(project, tcPaths);
  assert.ok(html.includes('TR-55'));
  assert.ok(html.includes('0.1'));            // Tc floor language
});

test('renderTcPathEduPage: renders each path by name + pathId', () => {
  const { project, tcPaths } = buildEduFixture();
  const html = renderTcPathEduPage(project, tcPaths);
  assert.ok(html.includes('Primary flow path'));
  assert.ok(html.includes('SDA-1'));
  assert.ok(html.includes('CDA-1'));
});

test('renderTcPathEduPage: handles empty paths list gracefully', () => {
  const html = renderTcPathEduPage({ name: 'Empty' }, []);
  assert.ok(html.includes('Time of Concentration'));
  assert.ok(html.toLowerCase().includes('no'));   // empty-state message
});

// ── Task 7.3 — Peak Discharge pedagogy pages (SDA + CDA) ───────────────────

import {
  renderPeakDischargeSdaEduPage, renderPeakDischargeCdaEduPage,
} from '../src/render-edu.mjs';

test('renderPeakDischargeSdaEduPage: emits all four narrative blocks', () => {
  const { project, peakSda } = buildEduFixture();
  const html = renderPeakDischargeSdaEduPage(project, peakSda);
  assert.match(html, /Overview/);
  assert.match(html, /Why it matters/);
  assert.match(html, /Formula/);
  assert.match(html, /Worked/);
});

test('renderPeakDischargeSdaEduPage: per-SDA table with Qp pre/post for 2-yr and 15-yr', () => {
  const { project, peakSda } = buildEduFixture();
  const html = renderPeakDischargeSdaEduPage(project, peakSda);
  assert.ok(html.includes('SDA-1'));
  assert.ok(html.includes('2-yr'));
  assert.ok(html.includes('15-yr'));
  assert.ok(html.includes('Tc'));
  assert.ok(html.includes('CN'));
  // qu and Qp column labels
  assert.ok(html.toLowerCase().includes('qu'));
  assert.ok(html.includes('Qp'));
});

test('renderPeakDischargeSdaEduPage: trigger columns mark YES/NO on 2-yr AND 15-yr storms', () => {
  const { project, peakSda } = buildEduFixture();
  const html = renderPeakDischargeSdaEduPage(project, peakSda);
  // Both pre-2020 trigger columns must be present and distinct.
  assert.ok(html.includes('2-yr Trigger?'), 'expected "2-yr Trigger?" column header');
  assert.ok(html.includes('15-yr Trigger?'), 'expected "15-yr Trigger?" column header');
  // Fixture SDA-1: Qpost15 (1.22) > Qpre15 (1.08) → 15-yr Trigger = YES.
  assert.ok(html.includes('YES'));
});

test('renderPeakDischargeSdaEduPage: Why block reconciles pre-2020 vs 2020 methodology', () => {
  const { project, peakSda } = buildEduFixture();
  const html = renderPeakDischargeSdaEduPage(project, peakSda);
  // Cross-reference to the 2020 CN-based trigger on the Detention-BMP page.
  assert.ok(html.includes('pre-2020'));
  assert.ok(html.includes('2020'));
  assert.ok(html.includes('CN_adj'));
});

test('renderPeakDischargeSdaEduPage: Why block cites the detention trigger', () => {
  const { project, peakSda } = buildEduFixture();
  const html = renderPeakDischargeSdaEduPage(project, peakSda);
  assert.ok(html.toLowerCase().includes('detention'));
  assert.ok(html.includes('21 DCMR') || html.includes('DOEE'));
});

test('renderPeakDischargeSdaEduPage: handles empty rows gracefully', () => {
  const html = renderPeakDischargeSdaEduPage({ name: 'Empty' }, []);
  assert.ok(html.includes('Peak Discharge'));
});

test('renderPeakDischargeCdaEduPage: emits all four narrative blocks + CDA rows', () => {
  const { project, peakCda } = buildEduFixture();
  const html = renderPeakDischargeCdaEduPage(project, peakCda);
  assert.match(html, /Overview/);
  assert.match(html, /Why it matters/);
  assert.match(html, /Formula/);
  assert.match(html, /Worked/);
  assert.ok(html.includes('CDA-1'));
  assert.ok(html.includes('SDA-1'));         // joined SDA id on CDA page
});

test('renderPeakDischargeCdaEduPage: Why block references the BMP accepting the post Q', () => {
  const { project, peakCda } = buildEduFixture();
  const html = renderPeakDischargeCdaEduPage(project, peakCda);
  assert.ok(html.toLowerCase().includes('bmp'));
});

test('renderPeakDischargeCdaEduPage: empty rows gracefully', () => {
  const html = renderPeakDischargeCdaEduPage({ name: 'Empty' }, []);
  assert.ok(html.includes('Peak Discharge'));
});

// ── Task 7.4 — DOEE Detention-BMP (2020 methodology) page ─────────────────

import { renderDoeeDetentionBmpEduPage } from '../src/render-edu.mjs';

test('renderDoeeDetentionBmpEduPage: emits all four narrative blocks', () => {
  const { project, detentionBmp } = buildEduFixture();
  const html = renderDoeeDetentionBmpEduPage(project, detentionBmp);
  assert.match(html, /Overview/);
  assert.match(html, /Why it matters/);
  assert.match(html, /Formula/);
  assert.match(html, /Worked/);
});

test('renderDoeeDetentionBmpEduPage: per-BMP block with CN pre/post, Sv, Q_adj, CN_adj', () => {
  const { project, detentionBmp } = buildEduFixture();
  const html = renderDoeeDetentionBmpEduPage(project, detentionBmp);
  assert.ok(html.includes('BMP-1'));
  assert.ok(html.includes('CDA-1'));
  // KV labels
  assert.ok(html.toLowerCase().includes('pre'));
  assert.ok(html.toLowerCase().includes('post'));
  assert.ok(html.toLowerCase().includes('sv'));
  assert.ok(html.includes('Adj'));
  // Specific stormwater values (fixture: 2-yr detention required)
  assert.ok(html.includes('2-yr'));
  assert.ok(html.includes('15-yr'));
});

test('renderDoeeDetentionBmpEduPage: narrative cites 2020 methodology', () => {
  const { project, detentionBmp } = buildEduFixture();
  const html = renderDoeeDetentionBmpEduPage(project, detentionBmp);
  assert.ok(html.includes('2020'));
});

test('renderDoeeDetentionBmpEduPage: summary count table at bottom', () => {
  const { project, detentionBmp } = buildEduFixture();
  const html = renderDoeeDetentionBmpEduPage(project, detentionBmp);
  // There should be a count/summary of required vs not-required
  assert.ok(html.toLowerCase().includes('required'));
});

test('renderDoeeDetentionBmpEduPage: handles empty rows gracefully', () => {
  const html = renderDoeeDetentionBmpEduPage({ name: 'Empty' }, []);
  assert.ok(html.includes('Detention'));
});

// ── Task 7.5 — EISA Direct Timestep page ──────────────────────────────────

import { renderEisaTimestepEduPage } from '../src/render-edu.mjs';

test('renderEisaTimestepEduPage: emits all four narrative blocks', () => {
  const { project, eisaTimestep } = buildEduFixture();
  const html = renderEisaTimestepEduPage(project, eisaTimestep);
  assert.match(html, /Overview/);
  assert.match(html, /Why it matters/);
  assert.match(html, /Formula/);
  assert.match(html, /Worked/);
});

test('renderEisaTimestepEduPage: shows inputs (storm, timestep, areas, loss model)', () => {
  const { project, eisaTimestep } = buildEduFixture();
  const html = renderEisaTimestepEduPage(project, eisaTimestep);
  assert.ok(html.toLowerCase().includes('scs type ii') || html.includes('SCS Type II'));
  assert.ok(html.includes('horton'));            // loss model used
  assert.ok(html.toLowerCase().includes('timestep') || html.includes('minute'));
});

test('renderEisaTimestepEduPage: shows totals (pre/post/net) and peak intensities', () => {
  const { project, eisaTimestep } = buildEduFixture();
  const html = renderEisaTimestepEduPage(project, eisaTimestep);
  // Fixture peakPost = 0.0397 in/step; totals.postCf ≈ 114 cf
  assert.ok(html.includes('114'));
  assert.ok(html.toLowerCase().includes('peak'));
  assert.ok(html.toLowerCase().includes('total'));
});

test('renderEisaTimestepEduPage: hourly bin table with rain / infil / excess columns', () => {
  const { project, eisaTimestep } = buildEduFixture();
  const html = renderEisaTimestepEduPage(project, eisaTimestep);
  // Hourly aggregated table columns
  assert.ok(html.toLowerCase().includes('hour'));
  assert.ok(html.toLowerCase().includes('rain'));
  assert.ok(html.toLowerCase().includes('infil'));
  assert.ok(html.toLowerCase().includes('excess'));
});

test('renderEisaTimestepEduPage: narrative notes timestep is more conservative than Direct', () => {
  const { project, eisaTimestep } = buildEduFixture();
  const html = renderEisaTimestepEduPage(project, eisaTimestep);
  // "more conservative" is the pedagogy point
  assert.ok(html.toLowerCase().includes('conservative'));
});

test('renderEisaTimestepEduPage: empty trace renders without crashing', () => {
  const html = renderEisaTimestepEduPage(
    { name: 'Empty' },
    { timeSteps: [], areaSf: { pre: 0, post: 0 }, bmpSvCf: 0, bmpSvUsedCf: 0,
      stepMin: 6, peaks: { preIn: 0, postIn: 0, postWithBmpIn: 0 },
      totals: { preCf: 0, postCf: 0, netPostCf: 0 }, lossModelUsed: 'horton' },
  );
  assert.ok(html.includes('EISA'));
});

// ─── TwoMethods sample: DOEE Eq 3.23 vs check-dam wedge (Actual) ─────────────
import { readFile as _tmReadFile } from 'node:fs/promises';
import { fileURLToPath as _tmFileUrl } from 'node:url';
import { dirname as _tmDirname, join as _tmJoin } from 'node:path';
import { parseWorkbook as _tmParse } from '../src/parse.mjs';
import { renderDrySwaleSizingPage as _tmSwalePage } from '../src/render-edu.mjs';

const _tmDir = _tmDirname(_tmFileUrl(import.meta.url));
const _TM_XLSX = new Function(
  (await _tmReadFile(_tmJoin(_tmDir, '..', 'lib', 'sheetjs-bundle.js'), 'utf8')) + '; return XLSX;')();
const _tm = _tmParse(_TM_XLSX.read(new Uint8Array(await _tmReadFile(
  _tmJoin(_tmDir, '..', '..', 'SW_Required_Provided_DOEE_EISA438_SAMPLE_TwoMethods.xlsx'))), { type: 'array' }));
const _tmOnly = (name) => _tm.bmps.filter(b => b.name === name);
const EDU_DEVIATION_NOTE = 'Actual mode replaces DOEE’s SA_avg × d_pond with check-dam wedge storage';
// Worked block only (Overview / Why / Formula carry the generic narrative).
const _worked = (html) => html.slice(html.indexOf('cs-edu-worked') >= 0 ? html.indexOf('cs-edu-worked') : 0);

test('edu Dry Swale page: Overview/Why/Formula explain DOEE Eq 3.23 vs Actual wedge', () => {
  const html = _tmSwalePage(_tm.project, _tm.bmps, _tm.cdas, _tm.params);
  assert.ok(html.includes('Eq. 3.23'));
  assert.ok(html.includes('authoritative'));
  assert.ok(html.includes('X·(H − S·X/2)'), 'truncated wedge formula');
  assert.ok(html.includes('H²/(2S)'), 'full triangle formula');
  assert.ok(/upstream dam/.test(html), 'explains why the uncapped triangle overstates');
  assert.ok(!html.includes('NaN'));
});

test('edu Dry Swale worked: Actual swale shows 589 / 256 truncated + deviation note', () => {
  const html = _tmSwalePage(_tm.project, _tmOnly('BMP-04-SW-ACT'), _tm.cdas, _tm.params);
  const w = _worked(html);
  assert.ok(w.includes('589'));
  assert.ok(w.includes('256'));
  assert.ok(w.includes('893') && w.includes('560'), 'DOEE line shown for comparison');
  assert.ok(/truncated/i.test(w));
  assert.ok(w.includes(EDU_DEVIATION_NOTE));
});

test('edu Dry Swale worked: DOEE swale shows 893 / 560 and no deviation note', () => {
  const html = _tmSwalePage(_tm.project, _tmOnly('BMP-03-SW-DOEE'), _tm.cdas, _tm.params);
  const w = _worked(html);
  assert.ok(w.includes('893'));
  assert.ok(w.includes('560'));
  assert.ok(!w.includes(EDU_DEVIATION_NOTE));
  assert.ok(!html.includes('NaN'));
});

test('edu Bioretention page: DOEE Eq 3.5 with mulch + choker, no trapezoid pond', () => {
  const html = renderBioSizingPage(_tm.project, _tmOnly('BMP-01-BIO-A'), _tm.cdas, _tm.params);
  assert.ok(html.includes('Eq. 3.5'));
  assert.ok(html.includes('d_mulch'));
  assert.ok(html.includes('d_choker'));
  assert.ok(html.includes('234'));
  assert.ok(!html.includes('SA_pond_top'));
});

test('edu PP page: DOEE Eq 3.4 with Ksat·t_f, drawdown and Underdrained Enhanced rule', () => {
  const html = renderPpSizingPage(sampleProject, sampleBmps, sampleCdas, bmpParams);
  assert.ok(html.includes('Eq. 3.4'));
  assert.ok(html.includes('t_f'));
  assert.ok(/[Dd]rawdown/.test(html));
  assert.ok(html.includes('d_sump'));
});

test('renderPpSizingPage: Underdrained Enhanced drawdown uses d_sump (DOEE Eq 3.3)', () => {
  const bmps = [{ name: 'P-UD', sdaId: 'SDA-1', cdaId: null, type: 'Permeable Pavement',
    subType: 'Underdrained Enhanced', pp: { sa: 1000, dReservoir: 1.5, dSump: 0.5, ksat: 0.5 } }];
  const params = { bmpDesign: { 'Permeable Pavement / Underdrained Enhanced': { nReservoir: 0.4, retMultiplier: 0.6 } },
    treeCredits: {}, ksatByHsg: {} };
  const html = renderPpSizingPage(sampleProject, bmps, [], params);
  assert.ok(html.includes('t_d = d_sump × η_r / Ksat'));
  assert.ok(html.includes('0.5 × 0.4 / 0.5'));
  assert.ok(html.includes('0.40 d'));
});

test('renderPpSizingPage: Standard credits Rv = 5·A_p/100, drawdown not applicable', () => {
  const bmps = [{ name: 'P-S', sdaId: 'SDA-1', cdaId: null, type: 'Permeable Pavement',
    subType: 'Standard', pp: { sa: 1000, dReservoir: 1, dSump: 0, ksat: 0.5 } }];
  const params = { bmpDesign: { 'Permeable Pavement / Standard': { nReservoir: 0.4, retMultiplier: '—', maxDrawdownDays: '—' } },
    treeCredits: {}, ksatByHsg: {} };
  const html = renderPpSizingPage(sampleProject, bmps, [], params);
  assert.ok(!html.includes('not in PARAMS'));
  assert.ok(html.includes('Rv = 5 × A_p / 100'), 'formula block lists the Standard branch');
  assert.ok(html.includes('5 × 1000 / 100'), 'worked Standard Rv');
  assert.ok(html.includes('441.5'), 'Sv = 1000 × (1 × 0.4 + 0.5 × 0.083)');
  assert.ok(/[Nn]ot applicable/.test(html), 'drawdown not applicable');
  assert.ok(!html.includes('1 × 0.4 / 0.5'), 'no drawdown number');
  assert.ok(html.includes('t_d — not applicable (Standard)'), 'worked drawdown formula is not applicable');
  assert.equal(html.split('t_d = d_p × η_r / Ksat').length - 1, 1, 'd_p drawdown formula only in the formula block');
  assert.ok(/authoritative compliance source/.test(html));
});

import { renderDrySwaleSizingPage as _fbSwalePage } from '../src/render-edu.mjs';
test('renderDrySwaleSizingPage: freeboard not checked when H_cd blank; blank-invert end shows a dash', () => {
  const base = { saTop: 400, saBot: 400, dMedia: 2, dGravel: 0.5, dPond: 1, method: 'DOEE',
    length: 100, bottomWidth: 4, invUs: 100, invDs: null, checkDamSpacing: 50,
    topUs: 101.8, topDs: 101.5, head15: 0 };
  const params = { bmpDesign: { 'Dry Swale / —': { nMedia: 0.25, nGravel: 0.4, retMultiplier: 0.6 } }, treeCredits: {} };
  const mk = (s) => _fbSwalePage(sampleProject,
    [{ name: 'S-NC', sdaId: 'SDA-1', cdaId: null, type: 'Dry Swale', subType: '—', swale: s }], [], params);
  assert.ok(mk({ ...base, checkDamHeight: null }).includes('Freeboard not checked'));
  const oneEnd = mk({ ...base, checkDamHeight: 1 });
  assert.ok(oneEnd.includes('0.80 ft'));
  assert.ok(/DS: —/.test(oneEnd), 'DS end with blank invert shows a dash');
});

test('BMP sizing pages: Type/Sub-Type not in PARAMS → warning, no fallback trace', () => {
  const params = { bmpDesign: {}, treeCredits: {}, ksatByHsg: {} };
  const pp = renderPpSizingPage(sampleProject, [{ name: 'PP-X', sdaId: 'SDA-1', cdaId: null,
    type: 'Permeable Pavement', subType: 'Standard', pp: { sa: 100, dReservoir: 1, dSump: 0, ksat: 0.5 } }], [], params);
  assert.ok(pp.includes("PP-X: Type/Sub-Type 'Permeable Pavement / Standard' not in PARAMS — no credit"));
  assert.ok(!pp.includes('100 × (1 × 0.4'), 'no default ηr = 0.40 trace');
  const bio = renderBioSizingPage(sampleProject, [{ name: 'B-X', sdaId: 'SDA-1', cdaId: null,
    type: 'Bioretention', subType: 'Foo', bio: { saTop: 100, saBot: 100, dMedia: 2, dGravel: 1, dPond: 0.5 } }], [], params);
  assert.ok(bio.includes("B-X: Type/Sub-Type 'Bioretention / Foo' not in PARAMS — no credit"));
  const sw = _fbSwalePage(sampleProject, [{ name: 'S-X', sdaId: 'SDA-1', cdaId: null,
    type: 'Dry Swale', subType: null, swale: { saTop: 100, saBot: 100, dMedia: 2, dGravel: 1, dPond: 0.5, method: 'DOEE' } }], [], params);
  assert.ok(sw.includes("S-X: Type/Sub-Type 'Dry Swale / ' not in PARAMS — no credit"));
});

test('renderDrySwaleSizingPage: Actual note says the wedge assumes a rectangular channel', () => {
  const params = { bmpDesign: { 'Dry Swale / —': { nMedia: 0.25, nGravel: 0.4, retMultiplier: 0.6 } }, treeCredits: {} };
  const html = _fbSwalePage(sampleProject, [{ name: 'S-A', sdaId: 'SDA-1', cdaId: null, type: 'Dry Swale', subType: '—',
    swale: { saTop: 400, saBot: 400, dMedia: 2, dGravel: 0.5, dPond: 1, method: 'Actual',
      length: 100, bottomWidth: 4, invUs: 100, invDs: 98, checkDamHeight: 1, checkDamSpacing: 50 } }], [], params);
  assert.ok(html.includes('The wedge assumes a rectangular channel of bottom width w_s (side slopes ignored), so it is conservative relative to the trapezoidal section.'));
});

// ── Max BMP Credit = official '2. BMP Data' col P; trees outside the cap ──

test('renderSdaCdaExplainedPage: Max Credit is 1.7″ runoff weighted by land-cover Rv', () => {
  const html = renderSdaCdaExplainedPage(sampleProject);
  assert.ok(html.includes('0.25 × compacted'), 'compacted weighted 0.25');
  assert.ok(html.includes('0.95 × (impervious + BMP)'), 'impervious + BMP weighted 0.95');
  assert.ok(!html.includes('CDA_area × 1.7″ / 12'), 'old flat-area formula gone');
});

test('renderBioSizingPage: caps structural Rv only, then adds the tree credit', () => {
  const bmps = [{
    name: 'B-T', sdaId: 'SDA-1', cdaId: 'CDA-9', type: 'Bioretention', subType: 'Enhanced',
    bio: { saTop: 100, saBot: 100, dMedia: 2, dGravel: 1, dPond: 0.5 },
    trees: { plantedLarge: 2 },
  }];
  // Sv = 100·(2·0.4 + 1·0.4) + 100·0.5 = 170; cap = 1.7/12 × (0.95·600 + 0.25·400) = 94.92
  const cdas = [
    { cdaId: 'CDA-9', landUse: 'Impervious Non-Vehicular', postIn: 600 },
    { cdaId: 'CDA-9', landUse: 'Compacted (Open Space)',   postIn: 400 },
    { cdaId: 'CDA-9', landUse: 'Natural (Woods)',          postIn: 500 },
  ];
  const html = renderBioSizingPage(sampleProject, bmps, cdas, bmpParams);
  assert.ok(html.includes('min(170.00, 94.92) + 60.00'), 'structural capped, tree credit added after');
  assert.ok(html.includes('154.92 cf'));
});

// ─── Treatment trains (official General Retention '2. BMP Data' P–U) ─────────
import { renderTreatmentTrainPage, renderDrySwaleSizingPage as _ttSwalePage } from '../src/render-edu.mjs';

test('edu treatment-train page: four blocks citing official cols P–U', () => {
  const html = renderTreatmentTrainPage(_tm.project, _tm.bmps, _tm.cdas, _tm.params);
  for (const cls of ['cs-edu-overview', 'cs-edu-why', 'cs-edu-formula', 'cs-edu-worked']) {
    assert.ok(html.includes(cls), cls);
  }
  for (const col of ['col P', 'col Q', 'col R', 'col T', 'col U', 'col X']) {
    assert.ok(html.includes(col), col);
  }
  assert.ok(html.includes('authoritative'));
  const w = _worked(html);
  assert.ok(w.includes('BMP-01-BIO-A') && w.includes('BMP-03-SW-DOEE'));
  assert.ok(w.includes('189.56'), 'U of the bio = Q of the swale');
  assert.ok(w.includes('458.73'), 'R and T of the DOEE swale');
  assert.ok(w.includes('105.11'), 'U of the Actual swale');
});

test('edu treatment-train page: no trains → explains, no worked rows', () => {
  const bmps = _tm.bmps.map(b => ({ ...b, downstream: null }));
  const html = renderTreatmentTrainPage(_tm.project, bmps, _tm.cdas, _tm.params);
  assert.ok(html.includes('No BMP in this workbook routes'));
});

test('edu swale page caps at R = P + Q for the swale fed by a bio', () => {
  const w = _worked(_ttSwalePage(_tm.project, _tm.bmps, _tm.cdas, _tm.params));
  assert.ok(w.includes('Upstream volume in'));
  assert.ok(w.includes('458.73'));
});
