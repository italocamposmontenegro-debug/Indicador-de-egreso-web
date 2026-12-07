/**
 * ExportPanel Component
 * Provides export functionality for indicator results
 * Supports: Copy to clipboard, PDF export
 */

import { useMemo, useState } from 'react';
import { emptyIndicatorStatus, formatPoints } from '../utils/seguimiento.js';
import { buildDraft } from '../utils/informe.js';
import { Copy, FileText, Check } from 'lucide-react';
import { jsPDF } from 'jspdf';

export default function ExportPanel({ indicatorResult, studentRut }) {
    const draft = useMemo(() => buildDraft(indicatorResult), [indicatorResult]);
    return <DraftExport key={JSON.stringify([studentRut, draft])} indicatorResult={indicatorResult} studentRut={studentRut} draft={draft}/>;
}

function DraftExport({ indicatorResult, studentRut, draft }) {
    const [recommendations, setRecommendations] = useState(() => draft.recommendations.join('\n'));
    const reportSections = [...draft.sections, {
        title: 'Recomendaciones para revisión de Dirección',
        lines: recommendations.trim() ? recommendations.trim().split(/\r?\n/) : ['Pendientes de redacción.']
    }];

    const [exportError, setExportError] = useState('');
    const [copied, setCopied] = useState(false);
    const [generating, setGenerating] = useState(false);

    const { components, history, exitIndicator } = indicatorResult;

    const scoreText = exitIndicator.points === null ? 'Por calcular' : formatPoints(exitIndicator.points) + ' de ' + formatPoints(exitIndicator.maximum);
    const scoreHeading = history.indicator.points === null ? emptyIndicatorStatus(indicatorResult.coverage) :
      formatPoints(history.indicator.points) + ' de ' + formatPoints(history.indicator.maximum) + ' puntos evaluables';
    const componentText = comp => comp.weight === 0 ? 'No aplica' : comp.withoutEvidence ? 'Sin evidencia' : comp.value === null ? 'Pendiente' : formatPoints(comp.value * 100) + '%';
    const contributionText = comp => comp.weight === 0 || comp.withoutEvidence ? '—' : comp.aporte === null ? 'Pendiente' : formatPoints(comp.aporte) + ' pts';

    const generateTextReport = () => {
        let report = `INDICADOR DE EGRESO - BORRADOR DE INFORME CURRICULAR\n`;
        report += `${'='.repeat(40)}\n\n`;
        report += `Estudiante RUT: ${studentRut}\n`;
        report += `Fecha de generación: ${new Date().toLocaleDateString('es-CL')}\n\n`;

        report += reportSections[0].title.toUpperCase() + '\n' + reportSections[0].lines.join('\n') + '\n\n';

        report += `DESGLOSE DEL INDICADOR CON MALLA\n`;
        report += `${'-'.repeat(20)}\n`;

        Object.values(components).forEach((comp) => {
            report += `${comp.label}: ${componentText(comp)} (peso ${formatPoints(comp.weight * 100)}%, aporte ${contributionText(comp)})\n`;
        });

        report += 'Indicador con malla: ' + scoreText + '\n';
        report += components.demographic.operation + ' · Fuente ' + components.demographic.residencia.fuente + '\n';
        if (indicatorResult.afectadosNrc.length) report += 'Grupos en revisión por NRC. Subtotal académico parcial.\n';

        for (const section of reportSections.slice(1)) {
            report += '\n' + section.title + '\n' + section.lines.join('\n') + '\n';
        }
        report += `\n${'='.repeat(40)}\n`;
        report += `Universidad Viña del Mar - Kinesiología\n`;
        report += `Sistema de Analítica Académica\n`;

        return report;
    };

    const handleCopyToClipboard = async () => {
        setExportError('');
        const report = generateTextReport();
        try {
            await navigator.clipboard.writeText(report);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch {
            setExportError('El navegador no permitió copiar el informe.');
        }
    };

    const generatePDF = () => {
        setExportError('');
        setGenerating(true);

        try {
            const doc = new jsPDF({
                orientation: 'portrait',
                unit: 'mm',
                format: 'letter'
            });

            const pageWidth = doc.internal.pageSize.getWidth();
            const margin = 20;
            const contentWidth = pageWidth - (margin * 2);
            let y = margin;

            // Colors
            const primaryColor = [26, 54, 93]; // #1a365d
            const accentColor = [0, 180, 216]; // #00b4d8
            const textColor = [51, 51, 51];
            const mutedColor = [128, 128, 128];

            // Header
            doc.setFillColor(...primaryColor);
            doc.rect(0, 0, pageWidth, 35, 'F');

            doc.setTextColor(255, 255, 255);
            doc.setFontSize(18);
            doc.setFont('helvetica', 'bold');
            doc.text('INDICADOR DE EGRESO', margin, 15);

            doc.setFontSize(10);
            doc.setFont('helvetica', 'normal');
            doc.text('Universidad Viña del Mar • Escuela de Kinesiología', margin, 23);

            doc.setFontSize(9);
            doc.text(`Generado: ${new Date().toLocaleDateString('es-CL', {
                year: 'numeric',
                month: 'long',
                day: 'numeric'
            })}`, margin, 30);

            y = 50;

            // Student Info Box
            doc.setDrawColor(...accentColor);
            doc.setLineWidth(0.5);
            doc.rect(margin, y - 5, contentWidth, 20, 'S');

            doc.setTextColor(...textColor);
            doc.setFontSize(11);
            doc.setFont('helvetica', 'bold');
            doc.text('Estudiante | Malla aplicada ' + indicatorResult.malla, margin + 5, y + 3);

            doc.setFont('helvetica', 'normal');
            doc.setFontSize(14);
            doc.text(`RUT: ${studentRut}`, margin + 5, y + 11);

            y += 30;

            // La pantalla, el portapapeles y la exportación comparten el mismo párrafo.
            doc.setTextColor(...primaryColor);
            doc.setFontSize(12);
            doc.setFont('helvetica', 'bold');
            doc.text('INDICADOR BASE DEL HISTORIAL', margin, y);
            doc.setFontSize(16);
            doc.setTextColor(15, 92, 90);
            doc.text(scoreHeading, margin, y + 10);
            y += 20;
            doc.setFontSize(10);
            doc.setFont('helvetica', 'normal');
            doc.setTextColor(...textColor);
            const summaryLines = doc.splitTextToSize(reportSections[0].lines[0], contentWidth);
            doc.text(summaryLines, margin, y);
            y += summaryLines.length * 4.2 + 10;

            // Components Table
            doc.setFontSize(12);
            doc.setFont('helvetica', 'bold');
            doc.setTextColor(...primaryColor);
            doc.text('DESGLOSE DEL INDICADOR CON MALLA', margin, y);

            y += 5;
            doc.setLineWidth(1);
            doc.line(margin, y, margin + 70, y);

            y += 10;

            // Table Header
            doc.setFillColor(245, 245, 245);
            doc.rect(margin, y - 4, contentWidth, 8, 'F');

            doc.setFontSize(9);
            doc.setFont('helvetica', 'bold');
            doc.setTextColor(...textColor);
            doc.text('Componente', margin + 2, y);
            doc.text('Valor', margin + 85, y);
            doc.text('Peso', margin + 110, y);
            doc.text('Aporte', margin + 135, y);

            y += 8;
            doc.setLineWidth(0.2);
            doc.setDrawColor(200, 200, 200);
            doc.line(margin, y, margin + contentWidth, y);

            y += 6;

            // Table Rows
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(9);

            Object.values(components).forEach((comp, index) => {
                if (index % 2 === 0) {
                    doc.setFillColor(250, 250, 250);
                    doc.rect(margin, y - 4, contentWidth, 7, 'F');
                }

                doc.setTextColor(...textColor);
                doc.text(comp.label, margin + 2, y);

                // Color-coded value
                const valuePercent = comp.value * 100;
                if (comp.value === null) {
                    doc.setTextColor(...mutedColor);
                } else if (valuePercent >= 80) {
                    doc.setTextColor(16, 185, 129);
                } else if (valuePercent >= 60) {
                    doc.setTextColor(245, 158, 11);
                } else {
                    doc.setTextColor(239, 68, 68);
                }
                doc.text(componentText(comp), margin + 85, y);

                doc.setTextColor(...mutedColor);
                doc.text(`${formatPoints(comp.weight * 100)}%`, margin + 110, y);

                doc.setTextColor(...textColor);
                doc.text(contributionText(comp), margin + 135, y);

                y += 7;
            });

            // Total row
            y += 2;
            doc.setLineWidth(0.5);
            doc.line(margin, y, margin + contentWidth, y);
            y += 6;

            doc.setFont('helvetica', 'bold');
            doc.setTextColor(...textColor);
            doc.text('INDICADOR CON MALLA', margin + 2, y);
            doc.setTextColor(...primaryColor);
            doc.text(scoreText, margin + 135, y);

            y += 15;

            doc.setFontSize(9);
            doc.setTextColor(...textColor);
            const residence = components.demographic.residencia;
            doc.text('Residencia de origen | ' + residence.estado + ' | Fuente ' + residence.fuente, margin, y);
            if (indicatorResult.afectadosNrc.length) doc.text('Subtotal parcial por conflicto de NRC.', margin, y + 5);

            // Footer
            const footerY = doc.internal.pageSize.getHeight() - 15;
            doc.setDrawColor(200, 200, 200);
            doc.setLineWidth(0.3);
            doc.line(margin, footerY - 5, pageWidth - margin, footerY - 5);

            doc.setFontSize(8);
            doc.setTextColor(...mutedColor);
            doc.text('Sistema de Analítica Académica • UVM Analytics', margin, footerY);
            doc.text('Borrador para revisión de Dirección', pageWidth - margin, footerY, { align: 'right' });

            doc.addPage();
            y = margin;
            const pageBottom = doc.internal.pageSize.getHeight() - margin;
            const newDraftPage = () => {
                doc.setTextColor(...primaryColor);
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(14);
                doc.text('Borrador de informe curricular', margin, y);
                y += 7;
                doc.setFont('helvetica', 'normal');
                doc.setFontSize(9);
                doc.text('Kinesiología UVM  |  Estudiante ' + studentRut + '  |  Malla ' + indicatorResult.malla, margin, y);
                y += 11;
            };
            const ensureSpace = height => {
                if (y + height > pageBottom) {
                    doc.addPage();
                    y = margin;
                    newDraftPage();
                }
            };
            newDraftPage();
            for (const section of [{ ...reportSections[0], title: 'Cobertura de la malla', lines: reportSections[0].lines.slice(1) }, ...reportSections.slice(1)]) {
                ensureSpace(16);
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(11);
                doc.setTextColor(...primaryColor);
                doc.text(section.title, margin, y);
                y += 7;
                doc.setFont('helvetica', 'normal');
                doc.setFontSize(10);
                for (const paragraph of section.lines) {
                    for (const line of doc.splitTextToSize(paragraph, contentWidth)) {
                        ensureSpace(5);
                        doc.setFont('helvetica', 'normal');
                        doc.setFontSize(10);
                        doc.setTextColor(...textColor);
                        doc.text(line, margin, y);
                        y += 5;
                    }
                    y += 2;
                }
                y += 4;
            }

            // Save PDF
            const filename = `indicador_egreso_${studentRut}_${new Date().toISOString().split('T')[0]}.pdf`;
            doc.save(filename);

        } catch {
            setExportError('No se pudo generar el PDF.');
        } finally {
            setGenerating(false);
        }
    };

    return (
        <div className="export-panel">
            <h3 className="subsection-title">
                <FileText size={20} />
                Preparar el informe
            </h3>

            <p className="section-help">Puedes revisar el borrador y ajustar las recomendaciones antes de copiar el informe completo o descargarlo en PDF.</p>
            <details className="draft-review">
                <summary>Revisar borrador del informe curricular</summary>
                {draft.sections.map(section => <section key={section.title}>
                    <h4>{section.title}</h4>
                    <ul>{section.lines.map((line,i) => <li key={i}>{line}</li>)}</ul>
                </section>)}
                <label htmlFor="recomendaciones-informe">Recomendaciones para revisión de Dirección</label>
                <p id="ayuda-borrador">Escribe aquí las recomendaciones que quieras incluir en esta versión del informe.</p>
                <textarea id="recomendaciones-informe" aria-describedby="ayuda-borrador" rows={5}
                    value={recommendations} onChange={event => setRecommendations(event.target.value)}/>
            </details>
            {exportError && <p role="alert">{exportError}</p>}
            <div className="export-actions">
                <button
                    className={`export-btn ${copied ? 'success' : ''}`}
                    onClick={handleCopyToClipboard}
                >
                    {copied ? <Check size={18} /> : <Copy size={18} />}
                    {copied ? 'Informe copiado' : 'Copiar informe completo'}
                </button>

                <button
                    className={`export-btn ${generating ? 'loading' : ''}`}
                    onClick={generatePDF}
                    disabled={generating}
                >
                    <FileText size={18} />
                    {generating ? 'Generando...' : 'Descargar PDF'}
                </button>
            </div>
        </div>
    );
}
