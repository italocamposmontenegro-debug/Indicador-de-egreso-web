import { criticalityIndex, missingCriticality, supportsManualCriticality } from './criticality.js';

import { summarizeTrajectory, termLabel } from './seguimiento.js';

const courseKey = r => r.codigoMalla || r.codigoAsignatura;
const inPlan = r => [true, 1, '1', 'true', 'sí', 'si', 'yes'].includes(r.enMalla);
const dateKnown = r => Number.isInteger(r.anio) && r.anio >= 2000 && r.anio <= 2100 && [1, 2].includes(r.semestre);
const termIndex = r => r.anio * 2 + r.semestre - 1;
const clamp = value => Math.max(0, Math.min(1, value));
const number = x => Number(x.toFixed(5)).toLocaleString('es-CL', { maximumFractionDigits: 5 });

const validGrade = r => r.nota > 0 && r.nota <= 7 && !r.motivos?.length;

function exclusion(r) {
  const reasons = [...(r.motivos ?? [])];
  if (!inPlan(r)) reasons.push(r.motivoMapeo || 'Sin mapeo curricular.');
  if (inPlan(r) && !validGrade(r) && !reasons.length) reasons.push('Falta nota válida.');
  return reasons.join(' ');
}

function groupCourses(records, index) {
  const groups = new Map();
  for (const r of records) {
    const code = courseKey(r);
    if (!groups.has(code)) groups.set(code, { codigo: code, asignatura: r.nombreMalla || r.nombreAsignatura,
      semestre: r.semestreCurricular, curso: r.cursoPlan, registros: [], criticidad: index.get(code) ?? missingCriticality });
    groups.get(code).registros.push(r);
  }
  return [...groups.values()];
}

function component(label, weight, description, value, operation, incluidos, excluidos) {
  const weightedValue = value === null ? null : value * weight;
  return { label, weight, description, value, weightedValue, aporte: weightedValue === null ? null : weightedValue * 100,
    operation, incluidos, excluidos };
}

function academicComponents(records, excluded, distinctCourses, academicScale = 1) {
  const count = records.length;
  const hit = records.filter(r => r.nota >= 4);
  const sum = records.reduce((s,r) => s + r.nota, 0);
  const mean = count ? sum / count : null;
  const extra = count - distinctCourses;
  const components = {};
  components.approvalRate = component('Aprobación estimada con notas parciales', 0.25 * academicScale,
    'Intentos con promedio parcial redondeado ≥ 4,0 / intentos incluidos',
    count ? hit.length / count : null, hit.length + ' / ' + count, records, excluded);
  components.performance = component('Rendimiento académico', 0.20 * academicScale, 'Media de los promedios parciales por intento / 7',
    count ? mean / 7 : null, '(' + number(sum) + ' / ' + count + ') / 7', records, excluded);

  const dated = records.filter(dateKnown);
  const undated = records.filter(r => !dateKnown(r)).map(registro => ({ registro, motivo: 'Período especial o sin semestre ordinario identificable.' }));
  const indices = dated.map(termIndex);
  const first = indices.length ? Math.min(...indices) : null;
  const last = indices.length ? Math.max(...indices) : null;
  const years = dated.length ? (last - first + 1) / 2 : null;
  const delay = years === null ? null : Math.max(0, years - 5);
  components.permanence = component('Permanencia', 0.20 * academicScale,
    'Años = semestres entre el primero y el último, ambos incluidos / 2. Retraso = máx(0, años − 5). Valor = 1 − retraso / 5, limitado a [0, 1].',
    years === null || undated.length ? null : clamp(1 - delay / 5),
    dated.length ? termLabel(first) + ' a ' + termLabel(last) + ' · ' + (last-first+1) + ' semestres · ' + number(years) + ' años · ' + number(delay) + ' de retraso.'
      + (undated.length ? ' Falta ubicar períodos en el intervalo.' : '') : 'Faltan períodos ordinarios.',
    dated, [...excluded, ...undated]);
  components.repetition = component('Repetición de ramos', 0.10 * academicScale, '1 − Σ(intentos por código − 1) / intentos incluidos',
    count ? clamp(1 - extra / count) : null, '1 − ' + extra + ' / ' + count, records, excluded);
  return { components, count, hit, sum, mean };
}

