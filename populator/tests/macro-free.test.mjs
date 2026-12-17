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

// ---- Optional .xlsm copy of the SWMP-BMP Calc outputs ----
// The official SWMP-BMP Calc is an .xlsm; some reviewers may want that
// extension back. The .xlsm copy is still macro-free (no VBA project, no
// macro bindings) — only the package type differs.
const XLSM_MIME = 'application/vnd.ms-excel.sheet.macroEnabled.12';
const XLSM_MAIN = 'application/vnd.ms-excel.sheet.macroEnabled.main+xml';
const XLSX_MAIN = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml';

// Same as macroFindings, but the macro-enabled *workbook* content type is the
// one thing an .xlsm is allowed (and required) to carry.
async function xlsmMacroFindings(bytes) {
  const zip = await globalThis.JSZip.loadAsync(bytes);
  const ct = await zip.file('[Content_Types].xml').async('string');
  const problems = [];
  const wbOverride = /<Override[^>]*PartName="\/xl\/workbook\.xml"[^>]*>/.exec(ct)?.[0] ?? '';
  if (!wbOverride.includes(`ContentType="${XLSM_MAIN}"`)) {
    problems.push('workbook part is not macroEnabled.main+xml');
  }
  const stripped = ct.replace(XLSM_MAIN, XLSX_MAIN);
  zip.file('[Content_Types].xml', stripped);
  const reBytes = await zip.generateAsync({ type: 'uint8array' });
  return [...problems, ...(await macroFindings(reBytes))];
}

async function sheetParts(bytes) {
  const zip = await globalThis.JSZip.loadAsync(bytes);
  const out = {};
  for (const n of Object.keys(zip.files).filter(n => /^xl\/(worksheets\/[^/]+\.xml|sharedStrings\.xml|workbook\.xml)$/.test(n)).sort()) {
    out[n] = await zip.file(n).async('string');
  }
  return out;
}

test('saveXlsx({format:"xlsm"}) writes a macro-free .xlsm package', async () => {
  const xlsx = await openXlsx(await readFile(blankPath('swmp-bmp-calc.xlsm')));
  setCell(xlsx, '3.6 Bioretention', 'C8', 100);
  const asXlsm = await saveXlsx(xlsx, { format: 'xlsm' });
  assert.equal(asXlsm.type, XLSM_MIME.toLowerCase()); // Blob lowercases its type
  const xlsmBytes = Buffer.from(await asXlsm.arrayBuffer());
  assert.deepEqual(await xlsmMacroFindings(xlsmBytes), []);
  // Saving the same workbook again as .xlsx gives the plain package type back,
  // with identical sheet XML.
  const asXlsx = await saveXlsx(xlsx);
  assert.equal(asXlsx.type, XLSX_MIME);
  const xlsxBytes = Buffer.from(await asXlsx.arrayBuffer());
  assert.deepEqual(await macroFindings(xlsxBytes), []);
  assert.deepEqual(await sheetParts(xlsmBytes), await sheetParts(xlsxBytes));
  assert.equal(readCell(await openXlsx(xlsmBytes), '3.6 Bioretention', 'C8'), 100);
});

test('saveXlsx({format:"xlsm"}) is deterministic', async () => {
  const save = async () => {
    const x = await openXlsx(await readFile(blankPath('swmp-bmp-calc.xlsm')));
    setCell(x, '3.6 Bioretention', 'C8', 100);
    return Buffer.from(await (await saveXlsx(x, { format: 'xlsm' })).arrayBuffer());
  };
  assert.ok((await save()).equals(await save()));
});

test('saveXlsx rejects an unknown format', async () => {
  const xlsx = await openXlsx(await readFile(blankPath('swmp-bmp-calc.xlsm')));
  await assert.rejects(() => saveXlsx(xlsx, { format: 'xls' }), /format/);
});

