import * as XLSX from 'xlsx';
import { originResidenceHeaders } from './residencia.js';
import { normalizeCourseName } from './mallaIndex.js';
export { enrichGradesWithTraza } from './mallaIndex.js';

const text = value => String(value ?? '').trim();
export const normalizeRut = value => text(value).replace(/[.\s]/g, '').split('-')[0].toUpperCase();
const key = value => normalizeCourseName(value, true);
const numeric = value => {
  const s = text(value).replace(',', '.');
  return s && Number.isFinite(Number(s)) ? Number(s) : null;
};

function gradeRow(get, source, partial) {
  const periodo = text(get('PERIODO'));
  const yearTerm = /^(\d{4})(10|20)$/.exec(periodo);
  const year = periodo ? numeric(periodo.slice(0, 4)) : numeric(get('ANIO','ANO'));
  const semester = periodo ? (yearTerm ? Number(yearTerm[2]) / 10 : null) : numeric(get('SEMESTRE'));
  const materia = text(get('MATERIA'));
  const curso = text(get('CURSO'));
  const explicit = text(get('CODIGOASIGNATURA','SIGLAASIGNATURA','CODIGOOFICIAL','SIGLA','CODIGO'));
  const combined = materia && curso ? materia + curso : '';
  const rawOpportunity = get('OPORTUNIDAD','INTENTO');
  const opportunity = rawOpportunity === undefined && !partial ? 1 : numeric(rawOpportunity);
  const rawWeight = get('PESO','PONDERACION','PORCENTAJE');
  const rawGrade = get('NOTA','CALIFICACION','PROMEDIO');
  const evaluationStatus = get('ESTADOEVALUACION','ESTADODEEVALUACION','CONDICIONEVALUACION');
  const nsp = partial && [rawGrade, evaluationStatus].some(value => text(value).toUpperCase() === 'NSP');
  return {
    rut: normalizeRut(get('RUT','RUTESTUDIANTE','RUTALUMNO')),
    codigoAsignatura: key(combined || explicit), materia, curso,
    conflictoCodigo: Boolean(combined && explicit && key(combined) !== key(explicit)),
    nombreAsignatura: text(partial ? get('ASIGNATURA','NOMBREASIGNATURA','NOMBRECURSO','NOMBREASIG') : get('ASIGNATURA','NOMBREASIGNATURA','NOMBRECURSO','NOMBREASIG','NOMBRE')),
    periodo, anio: year, semestre: semester, oportunidad: opportunity,
    nrc: text(get('NRC')), idnota: text(get('IDNOTA')), parcial: partial,
    tipoSeccion: text(get('TIPODESECCION','TIPOSECCION')), nsp,
    nota: nsp ? 1 : numeric(rawGrade), peso: numeric(rawWeight),
    pesoInvalido: Boolean(text(rawWeight) && numeric(rawWeight) === null),
    ...source
  };
}

function summarizeSection(items) {
  const first = items[0];
  const reasons = [];
  if (items.some(r => r.conflictoCodigo)) reasons.push('Códigos de asignatura contradictorios.');
  if (!first.periodo && (!first.anio || !first.semestre)) reasons.push('Falta el período para identificar el intento.');
  if (!Number.isInteger(first.oportunidad) || first.oportunidad < 1) reasons.push('Oportunidad sin identificar.');
  if (items.some(r => r.parcial && (!r.nrc || !r.idnota))) reasons.push('Falta NRC o IDNOTA de una evaluación parcial.');
  const ids = items.filter(r => r.idnota).map(r => JSON.stringify([r.nrc, r.idnota]));
  if (new Set(ids).size !== ids.length) reasons.push('IDNOTA repetido dentro de un NRC. Revisar evaluaciones de origen.');
  if (items.some(r => r.nota === null || r.nota <= 0 || r.nota > 7)) reasons.push('Nota ausente o fuera de escala.');
  const sumWeight = items.reduce((sum,r) => sum + (r.peso ?? 0), 0);
  if (items.some(r => r.pesoInvalido || r.peso < 0 || (sumWeight > 0 && r.peso === null))) reasons.push('Ponderación incompleta o inválida.');
  let nota = null;
  if (!reasons.length) {
    const sum = items.reduce((s,r) => s + r.nota * (sumWeight ? r.peso : 1), 0);
    nota = Math.round(sum / (sumWeight || items.length) * 10) / 10;
  }
  return { nrc: first.nrc, tipos: [...new Set(items.map(r => r.tipoSeccion).filter(Boolean))], nota, evaluaciones: items, motivos: reasons,
    consolidacion: sumWeight ? 'Σ(nota × peso) / Σ(peso)' : 'Σ(nota) / número de evaluaciones' };
}

