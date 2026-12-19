// The newer DOEE BMP types (BmpTypes sample) have no comp sheet yet: the app
// lists them as "BMPs without a comp sheet" and still builds the package.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadParsed } from './helpers.mjs';
import { listCompSheetBmps, buildCompModels } from '../src/comp-model.mjs';
import { renderCompPackage } from '../src/render-print.mjs';

// Not in helpers' SAMPLES: those tests expect every sample to have comp sheets.
const bt = loadParsed('SW_Required_Provided_DOEE_EISA438_SAMPLE_BmpTypes.xlsx');

test('BmpTypes: Grass Channel rows are listed as unsupported', () => {
  const { supported, unsupported } = listCompSheetBmps(bt);
  const gc = unsupported.filter(u => u.type === 'Grass Channel');
  assert.deepEqual(gc.map(u => [u.name, u.reason]), [
    ['BMP-01-GC', 'No comp sheet for Grass Channel'],
    ['BMP-02-GC-AM', 'No comp sheet for Grass Channel'],
  ]);
  assert.ok(supported.every(b => b.type !== 'Grass Channel'));
});

test('BmpTypes: building and rendering the comp package does not crash', () => {
  const { models, unsupported } = buildCompModels(bt);
  const html = renderCompPackage(models, { unsupported, project: bt.project, sourceName: 'BmpTypes' });
  assert.match(html, /BMPs without a comp sheet/);
  assert.match(html, /BMP-02-GC-AM/);
  assert.doesNotMatch(html, /undefined|NaN/);
});

test('BmpTypes: the Rainwater Harvesting row is listed as unsupported', () => {
  const { supported, unsupported } = listCompSheetBmps(bt);
  const rwh = unsupported.filter(u => u.type === 'Rainwater Harvesting');
  assert.deepEqual(rwh.map(u => [u.name, u.reason]), [
    ['BMP-03-RWH', 'No comp sheet for Rainwater Harvesting'],
  ]);
  assert.ok(supported.every(b => b.type !== 'Rainwater Harvesting'));
  const { models, unsupported: un } = buildCompModels(bt);
  const html = renderCompPackage(models, { unsupported: un, project: bt.project, sourceName: 'BmpTypes' });
  assert.match(html, /BMP-03-RWH/);
  assert.doesNotMatch(html, /undefined|NaN/);
});

test('BmpTypes: the Impervious Surface Disconnection rows are listed as unsupported', () => {
  const DISC = 'Impervious Surface Disconnection';
  const { supported, unsupported } = listCompSheetBmps(bt);
  const disc = unsupported.filter(u => u.type === DISC);
  assert.deepEqual(disc.map(u => [u.name, u.reason]), [
    ['BMP-04-DISC-D1AB', `No comp sheet for ${DISC}`],
    ['BMP-05-DISC-D1CD', `No comp sheet for ${DISC}`],
    ['BMP-06-DISC-D2', `No comp sheet for ${DISC}`],
    ['BMP-07-DISC-D3', `No comp sheet for ${DISC}`],
  ]);
  assert.ok(supported.every(b => b.type !== DISC));
  const { models, unsupported: un } = buildCompModels(bt);
  const html = renderCompPackage(models, { unsupported: un, project: bt.project, sourceName: 'BmpTypes' });
  assert.match(html, /BMP-07-DISC-D3/);
  assert.doesNotMatch(html, /undefined|NaN/);
});

test('BmpTypes: the Green Roof rows are listed as unsupported', () => {
  const GR = 'Green Roof';
  const { supported, unsupported } = listCompSheetBmps(bt);
  const gr = unsupported.filter(u => u.type === GR);
  assert.deepEqual(gr.map(u => [u.name, u.reason]), [
    ['BMP-08-GR-EXT', `No comp sheet for ${GR}`],
    ['BMP-09-GR-INT', `No comp sheet for ${GR}`],
    ['BMP-10-GR-IRR', `No comp sheet for ${GR}`],
  ]);
  assert.ok(supported.every(b => b.type !== GR));
  const { models, unsupported: un } = buildCompModels(bt);
  const html = renderCompPackage(models, { unsupported: un, project: bt.project, sourceName: 'BmpTypes' });
  assert.match(html, /BMP-10-GR-IRR/);
  assert.doesNotMatch(html, /undefined|NaN/);
});

test('BmpTypes: the Infiltration rows are listed as unsupported', () => {
  const INF = 'Infiltration';
  const { supported, unsupported } = listCompSheetBmps(bt);
  const inf = unsupported.filter(u => u.type === INF);
  assert.deepEqual(inf.map(u => [u.name, u.reason]), [
    ['BMP-11-INF-TR', `No comp sheet for ${INF}`],
    ['BMP-12-INF-BA', `No comp sheet for ${INF}`],
  ]);
  assert.ok(supported.every(b => b.type !== INF));
  const { models, unsupported: un } = buildCompModels(bt);
  const html = renderCompPackage(models, { unsupported: un, project: bt.project, sourceName: 'BmpTypes' });
  assert.match(html, /BMP-12-INF-BA/);
  assert.doesNotMatch(html, /undefined|NaN/);
});
