// src/calc.mjs — pure calculation engine. Mirrors workbook/calculations.py.
// All volumes in cubic feet (CF), depths in inches, areas in square feet.

// Matches the template's PARAMS_Rv. BMP surface counts as impervious cover
// (DOEE SWMG Ch. 2: "The surface area of a BMP shall be calculated as part of
// the impervious cover"), so its Rv is 0.95.
export const RV = {
  'Impervious Vehicular':     0.95,
  'Impervious Non-Vehicular': 0.95,
  'Compacted (Open Space)':   0.25,
  'Natural (Woods)':          0.00,
  'BMP':                      0.95,
};

export const CN = {
  'Impervious Vehicular':     { A: 98, B: 98, C: 98, D: 98 },
  'Impervious Non-Vehicular': { A: 98, B: 98, C: 98, D: 98 },
  'BMP':                      { A: 98, B: 98, C: 98, D: 98 },
  'Natural (Woods)':          { A: 25, B: 55, C: 70, D: 77 },
  'Compacted (Open Space)':   { A: 39, B: 61, C: 74, D: 80 },
};

const HORTON = {
  B: { fMax: 5.0, fMin: 0.3, k: 2.0 },
  C: { fMax: 3.0, fMin: 0.1, k: 3.5 },
};

const DEPRESSION_IMPERVIOUS = 0.1;
const DEPRESSION_PERVIOUS   = 0.2;

const IMPERVIOUS_LAND_USES = new Set([
  'Impervious Vehicular', 'Impervious Non-Vehicular', 'BMP',
]);

// ─── Formatting helpers ──────────────────────────────────────────────────────
const fmt = (n, places = 2) => {
  if (n === 0) return '0';
  if (Math.abs(n) < 0.01 && n !== 0) return n.toExponential(2);
  return n.toFixed(places).replace(/\.?0+$/, '');
};

// ─── SWRv ────────────────────────────────────────────────────────────────────
// rvTable: the workbook's PARAMS_Rv (parsed params.rv); missing entries fall
// back to RV.
export function swrvVolume(areas, rainfallIn, rvTable = RV) {
  const rv = (lu) => (typeof rvTable?.[lu] === 'number' ? rvTable[lu] : RV[lu]);
  const terms = [
    { name: 'Imp Veh',     area: areas.impVeh    || 0, rv: rv('Impervious Vehicular') },
    { name: 'Imp Non-Veh', area: areas.impNonVeh || 0, rv: rv('Impervious Non-Vehicular') },
    { name: 'Compacted',   area: areas.comp      || 0, rv: rv('Compacted (Open Space)') },
    { name: 'Natural',     area: areas.natural   || 0, rv: rv('Natural (Woods)') },
    { name: 'BMP',         area: areas.bmp       || 0, rv: rv('BMP') },
  ];
  const sumAR = terms.reduce((s, t) => s + t.area * t.rv, 0);
  const value = sumAR * rainfallIn / 12.0;
  const subTerms = terms
    .filter(t => t.area > 0)
    .map(t => `${t.area}·${t.rv}`)
    .join(' + ') || '0';
  return {
    value,
    units: 'cf',
    steps: [
      { expr:   'SWRv = (P / 12) × Σ(A_i · Rv_i)',
        sub:    `(${rainfallIn} / 12) × (${subTerms})`,
        eval:   `${fmt(rainfallIn / 12, 4)} × ${fmt(sumAR)}`,
        result: value },
    ],
  };
}

// ─── TR-55 runoff ────────────────────────────────────────────────────────────
export function tr55RunoffDepth(P, cn) {
  if (cn <= 0) return 0;
  const S = 1000 / cn - 10;
  const Ia = 0.2 * S;
  if (P <= Ia) return 0;
  return (P - Ia) ** 2 / (P - Ia + S);
}

export function tr55RunoffVolumeCf(areaSf, P, cn) {
  return areaSf * tr55RunoffDepth(P, cn) / 12;
}

export function tr55TotalVolumeCf(rows, P) {
  let total = 0;
  for (const [area, landUse, hsg] of rows) {
    const row = CN[landUse];
    if (!row || row[hsg] == null) {
      throw new Error(`No CN entry for ('${landUse}', '${hsg}')`);
    }
    total += tr55RunoffVolumeCf(area, P, row[hsg]);
  }
  return total;
}

// ─── Horton infiltration (closed form) ───────────────────────────────────────
export function hortonInfilLoss(fMax, fMin, k, T = 24) {
  return fMin * T + (fMax - fMin) / k * (1 - Math.exp(-k * T));
}

export const HORTON_INFIL_LOSS_B = hortonInfilLoss(HORTON.B.fMax, HORTON.B.fMin, HORTON.B.k, 24);
export const HORTON_INFIL_LOSS_C = hortonInfilLoss(HORTON.C.fMax, HORTON.C.fMin, HORTON.C.k, 24);

// ─── EISA Direct Determination ───────────────────────────────────────────────
export function eisaDirectRunoffDepth(landUse, hsg, P) {
  if (IMPERVIOUS_LAND_USES.has(landUse)) {
    return Math.max(0, P - DEPRESSION_IMPERVIOUS);
  }
  if (hsg === 'A') return 0;
  if (hsg === 'B') return Math.max(0, P - DEPRESSION_PERVIOUS - HORTON_INFIL_LOSS_B);
  if (hsg === 'C') return Math.max(0, P - DEPRESSION_PERVIOUS - HORTON_INFIL_LOSS_C);
  if (hsg === 'D') return Math.max(0, P - DEPRESSION_PERVIOUS);
  throw new Error(`Unknown HSG: ${hsg}`);
}

export function eisaDirectTotalVolumeCf(rows, P) {
  let total = 0;
  for (const [area, landUse, hsg] of rows) {
    total += area * eisaDirectRunoffDepth(landUse, hsg, P) / 12;
  }
  return total;
}

// ─── BMP sizing ──────────────────────────────────────────────────────────────
// Mirrors the BMP sheet of the template (workbook/builders/bmp.py), which in
// turn follows the official DOEE SWMP-BMP Calc spreadsheet. The DOEE
// spreadsheet remains the authoritative compliance source.

// DOEE PP storage term: infiltration during the design storm, tf = 0.083 d.
export const PP_TF_DAYS = 0.083;

const _num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

// PP Sv (template col K; DOEE Eq 3.4): Ap·(dp·ηr + Ksat·tf).
export function ppSizingSv({ sa, dReservoir, nReservoir, ksat = 0 }) {
  const Ap = _num(sa), dp = _num(dReservoir), nr = _num(nReservoir), k = _num(ksat);
  const value = Ap * (dp * nr + k * PP_TF_DAYS);
  return {
    value,
    units: 'cf',
    steps: [
      { expr:   'Sv = Ap × (dp × ηr + Ksat × tf),  tf = 0.083 d',
        sub:    `${Ap} × (${dp} × ${nr} + ${k} × ${PP_TF_DAYS})`,
        eval:   `${Ap} × ${fmt(dp * nr + k * PP_TF_DAYS, 4)}`,
        result: value },
    ],
  };
}

