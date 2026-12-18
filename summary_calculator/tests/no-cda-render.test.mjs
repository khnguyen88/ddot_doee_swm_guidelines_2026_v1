// A structural BMP with no CDA (or a CDA not listed) earns no retention:
// DOEE R = P + Q = 0 (template BMP col AS / AV). The deck's BMP page must
// show the engine's 0, not the uncapped Rv.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderBmpSheets } from '../src/render.mjs';
import { rvProvidedPerBmp } from '../src/aggregate.mjs';

const params = { bmpDesign: { 'Bioretention / Enhanced': { nMedia: 0.4, nGravel: 0.4, retMultiplier: 1 } },
  treeCredits: { 'T-1 Large': 10 }, rv: {} };
const bio = (cdaId, extra = {}) => ({ name: 'B-1', sdaId: 'SDA-1', cdaId, type: 'Bioretention', subType: 'Enhanced',
  bio: { saBot: 100, saTop: 100, dMedia: 2, dGravel: 0.5, dPond: 0.5, ksat: 1 }, ...extra });
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('deck BMP page: no CDA → no retention credit, engine value shown', () => {
  const bmps = [bio(null)];
  assert.equal(rvProvidedPerBmp(bmps, [], params)[0].rvCf, 0);
  const t = text(renderBmpSheets({ name: 'x' }, bmps, [], params).join(''));
  assert.ok(t.includes('⚠ No CDA: no retention credit — DOEE R = P + Q = 0'), t.slice(-600));
  assert.ok(!/No Max BMP Credit cap applies/.test(t));
  assert.ok(!/OK/.test(t.slice(t.indexOf('STEP 3'))), 'no OK verdict for a 0 credit');
});

test('deck BMP page: CDA not listed → its own message; trees keep their credit', () => {
  const bmps = [bio('CDA-X', { trees: { plantedLarge: 1 } })];
  assert.equal(rvProvidedPerBmp(bmps, [], params)[0].rvCf, 10);
  const t = text(renderBmpSheets({ name: 'x' }, bmps, [], params).join(''));
  assert.ok(t.includes('⚠ CDA not listed on Area_Summary: no retention credit — DOEE R = P + Q = 0'));
  assert.match(t, /10 cf/);
});
