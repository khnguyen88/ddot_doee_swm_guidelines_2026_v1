// Deck display of DOEE's MS4 minimum requirements (template DOEE_COMPLIANCE
// G..N): Site Compliance page table + status, Executive Summary status.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderCompliancePage, renderExecutiveSummarySheet, renderDoeeDetentionBmpSheet } from '../src/render.mjs';

const project = { name: 'Test', number: 'T-1', ms4: 'Tidal MS4' };
const rows = [
  { sdaId: 'SDA-1', swrvReqCf: 100, rvProvidedCf: 150 },
  { sdaId: 'SDA-2', swrvReqCf: 200, rvProvidedCf: 300 },
];
const sdaReq = (sdaId, met, extra = {}) => ({
  sdaId, halfRetained: 'Yes', vehAddressed: 'N/A', treatedCf: 0, treatmentRequired: 'No',
  treat50Cf: 0, wqtvMet: 'N/A', wqtvRemainingCf: 'N/A', vehVolCf: 0, wqtvCf: 'N/A', met, ...extra });
const minReq = {
  ms4: true, awdz: false, bmps: [], siteMet: 'No',
  sdas: [sdaReq('SDA-1', 'Yes'), sdaReq('SDA-2', 'No', { vehAddressed: 'No', vehVolCf: 95 })],
};

test('Site Compliance: DOEE minimum requirements table and combined status', () => {
  const html = renderCompliancePage(project, rows, minReq);
  assert.ok(html.includes('DOEE MINIMUM REQUIREMENTS'));
  assert.ok(html.includes('Min. Req. Met?'));
  assert.ok(html.includes('✗ FAIL — min. req.'));     // SDA-2: SWRv met, min. req. not
  assert.ok(html.includes('✓ PASS'));                  // SDA-1
  assert.ok(html.includes('Tidal MS4'));
  assert.ok(html.includes('General Retention Compliance Calculator'));
});

test('Site Compliance: without the DOEE result the page is unchanged', () => {
  const html = renderCompliancePage(project, rows);
  assert.ok(!html.includes('DOEE MINIMUM REQUIREMENTS'));
  assert.ok(!html.includes('min. req.'));
});

test('Executive Summary: compact status flags minimum requirements', () => {
  const agg = {
    pre:  { natural: 0, compacted: 0, impervious: 1000, bmp: 0 },
    post: { natural: 0, compacted: 0, impervious: 1000, bmp: 0 },
    preTotal: 1000, postTotal: 1000, impPctPre: 100, impPctPost: 100,
  };
  const d = { preCf: 0, postCf: 0, deltaCf: 0, netCf: 0, pass: true };
  const html = renderExecutiveSummarySheet(project, agg, rows, d, d, 'No', [], minReq);
  assert.ok(html.includes('✗ min. req.'));
  assert.ok(html.includes('✗ FAIL — min. req.'));     // site total
});

test('Detention (2020 CDA) page footer notes the Tidal MS4 2-yr waiver', () => {
  const det = [{ cdaId: 'C1', bmpName: 'B', sdaId: 'S1', cnPre: 70, cnPost: 98, daSf: 1, bmpSvCf: 0,
    storms: [{ label: '2-yr', detRequired: 'No' }, { label: '15-yr', detRequired: 'Yes' }, { label: '100-yr', detRequired: '—' }] }];
  const html = renderDoeeDetentionBmpSheet(project, det);
  assert.ok(html.includes('Tidal MS4'));
});

test('Site Compliance: minimum-requirements note points PROW SDAs to the DOEE MEP procedure', () => {
  const html = renderCompliancePage(project, rows, minReq);
  assert.match(html, /PROW SDAs[^<]*Maximum Extent Practicable \(MEP\)/);
});
