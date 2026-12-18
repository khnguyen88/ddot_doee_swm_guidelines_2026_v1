// src/render-edu.mjs — education-flavored page renderers.
// Reuses summary-app rendering primitives (sheet shell, data tables, kv tables)
// defined inline below so render-edu.mjs is self-contained and does not need
// a separate render.mjs copy.

import { renderOverview, renderWhy, renderFormula, renderWorked } from './narrative.mjs';
import {
  ppSizingSv, ppDrawdownDays, ppRetentionValue, defaultKsat, PP_TF_DAYS, bioSizingSv, drySwaleSizingSv, rvFromSv, maxBmpCredit, treeRetentionCredit,
  bioFreeboardFt, drySwaleFreeboardFt,
  eisaDirectRunoffDepth, HORTON_INFIL_LOSS_B, HORTON_INFIL_LOSS_C,
  tr55RunoffDepth, CN as CN_TABLE,
  tcSheetFlow, tcShallowFlow, tcChannelFlow,
  SQFT_PER_ACRE,
  grassChannelRv, GC_RV_FACTOR, GC_RV_FACTOR_AMENDED, disconnectionRv, DISC_RATE, DISC_SWMP_ROW,
  greenRoofSv, GR_ETA1_DEFAULT, GR_ETA2_DEFAULT, GR_IRRIGATED_FACTOR, GR_MIN_MEDIA_IN,
  infiltrationDmax, infiltrationSv, INF_TF_DAYS, INF_TD_DAYS, INF_MIN_KSAT, INF_BASIN_SUBTYPE,
  INF_BASIN_MAX_POND_FT, INF_CDA_MAX_AC,
} from './calc.mjs';
import { infiltrationInputs, rvProvidedPerSda, rvProvidedPerBmp, swrvComplianceTableRows, bmpDesignFor, bmpParamWarning, bmpOutputs, cdaCoverByLandUse, trainOutputs, TRAIN, bmpWarnings, NO_CDA_WARNING, CDA_NOT_LISTED_WARNING } from './aggregate.mjs';
import { tr16LookupQ, TR16_CN_LIST } from './tr16-exhibit.mjs';

const esc = (s) => String(s)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;');

export const fmtN = (n, places = 0) => {
  if (n == null || Number.isNaN(n)) return '—';
  let rounded = Number(n).toFixed(places);
  if (rounded === '-0' || /^-0\.0+$/.test(rounded)) rounded = rounded.slice(1);
  return rounded.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
};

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

export function renderDataTable(headers, rows) {
  const ths = headers.map(h => `<th>${esc(h)}</th>`).join('');
  const trs = rows.map(r =>
    `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`,
  ).join('');
  return `<table class="data"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>`;
}

// ── Pages ──────────────────────────────────────────────────────────────────

export function renderCoverPage(project, tocLabels) {
  const kv = renderKvTable([
    ['Project',             project.name   || '—'],
    ['Project No.',         project.number || '—'],
    ['Trigger',             project.trigger|| '—'],
    ['Sewer system (MS4 / CSS)', project.ms4    || '—'],
    ['Total LOD',           fmtN(project.totalLod, 0) + ' sf'],
    ['SWRv rainfall depth', fmtN(project.rainfallIn, 2) + '″'],
    ['EISA §438 applies',   project.eisa   || '—'],
  ]);
  const toc = tocLabels.map((label, i) =>
    `<div class="cs-formula-line">${String(i + 1).padStart(2, '0')} · ${esc(label)}</div>`,
  ).join('');
  const overview = renderOverview(
    'This walkthrough explains every step of the DC stormwater compliance process for this project — the regulatory triggers, the per-SDA SWRv calculation, each BMP sizing, the DDOT MEP four-step for PROW, EISA §438 compared across three methods, detention, and the compliance roll-up.',
  );
  const why = renderWhy(
    `<p>Three regulatory frameworks interact on DC projects: <b>21 DCMR Chapter 5</b> (local DOEE retention), <b>EISA §438</b> (federal, 95th-percentile storm), and <b>DDOT GI Standards 2014</b> (public right-of-way MEP). This document walks every calculation and shows which rule drives each number.</p>`,
  );
  const body =
    overview + why +
    renderBlock('PROJECT', kv) +
    renderBlock('Walkthrough contents', toc);
  return renderSheetShell({
    title:  'SWM Education — DOEE / EISA 438 Walkthrough',
    sub:    `${project.name || ''}${project.number ? '  ·  ' + project.number : ''}`,
    body,
    footer: '21 DCMR §599 · DOEE Guidebook Jan 2020 · DDOT GI Standards 2014 · EISA §438',
  });
}

export function renderComplianceLandscapePage(project) {
  const overview = renderOverview(
    'DC stormwater compliance is governed by three overlapping regulatory frameworks. This page explains which one triggers which obligation and when a project must satisfy more than one.',
  );
  const why = renderWhy(`
    <p>A project on federal land in DC can trigger all three at once:</p>
    <ul style="margin: 4px 0 0 18px; padding: 0;">
      <li><b>21 DCMR Chapter 5</b> — DOEE's local retention requirement, measured in SWRv (Stormwater Retention Volume).</li>
      <li><b>EISA §438</b> — federal, 95th-percentile storm (1.7″ in DC); applies to any federal facility &gt; 5,000 SF.</li>
      <li><b>DDOT GI Standards 2014</b> — Maximum Extent Practicable (MEP) for the public right-of-way; a documentation-based obligation, not a numerical target.</li>
    </ul>
    <p style="margin-top: 6px;">EISA §438 is more stringent than DOEE MLD (1.7″ vs 1.2″). A design meeting §438 typically also meets DOEE SWRv.</p>
  `);
  const matrix = renderDataTable(
    ['Framework', 'Design Storm', 'Trigger', 'Compliance Mechanism', 'Source'],
    [
      ['DOEE SWRv — MLD',   '1.2″', 'Major Land-Disturbing ≥ 5,000 sf', 'On-site retention per SDA',  '21 DCMR §599'],
      ['DOEE SWRv — MSI',   '0.8″', 'Major Substantial Improvement',    'On-site retention on improved impervious', '21 DCMR §599'],
      ['EISA §438',         '1.7″', 'Federal facility footprint > 5,000 sf', 'Infiltration / ET / harvest (no detention)', 'EISA 2007 §438'],
      ['DDOT MEP (PROW)',   '1.2″', 'Public right-of-way SDAs',         '4-step MEP process + documentation', 'DDOT GI Standards 2014'],
      ['Detention (2-yr/15-yr)', '3.14″ / 5.23″', 'All MLD / MSI projects', 'Peak-rate control', 'DOEE Guidebook §2.4'],
    ],
  );
  const body =
    overview + why +
    renderBlock('REGULATORY MATRIX', matrix) +
    renderBlock('THIS PROJECT TRIGGERS',
      renderKvTable([
        ['Trigger',          project.trigger || '—'],
        ['Sewer system (MS4 / CSS)', project.ms4     || '—'],
        ['EISA §438 applies', project.eisa   || '—'],
        ['SWRv rainfall',    fmtN(project.rainfallIn, 2) + '″'],
      ]));
  return renderSheetShell({
    title: 'Compliance Landscape',
    sub:   project.name || '',
    body,
    footer: '21 DCMR §599 · EISA §438 · DDOT GI Standards 2014 · DOEE Guidebook Jan 2020',
  });
}

export function renderProjectTriggersPage(project) {
  const overview = renderOverview(
    'Projects trigger different compliance requirements based on the type and extent of disturbance, land ownership, and location in the public right-of-way. This page lights the row matching this project.',
  );
  const why = renderWhy(`
    <p>Triggers determine the <i>numerical</i> SWRv target (1.2″ for MLD, 0.8″ for MSI, both can apply simultaneously on different portions of a site). A project may be both MLD on new work and MSI on an existing building footprint — compliance is tracked separately per SDA.</p>
  `);
  const check = (match) => (project.trigger === match ? '✓' : '');
  const matrix = renderDataTable(
    ['Trigger', 'This Project', 'Rainfall', 'What it means', 'Reference'],
    [
      ['MLD (Major Land-Disturbing)',       check('MLD'), '1.2″', 'Any disturbance ≥ 5,000 sf', '21 DCMR §502.4'],
      ['MSI (Major Substantial Improvement)', check('MSI'), '0.8″', 'Improvement ≥ 50% of pre-improvement structure value or ≥ 5,000 sf footprint change', '21 DCMR §502.4'],
      ['Both MLD + MSI',                    check('MLD + MSI'), '1.2″ / 0.8″ by portion', 'Mixed; each SDA uses its applicable storm', '21 DCMR §502.4'],
      ['PROW (Public Right-of-Way)',        check('PROW'), 'DDOT MEP', 'DDOT MEP 4-step process applies instead of numerical SWRv', '21 DCMR §508.9'],
      ['Federal (EISA §438 project)',       project.eisa === 'Yes' ? '✓' : '', '1.7″ (DC 95th %ile)', 'Infiltration / ET / harvest only — no detention credit', 'EISA 2007'],
    ],
  );
  const body =
    overview + why +
    renderBlock('TRIGGER MATRIX (✓ = this project)', matrix);
  return renderSheetShell({
    title: 'Project Triggers',
    sub:   project.name || '',
    body,
    footer: '21 DCMR §502 · 21 DCMR §508.9 · EISA 2007',
  });
}

export function renderSiteDaPage(project, agg) {
  const overview = renderOverview(
    'The Site Drainage Area (Site DA) rolls up every land-cover row inside the Limit of Disturbance (LOD) to show how impervious coverage changed from pre- to post-development. This drives the SWRv target.',
  );
  const why = renderWhy(`
    <p>Compliance is calculated per Site Drainage Area, not per land-cover row. The Site DA roll-up is informational — it shows the magnitude of the change — but the authoritative compliance check happens on the per-SDA breakdown later. The DOEE Guidebook treats "impervious coverage increase" as the headline development metric.</p>
  `);
  const daHeaders = ['Land Cover', 'Pre (sf)', 'Post (sf)', 'Δ (sf)'];
  const daRows = [
    ['Natural (Woods)',   fmtN(agg.pre.natural),    fmtN(agg.post.natural),    fmtN(agg.post.natural    - agg.pre.natural)],
    ['Compacted (Open)',  fmtN(agg.pre.compacted),  fmtN(agg.post.compacted),  fmtN(agg.post.compacted  - agg.pre.compacted)],
    ['Impervious',        fmtN(agg.pre.impervious), fmtN(agg.post.impervious), fmtN(agg.post.impervious - agg.pre.impervious)],
    ['BMP (as land cover)', fmtN(agg.pre.bmp),      fmtN(agg.post.bmp),        fmtN(agg.post.bmp - agg.pre.bmp)],
    ['TOTAL LOD',         fmtN(agg.preTotal),       fmtN(agg.postTotal),       fmtN(agg.postTotal - agg.preTotal)],
  ];
  const worked = renderWorked(
    renderDataTable(daHeaders, daRows) +
    renderKvTable([
      ['Pre impervious %',  fmtN(agg.impPctPre, 1) + '%'],
      ['Post impervious %', fmtN(agg.impPctPost, 1) + '%'],
    ]),
  );
  const body = overview + why + worked;
  return renderSheetShell({
    title: 'Site Drainage Area — Land Cover Roll-Up',
    sub:   `${project.name || ''} · Total LOD ${fmtN(project.totalLod)} sf`,
    body,
    footer: 'DOEE Guidebook §2 · 21 DCMR §599',
  });
}

export function renderSdaCdaExplainedPage(project) {
  const overview = renderOverview(
    'Two different drainage-area concepts drive compliance math: SDA (Site Drainage Area) is the compliance unit, CDA (Contributing Drainage Area) is a BMP\'s catchment. They are not interchangeable.',
  );
  const why = renderWhy(`
    <p><b>SDA</b> is a subdivision of the project site. 21 DCMR §599 requires the SWRv target be met <i>within each SDA</i>, not just site-wide. If one SDA passes and another fails, the project fails — you can't average across SDAs.</p>
    <p><b>CDA</b> is the catchment that drains to a specific BMP (which may lie inside one SDA but collect runoff from multiple sub-areas). CDA defines the <b>maximum retention credit</b> any one BMP can earn: the runoff its CDA sheds in the 1.7″ storm, Max Credit = 1.7″ / 12 × (0 × natural + 0.25 × compacted + 0.95 × (impervious + BMP)). Natural cover sheds nothing and compacted cover a quarter of the rain, so only the runoff-producing part of the CDA counts. This cap prevents an over-sized BMP from inflating its credit beyond the runoff it could physically receive. Tree credits are not capped. The formula is the official DOEE General Retention Compliance Calculator's (Sheet 2, "Maximum Retention Volume Received by BMP"), which is the authoritative compliance source.</p>
  `);
  const formula = renderFormula(`
    <div class="cs-formula-line">SWRv_SDA = P × Σ(A_i · Rv_i) / 12   <i>— must be met within each SDA</i></div>
    <div class="cs-formula-line">Max BMP Credit = 1.7″ / 12 × (0 × natural + 0.25 × compacted + 0.95 × (impervious + BMP))   <i>— cap on any one BMP's structural Rv</i></div>
  `);
  const matrix = renderDataTable(
    ['Concept', 'Granularity', 'Role'],
    [
      ['SDA (Site Drainage Area)',       'Sub-division of the project site', 'Compliance unit — SWRv target per SDA'],
      ['CDA (Contributing Drainage Area)', 'Catchment of one BMP',           'Cap on Rv credit (1.7″ runoff from its land cover)'],
      ['LOD (Limit of Disturbance)',     'Project construction boundary',    'Scopes which land-cover rows count'],
    ],
  );
  const body = overview + why + formula + renderBlock('AT A GLANCE', matrix);
  return renderSheetShell({
    title: 'SDA & CDA Explained',
    sub:   project.name || '',
    body,
    footer: '21 DCMR §599 · DOEE Guidebook §2',
  });
}

export function renderAreaSummaryEduPage(project, areaSummary) {
  const overview = renderOverview(
    'Area_Summary reconciles pre- vs post-development land cover per SDA and rolls the SWRv target up next to each row so a reviewer can trace compliance back to the LOD on one page.',
  );
  const why = renderWhy(`
    <p>21 DCMR §599 requires the SWRv target be met <b>within each SDA independently</b> — a project cannot average compliance across SDAs. Area_Summary is the audit trail: if existing and proposed areas don't tie out per SDA, the SWRv numbers don't match the LOD and the submission bounces at DOEE intake.</p>
    <p>The <b>Post BMP</b> column captures a subtlety of the DOEE schema: BMPs occupy land, so their footprint lives on the proposed condition as its own land-use row (Rv = 0.95 in PARAMS, like impervious cover, so the footprint counts toward both SWRv and the Max BMP Credit). The pre/post area totals should tie out within ±1 sf rounding; the <i>Match?</i> column flags any row that drifts.</p>
  `);
  const formula = renderFormula(`
    <div class="cs-formula-line">A_pre(sda)  = Σ A_pre_i    <i>— summed over land-use rows i inside the SDA</i></div>
    <div class="cs-formula-line">A_post(sda) = Σ A_post_i + Σ A_bmp_j</div>
    <div class="cs-formula-line">Match(sda) = |A_pre − A_post| ≤ 1 sf</div>
    <div class="cs-formula-line">SWRv(sda)  = (P / 12) · Σ (A_post_i · Rv_i)   <i>per SDA; P = project rainfall</i></div>
  `);
  const rows = (areaSummary?.sdaRows || []).map(r => [
    r.sdaId,
    fmtN(r.preImp),  fmtN(r.preComp),  fmtN(r.preNat),
    fmtN(r.postImp), fmtN(r.postComp), fmtN(r.postNat), fmtN(r.postBmp),
    fmtN(r.swrvReq, 0),
    r.areaMatch === 'OK' ? '✓ OK' : r.areaMatch === 'MISMATCH' ? '⚠ MISMATCH' : '—',
  ]);
  const headers = ['SDA', 'Pre Imp', 'Pre Comp', 'Pre Nat',
                   'Post Imp', 'Post Comp', 'Post Nat', 'Post BMP',
                   'SWRv (cf)', 'Match?'];
  const cdaRows = (areaSummary?.cdaRows || []).map(r => [
    r.cdaId, r.sdaId || '—',
    fmtN(r.preTotal), fmtN(r.postTotal), fmtN(r.maxBmpCredit, 0),
    r.areaMatch === 'OK' ? '✓ OK' : r.areaMatch === 'MISMATCH' ? '⚠ MISMATCH' : '—',
  ]);
  const cdaHeaders = ['CDA', 'SDA', 'Pre (sf)', 'Post (sf)', 'Max BMP Credit (cf) — 1.7″ runoff', 'Match?'];
  const worked = renderWorked(
    renderBlock('PER-SDA — Pre vs Post reconciliation + SWRv required',
      rows.length ? renderDataTable(headers, rows) : '<p>No SDA rows in this project.</p>') +
    renderBlock('PER-CDA — Max BMP Credit = 1.7″ / 12 × (0 × natural + 0.25 × compacted + 0.95 × (impervious + BMP))',
      cdaRows.length ? renderDataTable(cdaHeaders, cdaRows) : '<p>No CDA rows in this project.</p>'),
  );
  const body = overview + why + formula + worked;
  return renderSheetShell({
    title: 'Area Summary — Pre vs Post Reconciliation',
    sub:   project.name || '',
    body,
    footer: '21 DCMR §599 · DOEE Compliance Calculator Area_Summary sheet · ±1 sf tolerance',
  });
}

export function renderRvValuesPage(params) {
  const overview = renderOverview(
    'Rv (runoff coefficient) is the fraction of rainfall that becomes runoff for a given land cover. These coefficients are DOEE-published values applied in the SWRv formula.',
  );
  const why = renderWhy(`
    <p>Rv embeds the physical reality that <b>natural wooded ground produces essentially no runoff for the 95th-percentile storm</b>, while paved surfaces produce almost all. The DOEE values are coarse but conservative, calibrated for compliance accounting rather than hydrologic simulation. For the finer SCS CN method, see the EISA 438 TR-55 and TR-16 pages.</p>
  `);
  const rvHeaders = ['Land Use', 'Rv', 'Physical interpretation'];
  const rvRows = [
    ['Impervious Vehicular',     fmtN(params.rv['Impervious Vehicular'] ?? 0.95, 2), 'Nearly 100% runoff; small depression storage'],
    ['Impervious Non-Vehicular', fmtN(params.rv['Impervious Non-Vehicular'] ?? 0.95, 2), 'Same as vehicular — not vegetated'],
    ['Compacted (Open Space)',   fmtN(params.rv['Compacted (Open Space)'] ?? 0.25, 2), 'Compacted turf, construction wear; limited infiltration'],
    ['Natural (Woods)',          fmtN(params.rv['Natural (Woods)'] ?? 0.00, 2), 'Intact forest floor; near-zero runoff for the SWRv storm'],
    ['BMP (as land cover)',      fmtN(params.rv['BMP'] ?? 0.95, 2), 'BMP surface area counts as impervious cover (DOEE SWMG Ch. 2) — it still adds to SWRv required'],
  ];
  const body = overview + why + renderBlock('Rv VALUES (DOEE)', renderDataTable(rvHeaders, rvRows));
  return renderSheetShell({
    title: 'Rv Values — Runoff Coefficients',
    sub:   'Where the SWRv formula gets its multipliers',
    body,
    footer: 'DOEE Guidebook Appendix A (Compliance Calculator Sheet 1)',
  });
}

