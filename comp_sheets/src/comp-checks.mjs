// Checks section: the template Sizing Check (BMP col AV) rule by rule, plus
// the official '3.6 Bioretention' 72-hour lines. ccAv* reproduce the AV
// cascade exactly (order, messages, Excel blank-as-0 behaviour).
import {
  bioInfiltrationCheck, bioFreeboardFt, drySwaleFreeboardFt, ppDrawdownDays,
  BIO_MIN_KSAT, BIO_TD_DAYS, BIO_SUMP_NR, GR_MIN_MEDIA_IN, GR_ETA1_DEFAULT,
  infiltrationDmax, INF_MIN_KSAT, INF_TD_DAYS, INF_TRENCH_SUBTYPE, INF_BASIN_SUBTYPE,
  INF_BASIN_MAX_POND_FT, INF_CDA_MAX_AC, SQFT_PER_ACRE,
} from './calc.mjs';
import {
  bmpKsat, SHARED_CDA_WARNING, NO_CDA_WARNING, CDA_NOT_LISTED_WARNING,
  greenRoofWarnings, GR_IMPERVIOUS_LAND_USES, infiltrationWarnings, infiltrationInputs,
} from './aggregate.mjs';
import { cuLine, cuNum, cuZ, cuCdaInfo, SECTION_TITLES } from './comp-util.mjs';

// PARAMS_BMPSizingRules (template PARAMS rows 85–91); '—' → null.
const ccBio = (minMedia) => ({ saCdaMin: 0.03, saCdaMax: 0.10, minPond: 0.5, minMedia, minGravel: 1.0,
  minFb: 0.25, maxSlope: null, minCleanouts: 1 });
const ccPp = { saCdaMin: null, saCdaMax: null, minPond: null, minMedia: null, minGravel: 1.0,
  minFb: null, maxSlope: null, minCleanouts: null };
export const SIZING_RULES = {
  'Bioretention / Standard': ccBio(1.5),
  'Bioretention / Enhanced': ccBio(2.0),
  'Bioretention / Enhanced w/ Underdrain': ccBio(2.0),
  'Dry Swale': { saCdaMin: 0.03, saCdaMax: 0.10, minPond: 0.167, minMedia: 1.5, minGravel: 1.0,
    minFb: 0.25, maxSlope: 0.04, minCleanouts: 1 },
  'Permeable Pavement / Standard': ccPp,
  'Permeable Pavement / Enhanced': ccPp,
  'Permeable Pavement / Underdrained Enhanced': ccPp,
};
// PARAMS_BMPSizingRules row order (template _sizing_check_formula row_lookup).
// PP Standard has no row of its own: the template reads row 5
// ("PP Enhanced / Standard"), so it is in SIZING_RULES but not listed here.
export const SIZING_RULE_ROWS = [
  'Bioretention / Standard', 'Bioretention / Enhanced', 'Bioretention / Enhanced w/ Underdrain',
  'Dry Swale', 'Permeable Pavement / Enhanced', 'Permeable Pavement / Underdrained Enhanced',
];

export function sizingRulesFor(bmp) {
  if (bmp.type === 'Dry Swale') return SIZING_RULES['Dry Swale'];
  return SIZING_RULES[`${bmp.type} / ${bmp.subType}`] || null;
}

// Template col AV messages (workbook/builders/bmp.py).
export const AV = {
  OK: '✓',
  SA_MIN: '✗ SA:CDA below min', SA_MAX: '✗ SA:CDA above max',
  POND: '✗ d_pond < min', MEDIA: '✗ d_media < min', GRAVEL: '✗ d_gravel < min',
  KSAT: '✗ Ksat < 0.1 ft/d',
  H72_SV: '✗ Exceeds 72 hours (Sv > Sv_infiltrate)',
  H72_SUMP: '✗ Exceeds 72 hours (d_sump > Ksat·3/0.4)',
  FB: '✗ Freeboard < 3 in', HCD: '✗ H_cd ≠ d_pond',
  TD: '✗ Drawdown > 2 d', PP_GRAVEL: '✗ d_gravel < 1 ft',
  SHARED: SHARED_CDA_WARNING,
  NO_BMP_COVER: '⚠ No BMP land cover in CDA', FOOTPRINT: '⚠ CDA BMP area ≠ SA top',
  FB_NOT: '⚠ Freeboard not checked', CLEANOUT: '⚠ No cleanout/obs well',
  NO_WEDGE: '⚠ Invert DS ≥ US (no wedge)', SLOPE: '⚠ Slope > max',
  NO_CDA: NO_CDA_WARNING, CDA_NOT_LISTED: CDA_NOT_LISTED_WARNING,
  // Newer BMP types (Type Checks CY / CZ): no rule fails → "—".
  NONE: '—',
};

export function avVerdict(text) {
  if (text == null) return null;
  if (text === AV.OK || text === AV.NONE) return 'OK';
  return text.startsWith('✗') ? 'NG' : 'WARN';
}

// Footprint group of the cascade (shared CDA, BMP land cover vs SA top).
function ccFootprint(f) {
  if (f.shared) return AV.SHARED;
  if (cuZ(f.footprintArea) === 0) return AV.NO_BMP_COVER;
  if (Math.abs(cuZ(f.footprintArea) - cuZ(f.saTop)) > 1) return AV.FOOTPRINT;
  return null;
}

