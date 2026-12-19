// Givens: the BMP row inputs (and the PARAMS values the template looks up),
// each an Excel input cell in_<key>. Rows: [key, label, symbol, units,
// note (string or (geo, design, bmp) => string), read(geo, design, bmp, ctx), blankLabel].
// blankLabel is the BMP header the parser records in bmp.blankLabels when the
// cell was blank (then the value is printed as "—").
import { bmpDesignFor, bmpKsat, infiltrationInputs } from './aggregate.mjs';
import { isInvalidNumber } from './parse.mjs';
import {
  PP_TF_DAYS, GR_ETA1_DEFAULT, GR_ETA2_DEFAULT, INF_TF_DAYS, INF_TD_DAYS, INF_BASIN_SUBTYPE,
} from './calc.mjs';
import { cuLine, SECTION_TITLES, KIND_SUB } from './comp-util.mjs';

const CG_STACK = [
  ['saTop', 'Surface area, top', 'SA_top', 'sf', 'BMP col N (plan footprint)', g => g.saTop, 'SA top (SF)'],
  ['saBot', 'Surface area, bottom', 'SA_bot', 'sf', 'BMP col O; blank → SA_top', g => g.saBot ?? g.saTop, null],
  ['dTopsoil', 'Topsoil / mulch depth', 'd_topsoil', 'ft', 'BMP col Q', g => g.dTopsoil, 'd_topsoil (ft)'],
  ['dMedia', 'Filter media depth', 'd_media', 'ft', 'BMP col R', g => g.dMedia, 'd_media (ft)'],
  ['nMedia', 'Media porosity', 'η_media', '', 'PARAMS_BMP (typically 0.25)', (g, d) => d.nMedia, null],
  ['dChoker', 'Choker course depth', 'd_choker', 'ft', 'BMP col T', g => g.dChoker, 'd_choker (ft)'],
  ['dGravel', 'Gravel layer depth', 'd_gravel', 'ft', 'BMP col U', g => g.dGravel, 'd_gravel (ft)'],
  ['nGravel', 'Gravel porosity', 'η_gravel', '', 'PARAMS_BMP (typically 0.40)', (g, d) => d.nGravel, null],
  ['underdrain', 'Underdrain', 'UD', 'Y/N', 'BMP col V', g => g.underdrain, null],
  ['udDiameter', 'Underdrain diameter', 'Ø_UD', 'in', 'BMP col W', g => g.udDiameterIn, null],
  ['udHeadspace', 'Gravel above the underdrain', 'h_UD', 'ft', 'BMP col X', g => g.udHeadspace, null],
  ['dPond', 'Ponding depth', 'd_pond', 'ft', 'BMP col AA; official range 0.25–1.5 ft', g => g.dPond, 'd_pond (ft)'],
];

const CG_BIO = [
  ['ksat', 'Infiltration rate', 'Ksat', 'ft/d',
    g => (typeof g.ksat === 'number'
      ? 'Typed in BMP col AB (field-verified); must exceed 0.1 ft/d'
      : 'HSG default from PARAMS_Ksat (most restrictive HSG in the CDA); must exceed 0.1 ft/d'),
    (g, d, bmp, ctx) => bmpKsat(bmp, ctx.cdas, ctx.params), null],
  ['retMult', 'Retention multiplier', 'f_Rv', '', 'PARAMS_BMP (Standard 0.6, Enhanced 1.0)', (g, d) => d.retMultiplier, null],
  ['topElev', 'Bioretention surface elevation', 'El_surf', 'ft', 'BMP col AW', g => g.topElev, null],
  ['head15', '15-yr head over the overflow', 'h_15', 'ft', 'BMP col AY', g => g.head15, null],
  ['sidewalkElev', 'Lowest adjacent sidewalk', 'El_sw', 'ft', 'BMP col AZ', g => g.sidewalkElev, null],
  ['curbCutElev', 'Lowest curb-cut', 'El_cc', 'ft', 'BMP col BA', g => g.curbCutElev, null],
  ['cleanouts', 'Observation wells / cleanouts', 'N_obs', 'ea', 'BMP col BE', g => g.cleanouts, null],
];

