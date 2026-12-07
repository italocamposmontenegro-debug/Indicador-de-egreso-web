import { useRef, useState } from 'react';
import { BookOpen, CalendarDays, Check, ClipboardList, Copy, GraduationCap, Info, MapPin } from 'lucide-react';
import { emptyIndicatorStatus, formatGrade, formatPoints, quantity, studentSummary } from '../utils/seguimiento';

function ReportParagraph({ text }) {
  const paragraph = useRef(null);
  const [message, setMessage] = useState('');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setMessage('Resumen copiado.');
    } catch {
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(paragraph.current);
      selection.removeAllRanges();
      selection.addRange(range);
      setMessage('Texto seleccionado. Usa la opción Copiar de tu dispositivo.');
    }
  };
  return <div className="report-paragraph">
    <h3><ClipboardList size={19} aria-hidden="true"/>Resumen para el informe</h3>
    <p ref={paragraph} className="report-prose">{text}</p>
    <p className="report-copy-help" id="report-copy-help">Copia este párrafo para pegarlo en el informe del estudiante.</p>
    <div className="copy-tools"><button type="button" onClick={copy} aria-describedby="report-copy-help"><Copy size={15} aria-hidden="true"/>Copiar resumen</button>
      <span role="status">{message}</span></div>
  </div>;
}

