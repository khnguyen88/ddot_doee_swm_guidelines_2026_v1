import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ROOT, XLSX, JSZip, SAMPLES, loadParsed } from './helpers.mjs';
import { buildCompModels } from '../src/comp-model.mjs';
import { KIND_FILE } from '../src/comp-util.mjs';
import { fillCompSheet, compFileName, buildCompZip, zipFileName, readDefinedNames, fxSetCell } from '../src/fill-xlsx.mjs';

const blanks = Object.fromEntries(['bio', 'swale', 'pp', 'gr', 'inf'].map(k =>
  [k, new Uint8Array(readFileSync(resolve(ROOT, 'comp_sheets', 'blanks', `comp-${KIND_FILE[k]}.xlsx`)))]));
const two = loadParsed(SAMPLES.two);
const { models } = buildCompModels(two);
const swAct = models.find(m => m.bmpName === 'BMP-04-SW-ACT');
const bytesOf = async (blob) => new Uint8Array(await blob.arrayBuffer());
const sheetOf = (bytes) => XLSX.read(bytes, { type: 'array', cellFormula: true, sheetStubs: true }).Sheets['Comp Sheet'];

test('readDefinedNames: maps in_/cs_/ck_ names to sheet + cell', async () => {
  const names = await readDefinedNames(await JSZip.loadAsync(blanks.swale));
  assert.deepEqual(names.in_bmpId, { sheet: 'Comp Sheet', ref: 'B3' });
  assert.ok(names.cs_wedge.ref.startsWith('B'));
  assert.ok(names.ck_av.ref.startsWith('E'));
});

test('fxSetCell: keeps the style, writes numbers / inline text / blanks, refuses formulas', () => {
  const xml = '<row r="3"><c r="B3" s="5" t="n"></c><c r="B30" s="5"/><c r="C3"><f>1+1</f><v></v></c></row>';
  assert.equal(fxSetCell(xml, 'B3', 80), '<row r="3"><c r="B3" s="5"><v>80</v></c><c r="B30" s="5"/><c r="C3"><f>1+1</f><v></v></c></row>');
  assert.match(fxSetCell(xml, 'B30', 'A<B'), /<c r="B30" s="5" t="inlineStr"><is><t xml:space="preserve">A&lt;B<\/t><\/is><\/c>/);
  assert.match(fxSetCell(xml, 'B3', null), /<c r="B3" s="5"\/>/);
  assert.throws(() => fxSetCell(xml, 'C3', 1), /formula/);
  assert.throws(() => fxSetCell(xml, 'Z9', 1), /not in the blank/);
});

test('fillCompSheet: writes every input by name and keeps the formulas', async () => {
  const out = await bytesOf(await fillCompSheet(blanks.swale, swAct));
  const names = await readDefinedNames(await JSZip.loadAsync(out));
  const ws = sheetOf(out);
  assert.equal(ws[names.in_bmpId.ref].v, 'BMP-04-SW-ACT');
  assert.equal(ws[names.in_method.ref].v, 'Actual');
  assert.equal(ws[names.in_length.ref].v, 80);
  assert.equal(ws[names.in_qUpstream.ref].v, swAct.inputs.qUpstream);
  assert.match(ws[names.cs_sv.ref].f, /cs_svMedia/);
  assert.match(ws[names.ck_av.ref].f, /cs_av/);
});

test('fillCompSheet: a model key with no blank cell throws', async () => {
  const bad = { ...swAct, inputs: { ...swAct.inputs, notACell: 1 } };
  await assert.rejects(() => fillCompSheet(blanks.swale, bad), /in_notACell/);
});

test('compFileName / zipFileName', () => {
  assert.equal(compFileName(swAct), 'BMP-04-SW-ACT_dry-swale.xlsx');
  assert.equal(compFileName({ ...swAct, bmpName: 'A/B: c' }), 'A-B-c_dry-swale.xlsx');
  assert.equal(zipFileName(two.project), 'dta-tm01_comp-sheets.zip');
});

