// src/mappings/bmp-sv.mjs
// DOEE storage volume (Sv, CF) for one parsed BMP — the value written to the
// compliance cells General Retention '2. BMP Data'!S and SWDB 'BMPs'!V.
//
// Same math as the summary calculator engine (summary_calculator/src/calc.mjs
// ppSizingSv / bioSizingSv / drySwaleSizingSv / checkDamWedgeSv / defaultKsat)
// and the template BMP sheet col AO. Copied here because the populator is a
// separate app with its own build. The official DOEE SWMP-BMP Calc remains the
// authoritative compliance source.
//
//   Permeable Pavement (DOEE Eq 3.4): Ap·(dp·ηr + Ksat·tf), tf = 0.083 d
//   Bioretention       (DOEE Eq 3.5):
//     SAbot·((d_topsoil + d_media)·ηmedia + (d_choker + d_gravel)·ηgravel) + SAavg·d_pond
//   Dry Swale          (DOEE Eq 3.23): same as bioretention. Swale Method =
//     'Actual' replaces SAavg·d_pond with the truncated check-dam wedge
//     Ncd·w·(X ≥ H/S ? H²/(2S) : X·(H − S·X/2)), Ncd = floor(L/X),
//     S = (inv_US − inv_DS)/L. Incomplete wedge geometry → DOEE value.
//   Wet Swale: permanent pool + extended-detention volume (template AG = AE + AF).
//   Grass Channel: the design-storm volume (template CX; SWMP-BMP Calc
//     '3.9 O-1' D22, Guidebook Eq. 3.22), only with a PARAMS row (AO gate).
//   Rainwater Harvesting: the Sv from DOEE's RWH calculator (template CO;
//     'Storage Volume Results (in ft3)' row 20), only with a PARAMS row.
//   Impervious Surface Disconnection: the Rv rate·SAp/100 held as its Sv
//     (template CQ; SWMP-BMP Calc '3.4 Impervious Surface Discon.' D26:D29),
//     only with a PARAMS row.
//   Green Roof: SA·((d·ŋ1) + (DL·ŋ2))/12, × 0.5 on Intensive Irrigated
//     (template CN; SWMP-BMP Calc '3.2 Green Roof' C35, Guidebook Eq. 3.1),
//     only with a PARAMS row.
//   Infiltration: SA·(ηr·d + Ksat·tf) (Trench) or SA·(d + Ksat·tf) (Basin),
//     tf = 0.083 d (template CW; SWMP-BMP Calc '3.8 Infiltration' C49,
//     Guidebook Eqs. 3.12 / 3.16), only with a PARAMS row.

export const PP_TF_DAYS = 0.083;

// One spec per BMP type the populator handles:
//   params    — credited through PARAMS_BMP / PARAMS_BMP2 (template J/S/Z/AP):
//               exactly the template's BMP_PARAM_ROWS types
//               (summary_calculator/tests/param-types-sync.test.mjs);
//   swmpSheet — the SWMP-BMP Calc sheet its file fills (swmp-bmp-calc.mjs);
//   ksatSub   — the parsed sub-object holding its typed Ksat (types with a
//               Ksat default only; KSAT_SUBTYPES lists their sub-types).
export const BMP_TYPE_SPECS = {
  'Permeable Pavement': { params: true,  swmpSheet: '3.5 Permeable Pavement', ksatSub: 'pp' },
  'Bioretention':       { params: true,  swmpSheet: '3.6 Bioretention', ksatSub: 'bio' },
  'Dry Swale':          { params: true,  swmpSheet: '3.9 O-2 Dry Swale' },
  'Wet Swale':          { params: true,  swmpSheet: '3.9 O-3 Wet Swale' },
  'Grass Channel':      { params: true,  swmpSheet: '3.9 O-1 Grass Channel' },
  // '3.3 Rainwater Harvesting' has no inputs: the Sv comes from DOEE's
  // separate RWH calculator (rainwater-harvesting.mjs), so no SWMP file.
  'Rainwater Harvesting': { params: true, swmpSheet: null },
  'Impervious Surface Disconnection': { params: true, swmpSheet: '3.4 Impervious Surface Discon.' },
  'Green Roof':         { params: true,  swmpSheet: '3.2 Green Roof' },
  'Infiltration':       { params: true,  swmpSheet: '3.8 Infiltration', ksatSub: 'infiltration' },
  'Planted Trees':      { params: false, swmpSheet: '3.14 Tree Planting Preservation' },
  'Preserve Trees':     { params: false, swmpSheet: '3.14 Tree Planting Preservation' },
};

