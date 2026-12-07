import { useMemo, useState } from 'react';
import { BarChart3, ChevronDown, ListChecks, MapPin, MessagesSquare, BookOpenCheck, Link2 } from 'lucide-react';
import CourseMappings from './CourseMappings';
import CriticalCourses from './CriticalCourses';
import { supportsManualCriticality } from '../utils/criticality';
import ResultsSummary from './ResultsSummary';
import { emptyIndicatorStatus, formatPoints } from '../utils/seguimiento';
import { areaNames, territorySource } from '../utils/residencia';
import ScoreCard from './ScoreCard';
import RadarChart from './RadarChart';
import RecommendationPanel from './RecommendationPanel';
import ExportPanel from './ExportPanel';
import { generateRecommendations } from '../utils/recommendations';
import { enrichGradesWithTraza } from '../utils/mallaIndex';
import { calculateExitIndicatorWithAudit } from '../utils/calculators';

const fmt = n => n.toLocaleString('es-CL', { maximumFractionDigits: 4 });

function RecordDetail({ record: r, reason }) {
  return <details className="trace-row">
    <summary>{r.codigoMalla || r.codigoAsignatura || 'Sin código'} · {r.nombreMalla || r.nombreAsignatura || 'Sin nombre'} ·
      {' '}período {r.periodo || [r.anio,r.semestre].join('-')} · oportunidad {r.oportunidad ?? 'sin dato'} · NRC {r.nrcs?.join(', ') || 'sin dato'}
      {reason ? ' · ' + reason : ' · promedio parcial ' + (r.nota ?? '—')}
      {r.mapping?.status === 'confirmada' && <span className="mapping-notice">Equivalencia confirmada</span>}</summary>
    <p>{r.nombreAsignatura} · {r.codigoAsignatura || 'Sin código de origen'} · {r.motivos.length ? 'Consolidación pendiente de revisión.' :
      'Consolidación a un decimal mediante ' + r.consolidacion + ' = ' + fmt(r.nota)}</p>
    {r.secciones.length > 1 && <ul>{r.secciones.map(section =>
      <li key={section.nrc}>NRC {section.nrc || 'sin dato'}{section.tipos.length > 0 && ' · ' + section.tipos.join(', ')} · {section.evaluaciones.length} evaluaciones · promedio parcial de sección {section.nota ?? 'pendiente'}
        {' · '}{section.consolidacion}{section.motivos.length > 0 && ' · ' + section.motivos.join(' ')}</li>)}</ul>}
    <div className="table-container"><table className="students-table">
      <thead><tr>{['Archivo / hoja / fila','Nombre de origen','Materia / curso','NRC / tipo de sección','IDNOTA','Peso','Nota parcial'].map(h => <th key={h}>{h}</th>)}</tr></thead>
      <tbody>{r.evaluaciones.map((e,i) => <tr key={i}>
        <td>{e.archivo} · {e.hoja} · {e.fila}</td><td>{e.nombreAsignatura || '—'}</td><td>{e.materia || '—'} {e.curso || e.codigoAsignatura}</td>
        <td>{e.nrc || '—'}{e.tipoSeccion && ' · ' + e.tipoSeccion}</td><td>{e.idnota || '—'}</td><td>{e.peso ?? '—'}</td><td>{e.nsp ? 'NSP → 1,0' : e.nota ?? '—'}</td>
      </tr>)}</tbody>
    </table></div>
  </details>;
}

