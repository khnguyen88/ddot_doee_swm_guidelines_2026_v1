// src/aggregate.mjs — reusable per-SDA retention aggregator.
// Pure function; no DOM, no SheetJS. Shared by MEP, Compliance, Executive Summary pages
// so Rv-applied is computed in exactly one place.

import {
  ppSizingSv, ppRetentionValue, bioSizingSv, drySwaleSizingSv, rvFromSv, disconnectionRv, greenRoofSv, infiltrationSv,
  maxBmpCredit, treeRetentionCredit, defaultKsat,
  compositeCn, scsRunoffDepth, tr55UnitPeakDischarge, tr55PeakDischargeCfs, tcFinalMin,
  LAND_USE_TO_DETENTION_KEY, SQFT_PER_SQMI, DEFAULT_TC_HR,
  detentionBmpAdjustedQ, detentionBmpAdjustedCn, detentionBmpRequired,
  swrvVolume,
} from './calc.mjs';

// Sorts by the first run of digits, so SDA-2 precedes SDA-10; non-numeric ids compare as 0.
const _idNum = (s) => Number(String(s).replace(/\D+/g, '')) || 0;

// BMP types whose design values come from PARAMS_BMP / PARAMS_BMP2
// (template J/S/Z/AP) — exactly the types of the template's BMP_PARAM_ROWS
// (tests/param-types-sync.test.mjs).
export const PARAM_BMP_TYPES = new Set(['Permeable Pavement', 'Bioretention', 'Dry Swale', 'Wet Swale',
  'Grass Channel', 'Rainwater Harvesting', 'Impervious Surface Disconnection', 'Green Roof', 'Infiltration']);

// Template _ifs_bmp_param: the PARAMS_BMP row whose Type AND Sub-Type match
// exactly (Dry / Wet Swale use sub-type "—"). No row → null: the template
// returns "" for ηr / η_media / η_gravel / multiplier, so Sv and Rv are 0.
export function bmpDesignFor(bmp, params) {
  if (!PARAM_BMP_TYPES.has(bmp.type)) return null;
  return (params.bmpDesign || {})[`${bmp.type} / ${bmp.subType ?? ''}`] || null;
}

// Warning for a PARAMS-driven BMP whose Type / Sub-Type has no PARAMS_BMP row.
export function bmpParamWarning(bmp, params) {
  if (!PARAM_BMP_TYPES.has(bmp.type) || bmpDesignFor(bmp, params)) return null;
  return `${bmp.name}: Type/Sub-Type '${bmp.type} / ${bmp.subType ?? ''}' not in PARAMS — no credit`;
}

function _designFor(bmp, params) {
  return bmpDesignFor(bmp, params);
}

// Ksat used by the template: the typed value, else the HSG default (cols I / AB).
function _ksatFor(bmp, sub, cdaRows, params) {
  if (sub && typeof sub.ksat === 'number') return sub.ksat;
  return defaultKsat({
    bmpType: bmp.type, subType: bmp.subType, cdaId: bmp.cdaId ?? null,
    cdaRows, ksatTable: params.ksatByHsg,
  });
}

// Mirrored by populator/src/mappings/bmp-sv.mjs infiltrationInputs.
// Infiltration inputs the template's CV / CW use (cols CR..CU): SA / d as
// entered (null when blank), Ksat entered (CT), else the HSG default, and ηr
// entered (CU), else the PARAMS_BMP2 n_reservoir of the row's sub-type.
// Parse's invalid marker (text) is passed through. ksatDefault / etaRDefault
// say whether the default is in use.
export function infiltrationInputs(bmp, cdas, params) {
  const i = bmp.infiltration || {};
  const ksatDefault = i.ksat == null;
  const etaRDefault = i.etaR == null;
  const design = _designFor(bmp, params);
  return {
    sa: i.sa ?? null,
    d: i.d ?? null,
    ksat: ksatDefault ? defaultKsat({
      bmpType: bmp.type, subType: bmp.subType, cdaId: bmp.cdaId ?? null,
      cdaRows: cdas, ksatTable: params.ksatByHsg,
    }) : i.ksat,
    etaR: etaRDefault ? (design?.nReservoir ?? null) : i.etaR,
    ksatDefault,
    etaRDefault,
  };
}

