// tests/mappings/retention-depth-cases.mjs
//
// Synthetic projects for DOEE's retention depths on the hidden 'Site Data'
// sheet of the General Retention calculator: N19 (Major Land Disturbing /
// PROW) and U19 (Major Substantial Improvement). `excel` holds the values
// real Excel computed for each case after the populator filled the official
// blank (frozen; not derived from the mapping's own formula).
//
// DOEE's middle N19 branch (M19 > 0, AA19 >= 5000, M19 + F19 < 5000 → 0.8″ /
// 1″ AWDZ) needs MSI area alongside MLD area in one project. The template's
// Trigger Type is project-wide, so the populator never fills both groups and
// that branch is unreachable; small MLD sites get 0.

const sda = (sdaId, inProw, landUse, preIn, postIn) =>
  ({ sdaId, inProw, landUse, hsg: null, preIn, preOut: 0, postIn, postOut: 0 });

export const DEPTH_CASES = [
  { name: 'MLD, standard site', trigger: 'MLD', awdz: 'No',
    sdas: [sda('SDA-1', 'No', 'Impervious Vehicular', 6000, 6000)],
    excel: { N19: 1.2, U19: 0 } },
  { name: 'MLD, AWDZ', trigger: 'MLD', awdz: 'Yes',
    sdas: [sda('SDA-1', 'No', 'Impervious Vehicular', 6000, 6000)],
    excel: { N19: 1.2, U19: 0 } },
  { name: 'MSI, standard site', trigger: 'MSI', awdz: 'No',
    sdas: [sda('SDA-1', 'No', 'Impervious Vehicular', 6000, 6000)],
    excel: { N19: 0, U19: 0.8 } },
  { name: 'MSI, AWDZ', trigger: 'MSI', awdz: 'Yes',
    sdas: [sda('SDA-1', 'No', 'Impervious Vehicular', 6000, 6000)],
    excel: { N19: 0, U19: 1 } },
  { name: 'PROW SDA (In PROW = Yes)', trigger: 'PROW', awdz: 'No',
    sdas: [sda('SDA-1', 'Yes', 'Impervious Vehicular', 6000, 6000)],
    excel: { N19: 1.2, U19: 0 } },
  { name: 'MLD, site under 5,000 SF', trigger: 'MLD', awdz: 'No',
    sdas: [sda('SDA-1', 'No', 'Impervious Vehicular', 3000, 3000),
           sda('SDA-1', 'No', 'Compacted (Open Space)', 1000, 1000)],
    excel: { N19: 0, U19: 0 } },
  { name: 'MLD AWDZ, site under 5,000 SF', trigger: 'MLD', awdz: 'Yes',
    sdas: [sda('SDA-1', 'No', 'Impervious Vehicular', 3000, 3000),
           sda('SDA-1', 'No', 'Compacted (Open Space)', 1000, 1000)],
    excel: { N19: 0, U19: 0 } },
  { name: 'MSI, site under 5,000 SF', trigger: 'MSI', awdz: 'No',
    sdas: [sda('SDA-1', 'No', 'Impervious Vehicular', 3000, 3000),
           sda('SDA-1', 'No', 'Compacted (Open Space)', 1000, 1000)],
    excel: { N19: 0, U19: 0 } },
  { name: 'MLD, imp + BMP < 2,500 but pre natural > 0', trigger: 'MLD', awdz: 'No',
    sdas: [sda('SDA-1', 'No', 'Impervious Vehicular', 0, 1000),
           sda('SDA-1', 'No', 'Compacted (Open Space)', 5000, 6000),
           sda('SDA-1', 'No', 'Natural (Woods)', 2000, 0)],
    excel: { N19: 1.2, U19: 0 } },
  { name: 'MLD, imp + BMP < 2,500 and no pre natural', trigger: 'MLD', awdz: 'No',
    sdas: [sda('SDA-1', 'No', 'Impervious Vehicular', 0, 1000),
           sda('SDA-1', 'No', 'Compacted (Open Space)', 7000, 6000)],
    excel: { N19: 0, U19: 0 } },
  { name: 'MSI, imp + BMP < 2,500 but pre natural > 0', trigger: 'MSI', awdz: 'No',
    sdas: [sda('SDA-1', 'No', 'Impervious Vehicular', 0, 1000),
           sda('SDA-1', 'No', 'Compacted (Open Space)', 5000, 6000),
           sda('SDA-1', 'No', 'Natural (Woods)', 2000, 0)],
    excel: { N19: 0, U19: 0.8 } },
  { name: 'MLD, In PROW blank (SUMIF on E skips it)', trigger: 'MLD', awdz: 'No',
    sdas: [sda('SDA-1', null, 'Impervious Vehicular', 6000, 6000)],
    excel: { N19: 0, U19: 0 } },
  { name: 'MLD, one SDA In PROW blank, the other under 5,000 SF', trigger: 'MLD', awdz: 'No',
    sdas: [sda('SDA-1', 'No', 'Impervious Vehicular', 3000, 3000),
           sda('SDA-2', null, 'Impervious Vehicular', 3000, 3000)],
    excel: { N19: 0, U19: 0 } },
  // The ≥ 2,500 SF impervious + BMP and pre-natural tests also SUMIF on E,
  // so a blank-PROW SDA's cover does not count toward them either.
  { name: 'MLD, imp + BMP and pre natural only in an In PROW blank SDA', trigger: 'MLD', awdz: 'No',
    sdas: [sda('SDA-1', 'No', 'Compacted (Open Space)', 6000, 6000),
           sda('SDA-2', null, 'Impervious Vehicular', 0, 3000),
           sda('SDA-2', null, 'Natural (Woods)', 1000, 0)],
    excel: { N19: 0, U19: 0 } },
  { name: 'MSI, In PROW blank (MSI columns are not filtered on E)', trigger: 'MSI', awdz: 'No',
    sdas: [sda('SDA-1', null, 'Impervious Vehicular', 6000, 6000)],
    excel: { N19: 0, U19: 0.8 } },
];

// A parsed project for a case, on top of any parsed sample (its BMPs and
// CDAs are dropped: they do not enter the depths).
export function caseProject(base, c) {
  return {
    ...base,
    project: { ...base.project, trigger: c.trigger, awdz: c.awdz },
    sdas: c.sdas.map(s => ({ ...s })),
    cdas: [], bmps: [],
  };
}
