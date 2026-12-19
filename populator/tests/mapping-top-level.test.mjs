// tests/mapping-top-level.test.mjs
//
// build.js wraps each mapping file in an IIFE and turns `export const target =`
// into its `return`, so any top-level const / let / class declared BELOW
// `target` is never initialized in the built HTML (ReferenceError in the
// browser). Function declarations are hoisted and fine.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'mappings');

test('mappings: no top-level const/let/class after `export const target`', async () => {
  for (const f of (await readdir(dir)).filter(n => n.endsWith('.mjs'))) {
    const src = await readFile(join(dir, f), 'utf8');
    const at = src.search(/^export const target = /m);
    if (at < 0) continue;
    const after = src.slice(at).split(/\r?\n/).slice(1);
    const bad = after.filter(l => /^(export\s+)?(const|let|var|class)\s/.test(l));
    assert.deepEqual(bad, [], `${f}: declared after target, never initialized in the build`);
  }
});

// The IIFE keeps every export keyword except `export const target =`, so any
// other export in a mapping file is a SyntaxError in the built HTML.
test('mappings: a mapping file exports only `target`', async () => {
  for (const f of (await readdir(dir)).filter(n => n.endsWith('.mjs'))) {
    const src = await readFile(join(dir, f), 'utf8');
    if (!/^export const target = /m.test(src)) continue;
    const bad = src.split(/\r?\n/).filter(l => /^\s*export\s/.test(l) && !/^export const target = /.test(l));
    assert.deepEqual(bad, [], `${f}: only target may be exported (build.js wraps it in a function)`);
  }
});
