#!/usr/bin/env node
// Writes the populator's filled official DOEE/DDOT workbooks for every root
// sample, plus manifest.json, for the real-Excel cross-check
// (populator/tools/cross-check.ps1): DOEE's own formulas, recalculated in
// Excel, must agree with the template's.
//   node populator/tools/export-official.mjs <outDir>
// Each sample is exported twice: as committed, and as an MSI variant
// (<Name>-MSI: a copy of the sample with PROJECT Trigger Type = MSI and
// Retention Target = 0.8″, written to <outDir>) so the Major Substantial
// Improvement routing (DOEE K–N / Z–AD, 'Site Data' U19) is checked too.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const POP = join(ROOT, 'populator');
const lib = (f) => readFileSync(join(POP, 'lib', f), 'utf8');
globalThis.JSZip = new Function(lib('jszip.min.js') + '; return JSZip;')();
const XLSX = new Function(lib('sheetjs-bundle.js') + '; return XLSX;')();
const imp = (...p) => import(pathToFileURL(join(POP, 'src', ...p)).href);

const { populateAll } = await imp('populate.mjs');
const { parseWorkbook } = await imp('parse.mjs');
const IDS = ['general-retention', 'ddot-mep', 'swdb-prow', 'swmp-bmp-calc', 'rainwater-harvesting'];
const mappings = [];
const blanks = {};
for (const id of IDS) {
  mappings.push((await imp('mappings', `${id}.mjs`)).target);
  blanks[id] = readFileSync(join(POP, 'blanks', `${id}${id === 'swmp-bmp-calc' ? '.xlsm' : '.xlsx'}`));
}

const out = resolve(process.argv[2] || 'official-cross-check');
mkdirSync(out, { recursive: true });
const manifest = [];
// PROJECT!B9 = Retention Target (PROJECT_Rainfall_Retention), B11 = Trigger Type.
// The samples are openpyxl output (Relationship attributes in Type/Target/Id
// order, which xlsx-surgical's openXlsx does not read), so edit the PROJECT
// sheet XML directly, keeping each cell's style.
async function msiCopy(src, dest) {
  const zip = await JSZip.loadAsync(readFileSync(src));
  const wbXml = await zip.file('xl/workbook.xml').async('string');
  const rels = await zip.file('xl/_rels/workbook.xml.rels').async('string');
  const rid = /<sheet\b[^>]*name="PROJECT"[^>]*r:id="([^"]+)"/.exec(wbXml)[1];
  const rel = [...rels.matchAll(/<Relationship\b[^>]*>/g)].map(m => m[0])
    .find(r => r.includes(`Id="${rid}"`));
  const path = 'xl/' + /Target="([^"]+)"/.exec(rel)[1].replace(/^\/?(xl\/)?/, '');
  let xml = await zip.file(path).async('string');
  const put = (ref, inner, type) => {
    const re = new RegExp(`<c r="${ref}"([^>]*?)(/>|>[\\s\\S]*?</c>)`);
    const m = re.exec(xml);
    if (!m) throw new Error(`PROJECT!${ref} not found in ${src}`);
    const style = /\bs="\d+"/.exec(m[1])?.[0] ?? '';
    xml = xml.replace(re, `<c r="${ref}" ${style}${type ? ` t="${type}"` : ''}>${inner}</c>`);
  };
  put('B9', '<v>0.8</v>');
  put('B11', '<is><t>MSI</t></is>', 'inlineStr');
  zip.file(path, xml);
  writeFileSync(dest, await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
}

const variants = [];
for (const name of ['MinnesotaAve', 'Trail', 'TwoMethods']) {
  const src = join(ROOT, `SW_Required_Provided_DOEE_EISA438_SAMPLE_${name}.xlsx`);
  variants.push({ sample: name, template: src });
  const msi = join(out, `SW_Required_Provided_DOEE_EISA438_SAMPLE_${name}-MSI.xlsx`);
  await msiCopy(src, msi);
  variants.push({ sample: `${name}-MSI`, template: msi });
}
for (const { sample, template } of variants) {
  const wb = XLSX.read(new Uint8Array(readFileSync(template)), { type: 'array' });
  const parsed = parseWorkbook(wb);
  const { outputs } = await populateAll(wb, { mappings, blanks });
  for (const o of outputs) {
    const file = `${sample}__${o.filename}`;
    writeFileSync(join(out, file), Buffer.from(await o.blob.arrayBuffer()));
    const bmp = o.targetId === 'swmp-bmp-calc'
      ? parsed.bmps.find(b => o.filename.endsWith(` - ${String(b.name).replace(/[\/\\:*?"<>|]/g, '_')}.xlsx`))
      : null;
    manifest.push({ sample, template, file, target: o.targetId,
      bmp: bmp ? { name: bmp.name, type: bmp.type, subType: bmp.subType ?? null,
                   swaleMethod: bmp.swale?.method ?? null } : null });
  }
}
writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest, null, 1));
console.log(`Wrote ${manifest.length} workbooks + manifest.json to ${out}`);
