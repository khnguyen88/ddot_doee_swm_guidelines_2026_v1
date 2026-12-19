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
// Each sample also gets an AWDZ variant (<Name>-AWDZ: PROJECT In AWDZ? = Yes,
// so DOEE 'Site Data' C4 = Yes) covering the WQTv paths (AK, BB, BC). Only
// its General Retention output is written: AWDZ changes nothing else, and
// skipping the per-BMP SWMP-BMP Calc copies keeps the cross-check short.
// An "Edge" variant (populator/tools/edge_variant.py, from TwoMethods) covers
// a CDA-less structural BMP, a CDA-less BMP fed by a treatment train, a tree
// row with its own CDA and the Tidal MS4 2-yr detention waiver.
// A "NewTypesEdge" variant (populator/tools/new_types_edge_variant.py, from
// BmpTypes) covers an irrigated intensive green roof with a drainage layer and
// an entered ŋ2, an infiltration basin deeper than dmax ('3.8' C48 "Out of
// Range"), and a disconnection and a cistern whose Rv exceeds R (T = R).
// Each General Retention manifest entry also carries the apps' JS mirror of
// DOEE's minimum requirements (summary_calculator doeeMinimumRequirements),
// so cross-check.ps1 can check JS = template = DOEE.
import { execFileSync } from 'node:child_process';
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
const appImp = (f) => import(pathToFileURL(join(ROOT, 'summary_calculator', 'src', f)).href);
const { parseWorkbook: appParse } = await appImp('parse.mjs');
const { doeeMinimumRequirements } = await appImp('aggregate.mjs');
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
// PROJECT!B6 = In AWDZ?, B9 = Retention Target (PROJECT_Rainfall_Retention),
// B11 = Trigger Type. The samples are openpyxl output (Relationship attributes
// in Type/Target/Id order, which xlsx-surgical's openXlsx does not read), so
// edit the PROJECT sheet XML directly, keeping each cell's style.
async function projectCopy(src, dest, edits) {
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
  for (const [ref, inner, type] of edits) put(ref, inner, type);
  zip.file(path, xml);
  writeFileSync(dest, await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
}

const variants = [];
for (const name of ['MinnesotaAve', 'Trail', 'TwoMethods', 'BmpTypes']) {
  const src = join(ROOT, `SW_Required_Provided_DOEE_EISA438_SAMPLE_${name}.xlsx`);
  variants.push({ sample: name, template: src });
  const msi = join(out, `SW_Required_Provided_DOEE_EISA438_SAMPLE_${name}-MSI.xlsx`);
  await projectCopy(src, msi, [['B9', '<v>0.8</v>'], ['B11', '<is><t>MSI</t></is>', 'inlineStr']]);
  variants.push({ sample: `${name}-MSI`, template: msi });
  const awdz = join(out, `SW_Required_Provided_DOEE_EISA438_SAMPLE_${name}-AWDZ.xlsx`);
  await projectCopy(src, awdz, [['B6', '<is><t>Yes</t></is>', 'inlineStr']]);
  variants.push({ sample: `${name}-AWDZ`, template: awdz, only: 'general-retention' });
}
const edge = join(out, 'SW_Required_Provided_DOEE_EISA438_SAMPLE_Edge.xlsx');
execFileSync(process.env.PYTHON || 'python',
  [join(POP, 'tools', 'edge_variant.py'), join(ROOT, 'SW_Required_Provided_DOEE_EISA438_SAMPLE_TwoMethods.xlsx'), edge],
  { stdio: 'inherit' });
variants.push({ sample: 'Edge', template: edge, only: 'general-retention' });
const newTypesEdge = join(out, 'SW_Required_Provided_DOEE_EISA438_SAMPLE_NewTypesEdge.xlsx');
execFileSync(process.env.PYTHON || 'python',
  [join(POP, 'tools', 'new_types_edge_variant.py'), join(ROOT, 'SW_Required_Provided_DOEE_EISA438_SAMPLE_BmpTypes.xlsx'), newTypesEdge],
  { stdio: 'inherit' });
// Every target: the SWMP-BMP Calc ('3.8' C48, '3.2' C32-C35) and the RWH
// calculator carry the edge cases as much as General Retention does.
variants.push({ sample: 'NewTypesEdge', template: newTypesEdge });
for (const { sample, template, only } of variants) {
  const wb = XLSX.read(new Uint8Array(readFileSync(template)), { type: 'array' });
  const parsed = parseWorkbook(wb);
  const { outputs } = await populateAll(wb, { mappings, blanks });
  const a = appParse(wb);
  const mr = doeeMinimumRequirements(a.project, a.sdas, a.bmps, a.cdas, a.params);
  const js = {
    sdas: mr.sdas.map(s => ({ sdaId: s.sdaId, AL: s.vehVolCf, AK: s.wqtvCf, AS: s.retainedCf, AT: s.treatedCf,
      AX: s.halfRetained, AY: s.vehAddressed, AZ: s.treatmentRequired, BA: s.treat50Cf,
      BB: s.wqtvMet, BC: s.wqtvRemainingCf, BD: s.met })),
    bmps: mr.bmps.map(b => ({ name: b.name, O: b.minVehVolCf, T: b.retainedCf, V: b.treatmentCf,
      W: b.totalCf, Y: b.vehAddressed })),
  };
  for (const o of outputs) {
    if (only && o.targetId !== only) continue;
    const file = `${sample}__${o.filename}`;
    writeFileSync(join(out, file), Buffer.from(await o.blob.arrayBuffer()));
    // Fan-out outputs (SWMP-BMP Calc, RWH calculator) name their BMP.
    const bmp = o.bmpName !== undefined ? parsed.bmps.find(b => b.name === o.bmpName) : null;
    manifest.push({ sample, template, file, target: o.targetId,
      bmp: bmp ? { name: bmp.name, type: bmp.type, subType: bmp.subType ?? null,
                   swaleMethod: bmp.swale?.method ?? null } : null,
      js: o.targetId === 'general-retention' ? js : undefined });
  }
}
writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest, null, 1));
console.log(`Wrote ${manifest.length} workbooks + manifest.json to ${out}`);
