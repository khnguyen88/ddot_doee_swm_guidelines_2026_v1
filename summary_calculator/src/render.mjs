// src/render.mjs — pure HTML-string renderers. No DOM, no SheetJS.
// Each render function returns a string of HTML the UI can inject into #printArea.

const esc = (s) => String(s)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;');

export const fmtN = (n, places = 0) => {
  if (n == null || Number.isNaN(n)) return '—';
  let rounded = Number(n).toFixed(places);
  if (rounded === '-0' || /^-0\.0+$/.test(rounded)) rounded = rounded.slice(1); // strip "-" from signed zero
  return rounded.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
};

import {
  ppSizingSv, ppDrawdownDays, ppRetentionValue, defaultKsat, PP_TF_DAYS, bioSizingSv, drySwaleSizingSv, rvFromSv, maxBmpCredit, treeRetentionCredit,
  bioFreeboardFt, drySwaleFreeboardFt, SQFT_PER_ACRE, grassChannelRv, GC_RV_FACTOR, GC_RV_FACTOR_AMENDED,
  bioInfiltrationCheck, BIO_TD_DAYS, BIO_SUMP_NR, BIO_MIN_KSAT, disconnectionRv, DISC_RATE, DISC_SWMP_ROW,
  greenRoofSv, GR_ETA1_DEFAULT, GR_ETA2_DEFAULT, GR_IRRIGATED_FACTOR, GR_MIN_MEDIA_IN,
  infiltrationDmax, infiltrationSv, INF_TF_DAYS, INF_TD_DAYS, INF_MIN_KSAT, INF_BASIN_SUBTYPE, INF_TRENCH_SUBTYPE,
  INF_BASIN_MAX_POND_FT, INF_CDA_MAX_AC,
} from './calc.mjs';
import { isInvalidNumber } from './parse.mjs';
import { infiltrationInputs, rvProvidedPerSda, swrvComplianceTableRows, bmpDesignFor, bmpParamWarning, bmpOutputs, cdaCoverByLandUse, trainOutputs, sharedCdaBmps, TRAIN, SHARED_CDA_WARNING, NO_CDA_WARNING, CDA_NOT_LISTED_WARNING } from './aggregate.mjs';

export function renderSheetShell({ title, sub, body, footer, landscape = false }) {
  const cls = landscape ? 'calc-sheet landscape' : 'calc-sheet';
  return `
    <section class="${cls}">
      <div class="cs-header">
        <div class="cs-title">${esc(title)}</div>
        ${sub ? `<div class="cs-sub">${esc(sub)}</div>` : ''}
      </div>
      ${body}
      ${footer ? `<div class="cs-footer">${esc(footer)}</div>` : ''}
    </section>`;
}

export function renderBlock(title, inner) {
  return `
    <div class="cs-block">
      <div class="cs-block-title">${esc(title)}</div>
      ${inner}
    </div>`;
}

export function renderKvTable(rows) {
  const trs = rows.map(([k, v]) =>
    `<tr><td class="cs-k">${esc(k)}</td><td class="cs-v">${esc(v)}</td></tr>`,
  ).join('');
  return `<table class="cs-kv">${trs}</table>`;
}

export function renderTrace(trace) {
  const steps = trace.steps.map(s => {
    const lines = [];
    lines.push(`<div class="cs-formula-line">${esc(s.expr)}</div>`);
    if (s.sub)  lines.push(`<div class="cs-formula-line">= ${esc(s.sub)}</div>`);
    if (s.eval && s.eval !== s.sub) lines.push(`<div class="cs-formula-line">= ${esc(s.eval)}</div>`);
    lines.push(`<div class="cs-formula-line"><b>= ${fmtN(s.result, 0)} ${trace.units}</b></div>`);
    return lines.join('');
  }).join('');
  return `<div class="cs-formula-block">${steps}</div>`;
}

export function renderResult(label, value, units, pass) {
  const cls = pass === false ? 'cs-result cs-result-fail' : 'cs-result';
  return `<div class="${cls}">${esc(label)}: <b>${fmtN(value, 0)} ${units}</b></div>`;
}

export function renderNote(text)  { return `<div class="cs-note">${esc(text)}</div>`; }
export function renderWarn(text)  { return `<div class="cs-warn">${esc(text)}</div>`; }

export function renderDataTable(headers, rows) {
  const ths = headers.map(h => `<th>${esc(h)}</th>`).join('');
  const trs = rows.map(r =>
    `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`,
  ).join('');
  return `<table class="data"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>`;
}

export function renderCoverSheet(project, tocLabels) {
  const kv = renderKvTable([
    ['Project',       project.name || '—'],
    ['Project No.',   project.number || '—'],
    ['Trigger',       project.trigger || '—'],
    ['Sewer system (MS4 / CSS)', project.ms4 || '—'],
    ['Total LOD',     fmtN(project.totalLod, 0) + ' sf'],
    ['Rainfall (SWRv storm)', fmtN(project.rainfallIn, 2) + '″'],
    ['EISA §438',     project.eisa || '—'],
  ]);
  // Two-column TOC to stay within the Cover sheet's one-page budget even
  // when the deck has 25-30+ pages (SDA/CDA chunking, 11 BMPs, EISA ×3, etc.).
  const tocItems = tocLabels.map((label, i) =>
    `<div style="font-family: var(--font-mono); font-size: 11px; color: #1B2740; padding: 1px 0; break-inside: avoid;">${String(i + 1).padStart(2, '0')} · ${label}</div>`
  ).join('');
  const toc = `<div style="column-count: 2; column-gap: 24px;">${tocItems}</div>`;
  const body =
    renderBlock('PROJECT', kv) +
    renderBlock('CONTENTS', toc);
  return renderSheetShell({
    title:  'Stormwater Compliance Summary',
    sub:    `${project.name || ''}${project.number ? '  ·  ' + project.number : ''}`,
    body,
    footer: '21 DCMR §599 · DOEE Guidebook Jan 2020 · DDOT GI Standards 2014 · EISA §438',
  });
}

export function renderSiteDaSheet(project, agg) {
  const headers = ['Land Cover', 'Pre (sf)', 'Post (sf)', 'Δ (sf)'];
  const rows = [
    ['Natural (Woods)',    fmtN(agg.pre.natural),    fmtN(agg.post.natural),    fmtN(agg.post.natural    - agg.pre.natural)],
    ['Compacted (Open)',   fmtN(agg.pre.compacted),  fmtN(agg.post.compacted),  fmtN(agg.post.compacted  - agg.pre.compacted)],
    ['Impervious',         fmtN(agg.pre.impervious), fmtN(agg.post.impervious), fmtN(agg.post.impervious - agg.pre.impervious)],
    ['BMP (as land cover)',fmtN(agg.pre.bmp),        fmtN(agg.post.bmp),        fmtN(agg.post.bmp        - agg.pre.bmp)],
    ['Total',              fmtN(agg.preTotal),       fmtN(agg.postTotal),       fmtN(agg.postTotal       - agg.preTotal)],
  ];
  const body =
    renderBlock('SITE DRAINAGE AREA — LAND COVER', renderDataTable(headers, rows)) +
    renderBlock('IMPERVIOUS COVER', renderKvTable([
      ['Pre impervious %',  fmtN(agg.impPctPre, 1) + '%'],
      ['Post impervious %', fmtN(agg.impPctPost, 1) + '%'],
    ]));
  return renderSheetShell({
    title: 'Site DA — Land Cover (Pre vs Post)',
    sub:   `${project.name || ''} · Total LOD ${fmtN(project.totalLod)} sf`,
    body,
    footer: 'Aggregated across all SDAs. Compliance is calculated per SDA — see Site Compliance roll-up.',
  });
}

export function renderSiteSwrvSheet(project, trace) {
  const body =
    renderBlock('SITE SWRv (post-condition, within LOD)', renderTrace(trace)) +
    renderNote('Informational — 21 DCMR §599 requires SWRv be met per SDA, not site-wide. Per-SDA compliance is on the Site Compliance roll-up page.');
  return renderSheetShell({
    title: 'Site SWRv Required',
    sub:   `${project.name || ''} · Rainfall ${fmtN(project.rainfallIn, 2)}″`,
    body,
    footer: '21 DCMR §599 · DOEE Guidebook §2',
  });
}

const SDA_ROWS_PER_PAGE = 25;

function _chunkPages(rows, title, sub, headers, mapRow, pageTitle, footer) {
  if (!rows.length) return [];
  const pages = [];
  const total = Math.ceil(rows.length / SDA_ROWS_PER_PAGE);
  for (let i = 0; i < rows.length; i += SDA_ROWS_PER_PAGE) {
    const chunk = rows.slice(i, i + SDA_ROWS_PER_PAGE);
    const partIdx = Math.floor(i / SDA_ROWS_PER_PAGE) + 1;
    const label = total > 1 ? `${title} (part ${partIdx}/${total})` : title;
    const body = renderBlock(label, renderDataTable(headers, chunk.map(mapRow)));
    pages.push(renderSheetShell({ title: pageTitle, sub, body, footer }));
  }
  return pages;
}

export function renderSdaPreSheet(project, sdas) {
  return _chunkPages(
    sdas,
    'SDA LAND COVER — PRE-DEVELOPMENT',
    project.name || '',
    ['SDA', 'In PROW', 'Land Use', 'HSG', 'Inside LOD (sf)', 'Outside LOD (sf)'],
    (r) => [r.sdaId, r.inProw ?? '', r.landUse, r.hsg, fmtN(r.preIn), fmtN(r.preOut)],
    'SDA — Pre-development',
    '21 DCMR §599 · SWRv is calculated per SDA.',
  );
}

export function renderSdaPostSheet(project, sdas) {
  return _chunkPages(
    sdas,
    'SDA LAND COVER — POST-DEVELOPMENT',
    project.name || '',
    ['SDA', 'In PROW', 'Land Use', 'HSG', 'Inside LOD (sf)', 'Outside LOD (sf)'],
    (r) => [r.sdaId, r.inProw ?? '', r.landUse, r.hsg, fmtN(r.postIn), fmtN(r.postOut)],
    'SDA — Post-development',
    '21 DCMR §599 · SWRv is calculated per SDA.',
  );
}

export function renderCdaPreSheet(project, cdas) {
  return _chunkPages(
    cdas,
    'CDA — CONTRIBUTING DRAINAGE AREAS — PRE-DEVELOPMENT',
    project.name || '',
    ['CDA', 'SDA', 'Land Use', 'Inside LOD (sf)', 'Outside LOD (sf)'],
    (c) => [c.cdaId, c.sdaId, c.landUse, fmtN(c.preIn), fmtN(c.preOut)],
    'CDA — Pre-development',
    'Max BMP credit (from Post land cover) = 1.7″ / 12 × (0 × natural + 0.25 × compacted + 0.95 × (impervious + BMP))',
  );
}

export function renderCdaPostSheet(project, cdas) {
  return _chunkPages(
    cdas,
    'CDA — CONTRIBUTING DRAINAGE AREAS — POST-DEVELOPMENT',
    project.name || '',
    ['CDA', 'SDA', 'Land Use', 'Inside LOD (sf)', 'Outside LOD (sf)'],
    (c) => [c.cdaId, c.sdaId, c.landUse, fmtN(c.postIn), fmtN(c.postOut)],
    'CDA — Post-development',
    'Max BMP credit = 1.7″ / 12 × (0 × natural + 0.25 × compacted + 0.95 × (impervious + BMP))',
  );
}

const PP_FOOTER  = 'DOEE Guidebook §3.5 · Permeable Pavement';
const BIO_FOOTER = 'DOEE Guidebook §3.6 · Bioretention';
const SWALE_FOOTER = 'DOEE Guidebook §3.9 O-2 Dry Swale · DDOT §33.14.5';
const WET_SWALE_FOOTER = 'DOEE Guidebook §3.9 O-3 Wet Swale';
const GRASS_CHANNEL_FOOTER = "DOEE Guidebook §3.9 O-1 Grass Channel; SWMP-BMP Calc '3.9 O-1' E22";
// Guidebook §3.9.1: CDA ≤ 2.5 ac (template BMP col AV warning).
const GC_CDA_MAX_AC = 2.5;
const GC_TSS_NOTE = 'DOEE’s General Retention calculator counts the rest of the channel’s volume, ' +
  'V = MIN(R, S) − T, as treated volume, but Guidebook §3.9.8 does not accept grass channels ' +
  'as a TSS treatment practice. The DOEE spreadsheet is the authoritative compliance source.';
const RWH_FOOTER = 'DOEE Guidebook §3.3 Rainwater Harvesting; DOEE Rainwater Harvesting calculator v3.1';
// General Retention 'BMP Types': Rainwater Harvesting factor 1.
const RWH_RV_FACTOR = 1;
// = template BMP!AV's RWH message (tests/rainwater-harvesting.test.mjs).
export const RWH_SV_MISSING = '✗ RWH Sv missing (DOEE RWH calculator)';
const RWH_SV_NOTE = 'The Sv must equal the value in DOEE’s Rainwater Harvesting calculator, sheet ' +
  '‘Storage Volume Results (in ft3)’ row 20 (Daily Average Available Storage Volume, Sv), in the ' +
  'column of the chosen cistern size. Guidebook §3.3.4: that Sv is entered in the General Retention ' +
  'calculator as the Storage Volume Provided by the BMP.';
const RWH_TSS_NOTE = 'Rainwater harvesting earns retention credit only through the RWH calculator; ' +
  'Guidebook §3.3.8 does not accept it as a TSS treatment practice. The DOEE spreadsheet is the ' +
  'authoritative compliance source.';
const DISC_FOOTER = 'DOEE Guidebook §3.4 Impervious Surface Disconnection; ' +
  'SWMP-BMP Calc ‘3.4 Impervious Surface Discon.’ D26:D29';