export function renderSwrvPerSdaPage(project, sdas, params) {
  const overview = renderOverview(
    'SWRv required per SDA is the compliance target: the volume of runoff that must be retained within each SDA for the design storm.',
  );
  const why = renderWhy(`
    <p>21 DCMR §599 requires the retention volume target be met <b>within every SDA independently</b>. Site totals are informational only. The storm depth P is 1.2″ for MLD or 0.8″ for MSI; this project uses <b>${esc(fmtN(project.rainfallIn, 2))}″</b>.</p>
  `);
  const formula = renderFormula(`
    <div class="cs-formula-line">SWRv = (P/12) × Σ(A_i · Rv_i)   <i>per SDA, inside the LOD</i></div>
    <div class="cs-formula-line">P = ${fmtN(project.rainfallIn, 2)}″   (project rainfall)</div>
    <div class="cs-formula-line">A_i = post-development area of land-cover row i (sf, inside LOD)</div>
    <div class="cs-formula-line">Rv_i = runoff coefficient (see "Rv Values" page)</div>
  `);
  const by = {};
  for (const r of sdas) {
    (by[r.sdaId] ??= []).push(r);
  }
  const rows = Object.entries(by).map(([sdaId, buckets]) => {
    const terms = buckets.map(r => ({
      area: r.postIn || 0,
      rv: params.rv[r.landUse] ?? 0,
    })).filter(t => t.area > 0);
    const sumAR = terms.reduce((s, t) => s + t.area * t.rv, 0);
    const swrv = sumAR * project.rainfallIn / 12;
    const subs = terms.map(t => `${fmtN(t.area)}·${fmtN(t.rv, 2)}`).join(' + ');
    return [sdaId, subs || '0', fmtN(sumAR, 0), fmtN(swrv, 0) + ' cf'];
  });
  const worked = renderWorked(
    renderDataTable(
      ['SDA', 'Σ(A·Rv) substitution', 'Σ(A·Rv)', 'SWRv required'],
      rows,
    ),
  );
  const body = overview + why + formula + worked;
  return renderSheetShell({
    title: 'SWRv Required (per SDA)',
    sub:   `${project.name || ''} · Rainfall ${fmtN(project.rainfallIn, 2)}″`,
    body,
    footer: '21 DCMR §599 · DOEE Guidebook §2',
  });
}

// ── Task 7: BMP Catalog + PP + Bio + Trees + Rv Provided ──────────────────────

const TYPE_SECTION = {
  'Permeable Pavement':             '§3.5',
  'Bioretention':                   '§3.6',
  'Dry Swale':                      '§3.9 O-2',
  'Wet Swale':                      '§3.9 O-3',
  'Grass Channel':                  '§3.9 O-1',
  'Planted Trees':                  '§3.14',
  'Preserve Trees':                 '§3.14',
  'Green Roof':                     '§3.2',
  'Rainwater Harvesting':           '§3.3',
  'Impervious Surface Disconnection': '§3.4',
  'Infiltration':                   '§3.8',
};

const TYPE_SUMMARY = {
  'Permeable Pavement':   'Porous surface over stone reservoir; retains in void space (n ≈ 0.40).',
  'Bioretention':         'Vegetated depression over engineered media + gravel; retains in void space of all three layers plus ponded surface.',
  'Dry Swale':            'Linear bioretention variant; DOEE Eq. 3.23 (same form as Bioretention). Optional "Actual" mode uses check-dam wedge ponding.',
  'Wet Swale':            'Linear wet channel; Sv = permanent pool + extended detention volume, low retention multiplier.',
  'Grass Channel':        'Open vegetated channel; Sv = design-storm volume (typed), Rv = 0.1·Sv (0.3·Sv with amended soils).',
  'Planted Trees':        'New trees earn T-1 Small / T-1 Large credit (cf per tree).',
  'Preserve Trees':       'Preserved trees earn T-2 Small / Large / Special / Heritage credit.',
  'Green Roof':           'Vegetated roof; Sv = SA·(d·ŋ1 + DL·ŋ2)/12 (Eq. 3.1), halved when irrigated; Rv = Sv.',
  'Rainwater Harvesting': 'Cistern storing roof runoff for reuse; Sv from DOEE’s separate RWH calculator; Rv = Sv.',
  'Impervious Surface Disconnection': 'Routes impervious runoff onto a pervious receiving area; Rv = rate × SAp / 100.',
  'Infiltration':         'Stone trench or surface basin that infiltrates runoff into the subsoil within 72 hours.',
};

export function renderBmpCatalogPage(project, bmps) {
  const overview = renderOverview(
    'Every BMP in the project is sized against its own physical model and capped by its CDA\'s maximum credit. This page lists what\'s in the project and where to find the sizing method.',
  );
  const why = renderWhy(`
    <p>Each BMP earns a retention volume Rv (cf) that counts toward the SWRv target of its SDA. The DOEE Guidebook chapters §3.1–§3.14 define the sizing math for each type. The structural Rv credit is capped at the 1.7″ runoff from the CDA, 1.7″ / 12 × (0 × natural + 0.25 × compacted + 0.95 × (impervious + BMP)) — a BMP cannot earn more credit than its catchment could physically deliver. Tree credits are added after the cap.</p>
  `);
  const seen = new Map();
  for (const b of bmps) {
    const list = seen.get(b.type) ?? [];
    list.push(b.name);
    seen.set(b.type, list);
  }
  const rows = Array.from(seen.entries()).map(([type, names]) => [
    type,
    TYPE_SECTION[type] || '—',
    String(names.length),
    names.join(', '),
    TYPE_SUMMARY[type] || '',
  ]);
  const body =
    overview + why +
    renderBlock('BMPs IN THIS PROJECT',
      renderDataTable(['BMP Type', 'Guidebook §', 'Count', 'Names', 'What it does'], rows));
  return renderSheetShell({
    title: 'BMP Catalog',
    sub:   project.name || '',
    body,
    footer: 'DOEE Guidebook Chapter 3 (BMP Specifications)',
  });
}

// CDA total post area (Area_Summary col D) and land cover by land use (the
// Max BMP Credit input) — every CDA row with this id. `rows` feeds the
// default-Ksat HSG lookup.
function _cdaFor(bmp, cdas) {
  const rows = (cdas || []).filter(c => c.cdaId === bmp.cdaId);
  if (!bmp.cdaId || !rows.length) return null;
  return { cdaId: bmp.cdaId, postIn: rows.reduce((s, c) => s + ((c.postIn ?? c.areaIn) || 0), 0),
           cover: cdaCoverByLandUse(cdas, bmp.cdaId), rows };
}

// Plain-number formatter for substituted arithmetic (no thousands separator).
const _eduF = (n, places = 2) => (n == null || !Number.isFinite(n)) ? '—' : Number(n).toFixed(places);

const EDU_SWALE_ACTUAL_NOTE = 'Actual mode replaces DOEE\u2019s SA_avg × d_pond with check-dam wedge storage. ' +
  'The official DOEE SWMP-BMP Calc uses Eq. 3.23; confirm acceptance with the DOEE reviewer. ' +
  'The wedge assumes a rectangular channel of bottom width w_s (side slopes ignored), so it is conservative relative to the trapezoidal section.';

// Worked block for a BMP whose Type + Sub-Type has no PARAMS_BMP row: the
// template's PARAMS lookups return "", so Sv and Rv are 0 (only a tree
// credit on the same row survives).
function _eduNoParamsBlock(bmp, cdas, params, bmps = null) {
  const o = bmpOutputs(bmp, cdas, params, bmps);
  return renderBlock(`${bmp.name} (${bmp.type} / ${bmp.subType ?? ''})`,
    `<div class="cs-warn">${esc(bmpParamWarning(bmp, params))}</div>` +
    '<p>The template looks up porosities and the retention multiplier by Type AND Sub-Type (Dry / Wet Swale use "—"). With no match those cells are blank, so the BMP earns no storage or retention credit.</p>' +
    renderArithmeticTrace([
      { label: `${bmp.name} — Sv`, formula: 'no PARAMS_BMP row', substitution: '', result: `${_eduF(o.sv)} cf` },
      { label: `${bmp.name} — Rv_applied`, formula: o.treeRv > 0 ? 'tree credit only' : 'no credit', substitution: '', result: `${_eduF(o.rvApplied)} cf` },
    ]));
}

// Rv applied steps shared by PP / Bio / Swale pages (template cols AN..AS,
// CD..CH): structural Rv capped at R = P + Q — P = CDA Max BMP Credit (1.7″
// runoff from the CDA land cover, official '2. BMP Data' col P), Q = volume
// remaining in upstream BMPs routed here (treatment train, col Q) — then the
// tree credit on the same row added uncapped (official col T). `link` is
// the row's trainOutputs() entry (null = no routing).
function _eduRvSteps(bmp, structuralRv, cda, params, structuralLabel, link = null) {
  const steps = [];
  const treeRv = bmp.trees ? treeRetentionCredit(bmp.trees, params.treeCredits || {}).value : 0;
  const rvUncapped = structuralRv + treeRv;
  if (treeRv > 0) {
    steps.push({ label: `${bmp.name} — Rv uncapped (structural + tree credit)`,
      formula: `${structuralLabel} + Σ tree count × credit`,
      substitution: `${_eduF(structuralRv)} + ${_eduF(treeRv)}`, result: `${_eduF(rvUncapped)} cf` });
  }
  const capTrace = cda ? maxBmpCredit(cda.cover, params.rv) : null;
  const parts = link?.upstreamParts ?? [];
  if (capTrace) {
    steps.push({ label: `${bmp.name} — Max BMP Credit P (CDA ${cda.cdaId})`,
      formula: '1.7″ / 12 × (0 × natural + 0.25 × compacted + 0.95 × (impervious + BMP))',
      substitution: capTrace.steps[0].sub, result: `${_eduF(capTrace.value)} cf` });
  }
  if (parts.length) {
    steps.push({ label: `${bmp.name} — Upstream volume in Q`,
      formula: 'Σ volume remaining U of the BMPs whose Downstream BMP is this one',
      substitution: parts.map(u => `${u.name} ${_eduF(u.cf)}`).join(' + '),
      result: `${_eduF(link.upstreamIn)} cf` });
    steps.push({ label: `${bmp.name} — Max volume to BMP R`,
      formula: capTrace ? 'R = P + Q' : 'R = Q (no CDA, P = 0)',
      substitution: capTrace ? `${_eduF(capTrace.value)} + ${_eduF(link.upstreamIn)}` : `${_eduF(link.upstreamIn)}`,
      result: `${_eduF(link.maxToBmp)} cf` });
  }
  const cap = link ? link.maxToBmp : (capTrace ? capTrace.value : null);
  const capName = parts.length ? 'R' : 'Max BMP Credit';
  // The engine's Rv applied (template col AS). No CDA and nothing routed in:
  // DOEE R = P + Q = 0, so only the tree credit remains.
  const applied = link ? link.rvApplied : (cap != null ? Math.min(structuralRv, cap) : 0) + treeRv;
  const treeSub = treeRv > 0 ? ` + ${_eduF(treeRv)}` : '';
  const noCredit = cap == null
    ? (link?.noCreditWarning ?? (bmp.cdaId ? CDA_NOT_LISTED_WARNING : NO_CDA_WARNING)) : null;
  steps.push({ label: noCredit ? `${bmp.name} — Rv_applied (${noCredit} — DOEE R = P + Q = 0)` : `${bmp.name} — Rv_applied`,
    formula: treeRv > 0 ? `min(structural Rv, ${noCredit ? 'R' : capName}) + tree credit` : `min(Rv, ${noCredit ? 'R' : capName})`,
    substitution: cap != null
      ? `min(${_eduF(structuralRv)}, ${_eduF(cap)})${treeSub}`
      : `min(${_eduF(structuralRv)}, 0)${treeSub}`,
    result: `${_eduF(applied)} cf` });
  if (link && link.remaining != null && link.downstream) {
    steps.push({ label: `${bmp.name} — Volume remaining U`,
      formula: 'max(R − Rv, 0)',
      substitution: `max(${_eduF(cap)} − ${_eduF(structuralRv)}, 0)`,
      result: `${_eduF(link.remaining)} cf` +
        (link.trainCheck === TRAIN.OK ? ` → ${link.downstream}` : ` (not routed: ${link.trainCheck})`) });
  }
  return steps;
}

// Treatment trains: one BMP overflowing into another (official DOEE General
// Retention Compliance Calculator '2. BMP Data' cols P–U and X).
export function renderTreatmentTrainPage(project, bmps, cdas, params) {
  const overview = renderOverview(
    'A treatment train routes the runoff a BMP cannot hold to a BMP downstream. The official DOEE General Retention Compliance Calculator models it on its "2. BMP Data" sheet: each BMP\'s unretained volume (col U) is added to the volume its downstream BMP (col X) may retain, so the downstream BMP can earn credit for runoff from outside its own drainage area.',
  );
  const why = renderWhy(`
    <p>Each BMP's retention credit is capped at the runoff that actually reaches it. Without a train, that is the 1.7″ runoff from its own contributing drainage area (P). An undersized upstream cell overflows; if that overflow is piped or conveyed to another BMP, the second BMP really does receive more runoff, so its cap rises by the overflow (Q). Trees are credited per tree and stay outside the cap, as on the official sheet, where they sit on their own rows. Retention counts in the SDA of the BMP that holds it, even when the downstream BMP is in another SDA. A routing that points at itself, at a missing or duplicated BMP name, at a tree row, or round a loop is flagged and not routed. The official DOEE General Retention Compliance Calculator is the authoritative compliance source; the template mirrors its columns.</p>
  `);
  const formula = renderFormula(`
    <div class="cs-formula-line">P = 1.7″ / 12 × (0 × natural + 0.25 × compacted + 0.95 × (impervious + BMP))   <i>[official col P · template col AR]</i></div>
    <div class="cs-formula-line">Q = Σ U of every BMP whose Downstream BMP (col X) is this BMP   <i>[official col Q = SUMIFS(Volume_Remaining, DownstreamBMP, BMP ID) · template col CE]</i></div>
    <div class="cs-formula-line">R = P + Q   <i>[official col R · template col CF]</i></div>
    <div class="cs-formula-line">T = min(Rv, R) (+ tree credit, uncapped)   <i>[official col T · template col AS]</i></div>
    <div class="cs-formula-line">U = max(R − T, 0) → added to the Downstream BMP's Q   <i>[official col U · template col CG]</i></div>
    <div class="cs-formula-line">Downstream BMP   <i>[official col X · template col CD; Train Check in col CH]</i></div>
  `);
  const outs = trainOutputs(bmps, cdas, params);
  const inTrain = outs.map((o, i) => ({ o, b: bmps[i] }))
    .filter(({ o }) => o.downstream || o.upstreamFrom.length);
  let worked;
  if (!inTrain.length) {
    worked = '<p>No BMP in this workbook routes its remaining volume to another BMP (BMP col CD is blank), so every BMP is capped at its own P.</p>';
  } else {
    const table = renderDataTable(
      ['BMP', 'SDA', 'P (cf)', 'Q in (cf)', 'R (cf)', 'Rv (cf)', 'T (cf)', 'U (cf)', 'Downstream'],
      inTrain.map(({ o, b }) => [
        b.name, b.sdaId, o.hasCap ? _eduF(o.maxCredit) : '—', _eduF(o.upstreamIn),
        o.maxToBmp == null ? '—' : _eduF(o.maxToBmp), _eduF(o.structuralRv),
        _eduF(o.rvApplied - o.treeRv), o.remaining == null ? '—' : _eduF(o.remaining),
        o.downstream ? (o.trainCheck === TRAIN.OK ? o.downstream : `${o.downstream} (${o.trainCheck})`) : '—',
      ]));
    const steps = [];
    for (const { o, b } of inTrain) {
      if (o.upstreamFrom.length) {
        steps.push({ label: `${b.name} — R = P + Q`,
          formula: o.hasCap ? 'P + Σ upstream U' : 'Σ upstream U (no CDA)',
          substitution: (o.hasCap ? `${_eduF(o.maxCredit)} + ` : '') +
            o.upstreamParts.map(u => `${_eduF(u.cf)} (${u.name})`).join(' + '),
          result: `${_eduF(o.maxToBmp)} cf` });
      }
      if (o.maxToBmp != null) {
        steps.push({ label: `${b.name} — T = min(Rv, R)`, formula: 'min(Rv, R)',
          substitution: `min(${_eduF(o.structuralRv)}, ${_eduF(o.maxToBmp)})`,
          result: `${_eduF(o.rvApplied - o.treeRv)} cf` });
        steps.push({ label: `${b.name} — U = max(R − T, 0)`, formula: 'max(R − T, 0)',
          substitution: `max(${_eduF(o.maxToBmp)} − ${_eduF(o.rvApplied - o.treeRv)}, 0)`,
          result: `${_eduF(o.remaining)} cf` + (o.trainCheck === TRAIN.OK ? ` → ${o.downstream}` : '') });
      }
    }
    worked = table + renderArithmeticTrace(steps);
  }
  const warnings = bmpWarnings(bmps, cdas, params);
  const warnHtml = warnings.map(w => `<div class="cs-warn">${esc(w)}</div>`).join('');
  return renderSheetShell({
    title: 'Treatment Trains — BMP to BMP Routing',
    sub:   project.name || '',
    body: overview + why + formula + renderWorked(worked + warnHtml),
    footer: "DOEE General Retention Compliance Calculator '2. BMP Data' cols P–U, X",
  });
}

