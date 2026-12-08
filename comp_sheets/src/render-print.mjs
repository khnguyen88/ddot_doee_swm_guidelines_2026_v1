// Paged print HTML for comp-sheet models. One index page, then exactly three
// pages per BMP, so "Sheet N of M" is known up front.
import { cuNum, KIND_SPEC } from './comp-util.mjs';

export function rpEsc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const RP_DIGITS = { sf: 0, cf: 2, ft: 3, 'ft/d': 3, in: 3, d: 3, ea: 0, 'ft/ft': 4 };
function rpValue(l) {
  if (typeof l.value !== 'number') return rpEsc(l.value ?? '—');
  if (l.units === '' && Math.abs(l.value) < 1 && l.value !== 0) return cuNum(l.value, 4);
  return cuNum(l.value, RP_DIGITS[l.units] ?? 3);
}

function rpCheck(check) {
  if (!check) return '<td></td>';
  const cls = { OK: 'ok', NG: 'ng', WARN: 'warn', 'N/A': 'na' }[check];
  return `<td class="cs-chk cs-chk-${cls}">${rpEsc(check)}</td>`;
}

function rpLines(lines) {
  const rows = lines.map(l => `<tr>
<td class="cs-var">${rpEsc(l.label)}${l.symbol ? ` <span class="cs-sym">${rpEsc(l.symbol)}</span>` : ''}</td>
<td class="cs-eq">${l.equation ? `<div>${rpEsc(l.equation)}</div>` : ''}${l.substituted ? `<div class="cs-sub">= ${rpEsc(l.substituted)}</div>` : ''}</td>
<td class="cs-val">${rpValue(l)}</td>
<td class="cs-units">${rpEsc(l.units)}</td>
${rpCheck(l.check)}
<td class="cs-note">${rpEsc(l.note)}</td>
</tr>`).join('');
  return `<table class="cs-table"><thead><tr><th>Variable</th><th>Equation</th><th>Value</th><th>Units</th><th>Check</th><th>Notes</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function rpSection(s) {
  return `<h3 class="cs-h">${rpEsc(s.title)}</h3>${rpLines(s.lines)}`;
}

function rpHeader(project, m, n, total) {
  return `<header class="cs-head"${m ? ` data-bmp="${rpEsc(m.bmpName)}"` : ''}>
<span>${rpEsc(project.name || '')}${project.number ? ` · ${rpEsc(project.number)}` : ''}</span>
<span>${m ? `${rpEsc(m.bmpName)} · ${rpEsc(m.typeLabel)}` : 'BMP Comp Sheets'}</span>
<span>Sheet ${n} of ${total}</span>
</header>`;
}

function rpFooter() {
  return '<footer class="cs-foot">Computed from the filled DOEE EISA 438 template. The official DOEE / DDOT spreadsheets are the authoritative compliance source.</footer>';
}

function rpTitleBlock(m) {
  const cell = (k, v) => `<div><span class="cs-k">${k}</span><span class="cs-v">${rpEsc(v || '')}</span></div>`;
  return `<div class="cs-titleblock">
${cell('Project', m.project.name)}${cell('Project No.', m.project.number)}
${cell('BMP ID', m.bmpName)}${cell('Type / Sub-type', `${m.typeLabel} / ${m.subType}`)}
${cell('SDA', m.sdaId)}${cell('CDA', m.cdaId || '—')}
${cell('Prepared by', '')}${cell('Checked by', '')}${cell('Date', '')}
<div class="cs-spec">${rpEsc(KIND_SPEC[m.kind])}</div>
</div>`;
}

function rpWarnings(m) {
  if (!m.warnings.length) return '';
  return `<div class="cs-warn">${m.warnings.map(w => `<p>${rpEsc(w)}</p>`).join('')}</div>`;
}

function rpPage(project, m, n, total, body) {
  return `<section class="cs-page">${rpHeader(project, m, n, total)}<div class="cs-body">${body}</div>${rpFooter()}</section>`;
}

function rpIndex(models, unsupported, project, sourceName, total) {
  const rows = models.map((m, k) => `<tr><td>${rpEsc(m.bmpName)}</td><td>${rpEsc(m.typeLabel)} / ${rpEsc(m.subType)}</td><td>${rpEsc(m.cdaId || '—')}</td><td>${2 + 3 * k}–${4 + 3 * k}</td><td>${rpEsc(m.avResult ?? '—')}</td></tr>`).join('');
  const un = unsupported.length
    ? `<h3 class="cs-h">BMPs without a comp sheet</h3><table class="cs-table"><tbody>${unsupported.map(u => `<tr><td>${rpEsc(u.name)}</td><td>${rpEsc(u.type)}</td><td>${rpEsc(u.reason)}</td></tr>`).join('')}</tbody></table>`
    : '';
  const body = `<h2 class="cs-title">BMP Computation Sheets</h2>
<p>${rpEsc(project.name || '')}${project.number ? ` · ${rpEsc(project.number)}` : ''}${sourceName ? ` · ${rpEsc(sourceName)}` : ''}</p>
<table class="cs-table"><thead><tr><th>BMP</th><th>Type</th><th>CDA</th><th>Sheets</th><th>Sizing Check</th></tr></thead><tbody>${rows}</tbody></table>${un}`;
  return rpPage(project, null, 1, total, body);
}

export function renderCompPackage(models, { unsupported = [], project = {}, sourceName = '' } = {}) {
  const total = 1 + 3 * models.length;
  const pages = [rpIndex(models, unsupported, project, sourceName, total)];
  models.forEach((m, k) => {
    const sec = (id) => m.sections.find(s => s.id === id);
    const n = 2 + 3 * k;
    pages.push(rpPage(project, m, n, total, rpTitleBlock(m) + rpWarnings(m) + rpSection(sec('givens'))));
    pages.push(rpPage(project, m, n + 1, total, rpSection(sec('retention'))));
    pages.push(rpPage(project, m, n + 2, total,
      rpSection(sec('checks')) + rpSection(sec('detention')) + rpSection(sec('eisa'))));
  });
  return pages.join('\n');
}
