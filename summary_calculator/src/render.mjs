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
  ppSizingSv, ppRetentionValue, defaultKsat, bioSizingSv, drySwaleSizingSv, rvFromSv, maxBmpCredit, treeRetentionCredit,
  bioFreeboardFt, drySwaleFreeboardFt, SQFT_PER_ACRE,
} from './calc.mjs';
import { rvProvidedPerSda, swrvComplianceTableRows } from './aggregate.mjs';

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
    ['MS4 / Non-MS4', project.ms4 || '—'],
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
    'Max BMP credit = CDA area × 1.7″ / 12',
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
    'Max BMP credit = CDA area × 1.7″ / 12',
  );
}

const PP_FOOTER  = 'DOEE Guidebook §3.5 · Permeable Pavement';
const BIO_FOOTER = 'DOEE Guidebook §3.6 · Bioretention';
const SWALE_FOOTER = 'DOEE Guidebook §3.9 O-2 Dry Swale · DDOT §33.14.5';
const TREE_FOOTER = 'DOEE Guidebook §3.14 · Tree Credits';

// CDA total post area (Area_Summary col D) — every CDA row with this id.
// `rows` feeds the default-Ksat HSG lookup.
function _cdaFor(bmp, cdas) {
  const rows = (cdas || []).filter(c => c.cdaId === bmp.cdaId);
  if (!bmp.cdaId || !rows.length) return null;
  return { cdaId: bmp.cdaId, postIn: rows.reduce((s, c) => s + ((c.postIn ?? c.areaIn) || 0), 0), rows };
}

function _renderPp(project, bmp, cda, params) {
  const designKey = `Permeable Pavement / ${bmp.subType}`;
  const design = params.bmpDesign[designKey] || { nReservoir: 0.40, retMultiplier: 1.0 };
  const inputsHtml = renderKvTable([
    ['BMP',           `${bmp.name} (${bmp.type} / ${bmp.subType})`],
    ['SDA',           bmp.sdaId],
    ['CDA',           bmp.cdaId || '—'],
    ['Surface Area',  `${fmtN(bmp.pp.sa)} sf`],
    ['Reservoir Depth', `${fmtN(bmp.pp.dReservoir, 2)} ft`],
    ['n_reservoir',   `${design.nReservoir}`],
    ['Ret. Multiplier', `${design.retMultiplier}`],
  ]);
  const ksat = typeof bmp.pp.ksat === 'number' ? bmp.pp.ksat : defaultKsat({
    bmpType: bmp.type, subType: bmp.subType, cdaId: bmp.cdaId,
    cdaRows: cda ? cda.rows : [], ksatTable: params.ksatByHsg,
  });
  const svTrace = ppSizingSv({ sa: bmp.pp.sa, dReservoir: bmp.pp.dReservoir,
    nReservoir: design.nReservoir, ksat });
  const rvTrace = ppRetentionValue({ subType: bmp.subType, sa: bmp.pp.sa, dSump: bmp.pp.dSump,
    nReservoir: design.nReservoir, ksat, sv: svTrace.value, retMultiplier: design.retMultiplier });
  const cdaArea = cda ? cda.postIn : 0;
  const maxTrace = maxBmpCredit(cdaArea);
  const rvApplied = maxTrace.value === 0 ? rvTrace.value : Math.min(rvTrace.value, maxTrace.value);
  const pass = rvApplied === rvTrace.value;
  return renderSheetShell({
    title: `${bmp.name} — Permeable Pavement (${bmp.subType})`,
    sub:   `${project.name || ''} · ${bmp.sdaId} · ${bmp.cdaId || ''}`,
    body:
      renderBlock('INPUTS', inputsHtml) +
      renderBlock('STEP 1 — Storage Volume (Sv)', renderTrace(svTrace)) +
      renderBlock('STEP 2 — Retention Volume (Rv)', renderTrace(rvTrace)) +
      renderBlock('STEP 3 — Compliance (Max BMP Credit cap)',
        renderTrace(maxTrace) +
        renderResult(
          pass ? 'Rv provided ≤ Max Credit — OK'
               : `Rv capped at ${fmtN(maxTrace.value, 0)} cf (Max Credit)`,
          rvApplied, 'cf', pass,
        )),
    footer: PP_FOOTER,
  });
}

