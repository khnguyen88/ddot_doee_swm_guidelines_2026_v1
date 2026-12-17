import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  RV, CN,
  swrvVolume,
  tr55RunoffDepth,
  tr55RunoffVolumeCf,
  tr55TotalVolumeCf,
  hortonInfilLoss,
  HORTON_INFIL_LOSS_B,
  HORTON_INFIL_LOSS_C,
  eisaDirectRunoffDepth,
  eisaDirectTotalVolumeCf,
  tcSheetFlow,
  tcShallowFlow,
  tcChannelFlow,
  timeOfConcentration,
  tcFinalMin,
  SCS_TYPE_II_CURVE,
  scsType2Hyetograph,
  hortonInfilRate,
  eisaTimestepTrace,
} from '../src/calc.mjs';

const approx = (a, b, tol = 1e-6) =>
  assert.ok(Math.abs(a - b) < tol, `${a} !≈ ${b} (tol ${tol})`);

test('RV constants mirror calculations.py and the template PARAMS_Rv', () => {
  assert.equal(RV['Impervious Vehicular'], 0.95);
  assert.equal(RV['Natural (Woods)'], 0.00);
  // BMP surface counts as impervious cover (DOEE SWMG Ch. 2).
  assert.equal(RV['BMP'], 0.95);
});

test('swrvVolume: BMP area contributes at Rv 0.95; rv table overrides the defaults', () => {
  approx(swrvVolume({ bmp: 1200 }, 1.2).value, 1200 * 0.95 * 0.1);
  approx(swrvVolume({ comp: 1200 }, 1.2, { 'Compacted (Open Space)': 0.5 }).value, 60);
  approx(swrvVolume({ impVeh: 100 }, 1.2, {}).value, 9.5);  // missing entries fall back to RV
});

test('CN table mirrors calculations.py', () => {
  assert.equal(CN['Natural (Woods)'].D, 77);
  assert.equal(CN['Compacted (Open Space)'].B, 61);
  assert.equal(CN['Impervious Vehicular'].A, 98);
});

test('swrvVolume returns value and trace', () => {
  const r = swrvVolume({ impVeh: 1000, impNonVeh: 0, comp: 0, natural: 0, bmp: 0 }, 1.2);
  // 1000 × 0.95 × 1.2 / 12 = 95 CF
  approx(r.value, 95);
  assert.equal(r.units, 'cf');
  assert.ok(r.steps.length >= 1);
});

test('tr55RunoffDepth: Q=0 when P ≤ 0.2S', () => {
  // CN=98 → S≈0.204 → 0.2S≈0.041. P=0.03 → Q=0.
  const q = tr55RunoffDepth(0.03, 98);
  approx(q, 0);
});

test('tr55RunoffDepth: known value for P=1.7, CN=98', () => {
  const q = tr55RunoffDepth(1.7, 98);
  // S = 1000/98 - 10 = 0.2041
  // Q = (1.7 - 0.0408)² / (1.7 + 0.1633) = 2.7514 / 1.8633 ≈ 1.4766
  approx(q, 1.4766, 1e-3);
});

test('tr55TotalVolumeCf: throws on unknown land use/HSG', () => {
  assert.throws(
    () => tr55TotalVolumeCf([[100, 'Nonexistent', 'B']], 1.7),
    /No CN entry/,
  );
});

test('hortonInfilLoss closed-form matches HORTON_INFIL_LOSS_B', () => {
  // From calculations.py: HORTON_INFIL_LOSS_B uses f_max=5.0, f_min=0.3, k=2.0, T=24
  const loss = hortonInfilLoss(5.0, 0.3, 2.0, 24);
  approx(loss, HORTON_INFIL_LOSS_B);
  // Known value: 0.3*24 + (5.0-0.3)/2.0 * (1 - exp(-2*24)) ≈ 7.2 + 2.35 = 9.55 in
  approx(loss, 9.55, 0.01);
});

test('eisaDirectRunoffDepth: impervious loses only depression', () => {
  // Impervious: P - 0.1 depression
  approx(eisaDirectRunoffDepth('Impervious Vehicular', 'C', 1.7), 1.6);
});

test('eisaDirectRunoffDepth: HSG A pervious → 0', () => {
  approx(eisaDirectRunoffDepth('Natural (Woods)', 'A', 1.7), 0);
});

test('eisaDirectTotalVolumeCf aggregates rows', () => {
  const rows = [
    [1000, 'Impervious Vehicular', 'C'],  // 1000 × 1.6 / 12 = 133.33 CF
    [500, 'Natural (Woods)', 'A'],         // 500 × 0 = 0 CF
  ];
  const v = eisaDirectTotalVolumeCf(rows, 1.7);
  approx(v, 133.333, 1e-2);
});

import {
  ppSizingSv,
  bioSizingSv,
  rvFromSv,
  maxBmpCredit,
  treeRetentionCredit,
} from '../src/calc.mjs';

test('rvFromSv: applies retention multiplier', () => {
  const r = rvFromSv(252, 1.0);  // Enhanced bio multiplier = 1.0
  approx(r.value, 252);
  const r2 = rvFromSv(252, 0.6);  // Standard bio multiplier = 0.6
  approx(r2.value, 151.2, 1e-3);
});

