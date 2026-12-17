#!/usr/bin/env node
// Writes the populator's filled official DOEE/DDOT workbooks for every root
// sample, plus manifest.json, for the real-Excel cross-check
// (populator/tools/cross-check.ps1): DOEE's own formulas, recalculated in
// Excel, must agree with the template's.
//   node populator/tools/export-official.mjs <outDir>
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
for (const sample of ['MinnesotaAve', 'Trail', 'TwoMethods']) {
  const template = join(ROOT, `SW_Required_Provided_DOEE_EISA438_SAMPLE_${sample}.xlsx`);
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
