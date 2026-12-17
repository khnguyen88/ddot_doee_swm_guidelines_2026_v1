// The single-file dist inlines the official blanks as base64 data URLs and
// hands workbooks out as Blob downloads. Inlined Office files carrying VBA are
// what HTML-smuggling detections look for, so no embedded blank may contain a
// VBA project or a macro-enabled MIME type.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const jszipSrc = await readFile(join(root, 'lib', 'jszip.min.js'), 'utf8');
const JSZip = new Function(jszipSrc + '; return JSZip;')();

test('built dist embeds only macro-free blanks', async () => {
  execFileSync(process.execPath, [join(root, 'build.js')], { cwd: root, stdio: 'pipe' });
  const html = await readFile(join(root, 'summary-populator.html'), 'utf8');
  assert.ok(!/data:application\/vnd\.ms-excel\.sheet\.macroEnabled/.test(html),
    'dist inlines a macro-enabled blank');

  const urls = [...html.matchAll(/data:application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet;base64,([A-Za-z0-9+/=]+)/g)];
  assert.equal(urls.length, 5, 'expected 5 inlined blanks');
  for (const [, b64] of urls) {
    const zip = await JSZip.loadAsync(Buffer.from(b64, 'base64'));
    assert.equal(zip.file('xl/vbaProject.bin'), null, 'inlined blank still has a VBA project');
    const ct = await zip.file('[Content_Types].xml').async('string');
    assert.doesNotMatch(ct, /macroEnabled|vbaProject/);
  }
});
