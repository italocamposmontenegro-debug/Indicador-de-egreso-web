import { normalizeCourseName } from './mallaIndex.js';

const categories = { MUYBAJA: 1, BAJA: 2, MEDIA: 3, MEDIAALTA: 4, ALTA: 5, MUYALTA: 5 };
export const criticalityLevels = ['Muy baja', 'Baja', 'Media', 'Media alta', 'Alta'];
export const supportsManualCriticality = id => ['2025', '2026'].includes(String(id));
export const missingCriticality = { estado: 'sin dato', puntaje: null, fuente: 'Sin entrada confirmada para este código y plan.' };

// Asociación revisada de la tabla histórica (incluidos sus nombres truncados) con los códigos 2015.
const historicalCodes = {
  ANATOMIADELAPARATOLOCOMOTOR: 'ANAT1001', BASESBIOQUIMICAS: 'QUIM1012',
  BIOMECANICAAPLICADA: 'KINE1031', NEUROFISIOLOGIA: 'KINE1032', FISIOPATOLOGIAHUMANA: 'KINE1033',
  HERRYMETODOSBASICOSPARATR: 'FIHB1400', FUNDAMENTOSDELMOVIMIENTOHUM: 'FIMH1001',
  EVALUACIONDELAPARATOLOCOMOT: 'KINE1060', INTERVENCIONKINESICAENAPARA: 'KINE1081',
  SEMIOLOGIANEUROLOGICAEIMAG: 'KINE1042'
};

function scoreOf(item) {
  for (const i of [4, 3, 2]) {
    const raw = item['intento' + i] ?? item['Porcentaje_' + i] ?? item['Porcentaje ' + i];
    if (raw == null || String(raw).trim() === '') continue;
    const n = Number(String(raw).replace(',', '.'));
    if (!Number.isFinite(n) || n < 0 || n > 100) return null;
    const score = 1 + [5, 10, 20, 30].filter(cut => n >= cut).length;
    return { score, detalle: 'Intento ' + i + ' · ' + n + '% → ' + score + '/5' };
  }
  const name = item.criticidad ?? item.categoria ?? item['Categoría'];
  const score = categories[normalizeCourseName(name, true)];
  return score ? { score, detalle: name + ' → ' + score + '/5' } : null;
}

export function criticalityIndex(rows = [], historical = false) {
  const index = new Map();
  for (const item of rows ?? []) {
    const name = normalizeCourseName(item.asignatura ?? item.Asignatura ?? item.nombre, true);
    const code = normalizeCourseName(item.codigo ?? item.sigla ?? item.codigoAsignatura ?? item.CODIGO_ASIGNATURA ??
      (historical ? historicalCodes[name] : ''), true);
    if (!code) continue;
    const scored = scoreOf(item);
    const estado = item.estado ?? (historical ? 'confirmada' : 'sin dato');
    const fuente = item.fuente || (historical ? 'Tabla histórica 2015 · criticidad_kine_default.json' : '');
    let entry = missingCriticality;
    if (fuente && estado === 'provisional por equivalencia') {
      entry = { estado, puntaje: null, fuente, detalle: scored?.detalle };
    } else if (fuente && scored && estado === 'confirmada') {
      entry = { estado, puntaje: scored.score, fuente, detalle: scored.detalle };
    }
    index.set(code, index.has(code) ? { ...missingCriticality, fuente: 'Entradas duplicadas para el mismo código.' } : entry);
  }
  return index;
}

// Correspondencias documentales verificadas, exclusivamente para explicar una referencia provisional.
// Las filas se refieren a la hoja «Tabla de Equivalencias 2026». No habilitan mapeo de notas.
const equivalencias2026 = [
  ['KINE1011','KINE1014',16], ['KINE1013','FCDV1006',18], ['FIMH1002','FSMH1001',26],
  ['KINE1034','KINE1038',30], ['KINE1036','KINE1039',31]
];

export function criticalityForPlan(id, historical, catalogs, manual = {}) {
  const historicalIndex = criticalityIndex(historical, true);
  const result = id === '2015' ? historicalIndex : new Map();
  if (id === '2026' && catalogs['2025']) {
    const base = criticalityIndex(catalogs['2025']);
    for (const [from, to, row] of equivalencias2026) {
      const peer = base.get(from);
      if (peer?.estado === 'confirmada') result.set(to, { estado: 'provisional por equivalencia', puntaje: null,
        fuente: 'Plan 2025 · ' + from + ' · ' + peer.fuente + ' · Tabla de Equivalencias 2026, fila ' + row, detalle: peer.detalle });
    }
  }
  for (const [code,entry] of criticalityIndex(catalogs[id])) result.set(code,entry);
  if (supportsManualCriticality(id)) {
    for (const [code, points] of Object.entries(manual[id] ?? {})) {
      if (!Number.isInteger(points) || !criticalityLevels[points - 1]) continue;
      result.set(code, {
        estado: 'selección manual', puntaje: points, fuente: 'Selección manual · malla ' + id,
        detalle: criticalityLevels[points - 1], manual: true
      });
    }
  }
  return result;
}
