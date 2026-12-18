// Education page for DOEE's MS4 minimum requirements (four-block pattern),
// plus the Site Compliance page's combined status.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderDoeeMinimumRequirementsEduPage, renderSiteComplianceEduPage } from '../src/render-edu.mjs';
import { doeeMinimumRequirements } from '../src/aggregate.mjs';

const project = { name: 'Test', ms4: 'Tidal MS4', awdz: 'No', trigger: 'MLD', rainfallRetention: 1.2, rainfallIn: 1.2 };
const params = {
  bmpDesign: { 'Wet Swale / —': { retMultiplier: 0.5 } },
  rv: { 'Impervious Vehicular': 0.95, 'Impervious Non-Vehicular': 0.95, 'BMP': 0.95,
        'Natural (Woods)': 0, 'Compacted (Open Space)': 0.25 },
  treeCredits: {},
};
const sdas = [{ sdaId: 'SDA-1', inProw: 'No', landUse: 'Impervious Vehicular', preIn: 1000, postIn: 1000 },
              { sdaId: 'SDA-1', inProw: 'No', landUse: 'Compacted (Open Space)', preIn: 1000, postIn: 1000 }];
const cdas = [{ cdaId: 'CDA-1', landUse: 'Impervious Vehicular', postIn: 1000 }];
const bmps = [{ name: 'B1', sdaId: 'SDA-1', cdaId: 'CDA-1', type: 'Wet Swale', subType: '—',
                wetSwale: { poolVol: 100, edVol: 0 } }];

test('MS4 minimum requirements page: four blocks, DOEE citation, per-SDA verdict', () => {
  const minReq = doeeMinimumRequirements(project, sdas, bmps, cdas, params);
  const html = renderDoeeMinimumRequirementsEduPage(project, minReq);
  for (const cls of ['cs-edu-overview', 'cs-edu-why', 'cs-edu-formula', 'cs-edu-worked']) {
    assert.ok(html.includes(cls), cls);
  }
  assert.ok(html.includes('General Retention Compliance Calculator'));
  assert.ok(html.includes('authoritative'));
  assert.ok(html.includes('Tidal MS4'));
  assert.ok(html.includes('SDA-1'));
  assert.ok(html.includes('B1'));
  assert.ok(html.includes('Min. Req. Met?'));
});

test('MS4 minimum requirements page: CSS project says the checks do not apply', () => {
  const css = { ...project, ms4: 'CSS w/ GI' };
  const html = renderDoeeMinimumRequirementsEduPage(css, doeeMinimumRequirements(css, sdas, bmps, cdas, params));
  assert.ok(html.includes('do not apply'));
});

test('Site Compliance edu page: status reflects DOEE minimum requirements', () => {
  const rows = [{ sdaId: 'SDA-1', swrvReqCf: 100, rvProvidedCf: 150 }];
  const minReq = { sdas: [{ sdaId: 'SDA-1', met: 'No' }], siteMet: 'No' };
  const html = renderSiteComplianceEduPage(project, rows, minReq);
  assert.ok(html.includes('✗ FAIL — min. req.'));
});

test('MS4 minimum requirements page: PROW SDAs follow the DOEE MEP procedure', () => {
  const minReq = doeeMinimumRequirements(project, sdas, bmps, cdas, params);
  assert.match(renderDoeeMinimumRequirementsEduPage(project, minReq), /PROW SDAs[^<]*Maximum Extent Practicable \(MEP\)/);
});

test('Bioretention sizing page: a BMP with no CDA is credited 0 (DOEE R = 0)', async () => {
  const { renderBioSizingPage } = await import('../src/render-edu.mjs');
  const p = { bmpDesign: { 'Bioretention / Enhanced': { nMedia: 0.4, nGravel: 0.4, retMultiplier: 1 } },
    treeCredits: {}, rv: {}, ksatByHsg: {} };
  const b = { name: 'B-1', sdaId: 'SDA-1', cdaId: null, type: 'Bioretention', subType: 'Enhanced',
    bio: { saBot: 100, saTop: 100, dMedia: 2, dGravel: 0.5, dPond: 0.5, ksat: 1 } };
  const t = renderBioSizingPage(project, [b], [], p).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  assert.ok(t.includes('⚠ No CDA: no retention credit — DOEE R = P + Q = 0'), t.slice(-800));
  assert.ok(!t.includes('no CDA cap'));
});
