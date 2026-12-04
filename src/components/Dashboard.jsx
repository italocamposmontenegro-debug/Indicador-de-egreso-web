import { useMemo, useState } from 'react';
import { BarChart3, GraduationCap } from 'lucide-react';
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
      {reason ? ' · ' + reason : ' · promedio parcial ' + (r.nota ?? '—')}</summary>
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

function CourseTable({ groups, plan, showAttempts = false }) {
  return <div className="table-container"><table className="students-table">
    <thead><tr>{['Asignatura oficial','Código','Semestre','Intentos incluidos','Criticidad','SCT y requisitos'].map(x => <th key={x}>{x}</th>)}</tr></thead>
    <tbody>{groups.map(g => <tr key={g.codigo}>
      <td>{g.asignatura}</td><td>{g.codigo}</td><td>{g.semestre}</td><td>{showAttempts ? <details>
        <summary>{g.registros.length} {g.registros.length === 1 ? 'intento incluido' : 'intentos incluidos'}</summary>
        {g.registros.map((r,i) => <RecordDetail key={i} record={r}/>)}
      </details> : g.registros.length}</td>
      <td>{g.criticidad.estado}{g.criticidad.puntaje !== null && ' · ' + g.criticidad.puntaje + '/5'}
        <small>{g.criticidad.detalle} {g.criticidad.fuente}</small></td>
      <td>{g.curso?.sct ?? '—'} SCT · {g.curso?.requisito ?? 'Sin requisito informado'}
        <small>{plan.archivo} · {plan.hoja} · fila {g.curso?.fila ?? '—'}</small></td>
    </tr>)}</tbody>
  </table></div>;
}

function MetricAudit({ item, plan, groups, metric }) {
  return <section id="detalle-indicador" className="audit-content" aria-label={'Auditoría de ' + item.label}>
    <h3>{item.label} · malla {plan.id}</h3>
    <p>{item.description}</p><p><strong>{item.operation}</strong></p>
    <p>Valor {item.value === null ? 'pendiente' : fmt(item.value)} · Peso nominal {item.weight * 100}% ·
      Aporte {item.aporte === null ? 'pendiente' : fmt(item.aporte) + ' puntos'}</p>
    {item.alcanceParcial && <p>Cálculo parcial por un conflicto de NRC. La lista de exclusiones identifica las asignaturas afectadas.</p>}
    {metric === 'demographic' && <div>
      <p>Estado {item.residencia.estado} · Fuente {item.residencia.fuente} · {item.residencia.motivo}</p>
      <h4>Filas sociodemográficas consultadas ({item.residencia.registros?.length ?? 0})</h4>
      {item.residencia.registros?.map((r,i) => <p key={i}>{r.archivo} · {r.hoja} · fila {r.fila}</p>)}
      <p>{areaNames.join(', ')}. <a href={territorySource} target="_blank" rel="noreferrer">Decreto 85, artículo 1°</a></p>
    </div>}
    {['criticality','repetition','relevance'].includes(metric) && <CourseTable groups={groups} plan={plan}/>}
    {metric !== 'demographic' && <>
    <h4>Registros incluidos ({item.incluidos.length})</h4>
    {item.incluidos.map((r,i) => <RecordDetail key={i} record={r}/>)}
    <h4>Registros excluidos ({item.excluidos.length})</h4>
    {item.excluidos.map(({registro,motivo},i) => <RecordDetail key={i} record={registro} reason={motivo}/>)}
    </>}
  </section>;
}

