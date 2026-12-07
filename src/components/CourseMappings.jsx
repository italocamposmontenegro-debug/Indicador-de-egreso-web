import { Check, RotateCcw } from 'lucide-react';

export default function CourseMappings({ records, onChange }) {
  const review = records.filter(r => r.mapping.status !== 'sin-correspondencia');
  const unmatched = records.filter(r => r.mapping.status === 'sin-correspondencia');
  return <div className="mapping-review">
    <p>Verifica la equivalencia antes de confirmar. La confirmación se aplica a esta consulta y malla durante la sesión.</p>
    {!review.length && <p>El historial carece de coincidencias cercanas por nombre en esta malla.</p>}
    <ul className="mapping-list">{review.map(r => <li key={r.mapping.key}>
      <div><strong>{r.nombreAsignatura || 'Sin nombre de origen'}</strong> <small>{r.codigoAsignatura || 'Sin código de origen'}</small></div>
      <div className="mapping-notice">{r.mapping.status === 'confirmada' ? 'Equivalencia confirmada en la consulta' :
        r.mapping.candidates.length > 1 ? 'Varias coincidencias por nombre' : 'Coincidencia por nombre por confirmar'}</div>
      {r.mapping.status === 'confirmada' ?
        <div className="mapping-candidate">
          <span>{r.codigoMalla} · {r.nombreMalla} · Semestre {r.semestreCurricular}</span>
          <button type="button" className="btn btn-secondary" onClick={() => onChange(r.mapping.key, null)}><RotateCcw size={16} aria-hidden="true"/>Revertir equivalencia</button>
        </div> :
        r.mapping.candidates.map(({ course, reason, occupied }) => <div className="mapping-candidate" key={course.codigo}>
          <span><strong>{course.codigo}</strong> · {course.nombre} · Semestre {course.semestre}
            <small>{occupied ? 'El código ya corresponde a otra asignatura del historial.' : reason}</small>
          </span>
          <button type="button" className="btn mapping-action" disabled={occupied} onClick={() => onChange(r.mapping.key, course.codigo)}>
            <Check size={16} aria-hidden="true"/>Confirmar {course.codigo}
          </button>
        </div>)}
    </li>)}</ul>
    {unmatched.length > 0 && <details className="secondary-details">
      <summary>Asignaturas sin coincidencia cercana ({unmatched.length})</summary>
      <ul className="mapping-unmatched">{unmatched.map(r => <li key={r.mapping.key}>{r.codigoAsignatura || 'Sin código'} · {r.nombreAsignatura || 'Sin nombre'}</li>)}</ul>
    </details>}
  </div>;
}
