#!/usr/bin/env node
// build.js — produce comp-sheets.html (single-file offline dist).
// Inlines populator/lib SheetJS + JSZip, src/styles.css, every module (each
// wrapped in an IIFE exposing only its exports), and the Excel blanks
// as base64 in globalThis.COMP_BLANKS_B64.
import { readFile, writeFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SRC = join(__dirname, 'src');
const LIB = join(__dirname, '..', 'populator', 'lib');
const MODULES = ['calc', 'aggregate', 'parse', 'comp-util', 'comp-givens', 'comp-retention',
  'comp-checks', 'comp-detention', 'comp-eisa', 'comp-model', 'render-print', 'fill-xlsx'];
const BLANKS = { bio: 'comp-bioretention.xlsx', swale: 'comp-dry-swale.xlsx', pp: 'comp-permeable-pavement.xlsx',
  gr: 'comp-green-roof.xlsx', inf: 'comp-infiltration.xlsx' };

function stripImports(src) {
  return src.replace(/^\s*import[^;]*from\s*['"]\.\.?\/[^'"]+['"];?\s*$/gm, '');
}

function wrapModule(name, src) {
  const exports = [...src.matchAll(/^export\s+(?:async\s+)?(?:function\*?|const|let|class)\s+([A-Za-z_$][\w$]*)/gm)]
    .map(m => m[1]);
  if (!exports.length) throw new Error(`${name}: no exports found`);
  const body = stripImports(src).replace(/^export\s+/gm, '');
  return `// ─ src/${name}.mjs ─\nconst { ${exports.join(', ')} } = (() => {\n${body}\nreturn { ${exports.join(', ')} };\n})();`;
}

async function main() {
  for (const f of Object.values(BLANKS)) {
    if (!existsSync(join(__dirname, 'blanks', f))) {
      throw new Error(`Missing blanks/${f}; run python -m workbook.comp_sheets`);
    }
  }
  const [dev, css, sheetjs, jszip, ui, ...mods] = await Promise.all([
    readFile(join(__dirname, 'comp-sheets-dev.html'), 'utf8'),
    readFile(join(SRC, 'styles.css'), 'utf8'),
    readFile(join(LIB, 'sheetjs-bundle.js'), 'utf8'),
    readFile(join(LIB, 'jszip.min.js'), 'utf8'),
    readFile(join(SRC, 'ui.mjs'), 'utf8'),
    ...MODULES.map(m => readFile(join(SRC, `${m}.mjs`), 'utf8')),
  ]);
  const blanks = {};
  for (const [k, f] of Object.entries(BLANKS)) {
    blanks[k] = (await readFile(join(__dirname, 'blanks', f))).toString('base64');
  }
  const moduleJs = [
    `globalThis.COMP_BLANKS_B64 = ${JSON.stringify(blanks)};`,
    ...mods.map((src, i) => wrapModule(MODULES[i], src)),
    '// ─ src/ui.mjs ─',
    stripImports(ui),
  ].join('\n\n');
  const lit = (s) => s.replace(/\$/g, '$$$$');   // String.replace: $$ → literal $
  let out = dev
    .replace(/<link[^>]*href=["']\.\/src\/styles\.css["'][^>]*>/, `<style>\n${lit(css)}\n</style>`)
    .replace(/<script[^>]*src=["']\.\/lib\/sheetjs-bundle\.js["'][^>]*><\/script>/, `<script>\n${lit(sheetjs)}\n</script>`)
    .replace(/<script[^>]*src=["']\.\/lib\/jszip\.min\.js["'][^>]*><\/script>/, `<script>\n${lit(jszip)}\n</script>`)
    .replace(/<script[^>]*type=["']module["'][^>]*src=["']\.\/src\/ui\.mjs["'][^>]*><\/script>/,
      `<script type="module">\n${lit(moduleJs)}\n</script>`);
  if (/src=["']\.\/|href=["']\.\//.test(out)) throw new Error('build: a relative src/href was not inlined');
  const dist = join(__dirname, 'comp-sheets.html');
  await writeFile(dist, out);
  const { size } = await stat(dist);
  console.log(`Built ${dist} (${(size / 1024).toFixed(0)} KB)`);
}

main().catch(err => { console.error(err); process.exit(1); });