export default function Dashboard({ studentRecords, criticalityData, curriculumData, residence, automatic, setResidence, studentRut, origin }) {
  const [editingResidence, setEditingResidence] = useState(false);
  const [metric, setMetric] = useState(null);
  const [showAudit, setShowAudit] = useState(false);
  const result = useMemo(() => calculateExitIndicatorWithAudit(enrichGradesWithTraza(studentRecords, curriculumData),
    criticalityData, curriculumData, residence), [studentRecords, curriculumData, criticalityData, residence]);
  const { components, totalScore, level, stats, subtotalAcademico, courseBreakdown, excluded } = result;
  const unavailable = Object.values(components).filter(c => c.value === null);
  return <div className="dashboard">
    <div className="student-header"><h2><GraduationCap size={28}/> Consulta de {studentRut}</h2>
      <span className="malla-badge">Malla aplicada {result.malla}</span></div>
    <div className="main-score-card"><div className="main-score-info">
      <h3 className="score-title">Indicador de Egreso</h3>
      <strong className="result-value">{totalScore === null ? 'No comparable' : fmt(totalScore) + ' / 100 · ' + level}</strong>
      <p>Puntaje compuesto de seguimiento académico. Las notas parciales permiten estimar resultados hasta el cierre oficial.</p>
      {unavailable.length > 0 && <p>Componentes pendientes · {unavailable.map(c => c.label).join(', ')}.</p>}
      <p><strong>{fmt(subtotalAcademico)} puntos</strong> de subtotal académico calculable.</p>
      <div className="quick-stats"><span>{stats.totalCourses} de {stats.totalPlan} ramos con actividad incluida</span>
        <span>Promedio parcial {stats.averageGrade}</span><span>Mayor semestre observado {stats.currentSemester ?? '—'}</span></div>
    </div></div>
    <section className="summary-card" aria-label="Residencia de origen del estudiante">
      <h3>Residencia de origen</h3>
      <p aria-live="polite">{components.demographic.operation} · Fuente {residence.fuente}</p>
      <p>Dato automático · {automatic.estado} · {automatic.motivo}</p>
      <button className="btn btn-secondary" aria-expanded={editingResidence} onClick={() => setEditingResidence(!editingResidence)}>Indicar residencia de origen</button>
      {editingResidence && <fieldset className="residence-options"><legend>¿La residencia de origen pertenece al Gran Valparaíso?</legend>
        {[[true,'Sí, dentro del Gran Valparaíso'], [false,'No, fuera del Gran Valparaíso'], [null,'Volver al dato del Excel']].map(([v,label]) =>
          <button type="button" className="btn btn-secondary" key={label} aria-pressed={v === null ? residence.fuente !== 'Manual' : residence.fuente === 'Manual' && residence.dentro === v}
            onClick={() => setResidence(v)}>{label}</button>)}
      </fieldset>}
      <details><summary>Ciudad y región declaradas en el archivo</summary><p>{origin.estado} · {origin.ciudad || origin.motivo} {origin.region}</p></details>
    </section>
    {result.afectadosNrc.length > 0 && <p className="alert-warning">El subtotal usa únicamente grupos admisibles. Indicadores con registros en revisión por NRC · {result.afectadosNrc.join(', ')}. El total queda pendiente.</p>}
    {excluded.length > 0 && <div className="alert-warning"><strong>{excluded.length} grupos excluidos del cálculo sobre esta malla</strong>
      {excluded.map(({registro,motivo},i) => <RecordDetail key={i} record={registro} reason={motivo}/>)}</div>}
    <section className="components-section"><h2 className="section-title"><BarChart3 size={24}/> Indicadores</h2>
      <div className="components-grid">{Object.entries(components).map(([id,c]) =>
        <ScoreCard key={id} component={c} expanded={metric===id} onClick={() => setMetric(metric===id ? null : id)} />)}</div>
      {metric && <MetricAudit item={components[metric]} metric={metric} plan={curriculumData} groups={courseBreakdown}/>}
    </section>
    <div className="audit-section"><button className="btn btn-secondary" aria-expanded={showAudit} onClick={() => setShowAudit(!showAudit)}>
      {showAudit ? 'Ocultar' : 'Ver'} auditoría por asignatura</button>
      {showAudit && <><CourseTable groups={courseBreakdown} plan={curriculumData} showAttempts/>
        <h4>Grupos excluidos ({excluded.length})</h4>{excluded.map(({registro,motivo},i) => <RecordDetail key={i} record={registro} reason={motivo}/>)}</>}
    </div>
    {totalScore !== null && <RecommendationPanel recommendations={generateRecommendations(result, studentRecords)}/>}
    <RadarChart components={components}/>
    <ExportPanel indicatorResult={result} studentRut={studentRut}/>
  </div>;
}
