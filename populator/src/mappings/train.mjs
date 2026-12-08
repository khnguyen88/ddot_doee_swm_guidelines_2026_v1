// src/mappings/train.mjs
// Treatment trains and the one-CDA-per-structural-BMP rule, as the template
// computes them (BMP cols CD..CH and the Sizing Check, col AV). Same rules as
// summary_calculator/src/aggregate.mjs trainChecks / sharedCdaBmps.
//
// The official General Retention Compliance Calculator routes a BMP's
// "Potential Retention Volume Remaining" (col U) to its "Downstream BMP"
// (col X, a dropdown of the col B BMP IDs, B = SDA number & "-" & BMP
// number). The populator writes X only for rows whose template Train Check
// is ✓, so the official sheet routes exactly what the template routes.

import { bmpSuffix } from './tree-rows.mjs';

export const TRAIN = {
  OK:          '✓',
  SELF:        '⚠ Downstream BMP is itself',
  NOT_FOUND:   '⚠ Downstream BMP not found',
  NOT_UNIQUE:  '⚠ Downstream BMP name not unique',
  LOOP:        '⚠ Treatment-train loop',
  TREE_SENDER: '⚠ Tree rows do not route downstream',
  TREE_TARGET: '⚠ Downstream BMP is a tree row',
};
export const SHARED_CDA_WARNING = '⚠ CDA shared with another BMP';

const TREE_TYPES = new Set(['Planted Trees', 'Preserve Trees']);
const key = (v) => (v == null ? '' : String(v).toLowerCase());

// Template col CH for each parsed BMP row ('' = no Downstream BMP).
export function trainChecks(bmps) {
  const list = bmps || [];
  const firstIdx = new Map();
  const count = new Map();
  list.forEach((b, i) => {
    const k = key(b.name);
    if (!firstIdx.has(k)) firstIdx.set(k, i);
    count.set(k, (count.get(k) || 0) + 1);
  });
  const next = (i) => {
    const d = list[i].downstream;
    if (d == null || d === '') return -1;
    const j = firstIdx.get(key(d));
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
    if (TREE_TYPES.has(b.type)) return TRAIN.TREE_SENDER;
    const k = key(d);
    if (k === key(b.name)) return TRAIN.SELF;
    const n = count.get(k) || 0;
    if (n === 0) return TRAIN.NOT_FOUND;
    if (n > 1) return TRAIN.NOT_UNIQUE;
    if (TREE_TYPES.has(list[firstIdx.get(k)].type)) return TRAIN.TREE_TARGET;
    if (inLoop(i)) return TRAIN.LOOP;
    return TRAIN.OK;
  });
}

// Structural rows (type set, not a tree type) sharing a CDA_ID.
export function sharedCdaBmps(bmps) {
  const structural = (bmps || []).filter(b => b.type && !TREE_TYPES.has(b.type) && b.cdaId);
  const n = new Map();
  for (const b of structural) n.set(key(b.cdaId), (n.get(key(b.cdaId)) || 0) + 1);
  return structural.filter(b => n.get(key(b.cdaId)) > 1);
}

// Plain-text warnings, one per affected BMP row.
export function trainWarnings(parsed) {
  const list = parsed?.bmps ?? [];
  const shared = new Set(sharedCdaBmps(list));
  const checks = trainChecks(list);
  const out = [];
  list.forEach((b, i) => {
    if (shared.has(b)) out.push(`${b.name}: ${SHARED_CDA_WARNING} (${b.cdaId})`);
    if (checks[i] && checks[i] !== TRAIN.OK) {
      out.push(`${b.name}: ${checks[i]} (Downstream BMP = "${b.downstream}") — not routed`);
    }
  });
  return out;
}

const _sdaInt = (sdaId) => {
  if (sdaId == null) return null;
  const m = /(\d+)/.exec(String(sdaId));
  return m ? Number(m[1]) : null;
};

// Official BMP ID ('2. BMP Data'!B = CONCATENATE(C, "-", D)) of a BMP row:
// C = SDA number, D = BMP number (bmpNumber for inserted tree rows, else
// the name suffix), exactly as general-retention.mjs writes C and D.
export function officialBmpId(bmp) {
  const sda = _sdaInt(bmp.sdaId);
  const num = bmp.bmpNumber ?? bmpSuffix(bmp.name);
  return sda == null || num == null ? null : `${sda}-${num}`;
}

// Official col X for a row of bmpRowsWithTreeRows(parsed): the official ID
// of the downstream BMP's own row when the template routes this row (✓),
// else null. Inserted tree rows (treeHost) never route.
export function officialDownstreamId(row, parsed) {
  if (row?.treeHost) return null;
  const list = parsed?.bmps ?? [];
  let i = list.indexOf(row);
  if (i < 0) i = list.findIndex(b => b.name === row?.name);
  if (i < 0) return null;
  if (trainChecks(list)[i] !== TRAIN.OK) return null;
  const target = list.find(b => key(b.name) === key(list[i].downstream));
  return target ? officialBmpId(target) : null;
}
