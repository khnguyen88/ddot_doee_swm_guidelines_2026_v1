// Text in PP Ksat (template col I) / Bio Ksat (col AB): the edu sizing pages
// show the engine's ✗ (same text as the deck and the template AV), no HSG
// default, and PP Sv 0 as the template (K #VALUE! → 0).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { parseWorkbook } from '../src/parse.mjs';
import { ksatTextWarnings } from '../src/aggregate.mjs';
import { renderPpSizingPage, renderBioSizingPage } from '../src/render-edu.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const XLSX = new Function(
  (await readFile(join(__dirname, '..', 'lib', 'sheetjs-bundle.js'), 'utf8')) + '; return XLSX;')();
const d = parseWorkbook(XLSX.read(await readFile(join(__dirname, '..', '..',
  'SW_Required_Provided_DOEE_EISA438_SAMPLE_MinnesotaAve.xlsx')), { type: 'buffer', sheetStubs: true }));
const BAD = Object.freeze({ invalid: 'text', text: 'abc' });
const of = (name) => d.bmps.find(b => b.name === name);
const esc = (m) => m.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

test('edu PP page: a text Ksat shows the ✗, Sv 0 and no HSG default', () => {
  const b = { ...of('BMP-02-B'), pp: { ...of('BMP-02-B').pp, ksat: BAD } };
  const html = renderPpSizingPage(d.project, [b], d.cdas, d.params);
  assert.ok(html.includes(esc(ksatTextWarnings(b)[0])));
  assert.match(html, /BMP-02-B — Sv[\s\S]*?0\.00 cf/);
  assert.doesNotMatch(html, /default, most restrictive HSG/);
  assert.doesNotMatch(html, /NaN|undefined|\[object Object\]/);
});

test('edu Bio page: a text Ksat shows the ✗', () => {
  const b = { ...of('BMP-02-A'), subType: 'Enhanced', bio: { ...of('BMP-02-A').bio, ksat: BAD } };
  const html = renderBioSizingPage(d.project, [b], d.cdas, d.params);
  assert.ok(html.includes(esc(ksatTextWarnings(b)[0])));
  assert.doesNotMatch(html, /NaN|undefined|\[object Object\]/);
});