export function ccAvBio(f) {
  const r = f.r;
  const ksat = cuZ(f.ksat);
  if (cuZ(f.saCda) < r.saCdaMin) return AV.SA_MIN;
  if (cuZ(f.saCda) > r.saCdaMax) return AV.SA_MAX;
  if (cuZ(f.dPond) < r.minPond) return AV.POND;
  if (cuZ(f.dMedia) < r.minMedia) return AV.MEDIA;
  if (cuZ(f.dGravel) < r.minGravel) return AV.GRAVEL;
  const enh = f.subType === 'Enhanced' || f.subType === 'Enhanced w/ Underdrain';
  if (enh && ksat < BIO_MIN_KSAT) return AV.KSAT;
  if (f.subType === 'Enhanced' && cuZ(f.sv) > cuZ(f.saBot) * ksat * BIO_TD_DAYS) return AV.H72_SV;
  if (f.subType === 'Enhanced w/ Underdrain' && cuZ(f.dSump) > ksat * BIO_TD_DAYS / BIO_SUMP_NR) return AV.H72_SUMP;
  if (f.freeboard != null && f.freeboard < r.minFb) return AV.FB;
  const fp = ccFootprint(f);
  if (fp) return fp;
  if (f.freeboard == null) return AV.FB_NOT;
  if (cuZ(f.cleanouts) < r.minCleanouts) return AV.CLEANOUT;
  return AV.OK;
}

const ccN = (v, d = 3) => cuNum(v, d);
const ccL = (fields) => cuLine('checks', fields);
const ccKey = (v) => (v == null ? '' : String(v).toLowerCase());

// CDA_Proposed total for the CDA ID (Area_Summary CDA post total, col D).
export function ccCdaTotal(ctx, cdaId) {
  if (!cdaId) return 0;
  return ctx.cdaProposed.filter(r => ccKey(r.cdaId) === ccKey(cdaId))
    .reduce((s, r) => s + cuZ(r.areaIn), 0);
}

// CDA_Proposed "BMP" land cover for the BMP's SDA + CDA (template _cda_bmp_area).
export function ccFootprintArea(ctx, bmp) {
  return ctx.cdaProposed.filter(r => r.landUse === 'BMP'
      && ccKey(r.cdaId) === ccKey(bmp.cdaId) && ccKey(r.sdaId) === ccKey(bmp.sdaId))
    .reduce((s, r) => s + cuZ(r.areaIn), 0);
}

// Lines shared by bio and swale: CDA area, rule values, SA:CDA, media, gravel.
function ccCommonStack(ctx, bmp, g, r, add) {
  const daSf = ccCdaTotal(ctx, bmp.cdaId);
  const saCda = daSf > 0 ? cuZ(g.saTop) / daSf : 0;
  add(ccL({ key: 'daSf', cell: 'in', label: 'CDA area', symbol: 'A_CDA', value: daSf, units: 'sf',
    note: `CDA_Proposed total, ${bmp.cdaId || 'no CDA'}` }));
  add(ccL({ key: 'saCdaMin', cell: 'in', label: 'SA:CDA minimum', symbol: '', value: r.saCdaMin, units: '', note: 'PARAMS_BMPSizingRules' }));
  add(ccL({ key: 'saCdaMax', cell: 'in', label: 'SA:CDA maximum', symbol: '', value: r.saCdaMax, units: '', note: 'PARAMS_BMPSizingRules' }));
  add(ccL({ key: 'saCda', cell: 'cs', label: 'Surface area to CDA ratio', symbol: 'SA:CDA',
    equation: 'SA:CDA = SA_top / A_CDA   (template col AU)', substituted: `${ccN(g.saTop, 0)} / ${ccN(daSf, 0)}`,
    value: saCda, units: '', check: saCda >= r.saCdaMin && saCda <= r.saCdaMax ? 'OK' : 'NG',
    note: `${ccN(r.saCdaMin * 100, 0)}% to ${ccN(r.saCdaMax * 100, 0)}%` }));
  add(ccL({ key: 'minMedia', cell: 'in', label: 'Minimum media depth', symbol: '', value: r.minMedia, units: 'ft', note: 'PARAMS_BMPSizingRules' }));
  add(ccL({ key: 'chkMedia', cell: 'cs', label: 'Media depth', symbol: 'd_media',
    equation: 'd_media ≥ minimum', substituted: `${ccN(cuZ(g.dMedia))} ≥ ${ccN(r.minMedia)}`,
    value: cuZ(g.dMedia), units: 'ft', check: cuZ(g.dMedia) >= r.minMedia ? 'OK' : 'NG' }));
  add(ccL({ key: 'minGravel', cell: 'in', label: 'Minimum gravel depth', symbol: '', value: r.minGravel, units: 'ft', note: 'PARAMS_BMPSizingRules' }));
  add(ccL({ key: 'chkGravel', cell: 'cs', label: 'Gravel depth', symbol: 'd_gravel',
    equation: 'd_gravel ≥ minimum', substituted: `${ccN(cuZ(g.dGravel))} ≥ ${ccN(r.minGravel)}`,
    value: cuZ(g.dGravel), units: 'ft', check: cuZ(g.dGravel) >= r.minGravel ? 'OK' : 'NG' }));
  return { daSf, saCda };
}

