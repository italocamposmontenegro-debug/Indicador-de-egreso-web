import { BookOpen, CalendarDays, CircleCheck, CircleDashed, ClipboardList } from 'lucide-react';

const decimals = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 2 });
const grade = new Intl.NumberFormat('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const list = new Intl.ListFormat('es-CL', { style: 'long', type: 'conjunction' });
const pendingNames = {
  approvalRate: 'la aprobación estimada', performance: 'el rendimiento académico',
  permanence: 'la permanencia', repetition: 'la repetición de ramos', criticality: 'la criticidad de asignaturas',
  relevance: 'el avance curricular', demographic: 'la residencia de origen'
};

export default function ResultsSummary({ result, onReview }) {
  const { components, totalScore, subtotalAcademico, stats, excluded } = result;
  const pending = Object.keys(components).filter(key => components[key].aporte === null);
  const academicAvailable = Object.entries(components).some(([key,c]) => key !== 'demographic' && c.aporte !== null);
  const complete = totalScore !== null;
  const Icon = complete ? CircleCheck : CircleDashed;
  const description = [];
  if (complete) description.push('Los siete componentes están calculados para la malla seleccionada.');
  else if (pending.length > 2) description.push('Hay ' + pending.length + ' componentes pendientes para completar el puntaje sobre 100.');
  else if (pending.length) description.push('Para calcular el total sobre 100, falta confirmar ' + list.format(pending.map(key => pendingNames[key])) + '.');
  if (excluded.length) description.push(excluded.length === 1 ? 'Un intento quedó fuera del cálculo y requiere revisión.' :
    excluded.length + ' intentos quedaron fuera del cálculo y requieren revisión.');
  const academicPending = pending.filter(key => key !== 'demographic');
  return <section className="results-summary" aria-labelledby="titulo-indicador">
    <div className="summary-body">
      <div className="summary-verdict">
        <h3 id="titulo-indicador">Indicador de egreso</h3>
        <div className="verdict-row">
          <strong className="result-value">{complete ? decimals.format(totalScore) + ' / 100' : 'Total pendiente'}</strong>
          <span className={'status-label ' + (complete ? 'available' : 'pending')}><Icon size={15} aria-hidden="true"/>
            {complete ? 'Nivel ' + result.level.toLowerCase() : 'No comparable'}</span>
        </div>
        <p className="summary-explanation" aria-live="polite">{description.join(' ')}</p>
        <div className="summary-actions">
          {pending.includes('demographic') && <button type="button" onClick={() => onReview('residence')}>Indicar residencia de origen</button>}
          {(complete || academicPending.length > 0) && <button type="button" onClick={() => onReview('metrics', academicPending.length === 1 ? academicPending[0] : null)}>
            {academicPending.length === 1 && academicPending[0] === 'criticality' ? 'Revisar criticidad' : 'Ver desglose del cálculo'}</button>}
          {excluded.length > 0 && <button type="button" onClick={() => onReview('audit')}>Revisar exclusiones</button>}
        </div>
      </div>
      <div className="summary-subtotal">
        <span>Subtotal académico</span>
        <strong>{academicAvailable ? decimals.format(subtotalAcademico) : '—'}{academicAvailable && <small> puntos</small>}</strong>
        <p>{academicAvailable ? 'Suma de los aportes académicos disponibles.' : 'Aún no hay aportes académicos calculables.'}</p>
      </div>
    </div>
    <dl className="academic-facts">
      <div><dt><BookOpen aria-hidden="true" size={17}/>Asignaturas con actividad</dt><dd>{stats.totalCourses} <small>de {stats.totalPlan}</small></dd></div>
      <div><dt><ClipboardList aria-hidden="true" size={17}/>Promedio parcial</dt><dd>{stats.totalCourses ? grade.format(Number(stats.averageGrade)) : '—'}</dd></div>
      <div><dt><CalendarDays aria-hidden="true" size={17}/>Mayor semestre observado</dt><dd>{stats.currentSemester ?? '—'}</dd></div>
    </dl>
  </section>;
}
