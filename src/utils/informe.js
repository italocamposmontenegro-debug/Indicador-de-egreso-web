import { supportsManualCriticality } from './criticality.js';
import { formatPoints, studentSummary } from './seguimiento.js';

const grade = n => n.toLocaleString('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const courseName = r => [r.codigoMalla || r.codigoAsignatura || 'Sin código', r.nombreMalla || r.nombreAsignatura || 'Sin nombre'].join(' · ');
const attemptName = r => courseName(r) + ' · período ' + (r.periodo || [r.anio,r.semestre].filter(Boolean).join('-') || 'pendiente') +
  ' · oportunidad ' + (r.oportunidad ?? 'pendiente');

export function buildDraft(result) {
  const { malla, stats, history, curriculumMatches, courseBreakdown, components, excluded } = result;
  const pending = [], recommendations = [];
  const residence = components.demographic.residencia;
  const advance = [
    studentSummary(result),
    'Asignaturas con notas incluidas en el indicador con malla: ' + stats.totalCourses + ' de ' + stats.totalPlan + '.'
  ];
  const courses = new Map(courseBreakdown.map(g => [g.codigo, {
    label: g.codigo + ' · ' + g.asignatura, criticality: g.criticidad, included: true
  }]));
  for (const { registro: r, motivo, criticidad } of excluded) {
    const attempt = attemptName(r);
    const nrc = r.nrcs?.length ? ' · NRC ' + r.nrcs.join(', ') : '';
    pending.push(attempt + nrc + '. ' + motivo);
    if (r.conflictoNrc) recommendations.push('Contrastar el acta del mismo ramo y período con las secciones de ' + attempt + nrc + ' antes de asignar el resultado del intento.');
    if (!r.enMalla) recommendations.push('Comprobar el código o una equivalencia autorizada para ' + attempt + ' en la malla ' + malla + '.');
    else if (!r.conflictoNrc) recommendations.push('Revisar las filas de origen de ' + attempt + '. Motivo: ' + motivo);
    if (criticidad && !courses.has(r.codigoMalla)) courses.set(r.codigoMalla, { label: courseName(r), criticality: criticidad, included: false });
  }
  const manual = supportsManualCriticality(malla);
  const historical = malla === '2015';
  const critical = components.criticality.weight === 0 ? [components.criticality.description] : [];
  if (components.criticality.withoutEvidence) critical.push('Sin notas evaluables en asignaturas del catálogo 2015. Los 10 puntos de criticidad quedan fuera del máximo evaluable.');
  const ranked = [...courses.values()].filter(c => {
    if (manual) return c.criticality.manual;
    return !historical || Number.isFinite(c.criticality.puntaje);
  }).sort((a,b) =>
    (b.criticality.puntaje ?? 0) - (a.criticality.puntaje ?? 0));
  for (const c of ranked) {
    const crit = c.criticality;
    if (Number.isFinite(crit.puntaje)) {
      critical.push(c.label + ' · ' + crit.puntaje + '/5 · ' + crit.fuente + (c.included ? '.' : '. Actividad en revisión.'));
    } else {
      pending.push(c.label + ' · criticidad ' + crit.estado + ' en malla ' + malla + '. ' + crit.fuente);
      recommendations.push('Solicitar a Dirección la criticidad validada de ' + c.label + ' para la malla ' + malla + '.');
    }
  }
  for (const r of components.performance.incluidos) {
    if (r.nota < 4) recommendations.push('Revisar con el estudiante las evaluaciones de ' + attemptName(r) + ', con promedio parcial ' + grade(r.nota) + ', y acordar apoyo según el cierre del ramo.');
  }
  for (const { registro, motivo } of components.permanence.excluidos) {
    if (!motivo.startsWith('Período especial')) continue;
    pending.push(attemptName(registro) + '. ' + motivo);
    recommendations.push('Confirmar la ubicación en el calendario académico de ' + attemptName(registro) + ' antes de interpretar la permanencia.');
  }
  if (residence.dentro === null) {
    pending.push('Residencia de origen pendiente. ' + residence.motivo);
    recommendations.push('Confirmar la comuna de residencia de origen para completar el componente territorial.');
  }
  const incomplete = Object.values(components).filter(c => c.weight > 0 && c.aporte === null && !c.withoutEvidence);
  if (incomplete.length) pending.push('Componentes pendientes: ' + incomplete.map(c => c.label).join(', ') + '.');
  if (!recommendations.length && components.performance.incluidos.length) {
    const recorded = components.performance.incluidos;
    const latest = recorded.reduce((a,b) => String(a.periodo || a.anio).localeCompare(String(b.periodo || b.anio)) > 0 ? a : b);
    recommendations.push('Contrastar el promedio parcial de ' + attemptName(latest) + ' (' + grade(latest.nota) + ') con el acta de cierre para actualizar el informe de avance.');
  }
  const historyLines = Object.values(history.components).map(item =>
    item.label + '. ' + (item.aporte === null ? 'Sin datos.' : formatPoints(item.aporte) + ' de ' + formatPoints(item.weight * 100) + ' puntos.'));
  const matches = curriculumMatches.filter(r => r.mapping.status !== 'sin-correspondencia').map(r => {
    const original = [r.codigoAsignatura, r.nombreAsignatura].filter(Boolean).join(' · ');
    if (r.mapping.status === 'confirmada') return original + '. Equivale a ' + r.codigoMalla + ' · ' + r.nombreMalla + '. Equivalencia confirmada en la consulta.';
    return original + '. Coincidencias por nombre pendientes de confirmar. ' +
      r.mapping.candidates.map(({course}) => course.codigo + ' · ' + course.nombre).join(' / ') + '.';
  });
  return { sections: [
    { title: 'Resumen para el informe', lines: advance },
    { title: manual ? 'Criticidad seleccionada para las asignaturas observadas' : 'Criticidad confirmada de las asignaturas observadas', lines: critical.length ? critical : ['Sin asignaturas observadas con criticidad confirmada para esta malla.'] },
    { title: 'Datos pendientes', lines: pending.length ? pending : ['Sin datos pendientes de revisión para esta consulta.'] },
    { title: 'Componentes del indicador base', lines: historyLines },
    ...(matches.length ? [{ title: 'Correspondencias por nombre', lines: matches }] : [])
  ], recommendations };
}