// The template Sizing Check (BMP col AV) messages, verbatim.
export const DISC_SAP_MISSING = '✗ Disc SAp missing';
export const DISC_SAP_MIN = '⚠ SAp < 150 SF (Table 3-8)';
export const DISC_SOIL = '⚠ D-1 soil ≠ CDA HSG';
export const DISC_ROOF = '⚠ CDA impervious > 1,000 SF: rooftop max (Table 3-8)';
const DISC_SAP_MIN_SF = 150;
const DISC_ROOF_MAX_SF = 1000;
// The CDA land uses the rooftop check sums: every "Impervious ..." land use,
// as the template's Sizing Check matches CDA_Proposed land use "Impervious*".
export const DISC_IMPERVIOUS_LAND_USES = Object.freeze(['Impervious Vehicular', 'Impervious Non-Vehicular']);
const DISC_ROOF_NOTE = 'The template cannot tell a roof from other impervious cover in the CDA, so a ' +
  'disconnection of non-roof impervious cover (e.g. a PROW sidewalk, limited by its 75 ft flow path ' +
  'instead) may trigger this warning.';
// What each disconnection type drains to.
const DISC_DESC = {
  'D-1 (A/B)': 'simple disconnection to a pervious compacted cover area, HSG A/B soils',
  'D-1 (C/D)': 'simple disconnection to a pervious compacted cover area, HSG C/D soils',
  'D-2':       'simple disconnection to a conserved natural cover area',
  'D-3':       'simple disconnection to a soil compost amended filter path',
};
const DISC_COVER_NOTE = 'DOEE counts the receiving area as land cover in the CDA: compacted cover for ' +
  'D-1 and D-3, natural cover for D-2 (Guidebook §3.4.8; SWMP-BMP Calc ‘3.4’ text box). The DOEE ' +
  'spreadsheet is the authoritative compliance source.';
const GR_FOOTER = 'DOEE Guidebook §3.2 Green Roof; SWMP-BMP Calc ‘3.2 Green Roof’ C35';
// The template Sizing Check (BMP col AV, via Type Checks CY / CZ) messages, verbatim.
export const GR_SA_MISSING = '✗ GR SA missing';
export const GR_D_MISSING = '✗ GR media d missing';
export const GR_D_MIN = '✗ GR media d < 3 in (Eq. 3.1)';
export const GR_CDA_RATIO = '⚠ CDA impervious > GR SA (1:1, §3.2.1)';
export const GR_ETA1_TEXT = '✗ GR ŋ1 not a number';
export const GR_ETA2_TEXT = '✗ GR ŋ2 not a number';
export const GR_ETA1_ZERO = '⚠ GR ŋ1 = 0: DOEE baseline is 0.10';
// Footprint (template NO_BMP_COVER_MSG / FOOTPRINT_MSG_FMT): the CDA's
// "BMP" land cover vs the BMP's plan area.
export const NO_BMP_COVER = '⚠ No BMP land cover in CDA';
export const FOOTPRINT_MSG_FMT = '⚠ CDA BMP area ≠ {sa}';
export const GR_FOOTPRINT = FOOTPRINT_MSG_FMT.replace('{sa}', 'GR SA');
// Informational (deck and populator only; not a template Sizing Check).
export const GR_MWR_DEFAULT = 'ⓘ MWR defaults used (SWMP-BMP Calc ‘3.2’ C31 / C33 baseline)';
// The CDA land uses the 1:1 check sums (the template's "Impervious*").
const GR_IMPERVIOUS_LAND_USES = DISC_IMPERVIOUS_LAND_USES;
const GR_IRRIGATION_NOTE = 'Only intensive roofs may be irrigated (§3.2.5); extensive roofs must not have ' +
  'permanent irrigation. The official C34 Irrigation choice is “Irrigated” for Sub-Type Intensive ' +
  'Irrigated and “Non-irrigated” otherwise; an irrigated roof keeps half the storage (C35 × 0.5).';
const GR_AUTH_NOTE = 'Rv = Sv (Guidebook §3.2.8; official C36 = C35). The DOEE spreadsheet is the ' +
  'authoritative compliance source.';
const INF_FOOTER = 'DOEE Guidebook §3.8 Infiltration; SWMP-BMP Calc ‘3.8 Infiltration’ C47 / C49';
// The template Sizing Check (BMP col AV, via Type Checks CY / CZ) messages, verbatim.
export const INF_SA_MISSING = '✗ Infil SA missing';
export const INF_D_MISSING = '✗ Infil d missing';
export const INF_KSAT_TEXT = '✗ Infil Ksat not a number';
export const INF_ETA = '✗ Infil ηr ≤ 0 or not a number';
export const INF_KSAT_MIN = '✗ Infil Ksat < 0.1 ft/d';
export const INF_DMAX = '✗ Infil d > dmax (72-hour)';
export const INF_BASIN_POND = '⚠ Basin ponding > 2 ft (§3.8.4)';
export const INF_CDA = '⚠ CDA ≥ 2 ac (§3.8.1)';
export const INF_FOOTPRINT = FOOTPRINT_MSG_FMT.replace('{sa}', 'Infil SA');
export const INF_ETA_PCT = '⚠ Infil ηr > 1 (enter as a decimal)';
// Informational (deck and populator only; not a template Sizing Check).
export const INF_KSAT_DEFAULT = 'ⓘ Ksat is the HSG default, not field-verified';
const INF_AUTH_NOTE = 'Rv = Sv (Guidebook §3.8.8; official C50 = C49). The DOEE spreadsheet is the ' +
  'authoritative compliance source.';
const TREE_FOOTER = 'DOEE Guidebook §3.14 · Tree Credits';

const SWALE_ACTUAL_NOTE = 'Actual mode replaces DOEE\u2019s SA_avg × d_pond with check-dam wedge storage. ' +
  'The official DOEE SWMP-BMP Calc uses Eq. 3.23; confirm acceptance with the DOEE reviewer. ' +
  'The wedge assumes a rectangular channel of bottom width w_s (side slopes ignored), so it is conservative relative to the trapezoidal section.';

// Plain-number formatter for substituted formula lines (no thousands separator).
const _scF = (n, places = 2) => (n == null || !Number.isFinite(n)) ? '—' : Number(n).toFixed(places);
const _scLine = (html, bold = false) =>
  `<div class="cs-formula-line">${bold ? `<b>${html}</b>` : html}</div>`;

// CDA total post area (Area_Summary col D) and land cover by land use (the
// Max BMP Credit input) — every CDA row with this id. `rows` feeds the
// default-Ksat HSG lookup.
function _cdaFor(bmp, cdas) {
  const rows = (cdas || []).filter(c => c.cdaId === bmp.cdaId);
  if (!bmp.cdaId || !rows.length) return null;
  return { cdaId: bmp.cdaId, postIn: rows.reduce((s, c) => s + ((c.postIn ?? c.areaIn) || 0), 0),
           cover: cdaCoverByLandUse(cdas, bmp.cdaId), rows };
}

// Most restrictive HSG (D > C > B > A) with area in the CDA — the default-Ksat source.
function _scRestrictiveHsg(cda) {
  if (!cda) return null;
  return ['D', 'C', 'B', 'A'].find(h =>
    cda.rows.some(r => r.hsg === h && ((r.postIn ?? r.areaIn) || 0) > 0)) || null;
}

// Rv applied block (template cols AN..AS, CD..CH): structural Rv capped at
// R = P + Q — P = CDA Max BMP Credit (1.7″ runoff from the CDA land cover,
// official '2. BMP Data' col P), Q = volume remaining in upstream BMPs that
// route here (treatment train, official col Q) — then the tree credit on
// the same row added uncapped (official col T). `link` is this row's
// trainOutputs() entry; null = no routing.
function _scRvBlock(title, structuralTrace, bmp, cda, params, link = null) {
  const treeTrace = bmp.trees ? treeRetentionCredit(bmp.trees, params.treeCredits || {}) : null;
  const treeRv = treeTrace ? treeTrace.value : 0;
  const structuralRv = structuralTrace.value;
  const rvUncapped = structuralRv + treeRv;
  const maxTrace = cda ? maxBmpCredit(cda.cover, params.rv) : null;
  const parts = link?.upstreamParts ?? [];
  const q = link ? link.upstreamIn : 0;
  const cap = link ? link.maxToBmp : (maxTrace ? maxTrace.value : null);
  // The engine's Rv applied (template col AS). No CDA and nothing routed in:
  // DOEE R = P + Q = 0, so only the tree credit remains.
  const rvApplied = link ? link.rvApplied
    : (cap == null ? 0 : Math.min(structuralRv, cap)) + treeRv;
  const pass = rvApplied === rvUncapped;
  const treeHtml = treeRv > 0
    ? _scLine(`Tree credit on this row = Σ count × credit = ${esc(treeTrace.steps[0].sub)} = ${_scF(treeRv)} cf`) +
      _scLine(`Rv (uncapped) = structural Rv + tree credit = ${_scF(structuralRv)} + ${_scF(treeRv)} = ${_scF(rvUncapped)} cf`, true)
    : '';
  const pLine = maxTrace
    ? _scLine(`P = Max BMP Credit = 1.7″ / 12 × (0 × natural + 0.25 × compacted + 0.95 × (impervious + BMP)) = ${esc(maxTrace.steps[0].sub)} = ${_scF(maxTrace.value)} cf`)
    : '';
  const trainHtml = parts.length
    ? _scLine(`Q = upstream volume in = Σ volume remaining of ${parts.map(u => `${esc(u.name)} (${_scF(u.cf)})`).join(' + ')} = ${_scF(q)} cf   [official '2. BMP Data' col Q]`) +
      _scLine(maxTrace
        ? `R = max volume to BMP = P + Q = ${_scF(maxTrace.value)} + ${_scF(q)} = ${_scF(cap)} cf   [col R]`
        : `R = max volume to BMP = Q = ${_scF(cap)} cf (no CDA, so P = 0)   [col R]`)
    : '';
  const capName = parts.length ? 'R' : 'Max Credit';
  let capHtml;
  if (cap == null) {
    const msg = link?.noCreditWarning ?? (bmp.cdaId ? CDA_NOT_LISTED_WARNING : NO_CDA_WARNING);
    capHtml = renderWarn(`${msg} — DOEE R = P + Q = 0`) +
      _scLine(`Rv applied = min(structural Rv, 0)${treeRv > 0 ? ' + tree credit' : ''} = ${_scF(rvApplied)} cf`, true);
  } else {
    capHtml = pLine + trainHtml + (treeRv > 0
      ? _scLine(`Rv applied = min(structural Rv, ${capName}) + tree credit = min(${_scF(structuralRv)}, ${_scF(cap)}) + ${_scF(treeRv)} = ${_scF(rvApplied)} cf`, true) +
        renderNote('Tree credit is not capped (official DOEE General Retention Calculator).')
      : _scLine(`Rv applied = min(Rv, ${capName}) = min(${_scF(structuralRv)}, ${_scF(cap)}) = ${_scF(rvApplied)} cf`, true));
  }
  // Volume remaining (official col U) and where it goes (col X).
  let downHtml = '';
  if (link && link.remaining != null && (link.downstream || parts.length)) {
    const u = `U = volume remaining = max(R − Rv, 0) = max(${_scF(cap)} − ${_scF(structuralRv)}, 0) = ${_scF(link.remaining)} cf   [col U]`;
    const to = link.trainCheck === TRAIN.OK ? ` → ${esc(link.downstream)}`
      : (link.downstream ? ' (not routed — see warning)' : ' (no Downstream BMP: not routed)');
    downHtml = _scLine(u + to);
  }
  const warnHtml =
    (link && link.trainCheck && link.trainCheck !== TRAIN.OK
      ? renderWarn(`${link.trainCheck} (Downstream BMP = "${link.downstream}") — this BMP's remaining volume is not routed.`) : '') +
    (link?.sharedCda ? renderWarn(`${SHARED_CDA_WARNING} (${bmp.cdaId}) — each structural BMP needs its own CDA.`) : '');
  // Engine sub/eval strings carry raw floats (589.3600000000002) — trim for print.
  const tidy = (str) => String(str ?? '').replace(/\d+\.\d{5,}/g, m => String(Number(Number(m).toFixed(4))));
  const shown = { ...structuralTrace,
    steps: structuralTrace.steps.map(st => ({ ...st, sub: tidy(st.sub), eval: tidy(st.eval) })) };
  const stepTitle = (parts.length || link?.downstream)
    ? 'STEP 3 — Compliance (Max BMP Credit cap + treatment train)'
    : 'STEP 3 — Compliance (Max BMP Credit cap)';
  return renderBlock(title, renderTrace(shown) + treeHtml) +
    renderBlock(stepTitle,
      capHtml +
      renderResult(
        pass ? `Rv provided ≤ ${capName} — OK`
             : `Rv capped at ${fmtN(cap ?? 0, 0)} cf (${cap == null || capName === 'R' ? 'R = P + Q' : 'Max Credit'})${treeRv > 0 ? ' + tree credit' : ''}`,
        rvApplied, 'cf', pass,
      ) + downHtml + warnHtml);
}

