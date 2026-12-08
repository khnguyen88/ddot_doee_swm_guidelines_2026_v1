import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadParsed, SAMPLES } from './helpers.mjs';

test('comp_sheets engine copy parses every sample', () => {
  for (const f of Object.values(SAMPLES)) {
    const p = loadParsed(f);
    assert.equal(p.bmpSchema, 'current', f);
    assert.ok(p.bmps.length > 0, f);
  }
});