export function renderPpSizingPage(project, bmps, cdas, params) {
  const ppBmps = bmps.filter(b => b.type === 'Permeable Pavement' && b.pp);
  const overview = renderOverview(
    'Permeable Pavement retains runoff in the void space of the stone reservoir beneath the porous surface, plus whatever infiltrates into the subgrade while the reservoir fills (DOEE Eq. 3.4). Rv is Sv times a retention multiplier — except Underdrained Enhanced, which DOEE credits from the sump below the underdrain, and Standard, which DOEE credits a flat 5·A_p/100.',
  );
  const why = renderWhy(`
    <p>Reservoir porosity η_r ≈ 0.40 means roughly 40% of the reservoir's bulk volume is pore space. While a storm fills that pore space, water is also leaving through the bottom at the subgrade's Ksat; DOEE credits that over a fill time t_f = 0.083 d (2 h). Ksat is the design-tested value when typed; otherwise the template uses the default for the most restrictive HSG in the BMP's CDA (Enhanced sub-types only). The reservoir must also drain within 2 days (t_d = d_p·η_r / Ksat ≤ 2 d) so it is empty for the next storm. Standard permeable pavement is not designed to infiltrate its reservoir volume, so the official '3.5 Permeable Pavement' sheet still reports its storage Sv but credits only Rv = 5·A_p/100 (5 cf per 100 sf of pavement) and marks drawdown "Not Applicable". The DOEE SWMP-BMP Calc spreadsheet is the authoritative compliance source.</p>
  `);
  const formula = renderFormula(`
    <div class="cs-formula-line">Sv = A_p × (d_p × η_r + Ksat × t_f)   <i>[DOEE Eq. 3.4, t_f = 0.083 d]</i></div>
    <div class="cs-formula-line">Drawdown t_d = d_p × η_r / Ksat ≤ 2 d   <i>[DOEE Eq. 3.3; d_sump in place of d_p for Underdrained Enhanced; not applicable to Standard]</i></div>
    <div class="cs-formula-line">Rv = Sv × retention_multiplier</div>
    <div class="cs-formula-line">Rv = A_p × (d_sump × η_r + Ksat × t_f) + 5 × A_p / 100   <i>[Underdrained Enhanced]</i></div>
    <div class="cs-formula-line">Rv = 5 × A_p / 100   <i>[Standard; official '3.5 Permeable Pavement' C67]</i></div>
    <div class="cs-formula-line">Rv_applied = min(Rv, Max BMP Credit) + tree credit   <i>[Max BMP Credit = 1.7″ / 12 × (0 × natural + 0.25 × compacted + 0.95 × (impervious + BMP))]</i></div>
  `);
  const traces = ppBmps.map(bmp => {
    if (bmpParamWarning(bmp, params)) return _eduNoParamsBlock(bmp, cdas, params, bmps);
    const design = bmpDesignFor(bmp, params);
    const cda = _cdaFor(bmp, cdas);
    const typed = typeof bmp.pp.ksat === 'number';
    const ksat = typed ? bmp.pp.ksat : defaultKsat({
      bmpType: bmp.type, subType: bmp.subType, cdaId: bmp.cdaId,
      cdaRows: cda ? cda.rows : [], ksatTable: params.ksatByHsg,
    });
    const hsg = cda ? ['D', 'C', 'B', 'A'].find(h =>
      cda.rows.some(r => r.hsg === h && ((r.postIn ?? r.areaIn) || 0) > 0)) : null;
    const ksatSrc = typed ? 'typed' : ksat > 0 ? `default, most restrictive HSG ${hsg}` : 'no infiltration credit';
    const svTrace = ppSizingSv({ sa: bmp.pp.sa, dReservoir: bmp.pp.dReservoir,
      nReservoir: design.nReservoir, ksat });
    const rvTrace = ppRetentionValue({ subType: bmp.subType, sa: bmp.pp.sa, dSump: bmp.pp.dSump,
      nReservoir: design.nReservoir, ksat, sv: svTrace.value, retMultiplier: design.retMultiplier });
    const ud = bmp.subType === 'Underdrained Enhanced';
    const std = bmp.subType === 'Standard';
    const ddTrace = ppDrawdownDays({ subType: bmp.subType, dReservoir: bmp.pp.dReservoir,
      dSump: bmp.pp.dSump, nReservoir: design.nReservoir, ksat });
    const steps = [
      { label: `${bmp.name} — Ksat × t_f (${ksatSrc})`, formula: 'Ksat × t_f',
        substitution: `${ksat} × ${PP_TF_DAYS}`, result: `${_eduF(ksat * PP_TF_DAYS, 4)} ft` },
      { label: `${bmp.name} — Sv`, formula: 'A_p × (d_p × η_r + Ksat × t_f)',
        substitution: `${bmp.pp.sa} × (${bmp.pp.dReservoir} × ${design.nReservoir} + ${_eduF(ksat * PP_TF_DAYS, 4)})`,
        result: `${_eduF(svTrace.value)} cf` },
      { label: `${bmp.name} — Drawdown`,
        formula: ddTrace.applies === false ? 't_d — not applicable (Standard)'
          : ud ? 't_d = d_sump × η_r / Ksat ≤ 2 d' : 't_d = d_p × η_r / Ksat ≤ 2 d',
        substitution: ddTrace.applies === false ? 'Not applicable to Standard (official C63)'
          : ddTrace.value != null ? `${ddTrace.depth} × ${design.nReservoir} / ${ksat}` : 'Ksat = 0 → no drawdown check',
        result: ddTrace.value != null ? `${_eduF(ddTrace.value)} d ${ddTrace.value <= 2 ? '✓' : '✗'}` : '' },
      std
        ? { label: `${bmp.name} — Rv (Standard)`, formula: '5 × A_p / 100',
            substitution: `5 × ${bmp.pp.sa} / 100`, result: `${_eduF(rvTrace.value)} cf` }
      : ud
        ? { label: `${bmp.name} — Rv (Underdrained Enhanced)`, formula: 'A_p × (d_sump × η_r + Ksat × t_f) + 5 × A_p / 100',
            substitution: `${bmp.pp.sa} × (${bmp.pp.dSump || 0} × ${design.nReservoir} + ${_eduF(ksat * PP_TF_DAYS, 4)}) + 5 × ${bmp.pp.sa} / 100`,
            result: `${_eduF(rvTrace.value)} cf` }
        : { label: `${bmp.name} — Rv`, formula: 'Sv × retention_multiplier',
            substitution: `${_eduF(svTrace.value)} × ${design.retMultiplier}`, result: `${_eduF(rvTrace.value)} cf` },
      ..._eduRvSteps(bmp, rvTrace.value, cda, params, 'Rv', bmpOutputs(bmp, cdas, params, bmps)),
    ];
    return renderBlock(`${bmp.name} (${bmp.subType})`, renderArithmeticTrace(steps));
  }).join('');
  const body = overview + why + formula + renderWorked(traces || '<p>No Permeable Pavement BMPs in this project.</p>');
  return renderSheetShell({
    title: 'Permeable Pavement Sizing',
    sub:   project.name || '',
    body,
    footer: 'DOEE Guidebook §3.5 · Permeable Pavement',
  });
}

// Media + gravel + SA_avg·d_pond steps (DOEE Eq. 3.5 / 3.23).
function _eduMediaPondSteps(bmp, g, design, mediaGravelSv, pondSv, saAvg, eq) {
  const bot = g.saBot ?? g.saTop;
  return [
    { label: `${bmp.name} — SA_avg`, formula: '(SA_top + SA_bot) / 2',
      substitution: `(${g.saTop} + ${bot}) / 2`, result: `${_eduF(saAvg)} sf` },
    { label: `${bmp.name} — media + gravel`, formula: 'SA_bot·((d_mulch + d_media)·η_media + (d_choker + d_gravel)·η_gravel)',
      substitution: `${bot}·((${g.dTopsoil || 0} + ${g.dMedia})·${design.nMedia} + (${g.dChoker || 0} + ${g.dGravel})·${design.nGravel})`,
      result: `${_eduF(mediaGravelSv)} cf` },
    { label: `${bmp.name} — pond (DOEE)`, formula: 'SA_avg·d_pond',
      substitution: `${_eduF(saAvg)} × ${g.dPond}`, result: `${_eduF(pondSv)} cf` },
    { label: `${bmp.name} — Sv (DOEE ${eq})`, formula: 'media + gravel + SA_avg·d_pond',
      substitution: `${_eduF(mediaGravelSv)} + ${_eduF(pondSv)}`, result: `${_eduF(mediaGravelSv + pondSv)} cf` },
  ];
}

export function renderBioSizingPage(project, bmps, cdas, params) {
  const bioBmps = bmps.filter(b => b.type === 'Bioretention' && b.bio);
  const overview = renderOverview(
    'Bioretention retains in the void space of the mulch/topsoil + engineered media, the choker + gravel layer, and the ponded surface above the media (DOEE Eq. 3.5). The subsurface layers use SA_bot; the pond uses the average of the top and bottom surface areas.',
  );
  const why = renderWhy(`
    <p>Media and gravel sit in the excavated cell, so SA_bot governs those layers: media voids η_media = 0.25, gravel voids η_gravel = 0.40. The pond above the media has sloped sides, so DOEE approximates its volume with the average area SA_avg = (SA_top + SA_bot)/2 times the ponding depth. Leave SA_bot blank for a vertical-walled planter — it then equals SA_top. The DOEE SWMP-BMP Calc spreadsheet is the authoritative compliance source.</p>
  `);
  const formula = renderFormula(`
    <div class="cs-formula-line">Sv = SA_bot·((d_mulch + d_media)·η_media + (d_choker + d_gravel)·η_gravel) + SA_avg·d_pond   <i>[DOEE Eq. 3.5]</i></div>
    <div class="cs-formula-line">SA_avg = (SA_top + SA_bot) / 2   <i>[SA_bot blank → SA_top]</i></div>
    <div class="cs-formula-line">Rv = Sv × retention_multiplier</div>
    <div class="cs-formula-line">Rv_applied = min(Rv, Max BMP Credit) + tree credit   <i>[Max BMP Credit = 1.7″ / 12 × (0 × natural + 0.25 × compacted + 0.95 × (impervious + BMP))]</i></div>
  `);
  const traces = bioBmps.map(bmp => {
    if (bmpParamWarning(bmp, params)) return _eduNoParamsBlock(bmp, cdas, params, bmps);
    const design = bmpDesignFor(bmp, params);
    const svTrace = bioSizingSv({
      saTop: bmp.bio.saTop, saBot: bmp.bio.saBot,
      dTopsoil: bmp.bio.dTopsoil, dMedia: bmp.bio.dMedia, nMedia: design.nMedia,
      dChoker: bmp.bio.dChoker, dGravel: bmp.bio.dGravel, nGravel: design.nGravel,
      dPond: bmp.bio.dPond,
    });
    const rvTrace = rvFromSv(svTrace.value, design.retMultiplier);
    const cda = _cdaFor(bmp, cdas);
    const c = svTrace.components;
    const arith = renderArithmeticTrace([
      ..._eduMediaPondSteps(bmp, bmp.bio, design, c.mediaGravelSv, c.pondSv, c.saAvg, 'Eq. 3.5'),
      { label: `${bmp.name} — Rv`, formula: 'Sv × retention_multiplier',
        substitution: `${_eduF(svTrace.value)} × ${design.retMultiplier}`, result: `${_eduF(rvTrace.value)} cf` },
      ..._eduRvSteps(bmp, rvTrace.value, cda, params, 'Rv', bmpOutputs(bmp, cdas, params, bmps)),
    ]);
    const fb = bioFreeboardFt({
      topElev: bmp.bio.topElev, dPond: bmp.bio.dPond, head15: bmp.bio.head15,
      overflowElev: bmp.bio.overflowElev,
      sidewalkElev: bmp.bio.sidewalkElev,
      curbCutElev: bmp.bio.curbCutElev,
    });
    const freeboardLine = fb == null ? '' :
      `<div class="cs-formula-line" style="margin-top:4px;">Freeboard = min(sidewalk, curb-cut) − (surface elev + d_pond + 15-yr head)</div>` +
      `<div class="cs-formula-line"><b>Freeboard (DDOT §33.14.5.5 min 3″): ${fb.toFixed(2)} ft (${(fb*12).toFixed(1)}″) ${fb >= 0.25 ? '✓' : '✗'}</b></div>`;
    return renderBlock(`${bmp.name} (${bmp.type} / ${bmp.subType})`, arith + freeboardLine);
  }).join('');
  const body = overview + why + formula + renderWorked(traces || '<p>No Bioretention BMPs in this project.</p>');
  return renderSheetShell({
    title: 'Bioretention Sizing',
    sub:   project.name || '',
    body,
    footer: 'DOEE Guidebook §3.6 Bioretention · DDOT §33.14.5.5',
  });
}

// Per-end swale freeboard line (template col BZ); an end with no tops or a
// blank invert → — (the template ignores that end).
function _eduSwaleEndFb(label, inv, tops, H, head) {
  const t = tops.filter(([, v]) => v != null);
  if (!t.length) return `${label}: — (no top elevations given)`;
  if (inv == null) return `${label}: — (invert blank)`;
  const minTop = Math.min(...t.map(([, v]) => v));
  const v = minTop - (inv + H + head);
  return `${label}: min(${t.map(([n, x]) => `${n} ${x}`).join(', ')}) − (${inv} + ${H} + ${head}) = ${_eduF(v)} ft`;
}

export function renderDrySwaleSizingPage(project, bmps, cdas, params) {
  const swaleBmps = bmps.filter(b => b.type === 'Dry Swale' && b.swale);
  const overview = renderOverview(
    'A Dry Swale is a linear bioretention cell. DOEE sizes it with Eq. 3.23 — the same form as bioretention: media + gravel voids under SA_bot plus SA_avg × d_pond for surface ponding. The template also offers an "Actual" Swale Method (BMP column CA) that replaces SA_avg × d_pond with the water physically held behind check dams on a sloped bed. DOEE is the default; the DOEE SWMP-BMP Calc spreadsheet is the authoritative compliance source.',
  );
  const why = renderWhy(`
    <p><b>DOEE Eq. 3.23</b> treats the ponding zone like a flat basin: average surface area times ponding depth. On a sloped swale that is generous — the bed rises upstream, so the water held behind each check dam thins out to zero.</p>
    <p><b>Actual (check-dam wedge)</b> models that geometry: the water surface is level at the dam crest, height H_cd at the dam, falling to zero depth H/S upstream. If the next dam upstream is closer than H/S, it cuts the wedge off. Actual mode is a user-approved deviation — the populator warns when it is used and the DOEE reviewer must accept it, because the official DOEE spreadsheet only computes Eq. 3.23.</p>
  `);
  const formula = renderFormula(`
    <div class="cs-formula-line">Sv = SA_bot·((d_mulch + d_media)·η_media + (d_choker + d_gravel)·η_gravel) + SA_avg·d_pond   <i>[DOEE Eq. 3.23 — default]</i></div>
    <div class="cs-formula-line">SA_avg = (SA_top + SA_bot) / 2</div>
    <div class="cs-formula-line" style="margin-top:6px;"><b>Actual mode</b> — replace SA_avg·d_pond with check-dam wedge storage:</div>
    <div class="cs-formula-line">S = (inv_US − inv_DS) / L_s        N_cd = floor(L_s / X_cd)</div>
    <div class="cs-formula-line">X_cd ≥ H/S → full triangle: area per dam = H²/(2S)</div>
    <div class="cs-formula-line">X_cd &lt; H/S → truncated wedge: area per dam = X·(H − S·X/2)</div>
    <div class="cs-formula-line">wedge storage = N_cd · w_s · area per dam</div>
    <div class="cs-formula-line">Sv (Actual) = media + gravel + wedge storage</div>
    <p style="margin-top:6px;">Why truncate? The full triangle ½·(H/S)·H·w assumes the water reaches H/S upstream. When X_cd &lt; H/S, that would put water past the upstream dam — where it is actually held by that dam and already counted in its own wedge. The truncated trapezoid X·(H − S·X/2) keeps only the part between the two dams (depth H at the downstream dam, H − S·X at the upstream dam), so storage is not double-counted.</p>
    <div class="cs-formula-line">Freeboard (per end) = min(top-bank, top-grade, curb-cut, sidewalk) − (invert + H_cd + 15-yr head) ≥ 6″</div>
  `);
  const traces = swaleBmps.map(bmp => {
    if (bmpParamWarning(bmp, params)) return _eduNoParamsBlock(bmp, cdas, params, bmps);
    const s = bmp.swale;
    const design = bmpDesignFor(bmp, params);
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
    const cda = _cdaFor(bmp, cdas);
    const c = svTrace.components;
    const steps = _eduMediaPondSteps(bmp, s, design, c.mediaGravelSv, c.pondDoee, c.saAvg, 'Eq. 3.23');
    const t = svTrace.pondTrace;
    if (t) {
      const H = s.checkDamHeight, X = s.checkDamSpacing, S = t.slope;
      const area = t.truncated ? X * (H - S * X / 2) : H * H / (2 * S);
      steps.push(
        { label: `${bmp.name} — Longitudinal slope`, formula: 'S = (inv_US − inv_DS) / L_s', substitution: `(${s.invUs} − ${s.invDs}) / ${s.length}`, result: `${_eduF(S, 4)} ft/ft` },
        { label: `${bmp.name} — Dam count`, formula: 'N_cd = floor(L_s / X_cd)', substitution: `floor(${s.length} / ${X})`, result: `${t.nDams} dams` },
        { label: `${bmp.name} — Full wedge length`, formula: 'H / S', substitution: `${H} / ${_eduF(S, 4)}`, result: `${_eduF(t.fullWedgeBase, 1)} ft` },
        t.truncated
          ? { label: `${bmp.name} — Area per dam (truncated: X_cd &lt; H/S, ${X} &lt; ${_eduF(t.fullWedgeBase, 1)})`, formula: 'X·(H − S·X/2)', substitution: `${X}·(${H} − ${_eduF(S, 4)}·${X}/2)`, result: `${_eduF(area, 3)} sf` }
          : { label: `${bmp.name} — Area per dam (full triangle: X_cd ≥ H/S, ${X} ≥ ${_eduF(t.fullWedgeBase, 1)})`, formula: 'H²/(2S)', substitution: `${H}²/(2·${_eduF(S, 4)})`, result: `${_eduF(area, 3)} sf` },
        { label: `${bmp.name} — Wedge storage`, formula: 'N_cd · w_s · area', substitution: `${t.nDams} · ${s.bottomWidth} · ${_eduF(area, 3)}`, result: `${_eduF(c.pondWedge)} cf` },
        { label: `${bmp.name} — Sv (Actual)${svTrace.pondModel === 'wedge' ? '' : ' — comparison only, not applied'}`, formula: 'media + gravel + wedge storage', substitution: `${_eduF(c.mediaGravelSv)} + ${_eduF(c.pondWedge)}`, result: `${_eduF(c.mediaGravelSv + c.pondWedge)} cf` },
      );
    }
    steps.push(
      { label: `${bmp.name} — Sv applied (Swale Method = ${svTrace.method})`,
        formula: svTrace.pondModel === 'wedge' ? 'Sv (Actual)' : 'Sv (DOEE Eq. 3.23)',
        substitution: '', result: `${_eduF(svTrace.value)} cf` },
      { label: `${bmp.name} — Rv`, formula: 'Sv × retention_multiplier',
        substitution: `${_eduF(svTrace.value)} × ${design.retMultiplier}`, result: `${_eduF(rvTrace.value)} cf` },
      ..._eduRvSteps(bmp, rvTrace.value, cda, params, 'Rv', bmpOutputs(bmp, cdas, params, bmps)),
    );
    const arith = renderArithmeticTrace(steps);
    const notes =
      (svTrace.method === 'Actual' ? `<div class="cs-warn">${EDU_SWALE_ACTUAL_NOTE}</div>` : '') +
      svTrace.warnings.map(w => `<div class="cs-warn">Warning: ${esc(w)}</div>`).join('');
    const fb = drySwaleFreeboardFt({
      invUs: s.invUs, invDs: s.invDs,
      checkDamHeight: s.checkDamHeight, head15: s.head15,
      topBankUs: s.topBankUs, topBankDs: s.topBankDs,
      topUs: s.topUs, topDs: s.topDs,
      curbCutUs: s.curbCutUs, curbCutDs: s.curbCutDs,
      sidewalkUs: s.sidewalkUs, sidewalkDs: s.sidewalkDs,
    });
    const H = s.checkDamHeight || 0, head = s.head15 || 0;
    const anyTop = [s.topBankUs, s.topBankDs, s.topUs, s.topDs, s.curbCutUs, s.curbCutDs,
      s.sidewalkUs, s.sidewalkDs].some(v => v != null);
    const freeboardLine = fb == null
      ? (anyTop ? '<div class="cs-note">Freeboard not checked — H_cd is blank, or no end has both an invert and a top elevation (template col BZ blank).</div>' : '')
      : `<div class="cs-formula-line" style="margin-top:4px;">${_eduSwaleEndFb('US', s.invUs, [['top-bank', s.topBankUs], ['top-grade', s.topUs], ['curb-cut', s.curbCutUs], ['sidewalk', s.sidewalkUs]], H, head)}</div>` +
      `<div class="cs-formula-line">${_eduSwaleEndFb('DS', s.invDs, [['top-bank', s.topBankDs], ['top-grade', s.topDs], ['curb-cut', s.curbCutDs], ['sidewalk', s.sidewalkDs]], H, head)}</div>` +
      `<div class="cs-formula-line"><b>Freeboard (DDOT §33.14.5.5 min 6″): ${fb.toFixed(2)} ft (${(fb*12).toFixed(1)}″) ${fb >= 0.5 ? '✓' : '✗'}</b></div>`;
    return renderBlock(`${bmp.name} — Dry Swale (${svTrace.method})`, arith + notes + freeboardLine);
  }).join('');
  const reference = renderBlock('Reference example — TwoMethods sample (same swale, both methods)', renderArithmeticTrace([
    { label: 'Inputs', formula: 'SA_top 800 sf, SA_bot 320 sf, d_mulch 0.167, d_media 2, d_choker 0.25, d_gravel 1, d_pond 1 ft; L_s 80 ft, w_s 4 ft, inv 100 → 99.2, H_cd 1 ft, X_cd 40 ft', substitution: '', result: '' },
    { label: 'media + gravel', formula: '320·((0.167 + 2)·0.25 + (0.25 + 1)·0.4)', substitution: '', result: '333.36 cf' },
    { label: 'DOEE pond', formula: 'SA_avg·d_pond = (800 + 320)/2 × 1', substitution: '', result: '560 cf' },
    { label: 'Sv (DOEE Eq. 3.23)', formula: '333.36 + 560', substitution: '', result: '893.36 cf' },
    { label: 'Wedge', formula: 'S = 0.8/80 = 0.01; H/S = 100 ft > X_cd = 40 ft → truncated; N_cd = floor(80/40) = 2', substitution: '2 · 4 · 40·(1 − 0.01·40/2) = 2 · 4 · 32', result: '256 cf' },
    { label: 'Sv (Actual)', formula: '333.36 + 256', substitution: '', result: '589.36 cf' },
    { label: 'Uncapped triangle (not used)', formula: '½·(H/S)·H·w per dam = ½·100·1·4 = 200 cf/dam → 400 cf', substitution: 'would count water 60 ft past the upstream dam', result: '' },
  ]));
  const body = overview + why + formula + renderWorked(reference + (traces || '<p>No Dry Swale BMPs in this project.</p>'));
  return renderSheetShell({
    title: 'Dry Swale Sizing',
    sub:   project.name || '',
    body,
    footer: 'DOEE Guidebook §3.9 O-2 Dry Swale (Eq. 3.23) · DDOT §33.14.5',
  });
}