test('maxBmpCredit: official 2. BMP Data col P = 1.7/12 × (0·nat + 0.25·comp + 0.95·(imp + BMP))', () => {
  // 1000 imp + 200 BMP + 400 compacted + 400 natural
  // = 1.7/12 × (0.95 × 1200 + 0.25 × 400) = 175.67 CF
  const r = maxBmpCredit({
    'Impervious Non-Vehicular': 1000, 'BMP': 200,
    'Compacted (Open Space)': 400, 'Natural (Woods)': 400,
  });
  approx(r.value, 175.6667, 1e-3);
  assert.match(r.steps[0].expr, /0\.95/);
});

test('maxBmpCredit: vehicular and non-vehicular impervious both at 0.95; natural only → 0', () => {
  approx(maxBmpCredit({ 'Impervious Vehicular': 600, 'Impervious Non-Vehicular': 400 }).value,
         1.7 / 12 * 0.95 * 1000);
  assert.equal(maxBmpCredit({ 'Natural (Woods)': 5000 }).value, 0);
});

test('maxBmpCredit: takes Rv from the PARAMS_Rv table when given', () => {
  const rv = { 'Natural (Woods)': 0, 'Compacted (Open Space)': 0.25,
               'Impervious Vehicular': 0.95, 'Impervious Non-Vehicular': 0.95, 'BMP': 0.95 };
  approx(maxBmpCredit({ 'Compacted (Open Space)': 1200 }, rv).value, 1.7 / 12 * 300);
});

test('treeRetentionCredit sums per PARAMS_Trees table', () => {
  const credits = {
    'T-1 Small': 5, 'T-1 Large': 10,
    'T-2 Small': 10, 'T-2 Large': 20, 'T-2 Special': 30, 'T-2 Heritage': 40,
  };
  const counts = { plantedSmall: 1, plantedLarge: 2, preservedLarge: 3 };
  const r = treeRetentionCredit(counts, credits);
  // 1×5 + 2×10 + 3×20 = 85 CF
  approx(r.value, 85);
});

import {
  compositeCn,
  scsRunoffDepth,
  detentionSummary,
  siteAggregateLandCover,
  siteSwrv,
} from '../src/calc.mjs';

test('compositeCn: area-weighted', () => {
  // 1000 sf Impervious (CN 98) + 1000 sf Natural (CN 70) → (98+70)/2 = 84
  const r = compositeCn(
    { Natural: 1000, Compacted: 0, Impervious: 1000, BMP: 0 },
    { Natural: 70, Compacted: 74, Impervious: 98, BMP: 98 },
  );
  approx(r.value, 84);
});

test('compositeCn: zero area returns 0', () => {
  const r = compositeCn(
    { Natural: 0, Compacted: 0, Impervious: 0, BMP: 0 },
    { Natural: 70, Compacted: 74, Impervious: 98, BMP: 98 },
  );
  approx(r.value, 0);
});

test('scsRunoffDepth alias == tr55RunoffDepth', () => {
  approx(scsRunoffDepth(3.14, 98), tr55RunoffDepth(3.14, 98), 1e-9);
});

test('detentionSummary: flags SDAs where post Q > pre Q', () => {
  const sdas = [
    { sdaId: 'SDA-1',
      pre:  { Natural: 1000, Compacted: 0, Impervious: 0,    BMP: 0 },
      post: { Natural: 0,    Compacted: 0, Impervious: 1000, BMP: 0 } },
    { sdaId: 'SDA-2',
      pre:  { Natural: 1000, Compacted: 0, Impervious: 0, BMP: 0 },
      post: { Natural: 1000, Compacted: 0, Impervious: 0, BMP: 0 } },
  ];
  const detentionCn = { Natural: 70, Compacted: 74, Impervious: 98, BMP: 98 };
  const r = detentionSummary(sdas, 3.14, 5.23, detentionCn);
  assert.equal(r.anyRequired, true);
  const sda1 = r.perSda[0];
  assert.equal(sda1.sdaId, 'SDA-1');
  assert.equal(sda1.p2Required, true);
  assert.equal(sda1.p15Required, true);
  const sda2 = r.perSda[1];
  assert.equal(sda2.p2Required, false);
  assert.equal(sda2.p15Required, false);
});

test('siteAggregateLandCover: sums across SDAs', () => {
  const sdas = [
    { landUse: 'Impervious Vehicular', preIn: 1000, postIn: 1200 },
    { landUse: 'Natural (Woods)',      preIn: 500,  postIn: 300 },
    { landUse: 'Impervious Vehicular', preIn: 200,  postIn: 400 },
  ];
  const r = siteAggregateLandCover(sdas);
  assert.equal(r.pre.impervious, 1200);
  assert.equal(r.pre.natural, 500);
  assert.equal(r.post.impervious, 1600);
  assert.equal(r.post.natural, 300);
});

test('siteSwrv: sum of per-SDA SWRv_req (informational)', () => {
  const sdas = [
    { sdaId: 'SDA-1', landUse: 'Impervious Vehicular', postIn: 1000 },
    { sdaId: 'SDA-2', landUse: 'Impervious Vehicular', postIn: 2000 },
  ];
  const r = siteSwrv(sdas, 1.2, { rv: { 'Impervious Vehicular': 0.95 } });
  // (1000+2000) × 0.95 × 1.2 / 12 = 285 CF
  approx(r.value, 285);
});

import { eisaDirectVolumeTraceCf, tr55VolumeTraceCf } from '../src/calc.mjs';