function _renderBio(project, bmp, cda, params) {
  const designKey = `${bmp.type} / ${bmp.subType}`;
  const design = params.bmpDesign[designKey] || { nMedia: 0.25, nGravel: 0.40, retMultiplier: 1.0 };

  const svTrace = bioSizingSv({
    saTop: bmp.bio.saTop, saBot: bmp.bio.saBot,
    dTopsoil: bmp.bio.dTopsoil, dMedia: bmp.bio.dMedia, nMedia: design.nMedia,
    dChoker: bmp.bio.dChoker, dGravel: bmp.bio.dGravel, nGravel: design.nGravel,
    dPond: bmp.bio.dPond,
  });
  const rvTrace = rvFromSv(svTrace.value, design.retMultiplier);
  const cdaArea = cda ? cda.postIn : 0;
  const maxTrace = maxBmpCredit(cdaArea);
  const rvApplied = maxTrace.value === 0 ? rvTrace.value : Math.min(rvTrace.value, maxTrace.value);
  const pass = rvApplied === rvTrace.value;

  const inputsHtml = renderKvTable([
    ['BMP',       `${bmp.name} (${bmp.type} / ${bmp.subType})`],
    ['SDA',       bmp.sdaId],
    ['CDA',       bmp.cdaId || '—'],
    ['SA_top',    `${fmtN(bmp.bio.saTop)} sf`],
    ['SA_bot',    `${fmtN(bmp.bio.saBot)} sf`],
    ['SA_pond_top', bmp.bio.saPondTop != null ? `${fmtN(bmp.bio.saPondTop)} sf` : '—'],
    ['d_media',   `${fmtN(bmp.bio.dMedia, 2)} ft`],
    ['d_gravel',  `${fmtN(bmp.bio.dGravel, 2)} ft`],
    ['d_pond',    `${fmtN(bmp.bio.dPond, 2)} ft`],
    ['n_media',   `${design.nMedia}`],
    ['n_gravel',  `${design.nGravel}`],
    ['Ret. Multiplier', `${design.retMultiplier}`],
  ]);

  const dMediaTot  = (bmp.bio.dTopsoil || 0) + (bmp.bio.dMedia || 0);
  const dGravelTot = (bmp.bio.dChoker || 0) + (bmp.bio.dGravel || 0);
  const mediaSv  = bmp.bio.saBot * dMediaTot  * design.nMedia;
  const gravelSv = bmp.bio.saBot * dGravelTot * design.nGravel;
  const svBreakdown = `
    <div class="cs-formula-line">media_Sv  = SA_bot × (d_topsoil + d_media) × n_media = ${fmtN(bmp.bio.saBot)} × ${dMediaTot} × ${design.nMedia} = ${fmtN(mediaSv, 0)} cf</div>
    <div class="cs-formula-line">gravel_Sv = SA_bot × (d_choker + d_gravel) × n_gravel = ${fmtN(bmp.bio.saBot)} × ${dGravelTot} × ${design.nGravel} = ${fmtN(gravelSv, 0)} cf</div>
    <div class="cs-formula-line">pond_Sv   = SA_avg × d_pond = ${fmtN(svTrace.components.saAvg)} × ${bmp.bio.dPond} = ${fmtN(svTrace.components.pondSv, 0)} cf</div>
    <div class="cs-formula-line"><b>Sv_total = ${fmtN(svTrace.value, 0)} cf</b></div>
  `;

  const fb = bioFreeboardFt({
    topElev: bmp.bio.topElev, dPond: bmp.bio.dPond, head15: bmp.bio.head15,
    overflowElev: bmp.bio.overflowElev,
    sidewalkElev: bmp.bio.sidewalkElev,
    curbCutElev: bmp.bio.curbCutElev,
  });
  const freeboardBlock = fb == null ? '' : (() => {
    const containments = [bmp.bio.overflowElev, bmp.bio.sidewalkElev, bmp.bio.curbCutElev]
      .filter(e => e != null);
    const minC = Math.min(...containments);
    const dws = bmp.bio.topElev + bmp.bio.dPond + (bmp.bio.head15 || 0);
    const fbIn = fb * 12;
    const passFb = fb >= 0.25;
    return renderBlock('FREEBOARD (DDOT §33.14.5.5 min 3″)', `
      <div class="cs-formula-line">top_elev + d_pond (design water surface) = ${bmp.bio.topElev} + ${bmp.bio.dPond} = ${dws.toFixed(2)} ft</div>
      <div class="cs-formula-line">Min containment = ${minC.toFixed(2)} ft</div>
      <div class="cs-formula-line"><b>Freeboard = ${minC.toFixed(2)} − ${dws.toFixed(2)} = ${fb.toFixed(2)} ft (${fbIn.toFixed(1)}″) ${passFb ? '✓' : '✗'}</b></div>
    `);
  })();

  return renderSheetShell({
    title: `${bmp.name} — ${bmp.type} (${bmp.subType})`,
    sub:   `${project.name || ''} · ${bmp.sdaId} · ${bmp.cdaId || ''}`,
    body:
      renderBlock('INPUTS', inputsHtml) +
      renderBlock('STORAGE VOLUME BREAKDOWN', svBreakdown) +
      renderBlock('STEP 2 — Retention Volume (Rv)', renderTrace(rvTrace)) +
      renderBlock('STEP 3 — Compliance (Max BMP Credit cap)',
        renderTrace(maxTrace) +
        renderResult(
          pass ? 'Rv provided ≤ Max Credit — OK'
               : `Rv capped at ${fmtN(maxTrace.value, 0)} cf (Max Credit)`,
          rvApplied, 'cf', pass,
        )) +
      freeboardBlock,
    footer: BIO_FOOTER,
  });
}