// Impervious Surface Disconnection: official SWMP-BMP Calc '3.4 Impervious
// Surface Discon.' row per type and its rate (D = rate·C/100, CF per 100 SF
// of receiving area; Guidebook Table 3-10), plus the General Retention
// 'BMP Types' A4:A7 group and SWDB 'BMP Types' type names.
export const DISC_RATE = Object.freeze({ 'D-1 (A/B)': 4, 'D-1 (C/D)': 2, 'D-2': 6, 'D-3': 4 });
export const DISC_SWMP_ROW = Object.freeze({ 'D-1 (A/B)': 26, 'D-1 (C/D)': 27, 'D-2': 28, 'D-3': 29 });
export const DISC_GR_GROUP = Object.freeze({
  'D-1 (A/B)': 'Disconnection to a Pervious Area (A/B Soils)',
  'D-1 (C/D)': 'Disconnection to a Pervious Area (C/D Soils)',
  'D-2':       'Disconnection to a Conservation Area',
  'D-3':       'Disconnection to Amended Soils',
});
export const DISC_SWDB_TYPE = Object.freeze({
  'D-1 (A/B)': 'Simple disconnection to a pervious area - A/B Soils',
  'D-1 (C/D)': 'Simple disconnection to a pervious area - C/D Soils',
  'D-2':       'Simple disconnection to a conservation area',
  'D-3':       'Simple disconnection to amended soils',
});

// The receiving area SAp (template col CP) of a disconnection row with a
// known sub-type — General Retention '2. BMP Data' G and SWDB 'BMPs' W;
// null on any other row (tree rows included) or when SAp is blank.
export function discReceivingArea(bmp) {
  if (bmp.treeClass || bmp.type !== 'Impervious Surface Disconnection') return null;
  if (!(bmp.subType in DISC_RATE)) return null;
  const a = bmp.disc?.sap;
  return typeof a === 'number' && Number.isFinite(a) ? a : null;
}

// Green Roof: official SWMP-BMP Calc '3.2 Green Roof' baseline MWR defaults
// (E31 ŋ1 0.10, E33 ŋ2 0.0; template CK / CM), the C35 irrigation factor,
// the template sub-type that is irrigated (only intensive roofs may be,
// Guidebook §3.2.5), and the SWDB 'BMP Types' type names.
export const GR_ETA1_DEFAULT = 0.1;
export const GR_ETA2_DEFAULT = 0;
export const GR_IRRIGATED_FACTOR = 0.5;
export const GR_IRRIGATED_SUBTYPE = 'Intensive Irrigated';
export const GR_SWDB_TYPE = Object.freeze({
  'Extensive':           'Extensive green roof',
  'Intensive':           'Intensive green roof',
  'Intensive Irrigated': 'Intensive green roof',
});

// The values the template's CN uses: ŋ1 / ŋ2 typed, else the DOEE default
// (parse gives null while the template's default formula is in place);
// a blank DL is 0. SA / d stay null when blank. A non-numeric ŋ1 / ŋ2
// (parse's invalid marker) is reported in eta1Invalid / eta2Invalid and
// counts 0 (ŋ1 makes CN #VALUE!, so bmpSv gives no Sv; CN reads ŋ2 with N()).
export function greenRoofInputs(bmp) {
  const g = bmp.greenRoof || {};
  const invalid = (v) => v != null && typeof v !== 'number';
  return {
    sa:   _isNum(g.sa) ? g.sa : null,
    d:    _isNum(g.d) ? g.d : null,
    eta1: g.eta1 == null ? GR_ETA1_DEFAULT : _num(g.eta1),
    dl:   _num(g.dl),
    eta2: g.eta2 == null ? GR_ETA2_DEFAULT : _num(g.eta2),
    eta1Invalid: invalid(g.eta1) ? String(g.eta1.text ?? g.eta1) : null,
    eta2Invalid: invalid(g.eta2) ? String(g.eta2.text ?? g.eta2) : null,
  };
}

