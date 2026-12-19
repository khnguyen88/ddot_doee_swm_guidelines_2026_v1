// Ksat typed as text on a PP / Bioretention row: the template's AV shows
// "✗ PP/Bio Ksat not a number" (and PP's Sv errors to 0), so the comp sheets
// list the BMP as unsupported with that message instead of building a sheet
// on the HSG default Ksat.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadParsed } from './helpers.mjs';
import { listCompSheetBmps } from '../src/comp-model.mjs';
import { PP_KSAT_TEXT, BIO_KSAT_TEXT, bmpKsat } from '../src/aggregate.mjs';
import { isInvalidNumber } from '../src/parse.mjs';

const TEXT = Object.freeze({ invalid: 'text', text: 'abc' });

function withTextKsat(type) {
  const p = loadParsed('SW_Required_Provided_DOEE_EISA438_SAMPLE_MinnesotaAve.xlsx');
  const bmp = p.bmps.find(b => b.type === type && b.name && !/ T\d$/.test(b.name));
  assert.ok(bmp, `sample has a ${type}`);
  const sub = type === 'Permeable Pavement' ? 'pp' : 'bio';
  bmp[sub] = { ...bmp[sub], ksat: TEXT };
  assert.ok(isInvalidNumber(bmp[sub].ksat), 'test marker reads as invalid');
  return { p, bmp };
}

for (const [type, msg] of [['Bioretention', BIO_KSAT_TEXT], ['Permeable Pavement', PP_KSAT_TEXT]]) {
  test(`${type} with text Ksat is listed as unsupported with the template's ✗`, (t) => {
    let fx;
    try { fx = withTextKsat(type); } catch (e) { t.skip(`no ${type} in sample`); return; }
    const { supported, unsupported } = listCompSheetBmps(fx.p);
    assert.ok(!supported.includes(fx.bmp));
    const u = unsupported.find(x => x.name === fx.bmp.name);
    assert.ok(u, 'listed as unsupported');
    assert.ok(u.reason.startsWith(msg), u.reason);
    assert.equal(bmpKsat(fx.bmp, fx.p.cdas, fx.p.params), null, 'no HSG default for text Ksat');
  });
}