function _renderDrySwale(project, bmp, cda, params) {
  const designKey = `Dry Swale / ${bmp.subType}`;
  const design = params.bmpDesign[designKey] || { nMedia: 0.25, nGravel: 0.40, retMultiplier: 0.6 };

  const svTrace = drySwaleSizingSv({
    saTop: bmp.swale.saTop, saBot: bmp.swale.saBot,
    dTopsoil: bmp.swale.dTopsoil, dMedia: bmp.swale.dMedia, nMedia: design.nMedia,
    dChoker: bmp.swale.dChoker, dGravel: bmp.swale.dGravel, nGravel: design.nGravel,
    dPond: bmp.swale.dPond, method: bmp.swale.method,
    length: bmp.swale.length, bottomWidth: bmp.swale.bottomWidth,
    invUs: bmp.swale.invUs, invDs: bmp.swale.invDs,
    checkDamHeight: bmp.swale.checkDamHeight,
    checkDamSpacing: bmp.swale.checkDamSpacing,
  });
  const rvTrace = rvFromSv(svTrace.value, design.retMultiplier);
  const cdaArea = cda ? cda.postIn : 0;
  const maxTrace = maxBmpCredit(cdaArea);
  const rvApplied = maxTrace.value === 0 ? rvTrace.value : Math.min(rvTrace.value, maxTrace.value);
  const pass = rvApplied === rvTrace.value;

  const inputsHtml = renderKvTable([
    ['BMP', `${bmp.name} (${bmp.type})`],
    ['SDA', bmp.sdaId],
    ['CDA', bmp.cdaId || '—'],
    ['SA_bot', `${fmtN(bmp.swale.saBot)} sf`],
    ['d_media',  `${fmtN(bmp.swale.dMedia, 2)} ft`],
    ['d_gravel', `${fmtN(bmp.swale.dGravel, 2)} ft`],
    ['d_pond',   `${fmtN(bmp.swale.dPond, 2)} ft`],
    ['n_media',  `${design.nMedia}`],
    ['n_gravel', `${design.nGravel}`],
    ['Ret. Multiplier', `${design.retMultiplier}`],
  ]);

  let geometryBlock = '';
  if (svTrace.pondModel === 'wedge') {
    const t = svTrace.pondTrace;
    geometryBlock = renderBlock('CHANNEL GEOMETRY (per DDOT §33.14.5)', `
      <div class="cs-formula-line">L_s = ${bmp.swale.length} ft    w_s = ${bmp.swale.bottomWidth} ft</div>
      <div class="cs-formula-line">inv_US = ${bmp.swale.invUs} ft    inv_DS = ${bmp.swale.invDs} ft</div>
      <div class="cs-formula-line">Slope S = (${bmp.swale.invUs} − ${bmp.swale.invDs}) / ${bmp.swale.length} = ${t.slope.toFixed(4)} ft/ft</div>
      <div class="cs-formula-line">Check dam H_cd = ${bmp.swale.checkDamHeight} ft    Spacing X_cd = ${bmp.swale.checkDamSpacing} ft</div>
      <div class="cs-formula-line">N_cd = floor(${bmp.swale.length} / ${bmp.swale.checkDamSpacing}) = ${t.nDams} dams</div>
    `) + renderBlock('POND STORAGE PER CHECK DAM (3D WEDGE)', `
      <div class="cs-formula-line">Full wedge upstream length = H_cd / S = ${bmp.swale.checkDamHeight} / ${t.slope.toFixed(4)} = ${t.fullWedgeBase.toFixed(1)} ft</div>
      <div class="cs-formula-line">Effective base = min(X_cd, H_cd/S) = min(${bmp.swale.checkDamSpacing}, ${t.fullWedgeBase.toFixed(1)}) = ${t.effectiveBase.toFixed(1)} ft</div>
      <div class="cs-formula-line">Wedge ${t.truncated ? 'truncated by next dam: X·(H − S·X/2)' : 'full triangle: H²/(2S)'}</div>
      <div class="cs-formula-line"><b>Total pond Sv = N_cd × w_s × wedge area = ${svTrace.components.pondWedge.toFixed(0)} cf  [wedge]</b></div>
    `);
  }

  const fb = drySwaleFreeboardFt({
    invUs: bmp.swale.invUs, invDs: bmp.swale.invDs,
    checkDamHeight: bmp.swale.checkDamHeight, head15: bmp.swale.head15,
    topBankUs: bmp.swale.topBankUs, topBankDs: bmp.swale.topBankDs,
    topUs: bmp.swale.topUs, topDs: bmp.swale.topDs,
    curbCutUs: bmp.swale.curbCutUs, curbCutDs: bmp.swale.curbCutDs,
    sidewalkUs: bmp.swale.sidewalkUs, sidewalkDs: bmp.swale.sidewalkDs,
  });
  const freeboardBlock = fb == null ? '' : (() => {
    const usFb = bmp.swale.topUs - (bmp.swale.invUs + bmp.swale.checkDamHeight);
    const dsFb = bmp.swale.topDs - (bmp.swale.invDs + bmp.swale.checkDamHeight);
    const passFb = fb >= 0.5;
    return renderBlock('FREEBOARD (DDOT §33.14.5.5 min 6″)', `
      <div class="cs-formula-line">US water surface = inv_US + H_cd = ${bmp.swale.invUs} + ${bmp.swale.checkDamHeight} = ${(bmp.swale.invUs + bmp.swale.checkDamHeight).toFixed(2)} ft</div>
      <div class="cs-formula-line">US freeboard = top_US − US ws = ${bmp.swale.topUs} − ${(bmp.swale.invUs + bmp.swale.checkDamHeight).toFixed(2)} = ${usFb.toFixed(2)} ft</div>
      <div class="cs-formula-line">DS freeboard = top_DS − DS ws = ${bmp.swale.topDs} − ${(bmp.swale.invDs + bmp.swale.checkDamHeight).toFixed(2)} = ${dsFb.toFixed(2)} ft</div>
      <div class="cs-formula-line"><b>Min freeboard = ${fb.toFixed(2)} ft (${(fb*12).toFixed(1)}″) ${passFb ? '✓' : '✗'}</b></div>
    `);
  })();

  return renderSheetShell({
    title: `${bmp.name} — Dry Swale`,
    sub:   `${project.name || ''} · ${bmp.sdaId}`,
    body:
      renderBlock('INPUTS', inputsHtml) +
      geometryBlock +
      renderBlock('RETENTION VOLUME', renderTrace(rvTrace)) +
      renderBlock('COMPLIANCE', renderTrace(maxTrace) + renderResult(
        pass ? 'Rv provided ≤ Max Credit — OK'
             : `Rv capped at ${fmtN(maxTrace.value, 0)} cf`,
        rvApplied, 'cf', pass,
      )) +
      freeboardBlock,
    footer: SWALE_FOOTER,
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

export function renderBmpSheets(project, bmps, cdas, params) {
  const pages = [];
  for (const bmp of bmps) {
    if (bmp.type === 'Permeable Pavement') {
      pages.push(_renderPp(project, bmp, _cdaFor(bmp, cdas), params));
    } else if (bmp.type === 'Bioretention') {
      pages.push(_renderBio(project, bmp, _cdaFor(bmp, cdas), params));
    } else if (bmp.type === 'Dry Swale') {
      pages.push(_renderDrySwale(project, bmp, _cdaFor(bmp, cdas), params));
    } else if (bmp.type === 'Planted Trees' || bmp.type === 'Preserve Trees') {
      pages.push(_renderTrees(project, bmp, params));
    }
    // Green Roofs / Rainwater Harvesting / Impervious Disconnection are not yet
    // modelled in the workbook's BMP sheet schema (bmp.py only emits columns for
    // PP, Bio/Dry Swale, and Trees). When the schema adds those types, extend here.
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

export function renderCompliancePage(project, rows) {
  const { perRow, siteTotal } = swrvComplianceTableRows(rows, false /* verbose */);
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
    renderNote('Compliance is evaluated per SDA (21 DCMR §599). The site-total row shows aggregate retention but does not alone demonstrate compliance.');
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

export function renderExecutiveSummarySheet(project, agg, complianceRows, direct, tr55, electedMethod) {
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
  const { perRow, siteTotal } = swrvComplianceTableRows(complianceRows, true /* compact */);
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
    renderBlock('EISA §438 RESULT',              eisaKv);

  return renderSheetShell({
    title: 'Executive Summary',
    sub:   `${project.name || ''} · ${project.number || ''}`,
    body,
    footer: '21 DCMR §599 · EISA §438 · DOEE Guidebook Jan 2020',
  });
}

// electedMethod is the value of PROJECT!B11 — a Yes/No field indicating whether
// EISA §438 applies to this project, NOT a method selector.
export function renderEisaComplianceSheet(project, direct, tr55, bmpStorage, electedMethod) {
  const bmpHeaders = ['BMP', 'Type', 'SDA', 'Rv Provided (cf)'];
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
    renderBlock('BMP STORAGE (RETENTION CREDIT)', renderDataTable(bmpHeaders, bmpRows)) +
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
    'Pre Total (SF)', 'Post Total (SF)', 'Max BMP Credit (CF)', 'Area Match?'];
  const cdaRows = areaSummary.cdaRows.map(r => [
    r.cdaId, r.sdaId,
    _asN(r.preTotal), _asN(r.postTotal), _asN(r.maxBmpCredit), _asBadge(r.areaMatch),
  ]);
  const body = [
    renderBlock('SDA Summary — Pre vs. Post land cover + SWRv per SDA_ID',
      renderDataTable(sdaHeaders, sdaRows)),
    renderBlock('CDA Summary — Max BMP Credit per CDA (DOEE 1.7″ cap)',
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
    footer: '2-yr trigger when Adj CN > 70; 15-yr trigger when Adj CN > Pre CN; 100-yr no trigger',
  });
}
