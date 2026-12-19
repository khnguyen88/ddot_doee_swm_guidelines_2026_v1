// Every workbook the populator emits must be macro-free so enterprise
// endpoint protection (Microsoft Defender for Endpoint / ASR rules, mail
// gateways, Office "block macros from the internet") does not quarantine or
// block it. The official SWMP-BMP Calc blank ships a VBA project whose only
// code is "Clear Data" buttons; the populator drops it and emits .xlsx.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const jszipSrc = await readFile(join(__dirname, '..', 'lib', 'jszip.min.js'), 'utf8');
globalThis.JSZip = new Function(jszipSrc + '; return JSZip;')();
const sheetjsSrc = await readFile(join(__dirname, '..', 'lib', 'sheetjs-bundle.js'), 'utf8');
const XLSX = new Function(sheetjsSrc + '; return XLSX;')();

const { populateAll } = await import('../src/populate.mjs');
const { openXlsx, saveXlsx, setCell, readCell } = await import('../src/xlsx-surgical.mjs');

const { target: generalRetention } = await import('../src/mappings/general-retention.mjs');
const { target: ddotMep }          = await import('../src/mappings/ddot-mep.mjs');
const { target: swdbProw }         = await import('../src/mappings/swdb-prow.mjs');
const { target: swmpBmpCalc }      = await import('../src/mappings/swmp-bmp-calc.mjs');
const { target: rwh }              = await import('../src/mappings/rainwater-harvesting.mjs');
const ALL_MAPPINGS = [generalRetention, ddotMep, swdbProw, swmpBmpCalc, rwh];

const blankPath = (name) => join(__dirname, '..', 'blanks', name);
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

// Returns a list of problems that would get a workbook flagged as active content.
async function macroFindings(bytes) {
  const zip = await globalThis.JSZip.loadAsync(bytes);
  const names = Object.keys(zip.files);
  const problems = [];
  for (const n of names) {
    if (/vbaProject|vbaData|vbaProjectSignature|customUI|activeX|macrosheets|dialogsheets|externalLinks|connections\.xml/i.test(n)) {
      problems.push(`part ${n}`);
    }
  }
  const ct = await zip.file('[Content_Types].xml').async('string');
  if (/macroEnabled|vbaProject|ms-office\.activeX/i.test(ct)) problems.push('macro content type');
  const rels = await zip.file('xl/_rels/workbook.xml.rels').async('string');
  if (/vbaProject/i.test(rels)) problems.push('vbaProject relationship');
  for (const n of names.filter(n => /^xl\/(drawings|worksheets)\/.*\.(xml|vml)$/.test(n))) {
    const xml = await zip.file(n).async('string');
    if (/\bmacro="[^"]+"/.test(xml)) problems.push(`button macro binding in ${n}`);
    if (/<x:FmlaMacro>/i.test(xml)) problems.push(`form-control macro in ${n}`);
  }
  return problems;
}

test('saveXlsx strips the VBA project from the SWMP-BMP Calc blank', async () => {
  const xlsx = await openXlsx(await readFile(blankPath('swmp-bmp-calc.xlsm')));
  setCell(xlsx, '3.6 Bioretention', 'C8', 100);
  const out = await saveXlsx(xlsx);
  assert.equal(out.type, XLSX_MIME);
  const bytes = Buffer.from(await out.arrayBuffer());
  assert.deepEqual(await macroFindings(bytes), []);
  // Cells, formulas and sheets are untouched.
  const back = await openXlsx(bytes);
  assert.equal(readCell(back, '3.6 Bioretention', 'C8'), 100);
});

