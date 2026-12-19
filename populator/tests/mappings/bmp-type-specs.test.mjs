// One spec map (bmp-sv.mjs BMP_TYPE_SPECS) drives both the PARAMS-credited
// type list and the SWMP-BMP Calc sheet per type.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BMP_TYPE_SPECS, PARAM_BMP_TYPES } from '../../src/mappings/bmp-sv.mjs';
import { target as swmp } from '../../src/mappings/swmp-bmp-calc.mjs';

test('BMP_TYPE_SPECS: SWMP-BMP Calc sheet per type', () => {
  const sheets = Object.fromEntries(Object.entries(BMP_TYPE_SPECS).map(([t, s]) => [t, s.swmpSheet]));
  assert.deepEqual(sheets, {
    'Permeable Pavement': '3.5 Permeable Pavement',
    'Bioretention':       '3.6 Bioretention',
    'Dry Swale':          '3.9 O-2 Dry Swale',
    'Wet Swale':          '3.9 O-3 Wet Swale',
    'Grass Channel':      '3.9 O-1 Grass Channel',
    'Rainwater Harvesting': null,   // '3.3' has no inputs: the RWH calculator instead
    'Impervious Surface Disconnection': '3.4 Impervious Surface Discon.',
    'Green Roof':         '3.2 Green Roof',
    'Infiltration':       '3.8 Infiltration',
    'Planted Trees':      '3.14 Tree Planting Preservation',
    'Preserve Trees':     '3.14 Tree Planting Preservation',
  });
  assert.deepEqual([...PARAM_BMP_TYPES].sort(),
    Object.keys(BMP_TYPE_SPECS).filter(t => BMP_TYPE_SPECS[t].params).sort());
});

test('SWMP-BMP Calc skipIf follows BMP_TYPE_SPECS', () => {
  for (const [type, spec] of Object.entries(BMP_TYPE_SPECS)) {
    assert.equal(swmp.skipIf({ bmps: [{ name: 'X', type }] }),
      spec.swmpSheet ? null : 'no supported-type BMPs in template', type);
  }
  assert.equal(swmp.skipIf({ bmps: [{ name: 'X', type: '__Unsupported__' }] }),
    'no supported-type BMPs in template');
});
