#!/usr/bin/env node
// build.js — produce summary-populator.html (single-file offline dist).
//
// Inlines (in order):
//   • lib/sheetjs-bundle.js       → classic <script> (sets window.XLSX)
//   • lib/jszip.min.js            → classic <script> (sets window.JSZip)
//   • src/styles.css              → <style> block
//   • src/parse.mjs
//     src/xlsx-surgical.mjs
//     src/populate.mjs
//     src/mappings/{bmp-sv,tree-rows,train,fan-out}.mjs  (shared helpers, exports exposed)
//     src/mappings/*.mjs  (each export const target → const target_N)
//     const ALL_MAPPINGS = [target_0..target_4];
//     src/ui.mjs          (its ALL_MAPPINGS line stripped; BUNDLED_BLANK_URLS patched)
//     → single <script type="module">
//   • 5 blank xlsx/xlsm files    → macro-free xlsx base64 data URLs patched into BUNDLED_BLANK_URLS

import { readFile, writeFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));

const SRC = join(__dirname, 'src');
const paths = {
  dev:      join(__dirname, 'summary-populator-dev.html'),
  styles:   join(SRC,  'styles.css'),
  parse:    join(SRC,  'parse.mjs'),
  xlsx:     join(SRC,  'xlsx-surgical.mjs'),
  populate: join(SRC,  'populate.mjs'),
  ui:       join(SRC,  'ui.mjs'),
  // Shared by several mappings (imported, not targets themselves).
  bmpSv:    join(SRC,  'mappings', 'bmp-sv.mjs'),
  treeRows: join(SRC,  'mappings', 'tree-rows.mjs'),
  train:    join(SRC,  'mappings', 'train.mjs'),
  fanOut:   join(SRC,  'mappings', 'fan-out.mjs'),
  mappings: [
    join(SRC, 'mappings', 'general-retention.mjs'),
    join(SRC, 'mappings', 'ddot-mep.mjs'),
    join(SRC, 'mappings', 'swdb-prow.mjs'),
    join(SRC, 'mappings', 'swmp-bmp-calc.mjs'),
    join(SRC, 'mappings', 'rainwater-harvesting.mjs'),
  ],
  sheetjs:  join(__dirname, 'lib',  'sheetjs-bundle.js'),
  jszip:    join(__dirname, 'lib',  'jszip.min.js'),
  blanks: {
    'general-retention':    join(__dirname, 'blanks', 'general-retention.xlsx'),
    'ddot-mep':             join(__dirname, 'blanks', 'ddot-mep.xlsx'),
    'swdb-prow':            join(__dirname, 'blanks', 'swdb-prow.xlsx'),
    'swmp-bmp-calc':        join(__dirname, 'blanks', 'swmp-bmp-calc.xlsm'),
    'rainwater-harvesting': join(__dirname, 'blanks', 'rainwater-harvesting.xlsx'),
  },
  dist:     join(__dirname, 'summary-populator.html'),
};

// Strips relative import/export lines from a concatenated module source.
// The export keyword is stripped from function/const declarations so they
// become top-level names accessible to the combined module scope.
function stripRelativeImports(src) {
  return src
    .replace(/^\s*import[^;]*from\s*['"]\.\/[^'"]+['"];?\s*$/gm, '')
    .replace(/^\s*import[^;]*from\s*['"]\.\.\/[^'"]+['"];?\s*$/gm, '')
    .replace(/^\s*export\s+/gm, '')
    .replace(/^\s*export\s*\{[^}]*\};?\s*$/gm, '');
}

// For mapping files: wrap each file in an IIFE so private helpers (_sdaInt, etc.)
// don't leak into the shared module scope and collide across files.
// Strip import lines, then turn `export const target = ` into the IIFE return value.
function stripMappingFile(src, index) {
  const noImports = src
    .replace(/^\s*import[^;]*from\s*['"]\.\/[^'"]+['"];?\s*$/gm, '')
    .replace(/^\s*import[^;]*from\s*['"]\.\.\/[^'"]+['"];?\s*$/gm, '');
  const withReturn = noImports.replace(/export const target = /, 'return ');
  return `const target_${index} = (() => {\n${withReturn}\n})();`;
}

// Inline each blank as a macro-free .xlsx: round-trip it through the same
// openXlsx/saveXlsx path the app uses, which strips the SWMP-BMP Calc VBA.
// Office files with VBA embedded in an HTML page match HTML-smuggling
// detections in enterprise endpoint protection.
async function toMacroFreeDataUrl(filePath) {
  if (!globalThis.JSZip) {
    const src = await readFile(join(__dirname, 'lib', 'jszip.min.js'), 'utf8');
    globalThis.JSZip = new Function(src + '; return JSZip;')();
  }
  const { openXlsx, saveXlsx } = await import('./src/xlsx-surgical.mjs');
  const blob = await saveXlsx(await openXlsx(await readFile(filePath)));
  const b64 = Buffer.from(await blob.arrayBuffer()).toString('base64');
  return `data:${blob.type};base64,${b64}`;
}