function _renderPp(project, bmp, cda, params, link = null) {
  const design = bmpDesignFor(bmp, params);
  const typed = typeof bmp.pp.ksat === 'number';
  const ksat = typed ? bmp.pp.ksat : defaultKsat({
    bmpType: bmp.type, subType: bmp.subType, cdaId: bmp.cdaId,
    cdaRows: cda ? cda.rows : [], ksatTable: params.ksatByHsg,
  });
  const hsg = _scRestrictiveHsg(cda);
  const ksatSource = typed ? 'typed on the BMP row'
    : ksat > 0 ? `default from most restrictive HSG ${hsg} in ${bmp.cdaId}`
    : `no infiltration credit: sub-type ${bmp.subType} has no default, or no HSG in the CDA`;
  const inputsHtml = renderKvTable([
    ['BMP',           `${bmp.name} (${bmp.type} / ${bmp.subType})`],
    ['SDA',           bmp.sdaId],
    ['CDA',           bmp.cdaId || '—'],
    ['A_p (surface area)', `${fmtN(bmp.pp.sa)} sf`],
    ['d_p (reservoir depth)', `${fmtN(bmp.pp.dReservoir, 2)} ft`],
    ['η_r (reservoir porosity)', `${design.nReservoir}`],
    ['Ksat',          `${ksat} ft/d (${ksatSource})`],
    ['t_f (fill time)', `${PP_TF_DAYS} d`],
    ['Ret. Multiplier', `${design.retMultiplier ?? '—'}`],
  ]);
  const svTrace = ppSizingSv({ sa: bmp.pp.sa, dReservoir: bmp.pp.dReservoir,
    nReservoir: design.nReservoir, ksat });
  const ddTrace = ppDrawdownDays({ subType: bmp.subType, dReservoir: bmp.pp.dReservoir,
    dSump: bmp.pp.dSump, nReservoir: design.nReservoir, ksat });
  const rvTrace = ppRetentionValue({ subType: bmp.subType, sa: bmp.pp.sa, dSump: bmp.pp.dSump,
    nReservoir: design.nReservoir, ksat, sv: svTrace.value, retMultiplier: design.retMultiplier });
  const svHtml =
    _scLine('Sv = A_p × (d_p × η_r + Ksat × t_f)   [DOEE Eq. 3.4]') +
    _scLine(`Ksat × t_f = ${ksat} × ${PP_TF_DAYS} = ${_scF(ksat * PP_TF_DAYS, 4)} ft  (infiltration during filling; Ksat ${typed ? 'typed' : hsg && ksat > 0 ? `from HSG ${hsg}` : '= 0'})`) +
    renderTrace(svTrace);
  const ddHtml = ddTrace.applies === false
    ? renderNote('Drawdown: not applicable to Standard (official 3.5 Permeable Pavement shows "Not Applicable"; template col L blank).')
    : ddTrace.value == null
    ? renderNote('Ksat = 0 → no drawdown check (no infiltration credit).')
    : _scLine(ddTrace.depthLabel === 'd_sump'
        ? 'Drawdown t_d = d_sump × η_r / Ksat   (must be ≤ 2 d; Underdrained Enhanced drains the sump — DOEE Eq. 3.3)'
        : 'Drawdown t_d = d_p × η_r / Ksat   (must be ≤ 2 d; DOEE Eq. 3.3)') +
      _scLine(`= ${ddTrace.depth} × ${design.nReservoir} / ${ksat} = ${_scF(ddTrace.value, 2)} d ${ddTrace.value <= 2 ? '✓' : '✗'}`, true);
  const udNote = bmp.subType === 'Underdrained Enhanced'
    ? renderNote('Underdrained Enhanced: only the sump below the underdrain retains, so DOEE credits Rv = A_p·(d_sump·η_r + Ksat·t_f) + 5·A_p/100 instead of Sv × multiplier.')
    : bmp.subType === 'Standard'
    ? renderNote('Standard: DOEE credits Rv = 5·A_p/100 (official 3.5 Permeable Pavement C67), not Sv × multiplier; Sv above is still the storage volume (C65). The DOEE spreadsheet is the authoritative compliance source.')
    : '';
  return renderSheetShell({
    title: `${bmp.name} — Permeable Pavement (${bmp.subType})`,
    sub:   `${project.name || ''} · ${bmp.sdaId} · ${bmp.cdaId || ''}`,
    body:
      renderBlock('INPUTS', inputsHtml) +
      renderBlock('STEP 1 — Storage Volume (Sv)', svHtml) +
      renderBlock('DRAWDOWN', ddHtml) +
      _scRvBlock('STEP 2 — Retention Volume (Rv)', rvTrace, bmp, cda, params, link).replace(
        '<div class="cs-formula-block">', udNote + '<div class="cs-formula-block">'),
    footer: PP_FOOTER,
  });
}

// DOEE Eq 3.5 / 3.23 media + gravel + SA_avg·d_pond lines with substituted numbers.
function _scMediaPondLines(g, design, svTrace, eqLabel) {
  const bot = g.saBot ?? g.saTop;
  const dm = g.dTopsoil || 0, dc = g.dChoker || 0;
  const mg = svTrace.components.mediaGravelSv;
  const pond = svTrace.components.pondSv ?? svTrace.components.pondDoee;
  const saAvg = svTrace.components.saAvg;
  return (
    _scLine(`Sv = SA_bot·((d_mulch + d_media)·η_media + (d_choker + d_gravel)·η_gravel) + SA_avg·d_pond   [DOEE ${eqLabel}]`) +
    _scLine(`SA_avg = (SA_top + SA_bot) / 2 = (${g.saTop} + ${bot}) / 2 = ${_scF(saAvg)} sf`) +
    _scLine(`media + gravel = ${bot}·((${dm} + ${g.dMedia})·${design.nMedia} + (${dc} + ${g.dGravel})·${design.nGravel}) = ${_scF(mg)} cf`) +
    _scLine(`SA_avg·d_pond = ${_scF(saAvg)} × ${g.dPond} = ${_scF(pond)} cf`) +
    _scLine(`Sv (DOEE) = ${_scF(mg)} + ${_scF(pond)} = ${_scF(mg + pond)} cf`, true)
  );
}

function _renderBio(project, bmp, cda, params, link = null) {
  const design = bmpDesignFor(bmp, params);

  const svTrace = bioSizingSv({
    saTop: bmp.bio.saTop, saBot: bmp.bio.saBot,
    dTopsoil: bmp.bio.dTopsoil, dMedia: bmp.bio.dMedia, nMedia: design.nMedia,
    dChoker: bmp.bio.dChoker, dGravel: bmp.bio.dGravel, nGravel: design.nGravel,
    dPond: bmp.bio.dPond,
  });
  const rvTrace = rvFromSv(svTrace.value, design.retMultiplier);

  const inputsHtml = renderKvTable([
    ['BMP',       `${bmp.name} (${bmp.type} / ${bmp.subType})`],
    ['SDA',       bmp.sdaId],
    ['CDA',       bmp.cdaId || '—'],
    ['SA_top',    `${fmtN(bmp.bio.saTop)} sf`],
    ['SA_bot',    `${fmtN(bmp.bio.saBot ?? bmp.bio.saTop)} sf (blank → SA_top)`],
    ['d_mulch (topsoil/mulch)', `${fmtN(bmp.bio.dTopsoil || 0, 3)} ft`],
    ['d_media',   `${fmtN(bmp.bio.dMedia, 2)} ft`],
    ['d_choker',  `${fmtN(bmp.bio.dChoker || 0, 2)} ft`],
    ['d_gravel',  `${fmtN(bmp.bio.dGravel, 2)} ft`],
    ['d_pond',    `${fmtN(bmp.bio.dPond, 2)} ft`],
    ['η_media',   `${design.nMedia}`],
    ['η_gravel',  `${design.nGravel}`],
    ['Ret. Multiplier', `${design.retMultiplier ?? '—'}`],
  ]);

  const svBreakdown = _scMediaPondLines(bmp.bio, design, svTrace, 'Eq. 3.5');

  const fb = bioFreeboardFt({
    topElev: bmp.bio.topElev, dPond: bmp.bio.dPond, head15: bmp.bio.head15,
    overflowElev: bmp.bio.overflowElev,
    sidewalkElev: bmp.bio.sidewalkElev,
    curbCutElev: bmp.bio.curbCutElev,
  });
  const freeboardBlock = fb == null ? '' : (() => {
    const named = [['overflow', bmp.bio.overflowElev], ['sidewalk', bmp.bio.sidewalkElev],
      ['curb-cut', bmp.bio.curbCutElev]].filter(([, e]) => e != null);
    const minC = Math.min(...named.map(([, e]) => e));
    const head = bmp.bio.head15 || 0;
    const dws = bmp.bio.topElev + (bmp.bio.dPond || 0) + head;
    const passFb = fb >= 0.25;
    return renderBlock('FREEBOARD (DDOT §33.14.5.5 min 3″)',
      _scLine(`Design WSE = surface elev + d_pond + 15-yr head = ${bmp.bio.topElev} + ${bmp.bio.dPond} + ${head} = ${_scF(dws)} ft`) +
      _scLine(`Min containment = min(${named.map(([n, e]) => `${n} ${e}`).join(', ')}) = ${_scF(minC)} ft`) +
      _scLine(`Freeboard = ${_scF(minC)} − ${_scF(dws)} = ${_scF(fb)} ft (${(fb * 12).toFixed(1)}″) ${passFb ? '✓' : '✗'}`, true));
  })();

  // Official '3.6 Bioretention' C68–C73 (template BMP col AV). Old 57/66-col
  // layouts have no Underdrain / Ksat columns, so no `underdrain` key.
  let infBlock = '';
  if ('underdrain' in bmp.bio) {
    const ksat = typeof bmp.bio.ksat === 'number' ? bmp.bio.ksat : defaultKsat({
      bmpType: bmp.type, subType: bmp.subType, cdaId: bmp.cdaId,
      cdaRows: cda ? cda.rows : [], ksatTable: params.ksatByHsg,
    });
    const inf = bioInfiltrationCheck({ subType: bmp.subType, saTop: bmp.bio.saTop,
      saBot: bmp.bio.saBot, ksat, sv: svTrace.value, dSump: bmp.bio.dSump });
    if (inf.applies) {
      const bot = bmp.bio.saBot ?? bmp.bio.saTop;
      infBlock = renderBlock(`72-HOUR DRAWDOWN (official '3.6 Bioretention' C68–C73)`,
        _scLine(`Ksat = ${ksat} ft/d (must exceed ${BIO_MIN_KSAT} ft/d) ${inf.ksatOk ? '✓' : '✗'}`) +
        (inf.dSumpMax != null
          ? _scLine(`d_sump,max = Ksat × t_d / η_r = ${ksat} × ${BIO_TD_DAYS} / ${BIO_SUMP_NR} = ${_scF(inf.dSumpMax, 3)} ft`) +
            _scLine(`d_sump = ${_scF(bmp.bio.dSump, 3)} ft ${inf.drains ? '≤' : '>'} ${_scF(inf.dSumpMax, 3)} ft`)
          : _scLine(`Sv_infiltrate = SA_bot × Ksat × t_d = ${bot} × ${ksat} × ${BIO_TD_DAYS} = ${_scF(inf.svInfiltrate)} cf`) +
            _scLine(`Sv = ${_scF(svTrace.value)} cf ${inf.drains ? '≤' : '>'} Sv_infiltrate ${_scF(inf.svInfiltrate)} cf`)) +
        _scLine(`${inf.status} ${inf.drains ? '✓' : '✗'}`, true));
    }
  }

  return renderSheetShell({
    title: `${bmp.name} — ${bmp.type} (${bmp.subType})`,
    sub:   `${project.name || ''} · ${bmp.sdaId} · ${bmp.cdaId || ''}`,
    body:
      renderBlock('INPUTS', inputsHtml) +
      renderBlock('STORAGE VOLUME BREAKDOWN', svBreakdown) +
      _scRvBlock('STEP 2 — Retention Volume (Rv)', rvTrace, bmp, cda, params, link) +
      infBlock +
      freeboardBlock,
    footer: BIO_FOOTER,
  });
}

// Per-end swale freeboard (template col BZ):
//   min(tops at end) − (invert + H_cd + 15-yr head); an end with no tops or a
//   blank invert shows — (the template ignores that end).
function _scSwaleFreeboardLines(s) {
  const H = s.checkDamHeight || 0, head = s.head15 || 0;
  const end = (label, inv, tops) => {
    const t = tops.filter(([, v]) => v != null);
    if (!t.length) return { html: _scLine(`${label} freeboard = — (no top elevations given at this end)`), v: null };
    if (inv == null) return { html: _scLine(`${label} freeboard = — (invert blank at this end)`), v: null };
    const minTop = Math.min(...t.map(([, v]) => v));
    const ws = inv + H + head;
    const v = minTop - ws;
    return { v, html: _scLine(
      `${label} freeboard = min(${t.map(([n, x]) => `${n} ${x}`).join(', ')}) − (inv_${label} ${inv} + H_cd ${H} + head ${head}) = ${_scF(minTop)} − ${_scF(ws)} = ${_scF(v)} ft`) };
  };
  const us = end('US', s.invUs, [['top-bank', s.topBankUs], ['top-grade', s.topUs], ['curb-cut', s.curbCutUs], ['sidewalk', s.sidewalkUs]]);
  const ds = end('DS', s.invDs, [['top-bank', s.topBankDs], ['top-grade', s.topDs], ['curb-cut', s.curbCutDs], ['sidewalk', s.sidewalkDs]]);
  return us.html + ds.html;
}

// Wedge derivation lines (only when the channel geometry is complete).
function _scWedgeLines(s, svTrace) {
  const t = svTrace.pondTrace;
  const H = s.checkDamHeight, X = s.checkDamSpacing, S = t.slope;
  const area = t.truncated ? X * (H - S * X / 2) : H * H / (2 * S);
  return (
    _scLine(`L_s = ${s.length} ft    w_s = ${s.bottomWidth} ft    inv_US = ${s.invUs} ft    inv_DS = ${s.invDs} ft`) +
    _scLine(`S = (inv_US − inv_DS) / L_s = (${s.invUs} − ${s.invDs}) / ${s.length} = ${_scF(S, 4)} ft/ft`) +
    _scLine(`Check dam H_cd = ${H} ft    Spacing X_cd = ${X} ft`) +
    _scLine(`N_cd = floor(L_s / X_cd) = floor(${s.length} / ${X}) = ${t.nDams} dams`) +
    _scLine(`Full wedge length H/S = ${H} / ${_scF(S, 4)} = ${_scF(t.fullWedgeBase, 1)} ft`) +
    (t.truncated
      ? _scLine(`X_cd &lt; H/S (${X} &lt; ${_scF(t.fullWedgeBase, 1)}) → truncated wedge: the upstream dam cuts the wedge`) +
        _scLine(`Per-dam area = X·(H − S·X/2) = ${X}·(${H} − ${_scF(S, 4)}·${X}/2) = ${_scF(area, 3)} sf`)
      : _scLine(`X_cd ≥ H/S (${X} ≥ ${_scF(t.fullWedgeBase, 1)}) → full triangle`) +
        _scLine(`Per-dam area = H²/(2S) = ${H}²/(2·${_scF(S, 4)}) = ${_scF(area, 3)} sf`)) +
    _scLine(`Wedge storage = N_cd · w_s · area = ${t.nDams} · ${s.bottomWidth} · ${_scF(area, 3)} = ${_scF(svTrace.components.pondWedge)} cf`, true) +
    _scLine(`Sv (Actual${svTrace.pondModel === 'wedge' ? '' : ' — comparison only, not applied'}) = media + gravel + wedge = ${_scF(svTrace.components.mediaGravelSv)} + ${_scF(svTrace.components.pondWedge)} = ${_scF(svTrace.components.mediaGravelSv + svTrace.components.pondWedge)} cf`, true)
  );
}