// Informational warning when a green roof's Sv rests on DOEE's baseline MWR
// defaults (ŋ2 only matters with a drainage layer); null otherwise.
export function greenRoofMwrWarning(bmp) {
  if (bmp.type !== 'Green Roof' || !bmp.greenRoof) return null;
  const g = bmp.greenRoof;
  const used = [];
  if (g.eta1 == null) used.push(`ŋ1 = ${GR_ETA1_DEFAULT} (C31)`);
  if (g.eta2 == null && _num(g.dl) > 0) used.push(`ŋ2 = ${GR_ETA2_DEFAULT} (C33)`);
  if (!used.length) return null;
  return `${bmp.name}: MWR defaults used (SWMP-BMP Calc '3.2' C31 / C33 baseline): ${used.join(', ')} ` +
    'is DOEE’s value for an unknown maximum water retention — replace with the tested value of the ' +
    'specified media / drainage layer in the official calc.';
}

// Infiltration: official SWMP-BMP Calc '3.8 Infiltration' C44 tf / C45 td
// (kept at the blank's values, not written), the C46 basin design, and the
// SWDB 'BMP Types' type names.
export const INF_TF_DAYS = 0.083;
export const INF_TD_DAYS = 3;
export const INF_TRENCH_SUBTYPE = 'Trench';
export const INF_BASIN_SUBTYPE = 'Basin';
// = template BMP!CZ / engine INF_ETA_PCT: a trench ηr above 1 was likely
// typed as a percentage (40 for 0.40).
export const INF_ETA_PCT = '⚠ Infil ηr > 1 (enter as a decimal)';
export const INF_SWDB_TYPE = Object.freeze({
  'Trench': 'Infiltration trench',
  'Basin':  'Infiltration basin',
});

// Mirrors summary_calculator/src/aggregate.mjs infiltrationInputs.
// The values the template's CV / CW use: SA / d as entered (null when
// blank); Ksat entered (CT), else the HSG default; ηr entered (CU), else the
// PARAMS_BMP2 n_reservoir of the sub-type. A non-numeric Ksat / ηr (parse's
// invalid marker) is reported in ksatInvalid / etaRInvalid and counts 0.
export function infiltrationInputs(bmp, parsed) {
  const i = bmp.infiltration || {};
  const invalid = (v) => v != null && typeof v !== 'number';
  const design = _design(bmp, parsed);
  return {
    sa:   _isNum(i.sa) ? i.sa : null,
    d:    _isNum(i.d) ? i.d : null,
    ksat: i.ksat == null ? defaultKsat(bmp, parsed) : _num(i.ksat),
    etaR: i.etaR == null ? _num(design?.nReservoir) : _num(i.etaR),
    ksatInvalid: invalid(i.ksat) ? String(i.ksat.text ?? i.ksat) : null,
    etaRInvalid: invalid(i.etaR) ? String(i.etaR.text ?? i.etaR) : null,
  };
}

export const PARAM_BMP_TYPES = new Set(
  Object.keys(BMP_TYPE_SPECS).filter(t => BMP_TYPE_SPECS[t].params));

const _num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const _isNum = (v) => typeof v === 'number' && Number.isFinite(v);

// Template _ifs_bmp_param: the PARAMS_BMP row whose Type AND Sub-Type match
// (Dry / Wet Swale use sub-type "—"), compared without regard to case as
// Excel's = does; no row → null, and the template gives the BMP no Sv / Rv
// credit.
function _design(bmp, parsed) {
  const d = parsed?.params?.bmpDesign || {};
  const key = `${bmp.type} / ${bmp.subType ?? ''}`;
  if (d[key]) return d[key];
  const lk = key.toLowerCase();
  const hit = Object.keys(d).find(k => k.toLowerCase() === lk);
  return hit ? d[hit] : null;
}

// One warning per PARAMS-driven BMP whose Type / Sub-Type has no PARAMS_BMP row.
export function bmpParamWarnings(parsed) {
  return (parsed?.bmps ?? [])
    .filter(b => PARAM_BMP_TYPES.has(b.type) && !_design(b, parsed))
    .map(b => `${b.name}: Type/Sub-Type '${b.type} / ${b.subType ?? ''}' not in PARAMS — no credit`);
}

// Template PP col I / Bio col AB / Infiltration col CT default: for PP
// Enhanced / Underdrained Enhanced, Bio Enhanced / Enhanced w/ Underdrain and
// Infiltration Trench / Basin, PARAMS_Ksat of the most restrictive HSG
// (D > C > B > A) with area in the BMP's CDA on CDA_Proposed. Anything else → 0.
// Kept equal to the template's KSAT_SUBTYPES
// (summary_calculator/tests/ksat-subtypes-sync.test.mjs).
export const KSAT_SUBTYPES = {
  'Permeable Pavement': ['Enhanced', 'Underdrained Enhanced'],
  'Bioretention':       ['Enhanced', 'Enhanced w/ Underdrain'],
  'Infiltration':       ['Trench', 'Basin'],
};
// The parsed sub-object holding a BMP's typed Ksat (BMP_TYPE_SPECS ksatSub).
const _ksatSub = (bmp) => {
  const k = BMP_TYPE_SPECS[bmp.type]?.ksatSub;
  return k ? bmp[k] : undefined;
};
export function defaultKsat(bmp, parsed) {
  const hsg = defaultKsatHsg(bmp, parsed);
  return hsg ? _num(parsed?.params?.ksatByHsg?.[hsg]) : 0;
}