async function main() {
  const [devHtml, stylesCss, parseJs, xlsxJs, populateJs, uiJs, bmpSvJs, treeRowsJs, trainJs, fanOutJs, sheetjs, jszip, ...mappingJs] =
    await Promise.all([
      readFile(paths.dev,      'utf8'),
      readFile(paths.styles,   'utf8'),
      readFile(paths.parse,    'utf8'),
      readFile(paths.xlsx,     'utf8'),
      readFile(paths.populate, 'utf8'),
      readFile(paths.ui,       'utf8'),
      readFile(paths.bmpSv,    'utf8'),
      readFile(paths.treeRows, 'utf8'),
      readFile(paths.train,    'utf8'),
      readFile(paths.fanOut,   'utf8'),
      readFile(paths.sheetjs,  'utf8'),
      readFile(paths.jszip,    'utf8'),
      ...paths.mappings.map(p => readFile(p, 'utf8')),
    ]);

  const MAPPING_NAMES = [
    'general-retention',
    'ddot-mep',
    'swdb-prow',
    'swmp-bmp-calc',
    'rainwater-harvesting',
  ];

  // parse.mjs and xlsx-surgical.mjs both declare colToLetters — strip the duplicate
  // from the xlsx-surgical chunk (after export-stripping) to avoid a SyntaxError.
  function deduplicateColToLetters(strippedSrc) {
    // After stripRelativeImports, "export function colToLetters" → "function colToLetters".
    // Replace the entire function (comment + declaration + body) with a note.
    return strippedSrc.replace(
      /\/\/ A1-ref parse \/ unparse\.\nfunction colToLetters\(col\) \{\n(?:.*\n)*?  return s;\n\}/,
      '// A1-ref parse / unparse (colToLetters re-used from parse.mjs above).',
    );
  }

  // Shared mapping modules are each wrapped in an IIFE so their private
  // helpers stay out of the shared scope; every name they export is exposed,
  // so a mapping that imports a new helper never hits "not defined" in the
  // built single file.
  function sharedModule(name, src) {
    const exports = [...src.matchAll(/^export\s+(?:async\s+)?(?:function\*?|const|let|class)\s+([A-Za-z_$][\w$]*)/gm)]
      .map(m => m[1]);
    if (exports.length === 0) throw new Error(`${name}: no exports found`);
    return `// ─ src/mappings/${name} ─
const { ${exports.join(', ')} } = (() => {
${stripRelativeImports(src)}
return { ${exports.join(', ')} };
})();`;
  }

  // Combined module body: calc engines first, then orchestrator, mappings, ui.
  const combinedModule = [
    '// ─ src/parse.mjs ─',
    stripRelativeImports(parseJs),
    '// ─ src/xlsx-surgical.mjs ─',
    deduplicateColToLetters(stripRelativeImports(xlsxJs)),
    '// ─ src/populate.mjs ─',
    stripRelativeImports(populateJs),
    sharedModule('bmp-sv.mjs', bmpSvJs),
    sharedModule('tree-rows.mjs', treeRowsJs),
    sharedModule('train.mjs', trainJs),   // after tree-rows: imports bmpSuffix
    sharedModule('fan-out.mjs', fanOutJs),
    ...mappingJs.flatMap((m, i) => [
      `// ─ src/mappings/${MAPPING_NAMES[i]}.mjs ─`,
      stripMappingFile(m, i),
    ]),
    `const ALL_MAPPINGS = [target_0, target_1, target_2, target_3, target_4];`,
    '// ─ src/ui.mjs ─',
    // Strip the ALL_MAPPINGS declaration from ui.mjs — it is replaced by the
    // generated line above that references the renamed target_N constants.
    stripRelativeImports(uiJs).replace(/const ALL_MAPPINGS = \[[^\]]+\];?/g, ''),
  ].join('\n\n');

  // Convert blank workbooks to base64 data URLs so fetch(BUNDLED_BLANK_URLS[id])
  // works from file:// without a server.
  const blankEntries = await Promise.all(
    Object.entries(paths.blanks).map(async ([id, filePath]) =>
      [id, await toMacroFreeDataUrl(filePath)]),
  );
  const bundledBlanksJs = `const __BUNDLED_BLANKS = ${JSON.stringify(Object.fromEntries(blankEntries))};`;

  // Patch ui.mjs's BUNDLED_BLANK_URLS object to point at the inlined data URLs.
  const finalModule = combinedModule.replace(
    /const BUNDLED_BLANK_URLS = \{[^}]+\};/,
    `const BUNDLED_BLANK_URLS = __BUNDLED_BLANKS;`,
  );

  let out = devHtml;

  // 1) Inline styles.css.
  out = out.replace(
    /<link[^>]*href=["']\.\/src\/styles\.css["'][^>]*>/,
    `<style>\n${stylesCss}\n</style>`,
  );

  // 2) Inline SheetJS (classic script — sets window.XLSX).
  //    Dollar-sign escaping: String.replace interprets $$ as a literal $ in the
  //    replacement; sheetjs/jszip content may contain $ so we double each one.
  out = out.replace(
    /<script[^>]*src=["']\.\/lib\/sheetjs-bundle\.js["'][^>]*><\/script>/,
    `<script>\n${sheetjs.replace(/\$/g, '$$$$')}\n</script>`,
  );

  // 3) Inline JSZip (classic script — sets window.JSZip).
  out = out.replace(
    /<script[^>]*src=["']\.\/lib\/jszip\.min\.js["'][^>]*><\/script>/,
    `<script>\n${jszip.replace(/\$/g, '$$$$')}\n</script>`,
  );

  // 4) Replace the module <script> tag with the full inlined module.
  //    Prepend the __BUNDLED_BLANKS data URLs so they're defined before ui.mjs code runs.
  out = out.replace(
    /<script[^>]*type=["']module["'][^>]*src=["']\.\/src\/ui\.mjs["'][^>]*><\/script>/,
    `<script type="module">\n${bundledBlanksJs}\n${finalModule.replace(/\$/g, '$$$$')}\n</script>`,
  );

  await writeFile(paths.dist, out);
  const { size } = await stat(paths.dist);
  console.log(`Built ${paths.dist} (${(size / 1024).toFixed(0)} KB)`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