test('eisaDirectVolumeTraceCf: perRow entries + totals match scalar engine', () => {
  const rows = [
    { area: 1000, landUse: 'Impervious Vehicular', hsg: 'D' },
    { area: 2000, landUse: 'Natural (Woods)',      hsg: 'B' },
  ];
  const result = eisaDirectVolumeTraceCf(rows, 1.7);
  assert.equal(result.perRow.length, 2);
  // Impervious: depth = 1.7 - 0.1 = 1.6 in; volume = 1000 * 1.6 / 12 ≈ 133.33 cf
  assert.ok(Math.abs(result.perRow[0].volumeCf - 1000 * 1.6 / 12) < 0.01);
  // Natural HSG B: depth = max(0, 1.7 - 0.2 - Horton_B); Horton_B dominates so depth = 0.
  assert.equal(result.perRow[1].volumeCf, 0);
  const expectedTotal = result.perRow.reduce((s, r) => s + r.volumeCf, 0);
  assert.ok(Math.abs(result.value - expectedTotal) < 0.001);
  assert.equal(result.units, 'cf');
});

test('tr55VolumeTraceCf: perRow entries carry CN and total volume matches scalar', () => {
  const rows = [
    { area: 1000, landUse: 'Impervious Vehicular', hsg: 'D' },
    { area: 2000, landUse: 'Natural (Woods)',      hsg: 'C' },
  ];
  const result = tr55VolumeTraceCf(rows, 1.7);
  assert.equal(result.perRow.length, 2);
  assert.equal(result.perRow[0].cn, 98);
  assert.equal(result.perRow[1].cn, 70);
  const expectedTotal = result.perRow.reduce((s, r) => s + r.volumeCf, 0);
  assert.ok(Math.abs(result.value - expectedTotal) < 0.001);
  assert.equal(result.units, 'cf');
});

test('eisaDirectVolumeTraceCf: emits a formatted top-level steps[0] for renderTrace', () => {
  const result = eisaDirectVolumeTraceCf([
    { area: 1000, landUse: 'Impervious Vehicular', hsg: 'D' },
  ], 1.7);
  assert.ok(Array.isArray(result.steps));
  assert.ok(result.steps[0].expr.includes('depth'));
});

test('tr55VolumeTraceCf: emits a formatted top-level steps[0] with TR-55 formula', () => {
  const result = tr55VolumeTraceCf([
    { area: 1000, landUse: 'Impervious Vehicular', hsg: 'D' },
  ], 1.7);
  assert.ok(Array.isArray(result.steps));
  assert.ok(result.steps[0].expr.includes('TR-55'));
});

import {
  PP_TF_DAYS, ppDrawdownDays, ppRetentionValue, checkDamWedgeSv,
  drySwaleSizingSv, bioFreeboardFt, drySwaleFreeboardFt, defaultKsat,
} from '../src/calc.mjs';

// ─── Permeable pavement (DOEE Eq 3.3 / SWMP-BMP Calc 3.5) ───────────────────

test('ppSizingSv: Ap·(dp·ηr + Ksat·tf), tf = 0.083 d', () => {
  assert.equal(PP_TF_DAYS, 0.083);
  const r = ppSizingSv({ sa: 1000, dReservoir: 1, nReservoir: 0.4, ksat: 0.5 });
  approx(r.value, 441.5, 1e-9);
  assert.equal(r.units, 'cf');
  assert.ok(r.steps.length >= 1);
});

test('ppSizingSv: Ksat defaults to 0 (Sv = Ap·dp·ηr)', () => {
  approx(ppSizingSv({ sa: 150, dReservoir: 1, nReservoir: 0.4 }).value, 60, 1e-9);
});

test('ppDrawdownDays: dp·ηr / Ksat; null when Ksat = 0', () => {
  approx(ppDrawdownDays({ dReservoir: 1, nReservoir: 0.4, ksat: 0.5 }).value, 0.8, 1e-9);
  assert.equal(ppDrawdownDays({ dReservoir: 1, nReservoir: 0.4, ksat: 0 }).value, null);
});

test('ppDrawdownDays: Underdrained Enhanced drains d_sump (DOEE Eq 3.3; official C63 uses C59)', () => {
  approx(ppDrawdownDays({ subType: 'Underdrained Enhanced', dReservoir: 1.5, dSump: 0.5,
    nReservoir: 0.4, ksat: 0.5 }).value, 0.4, 1e-9);
  approx(ppDrawdownDays({ subType: 'Enhanced', dReservoir: 1.5, dSump: 0.5,
    nReservoir: 0.4, ksat: 0.5 }).value, 1.2, 1e-9);
  assert.equal(ppDrawdownDays({ subType: 'Underdrained Enhanced', dReservoir: 1.5, dSump: 0.5,
    nReservoir: 0.4, ksat: 0 }).value, null);
});

test('ppRetentionValue: Underdrained Enhanced = Ap·(dsump·ηr + Ksat·tf) + 5·Ap/100', () => {
  const r = ppRetentionValue({ subType: 'Underdrained Enhanced', sa: 1000, dSump: 0.5,
    nReservoir: 0.4, ksat: 0.5, sv: 441.5, retMultiplier: 0.6 });
  approx(r.value, 291.5, 1e-9);
});

test('ppRetentionValue: Standard = 5·Ap/100 (official 3.5 Permeable Pavement C67)', () => {
  const r = ppRetentionValue({ subType: 'Standard', sa: 1000, dSump: 0,
    nReservoir: 0.4, ksat: 0.5, sv: 441.5, retMultiplier: '—' });
  approx(r.value, 50, 1e-9);
  assert.equal(r.units, 'cf');
  assert.ok(r.steps[0].expr.includes('5 × Ap / 100'));
  assert.equal(r.steps[0].sub, '5 × 1000 / 100');
});