// Raw storage volume (CF) for a BMP — template col AO (Sv Total).
// Trees carry no Sv — only tree Rv credit. An unmatched Type / Sub-Type has
// Sv 0 (K / AC error to 0), except Wet Swale whose AG = pool + ED needs no
// PARAMS value.
function _svForBmp(bmp, params, cdaRows = []) {
  const design = _designFor(bmp, params);
  if (bmp.type === 'Wet Swale' && bmp.wetSwale) {
    return (bmp.wetSwale.poolVol || 0) + (bmp.wetSwale.edVol || 0);
  }
  if (!design) return 0;
  if (bmp.type === 'Permeable Pavement' && bmp.pp) {
    return ppSizingSv({
      sa: bmp.pp.sa, dReservoir: bmp.pp.dReservoir, nReservoir: design.nReservoir,
      ksat: _ksatFor(bmp, bmp.pp, cdaRows, params),
    }).value;
  }
  if (bmp.type === 'Bioretention' && bmp.bio) {
    const b = bmp.bio;
    return bioSizingSv({
      saTop: b.saTop, saBot: b.saBot, dTopsoil: b.dTopsoil, dMedia: b.dMedia,
      nMedia: design.nMedia, dChoker: b.dChoker, dGravel: b.dGravel,
      nGravel: design.nGravel, dPond: b.dPond,
    }).value;
  }
  if (bmp.type === 'Dry Swale' && bmp.swale) {
    const s = bmp.swale;
    return drySwaleSizingSv({
      saTop: s.saTop, saBot: s.saBot, dTopsoil: s.dTopsoil, dMedia: s.dMedia,
      nMedia: design.nMedia, dChoker: s.dChoker, dGravel: s.dGravel,
      nGravel: design.nGravel, dPond: s.dPond, method: s.method,
      length: s.length, bottomWidth: s.bottomWidth, invUs: s.invUs, invDs: s.invDs,
      checkDamHeight: s.checkDamHeight, checkDamSpacing: s.checkDamSpacing,
    }).value;
  }
  // Grass Channel: Sv = the design-storm volume (template AO's CX term,
  // gated on a PARAMS row like every other term).
  if (bmp.type === 'Grass Channel' && bmp.grassChannel) {
    const v = bmp.grassChannel.sv;
    return typeof v === 'number' && Number.isFinite(v) ? v : 0;
  }
  // Rainwater Harvesting: Sv = the RWH calculator's Sv (template AO's CO
  // term); blank → 0.
  if (bmp.type === 'Rainwater Harvesting' && bmp.rwh) {
    const v = bmp.rwh.sv;
    return typeof v === 'number' && Number.isFinite(v) ? v : 0;
  }
  // Impervious Surface Disconnection: Sv = the Rv rate·SAp/100 (template
  // AO's CQ term, official '3.4' D26:D29); blank SAp → 0.
  if (bmp.type === 'Impervious Surface Disconnection' && bmp.disc) {
    return disconnectionRv(bmp.subType, bmp.disc.sap).value;
  }
  // Green Roof: Sv = '3.2' C35 (Eq. 3.1, × 0.5 on Intensive Irrigated) —
  // template AO's CN term.
  if (bmp.type === 'Green Roof' && bmp.greenRoof) {
    return greenRoofSv(bmp.greenRoof, bmp.subType).value;
  }
  // Infiltration: Sv = '3.8' C49 (Eqs. 3.12 / 3.16) — template AO's CW term.
  if (bmp.type === 'Infiltration' && bmp.infiltration) {
    return infiltrationSv({ subType: bmp.subType, ...infiltrationInputs(bmp, cdaRows, params) }).value;
  }
  return 0;
}

// CDA post land cover (CDA_Proposed col E, Within LOD) summed by land use:
// every CDA row with this id. null when the BMP has no CDA or the CDA has
// no rows (template BMP col AR = "").
export function cdaCoverByLandUse(cdas, cdaId) {
  if (!cdaId) return null;
  const rows = (cdas || []).filter(c => c.cdaId === cdaId);
  if (!rows.length) return null;
  const out = {};
  for (const c of rows) {
    if (!c.landUse) continue;
    out[c.landUse] = (out[c.landUse] || 0) + ((c.postIn ?? c.areaIn) || 0);
  }
  return out;
}

// Template cols AO..AR for one BMP row, before any treatment-train routing:
// Sv, structural Rv, tree credit, Max BMP Credit (own-CDA P).
function _bmpBase(bmp, cdas, params) {
  const design = _designFor(bmp, params);
  const sv = _svForBmp(bmp, params, cdas);
  const treeRv = bmp.trees ? treeRetentionCredit(bmp.trees, params.treeCredits || {}).value : 0;
  let structuralRv = 0;
  if (!design) {
    structuralRv = 0;   // AP = "" → AO·N(AP) = 0
  } else if (bmp.type === 'Permeable Pavement' && bmp.pp) {
    structuralRv = ppRetentionValue({
      subType: bmp.subType, sa: bmp.pp.sa, dSump: bmp.pp.dSump,
      nReservoir: design.nReservoir, ksat: _ksatFor(bmp, bmp.pp, cdas, params),
      sv, retMultiplier: design.retMultiplier,
    }).value;
  } else if (design) {
    structuralRv = rvFromSv(sv, design.retMultiplier || 0).value;
  }
  // AQ: structural Rv + tree credit (tree credit kept even with no multiplier).
  const rvUncapped = structuralRv + treeRv;
  // AR: Max BMP Credit = 1.7″ runoff from the CDA land cover (official
  // '2. BMP Data' col P). No CDA → "" (hasCap false).
  const cover = cdaCoverByLandUse(cdas, bmp.cdaId);
  const hasCap = cover != null;
  const maxCredit = hasCap ? maxBmpCredit(cover, params?.rv).value : 0;
  return { sv, structuralRv, treeRv, rvUncapped, maxCredit, hasCap,
           warning: bmpParamWarning(bmp, params) };
}

// ─── Treatment trains (template BMP cols CD..CH) ────────────────────────────
// Official DOEE General Retention Compliance Calculator, '2. BMP Data':
//   P = own-CDA 1.7″ runoff (col AR)       Q = Σ U of BMPs whose X = this BMP
//   R = P + Q (col CF)                      T = MIN(Rv, R); trees uncapped
//   U = MAX(R − T, 0) (col CG)              X = Downstream BMP (col CD)
// Only rows whose Train Check (col CH) is ✓ route volume. Self-routed rows
// and loop members receive nothing. A BMP with no CDA gets R = Q when a ✓
// row routes to it, else R = 0: no structural credit (DOEE T = MIN(Rv, R)).
// Names match case-insensitively (Excel).
export const TRAIN = {
  OK:          '✓',
  SELF:        '⚠ Downstream BMP is itself',
  NOT_FOUND:   '⚠ Downstream BMP not found',
  NOT_UNIQUE:  '⚠ Downstream BMP name not unique',
  LOOP:        '⚠ Treatment-train loop',
  TREE_SENDER: '⚠ Tree rows do not route downstream',
  TREE_TARGET: '⚠ Downstream BMP is a tree row',
};
const TRAIN_TREE_TYPES = new Set(['Planted Trees', 'Preserve Trees']);
// DOEE '2. BMP Data' tree rows, in PARAMS_Trees order: a tree BMP's own row
// holds its first tree class (count × credit); each further class is a row.
const DOEE_TREE_ORDER = [
  ['plantedSmall', 'T-1 Small'], ['plantedLarge', 'T-1 Large'],
  ['preservedSmall', 'T-2 Small'], ['preservedLarge', 'T-2 Large'],
  ['preservedSpecial', 'T-2 Special'], ['preservedHeritage', 'T-2 Heritage'],
];
function _firstTreeCredit(trees, params) {
  const t = trees || {};
  const first = DOEE_TREE_ORDER.find(([k]) => (t[k] || 0) > 0);
  return first ? t[first[0]] * ((params?.treeCredits || {})[first[1]] || 0) : 0;
}
const _trainKey = (v) => (v == null ? '' : String(v).toLowerCase());