const CG_SWALE = [
  ['retMult', 'Retention multiplier', 'f_Rv', '', 'PARAMS_BMP (Dry Swale 0.6)', (g, d) => d.retMultiplier, null],
  ['method', 'Swale Method', 'Method', '', 'BMP col CA: DOEE (Eq. 3.23) or Actual (check-dam wedge)', g => g.method, null],
  ['length', 'Swale length', 'L_s', 'ft', 'BMP col BF', g => g.length, null],
  ['width', 'Swale bottom width', 'w_s', 'ft', 'BMP col BG', g => g.bottomWidth, null],
  ['sideSlope', 'Side slope', 'z', 'H:V', 'BMP col BH', g => g.sideSlope, null],
  ['invUs', 'Invert, upstream', 'Inv_US', 'ft', 'BMP col BQ', g => g.invUs, null],
  ['invDs', 'Invert, downstream', 'Inv_DS', 'ft', 'BMP col BR', g => g.invDs, null],
  ['hCd', 'Check-dam height', 'H_cd', 'ft', 'BMP col BU; must equal d_pond', g => g.checkDamHeight, null],
  ['xCd', 'Check-dam spacing', 'X_cd', 'ft', 'BMP col BV', g => g.checkDamSpacing, null],
  ['topBankUs', 'Top of bank, upstream', 'TB_US', 'ft', 'BMP col BI', g => g.topBankUs, null],
  ['topBankDs', 'Top of bank, downstream', 'TB_DS', 'ft', 'BMP col BJ', g => g.topBankDs, null],
  ['topUs', 'Top of grade, upstream', 'TG_US', 'ft', 'BMP col BK', g => g.topUs, null],
  ['topDs', 'Top of grade, downstream', 'TG_DS', 'ft', 'BMP col BL', g => g.topDs, null],
  ['curbCutUs', 'Curb-cut, upstream', 'CC_US', 'ft', 'BMP col BM', g => g.curbCutUs, null],
  ['curbCutDs', 'Curb-cut, downstream', 'CC_DS', 'ft', 'BMP col BN', g => g.curbCutDs, null],
  ['sidewalkUs', 'Sidewalk, upstream', 'SW_US', 'ft', 'BMP col BO', g => g.sidewalkUs, null],
  ['sidewalkDs', 'Sidewalk, downstream', 'SW_DS', 'ft', 'BMP col BP', g => g.sidewalkDs, null],
  ['head15', '15-yr head over the check dam', 'h_15', 'ft', 'BMP col BT', g => g.head15, null],
  ['cleanouts', 'Observation wells / cleanouts', 'N_obs', 'ea', 'BMP col BW', g => g.cleanouts, null],
];

const CG_PP = [
  ['ap', 'Permeable pavement surface area', 'Ap', 'sf', 'BMP col F: total permeable pavement surface area', g => g.sa, 'PP SA Aₚ (SF)'],
  ['dp', 'Reservoir layer depth', 'dp', 'ft', 'BMP col G: includes the infiltration sump for underdrained Enhanced designs', g => g.dReservoir, 'PP dp (ft)'],
  ['dSump', 'Infiltration sump depth', 'd_sump', 'ft', 'BMP col H: Underdrained Enhanced only', g => g.dSump, 'PP d_sump (ft)'],
  ['nr', 'Reservoir porosity', 'η_r', '', 'PARAMS_BMP: 0.4 for No. 57 stone', (g, d) => d.nReservoir, null],
  ['ksat', 'Infiltration rate', 'Ksat', 'ft/d',
    g => (typeof g.ksat === 'number'
      ? 'Typed in BMP col I (field-verified; with an impermeable liner enter 0)'
      : 'HSG default from PARAMS_Ksat (most restrictive HSG in the CDA)'),
    (g, d, bmp, ctx) => bmpKsat(bmp, ctx.cdas, ctx.params), null],
  ['tf', 'Fill time', 't_f', 'd', 'DOEE: assume 0.083 days (2 hours)', () => PP_TF_DAYS, null],
  ['retMult', 'Retention multiplier', 'f_Rv', '',
    (g, d, bmp) => (bmp.subType === 'Standard'
      ? "Not used for Standard: Rv = 5 × Ap / 100 (official '3.5 Permeable Pavement' C67)" : 'PARAMS_BMP'),
    (g, d, bmp) => (bmp.subType === 'Standard' ? null : d.retMultiplier), null],
];

