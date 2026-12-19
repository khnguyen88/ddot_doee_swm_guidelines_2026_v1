// src/ui.mjs — dropzone + sidebar + topbar + print + deck builder.

import { parseWorkbook } from './parse.mjs';
import {
  siteAggregateLandCover, siteSwrv, detentionSummary,
  eisaDirectVolumeTraceCf, tr55VolumeTraceCf,
  tcFinalMin, eisaTimestepTrace,
} from './calc.mjs';
import {
  eisaBmpStorage, areaSummaryRollup,
  peakDischargeRollup, detentionBmpRollup, swrvComplianceRows, doeeMinimumRequirements,
} from './aggregate.mjs';
import { tr16LookupQ } from './tr16-exhibit.mjs';
import {
  renderCoverPage, renderComplianceLandscapePage, renderProjectTriggersPage,
  renderSiteDaPage, renderSdaCdaExplainedPage, renderRvValuesPage, renderSwrvPerSdaPage,
  renderAreaSummaryEduPage,
  renderBmpCatalogPage, renderPpSizingPage, renderBioSizingPage, renderDrySwaleSizingPage,
  renderGrassChannelEduPage, renderRwhEduPage, renderDisconnectionEduPage,
  renderGreenRoofEduPage, renderInfiltrationEduPage,
  renderTreeCreditPage, renderRvProvidedPage, renderTreatmentTrainPage,
  renderMepEduPage, renderEisaIntroPage,
  renderEisaDirectEduPage, renderEisaTr55EduPage, renderEisaTr16EduPage, renderEisaComparisonEduPage,
  renderEisaTimestepEduPage,
  renderTcPathEduPage,
  renderPeakDischargeSdaEduPage, renderPeakDischargeCdaEduPage,
  renderDoeeDetentionBmpEduPage,
  renderDetentionEduPage, renderSiteComplianceEduPage, renderDoeeMinimumRequirementsEduPage,
  renderTr16AppendixPages, renderGlossaryPage,
} from './render-edu.mjs';

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const main      = document.getElementById('main');
const sidebar   = document.getElementById('sidebar');
const topbar    = document.getElementById('topbar');
const printArea = document.getElementById('printArea');

let state = { parsed: null, pages: null, activeIdx: 0, filename: null };

function renderEmptyState() {
  main.innerHTML = `
    <div class="empty-state">
      <div>SWM Education — DOEE / EISA 438 walkthrough.</div>
      <div style="margin-top: 8px; font-size: 13px;">
        Load a filled DOEE EISA 438 template, or load one of the bundled demo projects below.
      </div>
      <label class="dropzone">
        <input type="file" accept=".xlsx,.xlsm" hidden>
        <div>Click to choose an .xlsx file</div>
      </label>
      <div style="margin-top: 14px; display: flex; flex-wrap: wrap; gap: 10px; justify-content: center;">
        <button class="btn-primary" id="demoBtnMinn">Load Minnesota Ave demo</button>
        <button class="btn-primary" id="demoBtnTrail">Load Multi-Use Trail demo (EISA 438)</button>
        <button class="btn-primary" id="demoBtnBmpTypes">Load BMP Types demo</button>
      </div>
      <div style="margin-top: 6px; font-size: 11px; color: var(--muted);">
        Minnesota Ave = DDOT PROW streetscape (10 SDAs, DOEE MLD, mixed BMPs) · Multi-Use Trail = federal/park retrofit (mixed-HSG, EISA 438 applies) · BMP Types = one BMP per newer DOEE type (Grass Channel, Rainwater Harvesting, Disconnection, Green Roof, Infiltration)
      </div>
    </div>`;
  main.querySelector('input[type=file]').addEventListener('change', onFileChosen);
  document.getElementById('demoBtnMinn').addEventListener('click',  () => loadDemo('minnesota'));
  document.getElementById('demoBtnTrail').addEventListener('click', () => loadDemo('trail'));
  document.getElementById('demoBtnBmpTypes').addEventListener('click', () => loadDemo('bmpTypes'));
}

function renderTopbar() {
  topbar.innerHTML = `
    <div class="filename">${esc(state.filename)}</div>
    <button class="clear-btn" title="Clear" id="clearBtn">×</button>
    <div class="spacer"></div>
    <button class="btn" id="printBtn" title="Print this walkthrough">Print</button>
  `;
  document.getElementById('clearBtn').addEventListener('click', clearState);
  document.getElementById('printBtn').addEventListener('click', doPrint);
}