test('ppDrawdownDays: Standard → not applicable (official C63 "Not Applicable", template col L blank)', () => {
  const r = ppDrawdownDays({ subType: 'Standard', dReservoir: 1, dSump: 0, nReservoir: 0.4, ksat: 0.5 });
  assert.equal(r.value, null);
  assert.equal(r.applies, false);
  assert.equal(ppDrawdownDays({ subType: 'Enhanced', dReservoir: 1, nReservoir: 0.4, ksat: 0.5 }).applies, true);
  // Ksat 0 still takes the Standard path, not the "Ksat = 0 → no drawdown check" path.
  const z = ppDrawdownDays({ subType: 'Standard', dReservoir: 1, dSump: 0, nReservoir: 0.4, ksat: 0 });
  assert.equal(z.applies, false);
  assert.equal(z.value, null);
  assert.equal(z.steps[0].eval, 'Not Applicable');
  assert.equal(ppDrawdownDays({ subType: 'Underdrained Enhanced', dReservoir: 1.5, dSump: 0.5,
    nReservoir: 0.4, ksat: 0.5 }).applies, true);
});

test('ppRetentionValue: Enhanced = Sv × multiplier', () => {
  const r = ppRetentionValue({ subType: 'Enhanced', sa: 1000, dSump: 0.5,
    nReservoir: 0.4, ksat: 0.5, sv: 441.5, retMultiplier: 1.0 });
  approx(r.value, 441.5, 1e-9);
});

// ─── Bioretention (DOEE Eq 3.5) ─────────────────────────────────────────────

test('bioSizingSv: SAbot·((dtopsoil+dmedia)·ηm + (dchoker+dgravel)·ηg) + SAavg·dpond', () => {
  const r = bioSizingSv({ saTop: 150, saBot: 150, dTopsoil: 0.25, dMedia: 2, nMedia: 0.25,
    dChoker: 0.25, dGravel: 1, nGravel: 0.4, dPond: 0.5 });
  assert.equal(r.value, 234.375);
  assert.equal(r.units, 'cf');
  approx(r.components.mediaGravelSv, 159.375, 1e-9);
  approx(r.components.pondSv, 75, 1e-9);
  assert.ok(r.steps.length >= 1);
});

test('bioSizingSv: pond uses SAavg = (SAtop + SAbot)/2', () => {
  const r = bioSizingSv({ saTop: 1000, saBot: 814, dMedia: 1.5, nMedia: 0.25,
    dGravel: 0.75, nGravel: 0.4, dPond: 0.5 });
  // 814·(1.5·0.25 + 0.75·0.4) + 907·0.5 = 549.45 + 453.5
  approx(r.value, 1002.95, 1e-9);
});

// ─── Dry swale: check-dam wedge + two methods ───────────────────────────────

test('checkDamWedgeSv: truncated wedge when X < H/S', () => {
  const r = checkDamWedgeSv({ nDams: 2, bottomWidth: 4, checkDamHeight: 1, checkDamSpacing: 40, slope: 0.01 });
  approx(r.value, 256, 1e-9);
  assert.equal(r.truncated, true);
});

test('checkDamWedgeSv: full triangle when X = H/S', () => {
  const r = checkDamWedgeSv({ nDams: 10, bottomWidth: 4, checkDamHeight: 0.5, checkDamSpacing: 12.5, slope: 0.04 });
  approx(r.value, 125, 1e-9);
  assert.equal(r.truncated, false);
});

test('checkDamWedgeSv: full triangle H²/(2S) when X > H/S', () => {
  const r = checkDamWedgeSv({ nDams: 1, bottomWidth: 4, checkDamHeight: 1, checkDamSpacing: 150, slope: 0.01 });
  approx(r.value, 200, 1e-9);
  assert.equal(r.truncated, false);
});

test('checkDamWedgeSv: null when slope is negative (Invert DS ≥ US; template CC guard BX<=0)', () => {
  assert.equal(checkDamWedgeSv({ nDams: 2, bottomWidth: 4, checkDamHeight: 1, checkDamSpacing: 40, slope: -0.01 }).value, null);
  const sv = drySwaleSizingSv({ saTop: 800, saBot: 320, dTopsoil: 0.167, dMedia: 2, nMedia: 0.25,
    dChoker: 0.25, dGravel: 1, nGravel: 0.4, dPond: 1, method: 'Actual',
    length: 80, bottomWidth: 4, invUs: 99.2, invDs: 100, checkDamHeight: 1, checkDamSpacing: 40 });
  approx(sv.value, 893.36, 1e-6);   // falls back to DOEE pond, like AO when CC = ""
  assert.equal(sv.pondModel, 'doee');
  assert.deepEqual(sv.warnings, ['Invert DS ≥ US (slope ≤ 0): no check-dam wedge; DOEE ponding used']);
});

test('checkDamWedgeSv: null when slope is 0 or geometry missing', () => {
  assert.equal(checkDamWedgeSv({ nDams: 1, bottomWidth: 4, checkDamHeight: 1, checkDamSpacing: 40, slope: 0 }).value, null);
  assert.equal(checkDamWedgeSv({ nDams: 1, bottomWidth: null, checkDamHeight: 1, checkDamSpacing: 40, slope: 0.01 }).value, null);
});