function CourseTable({ groups, plan, criticalityApplicable, showAttempts = false }) {
  return <div className="table-container"><table className="students-table">
    <thead><tr>{['Asignatura oficial','Código','Semestre','Intentos incluidos','Criticidad','SCT y requisitos'].map(x => <th key={x}>{x}</th>)}</tr></thead>
    <tbody>{groups.map(g => <tr key={g.codigo}>
      <td>{g.asignatura}</td><td>{g.codigo}</td><td>{g.semestre}</td><td>{showAttempts ? <details>
        <summary>{g.registros.length} {g.registros.length === 1 ? 'intento incluido' : 'intentos incluidos'}</summary>
        {g.registros.map((r,i) => <RecordDetail key={i} record={r}/>)}
      </details> : g.registros.length}</td>
      <td>{supportsManualCriticality(plan.id) && !g.criticidad.manual ? 'Sin selección manual' :
        criticalityApplicable ? <>{g.criticidad.estado}{g.criticidad.puntaje !== null && ' · ' + g.criticidad.puntaje + '/5'}
          <small>{g.criticidad.detalle} {g.criticidad.fuente}</small></> : 'No aplica'}</td>
      <td>{g.curso?.sct ?? '—'} SCT · {g.curso?.requisito ?? 'Sin requisito informado'}
        <small>{plan.archivo} · {plan.hoja} · fila {g.curso?.fila ?? '—'}</small></td>
    </tr>)}</tbody>
  </table></div>;
}

function MetricAudit({ item, plan, groups, metric, criticalityApplicable }) {
  return <section id="detalle-indicador" tabIndex={-1} className="audit-content" aria-label={'Auditoría de ' + item.label}>
    <h3>{item.label} · malla {plan.id}</h3>
    <p>{item.description}</p><p><strong>{item.operation}</strong></p>
    <p>{item.weight === 0 ? 'No aplica · Peso 0%' : item.withoutEvidence ? 'Sin ramos del catálogo con notas evaluables. Aporte sin calcular.' : <>Valor {item.value === null ? 'pendiente' : fmt(item.value)} · Peso aplicado {formatPoints(item.weight * 100)}% ·
      Aporte {item.aporte === null ? 'pendiente' : fmt(item.aporte) + ' puntos'}</>}</p>
    {item.alcanceParcial && <p>Cálculo parcial por un conflicto de NRC. La lista de exclusiones identifica las asignaturas afectadas.</p>}
    {metric === 'demographic' && <div>
      <p>Estado {item.residencia.estado} · Fuente {item.residencia.fuente} · {item.residencia.motivo}</p>
      <h4>Filas sociodemográficas consultadas ({item.residencia.registros?.length ?? 0})</h4>
      {item.residencia.registros?.map((r,i) => <p key={i}>{r.archivo} · {r.hoja} · fila {r.fila}</p>)}
      <p>{areaNames.join(', ')}. <a href={territorySource} target="_blank" rel="noreferrer">Decreto 85, artículo 1°</a></p>
    </div>}
    {item.weight > 0 && ['criticality','repetition','relevance'].includes(metric) && <CourseTable groups={groups} plan={plan} criticalityApplicable={criticalityApplicable}/>}
    {item.weight > 0 && metric !== 'demographic' && <>
    <details className="secondary-details"><summary>Registros incluidos ({item.incluidos.length})</summary>
    {item.incluidos.map((r,i) => <RecordDetail key={i} record={r}/>)}
    </details><details className="secondary-details"><summary>Registros excluidos ({item.excluidos.length})</summary>
    {item.excluidos.map(({registro,motivo},i) => <RecordDetail key={i} record={registro} reason={motivo}/>)}</details>
    </>}
  </section>;
}

function DetailSection({ id, title, hint, icon, meta, expanded, onToggle, children }) {
  return <section className={'review-section ' + (expanded ? 'expanded' : '')} aria-labelledby={'toggle-' + id}>
    <h3><button type="button" className="review-toggle" id={'toggle-' + id} onClick={onToggle}
      aria-expanded={expanded} aria-controls={'section-' + id}
      aria-labelledby={'label-' + id} aria-describedby={(hint ? 'hint-' + id : '') + (meta ? ' status-' + id : '')}>
      {icon}<span className="review-label">
        <span id={'label-' + id}>{title}</span>
        {hint && <span id={'hint-' + id} className="review-hint">{hint}</span>}
      </span>
      {meta && <small id={'status-' + id}>{meta}</small>}<ChevronDown className="review-chevron" size={17} aria-hidden="true"/>
    </button></h3>
    <div id={'section-' + id} className="review-content" hidden={!expanded}>{expanded && children}</div>
  </section>;
}