// Lines shared by bio and swale after the freeboard: footprint, shared CDA, cleanouts.
function ccFootprintLines(ctx, bmp, g, r, add) {
  const shared = ctx.shared.has(bmp);
  const footprintArea = ccFootprintArea(ctx, bmp);
  add(ccL({ key: 'sharedCda', cell: 'in', label: 'CDA shared with another BMP', symbol: '',
    value: shared ? 'Y' : 'N', units: 'Y/N', check: shared ? 'WARN' : 'OK',
    note: 'One CDA per structural BMP' }));
  const fpOk = footprintArea !== 0 && Math.abs(footprintArea - cuZ(g.saTop)) <= 1;
  add(ccL({ key: 'footprintArea', cell: 'in', label: 'CDA "BMP" land cover', symbol: 'A_BMP',
    value: footprintArea, units: 'sf', check: fpOk ? 'OK' : 'WARN',
    note: footprintArea === 0 ? 'No BMP land cover in the CDA' : `Should equal SA_top = ${ccN(g.saTop, 0)} sf (±1)` }));
  add(ccL({ key: 'minCleanouts', cell: 'in', label: 'Minimum cleanouts', symbol: '', value: r.minCleanouts, units: 'ea', note: 'PARAMS_BMPSizingRules' }));
  add(ccL({ key: 'chkCleanouts', cell: 'cs', label: 'Observation wells / cleanouts', symbol: 'N_obs',
    equation: 'N_obs ≥ minimum', substituted: `${ccN(cuZ(g.cleanouts), 0)} ≥ ${ccN(r.minCleanouts, 0)}`,
    value: cuZ(g.cleanouts), units: 'ea', check: cuZ(g.cleanouts) >= r.minCleanouts ? 'OK' : 'WARN' }));
  return { shared, footprintArea };
}

// Official ponding note, 0.25–1.5 ft ('3.6 Bioretention'; '3.9 O-2 Dry Swale'
// E36). A warning only: the template Sizing Check does not test it.
function ccPondRangeLine(g, sheet) {
  const inRange = cuZ(g.dPond) >= 0.25 && cuZ(g.dPond) <= 1.5;
  return ccL({ key: 'chkPondRange', cell: 'cs', label: 'Ponding depth (official range)', symbol: 'd_pond',
    equation: '0.25 ≤ d_pond ≤ 1.5 ft', substituted: `0.25 ≤ ${ccN(cuZ(g.dPond))} ≤ 1.5`,
    value: cuZ(g.dPond), units: 'ft', check: inRange ? 'OK' : 'WARN',
    note: `Official ${sheet} note; not part of the template Sizing Check` });
}

