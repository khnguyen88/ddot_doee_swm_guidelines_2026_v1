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

export const PP_TF_DAYS = 0.083;

// One spec per BMP type the populator handles:
//   params    — credited through PARAMS_BMP / PARAMS_BMP2 (template J/S/Z/AP):
//               exactly the template's BMP_PARAM_ROWS types
//               (summary_calculator/tests/param-types-sync.test.mjs);
//   swmpSheet — the SWMP-BMP Calc sheet its file fills (swmp-bmp-calc.mjs).
export const BMP_TYPE_SPECS = {
  'Permeable Pavement': { params: true,  swmpSheet: '3.5 Permeable Pavement' },
  'Bioretention':       { params: true,  swmpSheet: '3.6 Bioretention' },
  'Dry Swale':          { params: true,  swmpSheet: '3.9 O-2 Dry Swale' },
  'Wet Swale':          { params: true,  swmpSheet: '3.9 O-3 Wet Swale' },
  'Grass Channel':      { params: true,  swmpSheet: '3.9 O-1 Grass Channel' },
  // '3.3 Rainwater Harvesting' has no inputs: the Sv comes from DOEE's
  // separate RWH calculator (rainwater-harvesting.mjs), so no SWMP file.
  'Rainwater Harvesting': { params: true, swmpSheet: null },
  'Impervious Surface Disconnection': { params: true, swmpSheet: '3.4 Impervious Surface Discon.' },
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

export const PARAM_BMP_TYPES = new Set(
  Object.keys(BMP_TYPE_SPECS).filter(t => BMP_TYPE_SPECS[t].params));

const _num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const _isNum = (v) => typeof v === 'number' && Number.isFinite(v);

// Template _ifs_bmp_param: the PARAMS_BMP row whose Type AND Sub-Type match
// exactly (Dry / Wet Swale use sub-type "—"); no row → null, and the template
// gives the BMP no Sv / Rv credit.
function _design(bmp, parsed) {
  const d = parsed?.params?.bmpDesign || {};
  return d[`${bmp.type} / ${bmp.subType ?? ''}`] || null;
}

// One warning per PARAMS-driven BMP whose Type / Sub-Type has no PARAMS_BMP row.
export function bmpParamWarnings(parsed) {
  return (parsed?.bmps ?? [])
    .filter(b => PARAM_BMP_TYPES.has(b.type) && !_design(b, parsed))
    .map(b => `${b.name}: Type/Sub-Type '${b.type} / ${b.subType ?? ''}' not in PARAMS — no credit`);
}

// Template PP col I / Bio col AB default: for PP Enhanced / Underdrained
// Enhanced and Bio Enhanced / Enhanced w/ Underdrain, PARAMS_Ksat of the most
// restrictive HSG (D > C > B > A) with area in the BMP's CDA on CDA_Proposed.
// Anything else → 0.
const KSAT_SUBTYPES = {
  'Permeable Pavement': ['Enhanced', 'Underdrained Enhanced'],
  'Bioretention':       ['Enhanced', 'Enhanced w/ Underdrain'],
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
  for (const r of rows) {
    if (r.cdaId !== (bmp.cdaId ?? null)) continue;
    if (!(r.hsg in areaByHsg)) continue;
    areaByHsg[r.hsg] += _num(r.postIn ?? r.areaIn);
  }
  return ['D', 'C', 'B', 'A'].find(h => areaByHsg[h] > 0) ?? null;
}

// Warning when the Ksat written to the official calc is the HSG default.
export function defaultKsatWarning(bmp, parsed) {
  const sub = bmp.type === 'Permeable Pavement' ? bmp.pp : bmp.bio;
  if (sub && _isNum(sub.ksat)) return null;
  const k = defaultKsat(bmp, parsed);
  if (!(k > 0)) return null;
  return `${bmp.name}: Ksat ${k} ft/d is the HSG ${defaultKsatHsg(bmp, parsed)} default, ` +
    'not a field-verified value — replace with the measured Ksat in the official calc.';
}

// Ksat the template uses: the typed value, else the HSG default.
export function ksatFor(bmp, parsed) {
  const sub = bmp.type === 'Permeable Pavement' ? bmp.pp : bmp.bio;
  if (sub && _isNum(sub.ksat)) return sub.ksat;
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
  return null;
}