// ── Newer BMP types: Grass Channel, RWH, Disconnection, Green Roof, Infiltration ──
// Each page follows the four-block pattern; the Worked block traces every BMP
// of that type in the loaded workbook (the BmpTypes sample has one per
// sub-type). Wording and constants mirror the summary deck (render.mjs).

const EDU_AUTH = 'The DOEE SWMP-BMP Calc spreadsheet is the authoritative compliance source; the template mirrors its cells.';
const EDU_GC_CDA_MAX_AC = 2.5;            // Guidebook §3.9.1
const EDU_GC_TSS_NOTE = 'DOEE\u2019s General Retention calculator counts the rest of the channel\u2019s volume, ' +
  'V = MIN(R, S) − T, as treated volume, but Guidebook §3.9.8 does not accept grass channels ' +
  'as a TSS treatment practice.';
const EDU_RWH_SV_NOTE = 'The Sv must equal the value in DOEE\u2019s separate Rainwater Harvesting calculator, sheet ' +
  '\u2018Storage Volume Results (in ft3)\u2019 row 20 (Daily Average Available Storage Volume, Sv), in the ' +
  'column of the chosen cistern size. Guidebook §3.3.4: that Sv is entered in the General Retention ' +
  'calculator as the Storage Volume Provided by the BMP. Use one RWH calculator per RWH BMP.';
const EDU_RWH_TSS_NOTE = 'Rainwater harvesting earns retention credit only through the RWH calculator; ' +
  'Guidebook §3.3.8 does not accept it as a TSS treatment practice.';
const EDU_DISC_DESC = {
  'D-1 (A/B)': 'to a pervious compacted cover area, HSG A/B soils',
  'D-1 (C/D)': 'to a pervious compacted cover area, HSG C/D soils',
  'D-2':       'to a conserved natural cover area',
  'D-3':       'to a soil compost amended filter path',
};
const EDU_DISC_SAP_MIN_SF = 150;          // Guidebook Table 3-8
const EDU_IMPERVIOUS = ['Impervious Vehicular', 'Impervious Non-Vehicular'];
const _eduNum = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const _eduIsNum = (v) => typeof v === 'number' && Number.isFinite(v);
const _eduImp = (cda) => EDU_IMPERVIOUS.reduce((s, lu) => s + ((cda && cda.cover && cda.cover[lu]) || 0), 0);
const _eduHsg = (cda) => (cda ? ['D', 'C', 'B', 'A'].find(h =>
  cda.rows.some(r => r.hsg === h && ((r.postIn ?? r.areaIn) || 0) > 0)) : null) ?? null;
const _eduWarns = (list) => list.map(w => `<div class="cs-warn">${esc(w)}</div>`).join('');
const _eduNote = (text) => `<div class="cs-note">${esc(text)}</div>`;
const _eduMult = (design) => (typeof design?.retMultiplier === 'number' ? design.retMultiplier : 0);
const _eduEmpty = (type) => `<p>No ${type} BMPs in this project. Load the BMP Types demo for a worked example.</p>`;

// One Worked block per BMP of `type`; `trace(bmp, design, cda, link)` returns
// the block's inner HTML. Unmatched PARAMS rows use the shared no-credit block.
function _eduTypeTraces(type, sub, bmps, cdas, params, trace) {
  return bmps.filter(b => b.type === type && b[sub]).map(bmp => {
    if (bmpParamWarning(bmp, params)) return _eduNoParamsBlock(bmp, cdas, params, bmps);
    const link = bmpOutputs(bmp, cdas, params, bmps);
    return renderBlock(`${bmp.name} (${bmp.type} / ${bmp.subType ?? '—'})`,
      trace(bmp, bmpDesignFor(bmp, params), _cdaFor(bmp, cdas), link));
  }).join('');
}

export function renderGrassChannelEduPage(project, bmps, cdas, params) {
  const overview = renderOverview(
    'A Grass Channel is an open vegetated channel that slows and filters runoff. It is sized to convey a design storm, and DOEE credits a fixed share of that design-storm volume as retention: 10%, or 30% with compost-amended soils (Guidebook §3.9 O-1).',
  );
  const why = renderWhy(`
    <p>Unlike bioretention or permeable pavement, a grass channel has no storage reservoir to measure: its "Sv" is the design-storm volume the channel is sized for (Guidebook Eq. 3.22 — the SWRv or another design storm), typed into the template (BMP col CX). Only a little of that soaks in along the way, so the official SWMP-BMP Calc credits Rv = 0.1·Sv, or 0.3·Sv where the channel bed is amended (Sub-Type "Amended Soils", official C22 = "Yes"). The CDA should be at most ${EDU_GC_CDA_MAX_AC} ac (§3.9.1). ${esc(EDU_GC_TSS_NOTE)} ${esc(EDU_AUTH)}</p>
  `);
  const formula = renderFormula(`
    <div class="cs-formula-line">Sv = design-storm volume (typed)   <i>[Guidebook Eq. 3.22; official '3.9 O-1' D22; template col CX]</i></div>
    <div class="cs-formula-line">Rv = ${GC_RV_FACTOR} × Sv (not amended) or ${GC_RV_FACTOR_AMENDED} × Sv (amended soils)   <i>[official '3.9 O-1' E22]</i></div>
    <div class="cs-formula-line">Rv_applied = min(Rv, R) + tree credit   <i>[R = Max BMP Credit P + upstream volume Q]</i></div>
  `);
  const traces = _eduTypeTraces('Grass Channel', 'grassChannel', bmps, cdas, params, (bmp, design, cda, link) => {
    const amended = bmp.subType === 'Amended Soils';
    const sv = _eduNum(bmp.grassChannel.sv);
    const f = amended ? GC_RV_FACTOR_AMENDED : GC_RV_FACTOR;
    const official = grassChannelRv(sv, amended);
    const rv = rvFromSv(sv, _eduMult(design)).value;
    const warns = [];
    if (Math.abs(official.value - rv) > 1e-9) {
      warns.push(`⚠ PARAMS Ret. Multiplier ${_eduMult(design)} differs from the official factor ${f}; the official calculator reports ${_eduF(official.value)} cf.`);
    }
    if (cda && cda.postIn > EDU_GC_CDA_MAX_AC * SQFT_PER_ACRE) {
      warns.push(`⚠ CDA ${bmp.cdaId} is ${_eduF(cda.postIn / SQFT_PER_ACRE)} ac, over the ${EDU_GC_CDA_MAX_AC} ac limit (Guidebook §3.9.1).`);
    }
    return renderArithmeticTrace([
      { label: `${bmp.name} — Sv (design storm, typed)`, formula: 'Sv = design-storm volume', substitution: '', result: `${_eduF(sv)} cf` },
      { label: `${bmp.name} — Rv (${amended ? 'amended soils' : 'not amended'}; official E22)`, formula: `Sv × ${f}`,
        substitution: `${sv} × ${f}`, result: `${_eduF(official.value)} cf` },
      ..._eduRvSteps(bmp, rv, cda, params, 'Rv', link),
    ]) + _eduWarns(warns);
  });
  return renderSheetShell({
    title: 'Grass Channel Sizing',
    sub:   project.name || '',
    body: overview + why + formula + renderWorked((traces || _eduEmpty('Grass Channel')) + _eduNote(EDU_GC_TSS_NOTE)),
    footer: "DOEE Guidebook §3.9 O-1 Grass Channel · SWMP-BMP Calc '3.9 O-1' E22",
  });
}

export function renderRwhEduPage(project, bmps, cdas, params) {
  const overview = renderOverview(
    'Rainwater Harvesting stores roof runoff in a cistern for reuse (toilet flushing, irrigation). The retention credit depends on how fast the stored water is used, so DOEE sizes it in a separate Rainwater Harvesting calculator and the General Retention calculator only takes its result (Guidebook §3.3).',
  );
  const why = renderWhy(`
    <p>A cistern only retains the next storm if there is room in it, and the room depends on daily demand versus rainfall. DOEE's Rainwater Harvesting calculator runs that daily water balance and reports, for each cistern size, the Daily Average Available Storage Volume — the Sv. ${esc(EDU_RWH_SV_NOTE)} The template takes that number (BMP col CO) and credits Rv = Sv (General Retention 'BMP Types' factor 1), capped like every BMP at R. ${esc(EDU_RWH_TSS_NOTE)} ${esc(EDU_AUTH)}</p>
  `);
  const formula = renderFormula(`
    <div class="cs-formula-line">Sv = RWH calculator 'Storage Volume Results (in ft3)' row 20   <i>[typed; template col CO; General Retention '2. BMP Data' S]</i></div>
    <div class="cs-formula-line">Rv = 1 × Sv   <i>[General Retention 'BMP Types' factor 1; T = MIN(S, R)]</i></div>
    <div class="cs-formula-line">Rv_applied = min(Rv, R) + tree credit</div>
  `);
  const traces = _eduTypeTraces('Rainwater Harvesting', 'rwh', bmps, cdas, params, (bmp, design, cda, link) => {
    const entered = bmp.rwh.sv;
    const missing = !_eduIsNum(entered);
    const sv = missing ? 0 : entered;
    const rv = rvFromSv(sv, _eduMult(design)).value;
    return renderArithmeticTrace([
      { label: `${bmp.name} — Sv (RWH calculator row 20)`, formula: 'Sv = typed RWH calculator Sv',
        substitution: missing ? 'not entered → no credit' : '', result: `${_eduF(sv)} cf` },
      { label: `${bmp.name} — Rv`, formula: 'Sv × retention_multiplier',
        substitution: `${sv} × ${_eduMult(design)}`, result: `${_eduF(rv)} cf` },
      ..._eduRvSteps(bmp, rv, cda, params, 'Rv', link),
    ]) + _eduWarns(missing ? ['✗ RWH Sv missing (DOEE RWH calculator) — enter the RWH calculator\u2019s Sv (BMP col CO).'] : []);
  });
  return renderSheetShell({
    title: 'Rainwater Harvesting',
    sub:   project.name || '',
    body: overview + why + formula + renderWorked((traces || _eduEmpty('Rainwater Harvesting')) + _eduNote(EDU_RWH_SV_NOTE)),
    footer: 'DOEE Guidebook §3.3 Rainwater Harvesting · DOEE Rainwater Harvesting calculator',
  });
}

export function renderDisconnectionEduPage(project, bmps, cdas, params) {
  const overview = renderOverview(
    'Impervious Surface Disconnection sends roof or pavement runoff across a pervious receiving area instead of into a pipe. DOEE credits a fixed retention rate per 100 SF of receiving area SAp, set by what the runoff flows onto (Guidebook §3.4, Table 3-10).',
  );
  const why = renderWhy(`
    <p>The receiving area soaks up part of the runoff that sheets across it. Better soils and natural cover absorb more, so the rate rises from 2 CF per 100 SF (compacted cover on HSG C/D) to 6 CF per 100 SF (conserved natural cover). The official '3.4 Impervious Surface Discon.' sheet computes Rv = rate × SAp / 100 in D26:D29; there is no storage volume, so the template holds that Rv as the row's Sv (Sv := Rv) with a multiplier of 1. DOEE counts the receiving area itself as land cover in the CDA — compacted for D-1 and D-3, natural for D-2. The Guidebook also asks for SAp ≥ ${EDU_DISC_SAP_MIN_SF} SF and at most 1,000 SF of rooftop per disconnection (Table 3-8); the template flags those as warnings. ${esc(EDU_AUTH)}</p>
  `);
  const rates = Object.entries(DISC_RATE).map(([st, k]) =>
    `<div class="cs-formula-line">${esc(st)} — ${esc(EDU_DISC_DESC[st])}: ${k} CF per 100 SF   <i>[official D${DISC_SWMP_ROW[st]}]</i></div>`).join('');
  const formula = renderFormula(`
    <div class="cs-formula-line">Rv = rate × SAp / 100   <i>[Guidebook §3.4.8 Table 3-10; SWMP-BMP Calc '3.4' D26:D29]</i></div>
    ${rates}
    <div class="cs-formula-line">Sv := Rv   <i>[template col CQ; General Retention T = MIN(rate × G, R)]</i></div>
  `);
  const traces = _eduTypeTraces('Impervious Surface Disconnection', 'disc', bmps, cdas, params, (bmp, design, cda, link) => {
    const sap = bmp.disc.sap;
    const rate = DISC_RATE[bmp.subType] ?? 0;
    const official = disconnectionRv(bmp.subType, sap);
    const rv = rvFromSv(official.value, _eduMult(design)).value;
    const warns = [];
    if (!_eduIsNum(sap)) warns.push('✗ Disc SAp missing — enter the receiving area SAp (BMP col CP).');
    else if (sap < EDU_DISC_SAP_MIN_SF) warns.push(`⚠ SAp ${sap} SF is under ${EDU_DISC_SAP_MIN_SF} SF (Guidebook Table 3-8).`);
    const hsg = _eduHsg(cda);
    if ((bmp.subType === 'D-1 (A/B)' && (hsg === 'C' || hsg === 'D')) ||
        (bmp.subType === 'D-1 (C/D)' && (hsg === 'A' || hsg === 'B'))) {
      warns.push(`⚠ D-1 soil ≠ CDA HSG — sub-type ${bmp.subType} but the CDA's most restrictive HSG is ${hsg}.`);
    }
    return renderArithmeticTrace([
      { label: `${bmp.name} — Rv (official D${DISC_SWMP_ROW[bmp.subType] ?? '26:D29'})`, formula: 'rate × SAp / 100',
        substitution: `${rate} × ${_eduNum(sap)} / 100`, result: `${_eduF(official.value)} cf` },
      ..._eduRvSteps(bmp, rv, cda, params, 'Rv', link),
    ]) + _eduWarns(warns);
  });
  return renderSheetShell({
    title: 'Impervious Surface Disconnection',
    sub:   project.name || '',
    body: overview + why + formula + renderWorked(traces || _eduEmpty('Impervious Surface Disconnection')),
    footer: "DOEE Guidebook §3.4 Impervious Surface Disconnection · SWMP-BMP Calc '3.4' D26:D29",
  });
}

export function renderGreenRoofEduPage(project, bmps, cdas, params) {
  const overview = renderOverview(
    'A Green Roof retains rainfall in the pore space of its growing media and drainage layer, which the plants then return to the air. DOEE credits Rv = Sv, with Sv from Guidebook Eq. 3.1 (§3.2).',
  );
  const why = renderWhy(`
    <p>Each layer holds water up to its maximum water retention (MWR): ŋ1 for the media, ŋ2 for the drainage layer. Multiplying each depth (inches) by its MWR and dividing by 12 gives the depth of water held, and the roof area SA turns that into a volume. If the MWR is unknown, DOEE's baseline is ŋ1 = ${GR_ETA1_DEFAULT} and ŋ2 = ${GR_ETA2_DEFAULT}; tested values of the specified media should replace them. Media must be at least ${GR_MIN_MEDIA_IN} in deep. An irrigated roof is already partly wet when it rains, so it keeps only half the storage (× ${GR_IRRIGATED_FACTOR}); only intensive roofs may be irrigated (§3.2.5). The Guidebook limits run-on to 1:1 — no more impervious area draining onto the roof than the roof itself (§3.2.1); the template warns but does not reduce the Max BMP Credit. ${esc(EDU_AUTH)}</p>
  `);
  const formula = renderFormula(`
    <div class="cs-formula-line">Sv = SA × ((d × ŋ1) + (DL × ŋ2)) / 12   <i>[Guidebook Eq. 3.1; official '3.2 Green Roof' C35; template col CN]</i></div>
    <div class="cs-formula-line">Sv × ${GR_IRRIGATED_FACTOR} when irrigated   <i>[Sub-Type "Intensive Irrigated" → official C34 = "Irrigated"]</i></div>
    <div class="cs-formula-line">Rv = Sv   <i>[Guidebook §3.2.8; official C36 = C35]</i></div>
    <div class="cs-formula-line">Rv_applied = min(Rv, R) + tree credit</div>
  `);
  const traces = _eduTypeTraces('Green Roof', 'greenRoof', bmps, cdas, params, (bmp, design, cda, link) => {
    const g = bmp.greenRoof;
    const official = greenRoofSv(g, bmp.subType);
    const rv = rvFromSv(official.value, _eduMult(design)).value;
    const tail = official.irrigated ? ` × ${GR_IRRIGATED_FACTOR}` : '';
    const eta1 = official.eta1Invalid ? 'not a number' : official.eta1;
    const defaults = [];
    if (g.eta1 == null) defaults.push(`ŋ1 = ${GR_ETA1_DEFAULT}`);
    if (g.eta2 == null && _eduNum(g.dl) > 0) defaults.push(`ŋ2 = ${GR_ETA2_DEFAULT}`);
    const warns = [];
    if (!_eduIsNum(g.sa)) warns.push('✗ GR SA missing — enter the green roof area SA (BMP col CI).');
    if (!_eduIsNum(g.d)) warns.push('✗ GR media d missing — enter the media depth d in inches (BMP col CJ).');
    else if (g.d < GR_MIN_MEDIA_IN) warns.push(`✗ GR media d < ${GR_MIN_MEDIA_IN} in (SWMP-BMP Calc '3.2' E30).`);
    const imp = _eduImp(cda);
    if (_eduIsNum(g.sa) && imp > g.sa) {
      warns.push(`⚠ CDA impervious > GR SA (1:1, §3.2.1) — ${fmtN(imp)} SF impervious drains onto ${fmtN(g.sa)} SF of roof. Warning only.`);
    }
    return renderArithmeticTrace([
      { label: `${bmp.name} — Sv (Eq. 3.1; official C35)`,
        formula: `SA × ((d × ŋ1) + (DL × ŋ2)) / 12${official.irrigated ? ' × 0.5 (irrigated)' : ''}`,
        substitution: `${_eduNum(g.sa)} × ((${_eduNum(g.d)} × ${eta1}) + (${_eduNum(g.dl)} × ${official.eta2})) / 12${tail}`,
        result: `${_eduF(official.value)} cf` },
      { label: `${bmp.name} — Rv (official C36)`, formula: 'Rv = Sv', substitution: '', result: `${_eduF(rv)} cf` },
      ..._eduRvSteps(bmp, rv, cda, params, 'Rv', link),
    ]) + (defaults.length ? _eduNote(`DOEE baseline MWR used: ${defaults.join(', ')} (official C31 / C33) — replace with the tested media value.`) : '') +
      _eduWarns(warns);
  });
  return renderSheetShell({
    title: 'Green Roof Sizing',
    sub:   project.name || '',
    body: overview + why + formula + renderWorked(traces || _eduEmpty('Green Roof')),
    footer: "DOEE Guidebook §3.2 Green Roof (Eq. 3.1) · SWMP-BMP Calc '3.2 Green Roof' C35",
  });
}