const TWO_METHODS_SWALE = {
  saTop: 800, saBot: 320, dTopsoil: 0.167, dMedia: 2, nMedia: 0.25,
  dChoker: 0.25, dGravel: 1, nGravel: 0.4, dPond: 1,
  length: 80, bottomWidth: 4, invUs: 100, invDs: 99.2,
  checkDamHeight: 1, checkDamSpacing: 40,
};

test('drySwaleSizingSv: DOEE method (Eq 3.23) — SAavg·dpond pond', () => {
  const r = drySwaleSizingSv({ ...TWO_METHODS_SWALE, method: 'DOEE' });
  approx(r.value, 893.36, 1e-6);
  approx(r.components.mediaGravelSv, 333.36, 1e-6);
  approx(r.components.pondDoee, 560, 1e-9);
  approx(r.components.pondWedge, 256, 1e-9);
  assert.equal(r.pondModel, 'doee');
  assert.deepEqual(r.warnings, []);
});

test('drySwaleSizingSv: default method is DOEE', () => {
  approx(drySwaleSizingSv(TWO_METHODS_SWALE).value, 893.36, 1e-6);
});

test('drySwaleSizingSv: Actual method swaps pond for check-dam wedge', () => {
  const r = drySwaleSizingSv({ ...TWO_METHODS_SWALE, method: 'Actual' });
  approx(r.value, 589.36, 1e-6);
  approx(r.components.pondDoee, 560, 1e-9);
  approx(r.components.pondWedge, 256, 1e-9);
  assert.equal(r.pondModel, 'wedge');
});

test('drySwaleSizingSv: Actual with incomplete geometry → DOEE value + warning', () => {
  const r = drySwaleSizingSv({ ...TWO_METHODS_SWALE, method: 'Actual', invDs: null });
  approx(r.value, 893.36, 1e-6);
  assert.equal(r.components.pondWedge, null);
  assert.equal(r.pondModel, 'doee');
  assert.deepEqual(r.warnings, ['wedge geometry incomplete; DOEE ponding used']);
});

// ─── Freeboard ──────────────────────────────────────────────────────────────

test('bioFreeboardFt: MIN(sidewalk, curb-cut) − (top + d_pond + 15-yr head)', () => {
  const fb = bioFreeboardFt({ topElev: 100, dPond: 0.5, head15: 0.25,
    sidewalkElev: 101.25, curbCutElev: 101 });
  approx(fb, 0.25, 1e-9);
});

test('bioFreeboardFt: blank head counts as 0; one containment is enough', () => {
  approx(bioFreeboardFt({ topElev: 100, dPond: 0.5, head15: null,
    sidewalkElev: null, curbCutElev: 101 }), 0.5, 1e-9);
});

test('bioFreeboardFt: null without surface elev or containment', () => {
  assert.equal(bioFreeboardFt({ topElev: null, dPond: 0.5, sidewalkElev: 101 }), null);
  assert.equal(bioFreeboardFt({ topElev: 100, dPond: 0.5, sidewalkElev: null, curbCutElev: null }), null);
});

test('drySwaleFreeboardFt: TwoMethods geometry = 1.0 ft', () => {
  const fb = drySwaleFreeboardFt({ invUs: 100, invDs: 99.2, checkDamHeight: 1, head15: null,
    topUs: 102, topDs: 101.2 });
  approx(fb, 1.0, 1e-9);
});

test('drySwaleFreeboardFt: MinnesotaAve-style per-end check with 15-yr head', () => {
  const fb = drySwaleFreeboardFt({ invUs: 100, invDs: 99, checkDamHeight: 0.5, head15: 0.25,
    topUs: 101.5, topDs: 100.5 });
  approx(fb, 0.75, 1e-9);
});

test('drySwaleFreeboardFt: each end uses its own lowest top; blanks ignored', () => {
  const g = { invUs: 100, invDs: 99, checkDamHeight: 0.5, head15: 0.25 };
  // US min(101.5, 101.2) − 100.75 = 0.45; DS min(100.5, 100.4) − 99.75 = 0.65
  approx(drySwaleFreeboardFt({ ...g, topUs: 101.5, curbCutUs: 101.2,
    topDs: 100.5, sidewalkDs: 100.4 }), 0.45, 1e-9);
  // DS end with no tops is ignored
  approx(drySwaleFreeboardFt({ ...g, topBankUs: 101.5 }), 0.75, 1e-9);
  // no tops at either end
  assert.equal(drySwaleFreeboardFt({ ...g }), null);
});

test('drySwaleFreeboardFt: template BZ blank handling (blank invert ignores that end; blank H_cd → null)', () => {
  const tops = { topUs: 101.5, topDs: 100.5 };
  // DS invert blank → DS end ignored; US = 101.5 − (100 + 0.5 + 0.25) = 0.75
  approx(drySwaleFreeboardFt({ invUs: 100, invDs: null, checkDamHeight: 0.5, head15: 0.25, ...tops }), 0.75, 1e-9);
  // both inverts blank → both ends ignored → null (template "")
  assert.equal(drySwaleFreeboardFt({ invUs: null, invDs: null, checkDamHeight: 0.5, head15: 0.25, ...tops }), null);
  // H_cd blank → null overall (template BZ: BU="" → "")
  assert.equal(drySwaleFreeboardFt({ invUs: 100, invDs: 99, checkDamHeight: null, head15: 0.25, ...tops }), null);
  // blank head counts as 0
  approx(drySwaleFreeboardFt({ invUs: 100, invDs: 99, checkDamHeight: 0.5, head15: null, ...tops }), 1.0, 1e-9);
});