// PP drawdown (template col L; DOEE Eq 3.3): td = d·ηr / Ksat; null when
// Ksat = 0. d = d_sump for Underdrained Enhanced (official
// '3.5 Permeable Pavement'!C63 uses C59), else the reservoir depth dp.
// Standard: official C63 reads "Not Applicable" and template col L is blank,
// so value is null and applies is false.
export function ppDrawdownDays({ subType, dReservoir, dSump, nReservoir, ksat }) {
  const k = _num(ksat);
  const ud = subType === 'Underdrained Enhanced';
  const d = ud ? _num(dSump) : _num(dReservoir);
  if (subType === 'Standard') {
    return {
      value: null, applies: false, depth: d, depthLabel: 'dp', units: 'd',
      steps: [{ expr: 'td: not applicable to Standard (official 3.5 Permeable Pavement C63)',
                sub: '—', eval: 'Not Applicable', result: null }],
    };
  }
  const value = k > 0 ? d * _num(nReservoir) / k : null;
  return {
    value,
    applies: true,
    depth: d,
    depthLabel: ud ? 'd_sump' : 'dp',
    units: 'd',
    steps: [
      { expr:   ud ? 'td = d_sump × ηr / Ksat   (≤ 2 d)' : 'td = dp × ηr / Ksat   (≤ 2 d)',
        sub:    `${d} × ${_num(nReservoir)} / ${k}`,
        eval:   value == null ? 'Ksat = 0 → no drawdown check' : fmt(value, 3),
        result: value },
    ],
  };
}

// PP Rv (template col AQ, structural part). Standard uses the official
// '3.5 Permeable Pavement'!C67 credit 5·Ap/100; Underdrained Enhanced the DOEE
// form Ap·(dsump·ηr + Ksat·tf) + 5·Ap/100; other sub-types Sv × multiplier.
export function ppRetentionValue({ subType, sa, dSump = 0, nReservoir, ksat = 0, sv, retMultiplier }) {
  if (subType === 'Standard') {
    const Ap = _num(sa);
    const value = 5 * Ap / 100;
    return {
      value,
      units: 'cf',
      steps: [
        { expr:   'Rv = 5 × Ap / 100   (Standard; official 3.5 Permeable Pavement C67)',
          sub:    `5 × ${Ap} / 100`,
          eval:   fmt(value),
          result: value },
      ],
    };
  }
  if (subType === 'Underdrained Enhanced') {
    const Ap = _num(sa), ds = _num(dSump), nr = _num(nReservoir), k = _num(ksat);
    const value = Ap * (ds * nr + k * PP_TF_DAYS) + 5 * Ap / 100;
    return {
      value,
      units: 'cf',
      steps: [
        { expr:   'Rv = Ap × (d_sump × ηr + Ksat × tf) + 5 × Ap / 100',
          sub:    `${Ap} × (${ds} × ${nr} + ${k} × ${PP_TF_DAYS}) + 5 × ${Ap} / 100`,
          eval:   `${fmt(Ap * (ds * nr + k * PP_TF_DAYS))} + ${fmt(5 * Ap / 100)}`,
          result: value },
      ],
    };
  }
  return rvFromSv(_num(sv), _num(retMultiplier));
}

// Bio Sv (template col AC; DOEE Eq 3.5):
//   SAbot·((d_topsoil + d_media)·ηmedia + (d_choker + d_gravel)·ηgravel) + SAavg·d_pond
//   SAavg = (SAtop + SAbot)/2. A blank SAbot means SAbot = SAtop.
export function bioSizingSv({ saTop, saBot, dTopsoil = 0, dMedia, nMedia, dChoker = 0, dGravel, nGravel, dPond }) {
  const top = _num(saTop);
  const bot = saBot == null ? top : _num(saBot);
  const saAvg = (top + bot) / 2;
  const mediaGravelSv = bot * ((_num(dTopsoil) + _num(dMedia)) * _num(nMedia)
                              + (_num(dChoker) + _num(dGravel)) * _num(nGravel));
  const pondSv = saAvg * _num(dPond);
  const value = mediaGravelSv + pondSv;
  return {
    value,
    units: 'cf',
    components: { mediaGravelSv, pondSv, saAvg },
    steps: [{
      expr: 'Sv = SA_bot·((d_topsoil + d_media)·η_media + (d_choker + d_gravel)·η_gravel) + SA_avg·d_pond',
      sub:  `${bot}·((${_num(dTopsoil)} + ${_num(dMedia)})·${_num(nMedia)} + (${_num(dChoker)} + ${_num(dGravel)})·${_num(nGravel)}) + ${fmt(saAvg)}·${_num(dPond)}`,
      eval: `${mediaGravelSv.toFixed(2)} + ${pondSv.toFixed(2)}`,
      result: value,
    }],
  };
}

// Check-dam ponding wedge (template col CC). Water is level at the dam crest:
// depth H at the dam falling to 0 at H/S upstream. If X ≥ H/S the full
// triangle fits (H²/(2S)); otherwise the next dam truncates it to a
// trapezoid with area X·(H − S·X/2). Volume = N_cd · w · area.
// value = null when any input is missing or S ≤ 0 — Invert DS ≥ US has no
// wedge (template CC returns "").
export function checkDamWedgeSv({ nDams, bottomWidth, checkDamHeight, checkDamSpacing, slope }) {
  const ok = [nDams, bottomWidth, checkDamHeight, checkDamSpacing, slope]
    .every(v => typeof v === 'number' && Number.isFinite(v)) && slope > 0;
  if (!ok) {
    return { value: null, truncated: null, units: 'cf',
             steps: [{ expr: 'Wedge Sv — geometry incomplete', sub: '', eval: '', result: null }] };
  }
  const H = checkDamHeight, X = checkDamSpacing, S = slope, w = bottomWidth, N = nDams;
  const fullBase = H / S;
  const truncated = !(X >= fullBase);
  const area = truncated ? X * (H - S * X / 2) : H * H / (2 * S);
  const value = N * w * area;
  return {
    value,
    truncated,
    units: 'cf',
    steps: [{
      expr: truncated
        ? 'Sv_wedge = N_cd · w · X·(H − S·X/2)   [X < H/S: truncated wedge]'
        : 'Sv_wedge = N_cd · w · H²/(2S)   [X ≥ H/S: full wedge]',
      sub: truncated
        ? `${N} · ${w} · ${X}·(${H} − ${fmt(S, 4)}·${X}/2)`
        : `${N} · ${w} · ${H}²/(2·${fmt(S, 4)})`,
      eval: `${N} · ${w} · ${fmt(area, 3)}`,
      result: value,
    }],
  };
}

// Dry swale Sv (template cols AC, CB, CC, AO).
//   DOEE (default, Eq 3.23): media/gravel + SAavg·d_pond.
//   Actual: media/gravel + check-dam wedge (user-approved deviation; the
//   template adds CC − CB to AO). Incomplete wedge geometry → DOEE value.
export function drySwaleSizingSv({
  saTop, saBot, dTopsoil = 0, dMedia, nMedia, dChoker = 0, dGravel, nGravel, dPond,
  method = 'DOEE', length, bottomWidth, invUs, invDs, checkDamHeight, checkDamSpacing,
}) {
  const bio = bioSizingSv({ saTop, saBot, dTopsoil, dMedia, nMedia, dChoker, dGravel, nGravel, dPond });
  const mediaGravelSv = bio.components.mediaGravelSv;
  const pondDoee = bio.components.pondSv;
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const slope = (isNum(length) && isNum(invUs) && isNum(invDs) && length !== 0)
    ? (invUs - invDs) / length : null;
  const nDams = (isNum(length) && isNum(checkDamSpacing) && checkDamSpacing !== 0)
    ? Math.floor(length / checkDamSpacing) : null;
  const wedge = checkDamWedgeSv({ nDams, bottomWidth, checkDamHeight, checkDamSpacing, slope });
  const pondWedge = wedge.value;
  const warnings = [];
  let pondModel = 'doee';
  let value = mediaGravelSv + pondDoee;
  if (method === 'Actual') {
    if (pondWedge == null) {
      warnings.push(slope != null && slope <= 0
        ? 'Invert DS ≥ US (slope ≤ 0): no check-dam wedge; DOEE ponding used'
        : 'wedge geometry incomplete; DOEE ponding used');
    } else {
      pondModel = 'wedge';
      value = mediaGravelSv + pondWedge;
    }
  }
  const pondTrace = pondWedge == null ? null : {
    slope, nDams, fullWedgeBase: checkDamHeight / slope,
    effectiveBase: Math.min(checkDamSpacing, checkDamHeight / slope),
    truncated: wedge.truncated,
  };
  return {
    value,
    units: 'cf',
    method: method === 'Actual' ? 'Actual' : 'DOEE',
    components: { mediaGravelSv, pondDoee, pondWedge, saAvg: bio.components.saAvg },
    pondModel,
    pondTrace,
    warnings,
    steps: [
      ...bio.steps.map(s => ({ ...s, expr: s.expr + '   [DOEE Eq 3.23]' })),
      ...(pondWedge == null ? [] : wedge.steps),
      { expr: pondModel === 'wedge'
          ? 'Sv = media/gravel + Sv_wedge   [Actual]'
          : 'Sv = media/gravel + SA_avg·d_pond   [DOEE]',
        sub:  `${mediaGravelSv.toFixed(2)} + ${(pondModel === 'wedge' ? pondWedge : pondDoee).toFixed(2)}`,
        eval: `${value.toFixed(2)}`,
        result: value },
    ],
  };
}