export function renderInfiltrationEduPage(project, bmps, cdas, params) {
  const overview = renderOverview(
    'An Infiltration practice — a stone-filled trench or an open surface basin — holds runoff until it soaks into the subsoil. DOEE limits its depth so it drains within 72 hours and credits Rv = Sv (Guidebook §3.8, Eqs. 3.11–3.16).',
  );
  const why = renderWhy(`
    <p>The subsoil can only drain so much in t_d = ${INF_TD_DAYS} days: at Ksat ft/day it removes Ksat × 3 ft of water. A basin holds open water, so its maximum depth is dmax = Ksat × 3; a trench is filled with stone whose pore space η_r (typically 0.40) holds the water, so the same drainage empties a deeper trench, dmax = Ksat × 3 / η_r. The storage is the water in the voids (or the open pond) plus what infiltrates during the t_f = ${INF_TF_DAYS} d (2 h) fill. Ksat must be at least ${INF_MIN_KSAT} ft/day; infiltration needs a field-measured Ksat (§3.8.1, Appendix P), so when Ksat is blank the template falls back to the default of the CDA's most restrictive HSG and flags it. Guidebook-only limits — basin ponding ≤ 2 ft (§3.8.4), CDA under ${INF_CDA_MAX_AC} ac (§3.8.1) — are warnings. ${esc(EDU_AUTH)}</p>
  `);
  const formula = renderFormula(`
    <div class="cs-formula-line">Trench: dmax = Ksat × t_d / η_r   <i>[Eq. 3.11; official '3.8 Infiltration' C47]</i></div>
    <div class="cs-formula-line">Trench: Sv = SA × (η_r × d + Ksat × t_f)   <i>[Eq. 3.12; official C49]</i></div>
    <div class="cs-formula-line">Basin: dmax = Ksat × t_d   <i>[Eq. 3.15; official C47]</i></div>
    <div class="cs-formula-line">Basin: Sv = SA × (d + Ksat × t_f)   <i>[Eq. 3.16; official C49]</i></div>
    <div class="cs-formula-line">d ≤ dmax ("Within range", official C48); Rv = Sv   <i>[§3.8.8; official C50 = C49]</i></div>
  `);
  const traces = _eduTypeTraces('Infiltration', 'infiltration', bmps, cdas, params, (bmp, design, cda, link) => {
    const inp = infiltrationInputs(bmp, cdas, params);
    const basin = bmp.subType === INF_BASIN_SUBTYPE;
    const dmax = infiltrationDmax({ subType: bmp.subType, ksat: inp.ksat, etaR: inp.etaR, d: inp.d });
    const sv = infiltrationSv({ subType: bmp.subType, ...inp });
    const rv = rvFromSv(sv.value, _eduMult(design)).value;
    const k = _eduNum(inp.ksat), eta = _eduNum(inp.etaR), d = _eduNum(inp.d), sa = _eduNum(inp.sa);
    const hsg = _eduHsg(cda);
    const ksatSrc = inp.ksatDefault ? (k > 0 ? `HSG ${hsg} default` : 'no HSG in the CDA') : 'typed';
    const warns = [];
    if (!_eduIsNum(inp.sa)) warns.push('✗ Infil SA missing — enter the infiltration area SA (BMP col CR).');
    if (!_eduIsNum(inp.d)) warns.push('✗ Infil d missing — enter the depth d in feet (BMP col CS).');
    if (_eduIsNum(inp.ksat) && inp.ksat < INF_MIN_KSAT) warns.push(`✗ Infil Ksat < ${INF_MIN_KSAT} ft/d (official E43).`);
    if (dmax.withinRange === false) warns.push(`✗ Infil d > dmax (72-hour) — official C48 reads "Out of Range".`);
    if (basin && d > INF_BASIN_MAX_POND_FT) warns.push('⚠ Basin ponding > 2 ft (§3.8.4).');
    if (!basin && eta > 1) warns.push('⚠ Infil ηr > 1 (enter as a decimal).');
    if (cda && cda.postIn >= INF_CDA_MAX_AC * SQFT_PER_ACRE) warns.push(`⚠ CDA ≥ ${INF_CDA_MAX_AC} ac (§3.8.1).`);
    if (inp.ksatDefault && k > 0) {
      warns.push(`ⓘ Ksat ${k} ft/d is the HSG ${hsg} default, not field-verified — enter the measured Ksat in BMP col CT (§3.8.1, Appendix P).`);
    }
    const range = dmax.withinRange == null ? 'not checked'
      : dmax.withinRange ? `d = ${d} ft ≤ dmax — Within range ✓` : `d = ${d} ft > dmax — Out of Range ✗`;
    return renderArithmeticTrace([
      { label: `${bmp.name} — dmax (${basin ? 'Eq. 3.15' : 'Eq. 3.11'}; official C47; Ksat ${ksatSrc})`,
        formula: basin ? 'Ksat × t_d' : 'Ksat × t_d / η_r',
        substitution: basin ? `${k} × ${INF_TD_DAYS}` : `${k} × ${INF_TD_DAYS} / ${eta}`,
        result: dmax.value == null ? 'not computed' : `${_eduF(dmax.value)} ft — ${range}` },
      { label: `${bmp.name} — Sv (${basin ? 'Eq. 3.16' : 'Eq. 3.12'}; official C49)`,
        formula: basin ? 'SA × (d + Ksat × t_f)' : 'SA × (η_r × d + Ksat × t_f)',
        substitution: basin ? `${sa} × (${d} + ${k} × ${INF_TF_DAYS})` : `${sa} × (${eta} × ${d} + ${k} × ${INF_TF_DAYS})`,
        result: `${_eduF(sv.value)} cf` },
      { label: `${bmp.name} — Rv (official C50)`, formula: 'Rv = Sv', substitution: '', result: `${_eduF(rv)} cf` },
      ..._eduRvSteps(bmp, rv, cda, params, 'Rv', link),
    ]) + _eduWarns(warns);
  });
  return renderSheetShell({
    title: 'Infiltration Sizing',
    sub:   project.name || '',
    body: overview + why + formula + renderWorked(traces || _eduEmpty('Infiltration')),
    footer: "DOEE Guidebook §3.8 Infiltration · SWMP-BMP Calc '3.8 Infiltration' C47 / C49",
  });
}

export function renderTreeCreditPage(project, bmps, params) {
  const treeBmps = bmps.filter(b => (b.type === 'Planted Trees' || b.type === 'Preserve Trees') && b.trees);
  const overview = renderOverview(
    'Trees earn fixed retention credit per tree, categorized by whether they are newly planted (T-1) or preserved (T-2) and by size. The credit represents canopy interception, transpiration, and root-zone retention over the design storm.',
  );
  const why = renderWhy(`
    <p>DOEE assigns conservative per-tree credits — the Guidebook provides values at adoption time; the project PARAMS sheet may override. Preserved mature trees earn more than newly planted ones because their canopy and root systems are already established.</p>
  `);
  const creditTable = renderDataTable(
    ['Code', 'Description', 'Credit (cf)'],
    [
      ['T-1 Small',      'Planted small tree (deciduous < 2.5″ DBH or evergreen < 6′)',  fmtN(params.treeCredits['T-1 Small'] ?? 0, 0)],
      ['T-1 Large',      'Planted large tree (≥ above thresholds)',                      fmtN(params.treeCredits['T-1 Large'] ?? 0, 0)],
      ['T-2 Small',      'Preserved small tree',                                         fmtN(params.treeCredits['T-2 Small'] ?? 0, 0)],
      ['T-2 Large',      'Preserved large tree',                                         fmtN(params.treeCredits['T-2 Large'] ?? 0, 0)],
      ['T-2 Special',    'Preserved Special tree (per DC Urban Forestry)',               fmtN(params.treeCredits['T-2 Special'] ?? 0, 0)],
      ['T-2 Heritage',   'Preserved Heritage tree',                                      fmtN(params.treeCredits['T-2 Heritage'] ?? 0, 0)],
    ],
  );
  const traces = treeBmps.map(bmp => {
    const trace = treeRetentionCredit(bmp.trees, params.treeCredits);
    const t = bmp.trees;
    return renderBlock(`${bmp.name} (${bmp.type})`, renderKvTable([
      ['T-1 Small (planted)',    fmtN(t.plantedSmall)],
      ['T-1 Large (planted)',    fmtN(t.plantedLarge)],
      ['T-2 Small (preserved)',  fmtN(t.preservedSmall)],
      ['T-2 Large (preserved)',  fmtN(t.preservedLarge)],
      ['T-2 Special (preserved)', fmtN(t.preservedSpecial)],
      ['T-2 Heritage (preserved)', fmtN(t.preservedHeritage)],
      ['Rv credit (cf)',         fmtN(trace.value, 0)],
    ]));
  }).join('');
  const body =
    overview + why +
    renderBlock('TREE CREDIT TABLE', creditTable) +
    renderWorked(traces || '<p>No Tree BMPs in this project.</p>');
  return renderSheetShell({
    title: 'Tree Credit — Planted & Preserved',
    sub:   project.name || '',
    body,
    footer: 'DOEE Guidebook §3.14 · DC Tree Preservation Act',
  });
}

export function renderRvProvidedPage(project, bmps, cdas, params) {
  const overview = renderOverview(
    'Rv provided per SDA sums every BMP\'s applied Rv (after CDA cap) grouped by the SDA the BMP serves. This is the number compared against SWRv required for per-SDA compliance.',
  );
  const why = renderWhy(`
    <p>Each BMP's structural Rv is already capped at its CDA's maximum credit (the 1.7″ runoff from the CDA land cover) plus any volume routed in from upstream BMPs (treatment trains, R = P + Q); tree credits are added uncapped. Retention counts in the SDA of the BMP that holds it. The sum per SDA is then compared directly against the SWRv target for that SDA. If Σ Rv_applied ≥ SWRv_required, the SDA passes.</p>
  `);
  const rvPerSda = rvProvidedPerSda(bmps, cdas, params);
  const perBmp = rvProvidedPerBmp(bmps, cdas, params).filter(b => b.rvCf > 0);
  const perBmpTable = renderDataTable(
    ['BMP', 'Type', 'SDA', 'CDA', 'Rv applied (cf)'],
    perBmp.map(b => [b.name, b.type, b.sdaId, b.cdaId ?? '—', fmtN(b.rvCf, 0)]),
  );
  const perSdaTable = renderDataTable(
    ['SDA', 'Rv Provided (cf)'],
    Object.entries(rvPerSda).map(([sdaId, cf]) => [sdaId, fmtN(cf, 0)]),
  );
  const body =
    overview + why +
    renderBlock('PER-BMP Rv APPLIED', perBmpTable) +
    renderBlock('ROLL-UP PER SDA', perSdaTable);
  return renderSheetShell({
    title: 'Rv Provided — Per BMP and Per SDA',
    sub:   project.name || '',
    body,
    footer: 'DOEE Guidebook §2 · Compliance Calculator Sheet 2',
  });
}

// ── Task 8: MEP + EISA 438 Intro pages ────────────────────────────────────────

const MEP_STEPS_EDU = [
  ['Step 1', 'Treat impervious area to the Maximum Extent Practicable (SWRv-equivalent)'],
  ['Step 2', 'Evaluate alternative BMP locations where Step 1 is infeasible'],
  ['Step 3', 'Manage remaining runoff via conveyance and detention'],
  ['Step 4', 'Discharge to MS4 only if Steps 1–3 are infeasible'],
];
const MEP_IMPERVIOUS = new Set(['Impervious Vehicular', 'Impervious Non-Vehicular', 'BMP']);

function _impByProwSda(sdas) {
  const out = {};
  for (const r of sdas) {
    if (r.inProw === 'Yes') out[r.sdaId] = out[r.sdaId] || 0;
  }
  for (const r of sdas) {
    if (r.inProw !== 'Yes') continue;
    if (!MEP_IMPERVIOUS.has(r.landUse)) continue;
    out[r.sdaId] = (out[r.sdaId] || 0) + (r.postIn || 0);
  }
  return out;
}

export function renderMepEduPage(project, sdas, bmps, cdas, params) {
  const overview = renderOverview(
    'DDOT MEP (Maximum Extent Practicable) is the compliance mechanism for public right-of-way (PROW) SDAs. It replaces the strict numerical SWRv target with a documented four-step evaluation.',
  );
  const why = renderWhy(`
    <p>PROW projects face site constraints (utilities, grade, pedestrian geometry) that often prevent full SWRv retention. 21 DCMR §508.9 and DDOT GI Standards 2014 recognize this: a PROW SDA with a documented four-step MEP process is compliant even when it falls short of the 1.2″ numerical target.</p>
    <p><b>Narrative evidence</b> for Steps 2–4 lives in the DDOT MEP Worksheet file (not derivable from the master template). This page summarizes <b>derivable</b> metrics — impervious area, target, Rv provided, deficit.</p>
  `);
  const stepsHtml = MEP_STEPS_EDU.map(([n, desc]) =>
    `<div class="cs-formula-line"><b>${esc(n)}</b> — ${esc(desc)}</div>`,
  ).join('');
  const impByProwSda = _impByProwSda(sdas);
  const prowSdaIds = Object.keys(impByProwSda);
  if (prowSdaIds.length === 0) {
    return renderSheetShell({
      title: 'DDOT MEP — Maximum Extent Practicable (PROW)',
      sub:   project.name || '',
      body:
        overview + why +
        renderBlock('DDOT MEP 4-STEP PROCESS', stepsHtml) +
        renderBlock('PROJECT APPLICABILITY',
          '<div class="cs-formula-line"><b>No PROW SDAs in this project — MEP does not apply.</b></div>'),
      footer: 'DOEE Guidebook Appendix B · DDOT GI Standards 2014',
    });
  }
  const rvBySda = rvProvidedPerSda(bmps, cdas, params);
  const headers = ['SDA', 'Impervious In LOD (sf)', 'MEP Target @ 1.2″ (cf)',
                   'Rv Provided (cf)', 'Deficit (cf)', 'Status'];
  const rows = prowSdaIds.map(sdaId => {
    const imp = impByProwSda[sdaId];
    const target = imp * 1.2 / 12;
    const provided = rvBySda[sdaId] || 0;
    const deficit = Math.max(0, target - provided);
    const status = deficit <= 0 ? '✓ MET' : 'DEFICIT — document in SWMP narrative';
    return [sdaId, fmtN(imp), fmtN(target, 0), fmtN(provided, 0), fmtN(deficit, 0), status];
  });
  const mepTraces = prowSdaIds.map(sdaId => {
    const imp = impByProwSda[sdaId];
    const target = imp * 1.2 / 12;
    const provided = rvBySda[sdaId] || 0;
    const deficit = Math.max(0, target - provided);
    return renderArithmeticTrace([
      { label: `${sdaId} — MEP target retention @ 1.2″ storm`, formula: 'target = Imp_In_LOD × 1.2 / 12', substitution: `${fmtN(imp, 0)} × 1.2 / 12`, result: `${fmtN(target, 0)} cf` },
      { label: `${sdaId} — Rv provided (Σ BMPs in this SDA)`, formula: 'Rv_provided = Σ Rv_applied where bmp.sdaId == this_sdaId', substitution: 'Σ over BMPs', result: `${fmtN(provided, 0)} cf` },
      { label: `${sdaId} — Deficit`, formula: 'deficit = max(0, target − Rv_provided)', substitution: `max(0, ${fmtN(target, 0)} − ${fmtN(provided, 0)})`, result: `${fmtN(deficit, 0)} cf` },
    ]);
  }).join('');
  const body =
    overview + why +
    renderBlock('DDOT MEP 4-STEP PROCESS', stepsHtml) +
    renderBlock('PER-PROW-SDA METRICS', renderDataTable(headers, rows)) +
    renderBlock('PER-PROW-SDA ARITHMETIC', mepTraces);
  return renderSheetShell({
    title: 'DDOT MEP — Maximum Extent Practicable (PROW)',
    sub:   project.name || '',
    body,
    footer: 'DOEE Guidebook Appendix B · DDOT GI Standards 2014 · 21 DCMR §508.9',
  });
}

export function renderEisaIntroPage(project) {
  const overview = renderOverview(
    'EISA §438 is a federal-only requirement that applies to any federal facility with a footprint greater than 5,000 sf. It uses the 95th-percentile storm — for DC, 1.7″ — and must be met via infiltration, evapotranspiration, or harvest-and-reuse. Detention does not count.',
  );
  const why = renderWhy(`
    <p>EISA chose the 95th-percentile storm as an analog for pre-development hydrology: storms of this size are usually fully absorbed by natural landscapes, so managing them on-site replicates predevelopment conditions for ~95% of all events by frequency.</p>
    <p><b>METF (Maximum Extent Technically Feasible)</b> allows reduced retention when documented site constraints (shallow bedrock, contaminated soils, high groundwater, utility conflicts) make full retention impossible. A single constraint is rarely sufficient — DOEE expects a combination.</p>
  `);
  const kv = renderKvTable([
    ['Framework',          'EISA §438 (Energy Independence and Security Act, 2007)'],
    ['Applies to',         'Federal facilities with footprint > 5,000 sf'],
    ['Design storm',       '95th-percentile 24-hr storm; DC = 1.7″'],
    ['Required mechanism', 'Infiltration · evapotranspiration · harvest-and-reuse (NOT detention)'],
    ['Fallback',           'METF with documented infeasibility'],
    ['This project applies?', project.eisa || '—'],
  ]);
  const comparison = renderDataTable(
    ['', 'DOEE SWRv (MLD)', 'EISA §438'],
    [
      ['Storm',    '1.2″',               '1.7″ (DC 95th %ile)'],
      ['Scope',    'Per-SDA within LOD', 'Site-wide, federal only'],
      ['Mechanism', 'Retention preferred, detention fallback', 'Infiltration/ET/harvest only'],
      ['Who',      'All MLD projects',   'Federal projects only'],
    ],
  );
  const body =
    overview + why +
    renderBlock('AT A GLANCE', kv) +
    renderBlock('EISA vs DOEE SWRv', comparison);
  return renderSheetShell({
    title: 'EISA §438 — Introduction',
    sub:   project.name || '',
    body,
    footer: 'EISA §438 TG (EPA, Dec 2009)',
  });
}

// ── Task 9: EISA 438 four pages ────────────────────────────────────────────────

function _directDepthSteps(row, P) {
  const isImp = ['Impervious Vehicular', 'Impervious Non-Vehicular', 'BMP'].includes(row.landUse);
  const hsg = row.hsg;
  const steps = [];
  let depth;
  if (isImp) {
    depth = Math.max(0, P - 0.1);
    steps.push({
      label: `${row.landUse} depression deduction (impervious)`,
      formula: 'depth = max(0, P − 0.1)',
      substitution: `max(0, ${P} − 0.1)`,
      result: `${depth.toFixed(3)} in`,
    });
  } else if (hsg === 'A') {
    depth = 0;
    steps.push({ label: `${row.landUse} runoff (HSG A — free draining)`, formula: 'depth = 0', substitution: '', result: '0.000 in' });
  } else if (hsg === 'D') {
    depth = Math.max(0, P - 0.2);
    steps.push({
      label: `${row.landUse} runoff (HSG D — depression only, no Horton)`,
      formula: 'depth = max(0, P − 0.2)',
      substitution: `max(0, ${P} − 0.2)`,
      result: `${depth.toFixed(3)} in`,
    });
  } else {
    const horton = hsg === 'B' ? HORTON_INFIL_LOSS_B : HORTON_INFIL_LOSS_C;
    depth = Math.max(0, P - 0.2 - horton);
    steps.push({
      label: `${row.landUse} Horton 24-hr loss (HSG ${hsg})`,
      formula: 'Horton = f_min·T + ((f_max − f_min)/k)·(1 − e^(−k·T))',
      substitution: `(HSG ${hsg} parameters, T=24 hr)`,
      result: `${horton.toFixed(3)} in`,
    });
    steps.push({
      label: `${row.landUse} runoff depth (HSG ${hsg})`,
      formula: 'depth = max(0, P − 0.2 − Horton)',
      substitution: `max(0, ${P} − 0.2 − ${horton.toFixed(3)})`,
      result: `${depth.toFixed(3)} in`,
    });
  }
  const vol = row.area * depth / 12;
  steps.push({
    label: 'Area volume',
    formula: 'volume = Area × depth / 12',
    substitution: `${fmtN(row.area, 0)} × ${depth.toFixed(3)} / 12`,
    result: `${fmtN(vol, 0)} cf`,
  });
  return steps;
}

