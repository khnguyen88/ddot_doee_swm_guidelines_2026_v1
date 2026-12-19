import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ROOT } from './helpers.mjs';

test('build: single offline file with libs, modules and every blank inlined', () => {
  execFileSync(process.execPath, [resolve(ROOT, 'comp_sheets', 'build.js')], { stdio: 'pipe' });
  const html = readFileSync(resolve(ROOT, 'comp_sheets', 'comp-sheets.html'), 'utf8');
  assert.ok(!/src="\.\/|href="\.\/|from '\.\.?\//.test(html), 'no relative src/href/import left');
  assert.match(html, /globalThis\.COMP_BLANKS_B64 = \{"bio":"UEsD/);
  for (const k of ['"swale":"UEsD', '"pp":"UEsD', '"gr":"UEsD', '"inf":"UEsD']) assert.ok(html.includes(k), k);
  for (const fn of ['parseWorkbook', 'buildCompModels', 'renderCompPackage', 'buildCompZip']) {
    assert.ok(html.includes(fn), fn);
  }
});