// ─── Default Ksat (most restrictive HSG in the BMP's CDA) ───────────────────

test('defaultKsat: most restrictive HSG with area in the CDA', () => {
  const ksatTable = { A: 4.8, B: 1.0, C: 0.2, D: 0.06 };
  const cdaRows = [
    { cdaId: 'CDA-1', hsg: 'B', areaIn: 100 },
    { cdaId: 'CDA-1', hsg: 'C', areaIn: 50 },
    { cdaId: 'CDA-1', hsg: 'D', areaIn: 0 },
    { cdaId: 'CDA-2', hsg: 'D', areaIn: 10 },
  ];
  const k = (bmpType, subType, cdaId = 'CDA-1') =>
    defaultKsat({ bmpType, subType, cdaId, cdaRows, ksatTable });
  assert.equal(k('Bioretention', 'Enhanced'), 0.2);
  assert.equal(k('Bioretention', 'Enhanced w/ Underdrain'), 0.2);
  assert.equal(k('Bioretention', 'Standard'), 0);
  assert.equal(k('Permeable Pavement', 'Enhanced'), 0.2);
  assert.equal(k('Permeable Pavement', 'Underdrained Enhanced', 'CDA-2'), 0.06);
  assert.equal(k('Dry Swale', '—'), 0);
  assert.equal(k('Bioretention', 'Enhanced', 'CDA-9'), 0, 'no HSG in CDA → 0');
  // merged compat rows carry postIn instead of areaIn
  assert.equal(defaultKsat({ bmpType: 'Bioretention', subType: 'Enhanced', cdaId: 'X',
    cdaRows: [{ cdaId: 'X', hsg: 'A', postIn: 5 }], ksatTable }), 4.8);
});

// ─── Time of Concentration (NRCS TR-55) ──────────────────────────────────────

test('tcSheetFlow: NRCS kinematic formula (TR-55 Eq 3-3)', () => {
  const tt = tcSheetFlow({ length: 100, slope: 0.01, n: 0.15, P2: 3.1 });
  assert.ok(Math.abs(tt - 13.1353) < 0.05, `expected ~13.135 min, got ${tt}`);
});

test('tcShallowFlow: V = k*sqrt(s); Tt_min = L / (V*60)', () => {
  const tt = tcShallowFlow({ length: 500, slope: 0.02, surface: 'Paved' });
  assert.ok(Math.abs(tt - 2.8987) < 0.05, `expected ~2.899 min, got ${tt}`);
});

test('tcChannelFlow: Tt_min = L / (V*60)', () => {
  assert.ok(Math.abs(tcChannelFlow({ length: 1000, velocity: 3 }) - 5.5556) < 0.01);
});

test('timeOfConcentration: sum of segment minutes, floor 6 min (0.1 hr)', () => {
  const segs = [
    { type: 'sheet', length: 100, slope: 0.01, n: 0.15, P2: 3.1 },
    { type: 'shallow', length: 500, slope: 0.02, surface: 'Paved' },
    { type: 'channel', length: 1000, velocity: 3 },
  ];
  const tc = timeOfConcentration(segs);
  assert.ok(tc >= 6, 'floor not applied');
  assert.ok(Math.abs(tc - 21.5896) < 0.1, `expected ~21.59, got ${tc}`);
});

test('tcShallowFlow: lowercase template value and unknown surface default to unpaved', () => {
  const lower = tcShallowFlow({ length: 500, slope: 0.02, surface: 'paved' });
  const upper = tcShallowFlow({ length: 500, slope: 0.02, surface: 'Paved' });
  assert.ok(Math.abs(lower - upper) < 1e-9);
  const unknown = tcShallowFlow({ length: 500, slope: 0.02, surface: 'gravel' });
  const unpaved = tcShallowFlow({ length: 500, slope: 0.02, surface: 'unpaved' });
  assert.ok(Math.abs(unknown - unpaved) < 1e-9);
});

test('tcFinalMin: direct override floored at 6 min; null when no segments', () => {
  assert.equal(tcFinalMin(2, []), 6);
  assert.equal(tcFinalMin(12.5, []), 12.5);
  assert.equal(tcFinalMin(null, []), null);
  assert.ok(Math.abs(tcFinalMin(null, [{ type: 'channel', length: 1000, velocity: 3 }]) - 6) < 1e-9);
});

// ─── TR-55 Graphical Peak Discharge ─────────────────────────────────────────

import { tr55UnitPeakDischarge, tr55PeakDischargeCfs } from '../src/calc.mjs';
const TR55_2 = [[0.10, 2.55323, -0.61512, -0.16403],[0.30, 2.46532, -0.62257, -0.11657]];
test('tr55UnitPeakDischarge: evaluates at a tabulated Ia/P', () => {
  const qu = tr55UnitPeakDischarge(0.5, 0.10, TR55_2);
  assert.ok(Math.abs(qu - 529.10) < 0.5, `got ${qu}`);   // 529.097
});
test('tr55UnitPeakDischarge: clamps below the first bin', () => {
  assert.equal(tr55UnitPeakDischarge(0.5, 0.05, TR55_2),
               tr55UnitPeakDischarge(0.5, 0.10, TR55_2));
});
test('tr55UnitPeakDischarge: interpolates coefficients on Ia/P', () => {
  // NOTE: interpolating C0..C2 then exponentiating is NOT the average of the
  // endpoint qu values. Correct midpoint value is ~481.78, not ~483.90.
  const quMid = tr55UnitPeakDischarge(0.5, 0.20, TR55_2);
  assert.ok(Math.abs(quMid - 481.78) < 0.5, `got ${quMid}`);
});
test('tr55UnitPeakDischarge: returns null for fewer than 2 bins', () => {
  assert.equal(tr55UnitPeakDischarge(0.5, 0.10, [TR55_2[0]]), null);
  assert.equal(tr55UnitPeakDischarge(0.5, 0.10, []), null);
});
test('tr55PeakDischargeCfs: Qp = qu * Am * Q', () => {
  assert.ok(Math.abs(tr55PeakDischargeCfs(500, 0.001, 2) - 1.0) < 0.01);
});

