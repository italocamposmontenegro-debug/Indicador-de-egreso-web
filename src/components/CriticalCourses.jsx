import { useRef, useState } from 'react';
import { Pencil, Plus, X } from 'lucide-react';
import { criticalityLevels, supportsManualCriticality } from '../utils/criticality';
import { formatPoints } from '../utils/seguimiento';

export default function CriticalCourses({ plan, index, groups, metric, onChange }) {
  const [code, setCode] = useState('');
  const [level, setLevel] = useState('');
  const [status, setStatus] = useState('');
  const courseSelect = useRef(null);
  const manual = supportsManualCriticality(plan.id);
  const observed = new Set(groups.map(group => group.codigo));
  const courses = plan.semestres.flatMap(semester => semester.asignaturas);
  const listed = courses.filter(course => {
    const entry = index.get(course.codigo);
    return Number.isFinite(entry?.puntaje) && (!manual || entry.manual);
  });
  const editing = index.get(code)?.manual === true;
  const withoutLevel = manual ? [] : groups.filter(group => !Number.isFinite(group.criticidad.puntaje));

  const choose = next => {
    setCode(next);
    const entry = index.get(next);
    setLevel(entry?.manual ? String(entry.puntaje) : '');
  };

  const save = event => {
    event.preventDefault();
    if (!code || !level) return;
    onChange(code, Number(level));
    setStatus((editing ? 'Nivel actualizado para ' : 'Asignatura añadida ') + code + '.');
    choose('');
    courseSelect.current?.focus();
  };

  const remove = course => {
    onChange(course.codigo, null);
    if (code === course.codigo) choose('');
    setStatus(course.codigo + ' se quitó de la selección.');
    courseSelect.current?.focus();
  };

  return <div className="critical-courses">
    <p>{manual
      ? 'Selecciona una asignatura de esta malla y el nivel que defina Dirección. La selección se aplica a las consultas de esta malla durante la sesión.'
      : 'El catálogo predeterminado de la malla 2015 ya está incorporado al indicador. El aporte se calcula con los ramos del catálogo que tienen notas evaluables para este estudiante.'}</p>
    {manual && <form className="critical-form" onSubmit={save}>
      <div><label htmlFor="critical-course">Asignatura</label>
        <select id="critical-course" ref={courseSelect} value={code} onChange={event => choose(event.target.value)} required>
          <option value="">Selecciona una asignatura</option>
          {plan.semestres.map(semester => <optgroup label={'Semestre ' + semester.semestre} key={semester.semestre}>
            {semester.asignaturas.map(course => <option value={course.codigo} key={course.codigo}>{course.codigo} · {course.nombre}</option>)}
          </optgroup>)}
        </select>
      </div>
      <div><label htmlFor="critical-level">Nivel de criticidad</label>
        <select id="critical-level" value={level} onChange={event => setLevel(event.target.value)} required>
          <option value="">Selecciona un nivel</option>
          {criticalityLevels.map((label, i) => <option key={label} value={i + 1}>{label} · {i + 1}/5</option>)}
        </select>
      </div>
      <button className="btn critical-action" type="submit" disabled={!code || !level}>
        {editing ? <Pencil size={16} aria-hidden="true"/> : <Plus size={16} aria-hidden="true"/>}
        {editing ? 'Guardar nivel' : 'Agregar asignatura'}
      </button>
    </form>}
    {manual && <p className="critical-status" role="status">{status}</p>}
    <p className="critical-score"><strong>Aporte de criticidad</strong> · {metric.weight === 0 ? 'Sin ponderación en esta consulta' :
      metric.withoutEvidence ? 'Sin ramos catalogados con notas evaluables' : formatPoints(metric.aporte) + ' de 10 puntos'}</p>
    {manual && metric.weight === 0 && <p>{listed.length
      ? 'Las asignaturas seleccionadas aún no tienen notas evaluables para este estudiante.'
      : 'Selecciona una asignatura con notas evaluables para incorporar su nivel.'}</p>}
    {withoutLevel.length > 0 && <details className="secondary-details critical-audit">
      <summary>Asignaturas con notas fuera del cálculo de criticidad ({withoutLevel.length})</summary>
      <ul>{withoutLevel.map(group => <li key={group.codigo}>{group.codigo} · {group.asignatura}</li>)}</ul>
    </details>}
    {listed.length ? <ul className="critical-list">{listed.map(course => {
      const entry = index.get(course.codigo);
      return <li key={course.codigo}>
        <div><strong>{course.nombre}</strong><small>{course.codigo} · {entry.puntaje}/5 · {entry.fuente}</small></div>
        <small>{observed.has(course.codigo) ? 'Con notas evaluables' : 'Sin notas evaluables'}</small>
        {manual && <>
          <div className="critical-row-actions">
            <button className="btn critical-secondary" type="button" aria-label={'Editar ' + course.codigo} onClick={() => { choose(course.codigo); courseSelect.current?.focus(); }}><Pencil size={15} aria-hidden="true"/>Editar</button>
            <button className="btn critical-secondary" type="button" aria-label={'Quitar ' + course.codigo} onClick={() => remove(course)}><X size={15} aria-hidden="true"/>Quitar</button>
          </div></>}
      </li>;
    })}</ul> : <p>Aún no hay asignaturas seleccionadas para esta malla.</p>}
  </div>;
}
