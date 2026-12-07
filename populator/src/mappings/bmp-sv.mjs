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
//   Permeable Pavement (DOEE Eq 3.3): Ap·(dp·ηr + Ksat·tf), tf = 0.083 d
//   Bioretention       (DOEE Eq 3.5):
//     SAbot·((d_topsoil + d_media)·ηmedia + (d_choker + d_gravel)·ηgravel) + SAavg·d_pond
//   Dry Swale          (DOEE Eq 3.23): same as bioretention. Swale Method =
//     'Actual' replaces SAavg·d_pond with the truncated check-dam wedge
//     Ncd·w·(X ≥ H/S ? H²/(2S) : X·(H − S·X/2)), Ncd = floor(L/X),
//     S = (inv_US − inv_DS)/L. Incomplete wedge geometry → DOEE value.

export const PP_TF_DAYS = 0.083;

const DEFAULT_DESIGN = {
  'Permeable Pavement': { nReservoir: 0.40 },
  'Bioretention':       { nMedia: 0.25, nGravel: 0.40 },
  'Dry Swale':          { nMedia: 0.25, nGravel: 0.40 },
};

const _num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const _isNum = (v) => typeof v === 'number' && Number.isFinite(v);

function _design(bmp, parsed) {
  const d = parsed?.params?.bmpDesign || {};
  return d[`${bmp.type} / ${bmp.subType}`] || DEFAULT_DESIGN[bmp.type] || {};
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
  if (!(KSAT_SUBTYPES[bmp.type] || []).includes(bmp.subType)) return 0;
  // Raw CDA_Proposed rows keep their own HSG; the merged `cdas` array
  // collapses rows by land use, so it is only a fallback.
  const rows = parsed?.cdaProposed ?? parsed?.cdas ?? [];
  const areaByHsg = { A: 0, B: 0, C: 0, D: 0 };
  for (const r of rows) {
    if (r.cdaId !== (bmp.cdaId ?? null)) continue;
    if (!(r.hsg in areaByHsg)) continue;
    areaByHsg[r.hsg] += _num(r.postIn ?? r.areaIn);
  }
  const hsg = ['D', 'C', 'B', 'A'].find(h => areaByHsg[h] > 0);
  return hsg ? _num(parsed?.params?.ksatByHsg?.[hsg]) : 0;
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
 * volume (trees, unsupported practices).
 */
export function bmpSv(bmp, parsed) {
  const design = _design(bmp, parsed);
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
  return null;
}
