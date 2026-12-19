// src/mappings/fan-out.mjs — file naming for per-BMP fan-out outputs
// (SWMP-BMP Calc, Rainwater Harvesting calculator): "<base> - <BMP>.xlsx",
// the BMP name with the characters Windows forbids replaced by "_", and
// "-2", "-3" … when two BMP names give the same file name, compared
// case-insensitively (Windows file systems and zip extractors treat BMP-a
// and BMP-A as one file; the first keeps its own casing). Each fan-out
// entry also carries `bmpName`, so nothing has to parse a filename back.

export function sanitizeFilename(name) {
  return String(name || 'unnamed').replace(/[\/\\:*?"<>|]/g, '_');
}

// One namer per build(): remembers the names it has handed out.
export function fanOutNamer(base) {
  const used = new Set();   // lower-cased names handed out
  return (bmpName) => {
    const first = `${base} - ${sanitizeFilename(bmpName)}.xlsx`;
    let name = first;
    let i = 2;
    while (used.has(name.toLowerCase())) name = first.replace(/\.xlsx$/, `-${i++}.xlsx`);
    used.add(name.toLowerCase());
    return name;
  };
}