function _renderDrySwale(project, bmp, cda, params, link = null) {
  const design = bmpDesignFor(bmp, params);
  const s = bmp.swale;

  const svTrace = drySwaleSizingSv({
    saTop: s.saTop, saBot: s.saBot,
    dTopsoil: s.dTopsoil, dMedia: s.dMedia, nMedia: design.nMedia,
    dChoker: s.dChoker, dGravel: s.dGravel, nGravel: design.nGravel,
    dPond: s.dPond, method: s.method,
    length: s.length, bottomWidth: s.bottomWidth,
    invUs: s.invUs, invDs: s.invDs,
    checkDamHeight: s.checkDamHeight,
    checkDamSpacing: s.checkDamSpacing,
  });
  const rvTrace = rvFromSv(svTrace.value, design.retMultiplier);
  const isActual = svTrace.method === 'Actual';

  const inputsHtml = renderKvTable([
    ['BMP', `${bmp.name} (${bmp.type})`],
    ['SDA', bmp.sdaId],
    ['CDA', bmp.cdaId || '—'],
    ['Swale Method (col CA)', isActual ? 'Actual (check-dam wedge)' : 'DOEE (Eq. 3.23)'],
    ['SA_top', `${fmtN(s.saTop)} sf`],
    ['SA_bot', `${fmtN(s.saBot ?? s.saTop)} sf`],
    ['d_mulch (topsoil/mulch)', `${fmtN(s.dTopsoil || 0, 3)} ft`],
    ['d_media',  `${fmtN(s.dMedia, 2)} ft`],
    ['d_choker', `${fmtN(s.dChoker || 0, 2)} ft`],
    ['d_gravel', `${fmtN(s.dGravel, 2)} ft`],
    ['d_pond',   `${fmtN(s.dPond, 2)} ft`],
    ['η_media',  `${design.nMedia}`],
    ['η_gravel', `${design.nGravel}`],
    ['Ret. Multiplier', `${design.retMultiplier ?? '—'}`],
  ]);

  const doeeBlock = renderBlock('STORAGE VOLUME — DOEE Eq. 3.23',
    _scMediaPondLines(s, design, svTrace, 'Eq. 3.23'));
  const geometryBlock = svTrace.pondTrace
    ? renderBlock('CHANNEL GEOMETRY (per DDOT §33.14.5) — CHECK-DAM WEDGE', _scWedgeLines(s, svTrace))
    : '';
  const applied = svTrace.pondModel === 'wedge'
    ? `Swale Method = Actual → Sv applied = media + gravel + check-dam wedge = ${_scF(svTrace.value)} cf`
    : `Swale Method = ${svTrace.method} → Sv applied = DOEE Eq. 3.23 = ${_scF(svTrace.value)} cf`;
  const methodBlock = renderBlock('Sv APPLIED',
    _scLine(applied, true) +
    (isActual ? renderWarn(SWALE_ACTUAL_NOTE) : '') +
    svTrace.warnings.map(w => renderWarn(`Warning: ${w}`)).join(''));

  const fb = drySwaleFreeboardFt({
    invUs: s.invUs, invDs: s.invDs,
    checkDamHeight: s.checkDamHeight, head15: s.head15,
    topBankUs: s.topBankUs, topBankDs: s.topBankDs,
    topUs: s.topUs, topDs: s.topDs,
    curbCutUs: s.curbCutUs, curbCutDs: s.curbCutDs,
    sidewalkUs: s.sidewalkUs, sidewalkDs: s.sidewalkDs,
  });
  const anyFbInput = [s.topBankUs, s.topBankDs, s.topUs, s.topDs, s.curbCutUs, s.curbCutDs,
    s.sidewalkUs, s.sidewalkDs].some(v => v != null);
  const freeboardBlock = fb == null
    ? (anyFbInput
        ? renderNote('Freeboard not checked — H_cd is blank, or no end has both an invert and a top elevation (template col BZ blank; Sizing Check shows "⚠ Freeboard not checked").')
        : '')
    : renderBlock('FREEBOARD (DDOT §33.14.5.5 min 6″)',
    _scSwaleFreeboardLines(s) +
    _scLine(`Min freeboard = ${_scF(fb)} ft (${(fb * 12).toFixed(1)}″) ${fb >= 0.5 ? '✓' : '✗'}`, true));

  return renderSheetShell({
    title: `${bmp.name} — Dry Swale`,
    sub:   `${project.name || ''} · ${bmp.sdaId}`,
    body:
      renderBlock('INPUTS', inputsHtml) +
      doeeBlock +
      geometryBlock +
      methodBlock +
      _scRvBlock('RETENTION VOLUME', rvTrace, bmp, cda, params, link) +
      freeboardBlock,
    footer: SWALE_FOOTER,
  });
}

function _renderWetSwale(project, bmp, cda, params, link = null) {
  const design = bmpDesignFor(bmp, params);
  const pool = bmp.wetSwale.poolVol || 0, ed = bmp.wetSwale.edVol || 0;
  const sv = pool + ed;
  const rvTrace = rvFromSv(sv, design.retMultiplier || 0);
  return renderSheetShell({
    title: `${bmp.name} — Wet Swale`,
    sub:   `${project.name || ''} · ${bmp.sdaId} · ${bmp.cdaId || ''}`,
    body:
      renderBlock('INPUTS', renderKvTable([
        ['BMP', `${bmp.name} (${bmp.type})`],
        ['SDA', bmp.sdaId],
        ['CDA', bmp.cdaId || '—'],
        ['Permanent pool volume', `${fmtN(pool)} cf`],
        ['Extended detention volume', `${fmtN(ed)} cf`],
        ['Ret. Multiplier', `${design.retMultiplier ?? '—'}`],
      ])) +
      renderBlock('STEP 1 — Storage Volume (Sv)',
        _scLine(`Sv = pool volume + ED volume = ${_scF(pool)} + ${_scF(ed)} = ${_scF(sv)} cf`, true)) +
      _scRvBlock('STEP 2 — Retention Volume (Rv)', rvTrace, bmp, cda, params, link),
    footer: WET_SWALE_FOOTER,
  });
}

// Warning when the PARAMS Ret. Multiplier the template credits differs from
// the factor hard-coded in the official SWMP-BMP Calc sheet (PARAMS is
// locked and validate_doee_calc_parity.py pins them, so normally silent).
// `source` names the official sheet holding the factor.
export function paramsMultiplierWarning(paramsMult, officialFactor, sv, source = 'SWMP-BMP Calc') {
  const ok = typeof paramsMult === 'number' && Math.abs(paramsMult - officialFactor) < 1e-9;
  if (ok) return '';
  const shown = typeof paramsMult === 'number' ? String(paramsMult) : '—';
  return renderWarn(`⚠ PARAMS Ret. Multiplier ${shown} differs from the official ${source} ` +
    `factor ${officialFactor}; the official calculator will report ${_scF((sv || 0) * officialFactor)} cf.`);
}

// Grass Channel — SWMP-BMP Calc '3.9 O-1': D22 Sv = design-storm volume
// (entered, template col CX), E22 Rv = 0.3·Sv amended / 0.1·Sv not amended.
function _renderGrassChannel(project, bmp, cda, params, link = null) {
  const design = bmpDesignFor(bmp, params);
  const amended = bmp.subType === 'Amended Soils';
  const sv = bmp.grassChannel.sv || 0;
  const mult = typeof design.retMultiplier === 'number' ? design.retMultiplier : 0;
  const official = grassChannelRv(sv, amended);
  const f = amended ? GC_RV_FACTOR_AMENDED : GC_RV_FACTOR;
  const rvTrace = rvFromSv(sv, mult);
  const cdaWarn = cda && cda.postIn > GC_CDA_MAX_AC * SQFT_PER_ACRE
    ? renderWarn(`⚠ CDA ${bmp.cdaId} is ${fmtN(cda.postIn / SQFT_PER_ACRE, 2)} ac, over the ${GC_CDA_MAX_AC} ac limit (Guidebook §3.9.1).`)
    : '';
  return renderSheetShell({
    title: `${bmp.name} — Grass Channel`,
    sub:   `${project.name || ''} · ${bmp.sdaId} · ${bmp.cdaId || ''}`,
    body:
      renderBlock('INPUTS', renderKvTable([
        ['BMP', `${bmp.name} (${bmp.type})`],
        ['SDA', bmp.sdaId],
        ['CDA', bmp.cdaId || '—'],
        ['Soil amendment', amended ? 'Amended Soils (official C22 = "Yes")' : 'Not amended (Sub-Type "—", official C22 = "No")'],
        ['Design-storm volume', `${fmtN(sv)} cf`],
        ['Ret. Multiplier', `${mult}`],
      ])) +
      renderBlock('STEP 1 — Storage Volume (Sv)',
        _scLine(`Sv = design-storm volume (Guidebook Eq. 3.22, SWRv or other design storm) = ${_scF(sv)} cf   [official D22]`, true) +
        cdaWarn) +
      renderBlock('OFFICIAL RETENTION VALUE',
        _scLine(`Rv = IF(amended, ${GC_RV_FACTOR_AMENDED} × Sv, ${GC_RV_FACTOR} × Sv) = ${f} × ${_scF(sv)} = ${_scF(official.value)} cf   [official E22, ${amended ? 'amended soils' : 'not amended'}]`, true) +
        paramsMultiplierWarning(design.retMultiplier, f, sv)) +
      _scRvBlock('STEP 2 — Retention Volume (Rv)', rvTrace, bmp, cda, params, link) +
      renderNote(GC_TSS_NOTE),
    footer: GRASS_CHANNEL_FOOTER,
  });
}

// Rainwater Harvesting — the Sv comes from DOEE's separate Rainwater
// Harvesting calculator (template col CO); General Retention '2. BMP Data'
// S = Sv, 'BMP Types' factor 1, T = MIN(S, R) (Guidebook §3.3.4).
function _renderRwh(project, bmp, cda, params, link = null) {
  const design = bmpDesignFor(bmp, params);
  const entered = bmp.rwh.sv;
  const missing = !(typeof entered === 'number' && Number.isFinite(entered));
  const sv = missing ? 0 : entered;
  const mult = typeof design.retMultiplier === 'number' ? design.retMultiplier : 0;
  const rvTrace = rvFromSv(sv, mult);
  const missingWarn = missing
    ? renderWarn(`${RWH_SV_MISSING} — enter the RWH calculator's Sv (BMP col CO); no credit until then.`)
    : '';
  return renderSheetShell({
    title: `${bmp.name} — Rainwater Harvesting`,
    sub:   `${project.name || ''} · ${bmp.sdaId} · ${bmp.cdaId || ''}`,
    body:
      renderBlock('INPUTS', renderKvTable([
        ['BMP', `${bmp.name} (${bmp.type})`],
        ['SDA', bmp.sdaId],
        ['CDA', bmp.cdaId || '—'],
        ['RWH calculator Sv', missing ? '— (not entered)' : `${fmtN(sv, 2)} cf`],
        ['Ret. Multiplier', `${mult}`],
      ])) +
      renderBlock('STEP 1 — Storage Volume (Sv)',
        _scLine(`Sv = RWH calculator Sv = ${_scF(sv)} cf   [General Retention '2. BMP Data' S]`, true) +
        renderNote(RWH_SV_NOTE) + missingWarn) +
      renderBlock('OFFICIAL RETENTION VALUE',
        _scLine(`Rv = ${RWH_RV_FACTOR} × Sv, capped at the Max BMP Credit   [General Retention 'BMP Types' factor ${RWH_RV_FACTOR}; T = MIN(S, R)]`, true) +
        paramsMultiplierWarning(design.retMultiplier, RWH_RV_FACTOR, sv, "General Retention 'BMP Types'")) +
      _scRvBlock('STEP 2 — Retention Volume (Rv)', rvTrace, bmp, cda, params, link) +
      renderNote(RWH_TSS_NOTE),
    footer: RWH_FOOTER,
  });
}

// Guidebook-only checks of a disconnection (template BMP col AV ⚠ rules;
// the official '3.4' sheet has none) plus the ✗ for a missing SAp.
function _discWarnings(bmp, cda) {
  const sap = bmp.disc.sap;
  const out = [];
  if (!(typeof sap === 'number' && Number.isFinite(sap))) {
    out.push(`${DISC_SAP_MISSING} — enter the receiving area SAp (BMP col CP); no credit until then.`);
    return out;
  }
  if (sap < DISC_SAP_MIN_SF) {
    out.push(`${DISC_SAP_MIN} — the receiving area should be at least ${DISC_SAP_MIN_SF} SF (Guidebook §3.4.1).`);
  }
  const hsg = _scRestrictiveHsg(cda);
  if ((bmp.subType === 'D-1 (A/B)' && (hsg === 'C' || hsg === 'D')) ||
      (bmp.subType === 'D-1 (C/D)' && (hsg === 'A' || hsg === 'B'))) {
    out.push(`${DISC_SOIL} — sub-type ${bmp.subType} but the CDA's most restrictive HSG is ${hsg}.`);
  }
  const cover = (cda && cda.cover) || {};
  const imp = DISC_IMPERVIOUS_LAND_USES.reduce((s, lu) => s + (cover[lu] || 0), 0);
  if (imp > DISC_ROOF_MAX_SF) {
    out.push(`${DISC_ROOF} — the CDA has ${fmtN(imp)} SF impervious; a rooftop draining to one ` +
      `disconnection may be at most ${fmtN(DISC_ROOF_MAX_SF)} SF. ${DISC_ROOF_NOTE}`);
  }
  return out;
}

