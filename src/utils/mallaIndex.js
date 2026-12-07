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

const connectors = new Set(['A','AL','DE','DEL','EL','EN','LA','LAS','LOS','PARA','POR','Y']);
const nameTokens = name => normalizeCourseName(String(name ?? '').replace(/\[\d+\]/g, '')).split(' ')
  .filter(word => word && !connectors.has(word));
const ordinal = /^(?:\d+|I|II|III|IV|V|VI|VII|VIII|IX|X)$/;

function oneDifferentLetter(a, b) {
  return a.length >= 7 && a.length === b.length && [...a].filter((letter, i) => letter !== b[i]).length === 1;
}

function compareNames(source, official) {
  if (!source.length || source.length > official.length) return 0;
  if (source.filter(word => ordinal.test(word)).join(' ') !== official.filter(word => ordinal.test(word)).join(' ')) return 0;
  if (source.join(' ') === official.join(' ') && source.join('').length >= 9) return 3;

  const identical = source.filter((word, i) => word === official[i]).length;
  const abbreviationsMatch = source.every((word, i) => word === official[i] ||
    (word.length >= 4 && official[i].startsWith(word)));
  if (abbreviationsMatch && source.join('').length >= 15 && (identical > 0 || source.length >= 3)) {
    return source.length === official.length ? 2 : 1;
  }
  if (source.length === official.length && identical === source.length - 1 &&
    source.every((word, i) => word === official[i] || oneDifferentLetter(word, official[i]))) return 2;
  return 0;
}

const labels = ['', 'Nombre parcial', 'Abreviación o escritura cercana', 'Mismo nombre'];

function suggestCourses(name, officialNames) {
  const source = nameTokens(name);
  const ranked = officialNames.map(({course, tokens}) => ({ course, rank: compareNames(source, tokens) }));
  const strongest = Math.max(0, ...ranked.map(candidate => candidate.rank));
  return strongest ? ranked.filter(candidate => candidate.rank === strongest)
    .map(({course, rank}) => ({ course, reason: labels[rank] })) : [];
}

export function enrichGradesWithTraza(records, plan, confirmations = new Map()) {
  const index = buildMallaIndex(plan);
  const officialNames = index.allCourses
    .filter(course => index.byCode.get(normalizeCourseName(course.codigo, true)) === course)
    .map(course => ({ course, tokens: nameTokens(course.nombre) }));
  const codesByOrigin = new Map();
  const occupied = new Set();
  for (const record of records) {
    const code = normalizeCourseName(record.codigoAsignatura, true);
    const key = JSON.stringify([code, normalizeCourseName(record.nombreAsignatura)]);
    const direct = matchAsignaturaToMalla(record, index);
    if (direct) occupied.add(direct.codigo);
    if (!codesByOrigin.has(key)) {
      codesByOrigin.set(key, { code, direct, candidates: direct ? [] : suggestCourses(record.nombreAsignatura, officialNames) });
    }
  }
  const requested = new Map();
  for (const [key, entry] of codesByOrigin) {
    const choice = confirmations.get(key);
    if (!occupied.has(choice) && entry.candidates.some(candidate => candidate.course.codigo === choice)) {
      const keys = requested.get(choice) ?? [];
      keys.push(key);
      requested.set(choice, keys);
    }
  }
  return records.map(record => {
    const key = JSON.stringify([normalizeCourseName(record.codigoAsignatura, true), normalizeCourseName(record.nombreAsignatura)]);
    const { code, direct, candidates } = codesByOrigin.get(key);
    const choice = confirmations.get(key);
    const confirmed = requested.get(choice)?.length === 1 && requested.get(choice)[0] === key;
    const course = direct ?? (confirmed ? index.byCode.get(normalizeCourseName(choice, true)) : null);
    const status = direct ? 'codigo' : confirmed ? 'confirmada' : candidates.length ? 'sugerida' : 'sin-correspondencia';
    let motivoMapeo = '';
    if (!course) {
      if (candidates.length) motivoMapeo = 'Coincidencia por nombre pendiente de confirmar.';
      else if (!code) motivoMapeo = 'Falta el código de asignatura. El nombre solo no identifica la malla.';
      else motivoMapeo = index.byCode.has(code) ? 'Código ambiguo dentro del plan.' :
        'Código fuera del plan seleccionado y sin equivalencia aprobada para el cálculo.';
    }
    return { ...record, enMalla: Boolean(course), codigoMalla: course?.codigo,
      nombreMalla: course?.nombre, semestreCurricular: course?.semestre, cursoPlan: course, motivoMapeo,
      mapping: { key, status, candidates: candidates.map(candidate => ({ ...candidate,
        occupied: occupied.has(candidate.course.codigo) || Boolean(requested.get(candidate.course.codigo)?.some(origin => origin !== key))
      })) }
    };
  });
}