function historyIndicator(studentRecords, coverage, residence) {
  const records = studentRecords.filter(validGrade);
  const excluded = studentRecords.filter(record => !validGrade(record)).map(registro => ({
    registro, motivo: registro.motivos?.join(' ') || 'Falta nota válida.'
  }));
  const originKey = r => r.codigoAsignatura || r.nombreAsignatura || r;
  const totalCourses = new Set(records.map(originKey)).size;
  const { components, count, mean } = academicComponents(records, excluded, totalCourses);
  const academicPoints = count ? Object.values(components).reduce((total,c) => total + (c.aporte ?? 0), 0) : null;
  components.demographic = residence;
  const scored = Object.values(components).filter(c => Number.isFinite(c.aporte));
  const indicator = {
    points: count ? academicPoints + (residence.aporte ?? 0) : null,
    maximum: count ? Math.round(scored.reduce((total,c) => total + c.weight * 100, 0)) : 0
  };
  return { indicator, academicPoints, attempts: coverage.withGrade, totalCourses,
    averageGrade: mean === null ? '—' : mean.toFixed(2), components };
}

// Usar los aportes de las mismas fichas que se muestran. Un dato faltante nunca vale cero.
export function reconcileComponents(components, completeScope = true) {
  const entries = Object.values(components);
  const items = entries.filter(c => c.weight !== 0);
  const known = items.filter(c => Number.isFinite(c.aporte));
  const subtotal = known.reduce((s,c) => s + c.aporte, 0);
  return { subtotal, totalScore: completeScope && entries.length === 7 && items.length > 0 && known.length === items.length ? subtotal : null };
}

export function evaluatePlanRecords(studentRecords) {
  const records = [], excluded = [];
  let withGrade = 0, withoutMatch = 0;
  for (const registro of studentRecords) {
    if (validGrade(registro)) {
      withGrade++;
      if (!inPlan(registro)) withoutMatch++;
    }
    const motivo = exclusion(registro);
    if (motivo) excluded.push({ registro, motivo });
    else records.push(registro);
  }
  const coverage = { total: studentRecords.length, included: records.length, withGrade, withoutMatch };
  return { records, excluded, coverage };
}