export default function Dashboard({ studentRecords, criticalityData, onCriticalityChange, confirmations, onCourseConfirmation, curriculumData, residence, automatic, setResidence, studentRut, origin }) {
  const manualCriticality = supportsManualCriticality(curriculumData.id);
  const [section, setSection] = useState(null);
  const [metric, setMetric] = useState(null);
  const result = useMemo(() => calculateExitIndicatorWithAudit(enrichGradesWithTraza(studentRecords, curriculumData, confirmations),
    criticalityData, curriculumData, residence), [studentRecords, curriculumData, confirmations, criticalityData, residence]);
  const { components, totalScore, courseBreakdown, excluded } = result;
  const toggle = id => setSection(current => current === id ? null : id);
  const review = (id, targetMetric = null) => {
    setSection(id);
    if (id === 'metrics') setMetric(targetMetric);
    requestAnimationFrame(() => document.getElementById(targetMetric ? 'detalle-indicador' : 'toggle-' + id)?.focus());
  };
  return <div className="dashboard results-page">
    <header className="results-heading">
      <h2 id="current-stage" tabIndex={-1}>Seguimiento individual</h2>
      <p>Estudiante <strong>{studentRut}</strong><span aria-hidden="true"> / </span>Malla {result.malla}</p>
    </header>
    <ResultsSummary key={studentRut + result.malla} result={result} onReview={review}/>
    <div className="review-list" aria-label="Detalles de la consulta">
      <DetailSection id="residence" title="Residencia de origen" hint="Confirma si el lugar de origen está dentro del Gran Valparaíso." icon={<MapPin aria-hidden="true" size={19}/>}
        meta={residence.dentro === null ? 'Por indicar' : (residence.dentro ? 'Dentro' : 'Fuera') + ' · ' + residence.fuente} expanded={section === 'residence'} onToggle={() => toggle('residence')}>
        <p className="section-help">Usa la residencia de origen que figure en el Excel o que puedas confirmar. Dentro del Gran Valparaíso aporta 5 puntos. Fuera aporta 0. Si el dato está pendiente, puedes seguir revisando el resultado académico.</p>
        <fieldset className="residence-options"><legend>¿La residencia de origen pertenece al Gran Valparaíso?</legend>
          {[[true,'Sí, dentro del Gran Valparaíso'], [false,'No, fuera del Gran Valparaíso'], [null, automatic.fuente === 'Excel' ? 'Volver al dato del Excel' : 'Quitar selección manual']].map(([v,label]) =>
            <button type="button" className="btn btn-secondary" key={label} aria-pressed={v === null ? residence.fuente !== 'Manual' : residence.fuente === 'Manual' && residence.dentro === v}
              disabled={v === null && residence.fuente !== 'Manual'} onClick={() => setResidence(v)}>{label}</button>)}
        </fieldset>
        <p aria-live="polite"><strong>Indicador base · {result.history.indicator.points === null ? emptyIndicatorStatus(result.coverage) : formatPoints(result.history.indicator.points) + ' de ' + formatPoints(result.history.indicator.maximum) + ' puntos'}</strong><br/>{residence.dentro === null ? 'Residencia pendiente. ' + residence.motivo : 'Aporte por residencia: ' + components.demographic.aporte + ' puntos. Fuente: ' + residence.fuente + '.'}</p>
        <details className="secondary-details"><summary>Ver datos del archivo</summary>
          <p>{automatic.estado} · {automatic.motivo}</p><p>Ciudad y región de origen · {origin.ciudad || origin.motivo || origin.estado} {origin.region}</p>
        </details>
      </DetailSection>
      {result.curriculumMatches.length > 0 && <DetailSection id="course-matches" title="Correspondencias de asignaturas" hint="Revisa si un ramo del archivo es el mismo que uno de la malla." icon={<Link2 aria-hidden="true" size={19}/>}
        meta={result.curriculumMatches.some(r => r.mapping.status === 'sugerida') ? 'Sugerencias disponibles' : undefined}
        expanded={section === 'course-matches'} onToggle={() => toggle('course-matches')}>
        <CourseMappings records={result.curriculumMatches} onChange={onCourseConfirmation}/>
      </DetailSection>}
      {(manualCriticality || result.malla === '2015') && <DetailSection id="critical-courses" title="Asignaturas críticas" hint="Consulta los ramos con peso especial en el indicador de la malla." icon={<BookOpenCheck aria-hidden="true" size={19}/>}
        meta={manualCriticality ? 'Selección manual' : 'Catálogo incluido'}
        expanded={section === 'critical-courses'} onToggle={() => toggle('critical-courses')}>
        <CriticalCourses key={result.malla} plan={curriculumData} index={criticalityData} groups={courseBreakdown}
          metric={components.criticality} onChange={onCriticalityChange}/>
      </DetailSection>}
      <DetailSection id="metrics" title="Desglose del indicador con malla" hint="Consulta cuántos puntos aporta cada parte del cálculo." icon={<BarChart3 aria-hidden="true" size={19}/>}
        expanded={section === 'metrics'} onToggle={() => toggle('metrics')}>
        <p className="section-help">Abre un componente para ver qué datos usó, su fórmula y el aporte al puntaje.</p>
        <div className="metric-list">{Object.entries(components).map(([id,c]) => <div key={id}>
          <ScoreCard component={c} expanded={metric===id} onClick={() => setMetric(metric===id ? null : id)}/>
          {metric === id && <MetricAudit item={c} metric={id} plan={curriculumData} groups={courseBreakdown} criticalityApplicable={components.criticality.weight > 0}/>}
        </div>)}</div>
        <details className="secondary-details"><summary>Ver gráfico de los componentes</summary><RadarChart components={components}/></details>
      </DetailSection>
      <DetailSection id="audit" title="Revisar notas por asignatura" hint="Encuentra las notas del Excel y el motivo de cada exclusión." icon={<ListChecks aria-hidden="true" size={19}/>}
        expanded={section === 'audit'} onToggle={() => toggle('audit')}>
        <p className="section-help">Abre un intento para ver de qué fila salió la nota. «Oportunidad» es el número de intento y «NRC» identifica la sección.</p>
        {excluded.length > 0 && <div className="audit-exclusions"><h4>Intentos fuera del cálculo curricular ({excluded.length})</h4>
          {result.afectadosNrc.length > 0 && <p>Hay más de una sección para el mismo intento. Revisa sus notas en el Excel. Componentes afectados · {result.afectadosNrc.join(', ')}.</p>}
          {excluded.map(({registro,motivo},i) => <RecordDetail key={i} record={registro} reason={motivo}/>)}</div>}
        <h4>Asignaturas con notas incluidas ({courseBreakdown.length})</h4>
        {courseBreakdown.length > 0 && <CourseTable groups={courseBreakdown} plan={curriculumData} criticalityApplicable={components.criticality.weight > 0} showAttempts/>}
      </DetailSection>
      {totalScore !== null && <DetailSection id="advice" title="Recomendaciones de seguimiento" hint="Consulta ideas de apoyo para revisar con el estudiante." icon={<MessagesSquare aria-hidden="true" size={19}/>}
        expanded={section === 'advice'} onToggle={() => toggle('advice')}>
        <RecommendationPanel recommendations={generateRecommendations(result, studentRecords)}/>
      </DetailSection>}
    </div>
    <ExportPanel indicatorResult={result} curriculumData={curriculumData} studentRut={studentRut}/>
  </div>;
}