export default function ResultsSummary({ result, onReview }) {
  const { academicIndicator, trajectory, stats, excluded, components } = result;
  const { history, exitIndicator, coverage, curriculumMatches } = result;
  const { points, maximum } = history.indicator;
  const candidates = curriculumMatches.filter(r => r.mapping.status === 'sugerida').length;
  const { attempts, gradeSum } = academicIndicator;
  const territory = components.demographic;
  const missing = Object.entries(components).filter(([id, item]) => id !== 'demographic' && item.weight > 0 && item.aporte === null && !item.withoutEvidence);
  const paragraph = studentSummary(result);
  return <section className="student-indicator" aria-labelledby="titulo-indicador">
    <div className="indicator-lead">
      <div className="individual-score">
        <h3 id="titulo-indicador"><GraduationCap size={23} aria-hidden="true"/>Indicador base del historial</h3>
        {points === null ? <strong className="score-empty">{emptyIndicatorStatus(result.coverage)}</strong> :
          <><div className="score-number" aria-live="polite" aria-atomic="true"><strong>{formatPoints(points)}</strong><span> de {formatPoints(maximum)}</span></div>
            <p>{territory.aporte === null ? 'puntos académicos evaluables' : 'puntos evaluables con residencia de origen'}</p></>}
        <p className="score-help">Usa todas las notas válidas del historial, sea cual sea la malla seleccionada.</p>
        <button className="score-residence" type="button" onClick={() => onReview('residence')}><MapPin size={16} aria-hidden="true"/>
          {territory.aporte === null ? 'Indicar residencia de origen' : 'Cambiar residencia de origen'}</button>
      </div>
      <ReportParagraph key={paragraph} text={paragraph}/>
    </div>
    {points === null && excluded.length > 0 && <div className="result-diagnosis">
      <p>{result.coverage.withoutMatch > 0
        ? 'Para calcular el indicador, selecciona la malla que corresponde al estudiante o usa un plan adicional con los códigos oficiales.'
        : 'Revisa las notas, ponderaciones o secciones observadas en el archivo de origen.'}</p>
      <button className="btn btn-secondary" type="button" onClick={() => onReview('audit')}>Ver por qué faltan notas o registros</button>
    </div>}
    {points !== null && <div className="result-diagnosis curriculum-line">
      <p><strong>Indicador con malla {result.malla}</strong> · {exitIndicator.points === null ? 'Por confirmar correspondencias' :
        formatPoints(exitIndicator.points) + ' de ' + formatPoints(exitIndicator.maximum) + ' puntos'}<br/>
        <span className="curriculum-help">Muestra el resultado de los ramos vinculados al plan elegido. Incluye {coverage.included} de {quantity(coverage.withGrade, 'intento', 'intentos')} con nota válida.</span></p>
      {curriculumMatches.length > 0 && <button className="btn mapping-action" type="button" onClick={() => onReview('course-matches')}>
        {candidates > 0 ? 'Revisar coincidencias por nombre (' + candidates + ')' : 'Ver correspondencias'}
      </button>}
    </div>}
    <dl className="trajectory-facts">
      <div><dt><ClipboardList size={17} aria-hidden="true"/>Promedio del historial</dt>
        <dd>{history.attempts ? formatGrade(history.averageGrade) : '—'} {history.attempts > 0 && <small>/ 7</small>}</dd>
        <dd className="fact-caption">{quantity(history.attempts,'intento','intentos')} en {quantity(history.totalCourses,'asignatura','asignaturas')} del historial</dd></div>
      <div><dt><CalendarDays size={17} aria-hidden="true"/>Tiempo que cubren las notas</dt>
        <dd>{trajectory.elapsed ?? '—'} {trajectory.elapsed && <small>{trajectory.elapsed === 1 ? 'semestre' : 'semestres'}</small>}</dd>
        <dd className="fact-caption">{trajectory.first ? 'Del ' + trajectory.first + ' al ' + trajectory.last : 'Sin períodos ordinarios identificados'}</dd></div>
      <div><dt><BookOpen size={17} aria-hidden="true"/>Semestres con todos sus ramos en 4,0 o más</dt>
        <dd>{trajectory.covered === null ? <small>Por revisar</small> : <>{trajectory.covered} <small>de {trajectory.planTerms}</small></>}</dd>
        <dd className="fact-caption">{trajectory.covered === null ? 'Faltan notas vinculadas a la malla.' : 'Estimación con notas parciales. La aprobación se confirma en actas.'}</dd></div>
    </dl>
    {trajectory.overSevenYears && <p className="duration-notice"><Info size={18} aria-hidden="true"/><span><strong>El historial abarca más de siete años.</strong> Dirección puede revisar los períodos de matrícula e interrupción para evaluar la titulación oportuna.</span></p>}
    <details className="indicator-detail">
      <summary>Cómo se calculó el indicador base</summary>
      <p>El número de la izquierda indica los puntos obtenidos. El de la derecha indica el máximo que se pudo evaluar con los datos disponibles. La escala base suma hasta 75 puntos académicos y 5 por residencia de origen.</p>
      <dl className="base-breakdown">{Object.values(history.components).map(item => <div key={item.label}>
        <dt>{item.label}</dt><dd>{item.aporte === null ? 'Sin datos' : formatPoints(item.aporte) + ' de ' + formatPoints(item.weight * 100) + ' puntos'}</dd>
      </div>)}</dl>
    </details>
    <details className="indicator-detail">
      <summary>Cómo se calculó el indicador con malla</summary>
      <p>Este indicador usa los ramos con notas válidas que se reconocen en la malla. El número de la derecha indica el máximo que se pudo evaluar. El tope es de 95 puntos académicos más 5 por residencia de origen.</p>
      {components.criticality.withoutEvidence && <p><strong>Criticidad.</strong> El estudiante aún no tiene notas evaluables en ramos del catálogo de 2015. Esos 10 puntos quedan fuera del máximo evaluable.</p>}
      {components.criticality.weight === 0 && <p><strong>Criticidad.</strong> {components.criticality.description} {components.criticality.operation}</p>}
      {components.criticality.weight > 0 && ['2025','2026'].includes(result.malla) && <p><strong>Criticidad.</strong> Aporta hasta 10 de los 95 puntos académicos según los niveles registrados en Asignaturas críticas.</p>}
      {missing.length > 0 && <p><strong>Componentes académicos pendientes.</strong> {missing.map(([,c]) => c.label).join(', ')}.</p>}
      {excluded.length > 0 && <p><strong>Intentos excluidos.</strong> {quantity(excluded.length,'intento requiere','intentos requieren')} revisión. La auditoría identifica el motivo de cada exclusión.</p>}
      {attempts > 0 && <p><strong>Promedio de notas.</strong> Cada intento aporta una nota parcial consolidada. La suma de esas notas dividida por el número de intentos da {formatPoints(gradeSum)} ÷ {attempts} = {formatGrade(stats.averageGrade)}.</p>}
      {exitIndicator.points !== null && <p><strong>Resultado con malla.</strong> {formatPoints(academicIndicator.points)} puntos académicos{territory.aporte === null ? ' con la residencia pendiente.' : ' + ' + territory.aporte + ' por residencia de origen (' + territory.residencia.fuente + ').'}</p>}
      <div className="method-actions">
        {attempts > 0 && <button type="button" onClick={() => onReview('metrics','performance')}>Ver notas por intento</button>}
        {missing.some(([id]) => id === 'criticality') && <button type="button" onClick={() => onReview('metrics','criticality')}>Revisar criticidad</button>}
        {excluded.length > 0 && <button type="button" onClick={() => onReview('audit')}>Ver intentos fuera del cálculo</button>}
      </div>
    </details>
    <details className="indicator-detail plan-progress">
      <summary>Ver avance por semestre de la malla {result.malla}</summary>
      <p>El tiempo del historial abarca desde el primer semestre registrado hasta el último, e incluye los semestres intermedios. Hay registros en {quantity(trajectory.activeTerms,'semestre ordinario','semestres ordinarios')}.{trajectory.unplaced && ' Hay registros sin ubicación en el calendario ordinario.'}</p>
      <p>Aquí puedes ver, semestre por semestre, cuántos ramos tienen notas y cuántos alcanzan 4,0 o más en algún intento. La aprobación oficial se confirma en las actas.</p>
      <div className="table-container"><table className="students-table"><thead><tr><th>Semestre</th><th>Ramos del plan</th><th>Con nota</th><th>Con 4,0 o más</th></tr></thead>
        <tbody>{trajectory.semesters.map(s => <tr key={s.semester}><th scope="row">{s.semester}</th><td>{s.required}</td><td>{s.evaluated}</td><td>{s.passing}{s.required > 0 && s.passing === s.required && <Check size={15} aria-label="Umbral alcanzado"/>}</td></tr>)}</tbody>
      </table></div>
    </details>
  </section>;
}
