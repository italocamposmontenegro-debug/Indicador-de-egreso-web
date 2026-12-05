import { normalizeCourseName } from './mallaIndex.js';

export const formatPoints = value => value.toLocaleString('es-CL', { maximumFractionDigits: 2 });
export const formatGrade = value => Number(value).toLocaleString('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const quantity = (value, singular, plural) => value + ' ' + (value === 1 ? singular : plural);
export const termLabel = index => Math.floor(index / 2) + '-' + (index % 2 + 1);

export function summarizeTrajectory(calendarIndices, recordCount, groups, plan) {
  const terms = [...new Set(calendarIndices)].sort((a,b) => a-b);
  const first = terms[0], last = terms.at(-1);
  const elapsed = terms.length ? last-first+1 : null;
  const byCode = new Map(groups.map(g => [normalizeCourseName(g.codigo,true),g]));
  const semesters = (plan.semestres ?? []).map(s => {
    const courses = s.asignaturas ?? [];
    const evaluated = courses.map(c => byCode.get(normalizeCourseName(c.codigo,true))).filter(Boolean);
    return { semester:s.semestre, required:courses.length, evaluated:evaluated.length,
      passing:evaluated.filter(g => g.registros.some(r => r.nota >= 4)).length };
  });
  return {
    first:terms.length ? termLabel(first) : null, last:terms.length ? termLabel(last) : null,
    elapsed, activeTerms:terms.length, unplaced:calendarIndices.length !== recordCount,
    overSevenYears:elapsed !== null && elapsed > 14,
    planTerms:plan.semestres_totales ?? semesters.length,
    covered:groups.length && semesters.length ? semesters.filter(s => s.required > 0 && s.passing === s.required).length : null,
    semesters
  };
}

// El mismo párrafo alimenta la pantalla, el portapapeles y el informe exportado.
export function studentSummary({ academicIndicator, exitIndicator, trajectory, stats, malla, components }) {
  const { points, maximum } = exitIndicator;
  const { attempts } = academicIndicator;
  const lines = [];
  if (points === null) {
    lines.push('En la malla ' + malla + ', el historial disponible aún carece de asignaturas con notas utilizables para calcular el indicador de egreso.');
  } else {
    lines.push('En la malla ' + malla + ', el indicador de egreso del estudiante alcanza ' + formatPoints(points) + ' de ' + formatPoints(maximum) + ' puntos evaluables.');
    if (components.demographic.aporte === null) lines.push('El puntaje considera solo los componentes académicos disponibles.');
    else lines.push('El resultado incluye ' + formatPoints(academicIndicator.points) + ' puntos académicos y ' + components.demographic.aporte + ' por residencia de origen.');
    lines.push('El promedio de ' + quantity(attempts,'intento evaluado','intentos evaluados') + ' en ' + quantity(stats.totalCourses,'asignatura','asignaturas') + ' es ' + formatGrade(stats.averageGrade) + ' en la escala de 1 a 7.');
    if (stats.approvedCourses) lines.push('En ' + quantity(stats.approvedCourses,'asignatura','asignaturas') + ' se observa al menos un intento con promedio parcial de 4,0 o superior.');
    else lines.push('Los promedios parciales de los intentos evaluados se sitúan por debajo de 4,0.');
  }
  if (trajectory.elapsed !== null) {
    if (trajectory.first === trajectory.last) lines.push('La actividad registrada en períodos ordinarios corresponde al semestre ' + trajectory.first + '.');
    else lines.push('Entre ' + trajectory.first + ' y ' + trajectory.last + ' transcurren ' + trajectory.elapsed + ' semestres calendario del historial observado.');
  }
  if (trajectory.covered > 0) lines.push('En ' + quantity(trajectory.covered,'semestre de la malla','semestres de la malla') + ', todas las asignaturas presentan al menos un promedio parcial de 4,0 o superior.');
  return lines.join(' ');
}
