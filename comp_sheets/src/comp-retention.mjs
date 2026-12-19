// Retention section: storage (per BMP type), structural Rv, and the
// treatment-train cap from the official General Retention Compliance
// Calculator '2. BMP Data' (P, Q, R, T, U). Values come from the engine.
import {
  bioSizingSv, drySwaleSizingSv, ppSizingSv, ppRetentionValue, greenRoofSv, PP_TF_DAYS, DOEE_MAX_CREDIT_RV,
  GR_IRRIGATED_FACTOR, GR_IRRIGATED_SUBTYPE, infiltrationSv, INF_TF_DAYS, INF_BASIN_SUBTYPE,
} from './calc.mjs';
import { bmpDesignFor, bmpKsat, cdaCoverByLandUse, infiltrationInputs } from './aggregate.mjs';
import { cuLine, cuNum, cuZ, SECTION_TITLES } from './comp-util.mjs';

// [land use, area key, Rv key, subscript]
export const CR_LAND_USES = [
  ['Natural (Woods)', 'aNatural', 'rvNatural', 'N'],
  ['Compacted (Open Space)', 'aCompacted', 'rvCompacted', 'C'],
  ['Impervious Vehicular', 'aImpVeh', 'rvImpVeh', 'IV'],
  ['Impervious Non-Vehicular', 'aImpNonVeh', 'rvImpNonVeh', 'INV'],
  ['BMP', 'aBmp', 'rvBmp', 'BMP'],
];

const crN = (v, d = 3) => cuNum(v, d);
const crL = (fields) => cuLine('retention', fields);

function crStorageBio(bmp, design) {
  const g = bmp.bio;
  const t = bioSizingSv({
    saTop: g.saTop, saBot: g.saBot, dTopsoil: g.dTopsoil, dMedia: g.dMedia, nMedia: design.nMedia,
    dChoker: g.dChoker, dGravel: g.dGravel, nGravel: design.nGravel, dPond: g.dPond,
  });
  const c = t.components;
  const bot = g.saBot ?? g.saTop;
  return [
    crL({ key: 'saAvg', cell: 'cs', label: 'Average surface area', symbol: 'SA_avg',
      equation: 'SA_avg = (SA_top + SA_bot) / 2',
      substituted: `(${crN(g.saTop, 0)} + ${crN(bot, 0)}) / 2`, value: c.saAvg, units: 'sf' }),
    crL({ key: 'svMedia', cell: 'cs', label: 'Media and gravel storage', symbol: 'Sv_media',
      equation: 'Sv_media = SA_bot × ((d_topsoil + d_media) × η_media + (d_choker + d_gravel) × η_gravel)',
      substituted: `${crN(bot, 0)} × ((${crN(cuZ(g.dTopsoil))} + ${crN(cuZ(g.dMedia))}) × ${design.nMedia} + (${crN(cuZ(g.dChoker))} + ${crN(cuZ(g.dGravel))}) × ${design.nGravel})`,
      value: c.mediaGravelSv, units: 'cf' }),
    crL({ key: 'svPond', cell: 'cs', label: 'Ponding storage', symbol: 'Sv_pond',
      equation: 'Sv_pond = SA_avg × d_pond',
      substituted: `${crN(c.saAvg, 1)} × ${crN(cuZ(g.dPond))}`, value: c.pondSv, units: 'cf' }),
    crL({ key: 'sv', cell: 'cs', label: 'Storage volume (DOEE Eq. 3.5)', symbol: 'Sv',
      equation: 'Sv = Sv_media + Sv_pond',
      substituted: `${crN(c.mediaGravelSv, 2)} + ${crN(c.pondSv, 2)}`, value: t.value, units: 'cf' }),
  ];
}

// Template col Y (bio and swale rows): gravel below the underdrain.
export function crDSumpLine(g) {
  const ud = g.underdrain === 'Y';
  return crL({ key: 'dSump', cell: 'cs', label: 'Gravel below the underdrain', symbol: 'd_sump',
    equation: 'd_sump = IF(UD = "Y", MAX(0, d_gravel − h_UD − Ø_UD / 12), d_gravel)   (template col Y)',
    substituted: ud
      ? `MAX(0, ${crN(cuZ(g.dGravel))} − ${crN(cuZ(g.udHeadspace))} − ${crN(cuZ(g.udDiameterIn))} / 12)`
      : `UD ≠ Y → ${crN(cuZ(g.dGravel))}`,
    value: g.dSump ?? cuZ(g.dGravel), units: 'ft' });
}

