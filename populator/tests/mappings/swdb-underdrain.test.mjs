// SWDB 'BMPs' X ("Is the BMP an enhanced practice with an underdrain?",
// list "Yes, No") and Y ("Infiltration Sump Storage Volume": the portion of
// the BMP storage below the underdrain, entered only when X = Yes).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const { swdbUnderdrain, swdbSumpSv } = await import('../../src/mappings/bmp-sv.mjs');

const design = { bmpDesign: {
  'Permeable Pavement / Underdrained Enhanced': { nReservoir: 0.4 },
  'Bioretention / Enhanced w/ Underdrain': { nMedia: 0.25, nGravel: 0.4 },
} };

test('X: Yes only for PP Underdrained Enhanced and Bio Enhanced w/ Underdrain', () => {
  assert.equal(swdbUnderdrain({ type: 'Permeable Pavement', subType: 'Underdrained Enhanced' }), 'Yes');
  assert.equal(swdbUnderdrain({ type: 'Bioretention', subType: 'Enhanced w/ Underdrain' }), 'Yes');
  assert.equal(swdbUnderdrain({ type: 'Permeable Pavement', subType: 'Enhanced' }), 'No');
  assert.equal(swdbUnderdrain({ type: 'Bioretention', subType: 'Standard' }), 'No');
  assert.equal(swdbUnderdrain({ type: 'Grass Channel', subType: 'Standard' }), null);
});

test('Y: PP sump = Ap × d_sump × ηr', () => {
  const bmp = { type: 'Permeable Pavement', subType: 'Underdrained Enhanced',
    pp: { sa: 1000, dReservoir: 1.5, dSump: 0.5 } };
  assert.equal(swdbSumpSv(bmp, { params: design }), 200);
});

test('Y: Bio sump = SA_bot × d_sump × η_gravel', () => {
  const bmp = { type: 'Bioretention', subType: 'Enhanced w/ Underdrain',
    bio: { saTop: 600, saBot: 400, dSump: 0.75 } };
  assert.equal(swdbSumpSv(bmp, { params: design }), 120);
});

test('Y: blank when X is not Yes', () => {
  assert.equal(swdbSumpSv({ type: 'Bioretention', subType: 'Standard', bio: { saBot: 400, dSump: 1 } },
    { params: design }), null);
});

test('mapping writes X and Y on the SWDB BMPs sheet', async () => {
  const src = await readFile(join(__dirname, '..', '..', 'src', 'mappings', 'swdb-prow.mjs'), 'utf8');
  assert.match(src, /col: 'X', from: '\*derive:underdrain'/);
  assert.match(src, /col: 'Y', from: '\*derive:sumpSv'/);
});

test('K: Bioretention Enhanced w/ Underdrain is an Enhanced practice', async () => {
  const { _bmpTypeForTest } = await import('../../src/mappings/swdb-prow.mjs');
  assert.equal(_bmpTypeForTest({ type: 'Bioretention', subType: 'Enhanced w/ Underdrain' }),
    'Traditional bioretention - Enhanced');
});