// Template col CH for every row (same order). '' = no Downstream BMP.
// The template detects loops of 2..4 BMPs (a longer loop is an Excel
// circular reference); here any loop length is flagged.
export function trainChecks(bmps) {
  const list = bmps || [];
  const firstIdx = new Map();
  const count = new Map();
  list.forEach((b, i) => {
    const k = _trainKey(b.name);
    if (!firstIdx.has(k)) firstIdx.set(k, i);
    count.set(k, (count.get(k) || 0) + 1);
  });
  const next = (i) => {
    const d = list[i].downstream;
    if (d == null || d === '') return -1;
    const j = firstIdx.get(_trainKey(d));
    return j == null ? -1 : j;
  };
  const inLoop = (i) => {
    let j = next(i);
    for (let n = 0; n < list.length && j >= 0; n++) {
      if (j === i) return true;
      j = next(j);
    }
    return false;
  };
  return list.map((b, i) => {
    const d = b.downstream;
    if (!b.name || d == null || d === '') return '';
    if (TRAIN_TREE_TYPES.has(b.type)) return TRAIN.TREE_SENDER;
    const k = _trainKey(d);
    if (k === _trainKey(b.name)) return TRAIN.SELF;
    const n = count.get(k) || 0;
    if (n === 0) return TRAIN.NOT_FOUND;
    if (n > 1) return TRAIN.NOT_UNIQUE;
    if (TRAIN_TREE_TYPES.has(list[firstIdx.get(k)].type)) return TRAIN.TREE_TARGET;
    if (inLoop(i)) return TRAIN.LOOP;
    return TRAIN.OK;
  });
}

// Template cols AO..AS + CD..CH for every BMP row (same order as `bmps`):
//   { sv, structuralRv, treeRv, rvUncapped, maxCredit (P), hasCap,
//     downstream, trainCheck, upstreamIn (Q), upstreamFrom: [names],
//     maxToBmp (R, null = no CDA and nothing routed in: no structural credit), remaining (U, null when R is null),
//     rvApplied (T + trees), warning }
// Computed upstream-first (memoised DFS over the ✓ edges, which are acyclic
// because every loop member is flagged).
export function trainOutputs(bmps, cdas, params) {
  const list = bmps || [];
  const base = list.map(b => _bmpBase(b, cdas, params));
  const checks = trainChecks(list);
  const firstIdx = new Map();
  list.forEach((b, i) => { const k = _trainKey(b.name); if (!firstIdx.has(k)) firstIdx.set(k, i); });
  const senders = list.map(() => []);
  checks.forEach((c, i) => {
    if (c === TRAIN.OK) senders[firstIdx.get(_trainKey(list[i].downstream))].push(i);
  });
  const out = new Array(list.length);
  const solve = (i) => {
    if (out[i]) return out[i];
    const b = base[i];
    const blocked = checks[i] === TRAIN.SELF || checks[i] === TRAIN.LOOP;
    const from = blocked ? [] : senders[i];
    let upstreamIn = 0;
    for (const j of from) upstreamIn += solve(j).remaining ?? 0;
    const maxToBmp = b.hasCap ? b.maxCredit + upstreamIn
                   : (from.length ? upstreamIn : null);
    // No CDA and nothing routed in: DOEE R = P + Q = 0, so T = MIN(Rv, 0) = 0
    // (template col AS: CF = "" → tree credit only).
    const capped = maxToBmp == null ? 0 : Math.min(b.structuralRv, maxToBmp);
    // Official U = MAX(R − T, 0): T = structural retention, or on a tree row
    // its first tree class (template col CG).
    const isTree = TRAIN_TREE_TYPES.has(list[i].type);
    const remaining = maxToBmp == null ? null
      : Math.max(maxToBmp - (isTree ? _firstTreeCredit(list[i].trees, params) : b.structuralRv), 0);
    out[i] = {
      noCreditWarning: maxToBmp == null && list[i].type && !TRAIN_TREE_TYPES.has(list[i].type)
        ? (list[i].cdaId ? CDA_NOT_LISTED_WARNING : NO_CDA_WARNING) : null,
      ...b,
      downstream: list[i].downstream ?? null,
      trainCheck: checks[i],
      upstreamIn,
      upstreamFrom: from.map(j => list[j].name),
      upstreamParts: from.map(j => ({ name: list[j].name, cf: out[j].remaining ?? 0 })),
      maxToBmp,
      remaining,
      rvApplied: capped + b.treeRv,
    };
    return out[i];
  };
  list.forEach((_, i) => solve(i));
  return out;
}

// One CDA per structural BMP: structural rows (type set, not a tree type)
// whose CDA_ID (case-insensitive) is used by another structural row.
export function sharedCdaBmps(bmps) {
  const structural = (bmps || []).filter(b => b.type && !TRAIN_TREE_TYPES.has(b.type) && b.cdaId);
  const n = new Map();
  for (const b of structural) n.set(_trainKey(b.cdaId), (n.get(_trainKey(b.cdaId)) || 0) + 1);
  return structural.filter(b => n.get(_trainKey(b.cdaId)) > 1);
}