function ccChecksBio(ctx, bmp, model) {
  const g = bmp.bio;
  const r = sizingRulesFor(bmp);
  const lines = [];
  const inputs = {};
  const add = (l) => { lines.push(l); if (l.cell === 'in') inputs[l.key] = l.value; };
  const { saCda } = ccCommonStack(ctx, bmp, g, r, add);

  add(ccL({ key: 'minPond', cell: 'in', label: 'Minimum ponding depth', symbol: '', value: r.minPond, units: 'ft', note: 'PARAMS_BMPSizingRules' }));
  add(ccL({ key: 'chkPond', cell: 'cs', label: 'Ponding depth (template rule)', symbol: 'd_pond',
    equation: 'd_pond ≥ minimum', substituted: `${ccN(cuZ(g.dPond))} ≥ ${ccN(r.minPond)}`,
    value: cuZ(g.dPond), units: 'ft', check: cuZ(g.dPond) >= r.minPond ? 'OK' : 'NG' }));
  add(ccPondRangeLine(g, "'3.6 Bioretention'"));

  const ksat = cuZ(bmpKsat(bmp, ctx.cdas, ctx.params));
  const saBot = g.saBot ?? g.saTop;
  const dSump = g.dSump ?? cuZ(g.dGravel);
  const inf = bioInfiltrationCheck({ subType: bmp.subType, saTop: g.saTop, saBot, ksat,
    sv: model.values.sv, dSump });
  const ud = bmp.subType === 'Enhanced w/ Underdrain';
  add(ccL({ key: 'ksatMin', cell: 'in', label: 'Minimum Ksat', symbol: '', value: BIO_MIN_KSAT, units: 'ft/d',
    note: "Official '3.6 Bioretention' E68: must exceed 0.1 ft/day" }));
  add(ccL({ key: 'chkKsat', cell: 'cs', label: 'Infiltration rate', symbol: 'Ksat',
    equation: 'Ksat ≥ 0.1 ft/d (Enhanced designs)', substituted: `${ccN(ksat)} ≥ ${BIO_MIN_KSAT}`,
    value: ksat, units: 'ft/d', check: inf.applies ? (inf.ksatOk ? 'OK' : 'NG') : 'N/A' }));
  add(ccL({ key: 'td72', cell: 'in', label: 'Drawdown time', symbol: 't_d', value: BIO_TD_DAYS, units: 'd',
    note: "Official '3.6 Bioretention' C69" }));
  add(ccL({ key: 'nrSump', cell: 'in', label: 'Sump porosity', symbol: 'η_r', value: BIO_SUMP_NR, units: '',
    note: "Official '3.6 Bioretention' C70" }));
  add(ccL({ key: 'svInf', cell: 'cs', label: 'Volume infiltrated in 72 hours', symbol: 'Sv_infiltrate',
    equation: 'Sv_infiltrate = SA_bot × Ksat × t_d   (official C72)',
    substituted: `${ccN(saBot, 0)} × ${ccN(ksat)} × ${BIO_TD_DAYS}`, value: inf.svInfiltrate, units: 'cf' }));
  add(ccL({ key: 'dSumpMax', cell: 'cs', label: 'Maximum sump depth', symbol: 'd_sump,max',
    equation: 'd_sump,max = Ksat × t_d / η_r   (official C71, Enhanced w/ Underdrain only)',
    substituted: ud ? `${ccN(ksat)} × ${BIO_TD_DAYS} / ${BIO_SUMP_NR}` : 'N/A',
    value: ud ? inf.dSumpMax : 'N/A', units: ud ? 'ft' : '' }));
  add(ccL({ key: 'chk72h', cell: 'cs', label: '72-hour drawdown', symbol: '',
    equation: ud ? 'd_sump ≤ d_sump,max   (official C73)' : 'Sv ≤ Sv_infiltrate   (official C73)',
    substituted: !inf.applies ? 'Standard: not required'
      : ud ? `${ccN(dSump)} ≤ ${ccN(inf.dSumpMax)}` : `${ccN(model.values.sv, 2)} ≤ ${ccN(inf.svInfiltrate, 2)}`,
    value: inf.status, units: '', check: !inf.applies ? 'N/A' : inf.drains ? 'OK' : 'NG' }));

  const fb = bioFreeboardFt({ topElev: g.topElev, dPond: g.dPond, head15: g.head15,
    overflowElev: g.overflowElev, sidewalkElev: g.sidewalkElev, curbCutElev: g.curbCutElev });
  add(ccL({ key: 'minFb', cell: 'in', label: 'Minimum freeboard', symbol: '', value: r.minFb, units: 'ft', note: 'DDOT §33.14.5.5: 3 in' }));
  add(ccL({ key: 'freeboard', cell: 'cs', label: 'Freeboard', symbol: 'FB',
    equation: 'FB = MIN(El_sw, El_cc) − (El_surf + d_pond + h_15)   (template col BD)',
    substituted: fb == null ? 'Surface or containment elevation blank'
      : `MIN(${ccN(g.sidewalkElev)}, ${ccN(g.curbCutElev)}) − (${ccN(g.topElev)} + ${ccN(cuZ(g.dPond))} + ${ccN(cuZ(g.head15))})`,
    value: fb, units: 'ft', check: fb == null ? 'WARN' : fb >= r.minFb ? 'OK' : 'NG' }));

  const { shared, footprintArea } = ccFootprintLines(ctx, bmp, g, r, add);

  const avResult = ccAvBio({ subType: bmp.subType, r, saCda, dPond: g.dPond, dMedia: g.dMedia,
    dGravel: g.dGravel, ksat, sv: model.values.sv, saBot, saTop: g.saTop, dSump, freeboard: fb,
    shared, footprintArea, cleanouts: g.cleanouts });
  return { lines, inputs, avResult };
}

export function ccAvSwale(f) {
  const r = f.r;
  if (cuZ(f.saCda) < r.saCdaMin) return AV.SA_MIN;
  if (cuZ(f.saCda) > r.saCdaMax) return AV.SA_MAX;
  if (Math.abs(cuZ(f.hCd) - cuZ(f.dPond)) > 0.01) return AV.HCD;
  if (cuZ(f.dMedia) < r.minMedia) return AV.MEDIA;
  if (cuZ(f.dGravel) < r.minGravel) return AV.GRAVEL;
  if (f.freeboard != null && f.freeboard < r.minFb) return AV.FB;
  const fp = ccFootprint(f);
  if (fp) return fp;
  if (f.freeboard == null) return AV.FB_NOT;
  if (cuZ(f.cleanouts) < r.minCleanouts) return AV.CLEANOUT;
  if (f.method === 'Actual' && f.slope != null && f.slope <= 0) return AV.NO_WEDGE;
  // Template quirk: BX = "" > max_slope is TRUE in Excel.
  if (f.slope == null || f.slope > r.maxSlope) return AV.SLOPE;
  return AV.OK;
}

export function ccAvPp(f) {
  if (f.td != null && f.td > 2) return AV.TD;
  if (cuZ(f.dp) < f.r.minGravel) return AV.PP_GRAVEL;
  if (f.shared) return AV.SHARED;
  return AV.OK;
}