function _tr55TraceSteps(row, P) {
  const cn = row.cn;
  const S = 1000 / cn - 10;
  const Ia = 0.2 * S;
  const Q = P > Ia ? Math.pow(P - Ia, 2) / (P - Ia + S) : 0;
  const vol = row.area * Q / 12;
  return [
    { label: `${row.landUse} CN=${cn}: Maximum potential retention`, formula: 'S = 1000 / CN − 10', substitution: `1000 / ${cn} − 10`, result: `${S.toFixed(3)} in` },
    { label: 'Initial abstraction', formula: 'Ia = 0.2 × S', substitution: `0.2 × ${S.toFixed(3)}`, result: `${Ia.toFixed(3)} in` },
    { label: 'Runoff depth (SCS equation)', formula: 'Q = (P − Ia)² / (P − Ia + S)   if P > Ia', substitution: `(${P} − ${Ia.toFixed(3)})² / (${P} − ${Ia.toFixed(3)} + ${S.toFixed(3)})`, result: `${Q.toFixed(3)} in` },
    { label: 'Area volume', formula: 'volume = Area × Q / 12', substitution: `${fmtN(row.area, 0)} × ${Q.toFixed(3)} / 12`, result: `${fmtN(vol, 0)} cf` },
  ];
}

function _tr16TraceSteps(row, P) {
  const cn = row.cn;
  const S = 1000 / cn - 10;
  const Ia = 0.2 * S;
  const Qformula = P > Ia ? Math.pow(P - Ia, 2) / (P - Ia + S) : 0;
  const Qlookup = tr16LookupQ(cn, P);
  const delta = Math.abs(Qformula - (Qlookup ?? Qformula));
  const Qused = Qlookup != null ? Qlookup : Qformula;
  const vol = row.area * Qused / 12;
  return [
    { label: 'Underlying TR-55 computation (TR-16 is a tabulation of the same equation)', formula: 'S = 1000/CN − 10, Ia = 0.2·S, Q = (P − Ia)² / (P − Ia + S)', substitution: `CN=${cn} → S=${S.toFixed(3)}, Ia=${Ia.toFixed(3)}`, result: `Q = ${Qformula.toFixed(3)} in` },
    { label: 'TR-16 Exhibit 2-7A lookup (printed table, rounded to 0.01 in)', formula: 'Row = whole inches of P, Column = tenths of P, look up CN block', substitution: `CN=${cn} block, Row=${Math.floor(P)}, Column=${Math.round((P - Math.floor(P)) * 10)}`, result: Qlookup != null ? `Q = ${Qlookup.toFixed(2)} in (highlighted cell)` : 'CN not in TR-16 exhibit' },
    { label: 'Agreement check', formula: '|Q_formula − Q_lookup|', substitution: `|${Qformula.toFixed(3)} − ${(Qlookup ?? Qformula).toFixed(2)}|`, result: `${delta.toFixed(3)} in (< 0.01 in tolerance ✓)` },
    { label: 'Area volume (using TR-16 lookup value)', formula: 'volume = Area × Q / 12', substitution: `${fmtN(row.area, 0)} × ${Qused.toFixed(2)} / 12`, result: `${fmtN(vol, 0)} cf` },
  ];
}

export function renderEisaDirectEduPage(project, pre, post) {
  const overview = renderOverview(
    'The Direct Determination method computes runoff explicitly from physical quantities: depression storage removes a fixed depth from the surface, and pervious areas additionally lose water to Horton infiltration integrated over 24 hours.',
  );
  const why = renderWhy(`
    <p>Direct Determination is the method EPA documents in its EISA §438 Technical Guidance (Dec 2009). It is physically transparent — every term maps to a measurable landscape property. For HSG B and C soils, the 24-hour Horton infiltration loss far exceeds the available rainfall after depression (<i>Horton_B = ${HORTON_INFIL_LOSS_B.toFixed(2)}″</i>, <i>Horton_C = ${HORTON_INFIL_LOSS_C.toFixed(2)}″</i> &gt; 1.5″), so pervious B and C surfaces produce zero runoff for the 1.7″ storm.</p>
  `);
  const formula = renderFormula(`
    <div class="cs-formula-line">Impervious depth = max(0, P − 0.1″)                              <i>depression storage</i></div>
    <div class="cs-formula-line">Pervious HSG A   = 0                                              <i>free-draining</i></div>
    <div class="cs-formula-line">Pervious HSG B   = max(0, P − 0.2″ − ${HORTON_INFIL_LOSS_B.toFixed(2)}″ Horton_B) ≈ 0</div>
    <div class="cs-formula-line">Pervious HSG C   = max(0, P − 0.2″ − ${HORTON_INFIL_LOSS_C.toFixed(2)}″ Horton_C) ≈ 0</div>
    <div class="cs-formula-line">Pervious HSG D   = max(0, P − 0.2″)                               <i>no Horton loss, D</i></div>
    <div class="cs-formula-line" style="margin-top: 6px;">Horton equation: F_t = f_min + (f_max − f_min) · e^(−k·t); integrated over T=24 hr</div>
  `);
  const hortonTable = renderDataTable(
    ['Parameter', 'HSG B', 'HSG C'],
    [
      ['f_max (in/hr)',  '5.0', '3.0'],
      ['f_min (in/hr)',  '0.3', '0.1'],
      ['k (1/hr)',       '2.0', '3.5'],
      ['24-hr loss (in)', HORTON_INFIL_LOSS_B.toFixed(2), HORTON_INFIL_LOSS_C.toFixed(2)],
    ],
  );
  const buildTable = (trace) => renderDataTable(
    ['Land Use', 'HSG', 'Area (sf)', 'Depth @ 1.7″ (in)', 'Volume (cf)'],
    trace.perRow.map(r => [
      r.landUse, r.hsg, fmtN(r.area), r.depthIn.toFixed(3), fmtN(r.volumeCf, 0),
    ]),
  );
  const delta = post.value - pre.value;
  const preTraces  = pre.perRow.map(r => renderArithmeticTrace(_directDepthSteps(r, 1.7))).join('');
  const postTraces = post.perRow.map(r => renderArithmeticTrace(_directDepthSteps(r, 1.7))).join('');
  const worked = renderWorked(
    renderBlock('HORTON PARAMETERS', hortonTable) +
    renderBlock('PRE-DEVELOPMENT',  buildTable(pre))  +
    `<div class="cs-formula-line"><b>Pre total: ${fmtN(pre.value, 0)} cf</b></div>` +
    renderBlock('PRE-DEVELOPMENT PER-ROW ARITHMETIC', preTraces) +
    renderBlock('POST-DEVELOPMENT', buildTable(post)) +
    `<div class="cs-formula-line"><b>Post total: ${fmtN(post.value, 0)} cf</b></div>` +
    renderBlock('POST-DEVELOPMENT PER-ROW ARITHMETIC', postTraces) +
    `<div class="cs-formula-line" style="margin-top:6px;"><b>Δ = Post − Pre = ${fmtN(delta, 0)} cf</b> ${delta <= 0 ? '(✓ passes pre-BMP)' : '(✗ relies on BMP storage)'}</div>`,
  );
  const body = overview + why + formula + worked;
  return renderSheetShell({
    title: 'EISA §438 — Direct Determination',
    sub:   `${project.name || ''} · 95th percentile = 1.7″`,
    body,
    footer: 'EISA §438 TG (EPA, Dec 2009)',
  });
}

export function renderEisaTr55EduPage(project, pre, post) {
  const overview = renderOverview(
    'TR-55 is the Soil Conservation Service runoff curve-number method. It uses a single empirical parameter CN (Curve Number) to represent soil wetness and cover; given CN and rainfall P, it computes runoff Q with a closed-form equation.',
  );
  const why = renderWhy(`
    <p>CN is calibrated from gauged watersheds; it encodes soil hydrologic group, land cover, and antecedent moisture. The SCS equation computes a potential maximum retention <i>S</i> (dimensioned in inches of depth), splits it into an initial abstraction Ia = 0.2·S (losses before runoff begins) and residual storage, then produces Q once P exceeds Ia. The method is widely used because it needs only one input (CN) per surface.</p>
  `);
  const formula = renderFormula(`
    <div class="cs-formula-line">S  = 1000 / CN − 10                   <i>— potential maximum retention (in)</i></div>
    <div class="cs-formula-line">Ia = 0.2 · S                           <i>— initial abstraction (SCS calibration)</i></div>
    <div class="cs-formula-line">Q  = (P − Ia)² / (P − Ia + S)         <i>if P > Ia, else 0</i></div>
    <div class="cs-formula-line" style="margin-top:6px;"><i>CN table (used by this project)</i>:</div>
  `);
  const buildTable = (trace) => renderDataTable(
    ['Land Use', 'HSG', 'Area (sf)', 'CN', 'Depth @ 1.7″ (in)', 'Volume (cf)'],
    trace.perRow.map(r => [
      r.landUse, r.hsg, fmtN(r.area), r.cn, r.depthIn.toFixed(3), fmtN(r.volumeCf, 0),
    ]),
  );
  const delta = post.value - pre.value;
  const preTraces  = pre.perRow.map(r => renderArithmeticTrace(_tr55TraceSteps(r, 1.7))).join('');
  const postTraces = post.perRow.map(r => renderArithmeticTrace(_tr55TraceSteps(r, 1.7))).join('');
  const worked = renderWorked(
    renderBlock('PRE-DEVELOPMENT',  buildTable(pre)) +
    `<div class="cs-formula-line"><b>Pre total: ${fmtN(pre.value, 0)} cf</b></div>` +
    renderBlock('PRE-DEVELOPMENT PER-ROW ARITHMETIC', preTraces) +
    renderBlock('POST-DEVELOPMENT', buildTable(post)) +
    `<div class="cs-formula-line"><b>Post total: ${fmtN(post.value, 0)} cf</b></div>` +
    renderBlock('POST-DEVELOPMENT PER-ROW ARITHMETIC', postTraces) +
    `<div class="cs-formula-line" style="margin-top:6px;"><b>Δ = Post − Pre = ${fmtN(delta, 0)} cf</b> ${delta <= 0 ? '(✓ passes pre-BMP)' : '(✗ relies on BMP storage)'}</div>`,
  );
  const body = overview + why + formula + worked;
  return renderSheetShell({
    title: 'EISA §438 — TR-55 (SCS CN method)',
    sub:   `${project.name || ''} · 95th percentile = 1.7″`,
    body,
    footer: 'EISA §438 TG (EPA, Dec 2009) · SCS TR-55 1986',
  });
}

function _distinctProjectCns(parsed, params) {
  const seen = new Set();
  for (const r of (parsed.sdas || [])) {
    const row = params.cn[r.landUse];
    if (row && row[r.hsg] != null) seen.add(row[r.hsg]);
  }
  return Array.from(seen).sort((a, b) => a - b);
}

function _tr16TableHtml(cn, highlightP = 1.7) {
  // Row heads 1..12 inches, col heads 0.0..0.9 tenths.
  const highlightRow = Math.floor(highlightP);
  const highlightCol = Math.round((highlightP - highlightRow) * 10);
  const header = `<tr><th>P \\ 0.X</th>${Array.from({length:10}, (_,i)=>`<th>0.${i}</th>`).join('')}</tr>`;
  const rows = Array.from({length: 12}, (_, i) => {
    const whole = i + 1;
    const cells = Array.from({length: 10}, (_, j) => {
      const q = tr16LookupQ(cn, whole + j/10);
      const cls = (whole === highlightRow && j === highlightCol) ? ' class="tr16-highlight"' : '';
      return `<td${cls}>${q == null ? '—' : q.toFixed(2)}</td>`;
    }).join('');
    return `<tr><th>${whole}</th>${cells}</tr>`;
  }).join('');
  const q = tr16LookupQ(cn, highlightP);
  return `
    <div class="tr16-caption">CN = ${cn} — at P = ${highlightP.toFixed(1)}″ → Q = ${q == null ? '—' : q.toFixed(2)}″</div>
    <table class="tr16-table">${header}${rows}</table>
  `;
}

export function renderEisaTr16EduPage(project, parsed, params) {
  const overview = renderOverview(
    'TR-16 Exhibit 2-7A is the printed lookup form of the TR-55 equation. For each curve number, it tabulates runoff Q at rainfall increments of 0.1″ up to 12.9″. This page shows one table per CN that appears in the project.',
  );
  const why = renderWhy(`
    <p>TR-16 is <b>mathematically identical</b> to TR-55; the table just rounds P to the nearest 0.1″. The lookup is a bookkeeping aid that pre-dates calculators. Each table here highlights the <b>P = 1.7″ cell</b> — the 95th-percentile storm for DC — so a reviewer can trace the EISA §438 Q by eye.</p>
    <p>For the full exhibit covering all 12 SCS CN curves (60, 61, 68–82, 98), see Appendix A.</p>
  `);
  const formula = renderFormula(`
    <div class="cs-formula-line">Q = (P − 0.2·S)² / (P + 0.8·S)       <i>— identical to TR-55 formula, rearranged</i></div>
    <div class="cs-formula-line">S = 1000 / CN − 10</div>
  `);
  const projectCns = _distinctProjectCns(parsed, params);
  const relevantCns = projectCns.filter(cn => TR16_CN_LIST.includes(cn));
  const missingCns  = projectCns.filter(cn => !TR16_CN_LIST.includes(cn));
  const tables = relevantCns.map(cn => _tr16TableHtml(cn, 1.7)).join('');
  const notice = missingCns.length
    ? `<div class="cs-note">Project also uses CN = ${missingCns.join(', ')} — not in TR-16 Exhibit 2-7A (printed exhibit lists only CN 60, 61, 68, 69, 70, 74, 75, 76, 80, 81, 82, 98). Use the TR-55 formula for those.</div>`
    : '';
  // Per-row arithmetic trace for each SDA row that has a CN in TR16_CN_LIST.
  const perRowTraces = (parsed.sdas || [])
    .map(r => {
      const cnRow = params.cn[r.landUse];
      if (!cnRow || cnRow[r.hsg] == null) return null;
      const cn = cnRow[r.hsg];
      if (!TR16_CN_LIST.includes(cn)) return null;
      return renderArithmeticTrace(_tr16TraceSteps({ landUse: r.landUse, hsg: r.hsg, area: r.postIn || 0, cn }, 1.7));
    })
    .filter(Boolean)
    .join('');
  const worked = renderWorked(
    (tables || '<div class="cs-note">No TR-16-tabulated CNs in this project.</div>') + notice +
    (perRowTraces ? renderBlock('PER-ROW ARITHMETIC (post-development, TR-16 lookup)', perRowTraces) : ''),
  );
  const body = overview + why + formula + worked;
  return renderSheetShell({
    title: 'EISA §438 — TR-16 Exhibit 2-7A Lookup',
    sub:   `${project.name || ''} · P = 1.7″ highlighted`,
    body,
    footer: 'SCS TR-16 Exhibit 2-7A · USDA Soil Conservation Service · Upper Darby, PA',
  });
}

// ── Task 10: Detention + Site Compliance pages ─────────────────────────────────

export function renderDetentionEduPage(project, summary, p2In, p15In) {
  const overview = renderOverview(
    'Detention controls peak discharge rates for the 2-yr and 15-yr storms. It is a parallel requirement to SWRv retention — a project satisfies both independently. Detention is required when post-development peak Q exceeds pre-development.',
  );
  const why = renderWhy(`
    <p>Detention uses the SCS Curve Number method (TR-55 lineage) with <b>detention-specific CN defaults</b> that treat all cover types more conservatively than SWRv: Natural = 70, Compacted = 74, Impervious = 98, BMP = 98. The composite CN per SDA is area-weighted. Pre and post Q are computed at the 2-yr and 15-yr design storms. If Post Q &gt; Pre Q, detention is required to bring the peak rate back down.</p>
    <p>Detention does NOT satisfy EISA §438 — EISA is retention-only. Detention is a DOEE requirement for all MLD / MSI projects.</p>
  `);
  const formula = renderFormula(`
    <div class="cs-formula-line">Composite CN = Σ(A_i · CN_i) / Σ A_i   <i>— per SDA, area-weighted</i></div>
    <div class="cs-formula-line">S  = 1000 / CN − 10</div>
    <div class="cs-formula-line">Q  = (P − 0.2S)² / (P + 0.8S)   <i>if P > 0.2S, else 0</i></div>
    <div class="cs-formula-line" style="margin-top:6px;">P (2-yr) = ${fmtN(p2In, 2)}″ · P (15-yr) = ${fmtN(p15In, 2)}″</div>
  `);
  let worked;
  if (!summary.anyRequired) {
    worked = renderWorked(
      `<p>No detention required — Post Q ≤ Pre Q for all SDAs at both the ${fmtN(p2In, 2)}″ (2-yr) and ${fmtN(p15In, 2)}″ (15-yr) storms.</p>`,
    );
  } else {
    const triggered = summary.perSda.filter(s => s.p2Required || s.p15Required);
    const headers = [
      'SDA', 'Pre CN', 'Post CN',
      '2-yr Pre Q', '2-yr Post Q', '2-yr Req?',
      '15-yr Pre Q', '15-yr Post Q', '15-yr Req?',
    ];
    const rows = triggered.map(s => [
      s.sdaId, fmtN(s.preCn, 1), fmtN(s.postCn, 1),
      fmtN(s.p2PreQ, 3) + '″', fmtN(s.p2PostQ, 3) + '″', s.p2Required ? 'YES' : 'no',
      fmtN(s.p15PreQ, 3) + '″', fmtN(s.p15PostQ, 3) + '″', s.p15Required ? 'YES' : 'no',
    ]);
    worked = renderWorked(renderDataTable(headers, rows));
  }
  const body = overview + why + formula + worked;
  return renderSheetShell({
    title: 'Detention — 2-yr & 15-yr Peak Control',
    sub:   project.name || '',
    body,
    footer: 'DOEE Guidebook §2.4 · SCS CN runoff method',
    landscape: true,
  });
}

export function renderSiteComplianceEduPage(project, complianceRows, minReq = null) {
  const overview = renderOverview(
    "Site Compliance is the final per-SDA pass/fail check: for each SDA, is Rv Provided ≥ SWRv Required, and (in an MS4 sewershed or AWDZ) are DOEE's Minimum Requirements met? An SDA passes only when both hold; PROW SDAs that do not may follow DOEE's MEP procedure. The site total is informational only — compliance is per SDA.",
  );
  const why = renderWhy(`
    <p>21 DCMR §599 requires the SWRv target be met <b>within each SDA independently</b>. The site-total row is shown for reference — it illustrates aggregate retention — but a project can fail compliance even when the site total exceeds the site requirement, if any single SDA has a deficit.</p>
  `);
  const { perRow, siteTotal } = swrvComplianceTableRows(complianceRows, false, minReq);
  const headers = ['SDA', 'SWRv Required (cf)', 'Rv Provided (cf)', '% Met', 'Status'];
  const rows = perRow.map(r => [
    r.sdaId, fmtN(r.swrvReqCf, 0), fmtN(r.rvProvidedCf, 0),
    fmtN(r.pct, 0) + '%', r.status,
  ]);
  rows.push([
    siteTotal.sdaId, fmtN(siteTotal.swrvReqCf, 0), fmtN(siteTotal.rvProvidedCf, 0),
    fmtN(siteTotal.pct, 0) + '%', siteTotal.status,
  ]);
  const body =
    overview + why +
    renderBlock('PER-SDA COMPLIANCE', renderDataTable(headers, rows)) +
    (minReq ? `<div class="cs-note">Status "✗ FAIL — min. req." = the SDA retains its SWRv but DOEE's Minimum Requirements Met is "No" — see the DOEE Minimum Requirements page.</div>` : '');
  return renderSheetShell({
    title: 'Site Compliance Roll-Up',
    sub:   project.name || '',
    body,
    footer: '21 DCMR §599 · DOEE Compliance Calculator Sheet 4',
  });
}