export const SHARED_CDA_WARNING = '⚠ CDA shared with another BMP';
// Template BMP col AV, first rule: a structural BMP with no CDA and nothing
// routed in (CF = "") earns no retention, DOEE R = P + Q = 0. C blank → no
// CDA; C filled but not listed on Area_Summary → "not listed".
export const NO_CDA_WARNING = '⚠ No CDA: no retention credit';
export const CDA_NOT_LISTED_WARNING = '⚠ CDA not listed on Area_Summary: no retention credit';

// Plain-text warnings for the one-CDA rule and treatment-train problems,
// one per affected BMP row (template col AV / col CH).
export function bmpWarnings(bmps, _cdas, _params) {
  const list = bmps || [];
  const shared = new Set(sharedCdaBmps(list));
  const checks = trainChecks(list);
  const outs = trainOutputs(list, _cdas || [], _params || {});
  const out = [];
  list.forEach((b, i) => {
    if (outs[i]?.noCreditWarning) out.push(`${b.name}: ${outs[i].noCreditWarning}`);
    if (shared.has(b)) out.push(`${b.name}: ${SHARED_CDA_WARNING} (${b.cdaId})`);
    if (checks[i] && checks[i] !== TRAIN.OK) {
      out.push(`${b.name}: ${checks[i]} (Downstream BMP = "${b.downstream}")`);
    }
  });
  return out;
}

// Template cols AO..AS (+ CD..CH) for one BMP row. Pass the full BMP list
// as `bmps` so treatment-train volume routed into this row is counted;
// without it the row is treated on its own (no routing).
export function bmpOutputs(bmp, cdas, params, bmps = null) {
  const list = bmps && bmps.includes(bmp) ? bmps : [bmp];
  return trainOutputs(list, cdas, params)[list.indexOf(bmp)];
}

export function rvProvidedPerSda(bmps, cdas, params) {
  const out = {};
  const outs = trainOutputs(bmps, cdas, params);
  bmps.forEach((bmp, i) => {
    const rv = outs[i].rvApplied;
    if (!rv) return;
    out[bmp.sdaId] = (out[bmp.sdaId] || 0) + rv;
  });
  return out;
}

export function rvProvidedPerBmp(bmps, cdas, params) {
  const outs = trainOutputs(bmps, cdas, params);
  return bmps.map((bmp, i) => {
    const o = outs[i];
    return {
      name: bmp.name,
      type: bmp.type,
      subType: bmp.subType,
      sdaId: bmp.sdaId,
      cdaId: bmp.cdaId,
      svCf: o.sv,
      rvUncappedCf: o.rvUncapped,
      maxCreditCf: o.maxCredit,
      upstreamInCf: o.upstreamIn,
      maxToBmpCf: o.maxToBmp,
      remainingCf: o.remaining,
      downstream: o.downstream,
      rvCf: o.rvApplied,
      warning: o.warning,
    };
  });
}

// Ksat the template uses for a BMP (PP col I / Bio col AB): the typed value,
// else the HSG default. Dry Swale / Wet Swale have no Ksat → null.
export function bmpKsat(bmp, cdas, params) {
  const sub = bmp.type === 'Permeable Pavement' ? bmp.pp
    : bmp.type === 'Bioretention' ? bmp.bio : null;
  if (!sub) return null;
  return _ksatFor(bmp, sub, cdas, params);
}

// EISA 438 credit per BMP — template 'EISA_Direct' / 'EISA_TR55' "Volume
// Infiltrated in BMPs": SUMPRODUCT((V="Y")*AT + (V<>"Y")*AS).
// AT (Rv Reservoir) = Y·Z·SA_bot = d_sump · n_gravel · SA_bot, AS = Rv applied.
export function eisaBmpCredits(bmps, cdas, params) {
  const train = trainOutputs(bmps, cdas, params);
  return bmps.map((bmp, i) => {
    const geo = bmp.bio || bmp.swale || null;
    const design = _designFor(bmp, params);
    const saBot = geo ? (geo.saBot ?? geo.saTop ?? 0) : 0;
    const rvReservoirCf = geo && design ? (geo.dSump || 0) * (design.nGravel || 0) * saBot : 0;
    const underdrain = geo ? geo.underdrain ?? null : null;
    const rvAppliedCf = train[i].rvApplied;
    return { name: bmp.name, type: bmp.type, underdrain, rvReservoirCf, rvAppliedCf,
             creditCf: underdrain === 'Y' ? rvReservoirCf : rvAppliedCf };
  });
}

// BMP rows credited in the EISA 438 check (deck / education EISA pages and
// the timestep budget): one row per BMP with a positive credit, rvCf = the
// template EISA credit (AT for underdrained rows, AS otherwise), so
// Σ rvCf = template "Volume Infiltrated in BMPs". Not Rv applied: EISA 438
// counts infiltration only, so piped underdrain flow earns nothing.
export function eisaBmpStorage(bmps, cdas, params) {
  return eisaBmpCredits(bmps, cdas, params)
    .map((e, i) => ({
      name: e.name, type: e.type, sdaId: bmps[i].sdaId, cdaId: bmps[i].cdaId,
      underdrain: e.underdrain, rvAppliedCf: e.rvAppliedCf, rvReservoirCf: e.rvReservoirCf,
      rvCf: e.creditCf,
    }))
    .filter(r => r.rvCf > 0);
}

