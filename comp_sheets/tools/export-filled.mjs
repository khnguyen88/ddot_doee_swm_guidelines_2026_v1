#!/usr/bin/env node
// Writes the filled comp-sheet workbooks of every sample to an output folder
// plus expected.json ({ file: { cs_/ck_ name: model value, av: avResult } })
// for the real-Excel recalculation check (node cannot evaluate formulas).
//   node comp_sheets/tools/export-filled.mjs <outDir>
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseWorkbook } from '../src/parse.mjs';
import { buildCompModels } from '../src/comp-model.mjs';
import { fillCompSheet, compFileName } from '../src/fill-xlsx.mjs';
import { KIND_FILE } from '../src/comp-util.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const lib = (f) => readFileSync(join(ROOT, 'populator', 'lib', f), 'utf8');
const XLSX = new Function(lib('sheetjs-bundle.js') + '; return XLSX;')();
globalThis.JSZip = new Function(lib('jszip.min.js') + '; return JSZip;')();

const out = resolve(process.argv[2] || 'comp-sheets-excel-check');
mkdirSync(out, { recursive: true });
const SAMPLES = ['MinnesotaAve', 'Trail', 'TwoMethods'];
const expected = {};
for (const s of SAMPLES) {
  const buf = readFileSync(join(ROOT, `SW_Required_Provided_DOEE_EISA438_SAMPLE_${s}.xlsx`));
  const { models } = buildCompModels(parseWorkbook(XLSX.read(buf, { type: 'buffer', sheetStubs: true })));
  for (const m of models) {
    const blank = readFileSync(join(ROOT, 'comp_sheets', 'blanks', `comp-${KIND_FILE[m.kind]}.xlsx`));
    const file = `${s}__${compFileName(m)}`;
    writeFileSync(join(out, file), new Uint8Array(await (await fillCompSheet(blank, m)).arrayBuffer()));
    const exp = { sample: s, bmp: m.bmpName, av: m.avResult };
    for (const l of m.sections.flatMap(x => x.lines)) {
      if (l.cell === 'cs') exp[`cs_${l.key}`] = l.value;
      if (l.check) exp[`ck_${l.key}`] = l.check;
    }
    expected[file] = exp;
  }
}
writeFileSync(join(out, 'expected.json'), JSON.stringify(expected, null, 1));
console.log(`Wrote ${Object.keys(expected).length} filled workbooks + expected.json to ${out}`);