test('every populator output is a macro-free .xlsx', async () => {
  const fixture = await readFile(join(__dirname, '..', '..', 'SW_Required_Provided_DOEE_EISA438_SAMPLE_MinnesotaAve.xlsx'));
  const wb = XLSX.read(new Uint8Array(fixture), { type: 'array' });
  const blanks = {
    'general-retention':    await readFile(blankPath('general-retention.xlsx')),
    'ddot-mep':             await readFile(blankPath('ddot-mep.xlsx')),
    'swdb-prow':            await readFile(blankPath('swdb-prow.xlsx')),
    'swmp-bmp-calc':        await readFile(blankPath('swmp-bmp-calc.xlsm')),
    'rainwater-harvesting': await readFile(blankPath('rainwater-harvesting.xlsx')),
  };
  const { outputs } = await populateAll(wb, { mappings: ALL_MAPPINGS, blanks });
  assert.ok(outputs.length > 0);
  for (const o of outputs) {
    assert.match(o.filename, /\.xlsx$/, `${o.filename} should be .xlsx`);
    assert.equal(o.blob.type, XLSX_MIME, `${o.filename} MIME`);
    const findings = await macroFindings(Buffer.from(await o.blob.arrayBuffer()));
    assert.deepEqual(findings, [], `${o.filename}: ${findings.join('; ')}`);
  }
});

test('every mapping advertises an .xlsx filename', () => {
  for (const m of ALL_MAPPINGS) assert.match(m.filename, /\.xlsx$/, m.id);
});

// ---- No .xlsm output, ever ----
// The official SWMP-BMP Calc blank is an .xlsm, but every generated file is a
// macro-free .xlsx. To work in DOEE's .xlsm, copy the values into it by hand.

test('saveXlsx only writes .xlsx: format "xlsm" is rejected', async () => {
  const xlsx = await openXlsx(await readFile(blankPath('swmp-bmp-calc.xlsm')));
  await assert.rejects(() => saveXlsx(xlsx, { format: 'xlsm' }), /format/);
  await assert.rejects(() => saveXlsx(xlsx, { format: 'xls' }), /format/);
});

test('no mapping offers an .xlsm copy', () => {
  for (const m of ALL_MAPPINGS) assert.equal(m.xlsmCopy, undefined, m.id);
});

test('options.xlsm is ignored: populateAll never emits an .xlsm', async () => {
  const fixture = await readFile(join(__dirname, '..', '..', 'SW_Required_Provided_DOEE_EISA438_SAMPLE_MinnesotaAve.xlsx'));
  const wb = XLSX.read(new Uint8Array(fixture), { type: 'array' });
  const blanks = {
    'general-retention':    await readFile(blankPath('general-retention.xlsx')),
    'ddot-mep':             await readFile(blankPath('ddot-mep.xlsx')),
    'swdb-prow':            await readFile(blankPath('swdb-prow.xlsx')),
    'swmp-bmp-calc':        await readFile(blankPath('swmp-bmp-calc.xlsm')),
    'rainwater-harvesting': await readFile(blankPath('rainwater-harvesting.xlsx')),
  };
  const off = await populateAll(wb, { mappings: ALL_MAPPINGS, blanks });
  const on = await populateAll(wb, { mappings: ALL_MAPPINGS, blanks, options: { xlsm: true } });
  assert.deepEqual(on.outputs.map(o => o.filename), off.outputs.map(o => o.filename));
  for (const o of on.outputs) {
    assert.match(o.filename, /\.xlsx$/, o.filename);
    assert.equal(o.blob.type, XLSX_MIME, o.filename);
  }
});

test('populateAll output objects carry no copy flag', async () => {
  const fixture = await readFile(join(__dirname, '..', '..', 'SW_Required_Provided_DOEE_EISA438_SAMPLE_TwoMethods.xlsx'));
  const wb = XLSX.read(new Uint8Array(fixture), { type: 'array', sheetStubs: true });
  const { outputs } = await populateAll(wb, {
    mappings: [swmpBmpCalc],
    blanks: { 'swmp-bmp-calc': await readFile(blankPath('swmp-bmp-calc.xlsm')) },
  });
  assert.ok(outputs.length > 0);
  assert.ok(outputs.some(o => o.warnings?.length > 0), 'fixture should produce a warning');
  for (const o of outputs) assert.match(o.filename, /\.xlsx$/, o.filename);
});
