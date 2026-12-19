// Browser UI: load a filled template, list BMPs, project warnings,
// preview / print the selected BMPs, Excel ZIP of the selected BMPs.
import { parseWorkbook } from './parse.mjs';
import { buildCompModels, LEGACY_WARNING } from './comp-model.mjs';
import { avVerdict } from './comp-checks.mjs';
import { renderCompPackage } from './render-print.mjs';
import { buildCompZip, zipFileName } from './fill-xlsx.mjs';

const UI_BLANK_FILES = {
  bio: './blanks/comp-bioretention.xlsx',
  swale: './blanks/comp-dry-swale.xlsx',
  pp: './blanks/comp-permeable-pavement.xlsx',
  gr: './blanks/comp-green-roof.xlsx',
  inf: './blanks/comp-infiltration.xlsx',
};

const uiState = { parsed: null, models: [], unsupported: [], ctx: null, sourceName: '' };
const $ = (id) => document.getElementById(id);

function uiStatus(msg, error = false) {
  $('status').textContent = msg;
  $('status').className = error ? 'status error' : 'status';
}

function uiB64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function uiBlanks() {
  const inlined = globalThis.COMP_BLANKS_B64;
  if (inlined) return Object.fromEntries(Object.entries(inlined).map(([k, v]) => [k, uiB64ToBytes(v)]));
  const out = {};
  for (const [k, url] of Object.entries(UI_BLANK_FILES)) {
    out[k] = new Uint8Array(await (await fetch(url)).arrayBuffer());
  }
  return out;
}

function uiSelected() {
  const names = new Set([...document.querySelectorAll('.bmp-item input:checked')].map(i => i.value));
  return uiState.models.filter(m => names.has(m.bmpName));
}

function uiEsc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Project-level warnings: things a reviewer should see before printing.
function uiProjectWarnings() {
  const out = [];
  const { parsed, models, ctx } = uiState;
  if (!models.length) {
    out.push('No Bioretention, Dry Swale or Permeable Pavement BMP with geometry was found, so there is nothing to print.');
  }
  if (ctx && ctx.legacy) out.push(LEGACY_WARNING);
  const byName = new Map((parsed.bmps || []).map(b => [b.name, b]));
  const actual = models.filter(m => m.kind === 'swale' && byName.get(m.bmpName)?.swale?.method === 'Actual');
  if (actual.length) {
    out.push(`Swale Method = Actual on ${actual.map(m => m.bmpName).join(', ')}: storage uses the check-dam wedge instead of DOEE Eq. 3.23. ` +
      'The official DOEE SWMP-BMP Calc uses Eq. 3.23; confirm acceptance with the DOEE reviewer.');
  }
  const failing = models.filter(m => avVerdict(m.avResult) && avVerdict(m.avResult) !== 'OK');
  for (const m of failing) out.push(`${m.bmpName}: template Sizing Check is "${m.avResult}".`);
  const seen = new Set([LEGACY_WARNING]);
  for (const m of models) {
    for (const w of m.warnings) {
      if (!seen.has(w)) { seen.add(w); out.push(w); }
    }
  }
  return out;
}

function uiAvClass(av) {
  return { OK: 'ok', NG: 'ng', WARN: 'warn' }[avVerdict(av)] || '';
}

function uiRenderList() {
  $('bmpList').innerHTML = uiState.models.map(m =>
    `<label class="bmp-item"><input type="checkbox" value="${uiEsc(m.bmpName)}" checked>
<span class="bmp-name">${uiEsc(m.bmpName)}</span>
<span class="bmp-type">${uiEsc(m.typeLabel)} / ${uiEsc(m.subType)}${m.cdaId ? ` · ${uiEsc(m.cdaId)}` : ''}</span>
<span class="bmp-av ${uiAvClass(m.avResult)}" title="Template Sizing Check (BMP col AV)">${uiEsc(m.avResult ?? '')}</span></label>`).join('');
  $('unsupported').innerHTML = uiState.unsupported.length
    ? `<div class="card-title unsupported-title">BMPs without a comp sheet (${uiState.unsupported.length})</div>${uiState.unsupported.map(u =>
      `<div class="unsupported-item"><b>${uiEsc(u.name)}</b>: ${uiEsc(u.reason)}</div>`).join('')}`
    : '';
  const warnings = uiProjectWarnings();
  $('projectWarnings').hidden = !warnings.length;
  $('projectWarnings').innerHTML = warnings.length
    ? `<div class="card-title">Project warnings</div>${warnings.map(w => `<div class="project-warning">${uiEsc(w)}</div>`).join('')}`
    : '';
  $('bmpPanel').hidden = false;
}

function uiPreview() {
  if (!uiState.parsed) { uiStatus('Load a filled template first.', true); return false; }
  const models = uiSelected();
  if (!models.length) { uiStatus('Select at least one BMP.', true); return false; }
  $('printArea').innerHTML = renderCompPackage(models, {
    unsupported: uiState.unsupported, project: uiState.parsed.project, sourceName: uiState.sourceName,
  });
  return true;
}

async function uiLoad(file) {
  try {
    const buf = await file.arrayBuffer();
    const wb = globalThis.XLSX.read(buf, { type: 'array', sheetStubs: true });
    uiState.parsed = parseWorkbook(wb);
    const r = buildCompModels(uiState.parsed);
    uiState.models = r.models;
    uiState.unsupported = r.unsupported;
    uiState.ctx = r.ctx;
    uiState.sourceName = file.name;
    $('printArea').innerHTML = '';
    $('fileLabel').classList.add('loaded');
    $('fileName').textContent = file.name;
    uiStatus(`${r.models.length} BMP comp sheet(s), ${r.unsupported.length} BMP row(s) without one.`);
    uiRenderList();
  } catch (err) {
    $('fileLabel').classList.remove('loaded');
    $('bmpPanel').hidden = true;
    uiState.parsed = null;
    uiStatus(`Could not read ${file.name}: ${err.message}`, true);
  }
}

async function uiZip() {
  if (!uiState.parsed) { uiStatus('Load a filled template first.', true); return; }
  const models = uiSelected();
  if (!models.length) { uiStatus('Select at least one BMP.', true); return; }
  try {
    const blob = await buildCompZip(models, await uiBlanks());
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = zipFileName(uiState.parsed.project);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    uiStatus(`Excel ZIP: ${models.length} workbook(s).`);
  } catch (err) {
    uiStatus(`Excel ZIP failed: ${err.message}`, true);
  }
}

function uiSetAll(checked) {
  for (const cb of document.querySelectorAll('.bmp-item input')) cb.checked = checked;
}

$('fileInput').addEventListener('change', (e) => { if (e.target.files[0]) uiLoad(e.target.files[0]); });
$('previewBtn').addEventListener('click', uiPreview);
$('printBtn').addEventListener('click', () => { if (uiPreview()) window.print(); });
$('zipBtn').addEventListener('click', uiZip);
$('allBtn').addEventListener('click', () => uiSetAll(true));
$('noneBtn').addEventListener('click', () => uiSetAll(false));