// The HSG whose PARAMS_Ksat supplies the default (null when no default applies).
export function defaultKsatHsg(bmp, parsed) {
  if (!(KSAT_SUBTYPES[bmp.type] || []).includes(bmp.subType)) return null;
  // Raw CDA_Proposed rows keep their own HSG; the merged `cdas` array
  // collapses rows by land use, so it is only a fallback.
  const rows = parsed?.cdaProposed ?? parsed?.cdas ?? [];
  const areaByHsg = { A: 0, B: 0, C: 0, D: 0 };
  // CDA_IDs compare case-insensitively, as the template's SUMIFS does.
  const id = String(bmp.cdaId ?? '').toLowerCase();
  for (const r of rows) {
    if (String(r.cdaId ?? '').toLowerCase() !== id) continue;
    if (!(r.hsg in areaByHsg)) continue;
    areaByHsg[r.hsg] += _num(r.postIn ?? r.areaIn);
  }
  return ['D', 'C', 'B', 'A'].find(h => areaByHsg[h] > 0) ?? null;
}

// Text typed in a PP / Bio Ksat cell (parse's invalid marker): the text, else
// null. The template has no default then: PP Sv K is #VALUE! → 0, the Bio
// Sv has no Ksat term. Infiltration reads it through infiltrationInputs.
export function ksatInvalid(bmp) {
  if (bmp.type !== 'Permeable Pavement' && bmp.type !== 'Bioretention') return null;
  const k = _ksatSub(bmp)?.ksat;
  return k != null && typeof k !== 'number' ? String(k.text ?? k) : null;
}

// Warning when the Ksat written to the official calc is the HSG default.
export function defaultKsatWarning(bmp, parsed) {
  const sub = _ksatSub(bmp);
  if (sub && _isNum(sub.ksat)) return null;
  if (ksatInvalid(bmp) != null) return null;
  const k = defaultKsat(bmp, parsed);
  if (!(k > 0)) return null;
  return `${bmp.name}: Ksat ${k} ft/d is the HSG ${defaultKsatHsg(bmp, parsed)} default, ` +
    'not a field-verified value — replace with the measured Ksat in the official calc.';
}

// Ksat the template uses: the typed value, else the HSG default; 0 for
// text in a PP / Bio Ksat cell (no default; ksatInvalid).
export function ksatFor(bmp, parsed) {
  const sub = _ksatSub(bmp);
  if (sub && _isNum(sub.ksat)) return sub.ksat;
  if (ksatInvalid(bmp) != null) return 0;
  return defaultKsat(bmp, parsed);
}

// Media/gravel + DOEE ponding parts of the bioretention / dry swale Sv.
function _bioParts(g, design) {
  const top = _num(g.saTop);
  const bot = g.saBot == null ? top : _num(g.saBot);
  const saAvg = (top + bot) / 2;
  const mediaGravel = bot * ((_num(g.dTopsoil) + _num(g.dMedia)) * _num(design.nMedia)
                           + (_num(g.dChoker) + _num(g.dGravel)) * _num(design.nGravel));
  return { mediaGravel, pondDoee: saAvg * _num(g.dPond) };
}

// Check-dam ponding wedge for a dry swale; null when geometry is incomplete
// or S ≤ 0 (Invert DS ≥ US has no wedge; template CC guard BX<=0).
export function checkDamWedgeSv(s) {
  const { length: L, bottomWidth: w, invUs, invDs, checkDamHeight: H, checkDamSpacing: X } = s;
  if (![L, w, invUs, invDs, H, X].every(_isNum) || L === 0 || X === 0) return null;
  const S = (invUs - invDs) / L;
  if (!(S > 0)) return null;
  const N = Math.floor(L / X);
  const area = X >= H / S ? H * H / (2 * S) : X * (H - S * X / 2);
  return N * w * area;
}

