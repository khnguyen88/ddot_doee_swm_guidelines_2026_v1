import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadParsed, SAMPLES } from './helpers.mjs';
import { buildCompContext, buildCompModel } from '../src/comp-model.mjs';
import { GIVEN_KEYS } from '../src/comp-givens.mjs';

const two = loadParsed(SAMPLES.two);
const trail = loadParsed(SAMPLES.trail);
const model = (p, name) => buildCompModel(buildCompContext(p), p.bmps.find(b => b.name === name));
const givens = (m) => m.sections.find(s => s.id === 'givens');
const lineOf = (m, key) => givens(m).lines.find(l => l.key === key);

test('givens: bioretention inputs in a fixed order, all Excel inputs', () => {
  const m = model(two, 'BMP-01-BIO-A');
  assert.deepEqual(givens(m).lines.map(l => l.key), GIVEN_KEYS.bio);
  assert.ok(givens(m).lines.every(l => l.cell === 'in' && l.section === 'givens'));
  assert.equal(lineOf(m, 'saTop').value, 150);
  assert.equal(lineOf(m, 'dMedia').value, 2);
  assert.equal(lineOf(m, 'dPond').value, 0.5);
  assert.equal(lineOf(m, 'nMedia').value, 0.25);
  assert.equal(lineOf(m, 'nGravel').value, 0.4);
  assert.equal(lineOf(m, 'retMult').value, 1);
  // Ksat is not typed on the sample row: the HSG default (HSG C → 0.2 ft/d).
  assert.equal(lineOf(m, 'ksat').value, 0.2);
  assert.match(lineOf(m, 'ksat').note, /HSG default/);
  assert.equal(lineOf(m, 'underdrain').value, 'Y');
  for (const k of GIVEN_KEYS.bio) assert.ok(k in m.inputs, k);
});

test('givens: a typed Ksat wins over the HSG default and says so', () => {
  const p = structuredClone(two);
  p.bmps.find(x => x.name === 'BMP-01-BIO-A').bio.ksat = 1.5;
  const m = model(p, 'BMP-01-BIO-A');
  assert.equal(lineOf(m, 'ksat').value, 1.5);
  assert.match(lineOf(m, 'ksat').note, /Typed/);
});

test('givens: Ksat default note when Ksat is not typed (Trail SW-BR-B, HSG B)', () => {
  const m = model(trail, 'SW-BR-B');
  assert.equal(lineOf(m, 'ksat').value, 1.0);
  assert.match(lineOf(m, 'ksat').note, /HSG default/);
});

test('givens: dry swale carries channel geometry and the Swale Method', () => {
  const m = model(two, 'BMP-04-SW-ACT');
  assert.deepEqual(givens(m).lines.map(l => l.key), GIVEN_KEYS.swale);
  assert.equal(m.inputs.method, 'Actual');
  assert.equal(m.inputs.length, 80);
  assert.equal(m.inputs.width, 4);
  assert.equal(m.inputs.invUs, 100);
  assert.equal(m.inputs.invDs, 99.2);
  assert.equal(m.inputs.hCd, 1);
  assert.equal(m.inputs.xCd, 40);
  assert.equal(m.inputs.saBot, 320);
});

test('givens: permeable pavement', () => {
  const m = model(trail, 'SW-PA-A');
  assert.deepEqual(givens(m).lines.map(l => l.key), GIVEN_KEYS.pp);
  assert.equal(m.inputs.ap, 21964);
  assert.equal(m.inputs.dp, 1);
  assert.equal(m.inputs.ksat, 4.8);
  assert.equal(m.inputs.tf, 0.083);
});

test('givens: a required input read as blank prints "—" (value null)', () => {
  const p = structuredClone(two);
  const b = p.bmps.find(x => x.name === 'BMP-01-BIO-A');
  b.blankLabels = ['d_choker (ft)'];
  const m = model(p, 'BMP-01-BIO-A');
  assert.equal(lineOf(m, 'dChoker').value, null);
  assert.equal(m.inputs.dChoker, null);
});
