import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadParsed, SAMPLES, approx } from './helpers.mjs';
import { buildCompContext, buildCompModel } from '../src/comp-model.mjs';
import { ccAvBio, AV, SIZING_RULES } from '../src/comp-checks.mjs';

const two = loadParsed(SAMPLES.two);
const trail = loadParsed(SAMPLES.trail);
const model = (p, name) => { const ctx = buildCompContext(p); return buildCompModel(ctx, ctx.bmps.find(b => b.name === name)); };
const chk = (m) => m.sections.find(s => s.id === 'checks');
const line = (m, key) => chk(m).lines.find(l => l.key === key);

const BIO_OK = {
  subType: 'Enhanced', r: SIZING_RULES['Bioretention / Enhanced'],
  saCda: 0.05, dPond: 0.5, dMedia: 2, dGravel: 1, ksat: 1, sv: 234.375, saBot: 150, saTop: 150, dSump: 1,
  freeboard: 0.25, shared: false, footprintArea: 150, cleanouts: 1,
};

test('ccAvBio: template cascade order and messages', () => {
  assert.equal(ccAvBio(BIO_OK), '✓');
  assert.equal(ccAvBio({ ...BIO_OK, saCda: 0.02 }), AV.SA_MIN);
  assert.equal(ccAvBio({ ...BIO_OK, saCda: 0.2 }), AV.SA_MAX);
  assert.equal(ccAvBio({ ...BIO_OK, dPond: 0.4 }), AV.POND);
  assert.equal(ccAvBio({ ...BIO_OK, dMedia: 1.9 }), AV.MEDIA);
  assert.equal(ccAvBio({ ...BIO_OK, dGravel: 0.9 }), AV.GRAVEL);
  assert.equal(ccAvBio({ ...BIO_OK, ksat: 0.06 }), AV.KSAT);
  assert.equal(ccAvBio({ ...BIO_OK, ksat: 0.5 }), AV.H72_SV);          // 234.375 > 150·0.5·3
  assert.equal(ccAvBio({ ...BIO_OK, subType: 'Enhanced w/ Underdrain', r: SIZING_RULES['Bioretention / Enhanced w/ Underdrain'], ksat: 0.1, sv: 1 }), AV.H72_SUMP);
  assert.equal(ccAvBio({ ...BIO_OK, subType: 'Standard', r: SIZING_RULES['Bioretention / Standard'], ksat: 0 }), '✓');
  assert.equal(ccAvBio({ ...BIO_OK, freeboard: 0.2 }), AV.FB);
  assert.equal(ccAvBio({ ...BIO_OK, shared: true }), AV.SHARED);
  assert.equal(ccAvBio({ ...BIO_OK, footprintArea: 0 }), AV.NO_BMP_COVER);
  assert.equal(ccAvBio({ ...BIO_OK, footprintArea: 152 }), AV.FOOTPRINT);
  assert.equal(ccAvBio({ ...BIO_OK, freeboard: null }), AV.FB_NOT);
  assert.equal(ccAvBio({ ...BIO_OK, cleanouts: null }), AV.CLEANOUT);
});

test('checks: TwoMethods BMP-01-BIO-A lines and verdicts', () => {
  const m = model(two, 'BMP-01-BIO-A');
  approx(line(m, 'saCda').value, 150 / 3150, 1e-12);
  assert.equal(line(m, 'saCda').check, 'OK');
  assert.equal(line(m, 'chkPond').check, 'OK');
  assert.equal(line(m, 'chkPondRange').check, 'OK');
  assert.equal(line(m, 'chkMedia').check, 'OK');
  assert.equal(line(m, 'chkGravel').check, 'OK');
  assert.equal(line(m, 'chkKsat').check, 'OK');
  // Enhanced w/ Underdrain, HSG C default Ksat 0.2 ft/d, d_sump 0.417 ft.
  approx(line(m, 'chkKsat').value, 0.2, 1e-12);
  approx(line(m, 'svInf').value, 150 * 0.2 * 3, 1e-9);
  approx(line(m, 'dSumpMax').value, 0.2 * 3 / 0.4, 1e-12);
  assert.match(line(m, 'chk72h').equation, /d_sump ≤ d_sump,max/);
  assert.equal(line(m, 'chk72h').value, 'Drains within 72 hours');
  assert.equal(line(m, 'chk72h').check, 'OK');
  approx(line(m, 'freeboard').value, 0.25, 1e-9);
  assert.equal(line(m, 'freeboard').check, 'OK');
  assert.equal(line(m, 'sharedCda').value, 'N');
  assert.equal(line(m, 'footprintArea').value, 150);
  assert.equal(line(m, 'av').value, m.avResult);
  assert.equal(m.avResult, '✓');
  for (const k of ['daSf', 'saCdaMin', 'saCdaMax', 'minPond', 'minMedia', 'minGravel', 'minFb',
                   'minCleanouts', 'footprintArea', 'sharedCda', 'ksatMin', 'td72', 'nrSump']) {
    assert.ok(k in m.inputs, k);
  }
});

test('checks: Trail SW-BR-C (Enhanced w/ Underdrain) passes the 72-hour sump rule', () => {
  const m = model(trail, 'SW-BR-C');
  approx(line(m, 'svInf').value, 1876 * 0.2 * 3, 1e-9);
  approx(line(m, 'dSumpMax').value, 1.5, 1e-12);
  assert.equal(line(m, 'chk72h').check, 'OK');
});

test('checks: Enhanced (no underdrain) bioretention uses Sv ≤ Sv_infiltrate and shows d_sump,max N/A', () => {
  const m = model(trail, 'SW-BR-B');
  approx(line(m, 'svInf').value, 576 * 1.0 * 3, 1e-9);
  assert.equal(line(m, 'dSumpMax').value, 'N/A');
  assert.equal(line(m, 'chk72h').check, 'OK');
});

test('checks: Standard bioretention shows the 72-hour lines as N/A', () => {
  const p = structuredClone(two);
  p.bmps.find(b => b.name === 'BMP-01-BIO-A').subType = 'Standard';
  const m = model(p, 'BMP-01-BIO-A');
  assert.equal(line(m, 'chk72h').check, 'N/A');
  assert.equal(line(m, 'chkKsat').check, 'N/A');
});