export function calculateExitIndicatorWithAudit(studentRecords = [], criticality, plan = {}, demographic = {}) {
  const index = criticality instanceof Map ? criticality : criticalityIndex(criticality, !plan.id || plan.id === '2015');
  const { records, excluded: exclusions, coverage } = evaluatePlanRecords(studentRecords);
  const excluded = exclusions.map(entry => ({
    ...entry,
    criticidad: inPlan(entry.registro) ? index.get(courseKey(entry.registro)) ?? missingCriticality : null
  }));
  const groups = groupCourses(records, index);
  const manualCriticality = supportsManualCriticality(plan.id);
  const historicalCatalog = String(plan.id) === '2015';
  const selectedCourses = manualCriticality ? groups.filter(g => g.criticidad.manual) : [];
  const criticalityApplies = !manualCriticality || selectedCourses.length > 0;
  // Los cinco pesos académicos restantes conservan sus proporciones. Residencia siempre vale 5.
  const academicScale = criticalityApplies ? 1 : 95 / 85;
  const { components, count, hit, sum, mean } = academicComponents(records, excluded, groups.length, academicScale);

  const confirmed = manualCriticality ? selectedCourses : groups.filter(g => Number.isFinite(g.criticidad.puntaje));
  const pending = manualCriticality ? groups.filter(g => !g.criticidad.manual) : groups.filter(g => !Number.isFinite(g.criticidad.puntaje));
  const critSum = confirmed.reduce((s,g) => s + g.criticidad.puntaje, 0);
  const cataloguedOnly = manualCriticality || historicalCatalog;
  const critMax = 5 * (cataloguedOnly ? confirmed.length : groups.length);
  const critDescription = manualCriticality
    ? 'Suma de niveles de las asignaturas seleccionadas con notas evaluables ÷ (5 × número de esas asignaturas). Cada código se cuenta una vez.'
    : historicalCatalog
      ? 'Suma de niveles de las asignaturas catalogadas con notas evaluables ÷ (5 × número de esas asignaturas). Cada código se cuenta una vez.'
      : 'Σ(puntajes de ramos únicos) / (5 × ramos únicos). Una mayor criticidad aumenta el puntaje favorable.';
  components.criticality = criticalityApplies ? component('Criticidad de asignaturas', 0.10, critDescription,
    critMax && (cataloguedOnly || !pending.length) ? critSum / critMax : null,
    critSum + ' puntos registrados · ' + confirmed.length + ' de ' + groups.length + ' ramos evaluables · máximo ' + critMax,
    confirmed.flatMap(g => g.registros), [...excluded, ...pending.flatMap(g => g.registros.map(registro => ({
      registro, motivo: manualCriticality ? 'Asignatura sin selección manual para esta malla.' : g.criticidad.fuente
    })))]) :
    component('Criticidad de asignaturas', 0, 'Sin asignaturas seleccionadas con notas evaluables en esta consulta.', null,
      'Los cinco componentes académicos aplicables se ponderan en proporción a sus pesos originales (95/85).', [], []);
  components.criticality.withoutEvidence = historicalCatalog && confirmed.length === 0;
  const lastSemester = groups.length ? Math.max(...groups.map(g => Number(g.semestre))) : null;
  const maxSemester = plan.semestres_totales ?? Math.max(0, ...(plan.semestres ?? []).map(s => s.semestre));
  components.relevance = component('Avance curricular observado', 0.10 * academicScale, 'Mayor semestre curricular con actividad registrada / semestres del plan',
    lastSemester && maxSemester ? Math.min(lastSemester / maxSemester, 1) : null,
    (lastSemester || '—') + ' / ' + (maxSemester || '—'), records, excluded);
  const residence = typeof demographic?.dentro === 'boolean' ? demographic : {
    dentro:null, estado:demographic?.estado ?? 'sin dato', fuente:demographic?.fuente ?? 'Sin archivo',
    motivo:demographic?.motivo ?? 'Falta una residencia de origen válida.', registros:demographic?.registros ?? []
  };
  const residenceValue = residence.dentro === null ? null : Number(residence.dentro);
  components.demographic = component('Residencia de origen en el Gran Valparaíso', 0.05,
    'Regla institucional del indicador. Dentro del área aporta 5 puntos y fuera aporta 0. La probabilidad individual de titulación no ha sido validada.',
    residenceValue, residenceValue === null ? residence.motivo :
      (residence.dentro ? 'Dentro' : 'Fuera') + ' · ' + residenceValue + ' × 0,05 × 100 = ' + (residenceValue * 5) + ' puntos.',
    [], []);
  components.demographic.residencia = residence;
  const academic = Object.entries(components).filter(([id]) => id !== 'demographic');
  const subtotalAcademico = academic.reduce((sum,[,c]) => sum + (c.aporte ?? 0), 0);
  const nrcConflict = excluded.some(({registro}) => registro.enMalla && registro.conflictoNrc);
  const afectadosNrc = nrcConflict ? academic.filter(([,c]) => c.weight > 0).map(([,c]) => c.label) : [];
  for (const [,c] of academic) c.alcanceParcial = nrcConflict;
  const { totalScore, subtotal } = reconcileComponents(components, !excluded.length);
  const level = totalScore === null ? 'No comparable' : totalScore >= 80 ? 'Alto' : totalScore >= 60 ? 'Medio' : 'Bajo';
  const totalPlan = (plan.semestres ?? []).reduce((s,t) => s + t.asignaturas.length, 0);
  const stats = { totalCourses: groups.length, approvedCourses: new Set(hit.map(courseKey)).size,
    averageGrade: mean === null ? '—' : mean.toFixed(2), currentSemester: lastSemester,
    coveragePct: totalPlan ? groups.length * 100 / totalPlan : 0, totalPlan };
  const scored = academic.filter(([,c]) => Number.isFinite(c.aporte));
  const academicIndicator = { points:scored.length ? subtotalAcademico : null,
    maximum:Number(scored.reduce((s,[,c]) => s + c.weight * 100, 0).toFixed(10)), attempts:count, gradeSum:sum };
  const exitIndicator = {
    points: academicIndicator.points === null ? null : subtotal,
    maximum: academicIndicator.points === null ? 0 : academicIndicator.maximum + (residenceValue === null ? 0 : 5)
  };
  const history = historyIndicator(studentRecords, coverage, components.demographic);
  const curriculumMatches = [...new Map(studentRecords
    .filter(record => record.mapping && record.mapping.status !== 'codigo')
    .map(record => [record.mapping.key, record])).values()];
  const trajectory = summarizeTrajectory(studentRecords.filter(dateKnown).map(termIndex), studentRecords.length, groups, plan);
  return { components, totalScore, subtotal, subtotalAcademico, academicIndicator, exitIndicator, trajectory, afectadosNrc, level, malla: plan.id, stats, coverage, history, curriculumMatches, excluded, courseBreakdown: groups,
    audit: { approvalRate: { rate: components.approvalRate.value }, repetition: { value: components.repetition.value } } };
}

export const calculateExitIndicator = calculateExitIndicatorWithAudit;

// Entradas del módulo usadas por el verificador histórico.
const individual = (records, name, crit, plan) => calculateExitIndicatorWithAudit(records, crit, plan).components[name].value;
export const calculateApprovalRate = r => individual(r, 'approvalRate');
export const calculatePerformance = r => individual(r, 'performance');
export const calculatePermanence = r => individual(r, 'permanence');
export const calculateRepetition = r => individual(r, 'repetition');
export const calculateCriticality = (r,c) => individual(r, 'criticality', c);
export const calculateRelevance = (r,p) => individual(r, 'relevance', undefined, p);