// Impervious Surface Disconnection — official '3.4' D26:D29: Rv = rate ×
// SAp / 100 (Guidebook §3.4.8 / Table 3-10). General Retention '2. BMP
// Data' G = SAp, T = MIN(rate·G, R). The template holds Rv as the row's Sv.
function _renderDisc(project, bmp, cda, params, link = null) {
  const design = bmpDesignFor(bmp, params);
  const sap = bmp.disc.sap;
  const official = disconnectionRv(bmp.subType, sap);
  const rate = DISC_RATE[bmp.subType] ?? 0;
  const sapN = typeof sap === 'number' && Number.isFinite(sap) ? sap : 0;
  const mult = typeof design.retMultiplier === 'number' ? design.retMultiplier : 0;
  const rvTrace = rvFromSv(official.value, mult);
  const row = DISC_SWMP_ROW[bmp.subType];
  const rateTable = renderKvTable(Object.entries(DISC_RATE).map(([s, k]) =>
    [`${s} — ${DISC_DESC[s]}`, `${k} CF per 100 SF${s === bmp.subType ? '  ◀' : ''}`]));
  const warns = _discWarnings(bmp, cda).map(w => renderWarn(w)).join('');
  return renderSheetShell({
    title: `${bmp.name} — Impervious Surface Disconnection`,
    sub:   `${project.name || ''} · ${bmp.sdaId} · ${bmp.cdaId || ''}`,
    body:
      renderBlock('INPUTS', renderKvTable([
        ['BMP', `${bmp.name} (${bmp.type})`],
        ['SDA', bmp.sdaId],
        ['CDA', bmp.cdaId || '—'],
        ['Disconnection type', `${bmp.subType} — ${DISC_DESC[bmp.subType] || '—'}`],
        ['Receiving area SAp', typeof sap === 'number' ? `${fmtN(sap)} SF` : '— (not entered)'],
        ['Ret. Multiplier', `${mult}`],
      ])) +
      renderBlock('RETENTION RATES (Guidebook Table 3-10)', rateTable) +
      renderBlock('OFFICIAL RETENTION VALUE',
        _scLine(`Rv = rate × SAp / 100 = ${rate} × ${fmtN(sapN)} / 100 = ${_scF(official.value)} cf   ` +
          `[SWMP-BMP Calc ‘3.4’ D${row ?? '26:D29'}; General Retention T = MIN(rate × G, R)]`, true) +
        renderNote(DISC_COVER_NOTE) + warns +
        paramsMultiplierWarning(design.retMultiplier, 1, official.value)) +
      _scRvBlock('Retention Volume (Rv) applied', rvTrace, bmp, cda, params, link),
    footer: DISC_FOOTER,
  });
}

// Footprint warnings (template footprint_rules / the bioretention and dry
// swale branches): the "BMP" land cover of the BMP's CDA within its own SDA
// — CDA_Proposed SUMIFS on SDA + CDA, CDA_IDs compared case-insensitively
// as Excel does — is 0, or differs from the plan area `sa` by more than
// 1 SF. `saLabel` names the area in the message. `cdas`: CDA land-cover
// rows ({cdaId, sdaId, landUse, postIn}).
export function cdaFootprintWarnings(bmp, cdas, sa, saLabel) {
  if (!(typeof sa === 'number' && Number.isFinite(sa))) return [];
  const id = String(bmp.cdaId ?? '').toLowerCase();
  const sda = String(bmp.sdaId ?? '').toLowerCase();
  const area = (cdas || [])
    .filter(c => c.landUse === 'BMP' && String(c.cdaId ?? '').toLowerCase() === id
      && String(c.sdaId ?? '').toLowerCase() === sda)
    .reduce((s, c) => s + ((c.postIn ?? c.areaIn) || 0), 0);
  if (area === 0) {
    return [`${NO_BMP_COVER} — the BMP should be its CDA’s “BMP” land cover in ${bmp.sdaId} (${fmtN(sa)} SF).`];
  }
  if (Math.abs(area - sa) > 1) {
    return [`${FOOTPRINT_MSG_FMT.replace('{sa}', saLabel)} — the CDA has ${fmtN(area)} SF of “BMP” land cover ` +
      `in ${bmp.sdaId}; the ${saLabel} is ${fmtN(sa)} SF.`];
  }
  return [];
}

// Template Sizing Check rules of a green roof (✗ in CY, ⚠ in CZ), plus the
// informational MWR-default flag (ŋ2 only matters with a drainage layer).
function _grWarnings(bmp, cda, cdas) {
  const g = bmp.greenRoof;
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const out = [];
  if (!isNum(g.sa)) out.push(`${GR_SA_MISSING} — enter the green roof area SA (BMP col CI); no credit until then.`);
  if (!isNum(g.d)) out.push(`${GR_D_MISSING} — enter the media depth d in inches (BMP col CJ); no credit until then.`);
  else if (g.d < GR_MIN_MEDIA_IN) {
    out.push(`${GR_D_MIN} — the media must be at least ${GR_MIN_MEDIA_IN} in deep (SWMP-BMP Calc ‘3.2’ E30).`);
  }
  if (isInvalidNumber(g.eta1)) {
    out.push(`${GR_ETA1_TEXT} — BMP col CK holds “${g.eta1.text}”; the official C35 is #VALUE!, so the roof gets no Sv.`);
  }
  if (isInvalidNumber(g.eta2)) {
    out.push(`${GR_ETA2_TEXT} — BMP col CM holds “${g.eta2.text}”, which the template reads as 0.`);
  }
  if (isNum(g.sa)) {
    const cover = (cda && cda.cover) || {};
    const imp = GR_IMPERVIOUS_LAND_USES.reduce((s, lu) => s + (cover[lu] || 0), 0);
    if (imp > g.sa) {
      out.push(`${GR_CDA_RATIO} — the CDA has ${fmtN(imp)} SF impervious draining onto ${fmtN(g.sa)} SF of ` +
        'green roof; Guidebook §3.2.1 allows at most 1:1. Warning only: the Max BMP Credit is not reduced.');
    }
    out.push(...cdaFootprintWarnings(bmp, cdas, g.sa, 'GR SA'));
  }
  if (typeof g.eta1 === 'number' && g.eta1 <= 0) {
    out.push(`${GR_ETA1_ZERO} — ŋ1 = ${g.eta1} gives the media no storage; enter the tested value, or ` +
      `${GR_ETA1_DEFAULT} if unknown (SWMP-BMP Calc ‘3.2’ E31).`);
  }
  const defaults = [];
  if (g.eta1 == null) defaults.push(`ŋ1 = ${GR_ETA1_DEFAULT} (C31)`);
  if (g.eta2 == null && isNum(g.dl) && g.dl > 0) defaults.push(`ŋ2 = ${GR_ETA2_DEFAULT} (C33)`);
  if (defaults.length) {
    out.push(`${GR_MWR_DEFAULT}: ${defaults.join(', ')} is DOEE’s baseline for an unknown ` +
      'maximum water retention — replace with the tested value of the specified media / drainage layer (BMP col CK / CM).');
  }
  return out;
}

// Green Roof — official '3.2 Green Roof' C35: Sv = SA·((d·ŋ1) + (DL·ŋ2))/12,
// × 0.5 when irrigated (Guidebook Eq. 3.1); C36 Rv = Sv. General Retention
// '2. BMP Data' F "Green Roof", S = Sv, T = MIN(1·S, R).
function _renderGreenRoof(project, bmp, cda, params, link = null, cdas = []) {
  const design = bmpDesignFor(bmp, params);
  const g = bmp.greenRoof;
  const official = greenRoofSv(g, bmp.subType);
  const mult = typeof design.retMultiplier === 'number' ? design.retMultiplier : 0;
  const rvTrace = rvFromSv(official.value, mult);
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const shown = (v, unit) => (isNum(v) ? `${fmtN(v, 2)}${unit}` : '— (not entered)');
  const eta = (v, def, cell) => (v == null ? `${def} (DOEE baseline default, ${cell})`
    : isInvalidNumber(v) ? `“${v.text}” — not a number` : `${v}`);
  const n = (v) => (isNum(v) ? v : 0);
  const tail = official.irrigated ? ` × ${GR_IRRIGATED_FACTOR}` : '';
  const warns = _grWarnings(bmp, cda, cdas).map(w => renderWarn(w)).join('');
  return renderSheetShell({
    title: `${bmp.name} — Green Roof`,
    sub:   `${project.name || ''} · ${bmp.sdaId} · ${bmp.cdaId || ''}`,
    body:
      renderBlock('INPUTS', renderKvTable([
        ['BMP', `${bmp.name} (${bmp.type})`],
        ['SDA', bmp.sdaId],
        ['CDA', bmp.cdaId || '—'],
        ['Sub-Type', `${bmp.subType} (official C34 = “${official.irrigated ? 'Irrigated' : 'Non-irrigated'}”)`],
        ['Green roof area SA', shown(g.sa, ' SF')],
        ['Media depth d', shown(g.d, ' in')],
        ['Media MWR ŋ1', eta(g.eta1, GR_ETA1_DEFAULT, 'C31')],
        ['Drainage layer DL', isNum(g.dl) ? `${fmtN(g.dl, 2)} in` : '0 in (blank: combined with the media)'],
        ['Drainage layer MWR ŋ2', eta(g.eta2, GR_ETA2_DEFAULT, 'C33')],
        ['Ret. Multiplier', `${mult}`],
      ])) +
      renderBlock('OFFICIAL STORAGE VOLUME (Guidebook Eq. 3.1)',
        _scLine(`Sv = SA × ((d × ŋ1) + (DL × ŋ2)) / 12${official.irrigated ? ' × 0.5 (irrigated)' : ''}`) +
        _scLine(`Sv = ${fmtN(n(g.sa))} × ((${n(g.d)} × ${official.eta1Invalid ? 'not a number' : official.eta1}) + ` +
          `(${n(g.dl)} × ${official.eta2})) / 12${tail} = ` +
          `${_scF(official.value)} cf   [SWMP-BMP Calc ‘3.2’ C35; General Retention S]`, true) +
        renderNote(GR_IRRIGATION_NOTE) + renderNote(GR_AUTH_NOTE) + warns +
        paramsMultiplierWarning(design.retMultiplier, 1, official.value)) +
      _scRvBlock('Retention Volume (Rv) applied', rvTrace, bmp, cda, params, link),
    footer: GR_FOOTER,
  });
}

// Template Sizing Check rules of an infiltration practice (✗ in CY, ⚠ in
// CZ), plus the informational HSG-default Ksat flag. `inp` = the resolved
// infiltrationInputs; `dmax` = the infiltrationDmax trace.
function _infWarnings(bmp, inp, dmax, cda, cdas, hsg) {
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const basin = bmp.subType === INF_BASIN_SUBTYPE;
  const out = [];
  if (!isNum(inp.sa)) out.push(`${INF_SA_MISSING} — enter the infiltration area SA (BMP col CR); no credit until then.`);
  if (!isNum(inp.d)) out.push(`${INF_D_MISSING} — enter the depth d in feet (BMP col CS).`);
  if (isInvalidNumber(inp.ksat)) {
    out.push(`${INF_KSAT_TEXT} — BMP col CT holds “${inp.ksat.text}”; the official C47 / C49 are #VALUE!, so the practice gets no Sv.`);
  }
  const trench = bmp.subType === INF_TRENCH_SUBTYPE;
  if (trench && !(isNum(inp.etaR) && inp.etaR > 0)) {
    out.push(`${INF_ETA} — BMP col CU (stone porosity, typically 0.40, ‘3.8’ C41) must be a positive number; ` +
      'the official C47 divides by it.');
  }
  if (!isInvalidNumber(inp.ksat) && !(isNum(inp.ksat) && inp.ksat >= INF_MIN_KSAT)) {
    out.push(`${INF_KSAT_MIN} — Ksat ${isNum(inp.ksat) ? inp.ksat : 0} ft/d; the official ‘3.8’ E43 requires more than ` +
      `${INF_MIN_KSAT} ft/d for an infiltration practice.`);
  }
  if (dmax.withinRange === false) {
    out.push(`${INF_DMAX} — d = ${inp.d} ft exceeds dmax = ${_scF(dmax.value)} ft; the official C48 reads “Out of Range” ` +
      '(the practice would not drain within 72 hours).');
  }
  if (basin && isNum(inp.d) && inp.d > INF_BASIN_MAX_POND_FT) {
    out.push(`${INF_BASIN_POND} — a basin should pond at most 24 in (Guidebook §3.8.4); d = ${inp.d} ft.`);
  }
  if (trench && isNum(inp.etaR) && inp.etaR > 1) {
    out.push(`${INF_ETA_PCT} — η_r = ${inp.etaR} looks like a percentage; enter the porosity as a decimal (0.40, ‘3.8’ C41).`);
  }
  if (cda && cda.postIn >= INF_CDA_MAX_AC * SQFT_PER_ACRE) {
    out.push(`${INF_CDA} — CDA ${bmp.cdaId} is ${fmtN(cda.postIn / SQFT_PER_ACRE, 2)} ac; Guidebook §3.8.1 ` +
      `limits an infiltration practice's CDA to under ${INF_CDA_MAX_AC} ac.`);
  }
  if (isNum(inp.sa)) out.push(...cdaFootprintWarnings(bmp, cdas, inp.sa, 'Infil SA'));
  if (inp.ksatDefault && isNum(inp.ksat) && inp.ksat > 0) {
    out.push(`${INF_KSAT_DEFAULT}: Ksat ${inp.ksat} ft/d is the HSG ${hsg} default — infiltration needs a ` +
      'field-measured Ksat (Guidebook §3.8.1, Appendix P); enter it in BMP col CT.');
  }
  return out;
}