export function crRvStructLine(sv, design, rv) {
  return crL({ key: 'rvStruct', cell: 'cs', label: 'Retention value of the BMP', symbol: 'Rv',
    equation: 'Rv = Sv × f_Rv', substituted: `${crN(sv, 2)} × ${design.retMultiplier}`,
    value: rv, units: 'cf', note: 'PARAMS_BMP retention multiplier' });
}

function crStoragePp(bmp, design, ctx, o) {
  const g = bmp.pp;
  const k = cuZ(bmpKsat(bmp, ctx.cdas, ctx.params));
  const Ap = cuZ(g.sa), dp = cuZ(g.dReservoir), ds = cuZ(g.dSump), nr = cuZ(design.nReservoir);
  const sv = ppSizingSv({ sa: Ap, dReservoir: dp, nReservoir: nr, ksat: k }).value;
  const rv = ppRetentionValue({ subType: bmp.subType, sa: Ap, dSump: ds, nReservoir: nr, ksat: k,
    sv, retMultiplier: design.retMultiplier }).value;
  return [
    crL({ key: 'sv', cell: 'cs', label: 'Storage volume (DOEE Eq. 3.4)', symbol: 'Sv',
      equation: 'Sv = Ap × (dp × η_r + Ksat × t_f)',
      substituted: `${crN(Ap, 0)} × (${crN(dp)} × ${nr} + ${k} × ${PP_TF_DAYS})`, value: sv, units: 'cf',
      note: "Official '3.5 Permeable Pavement' C65" }),
    crPpRvLine(bmp.subType, { Ap, ds, nr, k, sv, rv }, design),
  ];
}

// PP Rv line: official '3.5 Permeable Pavement' C67 for Standard and
// Underdrained Enhanced; Sv × f_Rv otherwise.
function crPpRvLine(subType, { Ap, ds, nr, k, sv, rv }, design) {
  const line = (equation, substituted) => crL({ key: 'rvStruct', cell: 'cs',
    label: 'Retention value of the BMP', symbol: 'Rv', equation, substituted, value: rv, units: 'cf',
    note: `Official '3.5 Permeable Pavement' C67 (${subType})` });
  if (subType === 'Standard') return line('Rv = 5 × Ap / 100', `5 × ${crN(Ap, 0)} / 100`);
  if (subType === 'Underdrained Enhanced') {
    return line('Rv = Ap × (d_sump × η_r + Ksat × t_f) + 5 × Ap / 100',
      `${crN(Ap, 0)} × (${crN(ds)} × ${nr} + ${k} × ${PP_TF_DAYS}) + 5 × ${crN(Ap, 0)} / 100`);
  }
  return crRvStructLine(sv, design, rv);
}

// Green Roof: official '3.2 Green Roof' C35 (Guidebook Eq. 3.1), template col CN.
function crStorageGr(bmp) {
  const g = bmp.greenRoof;
  const t = greenRoofSv(g, bmp.subType);
  const f = t.irrigated ? GR_IRRIGATED_FACTOR : 1;
  return [
    crL({ key: 'fIrr', cell: 'cs', label: 'Irrigation factor', symbol: 'f_irr',
      equation: `f_irr = IF(Sub-type = "${GR_IRRIGATED_SUBTYPE}", ${GR_IRRIGATED_FACTOR}, 1)`,
      substituted: `Sub-type = ${bmp.subType || '—'} → ${f}`, value: f, units: '',
      note: "Official '3.2' C34 / C35: × 0.5 when irrigated (only intensive roofs may be irrigated, §3.2.5)" }),
    crL({ key: 'sv', cell: 'cs', label: 'Storage volume (DOEE Eq. 3.1)', symbol: 'Sv',
      equation: 'Sv = SA × ((d × ŋ1) + (DL × ŋ2)) / 12 × f_irr',
      substituted: `${crN(cuZ(g.sa), 0)} × ((${crN(cuZ(g.d))} × ${t.eta1}) + (${crN(cuZ(g.dl))} × ${t.eta2})) / 12 × ${f}`,
      value: t.value, units: 'cf', note: "Official '3.2 Green Roof' C35 (template col CN)" }),
  ];
}

