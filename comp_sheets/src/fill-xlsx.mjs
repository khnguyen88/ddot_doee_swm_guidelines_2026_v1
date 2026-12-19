// Fill a comp-sheet Excel blank (written by workbook/comp_sheets.py) by
// defined name, and zip the results. Direct XML edit with JSZip: numbers as
// <v>, text as inline strings, cell style kept, formula cells refused.
import { KIND_FILE } from './comp-util.mjs';

const FX_ENTITIES = { '&apos;': "'", '&quot;': '"', '&amp;': '&', '&lt;': '<', '&gt;': '>' };
const fxUnesc = (s) => s.replace(/&(apos|quot|amp|lt|gt);/g, e => FX_ENTITIES[e]);
const fxEsc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// { name: { sheet, ref } } from xl/workbook.xml (single-cell names only).
export async function readDefinedNames(zip) {
  const xml = await zip.file('xl/workbook.xml').async('string');
  const out = {};
  const re = /<definedName\b[^>]*\bname="([^"]+)"[^>]*>([^<]+)<\/definedName>/g;
  let m;
  while ((m = re.exec(xml)) !== null) {
    const mm = /^'?(.+?)'?!\$?([A-Z]+)\$?(\d+)$/.exec(fxUnesc(m[2]));
    if (mm) out[m[1]] = { sheet: mm[1], ref: `${mm[2]}${mm[3]}` };
  }
  return out;
}

// Worksheet part path for a sheet name (attribute order independent).
async function fxSheetPath(zip, sheetName) {
  const wb = await zip.file('xl/workbook.xml').async('string');
  const rels = await zip.file('xl/_rels/workbook.xml.rels').async('string');
  const sheet = [...wb.matchAll(/<sheet\b[^>]*>/g)].map(m => m[0])
    .find(tag => fxUnesc(/\bname="([^"]*)"/.exec(tag)?.[1] ?? '') === sheetName);
  if (!sheet) throw new Error(`Sheet ${sheetName} not found in the blank`);
  const rid = /\br:id="([^"]+)"/.exec(sheet)[1];
  const rel = [...rels.matchAll(/<Relationship\b[^>]*>/g)].map(m => m[0])
    .find(tag => /\bId="([^"]+)"/.exec(tag)?.[1] === rid);
  const target = /\bTarget="([^"]+)"/.exec(rel)[1];
  return target.startsWith('/') ? target.slice(1) : `xl/${target}`;
}

function fxCellXml(ref, style, value) {
  const s = style ? ` s="${style}"` : '';
  if (value == null || value === '') return `<c r="${ref}"${s}/>`;
  if (typeof value === 'number') return `<c r="${ref}"${s}><v>${value}</v></c>`;
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${fxEsc(String(value))}</t></is></c>`;
}

export function fxSetCell(xml, ref, value) {
  const m = new RegExp(`<c r="${ref}"(?: [^>]*?)?(?:/>|>[^]*?</c>)`).exec(xml);
  if (!m) throw new Error(`Cell ${ref} is not in the blank`);
  if (/<f[ >]/.test(m[0])) throw new Error(`Cell ${ref} holds a formula`);
  const style = / s="(\d+)"/.exec(m[0])?.[1];
  return xml.slice(0, m.index) + fxCellXml(ref, style, value) + xml.slice(m.index + m[0].length);
}

export async function fillCompSheet(blankBytes, model) {
  const zip = await globalThis.JSZip.loadAsync(blankBytes);
  const names = await readDefinedNames(zip);
  const parts = {};
  for (const [key, value] of Object.entries(model.inputs)) {
    const loc = names[`in_${key}`];
    if (!loc) throw new Error(`Comp sheet blank (${model.kind}) has no cell named in_${key}`);
    if (!parts[loc.sheet]) {
      const path = await fxSheetPath(zip, loc.sheet);
      parts[loc.sheet] = { path, xml: await zip.file(path).async('string') };
    }
    parts[loc.sheet].xml = fxSetCell(parts[loc.sheet].xml, loc.ref, value);
  }
  for (const { path, xml } of Object.values(parts)) zip.file(path, xml);
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

function fxSafe(s) {
  return String(s ?? '').replace(/[/:*?"<>|\\ ]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '') || 'BMP';
}

export function compFileName(model) {
  return `${fxSafe(model.bmpName)}_${KIND_FILE[model.kind]}.xlsx`;
}

export function zipFileName(project = {}) {
  const slug = String(project.number || project.name || 'project').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'project';
  return `${slug}_comp-sheets.zip`;
}

// blanks: { bio, swale, pp, gr, inf } → bytes of each blank.
export async function buildCompZip(models, blanks) {
  const zip = new globalThis.JSZip();
  const used = new Set();
  for (const m of models) {
    if (!blanks[m.kind]) throw new Error(`No ${m.kind} blank loaded`);
    let name = compFileName(m);
    for (let n = 2; used.has(name); n++) name = compFileName(m).replace(/\.xlsx$/, `-${n}.xlsx`);
    used.add(name);
    const blob = await fillCompSheet(blanks[m.kind], m);
    zip.file(name, new Uint8Array(await blob.arrayBuffer()));
  }
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: 'application/zip' });
}