// ─── 2020 DOEE CDA-level detention (BMP-adjusted) ──────────────────────────

import { detentionBmpAdjustedQ, detentionBmpAdjustedCn, detentionBmpRequired } from '../src/calc.mjs';

test('detentionBmpAdjustedQ: max(0, qPost - bmpSv*12/DA)', () => {
  // qPost=2 in, bmpSv=500 cf, DA=10000 sf → adj = 2 - 500*12/10000 = 2 - 0.6 = 1.4
  assert.equal(detentionBmpAdjustedQ(2.0, 500, 10000), 1.4);
  // negative clamp to 0
  assert.equal(detentionBmpAdjustedQ(0.5, 500, 10000), 0);
});

test('detentionBmpAdjustedQ: DA <= 0 falls back to Post Q', () => {
  assert.equal(detentionBmpAdjustedQ(2.0, 500, 0), 2.0);
});

test('detentionBmpAdjustedCn: closed-form inverse SCS', () => {
  // adjQ=1.4, P=3.14 → S_adj = 5(P + 2Q - sqrt(Q(4Q+5P)))
  //                 = 5(3.14 + 2.8 - sqrt(1.4*(5.6 + 15.7)))
  //                 = 5(5.94 - sqrt(29.82)) = 5(5.94 - 5.461) ≈ 2.396
  // CN = 1000/(2.396+10) ≈ 80.67
  const cn = detentionBmpAdjustedCn(1.4, 3.14);
  assert.ok(Math.abs(cn - 80.67) < 0.3, `expected ~80.67, got ${cn}`);
});

test('detentionBmpAdjustedCn: Q=0 returns 0', () => {
  assert.equal(detentionBmpAdjustedCn(0, 3.14), 0);
});

test('detentionBmpRequired: 2-yr triggers when adjCn > 70', () => {
  assert.equal(detentionBmpRequired(75, 60, '2-yr'), 'Yes');
  assert.equal(detentionBmpRequired(65, 60, '2-yr'), 'No');
});

test('detentionBmpRequired: 15-yr triggers when adjCn > cnPre', () => {
  assert.equal(detentionBmpRequired(75, 70, '15-yr'), 'Yes');
  assert.equal(detentionBmpRequired(70, 75, '15-yr'), 'No');
});

test('detentionBmpRequired: 100-yr returns em-dash', () => {
  assert.equal(detentionBmpRequired(80, 70, '100-yr'), '—');
});

test('detentionBmpRequired: strict > boundary at the trigger threshold', () => {
  // 2-yr trigger is Adj CN > 70 — equality must NOT trigger.
  assert.equal(detentionBmpRequired(70, 60, '2-yr'), 'No');
  assert.equal(detentionBmpRequired(70.0001, 60, '2-yr'), 'Yes');
  // 15-yr trigger is Adj CN > Pre CN — equality must NOT trigger.
  assert.equal(detentionBmpRequired(70, 70, '15-yr'), 'No');
  assert.equal(detentionBmpRequired(70.0001, 70, '15-yr'), 'Yes');
});

// ─── EISA §438 Direct Determination timestep engine ─────────────────────────

test('SCS_TYPE_II_CURVE: length 240, non-decreasing, ends at 1.0, midpoint 0.5', () => {
  assert.equal(SCS_TYPE_II_CURVE.length, 240);
  for (let i = 1; i < SCS_TYPE_II_CURVE.length; i++) {
    assert.ok(SCS_TYPE_II_CURVE[i] >= SCS_TYPE_II_CURVE[i - 1],
      `curve decreased at index ${i}: ${SCS_TYPE_II_CURVE[i - 1]} → ${SCS_TYPE_II_CURVE[i]}`);
  }
  assert.equal(SCS_TYPE_II_CURVE[119], 0.478);
  assert.equal(SCS_TYPE_II_CURVE[120], 0.500);
  const last = SCS_TYPE_II_CURVE[SCS_TYPE_II_CURVE.length - 1];
  assert.equal(last, 1.0);
});

test('scsType2Hyetograph: 240 steps, rates integrate to totalDepth', () => {
  const h = scsType2Hyetograph(1.7);
  assert.equal(h.length, 240);
  assert.equal(h[0].tMin, 0);
  assert.ok(Math.abs(h[h.length - 1].pCumIn - 1.7) < 1e-6);
  // Σ pInRate × 0.1 hr = total depth
  const depth = h.reduce((s, r) => s + r.pInRate * 0.1, 0);
  assert.ok(Math.abs(depth - 1.7) < 1e-6, `integrated depth ${depth} != 1.7`);
  assert.deepEqual(scsType2Hyetograph(0), []);
});

test('hortonInfilRate: f(0) = fMax, f(24) ≈ fMin', () => {
  assert.ok(Math.abs(hortonInfilRate(5.0, 0.5, 2, 0) - 5.0) < 1e-6);
  assert.ok(Math.abs(hortonInfilRate(5.0, 0.5, 2, 24) - 0.5) < 0.001);
});