// Infiltration: official '3.8 Infiltration' C49 (Guidebook Eq. 3.12 trench,
// 3.16 basin), template col CW.
function crStorageInf(bmp, ctx) {
  const inp = infiltrationInputs(bmp, ctx.cdas, ctx.params);
  const t = infiltrationSv({ subType: bmp.subType, ...inp });
  const basin = bmp.subType === INF_BASIN_SUBTYPE;
  const A = crN(cuZ(inp.sa), 0), d = crN(cuZ(inp.d)), k = cuZ(inp.ksat), n = cuZ(inp.etaR);
  return [
    crL({ key: 'sv', cell: 'cs', label: `Storage volume (DOEE Eq. ${basin ? '3.16' : '3.12'})`, symbol: 'Sv',
      equation: basin ? 'Sv = SA × (d + Ksat × t_f)' : 'Sv = SA × (η_r × d + Ksat × t_f)',
      substituted: basin ? `${A} × (${d} + ${k} × ${INF_TF_DAYS})` : `${A} × (${n} × ${d} + ${k} × ${INF_TF_DAYS})`,
      value: t.value, units: 'cf', note: "Official '3.8 Infiltration' C49 (template col CW)" }),
  ];
}

export const SWALE_ACTUAL_NOTE =
  'Actual mode replaces DOEE’s SA_avg × d_pond with check-dam wedge storage. The official ' +
  'DOEE SWMP-BMP Calc uses Eq. 3.23; confirm acceptance with the DOEE reviewer. The wedge ' +
  'assumes a rectangular channel of bottom width w_s (side slopes ignored), so it is ' +
  'conservative relative to the trapezoidal section.';

function crStorageSwale(bmp, design) {
  const g = bmp.swale;
  const t = drySwaleSizingSv({
    saTop: g.saTop, saBot: g.saBot, dTopsoil: g.dTopsoil, dMedia: g.dMedia, nMedia: design.nMedia,
    dChoker: g.dChoker, dGravel: g.dGravel, nGravel: design.nGravel, dPond: g.dPond,
    method: g.method, length: g.length, bottomWidth: g.bottomWidth, invUs: g.invUs, invDs: g.invDs,
    checkDamHeight: g.checkDamHeight, checkDamSpacing: g.checkDamSpacing,
  });
  const c = t.components;
  const bot = g.saBot ?? g.saTop;
  const tr = t.pondTrace;
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const slope = isNum(g.length) && isNum(g.invUs) && isNum(g.invDs) && g.length !== 0
    ? (g.invUs - g.invDs) / g.length : null;
  const nCd = isNum(g.length) && isNum(g.checkDamSpacing) && g.checkDamSpacing !== 0
    ? Math.floor(g.length / g.checkDamSpacing) : null;
  const H = g.checkDamHeight, X = g.checkDamSpacing;
  const fullBase = slope != null && slope > 0 && isNum(H) ? H / slope : null;
  const truncated = tr ? tr.truncated : null;
  const actual = t.method === 'Actual';
  return {
    warnings: t.warnings.map(w => `${bmp.name}: ${w}`),
    lines: [
      crL({ key: 'saAvg', cell: 'cs', label: 'Average surface area', symbol: 'SA_avg',
        equation: 'SA_avg = (SA_top + SA_bot) / 2',
        substituted: `(${crN(g.saTop, 0)} + ${crN(bot, 0)}) / 2`, value: c.saAvg, units: 'sf' }),
      crL({ key: 'svMedia', cell: 'cs', label: 'Media and gravel storage', symbol: 'Sv_media',
        equation: 'Sv_media = SA_bot × ((d_topsoil + d_media) × η_media + (d_choker + d_gravel) × η_gravel)',
        substituted: `${crN(bot, 0)} × ((${crN(cuZ(g.dTopsoil))} + ${crN(cuZ(g.dMedia))}) × ${design.nMedia} + (${crN(cuZ(g.dChoker))} + ${crN(cuZ(g.dGravel))}) × ${design.nGravel})`,
        value: c.mediaGravelSv, units: 'cf' }),
      crL({ key: 'svPond', cell: 'cs', label: 'Ponding storage, DOEE', symbol: 'Sv_pond',
        equation: 'Sv_pond = SA_avg × d_pond   (template col CB)',
        substituted: `${crN(c.saAvg, 1)} × ${crN(cuZ(g.dPond))}`, value: c.pondDoee, units: 'cf' }),
      crL({ key: 'svDoee', cell: 'cs', label: 'Storage volume, DOEE Eq. 3.23', symbol: 'Sv_DOEE',
        equation: 'Sv_DOEE = Sv_media + Sv_pond',
        substituted: `${crN(c.mediaGravelSv, 2)} + ${crN(c.pondDoee, 2)}`,
        value: c.mediaGravelSv + c.pondDoee, units: 'cf' }),
      crL({ key: 'slope', cell: 'cs', label: 'Longitudinal slope', symbol: 'S',
        equation: 'S = (Inv_US − Inv_DS) / L_s   (template col BX)',
        substituted: `(${crN(g.invUs)} − ${crN(g.invDs)}) / ${crN(g.length, 1)}`, value: slope, units: 'ft/ft' }),
      crL({ key: 'nCd', cell: 'cs', label: 'Number of check dams', symbol: 'N_cd',
        equation: 'N_cd = FLOOR(L_s / X_cd)   (template col BY)',
        substituted: `FLOOR(${crN(g.length, 1)} / ${crN(X, 1)})`, value: nCd, units: 'ea' }),
      crL({ key: 'fullBase', cell: 'cs', label: 'Full wedge length', symbol: 'H/S',
        equation: 'H/S = H_cd / S', substituted: `${crN(H)} / ${crN(slope, 4)}`, value: fullBase, units: 'ft',
        note: fullBase == null ? 'S ≤ 0 or missing: no wedge'
          : truncated ? `X_cd = ${crN(X, 1)} < H/S: the next dam truncates the wedge` : 'X_cd ≥ H/S: full wedge' }),
      crL({ key: 'wedge', cell: 'cs', label: 'Ponding storage, check-dam wedge', symbol: 'Sv_wedge',
        equation: truncated === false
          ? 'Sv_wedge = N_cd·w_s·H²/(2S)   (template col CC)'
          : 'Sv_wedge = N_cd·w_s·X·(H − S·X/2)   (template col CC)',
        substituted: c.pondWedge == null ? '—'
          : truncated === false
            ? `${nCd}·${crN(g.bottomWidth, 1)}·${crN(H)}²/(2·${crN(slope, 4)})`
            : `${nCd}·${crN(g.bottomWidth, 1)}·${crN(X, 1)}·(${crN(H)} − ${crN(slope, 4)}·${crN(X, 1)}/2)`,
        value: c.pondWedge, units: 'cf',
        note: 'Geometric refinement, not DOEE Eq. 3.23; used only when Swale Method = Actual' }),
      crL({ key: 'sv', cell: 'cs', label: actual ? 'Storage volume, Actual (wedge)' : 'Storage volume, DOEE Eq. 3.23',
        symbol: 'Sv',
        equation: t.pondModel === 'wedge' ? 'Sv = Sv_media + Sv_wedge' : 'Sv = Sv_media + Sv_pond',
        substituted: `${crN(c.mediaGravelSv, 2)} + ${crN(t.pondModel === 'wedge' ? c.pondWedge : c.pondDoee, 2)}`,
        value: t.value, units: 'cf',
        note: actual ? SWALE_ACTUAL_NOTE : 'Template col AO; the DOEE spreadsheet is the authoritative compliance source' }),
    ],
  };
}