function ccChecksSwale(ctx, bmp, model) {
  const g = bmp.swale;
  const r = sizingRulesFor(bmp);
  const lines = [];
  const inputs = {};
  const add = (l) => { lines.push(l); if (l.cell === 'in') inputs[l.key] = l.value; };
  const { saCda } = ccCommonStack(ctx, bmp, g, r, add);

  const hcdOk = Math.abs(cuZ(g.checkDamHeight) - cuZ(g.dPond)) <= 0.01;
  add(ccL({ key: 'chkHcd', cell: 'cs', label: 'Check-dam height equals ponding depth', symbol: 'H_cd',
    equation: '|H_cd − d_pond| ≤ 0.01 ft', substituted: `|${ccN(cuZ(g.checkDamHeight))} − ${ccN(cuZ(g.dPond))}|`,
    value: cuZ(g.checkDamHeight), units: 'ft', check: hcdOk ? 'OK' : 'NG' }));
  add(ccPondRangeLine(g, "'3.9 O-2 Dry Swale' E36"));

  const fb = drySwaleFreeboardFt({ invUs: g.invUs, invDs: g.invDs, checkDamHeight: g.checkDamHeight,
    head15: g.head15, topBankUs: g.topBankUs, topBankDs: g.topBankDs, topUs: g.topUs, topDs: g.topDs,
    curbCutUs: g.curbCutUs, curbCutDs: g.curbCutDs, sidewalkUs: g.sidewalkUs, sidewalkDs: g.sidewalkDs });
  add(ccL({ key: 'minFb', cell: 'in', label: 'Minimum freeboard', symbol: '', value: r.minFb, units: 'ft', note: 'DDOT §33.14.5.5: 3 in' }));
  add(ccL({ key: 'freeboard', cell: 'cs', label: 'Freeboard (lower of the two ends)', symbol: 'FB',
    equation: 'FB = MIN over ends of [MIN(tops at end) − (Inv + H_cd + h_15)]   (template col BZ)',
    substituted: fb == null ? 'Check-dam height, inverts or tops blank'
      : `US ${ccN(g.invUs)} + ${ccN(cuZ(g.checkDamHeight))} + ${ccN(cuZ(g.head15))}; DS ${ccN(g.invDs)} + ${ccN(cuZ(g.checkDamHeight))} + ${ccN(cuZ(g.head15))}`,
    value: fb, units: 'ft', check: fb == null ? 'WARN' : fb >= r.minFb ? 'OK' : 'NG' }));

  const { shared, footprintArea } = ccFootprintLines(ctx, bmp, g, r, add);

  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const slope = isNum(g.length) && isNum(g.invUs) && isNum(g.invDs) && g.length !== 0
    ? (g.invUs - g.invDs) / g.length : null;
  const actual = g.method === 'Actual';
  add(ccL({ key: 'chkWedgeInvert', cell: 'cs', label: 'Wedge needs a falling invert', symbol: 'S',
    equation: 'Actual: S > 0', substituted: actual ? `${ccN(slope, 4)} > 0` : 'DOEE method: not used',
    value: slope, units: 'ft/ft',
    check: !actual ? 'N/A' : (slope != null && slope <= 0) ? 'WARN' : 'OK' }));
  add(ccL({ key: 'maxSlope', cell: 'in', label: 'Maximum slope', symbol: '', value: r.maxSlope, units: 'ft/ft', note: 'PARAMS_BMPSizingRules' }));
  const slopeOk = slope != null && slope <= r.maxSlope;
  add(ccL({ key: 'chkSlope', cell: 'cs', label: 'Longitudinal slope', symbol: 'S',
    equation: 'S ≤ maximum', substituted: `${ccN(slope, 4)} ≤ ${ccN(r.maxSlope, 2)}`,
    value: slope, units: 'ft/ft', check: slopeOk ? 'OK' : 'WARN',
    note: slope == null ? 'Slope blank: the template reports "⚠ Slope > max" (Excel ranks a blank text above numbers)' : '' }));

  const avResult = ccAvSwale({ r, saCda, hCd: g.checkDamHeight, dPond: g.dPond, dMedia: g.dMedia,
    dGravel: g.dGravel, freeboard: fb, shared, footprintArea, saTop: g.saTop, cleanouts: g.cleanouts,
    method: g.method, slope });
  return { lines, inputs, avResult };
}

// Drawdown text and verdict. Standard: official '3.5 Permeable Pavement'
// C63/C64 "Not Applicable" (template col L blank), N/A whatever t_d is.
function ccPpDrawdown(dd, design, ksat) {
  if (dd.applies === false) {
    const na = 'Not applicable (Standard)';
    return { equation: "Not applicable to Standard (official '3.5 Permeable Pavement' C63/C64)",
      substituted: na, chkSubstituted: na, chkValue: 'N/A', chkCheck: 'N/A' };
  }
  const equation = `t_d = ${dd.depthLabel} × η_r / Ksat   (DOEE Eq. 3.3, template col L)`;
  if (dd.value == null) {
    return { equation, substituted: 'Ksat = 0: no drawdown check', chkSubstituted: '—',
      chkValue: 'N/A', chkCheck: 'N/A' };
  }
  const ok = dd.value <= 2;
  return { equation, substituted: `${ccN(dd.depth)} × ${design.nReservoir} / ${ccN(ksat)}`,
    chkSubstituted: `${ccN(dd.value)} ≤ 2`, chkValue: ok ? 'Within time' : 'Not within time',
    chkCheck: ok ? 'OK' : 'NG' };
}