test('buildCompZip: one filled workbook per model, unique names', async () => {
  const zip = await JSZip.loadAsync(await bytesOf(await buildCompZip(models, blanks)));
  assert.deepEqual(Object.keys(zip.files).sort(), [
    'BMP-01-BIO-A_bioretention.xlsx', 'BMP-02-BIO-B_bioretention.xlsx',
    'BMP-03-SW-DOEE_dry-swale.xlsx', 'BMP-04-SW-ACT_dry-swale.xlsx',
  ]);
  const dup = await JSZip.loadAsync(await bytesOf(await buildCompZip([swAct, swAct], blanks)));
  assert.deepEqual(Object.keys(dup.files).sort(), ['BMP-04-SW-ACT_dry-swale-2.xlsx', 'BMP-04-SW-ACT_dry-swale.xlsx']);
});

test('fillCompSheet: a BMP with no CDA leaves the detention inputs blank and its verdicts guarded', async () => {
  const p = loadParsed(SAMPLES.two);
  p.bmps.find(b => b.name === 'BMP-01-BIO-A').cdaId = null;
  const m = buildCompModels(p).models.find(x => x.bmpName === 'BMP-01-BIO-A');
  assert.equal(m.inputs.cnPre, undefined);
  const out = await bytesOf(await fillCompSheet(blanks.bio, m));
  const names = await readDefinedNames(await JSZip.loadAsync(out));
  const ws = sheetOf(out);
  for (const k of ['cnPre', 'cnPost', 'daDet', 'svCda', 'ms4']) {
    assert.ok(ws[names[`in_${k}`].ref]?.v == null || ws[names[`in_${k}`].ref].v === '', `in_${k} blank`);
  }
  // "—" > 70 is TRUE in Excel: each verdict must test ISNUMBER before comparing.
  // (in_ms4 is blank too, so the Tidal MS4 waiver does not turn "—" into "No".)
  assert.match(ws[names.cs_det2.ref].f, /^IFERROR\(IF\(in_ms4="Tidal MS4","No",IF\(ISNUMBER\(cs_cn2Adj\),IF\(cs_cn2Adj>70,"Yes","No"\),"—"\)\)/);
  assert.match(ws[names.cs_det15.ref].f, /^IFERROR\(IF\(AND\(ISNUMBER\(cs_cn15Adj\),ISNUMBER\(in_cnPre\)\)/);
});

test('fillCompSheet: a Green Roof model fills the green roof blank', async () => {
  const bt = loadParsed('SW_Required_Provided_DOEE_EISA438_SAMPLE_BmpTypes.xlsx');
  const m = buildCompModels(bt).models.find(x => x.bmpName === 'BMP-10-GR-IRR');
  assert.equal(compFileName(m), 'BMP-10-GR-IRR_green-roof.xlsx');
  const out = await bytesOf(await fillCompSheet(blanks.gr, m));
  const names = await readDefinedNames(await JSZip.loadAsync(out));
  const ws = sheetOf(out);
  assert.equal(ws[names.in_sa.ref].v, 2500);
  assert.equal(ws[names.in_subType.ref].v, 'Intensive Irrigated');
  assert.match(ws[names.cs_sv.ref].f, /in_sa/);
  const zip = await JSZip.loadAsync(await bytesOf(await buildCompZip([m], blanks)));
  assert.deepEqual(Object.keys(zip.files), ['BMP-10-GR-IRR_green-roof.xlsx']);
});

test('fillCompSheet: an Infiltration model fills the infiltration blank', async () => {
  const bt = loadParsed('SW_Required_Provided_DOEE_EISA438_SAMPLE_BmpTypes.xlsx');
  const m = buildCompModels(bt).models.find(x => x.bmpName === 'BMP-11-INF-TR');
  assert.equal(compFileName(m), 'BMP-11-INF-TR_infiltration.xlsx');
  const out = await bytesOf(await fillCompSheet(blanks.inf, m));
  const names = await readDefinedNames(await JSZip.loadAsync(out));
  const ws = sheetOf(out);
  assert.equal(ws[names.in_sa.ref].v, 600);
  assert.equal(ws[names.in_subType.ref].v, 'Trench');
  assert.match(ws[names.cs_dmax.ref].f, /in_ksat/);
});