// Infiltration — official '3.8 Infiltration' C47 dmax and C49 Sv (Guidebook
// Eqs. 3.11 / 3.12 trench, 3.15 / 3.16 basin); C50 Rv = Sv. General
// Retention '2. BMP Data' F "Infiltration", S = Sv, T = MIN(S, R).
function _renderInfiltration(project, bmp, cda, params, link = null, cdas = []) {
  const design = bmpDesignFor(bmp, params);
  const inp = infiltrationInputs(bmp, cdas, params);
  const basin = bmp.subType === INF_BASIN_SUBTYPE;
  const dmax = infiltrationDmax({ subType: bmp.subType, ksat: inp.ksat, etaR: inp.etaR, d: inp.d });
  const sv = infiltrationSv({ subType: bmp.subType, ...inp });
  const mult = typeof design.retMultiplier === 'number' ? design.retMultiplier : 0;
  const rvTrace = rvFromSv(sv.value, mult);
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const n = (v) => (isNum(v) ? v : 0);
  const shown = (v, unit) => (isNum(v) ? `${fmtN(v, 2)}${unit}` : '— (not entered)');
  const hsg = _scRestrictiveHsg(cda);
  const ksatShown = isInvalidNumber(inp.ksat) ? `“${inp.ksat.text}” — not a number`
    : inp.ksatDefault ? (n(inp.ksat) > 0 ? `${inp.ksat} ft/d (default from most restrictive HSG ${hsg} in ${bmp.cdaId})`
      : '0 ft/d (no HSG in the CDA: enter the field Ksat)')
    : `${inp.ksat} ft/d (entered on the BMP row)`;
  const etaShown = isInvalidNumber(inp.etaR) ? `“${inp.etaR.text}” — not a number`
    : `${inp.etaR ?? '—'}${inp.etaRDefault ? ' (PARAMS default, ‘3.8’ C41 “Typically 0.40”)' : ''}` +
      (basin ? ' — not used by a basin' : '');
  const k = n(inp.ksat), eta = n(inp.etaR), d = n(inp.d), sa = n(inp.sa);
  const bad = isInvalidNumber(inp.ksat) || (!basin && isInvalidNumber(inp.etaR));
  const dmaxLine = basin
    ? `dmax = Ksat × t_d = ${k} × ${INF_TD_DAYS} = ${_scF(dmax.value)} ft   [Eq. 3.15; official C47]`
    : `dmax = Ksat × t_d / η_r = ${k} × ${INF_TD_DAYS} / ${eta} = ${_scF(dmax.value)} ft   [Eq. 3.11; official C47]`;
  const svLine = basin
    ? `Sv = SA × (d + Ksat × t_f) = ${fmtN(sa)} × (${d} + ${k} × ${INF_TF_DAYS}) = ${_scF(sv.value)} cf   [Eq. 3.16; official C49; General Retention S]`
    : `Sv = SA × (η_r × d + Ksat × t_f) = ${fmtN(sa)} × (${eta} × ${d} + ${k} × ${INF_TF_DAYS}) = ${_scF(sv.value)} cf   [Eq. 3.12; official C49; General Retention S]`;
  const range = dmax.withinRange == null ? 'not checked'
    : dmax.withinRange ? `d = ${d} ft ≤ dmax ${_scF(dmax.value)} ft — Within range ✓`
    : `d = ${d} ft > dmax ${_scF(dmax.value)} ft — Out of Range ✗`;
  const warns = _infWarnings(bmp, inp, dmax, cda, cdas, hsg).map(w => renderWarn(w)).join('');
  return renderSheetShell({
    title: `${bmp.name} — Infiltration`,
    sub:   `${project.name || ''} · ${bmp.sdaId} · ${bmp.cdaId || ''}`,
    body:
      renderBlock('INPUTS', renderKvTable([
        ['BMP', `${bmp.name} (${bmp.type})`],
        ['SDA', bmp.sdaId],
        ['CDA', bmp.cdaId || '—'],
        ['Design type', `${bmp.subType} (official C46 = “${bmp.subType}”)`],
        ['Infiltration area SA', shown(inp.sa, ' SF')],
        ['Depth d', shown(inp.d, ' ft')],
        ['Ksat', ksatShown],
        ['Stone porosity η_r', etaShown],
        ['t_f (fill time) / t_d (max drawdown)', `${INF_TF_DAYS} d / ${INF_TD_DAYS} d (official C44 / C45)`],
        ['Ret. Multiplier', `${mult}`],
      ])) +
      renderBlock('MAXIMUM DEPTH (72-hour drawdown)',
        (bad ? _scLine('dmax not computed: an input is not a number (#VALUE!)') : _scLine(dmaxLine)) +
        _scLine(range, true)) +
      renderBlock('OFFICIAL STORAGE VOLUME',
        _scLine(svLine, true) + renderNote(INF_AUTH_NOTE) + warns +
        paramsMultiplierWarning(design.retMultiplier, 1, sv.value)) +
      _scRvBlock('Retention Volume (Rv) applied', rvTrace, bmp, cda, params, link),
    footer: INF_FOOTER,
  });
}

function _renderTrees(project, bmp, params) {
  const trace = treeRetentionCredit(bmp.trees, params.treeCredits);
  const counts = renderKvTable([
    ['BMP',               `${bmp.name} (${bmp.type})`],
    ['SDA',               bmp.sdaId],
    ['Planted Small',     fmtN(bmp.trees.plantedSmall)],
    ['Planted Large',     fmtN(bmp.trees.plantedLarge)],
    ['Preserved Small',   fmtN(bmp.trees.preservedSmall)],
    ['Preserved Large',   fmtN(bmp.trees.preservedLarge)],
    ['Preserved Special', fmtN(bmp.trees.preservedSpecial)],
    ['Preserved Heritage',fmtN(bmp.trees.preservedHeritage)],
  ]);
  return renderSheetShell({
    title: `${bmp.name} — ${bmp.type}`,
    sub:   `${project.name || ''} · ${bmp.sdaId}`,
    body:
      renderBlock('INPUTS', counts) +
      renderBlock('RETENTION CREDIT', renderTrace(trace)) +
      renderResult('Rv Applied', trace.value, 'cf', true),
    footer: TREE_FOOTER,
  });
}

// A PP / Bio / Swale row whose Type + Sub-Type has no PARAMS_BMP row: the
// template's PARAMS lookups return "", so Sv and Rv are 0 (Wet Swale keeps
// Sv = pool + ED); only a tree credit on the same row survives.
function _renderNoParams(project, bmp, cdas, params, link = null) {
  const o = link ?? bmpOutputs(bmp, cdas, params);
  return renderSheetShell({
    title: `${bmp.name} — ${bmp.type} (${bmp.subType || 'no sub-type'})`,
    sub:   `${project.name || ''} · ${bmp.sdaId} · ${bmp.cdaId || ''}`,
    body:
      renderBlock('INPUTS', renderKvTable([
        ['BMP', `${bmp.name} (${bmp.type} / ${bmp.subType ?? ''})`],
        ['SDA', bmp.sdaId],
        ['CDA', bmp.cdaId || '—'],
      ])) +
      renderBlock('NO PARAMS_BMP ROW',
        renderWarn(bmpParamWarning(bmp, params)) +
        renderNote('The template looks up porosities and the retention multiplier by Type AND Sub-Type ' +
          '(Dry / Wet Swale use "—"). With no match those cells are blank, so the BMP earns no storage ' +
          'or retention credit. Pick a Sub-Type from the dropdown to restore the credit.') +
        _scLine(`Sv = ${_scF(o.sv)} cf`, true) +
        _scLine(`Rv applied = ${_scF(o.rvApplied)} cf${o.treeRv > 0 ? ' (tree credit on this row only)' : ''}`, true)),
    footer: 'Template BMP sheet · PARAMS_BMP lookup',
  });
}

// Per-BMP calc page by BMP Type: the parsed sub-object it needs and its
// renderer. Each newer type adds its row here.
const BMP_PAGE_RENDERERS = {
  'Permeable Pavement': { sub: 'pp',           render: _renderPp },
  'Bioretention':       { sub: 'bio',          render: _renderBio },
  'Dry Swale':          { sub: 'swale',        render: _renderDrySwale },
  'Wet Swale':          { sub: 'wetSwale',     render: _renderWetSwale },
  'Grass Channel':      { sub: 'grassChannel', render: _renderGrassChannel },
  'Rainwater Harvesting': { sub: 'rwh',        render: _renderRwh },
  'Impervious Surface Disconnection': { sub: 'disc', render: _renderDisc },
  'Green Roof':         { sub: 'greenRoof',    render: _renderGreenRoof },
  'Infiltration':       { sub: 'infiltration', render: _renderInfiltration },
};

// `allBmps`: the full BMP list, so treatment-train volume routed between
// BMPs is counted even when only some pages are rendered.
export function renderBmpSheets(project, bmps, cdas, params, allBmps = bmps) {
  const pages = [];
  const outs = trainOutputs(allBmps, cdas, params);
  const shared = new Set(sharedCdaBmps(allBmps));
  const linkFor = (bmp) => {
    const i = allBmps.indexOf(bmp);
    const o = i >= 0 ? outs[i] : bmpOutputs(bmp, cdas, params);
    return { ...o, sharedCda: shared.has(bmp) };
  };
  for (const bmp of bmps) {
    const link = linkFor(bmp);
    const page = BMP_PAGE_RENDERERS[bmp.type];
    if (bmpParamWarning(bmp, params)) {
      if (page && bmp[page.sub]) pages.push(_renderNoParams(project, bmp, cdas, params, link));
    } else if (page && bmp[page.sub]) {
      pages.push(page.render(project, bmp, _cdaFor(bmp, cdas), params, link, cdas));
    } else if (bmp.type === 'Planted Trees' || bmp.type === 'Preserve Trees') {
      pages.push(_renderTrees(project, bmp, params));
    }
  }
  return pages;
}

const MEP_STEPS = [
  ['Step 1', 'Treat impervious area to the Maximum Extent Practicable (SWRv-equivalent)'],
  ['Step 2', 'Evaluate alternative BMP locations where Step 1 is infeasible'],
  ['Step 3', 'Manage remaining runoff via conveyance and detention'],
  ['Step 4', 'Discharge to MS4 only if Steps 1-3 are infeasible'],
];

// Named MEP_IMPERVIOUS_USES (not IMPERVIOUS_LAND_USES) to avoid a top-level
// const collision in the single-file build. build.js strips import/export
// and concatenates all .mjs sources into one script scope; calc.mjs already
// declares a module-local `IMPERVIOUS_LAND_USES` with the same members.
const MEP_IMPERVIOUS_USES = new Set([
  'Impervious Vehicular', 'Impervious Non-Vehicular', 'BMP',
]);
const MEP_TARGET_RAIN_IN = 1.2;

function _imperviousInLodByProwSda(sdas) {
  const out = {};
  // Seed every PROW SDA with 0 so all-pervious PROW SDAs still appear in the table.
  for (const r of sdas) {
    if (r.inProw === 'Yes') {
      out[r.sdaId] = out[r.sdaId] || 0;
    }
  }
  // Accumulate impervious area.
  for (const r of sdas) {
    if (r.inProw !== 'Yes') continue;
    if (!MEP_IMPERVIOUS_USES.has(r.landUse)) continue;
    out[r.sdaId] = (out[r.sdaId] || 0) + (r.postIn || 0);
  }
  return out;
}

export function renderMepSheet(project, sdas, bmps, cdas, params) {
  const stepsHtml = MEP_STEPS.map(([n, desc]) =>
    `<div class="cs-formula-line"><b>${esc(n)}</b> — ${esc(desc)}</div>`
  ).join('');

  const hasProwSdas = sdas.some(r => r.inProw === 'Yes');
  if (!hasProwSdas) {
    return renderSheetShell({
      title: 'MEP Summary (PROW)',
      sub:   `${project.name || ''} · DDOT Maximum Extent Practicable`,
      body:
        renderBlock('DDOT MEP 4-STEP PROCESS', stepsHtml) +
        renderNote('No PROW SDAs in this project — MEP does not apply.'),
      footer: 'DOEE Guidebook Appendix B · DDOT GI Standards 2014',
    });
  }

  const impByProwSda = _imperviousInLodByProwSda(sdas);
  const prowSdaIds = Object.keys(impByProwSda);
  const rvBySda = rvProvidedPerSda(bmps, cdas, params);
  const headers = ['SDA', 'Impervious In LOD (sf)', 'MEP Target @ 1.2″ (cf)',
                   'Rv Provided (cf)', 'Deficit (cf)', 'Status'];
  const rows = prowSdaIds.map(sdaId => {
    const imp = impByProwSda[sdaId];
    const target = imp * MEP_TARGET_RAIN_IN / 12;
    const provided = rvBySda[sdaId] || 0;
    const deficit = Math.max(0, target - provided);
    const status = deficit <= 0 ? '✓ MET' : 'DEFICIT — document in SWMP narrative';
    return [sdaId, fmtN(imp), fmtN(target, 0), fmtN(provided, 0), fmtN(deficit, 0), status];
  });

  const body =
    renderBlock('DDOT MEP 4-STEP PROCESS', stepsHtml) +
    renderBlock('PER-PROW-SDA METRICS', renderDataTable(headers, rows)) +
    renderNote('Narrative evidence for Steps 2–4 (infiltration suitability, infrastructure constraints, BMP placement rationale) lives in the DDOT MEP Worksheet file produced by the populator. This page summarizes derivable numerical metrics only.');

  return renderSheetShell({
    title: 'MEP Summary (PROW)',
    sub:   `${project.name || ''} · DDOT Maximum Extent Practicable`,
    body,
    footer: 'DOEE Guidebook Appendix B · DDOT GI Standards 2014',
  });
}