function consolidate(items) {
  const sections = new Map();
  for (const evaluation of items) {
    if (!sections.has(evaluation.nrc)) sections.set(evaluation.nrc, []);
    sections.get(evaluation.nrc).push(evaluation);
  }
  const secciones = Array.from(sections.values(), summarizeSection);
  const nrcs = [...sections.keys()].filter(Boolean);
  const conflictoNrc = nrcs.length > 1;
  const motivos = [...new Set(secciones.flatMap(s => s.motivos))];
  if (conflictoNrc) motivos.unshift('Varios NRC para la misma oportunidad. Intento pendiente de revisión.');
  else if (secciones.length > 1) motivos.unshift('Falta el NRC de parte de las evaluaciones.');
  const nota = motivos.length ? null : secciones[0].nota;
  return { ...items[0], nota, motivos, secciones, nrcs, conflictoNrc, evaluaciones: items,
    consolidacion: secciones.length === 1 ? secciones[0].consolidacion : null };
}

export function consolidateGradeRecords(rows) {
  const groups = new Map();
  for (const row of rows) {
    const term = row.periodo || [row.anio, row.semestre];
    const groupKey = JSON.stringify([row.rut, term, row.codigoAsignatura || row.nombreAsignatura, row.oportunidad]);
    if (!groups.has(groupKey)) groups.set(groupKey, []);
    groups.get(groupKey).push(row);
  }
  return Array.from(groups.values(), consolidate);
}

function locality(value) {
  const s = text(value);
  if (!s || s.startsWith('#') || !/\p{L}/u.test(s) || /[/;|?]/.test(s) ||
      /^(SIN (DATO|INFORMACION)|NO (INFORMA|APLICA|DISPONIBLE)|N A|OTRA?|DESCONOCID[AO]|AMBIGU[AO])$/.test(normalizeCourseName(s))) return '';
  return s;
}

const rutHeaders = ['RUT','RUTESTUDIANTE','RUTALUMNO'];

const gradeHeaders = ['NOTA','CALIFICACION','PROMEDIO'];
const nameHeaders = ['ASIGNATURA','NOMBREASIGNATURA','NOMBRECURSO','NOMBREASIG'];
const weightHeaders = ['PESO','PONDERACION','PORCENTAJE'];
const partialFields = [rutHeaders,['PERIODO'],['NRC'],['MATERIA'],['CURSO'],nameHeaders,
  ['IDNOTA'],weightHeaders,gradeHeaders,['OPORTUNIDAD','INTENTO']];
// También reconocer el libro si solo informa domicilio actual. El puntaje usa exclusivamente las columnas de origen.
const originFields = [...originResidenceHeaders,'REGION','PERADM','COLEGIOPROCEDENCIA',
  'COMUNADERESIDENCIAACTUAL','COMUNARESIDENCIAACTUAL','COMUNADEDOMICILIOACTUAL'];
const readCell = cell => cell?.t === 'e' ? '#ERROR' : cell?.v ?? '';
const asValue = value => value;

function tableHeaders(rows, sheet, expected, read) {
  const candidates = [];
  for (let header = 0; header < rows.length; header++) {
    const row = rows[header];
    // Revisar los posibles encabezados sin normalizar la matriz completa de evaluaciones.
    if (!row?.some(cell => {
      const v = read(cell);
      return typeof v === 'string' && /^(?:\s*r\.?\s*u\.?\s*t|\s*(?:id.?nota|materia|nota|comuna|ciudad|regi[oó]n)\s*)/i.test(v);
    })) continue;
    const names = Array.from(row, cell => key(read(cell)));
    const has = aliases => aliases.some(name => names.includes(name));
    const partial = has(['IDNOTA']) || (has(['NRC','MATERIA','CURSO']) && has(weightHeaders) && has(['PERIODO','OPORTUNIDAD','INTENTO']));
    const grades = (partial && has(['NRC','CURSO','PERIODO',...gradeHeaders])) || (has(rutHeaders) && has(gradeHeaders));
    const geo = has(originFields) && (has(rutHeaders) || names.filter(n => originFields.includes(n)).length >= 2) && (!grades || expected === 'origin');
    if (geo ? expected === 'grades' : !grades || expected === 'origin') continue;
    candidates.push({ header, sheet, geo, names, partial, rows, read });
  }
  return candidates;
}

