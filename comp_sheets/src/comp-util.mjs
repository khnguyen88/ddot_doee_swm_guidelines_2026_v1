// Shared constants and helpers for the comp-sheet model, print view and
// Excel fill. Private helpers carry the `cu` prefix (single-scope build).

export const COMP_KIND_BY_TYPE = {
  'Bioretention': 'bio',
  'Dry Swale': 'swale',
  'Permeable Pavement': 'pp',
};
export const KIND_LABEL = { bio: 'Bioretention', swale: 'Dry Swale', pp: 'Permeable Pavement' };
export const KIND_FILE = { bio: 'bioretention', swale: 'dry-swale', pp: 'permeable-pavement' };
export const KIND_SPEC = {
  bio: 'DOEE SWM Guidebook §3.6 (Eq. 3.5)',
  swale: 'DOEE SWM Guidebook §3.11 (Eq. 3.23)',
  pp: 'DOEE SWM Guidebook §3.5 (Eq. 3.3, 3.4)',
};
export const SECTION_TITLES = {
  givens: 'Givens',
  retention: 'Retention (SWRv credit)',
  checks: 'Sizing and design checks',
  detention: 'Detention (DOEE adjusted CN)',
  eisa: 'EISA 438 credit',
};

// Number → display string. null / undefined / '' / NaN → '—'; strings pass through.
export function cuNum(v, digits = 2) {
  if (v == null || v === '') return '—';
  if (typeof v !== 'number') return String(v);
  if (!Number.isFinite(v)) return '—';
  return v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

// A comp-sheet line with every field present.
export function cuLine(section, fields) {
  return {
    section, key: null, cell: null, label: '', symbol: '', equation: '', substituted: '',
    value: null, units: '', note: '', check: null, ...fields,
  };
}

// true → 'OK', false → 'NG', anything else → null.
export function cuCheck(ok) {
  return ok === true ? 'OK' : ok === false ? 'NG' : null;
}

// Excel-like "blank is 0" for numbers used in a formula.
export function cuZ(v) {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}