// Bio freeboard (template col BD):
//   MIN(sidewalk, curb-cut) − (surface elev + d_pond + 15-yr head)
// Blank head = 0. Returns null when the surface elevation is blank or no
// containment elevation is given (the template yields a 9E9 sentinel there).
// overflowElev only exists on old-schema workbooks; it joins the MIN when set.
export function bioFreeboardFt({ topElev, dPond, head15, overflowElev, sidewalkElev, curbCutElev }) {
  if (topElev == null) return null;
  const containments = [overflowElev, sidewalkElev, curbCutElev].filter(e => e != null);
  if (!containments.length) return null;
  return Math.min(...containments) - (topElev + _num(dPond) + _num(head15));
}

// Dry swale freeboard (template col BZ), evaluated per end:
//   US: MIN(top-bank, top-grade, curb-cut, sidewalk US) − (inv_US + H_cd + head)
//   DS: likewise with the DS tops and inv_DS.
// Blank H_cd → null (BZ returns ""). Blank tops are ignored; an end with no
// tops or a blank invert is ignored; both ends ignored → null. A blank
// 15-yr head counts as 0, as in the Excel formula.
export function drySwaleFreeboardFt({
  invUs, invDs, checkDamHeight, head15,
  topBankUs, topBankDs, topUs, topDs, curbCutUs, curbCutDs, sidewalkUs, sidewalkDs,
}) {
  if (checkDamHeight == null) return null;
  const end = (tops, inv) => {
    const t = tops.filter(v => v != null);
    if (!t.length || inv == null) return null;
    return Math.min(...t) - (_num(inv) + _num(checkDamHeight) + _num(head15));
  };
  const us = end([topBankUs, topUs, curbCutUs, sidewalkUs], invUs);
  const ds = end([topBankDs, topDs, curbCutDs, sidewalkDs], invDs);
  const ends = [us, ds].filter(v => v != null);
  return ends.length ? Math.min(...ends) : null;
}

// Bioretention 72-hour infiltration — official SWMP-BMP Calc
// '3.6 Bioretention' C68..C73:
//   C68 Ksat (note E68: must exceed 0.1 ft/day)   C69 td = 3 d   C70 nr = 0.4
//   C71 d_sump,max = Ksat·td/nr (Enhanced with Underdrain only)
//   C72 Sv_infiltrate = SA_bottom·Ksat·td
//   C73 Enhanced: Sv ≤ Sv_infiltrate; Enhanced with Underdrain:
//       d_sump ≤ d_sump,max → "Drains within 72 hours", else
//       "Exceeds 72 hours"; Standard → N/A.
// d_sump is template col Y (gravel below the underdrain). A blank SA_bot
// means SA_bot = SA_top.
export const BIO_TD_DAYS = 3;
export const BIO_SUMP_NR = 0.4;
export const BIO_MIN_KSAT = 0.1;
export const BIO_DRAINS = 'Drains within 72 hours';
export const BIO_EXCEEDS = 'Exceeds 72 hours';

export function bioInfiltrationCheck({ subType, saTop, saBot, ksat, sv, dSump }) {
  const k = _num(ksat);
  const bot = saBot == null ? _num(saTop) : _num(saBot);
  const svInfiltrate = bot * k * BIO_TD_DAYS;
  const ud = subType === 'Enhanced w/ Underdrain';
  const enh = subType === 'Enhanced';
  if (!ud && !enh) {
    return { applies: false, status: 'N/A', ksat: k, ksatOk: null, tdDays: BIO_TD_DAYS,
             svInfiltrate, dSumpMax: null, drains: null, steps: [] };
  }
  const dSumpMax = ud ? k * BIO_TD_DAYS / BIO_SUMP_NR : null;
  const drains = ud ? _num(dSump) <= dSumpMax : _num(sv) <= svInfiltrate;
  const steps = ud
    ? [{ expr: 'd_sump,max = Ksat × t_d / η_r   (t_d = 3 d, η_r = 0.4)',
         sub: `${k} × ${BIO_TD_DAYS} / ${BIO_SUMP_NR}`, eval: fmt(dSumpMax, 3), result: dSumpMax }]
    : [{ expr: 'Sv_infiltrate = SA_bot × Ksat × t_d   (t_d = 3 d)',
         sub: `${bot} × ${k} × ${BIO_TD_DAYS}`, eval: fmt(svInfiltrate, 2), result: svInfiltrate }];
  return { applies: true, status: drains ? BIO_DRAINS : BIO_EXCEEDS, ksat: k,
           ksatOk: k >= BIO_MIN_KSAT, tdDays: BIO_TD_DAYS, svInfiltrate, dSumpMax, drains, steps };
}

// Default Ksat (template PP col I / Bio col AB / Infiltration col CT): for
// PP Enhanced / Underdrained Enhanced, Bio Enhanced / Enhanced w/ Underdrain
// and Infiltration Trench / Basin, the PARAMS_Ksat value of the most
// restrictive HSG (D > C > B > A) with area in the BMP's CDA on
// CDA_Proposed; no HSG or any other sub-type → 0.
// Kept equal to the template's KSAT_SUBTYPES (tests/ksat-subtypes-sync.test.mjs).
export const KSAT_SUBTYPES = {
  'Permeable Pavement': ['Enhanced', 'Underdrained Enhanced'],
  'Bioretention':       ['Enhanced', 'Enhanced w/ Underdrain'],
  'Infiltration':       ['Trench', 'Basin'],
};
export function defaultKsat({ bmpType, subType, cdaId, cdaRows, ksatTable }) {
  if (!(KSAT_SUBTYPES[bmpType] || []).includes(subType)) return 0;
  const areaByHsg = { A: 0, B: 0, C: 0, D: 0 };
  // CDA_IDs compare case-insensitively, as the template's SUMIFS does.
  const id = String(cdaId ?? '').toLowerCase();
  for (const r of cdaRows || []) {
    if (cdaId !== undefined && String(r.cdaId ?? '').toLowerCase() !== id) continue;
    if (!(r.hsg in areaByHsg)) continue;
    areaByHsg[r.hsg] += _num(r.postIn ?? r.areaIn);
  }
  const hsg = ['D', 'C', 'B', 'A'].find(h => areaByHsg[h] > 0);
  if (!hsg) return 0;
  return _num(ksatTable?.[hsg]);
}

export function rvFromSv(sv, retMultiplier) {
  const value = sv * retMultiplier;
  return {
    value,
    units: 'cf',
    steps: [
      { expr:   'Rv = Sv × retention_multiplier',
        sub:    `${sv} × ${retMultiplier}`,
        eval:   `${sv} × ${retMultiplier}`,
        result: value },
    ],
  };
}