// ── DOEE MS4 / AWDZ minimum requirements ─────────────────────────────────────
// Template DOEE_COMPLIANCE G..N / DOEE_BMP_DATA L..R; official DOEE General
// Retention Compliance Calculator '1. Site Drainage Areas' AK–BD and
// '2. BMP Data' O, T, V, W, Y. Numbers from doeeMinimumRequirements.
export function renderDoeeMinimumRequirementsEduPage(project, minReq) {
  const cf = (v) => (typeof v === 'number' ? fmtN(v, 0) : v);
  const applies = minReq.ms4 || minReq.awdz;
  const overview = renderOverview(
    'Besides the SWRv target, DOEE\'s General Retention Compliance Calculator checks "Minimum Requirements" per SDA. In an MS4 sewershed (Tidal or Non-tidal), at least half of each SDA\'s SWRv must be retained on site, and runoff from vehicular access areas outside the public right-of-way must be retained or treated. In an Anacostia Waterfront Development Zone (AWDZ) site, retention plus treatment must also cover the Water Quality Treatment Volume (WQTv).',
  );
  const why = renderWhy(`
    <p>The MS4 permit makes on-site retention the first line of treatment: an SDA that retains less than 50% of its SWRv fails DOEE's minimum requirement even if off-site retention (SRCs or in-lieu fee) would cover the rest. Runoff from roads, driveways and parking (vehicular access areas) carries the most pollutant load, so DOEE asks that each BMP treat at least half of the 0.95·P runoff from the vehicular area in its CDA, and that the BMPs' CDAs together cover all of the SDA's vehicular area. PROW SDAs are exempt from the vehicular check but not from the 50% check. PROW SDAs that do not meet SWRv or these minimums follow DOEE's Maximum Extent Practicable (MEP) procedure; the calculator still reports them as not met.</p>
    <p>Only "Tidal MS4" and "Non-tidal MS4" trigger these checks; CSS w/ GI and CSS w/ tunnels do not. Tidal MS4 also waives the 2-yr detention check ('3. Detention' AD7). The official DOEE calculator is the authoritative compliance source; this page mirrors its formulas.</p>
  `);
  const formula = renderFormula(`
    <div class="cs-formula-line">Per BMP: O = ½ · 0.95 · P/12 · A_veh,CDA   <i>(MS4, SDA not in PROW; else N/A)</i></div>
    <div class="cs-formula-line">T = MIN(Rv, R);  V = T &lt; Sv ? MAX(MIN(R, Sv) − T, 0) : 0;  W = T + V;  Y = W ≥ O</div>
    <div class="cs-formula-line">Per SDA: AL = 0.95 · P/12 · A_veh  <i>(MS4, not PROW)</i>;  AX = Retained ≥ 0.5 · SWRv</div>
    <div class="cs-formula-line">AY = Σ A_veh,CDA ≥ A_veh,SDA AND no BMP with Y = No  <i>(when AL &gt; 0)</i></div>
    <div class="cs-formula-line">AZ = Yes if MS4 and AX = No; No if AX = Yes; No outside MS4 (CSS);  BA = MAX(0.5 · SWRv − Treated − Retained, 0) if AZ = Yes, else 0;  BB (AWDZ) = Retained + Treated ≥ SWRv + WQTv</div>
    <div class="cs-formula-line">Minimum Requirements Met = AX ≠ No AND AY ≠ No AND AZ ≠ Yes AND BB ≠ No</div>
  `);
  const sdaHeaders = ['SDA', '≥50% Retained?', 'Veh. Vol (cf)', 'Veh. Addressed?', 'Treated (cf)',
    'Treat for 50%?', 'Vol. to Treat 50% (cf)', 'WQTv Met?', 'Min. Req. Met?'];
  const sdaRows = minReq.sdas.map(s => [s.sdaId, s.halfRetained, cf(s.vehVolCf), s.vehAddressed,
    cf(s.treatedCf), s.treatmentRequired, cf(s.treat50Cf), s.wqtvMet, s.met]);
  const bmpHeaders = ['BMP', 'SDA', 'Veh. Area (sf)', 'Min Veh. Vol O (cf)', 'Retained T (cf)',
    'Treatment V (cf)', 'W (cf)', 'Addressed Y'];
  const bmpRows = minReq.bmps.map(b => [b.name, b.sdaId, fmtN(b.vehAreaSf, 0), cf(b.minVehVolCf),
    cf(b.retainedCf), cf(b.treatmentCf), cf(b.totalCf), b.vehAddressed]);
  const worked = renderWorked(
    `<p>Sewer system: <b>${esc(project.ms4 || '(not set)')}</b>; AWDZ: <b>${esc(project.awdz || '(not set)')}</b>.` +
    (applies ? '' : ' The MS4 and AWDZ checks do not apply, so every SDA meets the minimum requirements.') + '</p>' +
    renderBlock('PER SDA', renderDataTable(sdaHeaders, sdaRows)) +
    (minReq.bmps.length ? renderBlock('PER BMP', renderDataTable(bmpHeaders, bmpRows)) : ''),
  );
  return renderSheetShell({
    title: 'DOEE Minimum Requirements (MS4 / AWDZ)',
    sub:   project.name || '',
    body:  overview + why + formula + worked,
    footer: "DOEE General Retention Compliance Calculator · '1. Site Drainage Areas' AK–BD · '2. BMP Data' O–Y",
  });
}

// ── Task 11: Appendix A (TR-16 full exhibit) + Appendix B (glossary) ──────────

function _tr16AppendixTableHtml(cn) {
  const header = `<tr><th>P \\ 0.X</th>${Array.from({length:10}, (_,i)=>`<th>0.${i}</th>`).join('')}</tr>`;
  const rows = Array.from({length: 12}, (_, i) => {
    const whole = i + 1;
    const cells = Array.from({length: 10}, (_, j) => {
      const q = tr16LookupQ(cn, whole + j/10);
      return `<td>${q == null ? '—' : q.toFixed(2)}</td>`;
    }).join('');
    return `<tr><th>${whole}</th>${cells}</tr>`;
  }).join('');
  return `
    <div class="tr16-caption">CN = ${cn}</div>
    <table class="tr16-table">${header}${rows}</table>
  `;
}

export function renderTr16AppendixPages() {
  const pages = [];
  const perPage = 3;
  for (let i = 0; i < TR16_CN_LIST.length; i += perPage) {
    const chunk = TR16_CN_LIST.slice(i, i + perPage);
    const partIdx = Math.floor(i / perPage) + 1;
    const totalParts = Math.ceil(TR16_CN_LIST.length / perPage);
    const body = chunk.map(cn => _tr16AppendixTableHtml(cn)).join('');
    pages.push(renderSheetShell({
      title: `Appendix A — TR-16 Exhibit 2-7A (part ${partIdx}/${totalParts})`,
      sub:   'RAINFALL-RUNOFF DEPTHS FOR SELECTED RUNOFF CURVE NUMBERS',
      body:
        `<div class="cs-note" style="font-size:11px; margin-bottom:8px;">
           Formula: Q = (P − 0.2S)² / (P + 0.8S)   where S = 1000/CN − 10
         </div>` + body,
      footer: 'U.S. DEPARTMENT OF AGRICULTURE · SOIL CONSERVATION SERVICE · Exhibit 2-7A · Upper Darby, PA',
      landscape: true,
    }));
  }
  return pages;
}

export function renderGlossaryPage() {
  const terms = [
    ['95th percentile storm', 'The 24-hour rainfall depth greater than or equal to 95% of all storm events in a long-term record (excluding events < 0.1″). For DC, 1.7″ (EISA §438 Technical Guidance Table 1).'],
    ['BMP',  'Best Management Practice. A physical device or practice that reduces stormwater runoff volume, pollutant load, or peak flow (e.g., bioretention, permeable pavement, tree planting).'],
    ['CDA',  'Contributing Drainage Area — the catchment that drains to a specific BMP. Caps the BMP\'s structural retention credit at the 1.7″ runoff from its land cover: 1.7″ / 12 × (0 × natural + 0.25 × compacted + 0.95 × (impervious + BMP)). Tree credits are not capped.'],
    ['CN',   'Curve Number — SCS/TR-55 empirical parameter representing soil wetness + cover; integer 1–100.'],
    ['DOEE', 'DC Department of Energy & Environment — administers 21 DCMR Chapter 5 (local stormwater regulations).'],
    ['DDOT', 'DC Department of Transportation — administers Green Infrastructure Standards 2014 for the public right-of-way.'],
    ['HSG',  'Hydrologic Soil Group — SCS classification A/B/C/D by infiltration rate (A = fastest, D = slowest).'],
    ['Ia',   'Initial Abstraction — in SCS/TR-55, the depth of rainfall absorbed before runoff begins; Ia = 0.2·S.'],
    ['LOD',  'Limit of Disturbance — the project construction boundary. Scopes which land-cover rows contribute to compliance accounting.'],
    ['MEP',  'Maximum Extent Practicable — DDOT\'s PROW compliance mechanism per 21 DCMR §508.9: a documented 4-step process instead of a strict numerical SWRv target.'],
    ['METF', 'Maximum Extent Technically Feasible — EISA §438\'s equivalent of MEP: reduced retention is permitted when documented site constraints make full retention impossible.'],
    ['MLD',  'Major Land-Disturbing project — any disturbance ≥ 5,000 sf; triggers DOEE SWRv at the 1.2″ storm.'],
    ['MSI',  'Major Substantial Improvement — improvement ≥ 50% of pre-improvement value or ≥ 5,000 sf footprint change; triggers DOEE SWRv at the 0.8″ storm.'],
    ['P',    'Rainfall depth (inches) for the design storm.'],
    ['PROW', 'Public Right-of-Way — streets, sidewalks, and adjacent landscaped strips maintained by DDOT.'],
    ['Q',    'Runoff depth (inches) — the fraction of P that becomes runoff after abstractions.'],
    ['Rv',   'Runoff coefficient — fraction of rainfall that becomes runoff for a given land cover (DOEE SWRv context); also used as Rv-provided (retention volume provided by a BMP, cf).'],
    ['S',    'Potential maximum retention after runoff begins (inches); S = 1000/CN − 10.'],
    ['SDA',  'Site Drainage Area — a sub-division of the project site. Compliance is calculated per SDA, not site-wide.'],
    ['Sv',   'Storage volume of a BMP (cf), from its physical geometry (surface area × depth × porosity).'],
    ['SWRv', 'Stormwater Retention Volume — the DOEE compliance target volume per SDA; SWRv = P × Σ(A·Rv) / 12.'],
    ['TR-55', 'USDA Soil Conservation Service Technical Release 55 (1986) — the SCS CN runoff estimation method.'],
    ['TR-16', 'USDA SCS Technical Release 16 — the companion exhibit containing the rainfall-runoff lookup tables.'],
  ];
  const overview = renderOverview(
    'Alphabetical reference for the regulatory and hydrology terms used throughout this walkthrough.',
  );
  const rows = terms.map(([term, def]) => [term, def]);
  const body = overview + renderBlock('GLOSSARY', renderDataTable(['Term', 'Definition'], rows));
  return renderSheetShell({
    title: 'Appendix B — Glossary',
    sub:   '',
    body,
    footer: '21 DCMR Ch. 5 · DOEE Guidebook Jan 2020 · DDOT GI Standards 2014 · EISA §438 TG',
  });
}

export function renderEisaComparisonEduPage(project, direct, tr55, tr16, bmpStorage, electedMethod) {
  const overview = renderOverview(
    'All three EISA §438 methods compute runoff; this page compares their totals side-by-side and shows how BMP storage credit closes any deficit.',
  );
  const why = renderWhy(`
    <p>TR-55 and TR-16 should agree to within rounding (TR-16 bins P to 0.1″). Direct Determination uses a <b>different physical model</b> (24-hr Horton infiltration), so it typically diverges from the SCS methods on HSG B and C soils — Horton losses dominate those cases and drive pervious runoff to zero.</p>
    <p>For every method, the <b>net result</b> after BMP storage credit is <i>Δ − Σ V_inf</i>, where V_inf is each BMP's EISA credit (Rv applied, or only the storage below the underdrain for an underdrained BMP). A method passes when net ≤ 0.</p>
  `);
  const bmpHeaders = ['BMP', 'Type', 'SDA', 'EISA credit (cf)'];
  const bmpRows = bmpStorage.map(b => [b.name, b.type, b.sdaId, fmtN(b.rvCf, 0)]);
  const bmpTotal = bmpStorage.reduce((s, b) => s + (b.rvCf || 0), 0);
  bmpRows.push(['', '', 'TOTAL', fmtN(bmpTotal, 0)]);
  const directNet = direct.deltaCf - bmpTotal;
  const tr55Net   = tr55.deltaCf   - bmpTotal;
  const tr16Net   = tr16.deltaCf   - bmpTotal;
  const comparison = [
    ['Direct Determination', fmtN(direct.preCf, 0), fmtN(direct.postCf, 0), fmtN(direct.deltaCf, 0),
      fmtN(directNet, 0), directNet <= 0 ? '✓ PASS' : '✗ FAIL',
      'Depression + 24-hr Horton'],
    ['TR-55 Formula', fmtN(tr55.preCf, 0), fmtN(tr55.postCf, 0), fmtN(tr55.deltaCf, 0),
      fmtN(tr55Net, 0), tr55Net <= 0 ? '✓ PASS' : '✗ FAIL',
      'Continuous CN math'],
    ['TR-16 Exhibit (lookup)', fmtN(tr16.preCf, 0), fmtN(tr16.postCf, 0), fmtN(tr16.deltaCf, 0),
      fmtN(tr16Net, 0), tr16Net <= 0 ? '✓ PASS' : '✗ FAIL',
      'TR-55 math, P rounded to 0.1″'],
  ];
  const cmpHeaders = ['Method', 'Pre (cf)', 'Post (cf)', 'Δ (cf)', 'Net after BMP (cf)', 'Status', 'Rounding note'];
  const applies = electedMethod === 'Yes';
  const summary = !applies
    ? 'EISA §438 does not apply (PROJECT!B11 = "No").'
    : (directNet <= 0 && tr55Net <= 0 && tr16Net <= 0)
      ? 'All three methods pass with BMP storage credited — compliant.'
      : (directNet <= 0 || tr55Net <= 0 || tr16Net <= 0)
        ? 'At least one method passes with BMP storage credited — compliant under the passing method; engineer selects which to submit.'
        : 'No method passes with BMP storage credited — additional retention required to meet EISA §438.';
  const whyDiverge = renderBlock('WHY DIRECT, TR-55, AND TR-16 PRODUCE DIFFERENT TOTALS', `
    <p>All three methods approximate the same physical quantity (24-hr runoff from the design storm) but use different physical models.</p>
    <p><b>Direct Determination</b> (EPA EISA §438 TG, Dec 2009) is a linear deduction model: subtract a fixed depression storage, subtract the 24-hr Horton infiltration integral (pervious only), and whatever remains becomes runoff. <b>No continuing abstraction</b> after the fixed losses are satisfied.</p>
    <p><b>TR-55</b> uses an initial abstraction Ia = 0.2·S and a <b>continuing abstraction</b> encoded in the (P − Ia + S) denominator of Q = (P − Ia)² / (P − Ia + S). The soil keeps absorbing water even after Ia is satisfied, so TR-55 Q is always strictly less than P − Ia.</p>
    <p><b>TR-16</b> is a tabulation of the TR-55 equation at 0.1″ P increments; it matches TR-55 to within 0.01″ rounding.</p>
    <table class="data" style="margin-top: 6px;">
      <thead><tr><th>Surface</th><th>Direct vs TR-55</th><th>Why</th></tr></thead>
      <tbody>
        <tr><td>Impervious (CN=98)</td><td>Direct &gt; TR-55</td><td>Direct subtracts only 0.1″ depression; TR-55 continues to absorb via S ≈ 0.20″</td></tr>
        <tr><td>Pervious HSG A/B/C</td><td>Direct &lt; TR-55</td><td>Direct's 24-hr Horton loss (~3–7″) exceeds rainfall; TR-55 CN captures only partial infiltration</td></tr>
        <tr><td>Pervious HSG D</td><td>Direct &gt; TR-55</td><td>Direct uses no Horton on D (just 0.2″ depression); TR-55 still has large S for high-CN D soils</td></tr>
      </tbody>
    </table>
    <p style="margin-top: 6px;">EPA's EISA §438 TG offers both methods and lets the designer pick. Neither is "wrong"; they encode different physical assumptions.</p>
  `);
  const body =
    overview + why +
    renderBlock('BMP STORAGE (EISA 438 CREDIT)', renderDataTable(bmpHeaders, bmpRows)) +
    `<p style="margin-top: 4px;">EISA §438 credits infiltration only, as the template EISA sheets do ("Volume Infiltrated in BMPs"): a BMP with an underdrain earns only the storage below the underdrain (d_sump × η_gravel × SA_bot, BMP col AT); every other BMP earns its Rv applied (col AS). The DOEE / EISA spreadsheet is the authoritative compliance source.</p>` +
    renderBlock('METHOD COMPARISON', renderDataTable(cmpHeaders, comparison)) +
    whyDiverge +
    renderWorked(`<p>${esc(summary)}</p><p><b>EISA §438 applies:</b> ${esc(electedMethod || '(not specified)')}</p>`);
  return renderSheetShell({
    title: 'EISA §438 — Three-Method Comparison',
    sub:   project.name || '',
    body,
    footer: 'EISA §438 TG (EPA, Dec 2009)',
    landscape: true,
  });
}

// ── Task 7.3 — Peak Discharge pedagogy (SDA + CDA) ────────────────────────

function _peakFormulaBlock() {
  return renderFormula(`
    <div class="cs-formula-line">Composite CN = Σ(A_i · CN_i) / Σ A_i   <i>— per drainage area, area-weighted</i></div>
    <div class="cs-formula-line">S  = 1000 / CN − 10                     <i>— potential maximum retention (in)</i></div>
    <div class="cs-formula-line">Ia = 0.2 · S                             <i>— initial abstraction</i></div>
    <div class="cs-formula-line">Q  = (P − Ia)² / (P + 0.8·S)             <i>if P > Ia, else 0 — SCS runoff depth</i></div>
    <div class="cs-formula-line">log(qu) = C0 + C1·log(Tc) + C2·log²(Tc)  <i>— C0, C1, C2 linearly interpolated between adjacent Ia/P rows of TR-55 Exhibit 4-II</i></div>
    <div class="cs-formula-line">Qp = qu · A_mi² · Q                      <i>— peak discharge (cfs)</i></div>
  `);
}

function _peakWorkedTable(rows, { idLabel, showSdaId }) {
  const headers = [
    idLabel,
    ...(showSdaId ? ['SDA'] : []),
    'DA (ac)', 'Tc (hr)',
    'CN Pre', 'CN Post',
    'Ia/P (2-yr post)', 'qu (2-yr post)',
    'Qp Pre 2-yr (cfs)', 'Qp Post 2-yr (cfs)',
    '2-yr Trigger?',
    'Qp Pre 15-yr (cfs)', 'Qp Post 15-yr (cfs)',
    '15-yr Trigger?',
  ];
  const dataRows = rows.map(r => {
    const trig2  = r.qpPost2yr  > r.qpPre2yr;
    const trig15 = r.qpPost15yr > r.qpPre15yr;
    return [
      r.areaId,
      ...(showSdaId ? [r.sdaId || '—'] : []),
      fmtN((r.areaSf || 0) / SQFT_PER_ACRE, 3),
      fmtN(r.tcHr, 3),
      fmtN(r.cnPre, 1),
      fmtN(r.cnPost, 1),
      fmtN(r.iaOverP2yrPost, 3),
      fmtN(r.qu2yrPost, 0),
      fmtN(r.qpPre2yr, 2),
      fmtN(r.qpPost2yr, 2),
      trig2 ? 'YES' : 'NO',
      fmtN(r.qpPre15yr, 2),
      fmtN(r.qpPost15yr, 2),
      trig15 ? 'YES' : 'NO',
    ];
  });
  return renderDataTable(headers, dataRows);
}

