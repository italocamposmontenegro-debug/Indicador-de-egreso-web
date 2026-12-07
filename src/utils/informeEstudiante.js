import { normalizeCourseName } from './mallaIndex.js';
import { formatGrade, formatPoints, quantity } from './seguimiento.js';

export const progressStates = [
  { id: 'threshold', label: 'Con promedio de 4,0 o más', badge: '4,0 o más', color: '#13746a' },
  { id: 'below', label: 'Solo promedios bajo 4,0', badge: 'Bajo 4,0', color: '#a44f12' },
  { id: 'review', label: 'Con registros por revisar', badge: 'Por revisar', color: '#6b4798' },
  { id: 'missing', label: 'Sin nota vinculada', badge: 'Sin nota vinculada', color: '#596d84' }
];

export const actaNote = 'El avance refleja notas parciales. Confirma en tu acta qué ramos están aprobados y cuáles necesitas completar.';

const codeKey = value => normalizeCourseName(value, true);
const resultText = value => value.points === null ? 'Por calcular' :
  formatPoints(value.points) + ' de ' + formatPoints(value.maximum);

export function buildStudentReport(result, plan) {
  const grades = new Map(result.courseBreakdown.map(group => [codeKey(group.codigo), group.registros]));
  const excluded = new Set(result.excluded.filter(entry => entry.registro.enMalla).map(entry => codeKey(entry.registro.codigoMalla)));
  const counts = { threshold: 0, below: 0, review: 0, missing: 0 };
  const semesters = (plan.semestres ?? []).map(semester => ({
    number: semester.semestre,
    courses: semester.asignaturas.map(course => {
      const key = codeKey(course.codigo);
      const attempts = grades.get(key) ?? [];
      const needsReview = excluded.has(key);
      const state = attempts.some(entry => entry.nota >= 4) ? 'threshold' :
        needsReview ? 'review' : attempts.length ? 'below' : 'missing';
      counts[state]++;
      return { name: String(course.nombre).replace(/\s*\[\d+\]\s*$/, '').replace(/\s*\*+\s*$/, ''),
        code: course.codigo, state, needsReview: needsReview && state === 'threshold' };
    })
  }));
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  const pending = total - counts.threshold;
  const { history, trajectory, coverage } = result;
  const indicators = [
    { label: 'Indicador base', value: resultText(history.indicator), detail: 'Todas tus notas válidas' },
    { label: 'Indicador con malla', value: resultText(result.exitIndicator), detail: 'Ramos vinculados a tu plan' },
    { label: 'Promedio del historial', value: history.attempts ? formatGrade(history.averageGrade) + ' / 7' : 'Sin notas', detail: quantity(history.attempts, 'intento con nota', 'intentos con nota') },
    { label: 'Semestres del historial', value: trajectory.elapsed === null ? 'Sin dato' : String(trajectory.elapsed),
      detail: trajectory.first ? (trajectory.first === trajectory.last ? trajectory.first : trajectory.first + ' a ' + trajectory.last) : 'Períodos sin identificar' }
  ];
  const summary = total > 0
    ? 'Tienes ' + counts.threshold + ' de ' + total + ' ramos con al menos un promedio parcial de 4,0 o más.'
    : 'Para revisar tu avance, selecciona tu plan de estudios.';
  const whatRemains = total === 0 ? 'Verifica tu malla con Dirección de Carrera.' :
    pending > 0 ? 'Te quedan ' + pending + ' de ' + total + ' ramos sin evidencia de un promedio parcial de 4,0 o más.' :
      'Todos los ramos de tu malla tienen algún promedio parcial de 4,0 o más. Revisa las aprobaciones en tu acta.';
  const unmatchedAttempts = coverage.withoutMatch;
  const unmatchedNote = unmatchedAttempts ? 'Tu historial tiene ' + quantity(unmatchedAttempts,
    'intento con nota válida aún sin vincular a tu malla.', 'intentos con notas válidas aún sin vincular a tu malla.') : '';
  const defaultNote = counts.below > 0 || counts.review > 0
    ? 'Revisa las asignaturas marcadas con tu docente o con Dirección de Carrera.'
    : unmatchedAttempts > 0 ? 'Consulta a Dirección por los ramos del historial que figuran con otro código.' : '';
  const residency = result.components.demographic.aporte;
  return {
    plan: result.malla,
    total, pending, counts, semesters, indicators, summary, whatRemains, unmatchedAttempts, unmatchedNote, defaultNote,
    residencyNote: residency === null ? 'Residencia de origen pendiente de confirmar.' :
      'Residencia de origen incluida con ' + residency + ' puntos.',
    semesterNote: trajectory.covered === null ? 'Semestres de la malla por revisar.' :
      'En ' + trajectory.covered + ' de ' + trajectory.planTerms + ' semestres de la malla, todos los ramos tienen algún promedio de 4,0 o más.'
  };
}

export function studentReportText(report, studentRut, note) {
  const lines = [
    'Tu avance en Kinesiología', 'Malla ' + report.plan + ' · RUT ' + studentRut, '',
    'Tu situación actual', report.summary,
    ...report.indicators.map(item => item.label + ' · ' + item.value + ' (' + item.detail + ')'),
    report.semesterNote, report.residencyNote, '',
    'Lo que falta por acreditar', report.whatRemains, ...[report.unmatchedNote].filter(Boolean), actaNote
  ];
  if (note.trim()) lines.push('', 'Tu próximo paso', note.trim());
  for (const semester of report.semesters) {
    lines.push('', 'Semestre ' + semester.number);
    for (const course of semester.courses) {
      const label = progressStates.find(state => state.id === course.state).badge;
      lines.push(course.code + ' · ' + course.name + ' · ' + label + (course.needsReview ? ' / Hay otro intento por revisar' : ''));
    }
  }
  return lines.join('\n').replace(/\n{3,}/g, '\n\n');
}
