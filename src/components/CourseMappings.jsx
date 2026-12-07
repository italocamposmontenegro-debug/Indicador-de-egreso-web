import { Check, RotateCcw } from 'lucide-react';

export default function CourseMappings({ records, onChange }) {
  const review = records.filter(r => r.mapping.status !== 'sin-correspondencia');
  const unmatched = records.filter(r => r.mapping.status === 'sin-correspondencia');
  const change = (event, record, code) => {
    const item = event.currentTarget.closest('li');
    onChange(record.mapping.key, code);
    requestAnimationFrame(() => item?.focus({ preventScroll: true }));
  };
  return <div className="mapping-review">
    <div className="section-help">
      <p>El programa busca nombres parecidos, por ejemplo, cuando el Excel trae una abreviatura.</p>
      <p>Usa <strong>Confirmar</strong> cuando hayas comprobado que se trata del mismo ramo. Sus notas entrarán al cálculo de esta malla si son válidas. Puedes usar <strong>Revertir equivalencia</strong> durante la sesión.</p>
    </div>
    {!review.length && <p>Para los ramos de esta lista, revisa el plan de estudios o la tabla de equivalencias de Dirección.</p>}
    <ul className="mapping-list">{review.map(r => <li key={r.mapping.key} tabIndex={-1}>
      <div><small>En el Excel</small> <strong>{r.nombreAsignatura || 'Sin nombre de origen'}</strong> <small>{r.codigoAsignatura || 'Sin código de origen'}</small></div>
      <div className="mapping-notice" role="status">{r.mapping.status === 'confirmada' ? 'Equivalencia confirmada en la consulta' :
        r.mapping.candidates.length > 1 ? 'Varias coincidencias por nombre' : 'Nombre parecido, por confirmar'}</div>
      {r.mapping.status === 'confirmada' ?
        <div className="mapping-candidate">
          <span><strong>En la malla</strong> · {r.codigoMalla} · {r.nombreMalla} · Semestre {r.semestreCurricular}</span>
          <button type="button" className="btn btn-secondary" onClick={event => change(event, r, null)}><RotateCcw size={16} aria-hidden="true"/>Revertir equivalencia</button>
        </div> :
        r.mapping.candidates.map(({ course, reason, occupied }) => <div className="mapping-candidate" key={course.codigo}>
          <span><strong>En la malla</strong> · {course.codigo} · {course.nombre} · Semestre {course.semestre}
            <small>{occupied ? 'Esta opción está desactivada porque el código ya está vinculado a otro ramo.' : reason}</small>
          </span>
          <button type="button" className="btn mapping-action" disabled={occupied} onClick={event => change(event, r, course.codigo)}>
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
