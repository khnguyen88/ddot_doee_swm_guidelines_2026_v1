import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadParsed, SAMPLES, ROOT, XLSX, assertClean } from './helpers.mjs';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseWorkbook } from '../src/parse.mjs';
import { buildCompModels, LEGACY_WARNING } from '../src/comp-model.mjs';
import { trainOutputs, eisaBmpCredits } from '../src/aggregate.mjs';

for (const [name, file] of Object.entries(SAMPLES)) {
  test(`parity: ${name} models match the engine`, () => {
    const parsed = loadParsed(file);
    const { models } = buildCompModels(parsed);
    const train = trainOutputs(parsed.bmps, parsed.cdas, parsed.params);
    const eisa = eisaBmpCredits(parsed.bmps, parsed.cdas, parsed.params);
    assert.ok(models.length > 0);
    for (const m of models) {
      const i = parsed.bmps.findIndex(b => b.name === m.bmpName);
      const o = train[i];
      assertClean(m);
      const sv = m.sections[1].lines.find(l => l.key === 'sv').value;
      const rv = m.sections[1].lines.find(l => l.key === 'rvStruct').value;
      assert.ok(Math.abs(sv - o.sv) < 1e-9, `${m.bmpName} sv ${sv} vs ${o.sv}`);
      assert.ok(Math.abs(rv - o.structuralRv) < 1e-9, `${m.bmpName} rv ${rv} vs ${o.structuralRv}`);
      assert.equal(m.values.rvApplied, o.rvApplied);
      assert.equal(m.values.R, o.maxToBmp);
      assert.equal(m.values.remaining, o.remaining);
      assert.equal(m.values.eisaCredit, eisa[i].creditCf);
      assert.equal(m.legacy, false);
      assert.ok(!String(m.avResult).startsWith('✗'), `${m.bmpName}: ${m.avResult}`);
    }
  });
}

test('parity: old BMP layout (frozen fixture, read only) builds without throwing', () => {
  const buf = readFileSync(resolve(ROOT, 'summary_calculator/tests/fixtures/minnesota-ave-pre-81col.xlsx'));
  const parsed = parseWorkbook(XLSX.read(buf, { type: 'buffer', sheetStubs: true }));
  const { models } = buildCompModels(parsed);
  assert.ok(models.length > 0);
  for (const m of models) {
    assert.equal(m.legacy, true);
    assert.equal(m.avResult, null);
    assert.ok(m.warnings.includes(LEGACY_WARNING));
    assertClean(m);
  }
});
