import territorio from '../data/residencia.json' with { type: 'json' };

export const originResidenceHeaders = [
  'CIUDADORIGEN', 'CIUDADDEORIGEN', 'COMUNAORIGEN', 'COMUNADEORIGEN',
  'COMUNADERESIDENCIADEORIGEN', 'COMUNARESIDENCIADEORIGEN', 'COMUNADEDOMICILIODEORIGEN',
  'RESIDENCIADEORIGEN'
];
export const territorySource = territorio.fuenteArea;
export const areaNames = territorio.granValparaiso.map(code => territorio.comunas[code]);

const canonical = s => String(s ?? '').trim().toUpperCase().normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '').replace(/[‘’]/g, "'").replace(/\s+/g, ' ');
const codes = new Map(Object.entries(territorio.comunas).map(([code,name]) => [canonical(name), code]));

export function automaticResidence(matches, loaded) {
  const pending = (estado, motivo) => ({ dentro: null, estado, motivo, fuente: loaded ? 'Excel' : 'Sin archivo',
    registros: matches.map(r => ({ archivo: r.archivo, hoja: r.hoja, fila: r.fila })) });
  if (!loaded) return pending('sin archivo', 'No se ha cargado el Excel sociodemográfico.');
  if (!matches.length) return pending('sin cruce', 'El identificador no figura en el Excel cargado.');
  const observations = matches.flatMap(r => r.residencias ?? []);
  if (!observations.length) return pending('sin columna', 'El archivo carece de una columna de ciudad o comuna de origen.');
  const recognized = new Set();
  let error = false, blank = false, unknown = false;
  for (const raw of observations) {
    const value = canonical(raw);
    if (!value) { blank = true; continue; }
    if (value.startsWith('#')) { error = true; continue; }
    const code = /^\d{4,5}$/.test(value) ? value.padStart(5,'0') : codes.get(value);
    if (code && Object.hasOwn(territorio.comunas,code)) recognized.add(code);
    else unknown = true;
  }
  if (recognized.size > 1) return pending('contradictoria', 'Hay comunas de origen distintas para este identificador.');
  if (error) return pending('error de Excel', 'La celda de residencia de origen contiene un error de Excel.');
  if (unknown) return pending('comuna sin identificar', 'La comuna de origen no coincide con el catálogo territorial.');
  if (blank) return pending('sin dato', 'Hay una celda de residencia de origen vacía para este identificador.');
  const [code] = recognized;
  return { ...pending('disponible', territorio.comunas[code]), dentro: territorio.granValparaiso.includes(code) };
}

export function effectiveResidence(automatic, manual) {
  if (typeof manual !== 'boolean') return automatic;
  return { dentro: manual, estado: 'disponible', fuente: 'Manual', motivo: 'Residencia de origen indicada manualmente para este estudiante durante esta sesión.', registros: [] };
}