function ccChecksPp(ctx, bmp) {
  const g = bmp.pp;
  const r = sizingRulesFor(bmp);
  const lines = [];
  const inputs = {};
  const add = (l) => { lines.push(l); if (l.cell === 'in') inputs[l.key] = l.value; };
  const design = ctx.params.bmpDesign[`${bmp.type} / ${bmp.subType}`];
  const ksat = cuZ(bmpKsat(bmp, ctx.cdas, ctx.params));
  const dd = ppDrawdownDays({ subType: bmp.subType, dReservoir: g.dReservoir, dSump: g.dSump,
    nReservoir: design.nReservoir, ksat });
  // Standard: official '3.5 Permeable Pavement' C63/C64 "Not Applicable";
  // template col L is blank, so neither the drawdown line nor AV tests it.
  const tdLines = ccPpDrawdown(dd, design, ksat);
  add(ccL({ key: 'td', cell: 'cs', label: 'Drawdown time', symbol: 't_d',
    equation: tdLines.equation, substituted: tdLines.substituted, value: dd.value, units: 'd' }));
  add(ccL({ key: 'maxTd', cell: 'in', label: 'Maximum drawdown time', symbol: '', value: 2, units: 'd',
    note: "Official '3.5 Permeable Pavement': within 2 days" }));
  add(ccL({ key: 'chkTd', cell: 'cs', label: 'Drawdown within 2 days', symbol: '',
    equation: 't_d ≤ 2 d', substituted: tdLines.chkSubstituted, value: tdLines.chkValue, units: '',
    check: tdLines.chkCheck }));
  add(ccL({ key: 'minGravel', cell: 'in', label: 'Minimum reservoir depth', symbol: '', value: r.minGravel, units: 'ft', note: 'PARAMS_BMPSizingRules' }));
  add(ccL({ key: 'chkReservoir', cell: 'cs', label: 'Reservoir depth', symbol: 'dp',
    equation: 'dp ≥ minimum', substituted: `${ccN(cuZ(g.dReservoir))} ≥ ${ccN(r.minGravel)}`,
    value: cuZ(g.dReservoir), units: 'ft', check: cuZ(g.dReservoir) >= r.minGravel ? 'OK' : 'NG' }));
  const shared = ctx.shared.has(bmp);
  add(ccL({ key: 'sharedCda', cell: 'in', label: 'CDA shared with another BMP', symbol: '',
    value: shared ? 'Y' : 'N', units: 'Y/N', check: shared ? 'WARN' : 'OK', note: 'One CDA per structural BMP' }));
  return { lines, inputs, avResult: ccAvPp({ r, td: dd.value, dp: g.dReservoir, shared }) };
}

// Template AV for the newer types: the first ✗ rule (Type Check CY), the
// shared CDA, then the first ⚠ rule (CZ), else "—". `warnings` are the
// engine's warning texts for the BMP (rule message, then " — " and detail).
export function ccAvTypeChecks(warnings, shared) {
  const heads = warnings.map(w => w.split(' — ')[0]);
  return heads.find(h => h.startsWith('✗'))
    ?? (shared ? AV.SHARED : heads.find(h => h.startsWith('⚠')) ?? AV.NONE);
}

const ccIsNum = (v) => typeof v === 'number' && Number.isFinite(v);

// Shared CDA and "BMP" land cover vs the plan area `sa` (template
// footprint_rules on the newer types: ⚠ only).
function ccTypeFootprintLines(ctx, bmp, sa, saLabel, add) {
  const shared = ctx.shared.has(bmp);
  add(ccL({ key: 'sharedCda', cell: 'in', label: 'CDA shared with another BMP', symbol: '',
    value: shared ? 'Y' : 'N', units: 'Y/N', check: shared ? 'WARN' : 'OK', note: 'One CDA per structural BMP' }));
  const fp = ccFootprintArea(ctx, bmp);
  const fpOk = fp !== 0 && !(ccIsNum(sa) && Math.abs(fp - sa) > 1);
  add(ccL({ key: 'footprintArea', cell: 'in', label: 'CDA "BMP" land cover', symbol: 'A_BMP',
    value: fp, units: 'sf', check: fpOk ? 'OK' : 'WARN',
    note: fp === 0 ? 'No BMP land cover in the CDA' : `Should equal ${saLabel} = ${ccN(sa, 0)} sf (±1)` }));
  return shared;
}

