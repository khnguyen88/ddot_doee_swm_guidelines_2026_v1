// src/aggregate.mjs — reusable per-SDA retention aggregator.
// Pure function; no DOM, no SheetJS. Shared by MEP, Compliance, Executive Summary pages
// so Rv-applied is computed in exactly one place.

import {
  ppSizingSv, ppRetentionValue, bioSizingSv, drySwaleSizingSv, rvFromSv, disconnectionRv, greenRoofSv, infiltrationSv,
  maxBmpCredit, treeRetentionCredit, defaultKsat,
  compositeCn, scsRunoffDepth, tr55UnitPeakDischarge, tr55PeakDischargeCfs, tcFinalMin,
  LAND_USE_TO_DETENTION_KEY, SQFT_PER_SQMI, DEFAULT_TC_HR,
  detentionBmpAdjustedQ, detentionBmpAdjustedCn, detentionBmpRequired,
  swrvVolume, infiltrationDmax, SQFT_PER_ACRE,
  GR_ETA1_DEFAULT, GR_ETA2_DEFAULT, GR_MIN_MEDIA_IN,
  INF_MIN_KSAT, INF_BASIN_SUBTYPE, INF_TRENCH_SUBTYPE, INF_BASIN_MAX_POND_FT, INF_CDA_MAX_AC,
} from './calc.mjs';
import { isInvalidNumber } from './parse.mjs';

// Sorts by the first run of digits, so SDA-2 precedes SDA-10; non-numeric ids compare as 0.
const _idNum = (s) => Number(String(s).replace(/\D+/g, '')) || 0;

// BMP types whose design values come from PARAMS_BMP / PARAMS_BMP2
// (template J/S/Z/AP) — exactly the types of the template's BMP_PARAM_ROWS
// (tests/param-types-sync.test.mjs).
export const PARAM_BMP_TYPES = new Set(['Permeable Pavement', 'Bioretention', 'Dry Swale', 'Wet Swale',
  'Grass Channel', 'Rainwater Harvesting', 'Impervious Surface Disconnection', 'Green Roof', 'Infiltration']);

