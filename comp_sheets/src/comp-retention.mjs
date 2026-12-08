// Retention section: storage (per BMP type), structural Rv, and the
// treatment-train cap from the official General Retention Compliance
// Calculator '2. BMP Data' (P, Q, R, T, U). Values come from the engine.
import { bioSizingSv, ppSizingSv, ppRetentionValue, PP_TF_DAYS, DOEE_MAX_CREDIT_RV } from './calc.mjs';
import { bmpDesignFor, bmpKsat, cdaCoverByLandUse } from './aggregate.mjs';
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

// Storage builders: (bmp, design, ctx, o) → lines (must include sv and rvStruct).
// Tasks 11 and 12 add 'pp' and 'swale'.
function crStoragePp(bmp, design, ctx, o) {
  const g = bmp.pp;
  const k = cuZ(bmpKsat(bmp, ctx.cdas, ctx.params));
  const Ap = cuZ(g.sa), dp = cuZ(g.dReservoir), ds = cuZ(g.dSump), nr = cuZ(design.nReservoir);
  const sv = ppSizingSv({ sa: Ap, dReservoir: dp, nReservoir: nr, ksat: k }).value;
  const rv = ppRetentionValue({ subType: bmp.subType, sa: Ap, dSump: ds, nReservoir: nr, ksat: k,
    sv, retMultiplier: design.retMultiplier }).value;
  const ud = bmp.subType === 'Underdrained Enhanced';
  return [
    crL({ key: 'sv', cell: 'cs', label: 'Storage volume (DOEE Eq. 3.4)', symbol: 'Sv',
      equation: 'Sv = Ap × (dp × η_r + Ksat × t_f)',
      substituted: `${crN(Ap, 0)} × (${crN(dp)} × ${nr} + ${k} × ${PP_TF_DAYS})`, value: sv, units: 'cf',
      note: "Official '3.5 Permeable Pavement' C65" }),
    ud
      ? crL({ key: 'rvStruct', cell: 'cs', label: 'Retention value of the BMP', symbol: 'Rv',
          equation: 'Rv = Ap × (d_sump × η_r + Ksat × t_f) + 5 × Ap / 100',
          substituted: `${crN(Ap, 0)} × (${crN(ds)} × ${nr} + ${k} × ${PP_TF_DAYS}) + 5 × ${crN(Ap, 0)} / 100`,
          value: rv, units: 'cf', note: "Official '3.5 Permeable Pavement' C67 (Underdrained Enhanced)" })
      : crRvStructLine(sv, design, rv),
  ];
}

const CR_STORAGE = {
  bio: (bmp, design, ctx, o) => [
    ...crStorageBio(bmp, design),
    crRvStructLine(o.sv, design, o.structuralRv),
    crDSumpLine(bmp.bio),
  ],
  pp: crStoragePp,
};

export function buildRetention(ctx, bmp, i, kind) {
  const design = bmpDesignFor(bmp, ctx.params) || {};
  const o = ctx.train[i];
  const storage = CR_STORAGE[kind];
  const lines = storage ? storage(bmp, design, ctx, o) : [];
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
    note: capApplies === 'Y' ? 'BMP has a CDA or receives routed volume' : 'No CDA and nothing routed in: no cap (template col AR blank)' }));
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
    equation: capApplies === 'Y' ? 'Rv_applied = MIN(Rv, R) + Rv_trees' : 'Rv_applied = Rv + Rv_trees',
    substituted: capApplies === 'Y'
      ? `MIN(${crN(o.structuralRv, 2)}, ${crN(o.maxToBmp, 2)}) + ${crN(o.treeRv, 2)}`
      : `${crN(o.structuralRv, 2)} + ${crN(o.treeRv, 2)}`,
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
    values: { sv: o.sv, structuralRv: o.structuralRv, treeRv: o.treeRv, P, Q: o.upstreamIn,
              R: o.maxToBmp, rvApplied: o.rvApplied, remaining: o.remaining },
  };
}