// Green Roof: the template's Type Check rules (official '3.2' E30 and
// Guidebook §3.2.1), the rules of greenRoofWarnings.
function ccChecksGr(ctx, bmp) {
  const g = bmp.greenRoof;
  const lines = [];
  const inputs = {};
  const add = (l) => { lines.push(l); if (l.cell === 'in') inputs[l.key] = l.value; };
  const cda = cuCdaInfo(ctx.cdas, bmp);
  add(ccL({ key: 'chkSa', cell: 'cs', label: 'Green roof area entered', symbol: 'SA',
    equation: 'SA is a number', substituted: ccIsNum(g.sa) ? ccN(g.sa, 0) : 'blank',
    value: ccIsNum(g.sa) ? g.sa : null, units: 'sf', check: ccIsNum(g.sa) ? 'OK' : 'NG' }));
  add(ccL({ key: 'minD', cell: 'in', label: 'Minimum media depth', symbol: '', value: GR_MIN_MEDIA_IN, units: 'in',
    note: "Official '3.2' E30 / Eq. 3.1" }));
  const dOk = ccIsNum(g.d) && g.d >= GR_MIN_MEDIA_IN;
  add(ccL({ key: 'chkD', cell: 'cs', label: 'Media depth', symbol: 'd',
    equation: 'd ≥ minimum', substituted: ccIsNum(g.d) ? `${ccN(g.d)} ≥ ${GR_MIN_MEDIA_IN}` : 'blank',
    value: ccIsNum(g.d) ? g.d : null, units: 'in', check: dOk ? 'OK' : 'NG' }));
  const eta1 = g.eta1 ?? null;
  const etaOk = !(typeof eta1 === 'number' && eta1 <= 0);
  add(ccL({ key: 'chkEta1', cell: 'cs', label: 'Media maximum water retention', symbol: 'ŋ1',
    equation: 'ŋ1 > 0', substituted: eta1 == null ? `DOEE default ${GR_ETA1_DEFAULT}` : `${eta1} > 0`,
    value: eta1 ?? GR_ETA1_DEFAULT, units: '', check: etaOk ? 'OK' : 'WARN', note: 'DOEE baseline is 0.10 (official C31)' }));
  const cover = cda?.cover || {};
  const imp = GR_IMPERVIOUS_LAND_USES.reduce((s, lu) => s + cuZ(cover[lu]), 0);
  add(ccL({ key: 'aImpCda', cell: 'in', label: 'CDA impervious cover', symbol: 'A_imp', value: imp, units: 'sf',
    note: `CDA_Proposed Impervious Vehicular + Non-Vehicular, ${bmp.cdaId || 'no CDA'}` }));
  const ratioOk = !(ccIsNum(g.sa) && imp > g.sa);
  add(ccL({ key: 'chkCdaRatio', cell: 'cs', label: 'Impervious CDA to roof area', symbol: '',
    equation: 'A_imp ≤ SA (1:1, Guidebook §3.2.1)', substituted: `${ccN(imp, 0)} ≤ ${ccN(g.sa, 0)}`,
    value: imp, units: 'sf', check: ratioOk ? 'OK' : 'WARN',
    note: 'Warning only: the Max BMP Credit is not reduced' }));
  const shared = ccTypeFootprintLines(ctx, bmp, g.sa, 'SA', add);
  return { lines, inputs, avResult: ccAvTypeChecks(greenRoofWarnings(bmp, cda, ctx.cdas), shared) };
}