function renderSidebar() {
  if (!state.pages) {
    sidebar.innerHTML = `
      <div style="font-weight:700;">SWM Education</div>
      <div style="font-size:10.5px; color:var(--muted); text-transform:uppercase;">DOEE / EISA 438 Walkthrough</div>`;
    return;
  }
  const nav = state.pages.map((p, i) =>
    `<button class="nav-btn ${i === state.activeIdx ? 'active' : ''}" data-idx="${i}">
       <span class="nav-num">${String(i + 1).padStart(2, '0')}</span>
       <span>${esc(p.label)}</span>
     </button>`,
  ).join('');
  sidebar.innerHTML = `
    <div style="font-weight:700; font-size:14.5px;">SWM Education</div>
    <div style="font-size:10.5px; color:var(--muted); text-transform:uppercase; margin-bottom:12px;">Walkthrough</div>
    <div class="nav">${nav}</div>`;
  sidebar.querySelectorAll('.nav-btn').forEach(btn => {
    btn.addEventListener('click', () => setActive(parseInt(btn.dataset.idx, 10)));
  });
}

function renderActivePage() {
  if (!state.pages) return;
  main.innerHTML = state.pages[state.activeIdx].html;
}

function renderPrintArea() {
  if (!state.pages) { printArea.innerHTML = ''; return; }
  printArea.innerHTML = state.pages.map(p => p.html).join('');
}

function renderBanner(kind, text) {
  const banner = document.createElement('div');
  banner.className = `banner ${kind}`;
  banner.textContent = text;
  main.innerHTML = '';
  main.appendChild(banner);
}

async function onFileChosen(event) {
  const file = event.target.files[0];
  if (!file) return;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    // sheetStubs: a cleared Ksat cell (blank, no formula) must read as 0 — see parse.mjs _typedNumOrNull.
    const workbook = window.XLSX.read(bytes, { type: 'array', sheetStubs: true });
    state.parsed = parseWorkbook(workbook);
    state.filename = file.name;
    buildAndRender();
  } catch (err) {
    console.error(err);
    renderBanner('error', `Parse error: ${err.message}`);
  }
}