// Storage builders: (bmp, design, ctx, o) → { lines (incl. sv and rvStruct), warnings? }.
const CR_STORAGE = {
  bio: (bmp, design, ctx, o) => ({ lines: [
    ...crStorageBio(bmp, design),
    crRvStructLine(o.sv, design, o.structuralRv),
    crDSumpLine(bmp.bio),
  ] }),
  pp: (bmp, design, ctx, o) => ({ lines: crStoragePp(bmp, design, ctx, o) }),
  inf: (bmp, design, ctx, o) => ({ lines: [
    ...crStorageInf(bmp, ctx),
    crRvStructLine(o.sv, design, o.structuralRv),
  ] }),
  gr: (bmp, design, ctx, o) => ({ lines: [
    ...crStorageGr(bmp),
    crRvStructLine(o.sv, design, o.structuralRv),
  ] }),
  swale: (bmp, design, ctx, o) => {
    const s = crStorageSwale(bmp, design);
    return { warnings: s.warnings, lines: [
      ...s.lines,
      crRvStructLine(o.sv, design, o.structuralRv),
      crDSumpLine(bmp.swale),
    ] };
  },
};

export function buildRetention(ctx, bmp, i, kind) {
  const design = bmpDesignFor(bmp, ctx.params) || {};
  const o = ctx.train[i];
  const st = CR_STORAGE[kind](bmp, design, ctx, o);
  const lines = st.lines;
  const inputs = {};
  const add = (l) => { lines.push(l); if (l.cell === 'in') inputs[l.key] = l.value; };

  add(crL({ key: 'treeRv', cell: 'in', label: 'Tree credit on this row', symbol: 'Rv_trees',
    value: o.treeRv, units: 'cf', note: 'BMP col AN; not capped by R' }));

  const cover = cdaCoverByLandUse(ctx.cdas, bmp.cdaId) || {};
  const rvTable = ctx.params?.rv || {};
  const terms = [];
  for (const [lu, aKey, rvKey, sub] of CR_LAND_USES) {
    const rvRaw = rvTable[lu];
    const rv = typeof rvRaw === 'number' && Number.isFinite(rvRaw) ? rvRaw : DOEE_MAX_CREDIT_RV[lu];
    const area = cuZ(cover[lu]);
    add(crL({ key: aKey, cell: 'in', label: `CDA ${lu}`, symbol: `A_${sub}`, value: area, units: 'sf',
      note: `CDA_Proposed, ${bmp.cdaId || 'no CDA'}` }));
    add(crL({ key: rvKey, cell: 'in', label: `Rv coefficient, ${lu}`, symbol: `Rv_${sub}`, value: rv, units: '',
      note: 'PARAMS_Rv' }));
    terms.push(`${rv} × ${crN(area, 0)}`);
  }
  const capApplies = o.maxToBmp == null ? 'N' : 'Y';
  add(crL({ key: 'capApplies', cell: 'in', label: 'Cap applies', symbol: 'cap', value: capApplies, units: 'Y/N',
    note: capApplies === 'Y' ? 'BMP has a CDA or receives routed volume' : 'No CDA and nothing routed in: R = 0, no structural credit (template col AR blank)' }));
  const P = o.hasCap ? o.maxCredit : 0;
  add(crL({ key: 'P', cell: 'cs', label: 'Max BMP credit from own CDA', symbol: 'P',
    equation: 'P = 1.7 / 12 × (Rv_N·A_N + Rv_C·A_C + Rv_IV·A_IV + Rv_INV·A_INV + Rv_BMP·A_BMP)',
    substituted: `1.7 / 12 × (${terms.join(' + ')})`, value: P, units: 'cf',
    note: "Official General Retention '2. BMP Data' col P (template col AR)" }));
  const parts = o.upstreamParts || [];
  add(crL({ key: 'qUpstream', cell: 'in', label: 'Volume routed in from upstream', symbol: 'Q',
    value: o.upstreamIn, units: 'cf',
    note: parts.length ? `Σ U of ${parts.map(p => `${p.name} (${crN(p.cf, 2)})`).join(', ')}` : 'No upstream BMP routes here' }));
  add(crL({ key: 'upstreamBmps', cell: 'in', label: 'Upstream BMPs', symbol: '',
    value: parts.length ? parts.map(p => p.name).join(', ') : '—', units: '' }));
  add(crL({ key: 'R', cell: 'cs', label: 'Max volume to this BMP', symbol: 'R',
    equation: 'R = P + Q', substituted: `${crN(P, 2)} + ${crN(o.upstreamIn, 2)}`,
    value: o.maxToBmp, units: 'cf', note: 'Template col CF' }));
  add(crL({ key: 'rvApplied', cell: 'cs', label: 'Retention credit applied', symbol: 'Rv_applied',
    equation: capApplies === 'Y' ? 'Rv_applied = MIN(Rv, R) + Rv_trees' : 'Rv_applied = 0 + Rv_trees (no CDA: R = 0)',
    substituted: capApplies === 'Y'
      ? `MIN(${crN(o.structuralRv, 2)}, ${crN(o.maxToBmp, 2)}) + ${crN(o.treeRv, 2)}`
      : `0 + ${crN(o.treeRv, 2)}`,
    value: o.rvApplied, units: 'cf', note: 'Template col AS' }));
  add(crL({ key: 'remaining', cell: 'cs', label: 'Volume passed downstream', symbol: 'U',
    equation: 'U = MAX(R − Rv, 0)',
    substituted: capApplies === 'Y' ? `MAX(${crN(o.maxToBmp, 2)} − ${crN(o.structuralRv, 2)}, 0)` : '—',
    value: o.remaining, units: 'cf', note: 'Template col CG' }));
  add(crL({ key: 'downstream', cell: 'in', label: 'Downstream BMP', symbol: 'X',
    value: o.downstream ?? '—', units: '', note: 'Template col CD' }));
  add(crL({ key: 'trainCheck', cell: 'in', label: 'Train Check', symbol: '',
    value: o.trainCheck || '—', units: '', note: 'Template col CH' }));

  return {
    section: { id: 'retention', title: SECTION_TITLES.retention, lines },
    inputs,
    warnings: st.warnings || [],
    values: { sv: o.sv, structuralRv: o.structuralRv, treeRv: o.treeRv, P, Q: o.upstreamIn,
              R: o.maxToBmp, rvApplied: o.rvApplied, remaining: o.remaining },
  };
}