// Grass Channel — official SWMP-BMP Calc '3.9 O-1 Grass Channel' E22:
//   Rv = IF(C22="Yes", D22·0.3, D22·0.1)
// D22 Sv = the design-storm volume (Guidebook Eq. 3.22, template BMP col CX).
// The value the official calculator reports, for display next to the
// credited Rv. The credit itself follows the template (AQ = AO·AP with the
// PARAMS_BMP2 multiplier); the deck warns if the two factors ever differ.
export const GC_RV_FACTOR = 0.1;
export const GC_RV_FACTOR_AMENDED = 0.3;
export function grassChannelRv(sv, amended) {
  const f = amended ? GC_RV_FACTOR_AMENDED : GC_RV_FACTOR;
  const s = typeof sv === 'number' && Number.isFinite(sv) ? sv : 0;
  const value = s * f;
  return {
    value,
    units: 'cf',
    steps: [
      { expr:   `Rv = Sv × ${f} (${amended ? 'amended soils' : 'not amended'})`,
        sub:    `${s} × ${f}`,
        eval:   `${s} × ${f}`,
        result: value },
    ],
  };
}

// Impervious Surface Disconnection — official SWMP-BMP Calc '3.4 Impervious
// Surface Discon.' D26:D29 (Guidebook §3.4.8 / Table 3-10):
//   Rv = rate·SAp/100, rate in CF per 100 SF of receiving area.
// D-1 = simple disconnection to a pervious compacted cover area (A/B or C/D
// soils), D-2 = to a conserved natural cover area, D-3 = to a soil compost
// amended filter path. The template holds this Rv as the row's Sv (col CQ)
// with a PARAMS_BMP2 multiplier of 1. Unknown sub-type → rate 0.
export const DISC_RATE = Object.freeze({ 'D-1 (A/B)': 4, 'D-1 (C/D)': 2, 'D-2': 6, 'D-3': 4 });
// The official '3.4' row of each type (C = SAp, D = Rv).
export const DISC_SWMP_ROW = Object.freeze({ 'D-1 (A/B)': 26, 'D-1 (C/D)': 27, 'D-2': 28, 'D-3': 29 });
export function disconnectionRv(subType, sap) {
  const rate = DISC_RATE[subType] ?? 0;
  const a = typeof sap === 'number' && Number.isFinite(sap) ? sap : 0;
  const value = rate * a / 100;
  return {
    value,
    units: 'cf',
    steps: [
      { expr:   `Rv = ${rate} × SAp / 100 (${subType ?? ''})`,
        sub:    `${rate} × ${a} / 100`,
        eval:   `${rate} × ${a} / 100`,
        result: value },
    ],
  };
}

// Green Roof — official SWMP-BMP Calc '3.2 Green Roof' C35 (Guidebook
// §3.2.4 Eq. 3.1; §3.2.8 Rv = Sv):
//   Sv = SA·((d·ŋ1) + (DL·ŋ2))/12, × 0.5 when irrigated (C34 = "Irrigated")
// SA = roof area (ft², C29), d = media depth (in, C30, min. 3 in per E30),
// ŋ1 = media maximum water retention (C31; E31 baseline default 0.10),
// DL = drainage layer depth (in, C32; 0 when combined with the media),
// ŋ2 = drainage layer MWR (C33; E33 baseline default 0.0). Only intensive
// roofs may be irrigated (§3.2.5): the template's irrigated sub-type is
// "Intensive Irrigated". Template col CN; ŋ1 / ŋ2 null = the template's
// default formula (CK / CM) left in place; blank SA / d / DL count 0. A
// non-numeric ŋ1 (parse's invalid marker) makes CN #VALUE! → no Sv; a
// non-numeric ŋ2 reads 0 (CN takes N(CM)).
export const GR_ETA1_DEFAULT = 0.1;
export const GR_ETA2_DEFAULT = 0;
export const GR_IRRIGATED_FACTOR = 0.5;
export const GR_MIN_MEDIA_IN = 3;
export const GR_IRRIGATED_SUBTYPE = 'Intensive Irrigated';
export function greenRoofSv(g, subType) {
  const n = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  const fx = (v) => +Number(v).toFixed(6);
  const invalid = (v) => v != null && typeof v !== 'number';
  const sa = n(g?.sa), d = n(g?.d), dl = n(g?.dl);
  const eta1Invalid = invalid(g?.eta1), eta2Invalid = invalid(g?.eta2);
  const eta1 = g?.eta1 == null ? GR_ETA1_DEFAULT : n(g.eta1);
  const eta2 = g?.eta2 == null ? GR_ETA2_DEFAULT : n(g.eta2);
  const irrigated = subType === GR_IRRIGATED_SUBTYPE;
  const f = irrigated ? GR_IRRIGATED_FACTOR : 1;
  const value = eta1Invalid ? 0 : sa * ((d * eta1) + (dl * eta2)) / 12 * f;
  const tail = irrigated ? ` × ${GR_IRRIGATED_FACTOR}` : '';
  return {
    value,
    units: 'cf',
    irrigated,
    eta1,
    eta2,
    eta1Invalid,
    eta2Invalid,
    steps: [
      { expr:   `Sv = SA × ((d × ŋ1) + (DL × ŋ2)) / 12${tail}`,
        sub:    `${fx(sa)} × ((${fx(d)} × ${eta1Invalid ? 'not a number' : fx(eta1)}) + (${fx(dl)} × ${fx(eta2)})) / 12${tail}`,
        eval:   eta1Invalid ? 'ŋ1 not a number → #VALUE! → no Sv'
          : `${fx(sa)} × ${fx(d * eta1 + dl * eta2)} / 12${tail}`,
        result: value },
    ],
  };
}

// Infiltration — official SWMP-BMP Calc '3.8 Infiltration' C40:C50
// (Guidebook §3.8.4 Eqs. 3.11-3.16; §3.8.8 Rv = Sv):
//   C47 dmax = Ksat·td/ηr (Trench, Eq. 3.11) or Ksat·td (Basin, Eq. 3.15)
//   C48 "Within range" when d ≤ dmax, else "Out of Range" (72-hour drawdown)
//   C49 Sv = SA·(ηr·d + Ksat·tf) (Trench, Eq. 3.12) or SA·(d + Ksat·tf)
//       (Basin, Eq. 3.16)
// SA = practice area (ft², C40), ηr = stone reservoir porosity (C41,
// "Typically 0.40"), d = depth (ft, C42), Ksat (ft/d, C43; E43 "Must exceed
// 0.1 ft/day"), tf = 0.083 d (C44), td = 3 d (C45). DOEE's C46 blank is a
// trench. Template cols CV / CW. `ksat` / `etaR` are resolved numbers (the
// entered value or the default), or parse's invalid marker: text makes CV /
// CW #VALUE! → "" (no dmax, Sv 0 under AO's N()). A basin does not use ηr.
// A trench ηr of 0 gives no dmax (#DIV/0!) and Sv = SA·Ksat·tf.
export const INF_TF_DAYS = 0.083;
export const INF_TD_DAYS = 3;
export const INF_MIN_KSAT = 0.1;
export const INF_TRENCH_SUBTYPE = 'Trench';
export const INF_BASIN_SUBTYPE = 'Basin';
export const INF_BASIN_MAX_POND_FT = 2;   // Guidebook §3.8.4: ponding ≤ 24 in
export const INF_CDA_MAX_AC = 2;          // Guidebook §3.8.1: CDA < 2 ac
const _infNum = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const _infBad = (v) => v != null && typeof v !== 'number';
const _infFx = (v) => +Number(v).toFixed(6);

