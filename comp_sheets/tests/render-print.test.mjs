import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadParsed, SAMPLES } from './helpers.mjs';
import { buildCompModels } from '../src/comp-model.mjs';
import { renderCompPackage, rpEsc } from '../src/render-print.mjs';

const minn = loadParsed(SAMPLES.minnesota);
const { models, unsupported } = buildCompModels(minn);
const html = renderCompPackage(models, { unsupported, project: minn.project, sourceName: 'sample.xlsx' });

test('render: one index page plus three pages per BMP, numbered "Sheet N of M"', () => {
  const pages = html.match(/class="cs-page"/g) || [];
  assert.equal(pages.length, 1 + 3 * models.length);
  assert.equal(models.length, 9);
  assert.ok(html.includes('Sheet 1 of 28'));
  assert.ok(html.includes('Sheet 28 of 28'));
  assert.ok(!html.includes('Sheet 29 of 28'));
});

test('render: every BMP has a title block on each of its pages', () => {
  for (const m of models) {
    const n = html.split(`data-bmp="${m.bmpName}"`).length - 1;
    assert.equal(n, 3, m.bmpName);
  }
  assert.equal((html.match(/class="cs-titleblock"/g) || []).length, models.length);
});

test('render: no NaN / undefined / Infinity anywhere', () => {
  assert.ok(!/NaN|undefined|Infinity/.test(html));
});

test('render: index lists supported and unsupported BMPs', () => {
  for (const m of models) assert.ok(html.includes(m.bmpName));
  for (const u of unsupported) assert.ok(html.includes(rpEsc(u.reason)), u.name);
});

test('render: check verdicts get a class', () => {
  assert.ok(html.includes('class="cs-chk cs-chk-ok"'));
});

test('render: Actual swale shows the DOEE caution; legacy shows its warning', () => {
  const two = loadParsed(SAMPLES.two);
  const r = buildCompModels(two);
  const h = renderCompPackage(r.models, { unsupported: r.unsupported, project: two.project });
  assert.ok(h.includes('confirm acceptance with the DOEE reviewer'));
  const legacy = { ...r.models[0], legacy: true, warnings: ['Old BMP layout: test'] };
  assert.ok(renderCompPackage([legacy], { project: two.project }).includes('Old BMP layout: test'));
});

test('rpEsc escapes HTML', () => {
  assert.equal(rpEsc('<a & "b">'), '&lt;a &amp; &quot;b&quot;&gt;');
});
