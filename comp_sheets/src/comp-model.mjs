// Comp-sheet model: parsed workbook + one BMP → ordered sections of lines.
// Pure: no DOM, no I/O. Every number comes from the engine (calc /
// aggregate) or from the same formula the template uses.
import {
  trainOutputs, trainChecks, sharedCdaBmps, eisaBmpCredits, detentionBmpRollup,
  bmpParamWarning, ksatTextWarnings, greenRoofWarnings, GR_ETA1_TEXT, GR_ETA2_TEXT,
  infiltrationWarnings, infiltrationInputs, INF_KSAT_TEXT, INF_ETA,
} from './aggregate.mjs';
import { isInvalidNumber } from './parse.mjs';
import { INF_TRENCH_SUBTYPE } from './calc.mjs';
import { COMP_KIND_BY_TYPE, KIND_LABEL, KIND_SUB, cuCdaInfo } from './comp-util.mjs';
import { buildGivens } from './comp-givens.mjs';
import { buildRetention } from './comp-retention.mjs';
import { buildChecks } from './comp-checks.mjs';
import { buildDetention } from './comp-detention.mjs';
import { buildEisa } from './comp-eisa.mjs';

export const LEGACY_WARNING =
  'Old BMP layout: this workbook predates the 81/86-column BMP sheet. ' +
  'Values the old layout lacks (underdrain, Ksat, cleanouts, swale geometry) show "—". ' +
  'Regenerate from the current template for a complete comp sheet.';

// Section builders, in print order (Tasks 9–16 add to this list).
const SECTION_BUILDERS = [buildGivens, buildRetention, buildChecks, buildDetention, buildEisa];

function cmGeo(bmp, kind) {
  return bmp[KIND_SUB[kind]];
}

// Text typed in a green roof ŋ1 / ŋ2 or an infiltration Ksat / trench ηr
// cell: the template's AV shows the ✗ (no Sv or a #VALUE!), so no sheet is
// built on it, as for PP / Bio Ksat.
function cmTextWarning(bmp, kind, parsed) {
  const cda = cuCdaInfo(parsed.cdas, bmp);
  if (kind === 'gr' && bmp.greenRoof) {
    const text = [GR_ETA1_TEXT, GR_ETA2_TEXT];
    return greenRoofWarnings(bmp, cda, parsed.cdas).find(w => text.some(t => w.startsWith(t))) ?? null;
  }
  if (kind === 'inf' && bmp.infiltration) {
    const text = [INF_KSAT_TEXT];
    const etaR = infiltrationInputs(bmp, parsed.cdas, parsed.params).etaR;
    if (bmp.subType === INF_TRENCH_SUBTYPE && isInvalidNumber(etaR)) text.push(INF_ETA);
    return infiltrationWarnings(bmp, cda, parsed.cdas, parsed.params)
      .find(w => text.some(t => w.startsWith(t))) ?? null;
  }
  return null;
}

export function listCompSheetBmps(parsed) {
  const supported = [];
  const unsupported = [];
  for (const bmp of parsed.bmps || []) {
    const kind = COMP_KIND_BY_TYPE[bmp.type];
    if (!kind) {
      unsupported.push({ name: bmp.name, type: bmp.type || '',
        reason: `No comp sheet for ${bmp.type || 'a row with no BMP Type'}` });
      continue;
    }
    const warn = bmpParamWarning(bmp, parsed.params);
    if (warn) { unsupported.push({ name: bmp.name, type: bmp.type, reason: warn }); continue; }
    // Text in PP / Bio Ksat: the template's AV shows "✗ … Ksat not a number"
    // (PP Sv errors to 0), so no sheet is built on an assumed Ksat.
    const [ksatText] = ksatTextWarnings(bmp);
    if (ksatText) { unsupported.push({ name: bmp.name, type: bmp.type, reason: ksatText }); continue; }
    const typeText = cmTextWarning(bmp, kind, parsed);
    if (typeText) { unsupported.push({ name: bmp.name, type: bmp.type, reason: typeText }); continue; }
    if (!cmGeo(bmp, kind)) {
      unsupported.push({ name: bmp.name, type: bmp.type, reason: 'No geometry on the BMP row' });
      continue;
    }
    supported.push(bmp);
  }
  return { supported, unsupported };
}

// Project-wide results every model needs, computed once.
export function buildCompContext(parsed) {
  const bmps = parsed.bmps || [];
  const cdas = parsed.cdas || [];
  const params = parsed.params;
  return {
    parsed, params, bmps, cdas,
    project: parsed.project || {},
    cdaProposed: parsed.cdaProposed || [],
    legacy: parsed.bmpSchema === 'legacy',
    train: trainOutputs(bmps, cdas, params),
    trainCheck: trainChecks(bmps),
    eisa: eisaBmpCredits(bmps, cdas, params),
    detention: detentionBmpRollup(parsed.cdaExisting, parsed.cdaProposed, bmps, params,
      parsed.project?.ms4 ?? null),
    shared: new Set(sharedCdaBmps(bmps)),
  };
}

export function buildCompModel(ctx, bmp) {
  const i = ctx.bmps.indexOf(bmp);
  if (i < 0) throw new Error(`${bmp.name} is not in this workbook`);
  const kind = COMP_KIND_BY_TYPE[bmp.type];
  if (!kind) throw new Error(`${bmp.name}: no comp sheet for ${bmp.type}`);
  const model = {
    kind,
    bmpName: bmp.name,
    typeLabel: KIND_LABEL[kind],
    subType: bmp.subType ?? '',
    sdaId: bmp.sdaId ?? '',
    cdaId: bmp.cdaId ?? '',
    project: { name: ctx.project.name ?? '', number: ctx.project.number ?? '' },
    legacy: ctx.legacy,
    inputs: {
      projectName: ctx.project.name ?? '',
      projectNumber: ctx.project.number ?? '',
      bmpId: bmp.name,
      subType: bmp.subType ?? '',
      sdaId: bmp.sdaId ?? '',
      cdaId: bmp.cdaId ?? '',
    },
    sections: [],
    values: {},
    avResult: null,
    warnings: ctx.legacy ? [LEGACY_WARNING] : [],
  };
  for (const build of SECTION_BUILDERS) {
    const out = build(ctx, bmp, i, kind, model);
    model.sections.push(out.section);
    Object.assign(model.inputs, out.inputs || {});
    Object.assign(model.values, out.values || {});
    model.warnings.push(...(out.warnings || []));
    if (out.avResult !== undefined) model.avResult = out.avResult;
  }
  return model;
}

export function buildCompModels(parsed) {
  const { supported, unsupported } = listCompSheetBmps(parsed);
  const ctx = buildCompContext(parsed);
  return { models: supported.map(b => buildCompModel(ctx, b)), unsupported, ctx };
}