test('eisaTimestepTrace: 2-SDA, 1-BMP fixture produces 240 steps + peaks', () => {
  const sdas = [
    { sdaId: 'SDA-1', hsg: 'C', preIn: 10000, postIn: 10000,
      landUse: 'Impervious Vehicular' },
    { sdaId: 'SDA-2', hsg: 'B', preIn:  5000, postIn:  5000,
      landUse: 'Compacted (Open Space)' },
  ];
  const bmps = [{ name: 'BMP-1', type: 'Bioretention', rvApplied: 500 }];
  const params = { horton: { B: { fMax: 5, fMin: 0.3, k: 2 }, C: { fMax: 3, fMin: 0.1, k: 3.5 } } };
  const trace = eisaTimestepTrace({ sdas, bmps, params, P: 1.7, lossModel: 'horton' });
  assert.equal(trace.timeSteps.length, 240);
  assert.ok(trace.totals.postCf > 0);
  assert.ok(trace.totals.netPostCf >= 0);
  assert.ok(trace.totals.netPostCf <= trace.totals.postCf);
  assert.ok(trace.peaks.postIn > 0);
  assert.ok(trace.bmpSvUsedCf > 0);
  assert.ok(trace.bmpSvUsedCf <= trace.bmpSvCf);
  assert.ok(trace.totals.netPostCf < trace.totals.postCf);
});

test('eisaTimestepTrace: Horton params present but no SDA matches → fallback scs-cn', () => {
  // Reproduces the bundled sample: PARAMS defines only B/C, SDAs are D/null.
  const sdas = [
    { sdaId: 'SDA-1', hsg: 'D',    preIn: 10000, postIn: 10000,
      landUse: 'Impervious Vehicular' },
    { sdaId: 'SDA-2', hsg: null,   preIn:  5000, postIn:  5000,
      landUse: 'Compacted (Open Space)' },
  ];
  const params = { horton: { B: { fMax: 5, fMin: 0.3, k: 2 }, C: { fMax: 3, fMin: 0.1, k: 3.5 } } };
  const trace = eisaTimestepTrace({ sdas, bmps: [], params, P: 1.7, lossModel: 'horton' });
  assert.equal(trace.lossModelUsed, 'scs-cn');
  assert.ok(trace.totals.preCf < trace.totals.postCf);
});

test('eisaTimestepTrace: empty site returns no steps and zero totals', () => {
  const trace = eisaTimestepTrace({ sdas: [], bmps: [], params: {}, P: 1.7 });
  assert.equal(trace.timeSteps.length, 0);
  assert.equal(trace.totals.preCf, 0);
  assert.equal(trace.totals.postCf, 0);
});

test('eisaTimestepTrace: Horton params missing → fallback scs-cn', () => {
  const sdas = [{ sdaId: 'SDA-1', hsg: 'C', preIn: 1000, postIn: 1000,
                  landUse: 'Impervious Vehicular' }];
  const t1 = eisaTimestepTrace({ sdas, bmps: [], params: { horton: null }, P: 1.7 });
  assert.equal(t1.lossModelUsed, 'scs-cn');
});

import { bioInfiltrationCheck, BIO_DRAINS, BIO_EXCEEDS } from '../src/calc.mjs';

test('bioInfiltrationCheck: Enhanced compares Sv with SA_bot·Ksat·3 (official C72/C73)', () => {
  const ok = bioInfiltrationCheck({ subType: 'Enhanced', saTop: 150, saBot: null, ksat: 1, sv: 234.375, dSump: 1 });
  assert.equal(ok.applies, true);
  assert.equal(ok.svInfiltrate, 450);
  assert.equal(ok.drains, true);
  assert.equal(ok.status, BIO_DRAINS);
  assert.equal(ok.ksatOk, true);
  const ng = bioInfiltrationCheck({ subType: 'Enhanced', saTop: 2329, saBot: 1876, ksat: 0.2, sv: 3044.5, dSump: 1 });
  approx(ng.svInfiltrate, 1125.6, 1e-9);
  assert.equal(ng.drains, false);
  assert.equal(ng.status, BIO_EXCEEDS);
});

test('bioInfiltrationCheck: Enhanced w/ Underdrain compares d_sump with Ksat·3/0.4 (official C71)', () => {
  const ng = bioInfiltrationCheck({ subType: 'Enhanced w/ Underdrain', saTop: 100, ksat: 0.1, sv: 999, dSump: 1 });
  approx(ng.dSumpMax, 0.75, 1e-12);
  assert.equal(ng.drains, false);
  const ok = bioInfiltrationCheck({ subType: 'Enhanced w/ Underdrain', saTop: 100, ksat: 0.2, sv: 999, dSump: 1 });
  approx(ok.dSumpMax, 1.5, 1e-12);
  assert.equal(ok.drains, true);
});

test('bioInfiltrationCheck: Ksat below 0.1 ft/d is flagged; Standard is N/A', () => {
  assert.equal(bioInfiltrationCheck({ subType: 'Enhanced', saTop: 100, ksat: 0.06, sv: 1 }).ksatOk, false);
  const s = bioInfiltrationCheck({ subType: 'Standard', saTop: 100, ksat: 0, sv: 1 });
  assert.equal(s.applies, false);
  assert.equal(s.status, 'N/A');
  assert.equal(s.drains, null);
});