// Per-SDA compliance rows: SWRv required = P/12 · Σ(post within-LOD area · Rv)
// with Rv from PARAMS_Rv, and Rv provided from the SDA's BMPs. Feed the result
// to swrvComplianceTableRows for the SITE TOTAL row.
export function swrvComplianceRows(sdas, bmps, cdas, params, rainfallIn) {
  const KEY = {
    'Impervious Vehicular': 'impVeh', 'Impervious Non-Vehicular': 'impNonVeh',
    'Compacted (Open Space)': 'comp', 'Natural (Woods)': 'natural', 'BMP': 'bmp',
  };
  const bySda = {};
  for (const row of sdas) {
    const b = (bySda[row.sdaId] ??= { impVeh: 0, impNonVeh: 0, comp: 0, natural: 0, bmp: 0 });
    const k = KEY[row.landUse];
    if (k) b[k] += row.postIn || 0;
  }
  const rvBySda = rvProvidedPerSda(bmps, cdas, params);
  return Object.keys(bySda).map(sdaId => ({
    sdaId,
    swrvReqCf:    swrvVolume(bySda[sdaId], rainfallIn, params?.rv).value,
    rvProvidedCf: rvBySda[sdaId] || 0,
  }));
}

// Build SWRv-compliance table rows (SDA + totals) from compliance rows.
// Used by both the detailed Compliance page and the compact Executive Summary.
// `shortStatus = true` returns bare ✓/✗ (compact), false returns ✓ PASS / ✗ FAIL (verbose).
// `minReq` (doeeMinimumRequirements) adds DOEE's "Minimum Requirements Met"
// as template DOEE_COMPLIANCE col E does: SWRv retained but minimum
// requirements "No" → "✗ FAIL — min. req." (compact "✗ min. req.").
export function swrvComplianceTableRows(rows, shortStatus = false, minReq = null) {
  const metBy = new Map((minReq?.sdas ?? []).map(s => [s.sdaId, s.met]));
  const status = (swrvPass, req, met) => {
    if (req === 0) return shortStatus ? '—' : '—';
    if (!swrvPass) return shortStatus ? '✗' : '✗ FAIL';
    if (met === 'No') return shortStatus ? '✗ min. req.' : '✗ FAIL — min. req.';
    return shortStatus ? '✓' : '✓ PASS';
  };
  const perRow = rows.map(r => {
    const pct = r.swrvReqCf > 0 ? (r.rvProvidedCf / r.swrvReqCf * 100) : 0;
    const swrvPass = r.rvProvidedCf >= r.swrvReqCf || r.swrvReqCf === 0;
    const minReqMet = metBy.get(r.sdaId) ?? null;
    const pass = swrvPass && minReqMet !== 'No';
    return { sdaId: r.sdaId, swrvReqCf: r.swrvReqCf, rvProvidedCf: r.rvProvidedCf,
             pct, pass, swrvPass, minReqMet,
             status: minReq ? status(swrvPass, r.swrvReqCf, minReqMet)
               : shortStatus ? (swrvPass ? '✓' : '✗') : (swrvPass ? '✓ PASS' : '✗ FAIL') };
  });
  const totalReq      = rows.reduce((s, r) => s + r.swrvReqCf, 0);
  const totalProvided = rows.reduce((s, r) => s + r.rvProvidedCf, 0);
  const siteSwrvPass = totalProvided >= totalReq;
  const siteMet = minReq ? minReq.siteMet : null;
  const sitePass = siteSwrvPass && siteMet !== 'No';
  const siteTotal = {
    sdaId: 'SITE TOTAL',
    swrvReqCf: totalReq,
    rvProvidedCf: totalProvided,
    pct: totalReq > 0 ? totalProvided / totalReq * 100 : 0,
    pass: sitePass,
    swrvPass: siteSwrvPass,
    minReqMet: siteMet,
    status: !siteSwrvPass ? '✗ FAIL' : siteMet === 'No' ? '✗ FAIL — min. req.' : '✓ PASS',
  };
  return { perRow, siteTotal };
}

// ─── DOEE MS4 minimum requirements ──────────────────────────────────────────
// Mirrors template DOEE_BMP_DATA L..R and DOEE_COMPLIANCE G..N, which mirror
// the official DOEE General Retention Compliance Calculator. MS4 := PROJECT
// Sewer System "Tidal MS4" or "Non-tidal MS4" ('1. Site Drainage Areas' D4).
//   '2. BMP Data' (one row per template BMP; DOEE's extra tree-class rows
//   carry no CDA land cover or Sv, so they add retention only):
//     O  min vehicular volume = MS4 & SDA In PROW "No" ? N19/12·0.95·N·0.5 : N/A
//        (N19 = the MLD/PROW depth: PROJECT Retention Target, 0 for MSI)
//     T  retained on the BMP's own row: tree type → first tree class
//        (count × credit); else the structural MIN(Rv, R)
//     V  additional treatment = T < S ? MAX(MIN(R, S) − T, 0) : 0 (no R → 0)
//     W  = T + V;  Y = O N/A → N/A; O > 0 ? (W ≥ O ? Yes : No) : N/A
//   '1. Site Drainage Areas' per SDA:
//     AL vehicular access volume = MS4 ? (In PROW "Yes" ? 0 : P/12·veh·0.95) : 0
//     AK WQTv = AWDZ ? 1.7/12·Σ(A·Rv) − SWRv : N/A;  AT = Σ V;  AS = Σ Rv applied
//     AX = MS4 ? (AS ≥ 0.5·SWRv ? Yes : No) : N/A
//     AY = AL > 0 ? (Σ BMP N ≥ veh AND no BMP Y = No ? Yes : No) : N/A
//     AZ = MS4 ? (AX = Yes ? No : Yes) : No;  BA = AZ = Yes ? MAX(SWRv/2 − AT − AS, 0) : 0
//     BB = AWDZ ? (AS + AT ≥ SWRv + WQTv ? Yes : No) : N/A
//     BC = BB = No ? SWRv + WQTv − AS − AT : N/A
//     BD = AX ≠ No AND AY ≠ No AND AZ ≠ Yes AND BB ≠ No ? Yes : No
// The official DOEE calculator remains the authoritative compliance source.
const _lc = (v) => (v == null ? '' : String(v).toLowerCase());