// Template _ifs_bmp_param: the PARAMS_BMP row whose Type AND Sub-Type match
// (Dry / Wet Swale use sub-type "—"), compared without regard to case as
// Excel's = does. No row → null: the template returns "" for ηr / η_media /
// η_gravel / multiplier, so Sv and Rv are 0.
const _PARAM_BMP_TYPES_LC = new Set([...PARAM_BMP_TYPES].map(t => t.toLowerCase()));
export function bmpDesignFor(bmp, params) {
  if (!_PARAM_BMP_TYPES_LC.has(String(bmp.type ?? '').toLowerCase())) return null;
  const design = params.bmpDesign || {};
  const key = `${bmp.type} / ${bmp.subType ?? ''}`;
  if (design[key]) return design[key];
  const lk = key.toLowerCase();
  const hit = Object.keys(design).find(k => k.toLowerCase() === lk);
  return hit ? design[hit] : null;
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
// Text typed in the cell (parse's invalid marker) is passed through, as the
// template has no default then: PP Sv errors to 0 (ksatTextWarnings).
function _ksatFor(bmp, sub, cdaRows, params) {
  if (sub && (typeof sub.ksat === 'number' || isInvalidNumber(sub.ksat))) return sub.ksat;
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
    const ksat = _ksatFor(bmp, bmp.pp, cdaRows, params);
    if (isInvalidNumber(ksat)) return 0;   // template K: #VALUE! → IFERROR 0
    return ppSizingSv({
      sa: bmp.pp.sa, dReservoir: bmp.pp.dReservoir, nReservoir: design.nReservoir, ksat,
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
  const id = String(cdaId).toLowerCase();   // CDA_IDs join case-insensitively (SUMIFS)
  const rows = (cdas || []).filter(c => String(c.cdaId ?? '').toLowerCase() === id);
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
    // Text Ksat: template AQ errors to 0 except on Standard (5·Ap/100 has
    // no Ksat term).
    const ksat = _ksatFor(bmp, bmp.pp, cdas, params);
    const bad = isInvalidNumber(ksat);
    structuralRv = bad && bmp.subType !== 'Standard' ? 0 : ppRetentionValue({
      subType: bmp.subType, sa: bmp.pp.sa, dSump: bmp.pp.dSump,
      nReservoir: design.nReservoir, ksat: bad ? 0 : ksat,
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
// else the HSG default. Dry Swale / Wet Swale have no Ksat → null. Used by
// the comp sheets only, which do not yet handle text in the cell: for text
// this still returns the HSG default (the deck / education flag it through
// ksatTextWarnings and credit as the template does).
export function bmpKsat(bmp, cdas, params) {
  const sub = bmp.type === 'Permeable Pavement' ? bmp.pp
    : bmp.type === 'Bioretention' ? bmp.bio : null;
  if (!sub) return null;
  const k = _ksatFor(bmp, sub, cdas, params);
  // Text Ksat: no HSG default (the template errors); comp sheets skip the BMP.
  return isInvalidNumber(k) ? null : k;
}

// = template BMP!AV's PP / Bio branch messages for text in Ksat (cols I / AB).
export const PP_KSAT_TEXT = '✗ PP Ksat not a number';
export const BIO_KSAT_TEXT = '✗ Bio Ksat not a number';

// The ✗ for text typed in a PP / Bio Ksat cell (template AV), else [].
export function ksatTextWarnings(bmp) {
  if (bmp.type === 'Permeable Pavement' && isInvalidNumber(bmp.pp?.ksat)) {
    return [`${PP_KSAT_TEXT} — BMP col I holds “${bmp.pp.ksat.text}”; the template's Sv (col K) is #VALUE!, ` +
      (bmp.subType === 'Standard'
        ? 'so Sv = 0 (Standard still credits Rv = 5·Ap/100, which has no Ksat term).'
        : 'so the pavement gets no Sv and no retention credit.')];
  }
  if (bmp.type === 'Bioretention' && isInvalidNumber(bmp.bio?.ksat)) {
    return [`${BIO_KSAT_TEXT} — BMP col AB holds “${bmp.bio.ksat.text}”; Sv (Eq. 3.5) has no Ksat term, but ` +
      'the 72-hour drawdown checks (official ‘3.6 Bioretention’ C68–C73) cannot be made until it is a number.'];
  }
  return [];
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

// ── Newer BMP types: shared constants and Sizing Check warnings ─────────────
// One source for the summary deck and the education pages. The ✗ / ⚠ texts
// equal the template's BMP col AV (Type Checks CY / CZ) messages; each
// *Warnings function returns the deck's full message lines.
const _wFmtN = (n, places = 0) => {
  if (n == null || Number.isNaN(n)) return '—';
  let rounded = Number(n).toFixed(places);
  if (rounded === '-0' || /^-0\.0+$/.test(rounded)) rounded = rounded.slice(1);
  return rounded.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
};
const _wF = (n, places = 2) => (n == null || !Number.isFinite(n)) ? '—' : Number(n).toFixed(places);

// Guidebook §3.9.1: CDA ≤ 2.5 ac (template BMP col AV warning).
export const GC_CDA_MAX_AC = 2.5;
// = template BMP!CZ's Grass Channel message (tests/grass-channel.test.mjs).
export const GC_CDA = '⚠ CDA > 2.5 ac (§3.9.1)';
// = template BMP!CY's Grass Channel message: CX (design-storm Sv) blank or text.
export const GC_SV_MISSING = '✗ GC Sv missing';
export const GC_TSS_NOTE = 'DOEE’s General Retention calculator counts the rest of the channel’s volume, ' +
  'V = MIN(R, S) − T, as treated volume, but Guidebook §3.9.8 does not accept grass channels ' +
  'as a TSS treatment practice. The DOEE spreadsheet is the authoritative compliance source.';

// = template BMP!AV's RWH message (tests/rainwater-harvesting.test.mjs).
export const RWH_SV_MISSING = '✗ RWH Sv missing (DOEE RWH calculator)';
export const RWH_SV_NOTE = 'The Sv must equal the value in DOEE’s Rainwater Harvesting calculator, sheet ' +
  '‘Storage Volume Results (in ft3)’ row 20 (Daily Average Available Storage Volume, Sv), in the ' +
  'column of the chosen cistern size. Guidebook §3.3.4: that Sv is entered in the General Retention ' +
  'calculator as the Storage Volume Provided by the BMP.';
export const RWH_TSS_NOTE = 'Rainwater harvesting earns retention credit only through the RWH calculator; ' +
  'Guidebook §3.3.8 does not accept it as a TSS treatment practice. The DOEE spreadsheet is the ' +
  'authoritative compliance source.';

// The template Sizing Check (BMP col AV) messages, verbatim.
export const DISC_SAP_MISSING = '✗ Disc SAp missing';
export const DISC_SAP_MIN = '⚠ SAp < 150 SF (Table 3-8)';
export const DISC_SOIL = '⚠ D-1 soil ≠ CDA HSG';
export const DISC_ROOF = '⚠ CDA impervious > 1,000 SF: rooftop max (Table 3-8)';
export const DISC_SAP_MIN_SF = 150;
export const DISC_ROOF_MAX_SF = 1000;
// The CDA land uses the rooftop check sums: every "Impervious ..." land use,
// as the template's Sizing Check matches CDA_Proposed land use "Impervious*".
export const DISC_IMPERVIOUS_LAND_USES = Object.freeze(['Impervious Vehicular', 'Impervious Non-Vehicular']);
export const DISC_ROOF_NOTE = 'The template cannot tell a roof from other impervious cover in the CDA, so a ' +
  'disconnection of non-roof impervious cover (e.g. a PROW sidewalk, limited by its 75 ft flow path ' +
  'instead) may trigger this warning.';
// What each disconnection type drains to.
export const DISC_DESC = {
  'D-1 (A/B)': 'simple disconnection to a pervious compacted cover area, HSG A/B soils',
  'D-1 (C/D)': 'simple disconnection to a pervious compacted cover area, HSG C/D soils',
  'D-2':       'simple disconnection to a conserved natural cover area',
  'D-3':       'simple disconnection to a soil compost amended filter path',
};

// The template Sizing Check (BMP col AV, via Type Checks CY / CZ) messages, verbatim.
export const GR_SA_MISSING = '✗ GR SA missing';
export const GR_D_MISSING = '✗ GR media d missing';
export const GR_D_MIN = '✗ GR media d < 3 in (Eq. 3.1)';
export const GR_CDA_RATIO = '⚠ CDA impervious > GR SA (1:1, §3.2.1)';
export const GR_ETA1_TEXT = '✗ GR ŋ1 not a number';
export const GR_ETA2_TEXT = '✗ GR ŋ2 not a number';
export const GR_ETA1_ZERO = '⚠ GR ŋ1 = 0: DOEE baseline is 0.10';
// Footprint (template NO_BMP_COVER_MSG / FOOTPRINT_MSG_FMT): the CDA's
// "BMP" land cover vs the BMP's plan area.
export const NO_BMP_COVER = '⚠ No BMP land cover in CDA';
export const FOOTPRINT_MSG_FMT = '⚠ CDA BMP area ≠ {sa}';
export const GR_FOOTPRINT = FOOTPRINT_MSG_FMT.replace('{sa}', 'GR SA');
// Informational (deck and populator only; not a template Sizing Check).
export const GR_MWR_DEFAULT = 'ⓘ MWR defaults used (SWMP-BMP Calc ‘3.2’ C31 / C33 baseline)';
// The CDA land uses the 1:1 check sums (the template's "Impervious*").
export const GR_IMPERVIOUS_LAND_USES = DISC_IMPERVIOUS_LAND_USES;

// The template Sizing Check (BMP col AV, via Type Checks CY / CZ) messages, verbatim.
export const INF_SA_MISSING = '✗ Infil SA missing';
export const INF_D_MISSING = '✗ Infil d missing';
export const INF_KSAT_TEXT = '✗ Infil Ksat not a number';
export const INF_ETA = '✗ Infil ηr ≤ 0 or not a number';
export const INF_KSAT_MIN = '✗ Infil Ksat < 0.1 ft/d';
export const INF_DMAX = '✗ Infil d > dmax (72-hour)';
export const INF_BASIN_POND = '⚠ Basin ponding > 2 ft (§3.8.4)';
export const INF_CDA = '⚠ CDA ≥ 2 ac (§3.8.1)';
export const INF_FOOTPRINT = FOOTPRINT_MSG_FMT.replace('{sa}', 'Infil SA');
export const INF_ETA_PCT = '⚠ Infil ηr > 1 (enter as a decimal)';
// Informational (deck and populator only; not a template Sizing Check).
export const INF_KSAT_DEFAULT = 'ⓘ Ksat is the HSG default, not field-verified';

// Most restrictive HSG (D > C > B > A) with area in the CDA — the default-Ksat source.
export function restrictiveHsg(cda) {
  if (!cda) return null;
  return ['D', 'C', 'B', 'A'].find(h =>
    cda.rows.some(r => r.hsg === h && ((r.postIn ?? r.areaIn) || 0) > 0)) || null;
}

// Guidebook-only checks of a disconnection (template BMP col AV ⚠ rules;
// the official '3.4' sheet has none) plus the ✗ for a missing SAp.
export function disconnectionWarnings(bmp, cda) {
  const sap = bmp.disc.sap;
  const out = [];
  if (!(typeof sap === 'number' && Number.isFinite(sap))) {
    out.push(`${DISC_SAP_MISSING} — enter the receiving area SAp (BMP col CP); no credit until then.`);
    return out;
  }
  if (sap < DISC_SAP_MIN_SF) {
    out.push(`${DISC_SAP_MIN} — the receiving area should be at least ${DISC_SAP_MIN_SF} SF (Guidebook §3.4.1).`);
  }
  const hsg = restrictiveHsg(cda);
  if ((bmp.subType === 'D-1 (A/B)' && (hsg === 'C' || hsg === 'D')) ||
      (bmp.subType === 'D-1 (C/D)' && (hsg === 'A' || hsg === 'B'))) {
    out.push(`${DISC_SOIL} — sub-type ${bmp.subType} but the CDA's most restrictive HSG is ${hsg}.`);
  }
  const cover = (cda && cda.cover) || {};
  const imp = DISC_IMPERVIOUS_LAND_USES.reduce((s, lu) => s + (cover[lu] || 0), 0);
  if (imp > DISC_ROOF_MAX_SF) {
    out.push(`${DISC_ROOF} — the CDA has ${_wFmtN(imp)} SF impervious; a rooftop draining to one ` +
      `disconnection may be at most ${_wFmtN(DISC_ROOF_MAX_SF)} SF. ${DISC_ROOF_NOTE}`);
  }
  return out;
}

// Footprint warnings (template footprint_rules / the bioretention and dry
// swale branches): the "BMP" land cover of the BMP's CDA within its own SDA
// — CDA_Proposed SUMIFS on SDA + CDA, CDA_IDs compared case-insensitively
// as Excel does — is 0, or differs from the plan area `sa` by more than
// 1 SF. `saLabel` names the area in the message. `cdas`: CDA land-cover
// rows ({cdaId, sdaId, landUse, postIn}).
export function cdaFootprintWarnings(bmp, cdas, sa, saLabel) {
  if (!(typeof sa === 'number' && Number.isFinite(sa))) return [];
  const id = String(bmp.cdaId ?? '').toLowerCase();
  const sda = String(bmp.sdaId ?? '').toLowerCase();
  const area = (cdas || [])
    .filter(c => c.landUse === 'BMP' && String(c.cdaId ?? '').toLowerCase() === id
      && String(c.sdaId ?? '').toLowerCase() === sda)
    .reduce((s, c) => s + ((c.postIn ?? c.areaIn) || 0), 0);
  if (area === 0) {
    return [`${NO_BMP_COVER} — the BMP should be its CDA’s “BMP” land cover in ${bmp.sdaId} (${_wFmtN(sa)} SF).`];
  }
  if (Math.abs(area - sa) > 1) {
    return [`${FOOTPRINT_MSG_FMT.replace('{sa}', saLabel)} — the CDA has ${_wFmtN(area)} SF of “BMP” land cover ` +
      `in ${bmp.sdaId}; the ${saLabel} is ${_wFmtN(sa)} SF.`];
  }
  return [];
}

// Template Sizing Check rules of a green roof (✗ in CY, ⚠ in CZ), plus the
// informational MWR-default flag (ŋ2 only matters with a drainage layer).
export function greenRoofWarnings(bmp, cda, cdas) {
  const g = bmp.greenRoof;
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const out = [];
  if (!isNum(g.sa)) out.push(`${GR_SA_MISSING} — enter the green roof area SA (BMP col CI); no credit until then.`);
  if (!isNum(g.d)) out.push(`${GR_D_MISSING} — enter the media depth d in inches (BMP col CJ); no credit until then.`);
  else if (g.d < GR_MIN_MEDIA_IN) {
    out.push(`${GR_D_MIN} — the media must be at least ${GR_MIN_MEDIA_IN} in deep (SWMP-BMP Calc ‘3.2’ E30).`);
  }
  if (isInvalidNumber(g.eta1)) {
    out.push(`${GR_ETA1_TEXT} — BMP col CK holds “${g.eta1.text}”; the official C35 is #VALUE!, so the roof gets no Sv.`);
  }
  if (isInvalidNumber(g.eta2)) {
    out.push(`${GR_ETA2_TEXT} — BMP col CM holds “${g.eta2.text}”, which the template reads as 0.`);
  }
  if (isNum(g.sa)) {
    const cover = (cda && cda.cover) || {};
    const imp = GR_IMPERVIOUS_LAND_USES.reduce((s, lu) => s + (cover[lu] || 0), 0);
    if (imp > g.sa) {
      out.push(`${GR_CDA_RATIO} — the CDA has ${_wFmtN(imp)} SF impervious draining onto ${_wFmtN(g.sa)} SF of ` +
        'green roof; Guidebook §3.2.1 allows at most 1:1. Warning only: the Max BMP Credit is not reduced.');
    }
    out.push(...cdaFootprintWarnings(bmp, cdas, g.sa, 'GR SA'));
  }
  if (typeof g.eta1 === 'number' && g.eta1 <= 0) {
    out.push(`${GR_ETA1_ZERO} — ŋ1 = ${g.eta1} gives the media no storage; enter the tested value, or ` +
      `${GR_ETA1_DEFAULT} if unknown (SWMP-BMP Calc ‘3.2’ E31).`);
  }
  const defaults = [];
  if (g.eta1 == null) defaults.push(`ŋ1 = ${GR_ETA1_DEFAULT} (C31)`);
  if (g.eta2 == null && isNum(g.dl) && g.dl > 0) defaults.push(`ŋ2 = ${GR_ETA2_DEFAULT} (C33)`);
  if (defaults.length) {
    out.push(`${GR_MWR_DEFAULT}: ${defaults.join(', ')} is DOEE’s baseline for an unknown ` +
      'maximum water retention — replace with the tested value of the specified media / drainage layer (BMP col CK / CM).');
  }
  return out;
}

// Template Sizing Check rules of an infiltration practice (✗ in CY, ⚠ in
// CZ), plus the informational HSG-default Ksat flag.
export function infiltrationWarnings(bmp, cda, cdas, params) {
  const inp = infiltrationInputs(bmp, cdas, params);
  const dmax = infiltrationDmax({ subType: bmp.subType, ksat: inp.ksat, etaR: inp.etaR, d: inp.d });
  const hsg = restrictiveHsg(cda);
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const basin = bmp.subType === INF_BASIN_SUBTYPE;
  const out = [];
  if (!isNum(inp.sa)) out.push(`${INF_SA_MISSING} — enter the infiltration area SA (BMP col CR); no credit until then.`);
  if (!isNum(inp.d)) out.push(`${INF_D_MISSING} — enter the depth d in feet (BMP col CS).`);
  if (isInvalidNumber(inp.ksat)) {
    out.push(`${INF_KSAT_TEXT} — BMP col CT holds “${inp.ksat.text}”; the official C47 / C49 are #VALUE!, so the practice gets no Sv.`);
  }
  const trench = bmp.subType === INF_TRENCH_SUBTYPE;
  if (trench && !(isNum(inp.etaR) && inp.etaR > 0)) {
    out.push(`${INF_ETA} — BMP col CU (stone porosity, typically 0.40, ‘3.8’ C41) must be a positive number; ` +
      'the official C47 divides by it.');
  }
  if (!isInvalidNumber(inp.ksat) && !(isNum(inp.ksat) && inp.ksat >= INF_MIN_KSAT)) {
    out.push(`${INF_KSAT_MIN} — Ksat ${isNum(inp.ksat) ? inp.ksat : 0} ft/d; the official ‘3.8’ E43 requires more than ` +
      `${INF_MIN_KSAT} ft/d for an infiltration practice.`);
  }
  if (dmax.withinRange === false) {
    out.push(`${INF_DMAX} — d = ${inp.d} ft exceeds dmax = ${_wF(dmax.value)} ft; the official C48 reads “Out of Range” ` +
      '(the practice would not drain within 72 hours).');
  }
  if (basin && isNum(inp.d) && inp.d > INF_BASIN_MAX_POND_FT) {
    out.push(`${INF_BASIN_POND} — a basin should pond at most 24 in (Guidebook §3.8.4); d = ${inp.d} ft.`);
  }
  if (trench && isNum(inp.etaR) && inp.etaR > 1) {
    out.push(`${INF_ETA_PCT} — η_r = ${inp.etaR} looks like a percentage; enter the porosity as a decimal (0.40, ‘3.8’ C41).`);
  }
  if (cda && cda.postIn >= INF_CDA_MAX_AC * SQFT_PER_ACRE) {
    out.push(`${INF_CDA} — CDA ${bmp.cdaId} is ${_wFmtN(cda.postIn / SQFT_PER_ACRE, 2)} ac; Guidebook §3.8.1 ` +
      `limits an infiltration practice's CDA to under ${INF_CDA_MAX_AC} ac.`);
  }
  if (isNum(inp.sa)) out.push(...cdaFootprintWarnings(bmp, cdas, inp.sa, 'Infil SA'));
  if (inp.ksatDefault && isNum(inp.ksat) && inp.ksat > 0) {
    out.push(`${INF_KSAT_DEFAULT}: Ksat ${inp.ksat} ft/d is the HSG ${hsg} default — infiltration needs a ` +
      'field-measured Ksat (Guidebook §3.8.1, Appendix P); enter it in BMP col CT.');
  }
  return out;
}

// Grass Channel Sizing Check rules: the ✗ for a missing design-storm Sv
// (template CY) and the Guidebook-only CDA over 2.5 ac (template CZ).
export function grassChannelWarnings(bmp, cda) {
  const out = [];
  const sv = bmp.grassChannel?.sv;
  if (!(typeof sv === 'number' && Number.isFinite(sv))) {
    out.push(`${GC_SV_MISSING} — enter the design-storm volume Sv (BMP col CX); no credit until then.`);
  }
  if (cda && cda.postIn > GC_CDA_MAX_AC * SQFT_PER_ACRE) {
    out.push(`${GC_CDA} — CDA ${bmp.cdaId} is ${_wFmtN(cda.postIn / SQFT_PER_ACRE, 2)} ac, over the ${GC_CDA_MAX_AC} ac limit (Guidebook §3.9.1).`);
  }
  return out;
}

// Rainwater Harvesting: the RWH calculator's Sv (template col CO) not entered.
export function rwhWarnings(bmp) {
  const sv = bmp.rwh?.sv;
  return typeof sv === 'number' && Number.isFinite(sv) ? []
    : [`${RWH_SV_MISSING} — enter the RWH calculator's Sv (BMP col CO); no credit until then.`];
}