export function infiltrationDmax({ subType, ksat, etaR, d = null }) {
  const basin = subType === INF_BASIN_SUBTYPE;
  const invalid = _infBad(ksat) || (!basin && _infBad(etaR));
  const k = _infNum(ksat), n = _infNum(etaR);
  const value = invalid || (!basin && n === 0) ? null
    : basin ? k * INF_TD_DAYS : k * INF_TD_DAYS / n;
  const dd = typeof d === 'number' && Number.isFinite(d) ? d : null;
  const withinRange = value == null || dd == null ? null : dd <= value;
  const expr = basin ? 'dmax = Ksat × t_d' : 'dmax = Ksat × t_d / η_r';
  return {
    value, units: 'ft', basin, withinRange,
    steps: [
      { expr,
        sub:    basin ? `${_infFx(k)} × ${INF_TD_DAYS}` : `${_infFx(k)} × ${INF_TD_DAYS} / ${_infFx(n)}`,
        eval:   value == null ? 'not computed' : `${_infFx(value)}`,
        result: value },
    ],
  };
}

export function infiltrationSv({ subType, sa, d, ksat, etaR }) {
  const basin = subType === INF_BASIN_SUBTYPE;
  const invalid = _infBad(ksat) || (!basin && _infBad(etaR));
  const A = _infNum(sa), dd = _infNum(d), k = _infNum(ksat), n = _infNum(etaR);
  const value = invalid ? 0
    : basin ? A * (dd + k * INF_TF_DAYS) : A * (n * dd + k * INF_TF_DAYS);
  return {
    value, units: 'cf', basin,
    steps: [
      { expr:   basin ? 'Sv = SA × (d + Ksat × t_f)' : 'Sv = SA × (η_r × d + Ksat × t_f)',
        sub:    basin ? `${_infFx(A)} × (${_infFx(dd)} + ${_infFx(k)} × ${INF_TF_DAYS})`
          : `${_infFx(A)} × (${_infFx(n)} × ${_infFx(dd)} + ${_infFx(k)} × ${INF_TF_DAYS})`,
        eval:   invalid ? 'not a number → #VALUE! → no Sv'
          : `${_infFx(A)} × ${_infFx(basin ? dd + k * INF_TF_DAYS : n * dd + k * INF_TF_DAYS)}`,
        result: value },
    ],
  };
}

// Official General Retention Compliance Calculator, '2. BMP Data' col P:
//   P = 1.7/12 × (0·J + 0.25·K + 0.95·SUM(L:M))
// J/K/L/M = natural / compacted / impervious / BMP cover of the BMP's CDA.
// Same coefficients as PARAMS_Rv; Area_Summary col E sums them per land use.
export const MAX_CREDIT_LAND_USES = [
  'Natural (Woods)', 'Compacted (Open Space)',
  'Impervious Vehicular', 'Impervious Non-Vehicular', 'BMP',
];
export const DOEE_MAX_CREDIT_RV = {
  'Natural (Woods)': 0, 'Compacted (Open Space)': 0.25,
  'Impervious Vehicular': 0.95, 'Impervious Non-Vehicular': 0.95, 'BMP': 0.95,
};

// areaByLandUse: { [landUse]: sf } for one CDA (Within LOD, proposed).
// rvByLandUse: PARAMS_Rv table; a missing / non-numeric entry falls back
// to the DOEE coefficient. Other land uses add nothing (template SUMIFS).
export function maxBmpCredit(areaByLandUse = {}, rvByLandUse = DOEE_MAX_CREDIT_RV, maxCreditInches = 1.7) {
  const rvOf = (lu) => {
    const v = rvByLandUse?.[lu];
    return typeof v === 'number' && Number.isFinite(v) ? v : DOEE_MAX_CREDIT_RV[lu];
  };
  const terms = MAX_CREDIT_LAND_USES
    .map(lu => ({ lu, rv: rvOf(lu), area: Number(areaByLandUse?.[lu]) || 0 }));
  const weighted = terms.reduce((s, t) => s + t.rv * t.area, 0);
  const value = maxCreditInches / 12 * weighted;
  const used = terms.filter(t => t.area !== 0);
  const sub = used.length ? used.map(t => `${t.rv} × ${t.area}`).join(' + ') : '0';
  return {
    value,
    units: 'cf',
    steps: [
      { expr:   'Max BMP Credit = 1.7 / 12 × (0 × natural + 0.25 × compacted + 0.95 × (impervious + BMP))',
        sub:    `${maxCreditInches} / 12 × (${sub})`,
        eval:   `${maxCreditInches} / 12 × ${Number(weighted.toFixed(4))}`,
        result: value },
    ],
  };
}

const TREE_COUNT_KEY = {
  plantedSmall:     'T-1 Small',
  plantedLarge:     'T-1 Large',
  preservedSmall:   'T-2 Small',
  preservedLarge:   'T-2 Large',
  preservedSpecial: 'T-2 Special',
  preservedHeritage:'T-2 Heritage',
};

export function treeRetentionCredit(counts, treeCredits) {
  const lines = [];
  let value = 0;
  for (const [countKey, creditKey] of Object.entries(TREE_COUNT_KEY)) {
    const n = counts[countKey] || 0;
    if (!n) continue;
    const credit = treeCredits[creditKey] || 0;
    value += n * credit;
    lines.push(`${n}×${credit}`);
  }
  return {
    value,
    units: 'cf',
    steps: [
      { expr:   'Rv_trees = Σ (count × credit)',
        sub:    lines.join(' + ') || '0',
        eval:   `${value}`,
        result: value },
    ],
  };
}

// ─── Composite CN + detention ────────────────────────────────────────────────

export function compositeCn(areas, cnByLandUse) {
  const keys = Object.keys(areas);
  const totalArea = keys.reduce((s, k) => s + (areas[k] || 0), 0);
  if (totalArea === 0) return { value: 0, units: '', steps: [] };
  const num = keys.reduce((s, k) => s + (areas[k] || 0) * cnByLandUse[k], 0);
  const value = num / totalArea;
  const subs = keys
    .filter(k => areas[k] > 0)
    .map(k => `${areas[k]}·${cnByLandUse[k]}`)
    .join(' + ');
  return {
    value,
    units: '',
    steps: [
      { expr:   'CN = Σ(A_i · CN_i) / Σ A_i',
        sub:    `(${subs}) / ${totalArea}`,
        eval:   `${num.toFixed(0)} / ${totalArea}`,
        result: value },
    ],
  };
}

export const scsRunoffDepth = tr55RunoffDepth;

export const LAND_USE_TO_DETENTION_KEY = {
  'Natural (Woods)':          'Natural',
  'Compacted (Open Space)':   'Compacted',
  'Impervious Vehicular':     'Impervious',
  'Impervious Non-Vehicular': 'Impervious',
  'BMP':                      'BMP',
};

function _sdaAreasFromRows(sdaRows, which) {
  // which = 'pre' | 'post'
  const key = which + 'In';
  const out = { Natural: 0, Compacted: 0, Impervious: 0, BMP: 0 };
  for (const row of sdaRows) {
    const k = LAND_USE_TO_DETENTION_KEY[row.landUse];
    if (k) out[k] += row[key] || 0;
  }
  return out;
}