function parseSelected(candidates, filename) {
  if (!candidates.length) throw new Error('No se encontraron encabezados compatibles con la carga seleccionada.');
  if (candidates.length > 1) {
    const locations = candidates.map(c => c.sheet + ' (fila ' + (c.header + 1) + ')');
    throw new Error('Se encontraron varias tablas compatibles: ' + locations.join(', ') + '.');
  }
  const { header, sheet, geo, names, partial, rows, read } = candidates[0];
  const required = geo ? [rutHeaders] : partial ? partialFields : [rutHeaders,gradeHeaders];
  for (const aliases of required) {
    const count = names.filter(name => aliases.includes(name)).length;
    if (!count) throw new Error('Falta el campo obligatorio ' + aliases[0] + ' en ' + sheet + ', fila ' + (header + 1) + '.');
    if (count > 1) throw new Error('Más de una columna coincide con ' + aliases[0] + ' en ' + sheet + ', fila ' + (header + 1) + '.');
  }
  const columns = new Map(names.map((name,i) => [name,i]));
  const residenceColumns = names.flatMap((v,i) => originResidenceHeaders.includes(v) ? [i] : []);
  const data = [];
  for (let i = header + 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row?.some(cell => text(read(cell)))) continue;
    const get = (...aliases) => {
      for (const alias of aliases) if (columns.has(alias)) return read(row[columns.get(alias)]) ?? '';
    };
    const source = { archivo: filename, hoja: sheet, fila: i + 1 };
    const rut = normalizeRut(get(...rutHeaders));
    if (!rut || rut.startsWith('#')) throw new Error('Falta el identificador en ' + sheet + ', fila ' + (i + 1) + '.');
    if (geo) {
      const residencias = residenceColumns.map(c => read(row[c]) ?? '');
      data.push({ rut, ciudad: locality(get('CIUDADORIGEN','CIUDADDEORIGEN')), region: locality(get('REGION')), residencias, ...source });
    } else data.push(gradeRow(get, source, partial));
  }
  if (!data.length) throw new Error('El archivo no contiene registros.');
  return { type: geo ? 'origin' : 'grades', data };
}

function readWorkbook(workbook, filename, expected) {
  return parseSelected(workbook.SheetNames.flatMap(sheet =>
    tableHeaders(workbook.Sheets[sheet], sheet, expected, readCell)), filename);
}

export function parseWorkbook(bytes, filename, expected) {
  return readWorkbook(XLSX.read(bytes, { type: 'array', raw: true, dense: true }), filename, expected);
}

export async function parseFile(file, expected) {
  const ext = file.name.split('.').pop().toLowerCase();
  if (['xlsx','xls'].includes(ext)) return parseWorkbook(await file.arrayBuffer(), file.name, expected);
  if (ext === 'csv') {
    const wb = XLSX.read(await file.text(), { type: 'string', raw: true, dense: true });
    return parseSelected(tableHeaders(wb.Sheets[wb.SheetNames[0]], 'CSV', expected, readCell), file.name);
  }
  if (ext !== 'json') throw new Error('Formato de archivo no compatible.');
  const json = JSON.parse(await file.text());
  if (Array.isArray(json) && json.length && Object.keys(json[0]).some(k => key(k) === 'RUT')) {
    const headers = [...new Set(json.flatMap(Object.keys))];
    const rows = [headers, ...json.map(r => headers.map(h => r[h]))];
    return parseSelected(tableHeaders(rows, 'JSON', expected, asValue), file.name);
  }
  if (json.semestres) return { type: 'curriculum', data: json };
  if (Array.isArray(json) || Array.isArray(json.cursos)) return { type: 'criticality', data: json };
  throw new Error('Estructura JSON desconocida.');
}

export function getStudentRecords(records, rut) {
  const id = normalizeRut(rut);
  return records.filter(r => r.rut === id);
}

export function getOrigin(data, rut) {
  if (!data) return { estado: 'sin archivo' };
  const matches = getStudentRecords(data, rut);
  if (!matches.length) return { estado: 'sin cruce' };
  const first = matches[0];
  const unique = matches.every(r => key(r.ciudad) === key(first.ciudad) && key(r.region) === key(first.region));
  if (!unique || !first.ciudad || !first.region) return { estado: 'sin dato', motivo: unique ? 'Localidad o región ausente o inválida.' : 'Localidades discordantes para el identificador.' };
  return { estado: 'disponible', ciudad: first.ciudad, region: first.region };
}
