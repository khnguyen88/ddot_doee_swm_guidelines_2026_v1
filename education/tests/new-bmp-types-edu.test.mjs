// Education pages for the five newer DOEE BMP types (Grass Channel,
// Rainwater Harvesting, Impervious Surface Disconnection, Green Roof,
// Infiltration). Worked numbers come from the repo-root BmpTypes sample.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { parseWorkbook } from '../src/parse.mjs';
import {
  renderGrassChannelEduPage, renderRwhEduPage, renderDisconnectionEduPage,
  renderGreenRoofEduPage, renderInfiltrationEduPage,
} from '../src/render-edu.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const XLSX = new Function(
  (await readFile(join(__dirname, '..', 'lib', 'sheetjs-bundle.js'), 'utf8')) + '; return XLSX;')();
const s = parseWorkbook(XLSX.read(new Uint8Array(await readFile(
  join(__dirname, '..', '..', 'SW_Required_Provided_DOEE_EISA438_SAMPLE_BmpTypes.xlsx'))),
  { type: 'array', sheetStubs: true }));
const page = (fn) => fn(s.project, s.bmps, s.cdas, s.params);
const worked = (html) => html.slice(html.indexOf('cs-edu-worked'));
const AUTH = 'authoritative compliance source';

const FOUR_BLOCKS = ['Overview', 'Why it matters', 'Formula &amp; Derivation', 'Worked Application'];
function assertShape(html) {
  for (const b of FOUR_BLOCKS) assert.ok(html.includes(b), `missing block ${b}`);
  assert.ok(html.includes(AUTH), 'authority note');
  assert.ok(!html.includes('NaN') && !html.includes('undefined'));
}

test('Grass Channel page: Rv = 0.1 / 0.3 × Sv from the sample, TSS note, official E22', () => {
  const html = page(renderGrassChannelEduPage);
  assertShape(html);
  assert.ok(html.includes('§3.9 O-1'));
  assert.ok(html.includes("'3.9 O-1' E22"));
  assert.ok(html.includes('§3.9.8'), 'TSS note cites §3.9.8');
  assert.ok(/not accept/.test(html), 'not a TSS practice');
  const w = worked(html);
  assert.ok(w.includes('BMP-01-GC') && w.includes('2050 × 0.1') && w.includes('205.00 cf'));
  assert.ok(w.includes('BMP-02-GC-AM') && w.includes('1240 × 0.3') && w.includes('372.00 cf'));
  // BMP-01-GC routes its remaining volume to the infiltration trench.
  assert.ok(w.includes('2699.17 cf') && w.includes('BMP-11-INF-TR'));
});

test('Rainwater Harvesting page: Sv typed from the RWH calculator row 20', () => {
  const html = page(renderRwhEduPage);
  assertShape(html);
  assert.ok(html.includes('§3.3'));
  assert.ok(html.includes('Storage Volume Results (in ft3)'));
  assert.ok(html.includes('row 20'));
  assert.ok(html.includes('§3.3.8'), 'not a TSS practice note');
  const w = worked(html);
  assert.ok(w.includes('BMP-03-RWH') && w.includes('100.41 cf'));
});

test('Disconnection page: Rv = rate × SAp / 100 for all four sub-types, official D26:D29', () => {
  const html = page(renderDisconnectionEduPage);
  assertShape(html);
  assert.ok(html.includes('§3.4'));
  assert.ok(html.includes('Table 3-10'));
  const w = worked(html);
  assert.ok(w.includes('4 × 400 / 100') && w.includes('16.00 cf') && w.includes('D26'));
  assert.ok(w.includes('2 × 400 / 100') && w.includes('8.00 cf') && w.includes('D27'));
  assert.ok(w.includes('6 × 600 / 100') && w.includes('36.00 cf') && w.includes('D28'));
  assert.ok(w.includes('BMP-07-DISC-D3') && w.includes('D29'));
});

test('Green Roof page: Eq. 3.1 for extensive, intensive and irrigated roofs, official C35', () => {
  const html = page(renderGreenRoofEduPage);
  assertShape(html);
  assert.ok(html.includes('§3.2') && html.includes('Eq. 3.1'));
  assert.ok(html.includes("'3.2 Green Roof' C35"));
  const w = worked(html);
  assert.ok(w.includes('2000 × ((4 × 0.1) + (0 × 0)) / 12') && w.includes('66.67 cf'));
  assert.ok(w.includes('3000 × ((8 × 0.1) + (1 × 0.15)) / 12') && w.includes('237.50 cf'));
  assert.ok(w.includes('2500 × ((12 × 0.2) + (0 × 0)) / 12 × 0.5') && w.includes('250.00 cf'));
  assert.ok(html.includes('1:1'), 'CDA ratio rule explained');
});

test('Infiltration page: trench and basin dmax + Sv (Eqs. 3.11/3.12, 3.15/3.16), official C47/C49', () => {
  const html = page(renderInfiltrationEduPage);
  assertShape(html);
  assert.ok(html.includes('§3.8'));
  assert.ok(html.includes("'3.8 Infiltration' C47") && html.includes('C49'));
  const w = worked(html);
  // Trench: Ksat from the CDA's HSG default (1 ft/d), η_r PARAMS default 0.4.
  assert.ok(w.includes('BMP-11-INF-TR'));
  assert.ok(w.includes('1 × 3 / 0.4') && w.includes('7.50 ft'));
  assert.ok(w.includes('600 × (0.4 × 4 + 1 × 0.083)') && w.includes('1009.80 cf'));
  assert.ok(/HSG .* default/.test(w), 'default Ksat flagged');
  // Basin: typed Ksat 0.5.
  assert.ok(w.includes('0.5 × 3') && w.includes('1.50 ft'));
  assert.ok(w.includes('1000 × (1.2 + 0.5 × 0.083)') && w.includes('1241.50 cf'));
  // The trench receives Grass Channel overflow (R = P + Q).
  assert.ok(w.includes('3102.92 cf'));
});

test('new-type pages render an empty-state Worked block for projects without that type', () => {
  for (const fn of [renderGrassChannelEduPage, renderRwhEduPage, renderDisconnectionEduPage,
    renderGreenRoofEduPage, renderInfiltrationEduPage]) {
    const html = fn(s.project, [], s.cdas, s.params);
    assert.ok(/No .* in this project/.test(html));
    assert.ok(html.includes(AUTH));
  }
});