export function detentionSummary(sdas, p2In, p15In, detentionCn) {
  // sdas can either be: (a) list of per-SDA {sdaId, pre, post} objects (pre-aggregated), or
  // (b) list of SDA data rows with landUse + preIn + postIn. We detect by checking for
  //     'pre' / 'post' keys on the first element.
  let perSdaInput;
  if (sdas.length === 0) {
    perSdaInput = [];
  } else if ('pre' in sdas[0] && 'post' in sdas[0]) {
    perSdaInput = sdas;
  } else {
    // Group raw rows by sdaId first.
    const by = {};
    for (const r of sdas) {
      if (!by[r.sdaId]) by[r.sdaId] = [];
      by[r.sdaId].push(r);
    }
    perSdaInput = Object.entries(by).map(([sdaId, rows]) => ({
      sdaId,
      pre:  _sdaAreasFromRows(rows, 'pre'),
      post: _sdaAreasFromRows(rows, 'post'),
    }));
  }

  const perSda = perSdaInput.map(sda => {
    const preCn  = compositeCn(sda.pre,  detentionCn).value;
    const postCn = compositeCn(sda.post, detentionCn).value;
    const p2PreQ   = scsRunoffDepth(p2In,  preCn);
    const p2PostQ  = scsRunoffDepth(p2In,  postCn);
    const p15PreQ  = scsRunoffDepth(p15In, preCn);
    const p15PostQ = scsRunoffDepth(p15In, postCn);
    return {
      sdaId: sda.sdaId,
      preCn, postCn,
      p2PreQ, p2PostQ, p2Required: p2PostQ > p2PreQ,
      p15PreQ, p15PostQ, p15Required: p15PostQ > p15PreQ,
    };
  });
  const anyRequired = perSda.some(s => s.p2Required || s.p15Required);
  return { perSda, anyRequired };
}

// ─── Site aggregates ─────────────────────────────────────────────────────────

const LAND_USE_TO_SITE_KEY = {
  'Natural (Woods)':          'natural',
  'Compacted (Open Space)':   'compacted',
  'Impervious Vehicular':     'impervious',
  'Impervious Non-Vehicular': 'impervious',
  'BMP':                      'bmp',
};

export function siteAggregateLandCover(sdas) {
  const empty = () => ({ natural: 0, compacted: 0, impervious: 0, bmp: 0 });
  const pre = empty();
  const post = empty();
  for (const row of sdas) {
    const k = LAND_USE_TO_SITE_KEY[row.landUse];
    if (!k) continue;
    pre[k]  += row.preIn  || 0;
    post[k] += row.postIn || 0;
  }
  const total = (o) => o.natural + o.compacted + o.impervious + o.bmp;
  return {
    pre, post,
    preTotal:  total(pre),
    postTotal: total(post),
    impPctPre:  total(pre)  ? pre.impervious  / total(pre)  * 100 : 0,
    impPctPost: total(post) ? post.impervious / total(post) * 100 : 0,
  };
}

export function siteSwrv(sdas, rainfallIn, params) {
  const terms = sdas.map(r => ({
    landUse: r.landUse,
    area:    r.postIn || 0,
    rv:      params.rv[r.landUse] || 0,
  })).filter(t => t.area > 0);
  const sumAR = terms.reduce((s, t) => s + t.area * t.rv, 0);
  const value = sumAR * rainfallIn / 12;
  const subs = terms.map(t => `${t.area}·${t.rv}`).join(' + ') || '0';
  return {
    value,
    units: 'cf',
    steps: [
      { expr:   'Site SWRv = (P/12) × Σ(A_i · Rv_i)   [informational — compliance is per-SDA]',
        sub:    `(${rainfallIn}/12) × (${subs})`,
        eval:   `${(rainfallIn/12).toFixed(4)} × ${sumAR.toFixed(2)}`,
        result: value },
    ],
  };
}

// ─── Trace variants used by EISA render pages ───────────────────────────────
// Row shape divergence: trace variants take `{area, landUse, hsg}` objects
// (easier to destructure in .map and makes perRow output self-describing).
// The scalar siblings eisaDirectTotalVolumeCf and tr55TotalVolumeCf take
// `[area, landUse, hsg]` tuples. If you call both from one call site, build
// two row arrays.

export function eisaDirectVolumeTraceCf(rows, P) {
  const perRow = rows.map(r => {
    if (!['A', 'B', 'C', 'D'].includes(r.hsg)) {
      throw new Error(`No EISA Direct entry for ('${r.landUse}', '${r.hsg}')`);
    }
    const depth = eisaDirectRunoffDepth(r.landUse, r.hsg, P);
    return {
      landUse: r.landUse,
      hsg: r.hsg,
      area: r.area,
      depthIn: depth,
      volumeCf: r.area * depth / 12,
    };
  });
  const value = perRow.reduce((s, r) => s + r.volumeCf, 0);
  return {
    value,
    units: 'cf',
    perRow,
    steps: [
      { expr: 'EISA Direct — total runoff = Σ (A_i × depth_i / 12)',
        sub:  `Σ over ${perRow.length} rows`,
        eval: `${perRow.map(r => `${r.area}·${r.depthIn.toFixed(3)}/12`).join(' + ')}`,
        result: value },
    ],
  };
}

// ─── Time of Concentration (NRCS TR-55) ─────────────────────────────────────

// Shallow-concentrated flow velocity coefficients (TR-55 Fig 3-1).
// Template dropdown offers only "paved" / "unpaved"; the workbook formula
// treats anything other than "paved" as unpaved.
export const SHALLOW_FLOW_K = {
  paved:   20.3282,
  unpaved: 16.1345,
};

export function tcSheetFlow({ length, slope, n, P2 }) {
  if (!(length > 0 && slope > 0 && n > 0 && P2 > 0)) return null;
  const Tt_hr = 0.007 * Math.pow(n * length, 0.8)
              / (Math.pow(P2, 0.5) * Math.pow(slope, 0.4));
  return Tt_hr * 60;
}

export function tcShallowFlow({ length, slope, surface }) {
  if (!(length > 0 && slope > 0)) return null;
  const key = String(surface ?? '').trim().toLowerCase();
  const k = SHALLOW_FLOW_K[key] ?? SHALLOW_FLOW_K.unpaved;
  const V = k * Math.sqrt(slope);
  return length / (V * 60);
}

export function tcChannelFlow({ length, velocity }) {
  if (!(length > 0 && velocity > 0)) return null;
  return length / (velocity * 60);
}

export function timeOfConcentration(segments) {
  const perSegment = segments.map(s => {
    if (s.type === 'sheet')   return tcSheetFlow(s);
    if (s.type === 'shallow') return tcShallowFlow(s);
    if (s.type === 'channel') return tcChannelFlow(s);
    return null;
  });
  const total = perSegment.reduce((a, t) => a + (t || 0), 0);
  // TR-55 / DOEE floor: Tc_final >= 0.1 hr (6 min).
  return Math.max(total, 6);
}

// Final Tc in minutes: a direct entry overrides the computed sum, and the
// TR-55 / DOEE 6-minute floor applies to both paths.
export function tcFinalMin(tcDirectMin, segments) {
  if (tcDirectMin != null) return Math.max(tcDirectMin, 6);
  if (!segments || segments.length === 0) return null;
  return timeOfConcentration(segments);
}

export function tr55VolumeTraceCf(rows, P) {
  const perRow = rows.map(r => {
    const cnRow = CN[r.landUse];
    if (!cnRow || cnRow[r.hsg] == null) {
      throw new Error(`No CN entry for ('${r.landUse}', '${r.hsg}')`);
    }
    const cn = cnRow[r.hsg];
    const depth = tr55RunoffDepth(P, cn);
    return {
      landUse: r.landUse,
      hsg: r.hsg,
      area: r.area,
      cn,
      depthIn: depth,
      volumeCf: r.area * depth / 12,
    };
  });
  const value = perRow.reduce((s, r) => s + r.volumeCf, 0);
  return {
    value,
    units: 'cf',
    perRow,
    steps: [
      { expr: 'TR-55 — Q = (P − 0.2S)² / (P + 0.8S)   where S = 1000/CN − 10',
        sub:  `Σ over ${perRow.length} rows (A × Q / 12)`,
        eval: `${perRow.map(r => `${r.area}·${r.depthIn.toFixed(3)}/12`).join(' + ')}`,
        result: value },
    ],
  };
}

