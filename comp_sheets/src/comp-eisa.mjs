// EISA 438 section: this BMP's share of the template "Volume Infiltrated in
// BMPs" (EISA_Direct / EISA_TR55): underdrain rows credit AT (storage
// below the pipe), all others credit AS (Rv applied). Only bioretention and
// dry swale rows have an underdrain (AT) term.
import { bmpDesignFor } from './aggregate.mjs';
import { cuLine, cuNum, cuZ, SECTION_TITLES } from './comp-util.mjs';

const ceN = (v, d = 3) => cuNum(v, d);
const ceL = (fields) => cuLine('eisa', fields);

export function buildEisa(ctx, bmp, i, kind, model) {
  const e = ctx.eisa[i];
  const lines = [];
  const inputs = {};
  const add = (l) => { lines.push(l); if (l.cell === 'in') inputs[l.key] = l.value; };
  const siteTotal = ctx.eisa.reduce((s, x) => s + cuZ(x.creditCf), 0);
  if (kind === 'bio' || kind === 'swale') {
    const g = kind === 'bio' ? bmp.bio : bmp.swale;
    const design = bmpDesignFor(bmp, ctx.params) || {};
    add(ceL({ key: 'rvReservoir', cell: 'cs', label: 'Storage below the underdrain', symbol: 'Rv_res',
      equation: 'Rv_res = d_sump × η_gravel × SA_bot   (template col AT)',
      substituted: `${ceN(g.dSump ?? cuZ(g.dGravel))} × ${design.nGravel} × ${ceN(g.saBot ?? g.saTop, 0)}`,
      value: e.rvReservoirCf, units: 'cf' }));
  }
  const ud = e.underdrain === 'Y';
  add(ceL({ key: 'eisaCredit', cell: 'cs', label: 'EISA 438 credit of this BMP', symbol: 'V_inf',
    equation: 'V_inf = IF(UD = "Y", Rv_res, Rv_applied)',
    substituted: ud ? `UD = Y → ${ceN(e.rvReservoirCf, 2)}` : `UD ≠ Y → ${ceN(e.rvAppliedCf, 2)}`,
    value: e.creditCf, units: 'cf',
    note: 'EISA 438 counts infiltration, evapotranspiration and harvest only; an underdrained BMP earns only the storage below the pipe' }));
  add(ceL({ key: 'eisaSiteTotal', cell: 'in', label: 'Volume infiltrated in all BMPs', symbol: 'ΣV_inf',
    value: siteTotal, units: 'cf', note: 'EISA_Direct / EISA_TR55 "Volume Infiltrated in BMPs"' }));
  add(ceL({ key: 'eisaShare', cell: 'cs', label: 'Share of the site EISA credit', symbol: '',
    equation: 'V_inf / ΣV_inf', substituted: `${ceN(e.creditCf, 2)} / ${ceN(siteTotal, 2)}`,
    value: siteTotal > 0 ? e.creditCf / siteTotal : null, units: '' }));
  return { section: { id: 'eisa', title: SECTION_TITLES.eisa, lines }, inputs,
           values: { eisaCredit: e.creditCf } };
}
