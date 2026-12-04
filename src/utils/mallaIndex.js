export function normalizeCourseName(value, compact = false) {
  const text = String(value ?? '').trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
  return compact ? text.replaceAll(' ', '') : text;
}

export function buildMallaIndex(plan) {
  const byCode = new Map();
  const allCourses = [];
  for (const semester of plan?.semestres ?? []) {
    for (const course of semester.asignaturas ?? []) {
      if (!course.codigo) continue;
      const info = { ...course, semestre: semester.semestre };
      const code = normalizeCourseName(course.codigo, true);
      allCourses.push(info);
      byCode.set(code, byCode.has(code) ? null : info);
    }
  }
  return { byCode, allCourses };
}

export function matchAsignaturaToMalla(record, index) {
  return index.byCode.get(normalizeCourseName(record.codigoAsignatura, true)) ?? null;
}

export function enrichGradesWithTraza(records, plan) {
  const index = buildMallaIndex(plan);
  return records.map(record => {
    const code = normalizeCourseName(record.codigoAsignatura, true);
    const course = matchAsignaturaToMalla(record, index);
    let motivoMapeo = '';
    if (!code) motivoMapeo = 'Falta el código de asignatura. El nombre solo no identifica la malla.';
    else if (!course) motivoMapeo = index.byCode.has(code)
      ? 'Código ambiguo dentro del plan.'
      : 'Código fuera del plan seleccionado y sin equivalencia aprobada para el cálculo.';
    return { ...record, enMalla: Boolean(course), codigoMalla: course?.codigo,
      nombreMalla: course?.nombre, semestreCurricular: course?.semestre, cursoPlan: course, motivoMapeo };
  });
}
