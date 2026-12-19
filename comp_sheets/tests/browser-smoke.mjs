import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { loadParsed, SAMPLES } from './helpers.mjs';
import { buildCompModels } from '../src/comp-model.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..', '..');
const distUrl = pathToFileURL(join(__dirname, '..', 'comp-sheets.html')).href;
const fixture = (k) => join(ROOT, SAMPLES[k]);
const JSZip = new Function(readFileSync(join(ROOT, 'populator', 'lib', 'jszip.min.js'), 'utf8') + '; return JSZip;')();

// Expected counts come from the model: one index sheet + three per BMP.
const minn = buildCompModels(loadParsed(SAMPLES.minnesota));
const minnPages = 1 + 3 * minn.models.length;

async function load(page, k) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(distUrl);
  await page.setInputFiles('#fileInput', fixture(k));
  await page.waitForSelector('.file-input-label.loaded');
  return errors;
}

test('smoke: MinnesotaAve → 9 BMPs, every print page, 9-file Excel ZIP', async ({ page }) => {
  expect(minn.models).toHaveLength(9);
  const errors = await load(page, 'minnesota');
  await expect(page.locator('.bmp-item')).toHaveCount(9);
  await expect(page.locator('.unsupported-item')).toHaveCount(minn.unsupported.length);

  await page.click('#previewBtn');
  await expect(page.locator('#printArea .cs-page')).toHaveCount(minnPages);
  await expect(page.locator('#printArea')).toContainText(`Sheet ${minnPages} of ${minnPages}`);
  expect(await page.locator('#printArea').innerText()).not.toMatch(/NaN|undefined/);

  const download = page.waitForEvent('download');
  await page.click('#zipBtn');
  const d = await download;
  expect(d.suggestedFilename()).toBe('dta-zzz_comp-sheets.zip');
  const zip = await JSZip.loadAsync(readFileSync(await d.path()));
  expect(Object.keys(zip.files)).toHaveLength(9);
  expect(errors).toEqual([]);
});

test('smoke: unticking a BMP removes its pages and its workbook', async ({ page }) => {
  await load(page, 'minnesota');
  await page.locator('.bmp-item input').first().uncheck();
  await page.click('#previewBtn');
  await expect(page.locator('#printArea .cs-page')).toHaveCount(minnPages - 3);
  const download = page.waitForEvent('download');
  await page.click('#zipBtn');
  const zip = await JSZip.loadAsync(readFileSync(await (await download).path()));
  expect(Object.keys(zip.files)).toHaveLength(8);
});

test('smoke: Print / Save as PDF renders the selection and opens the print dialog', async ({ page }) => {
  await load(page, 'minnesota');
  await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
  await page.click('#printBtn');
  expect(await page.evaluate(() => window.__printed)).toBe(1);
  await expect(page.locator('#printArea .cs-page')).toHaveCount(minnPages);
});

test('smoke: TwoMethods → Actual swale deviation note and project warning, 4-file ZIP', async ({ page }) => {
  const errors = await load(page, 'two');
  await expect(page.locator('.bmp-item')).toHaveCount(4);
  await expect(page.locator('#projectWarnings')).toContainText('Swale Method = Actual on BMP-04-SW-ACT');
  await page.click('#previewBtn');
  await expect(page.locator('#printArea .cs-page')).toHaveCount(13);
  const act = page.locator('#printArea .cs-page', { has: page.locator('.cs-head[data-bmp="BMP-04-SW-ACT"]') });
  await expect(act.filter({ hasText: 'Actual mode replaces DOEE' })).toHaveCount(1);
  const doee = page.locator('#printArea .cs-page', { has: page.locator('.cs-head[data-bmp="BMP-03-SW-DOEE"]') });
  await expect(doee.filter({ hasText: 'Actual mode replaces DOEE' })).toHaveCount(0);
  const download = page.waitForEvent('download');
  await page.click('#zipBtn');
  const zip = await JSZip.loadAsync(readFileSync(await (await download).path()));
  expect(Object.keys(zip.files)).toHaveLength(4);
  expect(errors).toEqual([]);
});

test('smoke: BmpTypes → Green Roof and Infiltration sheets and workbooks', async ({ page }) => {
  const file = 'SW_Required_Provided_DOEE_EISA438_SAMPLE_BmpTypes.xlsx';
  const bt = buildCompModels(loadParsed(file));
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(distUrl);
  await page.setInputFiles('#fileInput', join(ROOT, file));
  await page.waitForSelector('.file-input-label.loaded');
  await expect(page.locator('.bmp-item')).toHaveCount(bt.models.length);
  await page.click('#previewBtn');
  await expect(page.locator('#printArea .cs-page')).toHaveCount(1 + 3 * bt.models.length);
  await expect(page.locator('#printArea')).toContainText('BMP-10-GR-IRR · Green Roof');
  await expect(page.locator('#printArea')).toContainText('BMP-12-INF-BA · Infiltration');
  expect(await page.locator('#printArea').innerText()).not.toMatch(/NaN|undefined/);
  const download = page.waitForEvent('download');
  await page.click('#zipBtn');
  const zip = await JSZip.loadAsync(readFileSync(await (await download).path()));
  const names = Object.keys(zip.files);
  expect(names).toContain('BMP-10-GR-IRR_green-roof.xlsx');
  expect(names).toContain('BMP-11-INF-TR_infiltration.xlsx');
  expect(errors).toEqual([]);
});
