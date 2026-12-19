import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const distUrl    = 'file://' + join(__dirname, '..', 'summary-populator.html');
const fixturePath = join(__dirname, '..', '..', 'SW_Required_Provided_DOEE_EISA438_SAMPLE_MinnesotaAve.xlsx');

test('smoke: load template, populate, download ZIP', async ({ page }) => {
  await page.goto(distUrl);
  // The file input is visually hidden inside a <label> (display:none), so force is required.
  await page.setInputFiles('#templateInput', fixturePath, { force: true });
  await page.waitForSelector('.file-input-label.loaded');
  await page.click('#populateBtn');
  await page.waitForSelector('.result-row', { timeout: 10000 });
  const okRows   = await page.$$('.result-row.ok');
  const warnRows = await page.$$('.result-row.warn');
  const skipRows = await page.$$('.result-row.skip');
  expect(okRows.length + warnRows.length).toBeGreaterThanOrEqual(3);
  expect(skipRows.length).toBeGreaterThanOrEqual(1);
  // Only Rainwater Harvesting may skip (the sample has no RWH BMP): a mapping
  // that throws in the built file (e.g. a helper module left out of build.js)
  // also shows up as a skip row.
  const skipped = await page.$$eval('.result-row.skip', rs => rs.map(r => r.innerText));
  expect(skipped.filter(t => !/Rainwater Harvesting/.test(t))).toEqual([]);

  // ZIP download triggers.
  const downloadPromise = page.waitForEvent('download');
  await page.click('#zipBtn');
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('swmp-package.zip');
});

test('smoke: override blank with mismatched signature shows error', async ({ page }) => {
  await page.goto(distUrl);
  // The file input is visually hidden inside a <label> (display:none), so force is required.
  await page.setInputFiles('#templateInput', fixturePath, { force: true });
  await page.waitForSelector('.file-input-label.loaded');

  // Click the Override button on the first blank row and feed it the TEMPLATE
  // XLSX (wrong signature — doesn't have the Compliance Check Summary sheet).
  const [fileChooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.click('.blank-row[data-target-id="general-retention"] .override-btn'),
  ]);
  await fileChooser.setFiles(fixturePath);
  await page.waitForSelector('.blank-row.error');
  const status = await page.textContent('.blank-row.error .status');
  expect(status).toMatch(/missing/i);
});

test('smoke: every generated file is .xlsx (no .xlsm option)', async ({ page }) => {
  const { readFile } = await import('node:fs/promises');
  const jszipSrc = await readFile(join(__dirname, '..', 'lib', 'jszip.min.js'), 'utf8');
  const JSZip = new Function(jszipSrc + '; return JSZip;')();

  await page.goto(distUrl);
  await page.setInputFiles('#templateInput', fixturePath, { force: true });
  await page.waitForSelector('.file-input-label.loaded');
  await expect(page.locator('#xlsmOpt')).toHaveCount(0);
  await expect(page.locator('input[type=checkbox]:not(.phases input)')).toHaveCount(0);
  await page.click('#populateBtn');
  await page.waitForSelector('.result-row');
  await expect(page.locator('.result-row .label', { hasText: '.xlsm' })).toHaveCount(0);
  // One line near the download says how to get the values into DOEE's .xlsm.
  await expect(page.locator('#xlsxNote')).toContainText('macro-free .xlsx');
  await expect(page.locator('#xlsxNote')).toContainText('.xlsm');

  const dl = page.waitForEvent('download');
  await page.click('#zipBtn');
  const zip = await JSZip.loadAsync(await readFile(await (await dl).path()));
  const names = Object.keys(zip.files).filter(n => !zip.files[n].dir);
  expect(names.length).toBeGreaterThan(0);
  expect(names.filter(n => !n.endsWith('.xlsx'))).toEqual([]);
});