// Infiltration: the template's Type Check rules (official '3.8' C47 / C48 /
// E43, Guidebook §3.8.1 / §3.8.4), the rules of infiltrationWarnings.
function ccChecksInf(ctx, bmp) {
  const lines = [];
  const inputs = {};
  const add = (l) => { lines.push(l); if (l.cell === 'in') inputs[l.key] = l.value; };
  const inp = infiltrationInputs(bmp, ctx.cdas, ctx.params);
  const cda = cuCdaInfo(ctx.cdas, bmp);
  const trench = bmp.subType === INF_TRENCH_SUBTYPE;
  const basin = bmp.subType === INF_BASIN_SUBTYPE;
  const k = cuZ(inp.ksat), n = cuZ(inp.etaR);
  add(ccL({ key: 'chkSa', cell: 'cs', label: 'Infiltration area entered', symbol: 'SA',
    equation: 'SA is a number', substituted: ccIsNum(inp.sa) ? ccN(inp.sa, 0) : 'blank',
    value: ccIsNum(inp.sa) ? inp.sa : null, units: 'sf', check: ccIsNum(inp.sa) ? 'OK' : 'NG' }));
  add(ccL({ key: 'chkD', cell: 'cs', label: 'Depth entered', symbol: 'd',
    equation: 'd is a number', substituted: ccIsNum(inp.d) ? ccN(inp.d) : 'blank',
    value: ccIsNum(inp.d) ? inp.d : null, units: 'ft', check: ccIsNum(inp.d) ? 'OK' : 'NG' }));
  add(ccL({ key: 'ksatMin', cell: 'in', label: 'Minimum Ksat', symbol: '', value: INF_MIN_KSAT, units: 'ft/d',
    note: "Official '3.8' E43: must exceed 0.1 ft/day" }));
  add(ccL({ key: 'chkKsat', cell: 'cs', label: 'Infiltration rate', symbol: 'Ksat',
    equation: 'Ksat ≥ 0.1 ft/d', substituted: `${ccN(k)} ≥ ${INF_MIN_KSAT}`,
    value: k, units: 'ft/d', check: k >= INF_MIN_KSAT ? 'OK' : 'NG' }));
  add(ccL({ key: 'chkEta', cell: 'cs', label: 'Stone porosity is positive', symbol: 'η_r',
    equation: 'Trench: η_r > 0', substituted: trench ? `${n} > 0` : 'Basin: not used',
    value: trench ? n : 'N/A', units: '', check: trench ? (n > 0 ? 'OK' : 'NG') : 'N/A' }));
  add(ccL({ key: 'chkEtaPct', cell: 'cs', label: 'Stone porosity entered as a decimal', symbol: 'η_r',
    equation: 'Trench: η_r ≤ 1', substituted: trench ? `${n} ≤ 1` : 'Basin: not used',
    value: trench ? n : 'N/A', units: '', check: trench ? (n > 1 ? 'WARN' : 'OK') : 'N/A' }));
  const dm = infiltrationDmax({ subType: bmp.subType, ksat: inp.ksat, etaR: inp.etaR, d: inp.d });
  add(ccL({ key: 'dmax', cell: 'cs', label: 'Maximum depth (72-hour drawdown)', symbol: 'd_max',
    equation: basin ? 'd_max = Ksat × t_d   (DOEE Eq. 3.15, official C47)' : 'd_max = Ksat × t_d / η_r   (DOEE Eq. 3.11, official C47)',
    substituted: dm.value == null ? 'η_r = 0: not computed'
      : basin ? `${ccN(k)} × ${INF_TD_DAYS}` : `${ccN(k)} × ${INF_TD_DAYS} / ${n}`,
    value: dm.value, units: 'ft' }));
  const within = dm.withinRange;
  add(ccL({ key: 'chkDmax', cell: 'cs', label: 'Depth within the 72-hour maximum', symbol: 'd',
    equation: 'd ≤ d_max   (official C48)',
    substituted: within == null ? 'not checked' : `${ccN(inp.d)} ≤ ${ccN(dm.value)}`,
    value: within == null ? 'N/A' : within ? 'Within range' : 'Out of Range', units: '',
    check: within == null ? 'N/A' : within ? 'OK' : 'NG' }));
  add(ccL({ key: 'maxPond', cell: 'in', label: 'Maximum basin ponding depth', symbol: '', value: INF_BASIN_MAX_POND_FT,
    units: 'ft', note: 'Guidebook §3.8.4: 24 in' }));
  const pondOk = !(ccIsNum(inp.d) && inp.d > INF_BASIN_MAX_POND_FT);
  add(ccL({ key: 'chkBasinPond', cell: 'cs', label: 'Basin ponding depth', symbol: 'd',
    equation: 'Basin: d ≤ maximum', substituted: basin ? `${ccN(inp.d)} ≤ ${INF_BASIN_MAX_POND_FT}` : 'Trench: not used',
    value: basin ? cuZ(inp.d) : 'N/A', units: basin ? 'ft' : '', check: basin ? (pondOk ? 'OK' : 'WARN') : 'N/A' }));
  const daSf = cda ? cda.postIn : 0;
  const maxCda = INF_CDA_MAX_AC * SQFT_PER_ACRE;
  add(ccL({ key: 'daSf', cell: 'in', label: 'CDA area', symbol: 'A_CDA', value: daSf, units: 'sf',
    note: `CDA_Proposed total, ${bmp.cdaId || 'no CDA'}` }));
  add(ccL({ key: 'maxCdaSf', cell: 'in', label: 'CDA area limit', symbol: '', value: maxCda, units: 'sf',
    note: 'Guidebook §3.8.1: under 2 ac' }));
  add(ccL({ key: 'chkCda', cell: 'cs', label: 'CDA area', symbol: 'A_CDA',
    equation: 'A_CDA < 2 ac', substituted: `${ccN(daSf, 0)} < ${ccN(maxCda, 0)}`,
    value: daSf, units: 'sf', check: daSf >= maxCda ? 'WARN' : 'OK' }));
  const shared = ccTypeFootprintLines(ctx, bmp, inp.sa, 'SA', add);
  return { lines, inputs, avResult: ccAvTypeChecks(infiltrationWarnings(bmp, cda, ctx.cdas, ctx.params), shared) };
}

const CC_KIND = { bio: ccChecksBio, swale: ccChecksSwale, pp: ccChecksPp, gr: ccChecksGr, inf: ccChecksInf };

export function buildChecks(ctx, bmp, i, kind, model) {
  const out = CC_KIND[kind](ctx, bmp, model);
  // Template AV: a BMP with no CDA and nothing routed in (CF = "") earns no
  // retention, and that is reported before any other rule.
  if (ctx.train[i]?.maxToBmp == null) out.avResult = bmp.cdaId ? AV.CDA_NOT_LISTED : AV.NO_CDA;
  out.lines.push(ccL({ key: 'av', cell: 'cs', label: 'Template Sizing Check (BMP col AV)', symbol: '',
    equation: 'First failing rule above, in the template order; ✓ when none fails',
    value: ctx.legacy ? null : out.avResult, units: '',
    check: ctx.legacy ? null : avVerdict(out.avResult),
    note: ctx.legacy ? 'Old BMP layout: the template rules have changed since; not reproduced'
      : 'The DOEE spreadsheet is the authoritative compliance source' }));
  return {
    section: { id: 'checks', title: SECTION_TITLES.checks, lines: out.lines },
    inputs: out.inputs,
    avResult: ctx.legacy ? null : out.avResult,
  };
}