// ─── TR-55 Graphical Peak Discharge (Appendix F) ────────────────────────────

export const SQFT_PER_ACRE = 43560;
export const SQFT_PER_SQMI = 27878400;
export const DEFAULT_TC_HR = 0.1;

// NRCS TR-55 unit peak discharge (Appendix F log-polynomial).
// paramsTr55 shape: [[IaP, C0, C1, C2], ...] sorted ascending by IaP.
// Returns qu in csm/in. Clamps IaP to the tabulated [0.10, 0.50] range
// (values below 0.10 use the 0.10 curve, per TR-55 Exhibit 4-II); linear
// interpolation between bins.
//
// Intentional deviation: the DOEE SWMP-BMP Calc template uses MATCH(...,1),
// which returns #N/A for Ia/P below 0.10, so its IFERROR sets qu = 0. This
// engine instead clamps to the 0.10 curve because that is the physically
// correct TR-55 Exhibit 4-II behavior. The DOEE spreadsheet remains the
// authoritative compliance source; this is a cross-check.
export function tr55UnitPeakDischarge(tcHr, iaOverP, paramsTr55) {
  if (!(tcHr > 0) || !paramsTr55 || paramsTr55.length < 2) return null;
  const N = paramsTr55.length;
  const iaFirst = paramsTr55[0][0], iaLast = paramsTr55[N - 1][0];
  const iap = Math.min(Math.max(iaOverP, iaFirst), iaLast);
  let lo = 0;
  for (let i = 0; i < N - 1; i++) {
    if (paramsTr55[i][0] <= iap && paramsTr55[i + 1][0] >= iap) { lo = i; break; }
  }
  if (iap >= iaLast) lo = N - 2;
  const hi = lo + 1;
  const [iapLo, c0Lo, c1Lo, c2Lo] = paramsTr55[lo];
  const [iapHi, c0Hi, c1Hi, c2Hi] = paramsTr55[hi];
  const f = (iap - iapLo) / (iapHi - iapLo);
  const C0 = c0Lo + f * (c0Hi - c0Lo);
  const C1 = c1Lo + f * (c1Hi - c1Lo);
  const C2 = c2Lo + f * (c2Hi - c2Lo);
  const lt = Math.log10(tcHr);
  return Math.pow(10, C0 + C1 * lt + C2 * lt * lt);
}

// TR-55 Eq 4-1: Qp = qu * Am * Q * Fp; Fp = 1.0.
export function tr55PeakDischargeCfs(qu, areaMi2, runoffIn) {
  if (qu == null || !(areaMi2 > 0)) return null;
  return qu * areaMi2 * (runoffIn || 0);
}

// ─── 2020 DOEE CDA-level detention (BMP-adjusted) ───────────────────────────

// Adj Q = max(0, PostQ − BMP_Sv·12 / DA_SF). BMP storage subtracts from the
// post-development runoff depth as an equivalent uniform withdrawal. When
// DA_SF <= 0 the builder's IFERROR falls back to PostQ unchanged.
export function detentionBmpAdjustedQ(qPostIn, bmpSvCf, daSf) {
  if (!(daSf > 0)) return qPostIn;
  const reductionIn = (bmpSvCf || 0) * 12 / daSf;
  return Math.max(0, (qPostIn || 0) - reductionIn);
}

// Closed-form inverse of the SCS runoff equation, solving for S given Q and P:
//   S_adj = 5·(P + 2Q − sqrt(Q·(4Q + 5P)))
//   CN    = 1000/(S_adj + 10)
// Returns 0 when Q <= 0 (sufficient storage → no runoff → no CN needed).
export function detentionBmpAdjustedCn(adjQIn, pIn) {
  if (!(adjQIn > 0) || !(pIn > 0)) return 0;
  const sAdj = 5 * (pIn + 2 * adjQIn - Math.sqrt(adjQIn * (4 * adjQIn + 5 * pIn)));
  return 1000 / (sAdj + 10);
}

// Trigger check per 2020 DOEE methodology:
//   2-yr  → Adj CN > 70
//   15-yr → Adj CN > Pre CN
//   100-yr → no trigger
// A Tidal MS4 site needs no 2-yr detention (official General Retention
// '3. Detention' AD7: IF(D4="Tidal MS4","No",…)); the 15-yr check (AI7)
// has no such exemption.
export function detentionBmpRequired(adjCn, cnPre, stormLabel, ms4 = null) {
  if (stormLabel === '2-yr')  return ms4 === 'Tidal MS4' ? 'No' : adjCn > 70 ? 'Yes' : 'No';
  if (stormLabel === '15-yr') return adjCn > cnPre ? 'Yes' : 'No';
  return '—';
}

// ─── EISA §438 Direct Determination timestep engine ─────────────────────────

// SCS Type II dimensionless cumulative rainfall distribution.
// 240 × 6-min steps; cumulative fraction of the 24-hour depth. Mid-storm
// burst (~t=12 hr) delivers ~50% of the total. Values transcribed from
// NRCS TR-55 Table 5-1 (24-hour Type II, mid-Atlantic incl. DC).
const _TR55_TYPE_II_6MIN_STR = `
0.000,0.001,0.002,0.003,0.004,0.005,0.006,0.007,0.008,0.009,
0.010,0.011,0.012,0.013,0.015,0.016,0.017,0.018,0.019,0.021,
0.022,0.023,0.025,0.026,0.028,0.029,0.031,0.032,0.034,0.035,
0.037,0.039,0.040,0.042,0.044,0.046,0.047,0.049,0.051,0.053,
0.055,0.057,0.059,0.061,0.063,0.065,0.067,0.069,0.071,0.074,
0.076,0.078,0.081,0.083,0.086,0.088,0.091,0.093,0.096,0.099,
0.102,0.104,0.107,0.110,0.113,0.116,0.119,0.122,0.126,0.129,
0.132,0.135,0.139,0.142,0.146,0.150,0.153,0.157,0.161,0.165,
0.169,0.173,0.177,0.181,0.185,0.190,0.194,0.199,0.203,0.208,
0.213,0.218,0.223,0.228,0.233,0.239,0.244,0.250,0.256,0.262,
0.268,0.275,0.282,0.289,0.296,0.303,0.311,0.319,0.328,0.337,
0.347,0.357,0.368,0.380,0.393,0.407,0.422,0.439,0.457,0.478,
0.500,0.541,0.577,0.608,0.634,0.657,0.678,0.696,0.711,0.724,
0.736,0.746,0.755,0.763,0.770,0.777,0.784,0.790,0.795,0.801,
0.806,0.811,0.815,0.820,0.824,0.828,0.832,0.835,0.839,0.842,
0.846,0.849,0.852,0.855,0.858,0.861,0.864,0.867,0.869,0.872,
0.874,0.877,0.879,0.881,0.883,0.886,0.888,0.890,0.892,0.894,
0.896,0.898,0.900,0.902,0.904,0.906,0.907,0.909,0.911,0.912,
0.914,0.916,0.917,0.919,0.920,0.922,0.923,0.925,0.926,0.928,
0.929,0.931,0.932,0.933,0.935,0.936,0.938,0.939,0.940,0.942,
0.943,0.944,0.946,0.947,0.948,0.950,0.951,0.952,0.953,0.955,
0.956,0.957,0.958,0.959,0.961,0.962,0.963,0.964,0.965,0.967,
0.968,0.969,0.970,0.971,0.972,0.974,0.975,0.976,0.977,0.978,
0.979,0.980,0.982,0.983,0.984,0.985,0.986,0.987,0.988,1.000`;

export const SCS_TYPE_II_CURVE = _TR55_TYPE_II_6MIN_STR
  .replace(/\s+/g, '')
  .split(',')
  .map(Number);