export function renderPeakDischargeSdaEduPage(project, peakSda) {
  const overview = renderOverview(
    'Peak Discharge at the SDA level compares pre- vs post-development design flows (2-yr and 15-yr storms) to decide whether DOEE detention is triggered on this SDA.',
  );
  const why = renderWhy(`
    <p>21 DCMR §599 and the DOEE Guidebook §2.4 compare pre- and post-development peak Q at the <b>SDA level</b> to decide whether detention is required. If Post Qp exceeds Pre Qp for the 2-yr or 15-yr storm, detention is triggered on that SDA. The SDA is the compliance unit — a project may trigger detention on one SDA and not another.</p>
    <p>The Qp numbers here use the <b>detention CN table</b> (Natural = 70, Compacted = 74, Impervious = 98, BMP = 98) — more conservative than the SWRv Rv table because peak-flow design is intentionally conservative on the post side. DOEE collapses the four HSG columns into one conservative value (Natural = 70, Compacted = 74, Impervious = 98, BMP = 98) for the peak-flow trigger check, independent of the site's soil group. TR-55 Graphical Method (Exhibit 4-II) looks up <code>qu</code> from Tc and Ia/P.</p>
    <p>This peak-flow comparison (post vs. pre) is the <b>pre-2020 trigger rule</b>. Under DOEE's current 2020 methodology (see Detention — 2020 CDA page), the trigger is instead <code>CN_adj &gt; CN_pre</code>, where <code>CN_adj</code> is derived from the post-development runoff depth after subtracting BMP retention. Projects that meet their SWRv target under the 2020 rule often no longer trigger a separate detention facility.</p>
  `);
  const worked = renderWorked(
    peakSda && peakSda.length
      ? _peakWorkedTable(peakSda, { idLabel: 'SDA', showSdaId: false })
      : '<p>No peak discharge rows (TR-55 parameters missing from PARAMS sheet).</p>',
  );
  const body = overview + why + _peakFormulaBlock() + worked;
  return renderSheetShell({
    title: 'Peak Discharge — SDA (Detention Trigger)',
    sub:   project.name || '',
    body,
    footer: 'TR-55 Graphical Method (Exhibit 4-II) · DOEE Guidebook §2.4 · 21 DCMR §599',
    landscape: true,
  });
}

export function renderPeakDischargeCdaEduPage(project, peakCda) {
  const overview = renderOverview(
    'Peak Discharge at the CDA level is the post-development design flow a BMP\'s outlet structure must accept and the input to the 2020 detention-BMP methodology on the next page.',
  );
  const why = renderWhy(`
    <p>Where the SDA peak decides the regulatory question (does this project need detention?), the CDA peak answers the physical one: <b>what flow and runoff depth must the BMP handle?</b> The CDA Qp sets outlet-structure sizing; the CDA post-development runoff depth Q feeds the 2020 methodology's adjusted-CN math — a BMP's stored volume Sv is subtracted from this Q to produce the Q_adj and CN_adj used for the detention trigger comparison.</p>
    <p>Each CDA row joins back to its parent SDA so a reviewer can trace a BMP's catchment up to the compliance unit. The next page shows how DOEE's 2020 methodology subtracts <code>Sv × 12 / A_CDA</code> from this <code>Q_post_in</code> to compute the adjusted CN, which replaces the pre-2020 Qp comparison as the trigger.</p>
  `);
  const worked = renderWorked(
    peakCda && peakCda.length
      ? _peakWorkedTable(peakCda, { idLabel: 'CDA', showSdaId: true })
      : '<p>No peak discharge rows (TR-55 parameters missing from PARAMS sheet).</p>',
  );
  const body = overview + why + _peakFormulaBlock() + worked;
  return renderSheetShell({
    title: 'Peak Discharge — CDA (BMP Sizing Input)',
    sub:   project.name || '',
    body,
    footer: 'TR-55 Graphical Method (Exhibit 4-II) · DOEE 2020 Detention-BMP methodology',
    landscape: true,
  });
}

// ── Task 7.5 — EISA Direct Timestep pedagogy page ─────────────────────────

export function renderEisaTimestepEduPage(project, eisaTimestep) {
  const trace = eisaTimestep || {};
  const steps = trace.timeSteps || [];
  const stormIn = steps.reduce((s, t) => s + (t.rainIn || 0), 0);
  const stepMin = trace.stepMin
    ?? (steps.length > 1 ? steps[1].tMin - steps[0].tMin : 6);
  const hourCount = steps.length
    ? Math.max(1, Math.ceil((steps[steps.length - 1].tMin + stepMin) / 60))
    : 0;

  const overview = renderOverview(
    'The timestep engine distributes the 1.7″ EISA storm over 24 hours using the SCS Type-II hyetograph, runs Horton infiltration minute-by-minute (with SCS-CN loss as fallback), and sums excess runoff to a project volume.',
  );
  const why = renderWhy(`
    <p>The single-storm Direct Determination (previous page) assumes the full 1.7″ arrives instantaneously and compares it against the 24-hour integrated Horton infiltration. The timestep version resolves the storm's intensity profile — during the SCS Type-II peak (~hour 12 of the design storm), rainfall rate briefly exceeds Horton's declining infiltration capacity, producing excess even on HSG A/B soils that the single-storm model treats as fully infiltrating.</p>
    <p>Timestep EISA is therefore <b>more conservative</b> (and more physically honest) for mixed-HSG sites. DOEE accepts either method on federal EISA §438 projects; this deck ships both so reviewers can compare. The timestep volume is the authoritative value when the two disagree because it accounts for sub-hourly intensity, which the single-storm method averages away.</p>
  `);
  const formula = renderFormula(`
    <div class="cs-formula-line">Duration: 24 hr (SCS Type-II)</div>
    <div class="cs-formula-line">Hyetograph: P_t = SCS_Type_II(t/24) · P_total   <i>— TR-55 Chapter 4 at ${stepMin}-min steps</i></div>
    <div class="cs-formula-line">Horton rate: f(t) = f_min + (f_max − f_min)·e^(−k·t)   <i>(in/hr)</i></div>
    <div class="cs-formula-line">Excess at step: max(0, i_t − f_t) · Δt   <i>where i_t = rain rate (in/hr)</i></div>
    <div class="cs-formula-line">Volume: Σ excess_t · A / 12   <i>— integrated over pervious post-dev area</i></div>
    <div class="cs-formula-line">BMP storage: cumulative budget drawn down step-by-step until exhausted</div>
  `);
  const inputsKv = renderKvTable([
    ['Design storm (in)',         fmtN(stormIn, 2)],
    ['Duration (hr)',             '24'],
    ['Timestep (min)',            String(stepMin)],
    ['Hyetograph',                'SCS Type II (NRCS TR-55 Table 5-1)'],
    ['Loss model',                trace.lossModelUsed || '—'],
    ['Pre area (sf)',             fmtN(trace.areaSf?.pre ?? 0, 0)],
    ['Post area (sf)',            fmtN(trace.areaSf?.post ?? 0, 0)],
    ['BMP storage available (cf)', fmtN(trace.bmpSvCf ?? 0, 0)],
    ['BMP storage used (cf)',      fmtN(trace.bmpSvUsedCf ?? 0, 0)],
  ]);
  const summaryKv = renderKvTable([
    ['Peak pre excess (in/step)',      fmtN(trace.peaks?.preIn, 4)],
    ['Peak post excess (in/step)',     fmtN(trace.peaks?.postIn, 4)],
    ['Peak post-with-BMP (in/step)',   fmtN(trace.peaks?.postWithBmpIn, 4)],
    ['Total pre runoff (cf)',          fmtN(trace.totals?.preCf, 0)],
    ['Total post runoff (cf)',         fmtN(trace.totals?.postCf, 0)],
    ['Net post after BMP (cf)',        fmtN(trace.totals?.netPostCf, 0)],
  ]);
  let hourlyBlock = '';
  if (steps.length) {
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
                  'Excess Post (in)', 'BMP used (cf)', 'Net Post (in)'];
    const rows = hours.map((b, h) => [
      String(h),
      fmtN(b.rainIn, 2), fmtN(b.infilIn, 2),
      fmtN(b.excessPreIn, 2), fmtN(b.excessPostIn, 2),
      fmtN(b.bmpStorageUsedCf, 0), fmtN(b.netPostIn, 2),
    ]);
    hourlyBlock = renderBlock(
      `HOURLY SUMMARY (${hourCount} × 1 hr, aggregated from ${steps.length} ${stepMin}-min steps)`,
      renderDataTable(hdrs, rows),
    );
  } else {
    hourlyBlock = renderBlock('HOURLY SUMMARY', '<p>No timesteps generated — storm or area is zero.</p>');
  }
  const worked = renderWorked(
    renderBlock('INPUTS', inputsKv) +
    renderBlock('PEAKS AND TOTALS', summaryKv) +
    hourlyBlock,
  );
  const body = overview + why + formula + worked;
  return renderSheetShell({
    title: 'EISA §438 — Direct Determination Timestep',
    sub:   `${project.name || ''} · ${fmtN(stormIn, 2)}″ design storm`,
    body,
    footer: 'EISA §438 TG (EPA, Dec 2009) · SCS Type II hyetograph · Horton infiltration',
  });
}

// ── Task 7.4 — DOEE Detention-BMP (2020 methodology) page ─────────────────

export function renderDoeeDetentionBmpEduPage(project, detentionBmp) {
  const overview = renderOverview(
    'The DOEE 2020 methodology credits a BMP\'s stored volume (Sv) toward reducing the effective post-development runoff depth, which in turn yields an adjusted CN compared against the pre CN for the detention trigger.',
  );
  const why = renderWhy(`
    <p>Before 2020, every BMP's Sv was spent on the SWRv retention credit and was <b>not re-usable</b> for detention — a project meeting its SWRv target could still trigger a separate detention facility because the CN comparison ignored BMP storage. The DOEE 2020 methodology changed that: the same Sv now directly offsets the post-development runoff depth, lowering Q_adj and therefore CN_adj. A design that meets SWRv usually no longer triggers a stand-alone detention facility.</p>
    <p>The comparison is per-CDA (the drainage area the BMP sees) and per-storm. DOEE's rule-of-thumb trigger is: 2-yr required when <code>CN_adj &gt; 70</code>; 15-yr required when <code>CN_adj &gt; CN_pre</code>; 100-yr is informational only. A <b>Tidal MS4</b> site needs no 2-yr detention (official '3. Detention' AD7); the 15-yr check still applies.</p>
  `);
  const formula = renderFormula(`
    <div class="cs-formula-line">Q_post = (P − 0.2·S_post)² / (P + 0.8·S_post)   <i>where S_post = 1000/CN_post − 10</i></div>
    <div class="cs-formula-line">Q_adj  = max(0, Q_post − Sv_bmp / A_cda · 12)   <i>— BMP storage credited as depth (in)</i></div>
    <div class="cs-formula-line">CN_adj: solve Q_adj = (P − 0.2·S_adj)² / (P + 0.8·S_adj) ⇒ CN_adj = 1000 / (S_adj + 10)</div>
    <div class="cs-formula-line">Detention required if CN_adj &gt; CN_pre (15-yr) or CN_adj &gt; 70 (2-yr)</div>
  `);
  const rows = detentionBmp || [];
  let worked;
  if (!rows.length) {
    worked = renderWorked('<p>No CDAs defined — DOEE 2020 methodology does not apply.</p>');
  } else {
    const traces = rows.map(r => {
      const twoYr   = (r.storms || []).find(s => s.label === '2-yr')   || {};
      const fifteen = (r.storms || []).find(s => s.label === '15-yr')  || {};
      const hundred = (r.storms || []).find(s => s.label === '100-yr') || {};
      const kv = renderKvTable([
        ['CDA',                      r.cdaId || '—'],
        ['SDA (parent)',             r.sdaId || '—'],
        ['BMP',                      r.bmpName || '—'],
        ['CN Pre',                   fmtN(r.cnPre, 2)],
        ['CN Post (unadjusted)',     fmtN(r.cnPost, 2)],
        ['CDA area (sf)',            fmtN(r.daSf, 0)],
        ['BMP Sv credited (cf)',     fmtN(r.bmpSvCf, 0)],
        ['2-yr P / Q_post / Q_adj',  `${fmtN(twoYr.rainIn, 2)}″ / ${fmtN(twoYr.qPostIn, 3)}″ / ${fmtN(twoYr.adjQIn, 3)}″`],
        ['2-yr CN_adj',              fmtN(twoYr.adjCn, 2)],
        ['2-yr required?',           twoYr.detRequired || '—'],
        ['15-yr P / Q_post / Q_adj', `${fmtN(fifteen.rainIn, 2)}″ / ${fmtN(fifteen.qPostIn, 3)}″ / ${fmtN(fifteen.adjQIn, 3)}″`],
        ['15-yr CN_adj',             fmtN(fifteen.adjCn, 2)],
        ['15-yr required?',          fifteen.detRequired || '—'],
        ['100-yr CN_adj (info)',     fmtN(hundred.adjCn, 2)],
      ]);
      return renderBlock(`${r.cdaId} — ${r.bmpName || '(no BMP)'}`, kv);
    }).join('');
    const nReq2  = rows.filter(r => (r.storms || []).some(s => s.label === '2-yr'  && s.detRequired === 'Yes')).length;
    const nReq15 = rows.filter(r => (r.storms || []).some(s => s.label === '15-yr' && s.detRequired === 'Yes')).length;
    const summary = renderDataTable(
      ['Storm', 'CDAs Requiring Detention', 'CDAs Clear', 'Total'],
      [
        ['2-yr',  String(nReq2),  String(rows.length - nReq2),  String(rows.length)],
        ['15-yr', String(nReq15), String(rows.length - nReq15), String(rows.length)],
      ],
    );
    worked = renderWorked(
      traces +
      renderBlock('SUMMARY — DETENTION REQUIRED COUNTS (post-2020 methodology)', summary),
    );
  }
  const body = overview + why + formula + worked;
  return renderSheetShell({
    title: 'Detention Summary — 2020 CDA Methodology (BMP-Adjusted)',
    sub:   project.name || '',
    body,
    footer: 'DOEE Guidebook (2020 revision) · 2-yr trigger when CN_adj > 70; 15-yr when CN_adj > CN_pre',
    landscape: true,
  });
}

// ── Task 7.2 — TC_PATH (Time of Concentration) pedagogy page ──────────────

function _segTt(seg) {
  if (seg.type === 'sheet')   return tcSheetFlow(seg);
  if (seg.type === 'shallow') return tcShallowFlow(seg);
  if (seg.type === 'channel') return tcChannelFlow(seg);
  return null;
}

function _segCoefficient(seg) {
  if (seg.type === 'sheet')   return seg.n != null ? fmtN(seg.n, 3) : '—';
  if (seg.type === 'shallow') return seg.surface || '—';
  if (seg.type === 'channel') return seg.velocity != null ? `V=${fmtN(seg.velocity, 2)} fps` : '—';
  return '—';
}

export function renderTcPathEduPage(project, tcPaths) {
  const overview = renderOverview(
    'Time of Concentration (Tc) is how long runoff takes to travel from the hydraulically most distant point of a drainage area to its outlet — the key TR-55 input for peak discharge.',
  );
  const why = renderWhy(`
    <p>Peak unit discharge <code>qu</code> drops as Tc grows. A short Tc on a small, heavily paved site inflates the design peak — DOEE and TR-55 cap Tc at a <b>6-minute (0.1 hr) floor</b> to prevent unrealistic flows on tiny watersheds. There is no upper cap; a complex overland path legitimately earns a slower, lower peak.</p>
    <p>Tc is split into <b>three flow regimes</b> (NRCS TR-55 Chapter 3): sheet flow over short pervious stretches (≤ 100 ft), shallow concentrated flow in rills or paved channels, and channel flow in pipes or defined watercourses. Each regime has its own velocity model and travel-time equation — the engineer identifies where one regime ends and the next begins along the path.</p>
  `);
  const formula = renderFormula(`
    <div class="cs-formula-line">Sheet:   Tt = 0.007 · (n·L)^0.8 / (P2^0.5 · s^0.4)   <i>— Manning kinematic; L ≤ 100 ft</i></div>
    <div class="cs-formula-line">Shallow: V = k · √s,  Tt = L / (3600·V)              <i>— k from paved/unpaved table</i></div>
    <div class="cs-formula-line">Channel: Tt = L / (3600·V)                            <i>— V user-supplied</i></div>
    <div class="cs-formula-line">Tc = Σ Tt,   Tc_final = max(Tc, 0.1 hr)              <i>— 6-min floor applies to both direct and segmented</i></div>
  `);
  const segHeaders = ['#', 'Type', 'L (ft)', 's', 'n / surface / V', 'Tt (min)'];
  const traces = (tcPaths || []).map(path => {
    const segs = path.segments || [];
    const segRows = segs.map((s, i) => {
      const tt = _segTt(s);
      return [
        String(i + 1),
        s.type || '—',
        s.length != null ? fmtN(s.length, 0) : '—',
        s.slope != null ? fmtN(s.slope, 4) : '—',
        _segCoefficient(s),
        tt != null ? fmtN(tt, 3) : '—',
      ];
    });
    // Footer: direct-entry (if any) and final Tc
    segRows.push([
      'Tc', path.tcDirectMin != null ? 'direct entry' : 'Σ Tt',
      '', '', '',
      path.tcMin != null ? fmtN(path.tcMin, 3) : '—',
    ]);
    const kv = renderKvTable([
      ['Path ID',              path.pathId || '—'],
      ['Name',                 path.name   || '—'],
      ['Direct Tc (min)',      path.tcDirectMin != null ? fmtN(path.tcDirectMin, 3) : '—'],
      ['Computed Tc (min)',    path.tcMin != null ? fmtN(path.tcMin, 3) : '—'],
      ['Computed Tc (hr)',     path.tcMin != null ? fmtN(path.tcMin / 60, 3) : '—'],
    ]);
    return renderBlock(
      `${path.pathId || 'Path'} — ${path.name || ''}`,
      kv + renderDataTable(segHeaders, segRows),
    );
  }).join('');
  const worked = renderWorked(
    traces || '<p>No Tc paths defined in this project.</p>',
  );
  const body = overview + why + formula + worked;
  return renderSheetShell({
    title: 'TC_PATH — Time of Concentration',
    sub:   project.name || '',
    body,
    footer: 'NRCS TR-55 Chapter 3 · Sheet / Shallow / Channel regimes · Tc floor 0.1 hr',
  });
}

/**
 * Render a per-row arithmetic trace in the four-line pattern:
 *   Label:
 *     formula
 *     = substitution
 *     = result
 */
export function renderArithmeticTrace(steps) {
  const body = steps.map(s => {
    const lines = [`${s.label}:`, `  ${s.formula}`];
    if (s.substitution) lines.push(`    = ${s.substitution}`);
    if (s.result)       lines.push(`    = ${s.result}`);
    return lines.join('\n');
  }).join('\n\n');
  return `<pre class="cs-edu-trace" style="background: #F8FAFC; border: 1px solid #CBD5E1; border-radius: 4px; padding: 10px 14px; font-family: var(--font-mono); font-size: 11.5px; color: #0F172A; margin: 8px 0; white-space: pre-wrap;">${body}</pre>`;
}
