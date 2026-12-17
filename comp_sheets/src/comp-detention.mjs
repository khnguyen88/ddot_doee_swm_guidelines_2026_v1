// Detention section: template DOEE_DETENTION_BMP for the BMP's CDA
// (2-yr and 15-yr). Numbers come from detentionBmpRollup.
import { cuLine, cuNum, SECTION_TITLES } from './comp-util.mjs';

const cdN = (v, d = 3) => cuNum(v, d);
const cdL = (fields) => cuLine('detention', fields);
const cdS = (cn) => (cn > 0 ? 1000 / cn - 10 : null);
const cdKey = (v) => (v == null ? '' : String(v).toLowerCase());

export const DETENTION_STORMS = [['2', '2-yr', 'p2'], ['15', '15-yr', 'p15']];

export function buildDetention(ctx, bmp) {
  const title = SECTION_TITLES.detention;
  const row = bmp.cdaId ? ctx.detention.find(d => cdKey(d.cdaId) === cdKey(bmp.cdaId)) : null;
  if (!row) {
    return { section: { id: 'detention', title, lines: [cdL({ label: 'Detention', value: null,
      note: 'No CDA on this BMP row: the template computes detention per CDA, so nothing is computed here' })] } };
  }
  const lines = [];
  const inputs = {};
  const add = (l) => { lines.push(l); if (l.cell === 'in') inputs[l.key] = l.value; };
  const onCda = ctx.bmps.filter(b => cdKey(b.cdaId) === cdKey(bmp.cdaId)).map(b => b.name);

  add(cdL({ key: 'cnPre', cell: 'in', label: 'Curve number, existing', symbol: 'CN_pre', value: row.cnPre, units: '',
    note: 'CDA_Existing land cover, PARAMS detention CN (Natural 70, Compacted 74, Impervious and BMP 98)' }));
  add(cdL({ key: 'cnPost', cell: 'in', label: 'Curve number, proposed', symbol: 'CN_post', value: row.cnPost, units: '',
    note: 'CDA_Proposed land cover' }));
  add(cdL({ key: 'daDet', cell: 'in', label: 'CDA area, proposed', symbol: 'DA', value: row.daSf, units: 'sf' }));
  add(cdL({ key: 'svCda', cell: 'in', label: 'BMP storage in the CDA', symbol: 'Sv_CDA', value: row.bmpSvCf, units: 'cf',
    note: `Σ Sv (BMP col AO) of ${onCda.join(', ')}` }));
  const ms4 = ctx.project?.ms4 ?? null;
  add(cdL({ key: 'ms4', cell: 'in', label: 'Sewer system (DOEE)', symbol: '', value: ms4, units: '',
    note: "PROJECT Sewer System; Tidal MS4 waives the 2-yr check (official General Retention '3. Detention' AD7)" }));
  const sPre = cdS(row.cnPre);
  const sPost = cdS(row.cnPost);
  add(cdL({ key: 'sPre', cell: 'cs', label: 'Potential retention, existing', symbol: 'S_pre',
    equation: 'S = 1000 / CN − 10', substituted: `1000 / ${cdN(row.cnPre)} − 10`, value: sPre, units: 'in' }));
  add(cdL({ key: 'sPost', cell: 'cs', label: 'Potential retention, proposed', symbol: 'S_post',
    equation: 'S = 1000 / CN − 10', substituted: `1000 / ${cdN(row.cnPost)} − 10`, value: sPost, units: 'in' }));

  for (const [n, label, pKey] of DETENTION_STORMS) {
    const s = row.storms.find(x => x.label === label);
    const P = s.rainIn;
    add(cdL({ key: pKey, cell: 'in', label: `${label} rainfall`, symbol: `P_${n}`, value: P, units: 'in', note: 'PARAMS detention depth' }));
    add(cdL({ key: `q${n}Pre`, cell: 'cs', label: `${label} runoff, existing`, symbol: `Q_${n},pre`,
      equation: 'Q = IF(P > 0.2S, (P − 0.2S)² / (P + 0.8S), 0)',
      substituted: `(${cdN(P, 2)} − 0.2·${cdN(sPre)})² / (${cdN(P, 2)} + 0.8·${cdN(sPre)})`, value: s.qPreIn, units: 'in' }));
    add(cdL({ key: `q${n}Post`, cell: 'cs', label: `${label} runoff, proposed`, symbol: `Q_${n},post`,
      equation: 'Q = IF(P > 0.2S, (P − 0.2S)² / (P + 0.8S), 0)',
      substituted: `(${cdN(P, 2)} − 0.2·${cdN(sPost)})² / (${cdN(P, 2)} + 0.8·${cdN(sPost)})`, value: s.qPostIn, units: 'in' }));
    add(cdL({ key: `q${n}Adj`, cell: 'cs', label: `${label} runoff after BMP storage`, symbol: `AdjQ_${n}`,
      equation: 'AdjQ = MAX(0, Q_post − Sv_CDA × 12 / DA)',
      substituted: `MAX(0, ${cdN(s.qPostIn)} − ${cdN(row.bmpSvCf, 2)} × 12 / ${cdN(row.daSf, 0)})`, value: s.adjQIn, units: 'in' }));
    add(cdL({ key: `cn${n}Adj`, cell: 'cs', label: `${label} adjusted curve number`, symbol: `AdjCN_${n}`,
      equation: 'AdjCN = 1000 / (5·(P + 2·AdjQ − √(AdjQ·(4·AdjQ + 5·P))) + 10); 0 when AdjQ ≤ 0',
      substituted: s.adjQIn > 0 ? `P = ${cdN(P, 2)}, AdjQ = ${cdN(s.adjQIn)}` : 'AdjQ ≤ 0', value: s.adjCn, units: '' }));
    add(cdL({ key: `det${n}`, cell: 'cs', label: `${label} detention required`, symbol: '',
      equation: n === '2' ? 'Yes if AdjCN > 70; No for a Tidal MS4 site' : 'Yes if AdjCN > CN_pre',
      substituted: n === '2'
        ? (ms4 === 'Tidal MS4' ? 'Tidal MS4: 2-yr detention waived' : `${cdN(s.adjCn)} > 70`)
        : `${cdN(s.adjCn)} > ${cdN(row.cnPre)}`,
      value: s.detRequired, units: '',
      note: s.detRequired === 'Yes' ? 'BMP storage alone does not meet this storm: detention design required' : 'BMP storage meets this storm' }));
  }
  return { section: { id: 'detention', title, lines }, inputs };
}