export function doeeMinimumRequirements(project, sdas, bmps, cdas, params) {
  const p = project || {};
  const ms4 = p.ms4 === 'Tidal MS4' || p.ms4 === 'Non-tidal MS4';
  const awdz = _lc(p.awdz) === 'yes';
  const rain = Number(p.rainfallRetention ?? p.rainfallIn) || 0;
  const n19 = p.trigger === 'MSI' ? 0 : rain;
  const list = bmps || [];
  const train = trainOutputs(list, cdas, params);

  // SDA In PROW? = the first SDA row's value (template DOEE_SDA col B).
  const inProwBy = new Map();
  for (const r of sdas || []) if (r.sdaId != null && !inProwBy.has(r.sdaId)) inProwBy.set(r.sdaId, r.inProw ?? '');
  const vehOf = (rows, idKey, id) => (rows || [])
    .filter(r => r[idKey] === id && r.landUse === 'Impervious Vehicular')
    .reduce((n, r) => n + ((r.postIn ?? r.areaIn) || 0), 0);

  const bmpRows = list.map((bmp, i) => {
    const o = train[i];
    const sdaInProw = inProwBy.get(bmp.sdaId) ?? '';
    const vehAreaSf = bmp.cdaId ? vehOf(cdas, 'cdaId', bmp.cdaId) : 0;
    const minVehVolCf = ms4 && sdaInProw === 'No' ? n19 / 12 * 0.95 * vehAreaSf * 0.5 : 'N/A';
    let retainedCf;
    if (TRAIN_TREE_TYPES.has(bmp.type)) {
      retainedCf = _firstTreeCredit(bmp.trees, params);
    } else {
      retainedCf = o.rvApplied - o.treeRv;
    }
    const S = o.sv || 0;
    const R = o.maxToBmp;
    const treatmentCf = R == null ? 0
      : retainedCf < S ? Math.max(Math.min(R, S) - retainedCf, 0) : 0;
    const totalCf = retainedCf + treatmentCf;
    const vehAddressed = minVehVolCf === 'N/A' ? 'N/A'
      : minVehVolCf > 0 ? (totalCf >= minVehVolCf ? 'Yes' : 'No') : 'N/A';
    return { name: bmp.name, sdaId: bmp.sdaId, sdaInProw, vehAreaSf, minVehVolCf,
             retainedCf, treatmentCf, totalCf, vehAddressed };
  });

  const compliance = swrvComplianceRows(sdas || [], list, cdas, params, rain);
  const sdaRows = compliance.map(c => {
    const id = c.sdaId;
    const inProw = inProwBy.get(id) ?? '';
    const vehSf = vehOf(sdas, 'sdaId', id);
    const swrvCf = c.swrvReqCf;
    const retainedCf = c.rvProvidedCf;
    const own = bmpRows.filter(b => b.sdaId === id);
    const treatedCf = own.reduce((n, b) => n + b.treatmentCf, 0);
    const vehVolCf = ms4 ? (_lc(inProw) === 'yes' ? 0 : rain / 12 * vehSf * 0.95) : 0;
    let wqtvCf = 'N/A';
    if (awdz) {
      const cover = { impVeh: 0, impNonVeh: 0, comp: 0, natural: 0, bmp: 0 };
      const KEY = { 'Impervious Vehicular': 'impVeh', 'Impervious Non-Vehicular': 'impNonVeh',
        'Compacted (Open Space)': 'comp', 'Natural (Woods)': 'natural', 'BMP': 'bmp' };
      for (const r of sdas) if (r.sdaId === id && KEY[r.landUse]) cover[KEY[r.landUse]] += r.postIn || 0;
      wqtvCf = swrvVolume(cover, 1.7, params?.rv).value - swrvCf;
    }
    const halfRetained = ms4 ? (retainedCf >= 0.5 * swrvCf ? 'Yes' : 'No') : 'N/A';
    const vehAddressed = vehVolCf > 0
      ? (own.reduce((n, b) => n + b.vehAreaSf, 0) >= vehSf
         && !own.some(b => b.vehAddressed === 'No') ? 'Yes' : 'No')
      : 'N/A';
    const treatmentRequired = ms4 ? (halfRetained === 'Yes' ? 'No' : 'Yes') : 'No';
    const treat50Cf = treatmentRequired === 'Yes' ? Math.max(swrvCf * 0.5 - treatedCf - retainedCf, 0) : 0;
    const wqtvMet = awdz ? (retainedCf + treatedCf >= swrvCf + wqtvCf ? 'Yes' : 'No') : 'N/A';
    const wqtvRemainingCf = wqtvMet === 'No' ? swrvCf + wqtvCf - retainedCf - treatedCf : 'N/A';
    const met = halfRetained !== 'No' && vehAddressed !== 'No'
      && treatmentRequired !== 'Yes' && wqtvMet !== 'No' ? 'Yes' : 'No';
    return { sdaId: id, inProw, vehSf, swrvCf, wqtvCf, vehVolCf, retainedCf, treatedCf,
             halfRetained, vehAddressed, treatmentRequired, treat50Cf,
             wqtvMet, wqtvRemainingCf, met };
  });
  return { ms4, awdz, bmps: bmpRows, sdas: sdaRows,
           siteMet: sdaRows.some(s => s.met === 'No') ? 'No' : 'Yes' };
}

