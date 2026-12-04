import { useRef, useState } from 'react';
import { BookOpen, CalendarDays, Check, ClipboardList, Copy, GraduationCap, Info } from 'lucide-react';
import { formatGrade, formatPoints, quantity, studentSummary } from '../utils/seguimiento';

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
    <div className="copy-tools"><button type="button" onClick={copy}><Copy size={15} aria-hidden="true"/>Copiar resumen</button>
      <span role="status">{message}</span></div>
  </div>;
}

export default function ResultsSummary({ result, onReview }) {
  const { academicIndicator, trajectory, stats, excluded, components } = result;
  const { points, maximum, attempts, gradeSum } = academicIndicator;
  const missing = Object.entries(components).filter(([id, item]) => id !== 'demographic' && item.aporte === null);
  const paragraph = studentSummary(result);
  return <section className="student-indicator" aria-labelledby="titulo-indicador">
    <div className="indicator-lead">
      <div className="individual-score">
        <h3 id="titulo-indicador"><GraduationCap size={23} aria-hidden="true"/>Indicador académico de egreso</h3>
        {points === null ? <strong className="score-empty">Sin notas evaluables</strong> :
          <><div className="score-number"><strong>{formatPoints(points)}</strong><span> de {maximum}</span></div>
            <p>puntos académicos evaluables</p></>}
      </div>
      <ReportParagraph key={paragraph} text={paragraph}/>
    </div>
    <dl className="trajectory-facts">
      <div><dt><ClipboardList size={17} aria-hidden="true"/>Promedio de los intentos evaluados</dt>
        <dd>{attempts ? formatGrade(stats.averageGrade) : '—'} {attempts > 0 && <small>/ 7</small>}</dd>
        <dd className="fact-caption">{quantity(attempts,'intento','intentos')} en {quantity(stats.totalCourses,'asignatura','asignaturas')} de la malla</dd></div>
      <div><dt><CalendarDays size={17} aria-hidden="true"/>Tiempo entre registros</dt>
        <dd>{trajectory.elapsed ?? '—'} {trajectory.elapsed && <small>{trajectory.elapsed === 1 ? 'semestre' : 'semestres'}</small>}</dd>
        <dd className="fact-caption">{trajectory.first ? 'Del ' + trajectory.first + ' al ' + trajectory.last : 'Sin períodos ordinarios identificados'}</dd></div>
      <div><dt><BookOpen size={17} aria-hidden="true"/>Semestres con todos sus ramos en 4,0 o más</dt>
        <dd>{trajectory.covered ?? '—'} <small>de {trajectory.planTerms}</small></dd>
        <dd className="fact-caption">Estimación con notas parciales de la malla {result.malla}</dd></div>
    </dl>
    {trajectory.overSevenYears && <p className="duration-notice"><Info size={18} aria-hidden="true"/><span><strong>El historial abarca más de siete años.</strong> Dirección puede revisar los períodos de matrícula e interrupción para evaluar la titulación oportuna.</span></p>}
    <details className="indicator-detail">
      <summary>Cómo se calculó el indicador</summary>
      <p>Se suman los aportes académicos que pueden calcularse con los intentos registrados en la malla seleccionada. El máximo suma los pesos de esos mismos componentes. Las asignaturas aún sin cursar quedan fuera del promedio. La escala académica completa tiene 95 puntos.</p>
      {missing.length > 0 && <p><strong>Componentes académicos pendientes.</strong> {missing.map(([,c]) => c.label).join(', ')}.</p>}
      {excluded.length > 0 && <p><strong>Intentos excluidos.</strong> {quantity(excluded.length,'intento requiere','intentos requieren')} revisión. La auditoría identifica el motivo de cada exclusión.</p>}
      {attempts > 0 && <p><strong>Promedio de notas.</strong> Cada intento aporta una nota parcial consolidada. La suma de esas notas dividida por el número de intentos da {formatPoints(gradeSum)} ÷ {attempts} = {formatGrade(stats.averageGrade)}.</p>}
      <p><strong>Índice complementario con residencia.</strong> {result.totalScore === null ? 'Pendiente de completar o revisar el desglose.' : formatPoints(result.totalScore) + ' de 100 puntos.'} La residencia de origen aporta hasta 5 puntos a ese índice.</p>
      <div className="method-actions">
        {attempts > 0 && <button type="button" onClick={() => onReview('metrics','performance')}>Ver notas por intento</button>}
        {missing.some(([id]) => id === 'criticality') && <button type="button" onClick={() => onReview('metrics','criticality')}>Revisar criticidad</button>}
        {excluded.length > 0 && <button type="button" onClick={() => onReview('audit')}>Revisar exclusiones</button>}
        <button type="button" onClick={() => onReview('residence')}>Revisar residencia de origen</button>
      </div>
    </details>
    <details className="indicator-detail plan-progress">
      <summary>Ver avance por semestre de la malla {result.malla}</summary>
      <p>El intervalo abarca desde el primer período ordinario del historial hasta el último, incluidos los intermedios. Se registró actividad en {quantity(trajectory.activeTerms,'semestre ordinario','semestres ordinarios')}.{trajectory.unplaced && ' Hay registros sin ubicación en el calendario ordinario.'}</p>
      <p>Un semestre cumple el umbral cuando cada ramo de ese semestre tiene al menos un intento con promedio parcial de 4,0 o superior. La aprobación oficial de cada asignatura requiere el acta de cierre.</p>
      <div className="table-container"><table className="students-table"><thead><tr><th>Semestre</th><th>Ramos del plan</th><th>Con nota</th><th>Con 4,0 o más</th></tr></thead>
        <tbody>{trajectory.semesters.map(s => <tr key={s.semester}><th scope="row">{s.semester}</th><td>{s.required}</td><td>{s.evaluated}</td><td>{s.passing}{s.required > 0 && s.passing === s.required && <Check size={15} aria-label="Umbral alcanzado"/>}</td></tr>)}</tbody>
      </table></div>
    </details>
  </section>;
}
