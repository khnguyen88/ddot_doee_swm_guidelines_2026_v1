import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadParsed, SAMPLES, ROOT, XLSX } from './helpers.mjs';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseWorkbook } from '../src/parse.mjs';
import { buildCompModels, LEGACY_WARNING } from '../src/comp-model.mjs';
import { trainOutputs, eisaBmpCredits } from '../src/aggregate.mjs';

const SECTION_ORDER = ['givens', 'retention', 'checks', 'detention', 'eisa'];

function assertClean(m) {
  assert.deepEqual(m.sections.map(s => s.id), SECTION_ORDER, m.bmpName);
  const keys = new Set();
  for (const s of m.sections) {
    for (const l of s.lines) {
      assert.equal(l.section, s.id, `${m.bmpName} ${l.key}`);
      if (typeof l.value === 'number') assert.ok(Number.isFinite(l.value), `${m.bmpName} ${l.key} = ${l.value}`);
      for (const f of ['label', 'equation', 'substituted', 'note']) {
        assert.ok(!/NaN|undefined|Infinity/.test(l[f]), `${m.bmpName} ${l.key}.${f}: ${l[f]}`);
      }
      if (l.key) {
        assert.ok(!keys.has(l.key), `${m.bmpName}: duplicate key ${l.key}`);
        keys.add(l.key);
        assert.ok(l.cell === 'in' || l.cell === 'cs', `${m.bmpName} ${l.key} cell`);
      }
      if (l.cell === 'in') assert.ok(l.key in m.inputs, `${m.bmpName} ${l.key} missing from inputs`);
      assert.ok([null, 'OK', 'NG', 'WARN', 'N/A'].includes(l.check), `${m.bmpName} ${l.key} check ${l.check}`);
    }
  }
}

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