export function areaSummaryRollup(sdaExisting, sdaProposed, cdaExisting, cdaProposed, swrvBySda = {}, rvByLandUse) {
  const _sumBy = (rows, sdaId, landUse) =>
    rows.filter(r => r.sdaId === sdaId && r.landUse === landUse)
        .reduce((a, r) => a + (r.areaIn || 0), 0);

  const _impSum = (rows, sdaId) =>
    _sumBy(rows, sdaId, 'Impervious Vehicular') +
    _sumBy(rows, sdaId, 'Impervious Non-Vehicular');

  const sdaIds = new Set([
    ...sdaExisting.map(r => r.sdaId),
    ...sdaProposed.map(r => r.sdaId),
  ].filter(Boolean));

  const sdaRows = [...sdaIds].sort((a, b) => _idNum(a) - _idNum(b)).map(sdaId => {
    const preImp  = _impSum(sdaExisting, sdaId);
    const preComp = _sumBy(sdaExisting, sdaId, 'Compacted (Open Space)');
    const preNat  = _sumBy(sdaExisting, sdaId, 'Natural (Woods)');
    const preTotal = preImp + preComp + preNat;
    const postImp  = _impSum(sdaProposed, sdaId);
    const postComp = _sumBy(sdaProposed, sdaId, 'Compacted (Open Space)');
    const postNat  = _sumBy(sdaProposed, sdaId, 'Natural (Woods)');
    const postBmp  = _sumBy(sdaProposed, sdaId, 'BMP');
    const postTotal = postImp + postComp + postNat + postBmp;
    const hasPre  = sdaExisting.some(r => r.sdaId === sdaId);
    const hasPost = sdaProposed.some(r => r.sdaId === sdaId);
    const areaMatch = (!hasPre || !hasPost) ? '—'
                    : Math.abs(postTotal - preTotal) <= 1 ? 'OK'
                    : 'MISMATCH';
    return { sdaId, preImp, preComp, preNat, preTotal,
             postImp, postComp, postNat, postBmp, postTotal,
             swrvReq: swrvBySda[sdaId] ?? 0, areaMatch };
  });

  const cdaIds = new Set([
    ...cdaExisting.map(r => r.cdaId),
    ...cdaProposed.map(r => r.cdaId),
  ].filter(Boolean));

  const cdaRows = [...cdaIds].sort((a, b) => _idNum(a) - _idNum(b)).map(cdaId => {
    const preTotal  = cdaExisting.filter(r => r.cdaId === cdaId)
                                 .reduce((a, r) => a + (r.areaIn || 0), 0);
    const postTotal = cdaProposed.filter(r => r.cdaId === cdaId)
                                 .reduce((a, r) => a + (r.areaIn || 0), 0);
    const sdaId = (cdaProposed.find(r => r.cdaId === cdaId) || {}).sdaId
               || (cdaExisting.find(r => r.cdaId === cdaId) || {}).sdaId
               || '';
    const hasPre  = cdaExisting.some(r => r.cdaId === cdaId);
    const hasPost = cdaProposed.some(r => r.cdaId === cdaId);
    const areaMatch = (!hasPre || !hasPost) ? '—'
                    : Math.abs(postTotal - preTotal) <= 1 ? 'OK'
                    : 'MISMATCH';
    const cover = {};
    for (const r of cdaProposed) {
      if (r.cdaId !== cdaId || !r.landUse) continue;
      cover[r.landUse] = (cover[r.landUse] || 0) + (r.areaIn || 0);
    }
    const maxCredit = maxBmpCredit(cover, rvByLandUse).value;
    return { cdaId, sdaId, preTotal, postTotal, maxBmpCredit: maxCredit, areaMatch };
  });

  return { sdaRows, cdaRows };
}

// ─── TR-55 Graphical Peak Discharge roll-up ────────────────────────────────
// Mirrors workbook/builders/peak_discharge.py. Computes Qp per drainage area
// for the 2-yr and 15-yr storms from the raw rows, PARAMS tables, and TC_PATH.
// `idKey` selects the grouping column: 'sdaId' for SDA rollups, 'cdaId' for CDA.