// Decode a base64-encoded xlsx into a Uint8Array (for inlined-dist demos).
function _b64ToBytes(b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

const DEMO_SPECS = {
  minnesota: {
    label: 'Minnesota Ave (demo)',
    devPath: '../SW_Required_Provided_DOEE_EISA438_SAMPLE_MinnesotaAve.xlsx',  // repo-root sample; serve the repo root in dev
    b64Var: 'DEMO_XLSX_B64',          // injected by build.js
  },
  trail: {
    label: 'Multi-Use Trail (EISA 438 demo)',
    devPath: '../SW_Required_Provided_DOEE_EISA438_SAMPLE_Trail.xlsx',
    b64Var: 'DEMO_XLSX_TRAIL_B64',    // injected by build.js
  },
  bmpTypes: {
    label: 'BMP Types (demo: one BMP per newer type)',
    devPath: '../SW_Required_Provided_DOEE_EISA438_SAMPLE_BmpTypes.xlsx',
    b64Var: 'DEMO_XLSX_BMPTYPES_B64', // injected by build.js
  },
};

async function loadDemo(which = 'minnesota') {
  const spec = DEMO_SPECS[which] || DEMO_SPECS.minnesota;
  try {
    // Base64 is injected into the single-file dist by build.js.
    // In dev-mode (education-dev.html) the constant is undefined and we fetch instead.
    let bytes;
    const b64 = globalThis[spec.b64Var];
    if (typeof b64 === 'string' && b64.length > 0) {
      bytes = _b64ToBytes(b64);
    } else {
      const res = await fetch(spec.devPath);
      bytes = new Uint8Array(await res.arrayBuffer());
    }
    // sheetStubs: a cleared Ksat cell (blank, no formula) must read as 0 — see parse.mjs _typedNumOrNull.
    const workbook = window.XLSX.read(bytes, { type: 'array', sheetStubs: true });
    state.parsed = parseWorkbook(workbook);
    state.filename = spec.label;
    buildAndRender();
  } catch (err) {
    renderBanner('error', `Demo load failed: ${err.message}`);
  }
}

function buildAndRender() {
  const { project, sdas, cdas, bmps, params, sdaExisting, sdaProposed,
          cdaExisting, cdaProposed } = state.parsed;

  // Core aggregates (reused across pages).
  const agg = siteAggregateLandCover(sdas);
  const detention = detentionSummary(sdas, params.detention.p2In, params.detention.p15In, params.detentionCn);

  // Area_Summary rollup (used by the Area Summary pedagogy page).
  const areaSummary = areaSummaryRollup(
    sdaExisting || [], sdaProposed || [],
    cdaExisting || [], cdaProposed || [],
    {}, params.rv,
  );

  // TC paths with computed Tc (minutes). Used by the TC_PATH pedagogy page.
  const tcPathsWithTc = (state.parsed.tcPaths || []).map(p => ({
    ...p, tcMin: tcFinalMin(p.tcDirectMin, p.segments),
  }));

  // Peak discharge rollups per SDA / CDA (TR-55 Graphical Method).
  // Empty when PARAMS!tr55 is missing the minimum 2 bracket rows.
  const peakSda = (params.tr55 && params.tr55.length >= 2)
    ? peakDischargeRollup(sdaExisting || [], sdaProposed || [],
                          state.parsed.tcPaths || [], params)
    : [];
  const peakCda = (params.tr55 && params.tr55.length >= 2)
    ? peakDischargeRollup(cdaExisting || [], cdaProposed || [],
                          state.parsed.tcPaths || [], params, 'cdaId')
    : [];

  // DOEE 2020 detention-BMP rollup (per-CDA adjusted-CN methodology).
  const detentionBmp = detentionBmpRollup(
    cdaExisting || [], cdaProposed || [], bmps, params, project.ms4,
  );

  // Per-SDA SWRv required (PARAMS_Rv) vs Rv provided.
  const complianceRows = swrvComplianceRows(sdas, bmps, cdas, params, project.rainfallIn);
  // DOEE MS4 / AWDZ minimum requirements (template DOEE_COMPLIANCE G..N).
  const minReq = doeeMinimumRequirements(project, sdas, bmps, cdas, params);

  // EISA all 3 methods (pre/post). Aggregate by (land use, HSG) first so the
  // per-row tables on each EISA page stay compact (~5 rows instead of ~28).
  // Totals are identical because Σ (area × depth / 12) is linear in area.
  const _aggregateByCover = (areaKey) => {
    const by = {};
    for (const r of sdas) {
      const key = `${r.landUse}|${r.hsg || ''}`;
      (by[key] ??= { area: 0, landUse: r.landUse, hsg: r.hsg || 'D' }).area += r[areaKey] || 0;
    }
    return Object.values(by).filter(r => r.area > 0);
  };
  const preRows  = _aggregateByCover('preIn');
  const postRows = _aggregateByCover('postIn');
  const direct = {
    pre:  eisaDirectVolumeTraceCf(preRows,  1.7),
    post: eisaDirectVolumeTraceCf(postRows, 1.7),
  };
  const tr55 = {
    pre:  tr55VolumeTraceCf(preRows,  1.7),
    post: tr55VolumeTraceCf(postRows, 1.7),
  };
  // TR-16 totals: look up Q per row via TR-16 table and sum area*Q/12.
  const tr16TotalForRows = (rows) => rows.reduce((sum, r) => {
    const cnRow = params.cn[r.landUse];
    if (!cnRow || cnRow[r.hsg] == null) return sum;
    const cn = cnRow[r.hsg];
    const q = tr16LookupQ(cn, 1.7);
    if (q == null) return sum;
    return sum + r.area * q / 12;
  }, 0);
  const tr16 = {
    preCf:  tr16TotalForRows(preRows),
    postCf: tr16TotalForRows(postRows),
  };
  tr16.deltaCf = tr16.postCf - tr16.preCf;
  const directSummary = { preCf: direct.pre.value, postCf: direct.post.value,
                          deltaCf: direct.post.value - direct.pre.value };
  const tr55Summary   = { preCf: tr55.pre.value,   postCf: tr55.post.value,
                          deltaCf: tr55.post.value   - tr55.pre.value };
  // EISA 438 credit per BMP = template EISA_DIRECT / EISA_TR55 "Volume
  // Infiltrated in BMPs": storage below the underdrain (AT) for underdrained
  // rows, Rv applied (AS) otherwise.
  const bmpStorage = eisaBmpStorage(bmps, cdas, params);

  // EISA Direct Timestep trace (SCS Type-II hyetograph + Horton loss model).
  // Uses the merged `sdas` compat shape so eisaTimestepTrace sees preIn/postIn
  // per row; bmpStorage carries the EISA credit as rvCf, so the step budget
  // matches the EISA sheets.
  const eisaTimestep = eisaTimestepTrace({
    sdas,
    bmps: bmpStorage,
    params,
    P: project.rainfallEisa || 1.7,
    lossModel: 'horton',
  });

  // Build labels (for Cover TOC).
  const laterLabels = [
    'Compliance Landscape', 'Project Triggers',
    'Site DA', 'Area Summary', 'SDA & CDA Explained', 'Rv Values', 'SWRv per SDA',
    'BMP Catalog', 'Permeable Pavement Sizing', 'Bioretention Sizing', 'Dry Swale Sizing',
    'Grass Channel Sizing', 'Rainwater Harvesting', 'Impervious Surface Disconnection',
    'Green Roof Sizing', 'Infiltration Sizing',
    'Tree Credit', 'Rv Provided',
    'DDOT MEP (PROW)',
    'EISA 438 Intro', 'EISA Direct Determination', 'EISA Direct Timestep',
    'EISA TR-55', 'EISA TR-16 Lookup', 'EISA Three-Method Comparison',
    'TC_PATH — Time of Concentration',
    'Peak Discharge — SDA', 'Peak Discharge — CDA',
    'Detention Summary — 2020 CDA',
    // Site Compliance (portrait) before Detention (landscape) so the deck
    // ends on a landscape sheet — Chromium inserts a blank transition page
    // when portrait follows landscape in print output.
    'Site Compliance', 'Detention 2-yr/15-yr',
    'Appendix A — TR-16 Exhibit', 'Appendix B — Glossary',
  ];

  // Assemble deck.
  const deck = [];
  const push = (label, html) => deck.push({ label, html });

  push('Cover', renderCoverPage(project, laterLabels));
  push('Compliance Landscape',           renderComplianceLandscapePage(project));
  push('Project Triggers',               renderProjectTriggersPage(project));
  push('Site DA',                        renderSiteDaPage(project, agg));
  push('Area Summary',                   renderAreaSummaryEduPage(project, areaSummary));
  push('SDA & CDA Explained',            renderSdaCdaExplainedPage(project));
  push('Rv Values',                      renderRvValuesPage(params));
  push('SWRv per SDA',                   renderSwrvPerSdaPage(project, sdas, params));
  push('BMP Catalog',                    renderBmpCatalogPage(project, bmps));
  push('Permeable Pavement Sizing',      renderPpSizingPage(project, bmps, cdas, params));
  push('Bioretention Sizing',            renderBioSizingPage(project, bmps, cdas, params));
  push('Dry Swale Sizing',               renderDrySwaleSizingPage(project, bmps, cdas, params));
  push('Grass Channel Sizing',           renderGrassChannelEduPage(project, bmps, cdas, params));
  push('Rainwater Harvesting',           renderRwhEduPage(project, bmps, cdas, params));
  push('Impervious Surface Disconnection', renderDisconnectionEduPage(project, bmps, cdas, params));
  push('Green Roof Sizing',              renderGreenRoofEduPage(project, bmps, cdas, params));
  push('Infiltration Sizing',            renderInfiltrationEduPage(project, bmps, cdas, params));
  push('Tree Credit',                    renderTreeCreditPage(project, bmps, params));
  push('Treatment Trains',               renderTreatmentTrainPage(project, bmps, cdas, params));
  push('Rv Provided',                    renderRvProvidedPage(project, bmps, cdas, params));
  push('DDOT MEP (PROW)',                renderMepEduPage(project, sdas, bmps, cdas, params));
  push('EISA 438 Intro',                 renderEisaIntroPage(project));
  push('EISA Direct Determination',      renderEisaDirectEduPage(project, direct.pre, direct.post));
  push('EISA Direct Timestep',           renderEisaTimestepEduPage(project, eisaTimestep));
  push('EISA TR-55',                     renderEisaTr55EduPage(project, tr55.pre, tr55.post));
  push('EISA TR-16 Lookup',              renderEisaTr16EduPage(project, state.parsed, params));
  push('EISA Three-Method Comparison',   renderEisaComparisonEduPage(project, directSummary, tr55Summary, tr16, bmpStorage, project.eisa));
  push('TC_PATH — Time of Concentration', renderTcPathEduPage(project, tcPathsWithTc));
  push('Peak Discharge — SDA',           renderPeakDischargeSdaEduPage(project, peakSda));
  push('Peak Discharge — CDA',           renderPeakDischargeCdaEduPage(project, peakCda));
  push('Detention Summary — 2020 CDA',   renderDoeeDetentionBmpEduPage(project, detentionBmp));
  push('Site Compliance',                renderSiteComplianceEduPage(project, complianceRows, minReq));
  push('DOEE Minimum Requirements',      renderDoeeMinimumRequirementsEduPage(project, minReq));
  push('Detention 2-yr/15-yr',           renderDetentionEduPage(project, detention, params.detention.p2In, params.detention.p15In));
  renderTr16AppendixPages().forEach((html, i) => push(`Appendix A — TR-16 (${i+1})`, html));
  push('Appendix B — Glossary',          renderGlossaryPage());

  state.pages = deck;
  state.activeIdx = 0;
  renderTopbar();
  renderSidebar();
  renderActivePage();
  renderPrintArea();
}

function clearState() {
  state = { parsed: null, pages: null, activeIdx: 0, filename: null };
  topbar.innerHTML = '';
  printArea.innerHTML = '';
  renderSidebar();
  renderEmptyState();
}

function setActive(idx) {
  state.activeIdx = idx;
  renderSidebar();
  renderActivePage();
}

function doPrint() {
  if (!state.pages) return;
  document.body.classList.add('print-mode');
  const cleanup = () => {
    document.body.classList.remove('print-mode');
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  requestAnimationFrame(() => window.print());
}

// Boot.
renderSidebar();
renderEmptyState();