export function renderDetentionSheet(project, summary, p2In, p15In) {
  if (!summary.anyRequired) {
    const body = renderNote(
      `No detention required — Post ≤ Pre for all SDAs at both the 2-yr (${p2In}″) and 15-yr (${p15In}″) storms.`
    );
    return renderSheetShell({
      title: 'Detention Summary (2-yr / 15-yr)',
      sub:   project.name || '',
      body,
      footer: 'DOEE Guidebook §2.4 · DOEE Compliance Calculator Sheet 3',
    });
  }
  const triggered = summary.perSda.filter(s => s.p2Required || s.p15Required);
  const headers = [
    'SDA', 'Pre CN', 'Post CN',
    `2-yr Pre Q (${p2In}″)`, `2-yr Post Q`, '2-yr Req?',
    `15-yr Pre Q (${p15In}″)`, `15-yr Post Q`, '15-yr Req?',
  ];
  const rows = triggered.map(s => [
    s.sdaId,
    fmtN(s.preCn, 1),
    fmtN(s.postCn, 1),
    fmtN(s.p2PreQ, 3) + '″',
    fmtN(s.p2PostQ, 3) + '″',
    s.p2Required ? 'YES' : 'no',
    fmtN(s.p15PreQ, 3) + '″',
    fmtN(s.p15PostQ, 3) + '″',
    s.p15Required ? 'YES' : 'no',
  ]);
  const body =
    renderBlock('SDAs REQUIRING DETENTION (Post Q > Pre Q)', renderDataTable(headers, rows)) +
    renderNote(`Storm depths from PARAMS_Detention: 2-yr = ${p2In}″, 15-yr = ${p15In}″. CNs are area-weighted using DOEE detention defaults (Nat 70, Comp 74, Imp 98, BMP 98).`);
  return renderSheetShell({
    title: 'Detention Summary (2-yr / 15-yr)',
    sub:   project.name || '',
    body,
    footer: 'DOEE Guidebook §2.4 · SCS CN runoff method',
    landscape: true,
  });
}

// DOEE MS4 minimum requirements (template DOEE_COMPLIANCE G..N; official
// General Retention '1. Site Drainage Areas' AX..BD) as a table.
function _minReqBlock(project, minReq) {
  const cf = (v) => (typeof v === 'number' ? fmtN(v, 0) : v);
  const headers = ['SDA', '≥50% SWRv Retained?', 'Veh. Access Vol (cf)', 'Veh. Access Addressed?',
    'Treated (cf)', 'Treatment for 50%?', 'Vol. to Treat 50% (cf)', 'WQTv Met?',
    'Vol. to Treat WQTv (cf)', 'Min. Req. Met?'];
  const rows = minReq.sdas.map(s => [
    s.sdaId, s.halfRetained, cf(s.vehVolCf), s.vehAddressed, cf(s.treatedCf),
    s.treatmentRequired, cf(s.treat50Cf), s.wqtvMet, cf(s.wqtvRemainingCf), s.met,
  ]);
  rows.push(['SITE', '', '', '', '', '', '', '', '', minReq.siteMet]);
  const sys = project.ms4 || '(not set)';
  return renderBlock('DOEE MINIMUM REQUIREMENTS (MS4 / AWDZ)', renderDataTable(headers, rows)) +
    renderNote(`Sewer system: ${sys}; AWDZ: ${project.awdz || '(not set)'}. ` +
      "DOEE General Retention Compliance Calculator, '1. Site Drainage Areas' AX–BD: in Tidal / " +
      "Non-tidal MS4, at least 50% of each SDA's SWRv must be retained (otherwise treatment is " +
      'required and the SDA fails), and outside the PROW the runoff from vehicular access areas ' +
      'must be retained or treated by BMPs whose CDAs cover that area (per BMP: retained + ' +
      'additional treatment ≥ 1/2 of 0.95·P/12·vehicular area). In an AWDZ, retained + treated must ' +
      'also cover SWRv + WQTv (1.7″). The official DOEE calculator is the authoritative compliance source.') +
    renderNote("PROW SDAs that do not meet SWRv or these minimums follow DOEE's Maximum Extent Practicable (MEP) procedure; the calculator still reports them as not met.");
}

export function renderCompliancePage(project, rows, minReq = null) {
  const { perRow, siteTotal } = swrvComplianceTableRows(rows, false /* verbose */, minReq);
  const dataRows = perRow.map(r => [
    r.sdaId, fmtN(r.swrvReqCf, 0), fmtN(r.rvProvidedCf, 0),
    fmtN(r.pct, 0) + '%', r.status,
  ]);
  const totalRow = [
    siteTotal.sdaId, fmtN(siteTotal.swrvReqCf, 0), fmtN(siteTotal.rvProvidedCf, 0),
    fmtN(siteTotal.pct, 0) + '%', siteTotal.status,
  ];
  const headers = ['SDA', 'SWRv Required (cf)', 'Rv Provided (cf)', '% Met', 'Status'];
  const body =
    renderBlock('SITE COMPLIANCE ROLL-UP', renderDataTable(headers, [...dataRows, totalRow])) +
    renderNote('Compliance is evaluated per SDA (21 DCMR §599). The site-total row shows aggregate retention but does not alone demonstrate compliance.' +
      (minReq ? ` Status "✗ FAIL — min. req." = SWRv retained but DOEE's Minimum Requirements Met is "No" (below).` : '')) +
    (minReq ? _minReqBlock(project, minReq) : '');
  return renderSheetShell({
    title: 'Site Compliance Roll-up',
    sub:   project.name || '',
    body,
    footer: '21 DCMR §599 · DOEE Compliance Calculator Sheet 4',
  });
}

function _eisaDirectTableRows(trace) {
  return trace.perRow.map(r => [
    r.landUse, r.hsg, fmtN(r.area), r.depthIn.toFixed(3), fmtN(r.volumeCf, 0),
  ]);
}

function _eisaTr55TableRows(trace) {
  return trace.perRow.map(r => [
    r.landUse, r.hsg, fmtN(r.area), r.cn, r.depthIn.toFixed(3), fmtN(r.volumeCf, 0),
  ]);
}

export function renderEisaDirectSheet(project, pre, post) {
  const headers = ['Land Use', 'HSG', 'Area (sf)', 'Depth @ 1.7″ (in)', 'Volume (cf)'];
  const delta = post.value - pre.value;
  const pass  = delta <= 0;
  const body =
    renderBlock('PRE-DEVELOPMENT', renderDataTable(headers, _eisaDirectTableRows(pre))) +
    renderResult('Pre total', pre.value, 'cf', true) +
    renderBlock('POST-DEVELOPMENT', renderDataTable(headers, _eisaDirectTableRows(post))) +
    renderResult('Post total', post.value, 'cf', true) +
    renderResult(pass ? 'Δ ≤ 0 — Direct method passes (pre-BMP)' : 'Δ > 0 — relies on BMP storage',
                 delta, 'cf', pass) +
    renderNote('Depth deductions: impervious loses 0.1″ to depression; pervious loses 0.2″ depression + Horton infiltration (24 hr). See EISA §438 TG (EPA, Dec 2009).');
  return renderSheetShell({
    title: 'EISA §438 — Direct Determination',
    sub:   `${project.name || ''} · 95th percentile storm = 1.7″`,
    body,
    footer: 'EISA §438 TG (EPA, Dec 2009)',
  });
}

export function renderEisaTr55Sheet(project, pre, post) {
  const headers = ['Land Use', 'HSG', 'Area (sf)', 'CN', 'Depth @ 1.7″ (in)', 'Volume (cf)'];
  const delta = post.value - pre.value;
  const pass  = delta <= 0;
  const formula =
    '<div class="cs-formula-line">S  = 1000 / CN − 10</div>' +
    '<div class="cs-formula-line">Ia = 0.2 · S</div>' +
    '<div class="cs-formula-line">Q  = (P − Ia)² / (P − Ia + S)   if P > Ia, else 0</div>';
  const body =
    renderBlock('TR-55 FORMULAS', formula) +
    renderBlock('PRE-DEVELOPMENT', renderDataTable(headers, _eisaTr55TableRows(pre))) +
    renderResult('Pre total', pre.value, 'cf', true) +
    renderBlock('POST-DEVELOPMENT', renderDataTable(headers, _eisaTr55TableRows(post))) +
    renderResult('Post total', post.value, 'cf', true) +
    renderResult(pass ? 'Δ ≤ 0 — TR-55 method passes (pre-BMP)' : 'Δ > 0 — relies on BMP storage',
                 delta, 'cf', pass) +
    renderNote('CN values from PARAMS table (SCS method). Impervious CN = 98 for all HSGs.');
  return renderSheetShell({
    title: 'EISA §438 — TR-55 (SCS CN method)',
    sub:   `${project.name || ''} · 95th percentile storm = 1.7″`,
    body,
    footer: 'EISA §438 TG (EPA, Dec 2009) · TR-55 1986',
  });
}

export function renderExecutiveSummarySheet(project, agg, complianceRows, direct, tr55, electedMethod, bmpWarnings = [], minReq = null) {
  // Block A — Site DA roll-up.
  const daHeaders = ['Land Cover', 'Pre (sf)', 'Post (sf)', 'Δ (sf)'];
  const daRows = [
    ['Natural (Woods)',   fmtN(agg.pre.natural),    fmtN(agg.post.natural),    fmtN(agg.post.natural    - agg.pre.natural)],
    ['Compacted (Open)',  fmtN(agg.pre.compacted),  fmtN(agg.post.compacted),  fmtN(agg.post.compacted  - agg.pre.compacted)],
    ['Impervious',        fmtN(agg.pre.impervious), fmtN(agg.post.impervious), fmtN(agg.post.impervious - agg.pre.impervious)],
    ['BMP',               fmtN(agg.pre.bmp),        fmtN(agg.post.bmp),        fmtN(agg.post.bmp        - agg.pre.bmp)],
    ['TOTAL LOD',         fmtN(agg.preTotal),       fmtN(agg.postTotal),       fmtN(agg.postTotal       - agg.preTotal)],
  ];
  const daKv = renderKvTable([
    ['Pre impervious %',  fmtN(agg.impPctPre, 1) + '%'],
    ['Post impervious %', fmtN(agg.impPctPost, 1) + '%'],
  ]);

  // Block B — Per-SDA SWRv.
  const swrvHeaders = ['SDA', 'SWRv Required (cf)', 'Rv Provided (cf)', '% Met', 'Status'];
  const { perRow, siteTotal } = swrvComplianceTableRows(complianceRows, true /* compact */, minReq);
  const swrvRows = perRow.map(r => [
    r.sdaId, fmtN(r.swrvReqCf, 0), fmtN(r.rvProvidedCf, 0),
    fmtN(r.pct, 0) + '%', r.status,
  ]);
  swrvRows.push([
    siteTotal.sdaId, fmtN(siteTotal.swrvReqCf, 0), fmtN(siteTotal.rvProvidedCf, 0),
    fmtN(siteTotal.pct, 0) + '%', siteTotal.status,
  ]);

  // Block C — EISA.
  const applies = electedMethod === 'Yes';
  const eisaKv = applies
    ? renderKvTable([
        ['Direct — Pre',  fmtN(direct.preCf, 0) + ' cf'],
        ['Direct — Post', fmtN(direct.postCf, 0) + ' cf'],
        ['Direct — Δ (post − pre)',        fmtN(direct.deltaCf, 0) + ' cf'],
        ['Direct — Net after BMP storage', fmtN(direct.netCf, 0) + ' cf · ' + (direct.pass ? '✓' : '✗')],
        ['TR-55 — Pre',  fmtN(tr55.preCf, 0) + ' cf'],
        ['TR-55 — Post', fmtN(tr55.postCf, 0) + ' cf'],
        ['TR-55 — Δ (post − pre)',        fmtN(tr55.deltaCf, 0) + ' cf'],
        ['TR-55 — Net after BMP storage', fmtN(tr55.netCf, 0) + ' cf · ' + (tr55.pass ? '✓' : '✗')],
        ['EISA §438 applies', 'Yes — see EISA Compliance page for engineer-elected method'],
      ])
    : renderKvTable([
        ['EISA §438 applies', electedMethod === 'No' ? 'No' : '(not specified)'],
      ]);

  const body =
    renderBlock('SITE DA — LAND COVER ROLL-UP', renderDataTable(daHeaders, daRows) + daKv) +
    renderBlock('PER-SDA SWRv COMPLIANCE',       renderDataTable(swrvHeaders, swrvRows)) +
    renderBlock('EISA §438 RESULT',              eisaKv) +
    (bmpWarnings.length
      ? renderBlock('BMP WARNINGS (one CDA per structural BMP · treatment trains)',
          bmpWarnings.map(w => renderWarn(w)).join(''))
      : '');

  return renderSheetShell({
    title: 'Executive Summary',
    sub:   `${project.name || ''} · ${project.number || ''}`,
    body,
    footer: '21 DCMR §599 · EISA §438 · DOEE Guidebook Jan 2020',
  });
}

export const EISA_BMP_CREDIT_NOTE =
  "EISA 438 credits infiltration only (template EISA_DIRECT / EISA_TR55 \"Volume Infiltrated in BMPs\"): a BMP with an underdrain earns only the storage below the underdrain (d_sump × η_gravel × SA_bot, BMP col AT); every other BMP earns its Rv applied (col AS).";

// electedMethod is the value of PROJECT!B11 — a Yes/No field indicating whether
// EISA §438 applies to this project, NOT a method selector.
export function renderEisaComplianceSheet(project, direct, tr55, bmpStorage, electedMethod) {
  const bmpHeaders = ['BMP', 'Type', 'SDA', 'EISA credit (cf)'];
  const bmpRows = bmpStorage.map(b => [b.name, b.type, b.sdaId, fmtN(b.rvCf, 0)]);
  const bmpTotal = bmpStorage.reduce((s, b) => s + (b.rvCf || 0), 0);
  bmpRows.push(['', '', 'TOTAL', fmtN(bmpTotal, 0)]);

  const directNet = direct.deltaCf - bmpTotal;
  const tr55Net   = tr55.deltaCf   - bmpTotal;
  const comparison = [
    ['Direct Determination', fmtN(direct.preCf, 0), fmtN(direct.postCf, 0), fmtN(direct.deltaCf, 0),
      fmtN(directNet, 0), directNet <= 0 ? '✓ PASS' : '✗ FAIL'],
    ['TR-55 (SCS CN)',       fmtN(tr55.preCf, 0),   fmtN(tr55.postCf, 0),   fmtN(tr55.deltaCf, 0),
      fmtN(tr55Net, 0),   tr55Net   <= 0 ? '✓ PASS' : '✗ FAIL'],
  ];
  const cmpHeaders = ['Method', 'Pre (cf)', 'Post (cf)', 'Δ (cf)', 'Net after BMP (cf)', 'Status'];

  const applies = electedMethod === 'Yes';
  const bothPass = directNet <= 0 && tr55Net <= 0;
  const eitherPass = directNet <= 0 || tr55Net <= 0;
  const summary =
    !applies ? 'EISA §438 does not apply (PROJECT!B11 = "No").'
    : bothPass ? 'Both methods pass with BMP storage credited — compliant.'
    : eitherPass ? 'One method passes with BMP storage credited — compliant under the passing method; engineer selects which to submit.'
    : 'Neither method passes with BMP storage credited — additional retention required to meet EISA §438.';

  const body =
    renderBlock('BMP STORAGE (EISA 438 CREDIT)', renderDataTable(bmpHeaders, bmpRows)) +
    renderNote(EISA_BMP_CREDIT_NOTE) +
    renderBlock('METHOD COMPARISON', renderDataTable(cmpHeaders, comparison)) +
    renderNote(`EISA §438 applies: ${electedMethod || '(PROJECT!B11 not specified)'}. ${summary}`);
  return renderSheetShell({
    title: 'EISA §438 — Compliance with BMP Storage',
    sub:   project.name || '',
    body,
    footer: 'EISA §438 TG (EPA, Dec 2009)',
  });
}