// Green Roof: template cols CI..CM (official '3.2 Green Roof' C29..C33).
// ŋ1 / ŋ2 left on the template default formula (parsed null) are DOEE's
// baseline 0.10 / 0.0, as greenRoofSv reads them.
const CG_GR = [
  ['sa', 'Green roof area', 'SA', 'sf', "BMP col CI (official '3.2' C29)", g => g.sa, null],
  ['d', 'Media depth', 'd', 'in', "BMP col CJ (official C30); at least 3 in", g => g.d, null],
  ['eta1', 'Media maximum water retention', 'ŋ1', '',
    g => (g.eta1 == null ? "DOEE baseline default 0.10 (official C31); replace with the tested value"
      : 'Typed in BMP col CK (tested value)'),
    g => g.eta1 ?? GR_ETA1_DEFAULT, null],
  ['dl', 'Drainage layer depth', 'DL', 'in', 'BMP col CL (official C32); blank = 0 (combined with the media)',
    g => g.dl, null],
  ['eta2', 'Drainage layer maximum water retention', 'ŋ2', '',
    g => (g.eta2 == null ? 'DOEE baseline default 0.0 (official C33)' : 'Typed in BMP col CM (tested value)'),
    g => g.eta2 ?? GR_ETA2_DEFAULT, null],
  ['retMult', 'Retention multiplier', 'f_Rv', '', "PARAMS_BMP2 (official '3.2' C36: Rv = Sv)",
    (g, d) => d.retMultiplier, null],
];

// Infiltration: template cols CR..CU (official '3.8 Infiltration' C40..C45).
// Ksat / ηr left on the template default formula are the HSG default and
// the PARAMS_BMP2 n_reservoir (infiltrationInputs). Text (basin ηr, which
// the basin does not use) is shown as typed.
const cgInf = (bmp, ctx) => infiltrationInputs(bmp, ctx.cdas, ctx.params);
const cgShown = (v) => (isInvalidNumber(v) ? v.text : v);
const CG_INF = [
  ['sa', 'Infiltration area', 'SA', 'sf', "BMP col CR (official '3.8' C40)", (g, d, b, ctx) => cgInf(b, ctx).sa, null],
  ['d', 'Depth', 'd', 'ft', 'BMP col CS (official C42)', (g, d, b, ctx) => cgInf(b, ctx).d, null],
  ['etaR', 'Stone reservoir porosity', 'η_r', '',
    (g, d, bmp) => (g.etaR == null ? 'PARAMS_BMP2 n_reservoir (official C41 “Typically 0.40”)' : 'Typed in BMP col CU')
      + (bmp.subType === INF_BASIN_SUBTYPE ? '; not used by a basin' : ''),
    (g, d, b, ctx) => cgShown(cgInf(b, ctx).etaR), null],
  ['ksat', 'Infiltration rate', 'Ksat', 'ft/d',
    g => (g.ksat == null
      ? 'HSG default from PARAMS_Ksat (most restrictive HSG in the CDA); a field-measured Ksat is required (Guidebook §3.8.1)'
      : 'Typed in BMP col CT (field-measured); must exceed 0.1 ft/d (official E43)'),
    (g, d, b, ctx) => cgShown(cgInf(b, ctx).ksat), null],
  ['tf', 'Fill time', 't_f', 'd', 'Official C44: 0.083 days (2 hours)', () => INF_TF_DAYS, null],
  ['td', 'Maximum drawdown time', 't_d', 'd', 'Official C45: 72 hours', () => INF_TD_DAYS, null],
  ['retMult', 'Retention multiplier', 'f_Rv', '', "PARAMS_BMP2 (official '3.8' C50: Rv = Sv)",
    (g, d) => d.retMultiplier, null],
];

const CG_ROWS = { bio: [...CG_STACK, ...CG_BIO], swale: [...CG_STACK, ...CG_SWALE], pp: CG_PP, gr: CG_GR, inf: CG_INF };

export const GIVEN_KEYS = Object.fromEntries(
  Object.entries(CG_ROWS).map(([k, rows]) => [k, rows.map(r => r[0])]));

export function buildGivens(ctx, bmp, i, kind) {
  const geo = bmp[KIND_SUB[kind]];
  const design = bmpDesignFor(bmp, ctx.params) || {};
  const blanks = new Set(bmp.blankLabels || []);
  const inputs = {};
  const lines = [];
  for (const [key, label, symbol, units, note, read, blankLabel] of CG_ROWS[kind]) {
    let value = read(geo, design, bmp, ctx);
    if (value === undefined || (blankLabel && blanks.has(blankLabel))) value = null;
    inputs[key] = value;
    lines.push(cuLine('givens', {
      key, cell: 'in', label, symbol, value, units,
      note: typeof note === 'function' ? note(geo, design, bmp) : note,
    }));
  }
  return { section: { id: 'givens', title: SECTION_TITLES.givens, lines }, inputs };
}
