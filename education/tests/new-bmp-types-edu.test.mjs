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

// ── Shared Sizing Check warnings (engine aggregate.mjs, same text as the deck) ──
import {
  grassChannelWarnings, rwhWarnings, disconnectionWarnings, greenRoofWarnings, infiltrationWarnings,
  GC_TSS_NOTE, RWH_SV_NOTE, DISC_DESC, DISC_ROOF, GR_D_MIN, GR_ETA1_TEXT, GR_ETA1_ZERO, INF_ETA,
  INF_KSAT_DEFAULT,
} from '../src/aggregate.mjs';

const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const one = (name, patch) => s.bmps.filter(b => b.name === name).map(b => ({ ...b, ...patch(b) }));

test('edu pages use the engine notes and descriptions shared with the deck', () => {
  assert.ok(page(renderGrassChannelEduPage).includes(esc(GC_TSS_NOTE)));
  assert.ok(page(renderRwhEduPage).includes(esc(RWH_SV_NOTE)));
  const disc = page(renderDisconnectionEduPage);
  for (const d of Object.values(DISC_DESC)) assert.ok(disc.includes(esc(d)), d);
});

test('edu Worked blocks show exactly the engine warnings (deck text)', () => {
  const cases = [
    [renderDisconnectionEduPage, one('BMP-04-DISC-D1AB', b => ({ disc: { sap: 100 } })), disconnectionWarnings],
    [renderGreenRoofEduPage, one('BMP-08-GR-EXT', b => ({ greenRoof: { ...b.greenRoof, d: 2, eta1: 0 } })), greenRoofWarnings],
    [renderGreenRoofEduPage, one('BMP-08-GR-EXT', b => ({ greenRoof: { ...b.greenRoof, eta1: { invalid: 'text', text: 'abc' } } })), greenRoofWarnings],
    [renderInfiltrationEduPage, one('BMP-11-INF-TR', b => ({ infiltration: { ...b.infiltration, etaR: 0 } })), infiltrationWarnings],
    [renderRwhEduPage, one('BMP-03-RWH', b => ({ rwh: { sv: null } })), (b) => rwhWarnings(b)],
    [renderGrassChannelEduPage, one('BMP-01-GC', b => b), grassChannelWarnings],
    [renderGrassChannelEduPage, one('BMP-01-GC', b => ({ grassChannel: { sv: null } })), grassChannelWarnings],
  ];
  for (const [fn, bmps, warnFn] of cases) {
    const html = fn(s.project, bmps, s.cdas, s.params);
    const cda = s.cdas.filter(c => c.cdaId === bmps[0].cdaId);
    const cdaObj = cda.length ? { cdaId: bmps[0].cdaId, postIn: cda.reduce((t, c) => t + (c.postIn || 0), 0),
      cover: Object.fromEntries(['Natural (Woods)', 'Compacted (Open Space)', 'Impervious Vehicular', 'Impervious Non-Vehicular', 'BMP']
        .map(lu => [lu, cda.filter(c => c.landUse === lu).reduce((t, c) => t + (c.postIn || 0), 0)])), rows: cda } : null;
    for (const w of warnFn(bmps[0], cdaObj, s.cdas, s.params)) assert.ok(html.includes(esc(w)), `${fn.name}: ${w}`);
  }
});

test('edu picks up the deck-only messages it used to miss', () => {
  // Add 2,000 SF of roof to the disconnection's CDA: over the 1,000 SF rooftop limit.
  const roofCdas = [...s.cdas, { cdaId: 'CDA-DISC-1', sdaId: 'SDA-1', landUse: 'Impervious Non-Vehicular',
    hsg: 'B', preIn: 0, postIn: 2000 }];
  const disc = renderDisconnectionEduPage(s.project, one('BMP-04-DISC-D1AB', b => b), roofCdas, s.params);
  assert.ok(disc.includes(esc(DISC_ROOF)), 'rooftop > 1,000 SF warning');
  const gr = renderGreenRoofEduPage(s.project,
    one('BMP-08-GR-EXT', b => ({ greenRoof: { ...b.greenRoof, d: 2, eta1: 0 } })), s.cdas, s.params);
  assert.ok(gr.includes(esc(GR_D_MIN)) && gr.includes(esc(GR_ETA1_ZERO)));
  assert.ok(!gr.includes('(SWMP-BMP Calc \'3.2\' E30)'), 'old education wording gone');
  const grText = renderGreenRoofEduPage(s.project,
    one('BMP-08-GR-EXT', b => ({ greenRoof: { ...b.greenRoof, eta1: { invalid: 'text', text: 'abc' } } })), s.cdas, s.params);
  assert.ok(grText.includes(esc(GR_ETA1_TEXT)));
  const inf = renderInfiltrationEduPage(s.project,
    one('BMP-11-INF-TR', b => ({ infiltration: { ...b.infiltration, etaR: 0 } })), s.cdas, s.params);
  assert.ok(inf.includes(esc(INF_ETA)));
});

test('edu shows the ⓘ HSG-default Ksat flag as a note, not a warning', () => {
  const html = page(renderInfiltrationEduPage);
  const i = html.indexOf(esc(INF_KSAT_DEFAULT));
  assert.ok(i > 0);
  const tagStart = html.lastIndexOf('<div class="', i);
  assert.ok(html.slice(tagStart, i).includes('cs-note'), html.slice(tagStart, i));
});