test('options.xlsm adds a macro-free .xlsm copy of each SWMP-BMP Calc output only', async () => {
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
  assert.ok(off.outputs.every(o => o.filename.endsWith('.xlsx')), 'default must be .xlsx only');

  const on = await populateAll(wb, { mappings: ALL_MAPPINGS, blanks, options: { xlsm: true } });
  const xlsmOuts = on.outputs.filter(o => o.filename.endsWith('.xlsm'));
  const swmpXlsx = on.outputs.filter(o => o.targetId === 'swmp-bmp-calc' && o.filename.endsWith('.xlsx'));
  assert.ok(swmpXlsx.length > 0);
  assert.equal(xlsmOuts.length, swmpXlsx.length);
  assert.equal(on.outputs.length, off.outputs.length + xlsmOuts.length);
  for (const x of xlsmOuts) {
    assert.equal(x.targetId, 'swmp-bmp-calc');
    assert.equal(x.blob.type, XLSM_MIME.toLowerCase());
    const twin = swmpXlsx.find(o => o.filename === x.filename.replace(/\.xlsm$/, '.xlsx'));
    assert.ok(twin, `${x.filename} has no .xlsx twin`);
    // Listed right after its .xlsx twin.
    assert.equal(on.outputs.indexOf(x), on.outputs.indexOf(twin) + 1);
    const xb = Buffer.from(await x.blob.arrayBuffer());
    const findings = await xlsmMacroFindings(xb);
    assert.deepEqual(findings, [], `${x.filename}: ${findings.join('; ')}`);
    assert.deepEqual(await sheetParts(xb), await sheetParts(Buffer.from(await twin.blob.arrayBuffer())));
  }
  for (const o of on.outputs.filter(o => o.filename.endsWith('.xlsx'))) {
    assert.equal(o.blob.type, XLSX_MIME);
    assert.deepEqual(await macroFindings(Buffer.from(await o.blob.arrayBuffer())), [], o.filename);
  }
});

test('only the SWMP-BMP Calc mapping offers an .xlsm copy', () => {
  for (const m of ALL_MAPPINGS) assert.equal(!!m.xlsmCopy, m.id === 'swmp-bmp-calc', m.id);
});

// Load the SWMP blank and rewrite its workbook Override before saving, to
// mimic a user-uploaded override blank with an unusual [Content_Types].xml.
async function blankWithContentTypes(edit) {
  const xlsx = await openXlsx(await readFile(blankPath('swmp-bmp-calc.xlsm')));
  const ct = await xlsx.zip.file('[Content_Types].xml').async('string');
  const out = edit(ct);
  assert.notEqual(out, ct, 'fixture edit did not change [Content_Types].xml');
  xlsx.zip.file('[Content_Types].xml', out);
  return xlsx;
}
const WB_OVERRIDE = /<Override[^>]*PartName="\/xl\/workbook\.xml"[^>]*\/>/;

test('saveXlsx({format:"xlsm"}) fails loudly when the workbook part has no Override', async () => {
  const xlsx = await blankWithContentTypes(ct => ct.replace(WB_OVERRIDE, ''));
  await assert.rejects(() => saveXlsx(xlsx, { format: 'xlsm' }), /xlsm.*\/xl\/workbook\.xml/i);
  // The default .xlsx save is unaffected.
  const out = await saveXlsx(xlsx);
  assert.equal(out.type, XLSX_MIME);
});

test('saveXlsx({format:"xlsm"}) handles a non-self-closing workbook Override', async () => {
  const xlsx = await blankWithContentTypes(ct => ct.replace(WB_OVERRIDE, el => el.replace(/\s*\/>$/, '></Override>')));
  const out = await saveXlsx(xlsx, { format: 'xlsm' });
  assert.deepEqual(await xlsmMacroFindings(Buffer.from(await out.arrayBuffer())), []);
});

test('.xlsm copies do not repeat the fan-out warnings', async () => {
  const fixture = await readFile(join(__dirname, '..', '..', 'SW_Required_Provided_DOEE_EISA438_SAMPLE_TwoMethods.xlsx'));
  const wb = XLSX.read(new Uint8Array(fixture), { type: 'array', sheetStubs: true });
  const { outputs } = await populateAll(wb, {
    mappings: [swmpBmpCalc],
    blanks: { 'swmp-bmp-calc': await readFile(blankPath('swmp-bmp-calc.xlsm')) },
    options: { xlsm: true },
  });
  const xlsxOuts = outputs.filter(o => o.filename.endsWith('.xlsx'));
  const xlsmOuts = outputs.filter(o => o.filename.endsWith('.xlsm'));
  assert.ok(xlsmOuts.length > 0);
  assert.ok(xlsxOuts.some(o => o.warnings?.length > 0), 'fixture should produce a warning');
  for (const o of xlsmOuts) assert.deepEqual(o.warnings, [], o.filename);
});
