// src/mappings/tree-rows.mjs
// Tree credit on any BMP row.
//
// The template's Rv (BMP col AQ) adds the tree credit (col AN = Σ count ×
// PARAMS_Trees credit) to every BMP row that has tree counts, not only to
// Planted / Preserve Trees rows; DOEE gives trees planted inside another BMP
// (e.g. a bioretention cell) the same per-tree value (SWMG §3.14, note above
// Table 3-52). The official General Retention and SWDB workbooks hold one BMP
// group per row with one tree count, so each tree class on a BMP row becomes
// its own tree row:
//
//   - a Planted / Preserve Trees row keeps its first class on the row itself
//     (with its CDA land cover, as before) and gets one extra row per further
//     class;
//   - any other BMP row stays as it is (no tree count) and gets one tree row
//     per class right after it.
//
// Extra rows sit in the host BMP's SDA, carry no CDA land cover (the host row
// already claims the CDA; the official tree credit is count × per-tree value
// whatever the CDA) and no Sv.
//
// Per-tree credits match PARAMS_Trees and the official calculators:
//   planted small 5, planted large 10, preserved small 10, preserved large 20,
//   preserved special 30, preserved heritage 40 CF.
// Small / large = average canopy spread ≤ 40 ft / > 40 ft (Tables 3-52/3-53),
// which is the SWDB "Average spread" split.

export const TREE_CLASSES = [
  { key: 'plantedSmall',      type: 'Planted Trees',  generalRetention: 'Tree Planting - Small Tree',        swdb: 'Tree planting - Average spread < 40 feet',    calcRef: 'C37' },
  { key: 'plantedLarge',      type: 'Planted Trees',  generalRetention: 'Tree Planting - Large Tree',        swdb: 'Tree planting - Average spread > 40 feet',    calcRef: 'C38' },
  { key: 'preservedSmall',    type: 'Preserve Trees', generalRetention: 'Tree Preservation - Small Tree',    swdb: 'Tree preservation - Average spread <40 feet', calcRef: 'C39' },
  { key: 'preservedLarge',    type: 'Preserve Trees', generalRetention: 'Tree Preservation - Large Tree',    swdb: 'Tree preservation - Average spread > 40 feet', calcRef: 'C40' },
  { key: 'preservedSpecial',  type: 'Preserve Trees', generalRetention: 'Tree Preservation - Special Tree',  swdb: 'Tree preservation - Special',                 calcRef: 'C41' },
  { key: 'preservedHeritage', type: 'Preserve Trees', generalRetention: 'Tree Preservation - Heritage Tree', swdb: 'Tree preservation - Heritage Trees',          calcRef: 'C42' },
];

export const isTreeType = (type) => type === 'Planted Trees' || type === 'Preserve Trees';

// Tree classes with a positive count on this BMP row, in TREE_CLASSES order.
export function treeClassesOf(bmp) {
  const t = bmp?.trees;
  if (!t) return [];
  return TREE_CLASSES
    .filter(c => typeof t[c.key] === 'number' && t[c.key] > 0)
    .map(c => ({ ...c, count: t[c.key] }));
}

// BMP number within the SDA: "BMP-02-A" → "A".
export function bmpSuffix(name) {
  if (!name) return null;
  const m = /-([A-Za-z0-9]+)$/.exec(String(name));
  return m ? m[1] : name;
}

/**
 * Parsed BMPs expanded so every tree class gets its own row. Host rows are
 * the parsed objects themselves, tagged with `treeClass` when a tree row
 * carries one class; extra rows are new objects:
 *   { name, sdaId, cdaId: null, type, subType: null, bmpNumber, treeClass, treeHost }
 */
export function bmpRowsWithTreeRows(parsed) {
  const out = [];
  for (const bmp of (parsed?.bmps ?? [])) {
    const classes = treeClassesOf(bmp);
    const suffix = bmpSuffix(bmp.name);
    if (isTreeType(bmp.type)) {
      out.push(classes.length ? { ...bmp, treeClass: classes[0] } : bmp);
      classes.slice(1).forEach((c, i) => out.push(_treeRow(bmp, c, `${suffix}-${i + 2}`)));
    } else {
      out.push(bmp);
      classes.forEach((c, i) => out.push(_treeRow(bmp, c, `${suffix}-T${i + 1}`)));
    }
  }
  return out;
}

function _treeRow(host, c, bmpNumber) {
  return {
    name: `${host.name} ${bmpNumber.slice(bmpNumber.indexOf('-') + 1)}`,
    sdaId: host.sdaId,
    cdaId: null,
    type: c.type,
    subType: null,
    trees: { [c.key]: c.count },
    bmpNumber,
    treeClass: c,
    treeHost: host.name,
  };
}