// Scale the dimensionless curve to a total depth; 240 timesteps of
// { tMin, pInRate (in/hr average over the 6-min step), pCumIn }.
const HYETO_STEP_MIN = 6;
export function scsType2Hyetograph(totalDepthIn) {
  if (!(totalDepthIn > 0)) return [];
  const steps = [];
  let prevCum = 0;
  for (let i = 0; i < SCS_TYPE_II_CURVE.length; i++) {
    const pCumIn = SCS_TYPE_II_CURVE[i] * totalDepthIn;
    const dCum   = pCumIn - prevCum;
    const pInRate = (dCum / HYETO_STEP_MIN) * 60;
    steps.push({ tMin: i * HYETO_STEP_MIN, pInRate, pCumIn });
    prevCum = pCumIn;
  }
  return steps;
}

// Horton infiltration rate at time t (hours): f(t) = fMin + (fMax - fMin)e^(-k t).
export function hortonInfilRate(fMax, fMin, k, tHours) {
  if (fMax == null || fMin == null || k == null) return null;
  return fMin + (fMax - fMin) * Math.exp(-k * tHours);
}

// EISA §438 Direct Determination timestep trace. Distributes P over 24 hr
// via the SCS Type II hyetograph, computes per-6-min excess runoff for
// pre/post land cover, and withdraws BMP storage from a cumulative budget.
//
// Loss model: a single area-weighted Horton rate per phase, averaged over
// the FULL phase area (HSGs without PARAMS entries contribute zero
// infiltration). If no phase area matches a Horton HSG, or params.horton is
// absent/empty, the engine falls back to an SCS-CN stand-in (CN 80 pre /
// 95 post) and records the path in `lossModelUsed`.
//
// BMP storage: `bmps[].rvApplied` (falling back to `rvCf`) is summed into a
// shared volume budget. Each step withdraws up to the step's post-runoff
// volume from the remaining budget, so storage is fully usable.
//
// Educational cross-check only — the DOEE spreadsheet is authoritative.
export function eisaTimestepTrace({ sdas, bmps, params, P = 1.7, lossModel = 'horton' }) {
  const hyeto = scsType2Hyetograph(P);
  const totalBmpSv = (bmps || []).reduce((a, b) => a + (b.rvApplied ?? b.rvCf ?? 0), 0);

  const _sumArea = (phase) => (sdas || []).reduce((a, s) => a + (s[phase] || 0), 0);
  const aPreSf  = _sumArea('preIn');
  const aPostSf = _sumArea('postIn');

  // Area-weighted Horton parameters per phase. The denominator is the full
  // phase area; unmatched HSGs (e.g. D, or null) simply contribute no
  // infiltration. `matched` records how much area actually resolved a row.
  const weighted = (phase) => {
    let fMax = 0, fMin = 0, k = 0, area = 0, matched = 0;
    for (const s of (sdas || [])) {
      const a = s[phase] || 0;
      if (!a) continue;
      area += a;
      const h = params?.horton?.[s.hsg];
      if (!h) continue;
      matched += a;
      fMax += a * (h.fMax ?? 0);
      fMin += a * (h.fMin ?? 0);
      k    += a * (h.k ?? 4);
    }
    if (area === 0) return { fMax: 0, fMin: 0, k: 0, area: 0, matched: 0 };
    return { fMax: fMax / area, fMin: fMin / area, k: k / area, area, matched };
  };
  const hPre  = weighted('preIn');
  const hPost = weighted('postIn');

  const haveHorton = !!params?.horton
    && Object.keys(params.horton).length > 0
    && (hPre.matched > 0 || hPost.matched > 0);
  const lossModelUsed = (lossModel === 'horton' && haveHorton) ? 'horton' : 'scs-cn';

  const empty = {
    lossModelUsed,
    timeSteps: [],
    areaSf: { pre: aPreSf, post: aPostSf },
    bmpSvCf: totalBmpSv,
    bmpSvUsedCf: 0,
    stepMin: HYETO_STEP_MIN,
    peaks:    { preIn: 0, postIn: 0, postWithBmpIn: 0 },
    totals:   { preCf: 0, postCf: 0, netPostCf: 0 },
  };
  if (hyeto.length === 0 || (aPreSf <= 0 && aPostSf <= 0)) return empty;

  const stepHr = HYETO_STEP_MIN / 60;

  // Shared cumulative BMP-storage budget.
  let bmpRemainingCf = totalBmpSv;
  const _applyBmp = (excessPostIn) => {
    const daSf = aPostSf > 0 ? aPostSf : 1;
    const stepRunoffCf = excessPostIn * daSf / 12;
    const usedCf = Math.max(0, Math.min(bmpRemainingCf, stepRunoffCf));
    bmpRemainingCf -= usedCf;
    const netPostIn = Math.max(0, excessPostIn - usedCf * 12 / daSf);
    return { usedCf, netPostIn };
  };

  // SCS-CN fallback constants (hoisted out of the loop).
  const Sp    = 1000 / 80 - 10;
  const Spost = 1000 / 95 - 10;
  const _scsQ = (P_, S) => (P_ > 0.2 * S ? (P_ - 0.2 * S) ** 2 / (P_ + 0.8 * S) : 0);

  let peakPre = 0, peakPost = 0, peakPostWithBmp = 0;
  let totalPreIn = 0, totalPostIn = 0, totalNetPostIn = 0;

  const timeSteps = hyeto.map((row, i) => {
    const tHours = row.tMin / 60;
    const rainIn = row.pInRate * stepHr;
    let infilIn, excessPreIn, excessPostIn;

    if (lossModelUsed === 'scs-cn') {
      const qPreCum  = _scsQ(row.pCumIn, Sp);
      const qPostCum = _scsQ(row.pCumIn, Spost);
      const prevPreCum  = i > 0 ? _scsQ(hyeto[i - 1].pCumIn, Sp)    : 0;
      const prevPostCum = i > 0 ? _scsQ(hyeto[i - 1].pCumIn, Spost) : 0;
      infilIn = 0;
      excessPreIn  = Math.max(0, qPreCum  - prevPreCum);
      excessPostIn = Math.max(0, qPostCum - prevPostCum);
    } else {
      const fPre  = hortonInfilRate(hPre.fMax,  hPre.fMin,  hPre.k,  tHours) ?? 0;
      const fPost = hortonInfilRate(hPost.fMax, hPost.fMin, hPost.k, tHours) ?? 0;
      infilIn = Math.min(rainIn, fPost * stepHr);
      excessPreIn  = Math.max(0, rainIn - Math.min(rainIn, fPre * stepHr));
      excessPostIn = Math.max(0, rainIn - infilIn);
    }

    const { usedCf, netPostIn } = _applyBmp(excessPostIn);

    totalPreIn += excessPreIn; totalPostIn += excessPostIn; totalNetPostIn += netPostIn;
    peakPre = Math.max(peakPre, excessPreIn);
    peakPost = Math.max(peakPost, excessPostIn);
    peakPostWithBmp = Math.max(peakPostWithBmp, netPostIn);
    return { tMin: row.tMin, rainIn, infilIn,
             excessPreIn, excessPostIn, bmpStorageUsedCf: usedCf, netPostIn };
  });

  return {
    lossModelUsed,
    timeSteps,
    areaSf: { pre: aPreSf, post: aPostSf },
    bmpSvCf: totalBmpSv,
    bmpSvUsedCf: totalBmpSv - bmpRemainingCf,
    stepMin: HYETO_STEP_MIN,
    peaks: { preIn: peakPre, postIn: peakPost, postWithBmpIn: peakPostWithBmp },
    totals: {
      preCf:     totalPreIn     * (aPreSf  || 0) / 12,
      postCf:    totalPostIn    * (aPostSf || 0) / 12,
      netPostCf: totalNetPostIn * (aPostSf || 0) / 12,
    },
  };
}