// EISA §438 Direct Determination timestep view. Two portrait pages
// (summary + hourly roll-up, one row per elapsed hour) because each
// .calc-sheet is a single printed page with overflow:hidden.
// renderDataTable HTML-escapes every cell, so pass plain values only.
export function renderEisaTimestepSheet(project, trace) {
  if (!trace || !trace.timeSteps || trace.timeSteps.length === 0) return [];
  const steps = trace.timeSteps;
  const stormIn = steps.reduce((s, t) => s + (t.rainIn || 0), 0);
  // Derive the timestep width and span from the trace itself so these pages
  // cannot drift from scsType2Hyetograph.
  const stepMin = trace.stepMin
    ?? (steps.length > 1 ? steps[1].tMin - steps[0].tMin : 60);
  const maxTMin = steps.reduce((m, s) => Math.max(m, s.tMin || 0), 0);
  const hourCount = Math.max(1, Math.ceil((maxTMin + stepMin) / 60));
  const sub = `${project.name || ''} · ${project.number || ''}`;

  const inputs = renderKvTable([
    ['Design storm (in)',         fmtN(stormIn, 2)],
    ['Timestep (min)',            String(stepMin)],
    ['Loss model',                trace.lossModelUsed || '—'],
    ['Hyetograph',                'SCS Type II (NRCS TR-55 Table 5-1)'],
    ['Pre area (sf)',             fmtN(trace.areaSf?.pre ?? 0, 0)],
    ['Post area (sf)',            fmtN(trace.areaSf?.post ?? 0, 0)],
    ['BMP storage provided (CF)', fmtN(trace.bmpSvCf ?? 0, 0)],
    ['BMP storage used (CF)',     fmtN(trace.bmpSvUsedCf ?? 0, 0)],
  ]);
  const summary = renderKvTable([
    ['Peak pre excess (in/step)',      fmtN(trace.peaks?.preIn, 4)],
    ['Peak post excess (in/step)',     fmtN(trace.peaks?.postIn, 4)],
    ['Peak post-with-BMP (in/step)',   fmtN(trace.peaks?.postWithBmpIn, 4)],
    ['Total pre runoff (CF)',          fmtN(trace.totals?.preCf, 1)],
    ['Total post runoff (CF)',         fmtN(trace.totals?.postCf, 1)],
    ['Net post runoff after BMP (CF)', fmtN(trace.totals?.netPostCf, 1)],
  ]);

  const summaryPage = renderSheetShell({
    title: 'EISA §438 — Direct Determination Timestep',
    sub,
    body: renderBlock('INPUTS', inputs) +
          renderBlock('PEAKS AND TOTALS', summary) +
          renderNote('Derived timestep cross-check. The DOEE SWMP-BMP Calc spreadsheet is the authoritative compliance source.'),
    footer: `${fmtN(stormIn, 2)}″ design storm distributed via SCS Type II; BMP storage withdrawn from a cumulative budget`,
  });

  const hours = Array.from({ length: hourCount }, () => ({
    rainIn: 0, infilIn: 0, excessPreIn: 0, excessPostIn: 0,
    bmpStorageUsedCf: 0, netPostIn: 0,
  }));
  for (const s of steps) {
    const h = Math.min(hourCount - 1, Math.floor((s.tMin || 0) / 60));
    const b = hours[h];
    b.rainIn           += s.rainIn || 0;
    b.infilIn          += s.infilIn || 0;
    b.excessPreIn      += s.excessPreIn || 0;
    b.excessPostIn     += s.excessPostIn || 0;
    b.bmpStorageUsedCf += s.bmpStorageUsedCf || 0;
    b.netPostIn        += s.netPostIn || 0;
  }
  const hdrs = ['Hour', 'Rain (in)', 'Infil (in)', 'Excess Pre (in)',
    'Excess Post (in)', 'BMP used (CF)', 'Net Post (in)'];
  const rows = hours.map((b, h) => [
    String(h), fmtN(b.rainIn, 3), fmtN(b.infilIn, 3), fmtN(b.excessPreIn, 3),
    fmtN(b.excessPostIn, 3), fmtN(b.bmpStorageUsedCf, 1), fmtN(b.netPostIn, 3),
  ]);
  const detailPage = renderSheetShell({
    title: 'EISA §438 — Direct Determination Timestep (hourly)',
    sub,
    body: renderBlock(`HOURLY SUMMARY (${hourCount} × 1 hr)`, renderDataTable(hdrs, rows)),
    footer: `Aggregated from ${steps.length} ${stepMin}-minute steps`,
  });

  return [summaryPage, detailPage];
}

export function renderAreaSummarySheet(project, areaSummary) {
  if ((!areaSummary.sdaRows || areaSummary.sdaRows.length === 0) &&
      (!areaSummary.cdaRows || areaSummary.cdaRows.length === 0)) {
    return renderSheetShell({
      title: 'Area_Summary',
      sub:   `${project.name || ''} · ${project.number || ''}`,
      body:  renderNote('No SDA/CDA summary data entered yet'),
      footer: 'Area Match tolerance ±1 SF',
    });
  }
  const sdaHeaders = ['SDA_ID',
    'Pre Imp (SF)', 'Pre Comp (SF)', 'Pre Nat (SF)', 'Pre Total Within (SF)',
    'Post Imp (SF)', 'Post Comp (SF)', 'Post Nat (SF)', 'Post BMP (SF)',
    'Post Total (SF)', 'SWRv Required (CF)', 'Area Match?'];
  const sdaRows = areaSummary.sdaRows.map(r => [
    r.sdaId,
    _asN(r.preImp), _asN(r.preComp), _asN(r.preNat), _asN(r.preTotal),
    _asN(r.postImp), _asN(r.postComp), _asN(r.postNat), _asN(r.postBmp),
    _asN(r.postTotal), _asN(r.swrvReq), _asBadge(r.areaMatch),
  ]);
  const cdaHeaders = ['CDA_ID', 'SDA_ID',
    'Pre Total (SF)', 'Post Total (SF)', 'Max BMP Credit (CF) — 1.7″ runoff', 'Area Match?'];
  const cdaRows = areaSummary.cdaRows.map(r => [
    r.cdaId, r.sdaId,
    _asN(r.preTotal), _asN(r.postTotal), _asN(r.maxBmpCredit), _asBadge(r.areaMatch),
  ]);
  const body = [
    renderBlock('SDA Summary — Pre vs. Post land cover + SWRv per SDA_ID',
      renderDataTable(sdaHeaders, sdaRows)),
    renderBlock('CDA Summary — Max BMP Credit per CDA (1.7″ runoff from CDA land cover)',
      renderDataTable(cdaHeaders, cdaRows)),
  ].join('\n');
  // Portrait: this page sits between portrait CDA-Post and BMP pages; a
  // landscape sheet here would force a mid-deck orientation switch that
  // Chromium prints as a blank transition page.
  return renderSheetShell({
    title: 'Area_Summary',
    sub:   `${project.name || ''} · ${project.number || ''}`,
    body,
    footer: 'Area Match tolerance ±1 SF',
  });
}

// Like fmtN but drops trailing zeros (no fixed decimal places).
function _asN(v) {
  if (v == null || v === '') return '—';
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return '—';
  return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

function _asBadge(status) {
  if (status === 'OK')       return '✓ OK';
  if (status === 'MISMATCH') return '⚠ MISMATCH';
  return '—';
}

export function renderTcPathSheet(project, tcPaths) {
  if (!tcPaths || tcPaths.length === 0) return '';
  const headers = ['Path ID', 'Name', 'Method', 'Segments', 'Tc direct (min)', 'Tc total (min)'];
  const rows = tcPaths.map(p => {
    const method = p.tcDirectMin != null ? 'Direct' :
      p.segments.map(s => s.type).join(' + ') || '—';
    const segs = p.segments.length === 0 ? '—' :
      p.segments.map(s => `${s.type}:${s.length}ft`).join(', ');
    const tcDirect = p.tcDirectMin != null ? fmtN(p.tcDirectMin, 1) : '—';
    const tcTotal  = p.tcMin != null ? fmtN(p.tcMin, 1) : '—';
    return [p.pathId || '—', p.name || '—', method, segs, tcDirect, tcTotal];
  });
  // Portrait: this page sits between portrait EISA/Site Compliance pages;
  // a landscape sheet here would force a mid-deck orientation switch that
  // Chromium prints as a blank transition page.
  return renderSheetShell({
    title: 'TC_PATH — Time of Concentration',
    sub:   `${project.name || ''} · ${project.number || ''}`,
    body:  renderBlock('Flow paths', renderDataTable(headers, rows)),
    footer: 'NRCS TR-55 Sheet / Shallow / Channel; floor Tc ≥ 6 min',
  });
}

function _renderPeakDischarge(project, rows, { title, idHeader, showSdaId, footer }) {
  if (!rows || rows.length === 0) return '';
  const hdrs = [
    idHeader,
    ...(showSdaId ? ['SDA_ID'] : []),
    'DA (ac)','Tc (hr)','CN Pre','CN Post',
    'qu Pre','qu Post','Q Pre (in)','Q Post (in)','Qp Pre (cfs)','Qp Post (cfs)',
  ];
  const mapRow = (r, quPre, quPost, qPre, qPost, qpPre, qpPost) => [
    r.areaId,
    ...(showSdaId ? [r.sdaId || '—'] : []),
    fmtN((r.areaSf||0)/SQFT_PER_ACRE, 2), fmtN(r.tcHr, 2), fmtN(r.cnPre, 0), fmtN(r.cnPost, 0),
    fmtN(quPre, 0), fmtN(quPost, 0), fmtN(qPre, 3), fmtN(qPost, 3),
    fmtN(qpPre, 3), fmtN(qpPost, 3),
  ];
  const renderBlockFor = (label, suffix) => renderBlock(label, renderDataTable(
    hdrs,
    rows.map(r => mapRow(r,
      r[`qu${suffix}Pre`], r[`qu${suffix}Post`],
      r[`qPre${suffix}`], r[`qPost${suffix}`],
      r[`qpPre${suffix}`], r[`qpPost${suffix}`],
    )),
  ));
  const body =
    renderBlockFor('2-yr storm', '2yr') +
    renderBlockFor('15-yr storm', '15yr') +
    renderNote('The DOEE SWMP-BMP Calc spreadsheet is the authoritative compliance source; this page is a TR-55 cross-check.');
  return renderSheetShell({
    title,
    sub:   `${project.name || ''} · ${project.number || ''}`,
    body,
    footer,
  });
}

export function renderPeakDischargeSdaSheet(project, rows) {
  return _renderPeakDischarge(project, rows, {
    title: 'Peak Discharge — SDA', idHeader: 'SDA_ID', showSdaId: false,
    footer: 'TR-55 Graphical (SCS Type II, NOAA Atlas 14); Qp = qu · Am · Q',
  });
}

export function renderPeakDischargeCdaSheet(project, rows) {
  return _renderPeakDischarge(project, rows, {
    title: 'Peak Discharge — CDA', idHeader: 'CDA_ID', showSdaId: true,
    footer: 'TR-55 Graphical (SCS Type II); SDA_ID joined from CDA rows',
  });
}

// DOEE_DETENTION_BMP page (2020 CDA-level methodology). Portrait; plain-text
// triggers only — renderDataTable HTML-escapes every cell, so no badges.
export function renderDoeeDetentionBmpSheet(project, rows) {
  if (!rows || rows.length === 0) return '';
  // The BMP column shows the first BMP assigned to the CDA (mirroring the
  // official sheet's first MATCH), while BMP Sv (CF) sums every BMP on that CDA.
  const hdrs = ['CDA', 'BMP', 'SDA', 'CN Pre', 'CN Post', 'DA (SF)', 'BMP Sv (CF)',
    'Rain (in)', 'Pre Q (in)', 'Post Q (in)', 'Adj Q (in)', 'Adj CN', "Det Req'd?"];
  const blockFor = (storm) => renderBlock(`${storm} storm`, renderDataTable(hdrs,
    rows.map(r => {
      const s = r.storms.find(x => x.label === storm) || {};
      return [
        r.cdaId, r.bmpName || '—', r.sdaId || '—',
        fmtN(r.cnPre, 2), fmtN(r.cnPost, 2), fmtN(r.daSf, 0), fmtN(r.bmpSvCf, 0),
        fmtN(s.rainIn, 2), fmtN(s.qPreIn, 3), fmtN(s.qPostIn, 3),
        fmtN(s.adjQIn, 3), fmtN(s.adjCn, 2), s.detRequired || '—',
      ];
    })));
  const body = ['2-yr', '15-yr', '100-yr'].map(blockFor).join('\n') +
    renderNote('The DOEE SWMP-BMP Calc spreadsheet is the authoritative compliance source; this page mirrors its 2020 CDA-level methodology.');
  return renderSheetShell({
    title: 'Detention Summary — 2020 CDA (BMP-Adjusted)',
    sub:   `${project.name || ''} · ${project.number || ''}`,
    body,
    footer: "2-yr trigger when Adj CN > 70 (none for a Tidal MS4 site, DOEE '3. Detention' AD7); 15-yr trigger when Adj CN > Pre CN; 100-yr no trigger",
  });
}