export function peakDischargeRollup(existingRows, proposedRows, tcPaths, params, idKey = 'sdaId') {
  const p2In = params?.detention?.p2In;
  const p15In = params?.detention?.p15In;
  if (!(p2In > 0) || !(p15In > 0)) return [];

  // Group raw rows by their area ID, preserving first-appearance order.
  const postBy = new Map();
  for (const r of proposedRows) {
    if (!r[idKey]) continue;
    if (!postBy.has(r[idKey])) postBy.set(r[idKey], []);
    postBy.get(r[idKey]).push(r);
  }
  const preBy = new Map();
  for (const r of existingRows) {
    if (!r[idKey]) continue;
    if (!preBy.has(r[idKey])) preBy.set(r[idKey], []);
    preBy.get(r[idKey]).push(r);
  }

  const _areasFor = (rows) => {
    const out = { Natural: 0, Compacted: 0, Impervious: 0, BMP: 0 };
    for (const r of rows || []) {
      const k = LAND_USE_TO_DETENTION_KEY[r.landUse];
      if (k) out[k] += r.areaIn || 0;
    }
    return out;
  };

  // Union of proposed and existing area IDs (proposed first), ordered numerically.
  const areaIds = new Set([...postBy.keys(), ...preBy.keys()]);
  const orderedIds = [...areaIds].sort((a, b) => _idNum(a) - _idNum(b));

  return orderedIds.map(areaId => {
    const postRows = postBy.get(areaId) || [];
    // Missing Existing rows model a zero baseline: no pre areas → composite CN 0
    // → zero pre-storm runoff (Q = 0) and zero pre-storm Qp.
    const preRows  = preBy.get(areaId) || [];
    const src = postRows[0] || preRows[0] || {};
    const preAreas  = _areasFor(preRows);
    const postAreas = _areasFor(postRows);
    const cnPre  = compositeCn(preAreas,  params.detentionCn).value;
    const cnPost = compositeCn(postAreas, params.detentionCn).value;

    const areaSf  = postRows.reduce((s, r) => s + (r.areaIn || 0), 0);
    const areaMi2 = areaSf / SQFT_PER_SQMI;

    const p = (tcPaths || []).find(t => t.pathId === areaId);
    const tcMin = p ? tcFinalMin(p.tcDirectMin, p.segments) : null;
    const tcHr = tcMin != null ? tcMin / 60 : DEFAULT_TC_HR;

    const sPre  = cnPre  > 0 ? 1000 / cnPre  - 10 : 0;
    const sPost = cnPost > 0 ? 1000 / cnPost - 10 : 0;

    const _storm = (P, s, cn) => {
      const iaP = s > 0 ? 0.2 * s / P : 0;
      const qu = tr55UnitPeakDischarge(tcHr, iaP, params.tr55);
      const q = scsRunoffDepth(P, cn);
      const qp = tr55PeakDischargeCfs(qu, areaMi2, q);
      return { iaP, qu, q, qp };
    };
    const pre2  = _storm(p2In,  sPre,  cnPre);
    const post2 = _storm(p2In,  sPost, cnPost);
    const pre15 = _storm(p15In, sPre,  cnPre);
    const post15 = _storm(p15In, sPost, cnPost);

    return {
      areaId,
      sdaId: src.sdaId ?? null,
      areaSf, areaMi2, tcHr, cnPre, cnPost, p2In, p15In,
      iaOverP2yrPre: pre2.iaP, iaOverP2yrPost: post2.iaP,
      qu2yrPre: pre2.qu, qu2yrPost: post2.qu,
      qPre2yr: pre2.q, qPost2yr: post2.q,
      qpPre2yr: pre2.qp, qpPost2yr: post2.qp,
      iaOverP15yrPre: pre15.iaP, iaOverP15yrPost: post15.iaP,
      qu15yrPre: pre15.qu, qu15yrPost: post15.qu,
      qPre15yr: pre15.q, qPost15yr: post15.q,
      qpPre15yr: pre15.qp, qpPost15yr: post15.qp,
    };
  });
}

// ─── DOEE_DETENTION_BMP roll-up (2020 CDA-level methodology) ────────────────
// Mirrors workbook/builders/doee.py build_doee_detention_bmp(), but iterates
// the ACTUAL CDA ids present in the data instead of the builder's fixed
// CDA-1..CDA-10 labels. Everything is computed from raw rows; the derived
// workbook cells are never read.
// `ms4` = PROJECT Sewer System ("Tidal MS4" waives the 2-yr check).
export function detentionBmpRollup(cdaExisting, cdaProposed, bmps, params, ms4 = null) {
  const det = params.detention || {};
  const storms = [
    { label: '2-yr',   rainIn: det.p2In   },
    { label: '15-yr',  rainIn: det.p15In  },
    { label: '100-yr', rainIn: det.p100In },
  ];

  const _areasFor = (rows) => {
    const out = { Natural: 0, Compacted: 0, Impervious: 0, BMP: 0 };
    for (const r of rows || []) {
      const k = LAND_USE_TO_DETENTION_KEY[r.landUse];
      if (k) out[k] += r.areaIn || 0;
    }
    return out;
  };

  const preBy = new Map();
  for (const r of cdaExisting || []) {
    if (!r.cdaId) continue;
    if (!preBy.has(r.cdaId)) preBy.set(r.cdaId, []);
    preBy.get(r.cdaId).push(r);
  }
  const postBy = new Map();
  for (const r of cdaProposed || []) {
    if (!r.cdaId) continue;
    if (!postBy.has(r.cdaId)) postBy.set(r.cdaId, []);
    postBy.get(r.cdaId).push(r);
  }

  const cdaIds = [...new Set([...postBy.keys(), ...preBy.keys()])]
    .sort((a, b) => _idNum(a) - _idNum(b));

  return cdaIds.map(cdaId => {
    const postRows = postBy.get(cdaId) || [];
    const preRows  = preBy.get(cdaId) || [];
    const src      = postRows[0] || preRows[0] || {};
    const cnPre    = compositeCn(_areasFor(preRows),  params.detentionCn).value;
    const cnPost   = compositeCn(_areasFor(postRows), params.detentionCn).value;
    const daSf     = postRows.reduce((s, r) => s + (r.areaIn || 0), 0);
    // BMP Sv sums every BMP assigned to this CDA (matching SUMIFS over BMP col AO).
    const cdaBmps  = (bmps || []).filter(b => b.cdaId === cdaId);
    const bmpSvCf  = cdaBmps.reduce((s, b) => s + _svForBmp(b, params, cdaProposed), 0);
    const bmpName  = cdaBmps.length ? cdaBmps[0].name : '';   // builder uses first MATCH

    const stormRows = storms.map(s => {
      const P = s.rainIn || 0;
      const qPreIn  = scsRunoffDepth(P, cnPre);
      const qPostIn = scsRunoffDepth(P, cnPost);
      const adjQIn  = detentionBmpAdjustedQ(qPostIn, bmpSvCf, daSf);
      const adjCn   = detentionBmpAdjustedCn(adjQIn, P);
      const detRequired = detentionBmpRequired(adjCn, cnPre, s.label, ms4);
      // Preserve a missing rainfall as null so the deck renders '—' rather
      // than a misleading 0.00; P=0 still drives the (zero-runoff) math.
      return { label: s.label, rainIn: s.rainIn ?? null, qPreIn, qPostIn, adjQIn, adjCn, detRequired };
    });

    return {
      cdaId,
      bmpName,
      sdaId: src.sdaId ?? null,
      cnPre, cnPost, daSf, bmpSvCf,
      storms: stormRows,
    };
  });
}
