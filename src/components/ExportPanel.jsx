import { useMemo, useState } from 'react';
import { Check, Copy, FileText } from 'lucide-react';
import { buildDraft } from '../utils/informe';
import { actaNote, buildStudentReport, progressStates, studentReportText } from '../utils/informeEstudiante';

function CourseStatus({ course }) {
  const state = progressStates.find(entry => entry.id === course.state);
  return <span className="report-course-status" style={{ '--state-color': state.color }}>
    {state.badge}{course.needsReview && ' · Otro intento por revisar'}
  </span>;
}

function StudentPreview({ report }) {
  return <div className="student-report-preview">
    <div className="student-report-heading"><h4>Tu avance en Kinesiología</h4><span>Malla {report.plan}</span></div>
    <dl className="student-report-indicators">{report.indicators.map(item => <div key={item.label}>
      <dt>{item.label}</dt><dd>{item.value}<small>{item.detail}</small></dd>
    </div>)}</dl>
    <h4>Tu situación actual</h4>
    <p>{report.summary}</p>
    <div className="student-report-chart" aria-hidden="true">{progressStates.map(state => <span key={state.id}
      style={{ flexGrow: report.counts[state.id], backgroundColor: state.color }} />)}</div>
    <ul className="student-report-legend">{progressStates.map(state => <li key={state.id}
      style={{ '--state-color': state.color }}><strong>{report.counts[state.id]}</strong> {state.label}</li>)}</ul>
    <p className="section-help">{report.semesterNote} {report.residencyNote}</p>
    <h4>Lo que falta por acreditar</h4>
    <p><strong>{report.whatRemains}</strong></p>
    {report.unmatchedNote && <p>{report.unmatchedNote}</p>}
    <p className="section-help">{actaNote}</p>
    {report.semesters.length > 0 && <details className="secondary-details report-semesters">
      <summary>Ver tus asignaturas por semestre</summary>
      <div className="report-semester-grid">{report.semesters.map(semester => <section key={semester.number}>
        <h5>Semestre {semester.number}</h5>
        <ul>{semester.courses.map(course => <li key={course.code}>
          <span>{course.name}</span><CourseStatus course={course}/>
        </li>)}</ul>
      </section>)}</div>
    </details>}
  </div>;
}

export default function ExportPanel({ indicatorResult, curriculumData, studentRut }) {
  const report = useMemo(() => buildStudentReport(indicatorResult, curriculumData), [indicatorResult, curriculumData]);
  return <StudentReportExport key={JSON.stringify([studentRut, report.plan, report.defaultNote])}
    report={report} indicatorResult={indicatorResult} studentRut={studentRut}/>;
}

function StudentReportExport({ report, indicatorResult, studentRut }) {
  const [note, setNote] = useState(report.defaultNote);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [generating, setGenerating] = useState(false);
  const technical = useMemo(() => buildDraft(indicatorResult), [indicatorResult]);

  const copy = async () => {
    setError('');
    try {
      await navigator.clipboard.writeText(studentReportText(report, studentRut, note));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('El navegador no permitió copiar el informe.');
    }
  };

  const download = async () => {
    setError('');
    setGenerating(true);
    try {
      const { createStudentPdf } = await import('../utils/studentPdf');
      const date = new Date();
      const doc = await createStudentPdf(report, studentRut, note, date);
      doc.save('avance_academico_' + studentRut + '_' + date.toISOString().slice(0, 10) + '.pdf');
    } catch {
      setError('No se pudo generar el PDF. Inténtalo de nuevo.');
    } finally {
      setGenerating(false);
    }
  };

  return <section className="export-panel" aria-labelledby="titulo-informe-estudiante">
    <h3 className="subsection-title" id="titulo-informe-estudiante"><FileText size={20} aria-hidden="true"/>Informe para el estudiante</h3>
    <p className="section-help">Revisa el tablero de avance, ajusta el próximo paso y descarga el informe para compartirlo.</p>
    <details className="draft-review">
      <summary>Vista previa del informe</summary>
      <StudentPreview report={report}/>
      <label htmlFor="recomendaciones-informe">Mensaje para el estudiante</label>
      <p id="ayuda-borrador">Este mensaje aparecerá en «Tu próximo paso».</p>
      <textarea id="recomendaciones-informe" aria-describedby="ayuda-borrador" rows={3} maxLength={420}
        value={note} onChange={event => setNote(event.target.value)}/>
    </details>
    {error && <p role="alert">{error}</p>}
    <div className="export-actions">
      <button type="button" className={`export-btn ${copied ? 'success' : ''}`} onClick={copy}>
        {copied ? <Check size={18} aria-hidden="true"/> : <Copy size={18} aria-hidden="true"/>}
        {copied ? 'Informe copiado' : 'Copiar informe completo'}
      </button>
      <button type="button" className="export-btn" onClick={download} disabled={generating}>
        <FileText size={18} aria-hidden="true"/>{generating ? 'Preparando PDF…' : 'Descargar PDF'}
      </button>
    </div>
    <details className="draft-review report-technical">
      <summary>Ver detalle para Dirección</summary>
      {technical.sections.slice(1).map(section => <section key={section.title}>
        <h4>{section.title}</h4>
        <ul>{section.lines.map((line,i) => <li key={i}>{line}</li>)}</ul>
      </section>)}
      <section><h4>Recomendaciones para revisión de Dirección</h4>
        <ul>{technical.recommendations.map((line,i) => <li key={i}>{line}</li>)}</ul>
      </section>
    </details>
  </section>;
}