/**
 * DOEE Sv (CF) for one parsed BMP; null for BMP types without a storage
 * volume (trees, unsupported practices) and for a PP / Bio / Dry Swale whose
 * Type / Sub-Type has no PARAMS_BMP row (template Sv = 0, no credit) — the
 * cell is then not written.
 */
export function bmpSv(bmp, parsed) {
  // Wet Swale Sv is template AG = pool + ED, which needs no PARAMS value.
  if (bmp.type === 'Wet Swale' && bmp.wetSwale) {
    return _num(bmp.wetSwale.poolVol) + _num(bmp.wetSwale.edVol);
  }
  const design = _design(bmp, parsed);
  if (!design) return null;
  if (bmp.type === 'Permeable Pavement' && bmp.pp) {
    if (ksatInvalid(bmp) != null) return 0;   // template K: #VALUE! → IFERROR 0
    const Ap = _num(bmp.pp.sa), dp = _num(bmp.pp.dReservoir);
    return Ap * (dp * _num(design.nReservoir) + ksatFor(bmp, parsed) * PP_TF_DAYS);
  }
  if (bmp.type === 'Bioretention' && bmp.bio) {
    const { mediaGravel, pondDoee } = _bioParts(bmp.bio, design);
    return mediaGravel + pondDoee;
  }
  if (bmp.type === 'Dry Swale' && bmp.swale) {
    const { mediaGravel, pondDoee } = _bioParts(bmp.swale, design);
    if (bmp.swale.method === 'Actual') {
      const wedge = checkDamWedgeSv(bmp.swale);
      if (wedge != null) return mediaGravel + wedge;
    }
    return mediaGravel + pondDoee;
  }
  if (bmp.type === 'Grass Channel' && bmp.grassChannel) {
    return _num(bmp.grassChannel.sv);
  }
  if (bmp.type === 'Rainwater Harvesting' && bmp.rwh) {
    return _num(bmp.rwh.sv);
  }
  if (bmp.type === 'Impervious Surface Disconnection' && bmp.disc) {
    return (DISC_RATE[bmp.subType] ?? 0) * _num(bmp.disc.sap) / 100;
  }
  if (bmp.type === 'Green Roof' && bmp.greenRoof) {
    const g = greenRoofInputs(bmp);
    if (g.eta1Invalid != null) return 0;
    const f = bmp.subType === GR_IRRIGATED_SUBTYPE ? GR_IRRIGATED_FACTOR : 1;
    return _num(g.sa) * ((_num(g.d) * g.eta1) + (g.dl * g.eta2)) / 12 * f;
  }
  if (bmp.type === 'Infiltration' && bmp.infiltration) {
    const i = infiltrationInputs(bmp, parsed);
    const basin = bmp.subType === INF_BASIN_SUBTYPE;
    if (i.ksatInvalid != null || (!basin && i.etaRInvalid != null)) return 0;
    const sa = _num(i.sa), d = _num(i.d);
    return basin ? sa * (d + i.ksat * INF_TF_DAYS) : sa * (i.etaR * d + i.ksat * INF_TF_DAYS);
  }
  return null;
}

// SWDB 'BMPs' X: "Is the BMP an enhanced practice with an underdrain?"
// (blank list "Yes, No"). Asked of PP and Bioretention only.
const SWDB_UNDERDRAIN_SUB = {
  'Permeable Pavement': 'Underdrained Enhanced',
  'Bioretention': 'Enhanced w/ Underdrain',
};
export function swdbUnderdrain(bmp) {
  const sub = SWDB_UNDERDRAIN_SUB[bmp?.type];
  if (!sub) return null;
  return String(bmp.subType ?? '').toLowerCase() === sub.toLowerCase() ? 'Yes' : 'No';
}

// SWDB 'BMPs' Y: "the portion of the total BMP storage volume that is below
// the underdrain", entered only when X = Yes. PP: Ap·d_sump·ηr (the sump
// term of '3.5' C67); Bio: SA_bot·d_sump·η_gravel (gravel term of Eq. 3.5).
export function swdbSumpSv(bmp, parsed) {
  if (swdbUnderdrain(bmp) !== 'Yes') return null;
  const design = _design(bmp, parsed);
  if (!design) return null;
  if (bmp.pp) return _num(bmp.pp.sa) * _num(bmp.pp.dSump) * _num(design.nReservoir);
  if (bmp.bio) {
    const bot = bmp.bio.saBot == null ? _num(bmp.bio.saTop) : _num(bmp.bio.saBot);
    return bot * _num(bmp.bio.dSump) * _num(design.nGravel);
  }
  return null;
}
