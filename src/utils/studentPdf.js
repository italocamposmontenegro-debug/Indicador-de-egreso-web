import { jsPDF } from 'jspdf';
import { actaNote, progressStates } from './informeEstudiante';
import spectralUrl from '../assets/spectral-report.ttf?url';
import sourceUrl from '../assets/source-sans-report-regular.ttf?url';
import sourceBoldUrl from '../assets/source-sans-report-semibold.ttf?url';

const navy = '#183a4a';
const ink = '#203141';
const muted = '#4d6074';
const pale = '#edf3f5';
const marks = { threshold: '4+', below: '<4', review: 'REV', missing: 'S/N' };

async function addFonts(doc) {
  const fonts = [
    ['Spectral', 'normal', spectralUrl],
    ['Source Sans', 'normal', sourceUrl],
    ['Source Sans', 'bold', sourceBoldUrl]
  ];
  for (const [name, weight, url] of fonts) {
    const response = await fetch(url);
    if (!response.ok) throw new Error('No se pudo cargar la tipografía del informe.');
    const bytes = new Uint8Array(await response.arrayBuffer());
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    const filename = name + '-' + weight + '.ttf';
    doc.addFileToVFS(filename, btoa(binary));
    doc.addFont(filename, name, weight);
  }
}

export async function createStudentPdf(report, studentRut, note, date = new Date()) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter', putOnlyUsedFonts: true });
  await addFonts(doc);
  doc.setProperties({ title: 'Tu avance en Kinesiología', subject: 'Seguimiento académico UVM' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 16;
  const width = pageWidth - 2 * margin;
  const dateText = date.toLocaleDateString('es-CL');

  const font = (size, color = ink, family = 'Source Sans', weight = 'normal') => {
    doc.setFont(family, weight);
    doc.setFontSize(size);
    doc.setTextColor(color);
  };
  const write = (message, x, y, maxWidth, lineHeight = 4.4) => {
    const lines = doc.splitTextToSize(message, maxWidth);
    lines.forEach((line, i) => doc.text(line, x, y + lineHeight * i));
    return y + lines.length * lineHeight;
  };
  const title = (message, y) => {
    font(17, navy, 'Spectral');
    doc.text(message, margin, y);
  };
  const header = (heading, subtitle, height) => {
    doc.setFillColor(navy);
    doc.rect(0, 0, pageWidth, height, 'F');
    font(10, '#b4e6dd', 'Source Sans', 'bold');
    doc.text('UVM  /  KINESIOLOGÍA', margin, 12);
    font(26, '#ffffff', 'Spectral');
    doc.text(heading, margin, 26);
    font(10.5, '#e2edf0');
    doc.text(subtitle, margin, 35);
  };
  const countCard = (item, x, y, cardWidth) => {
    doc.setFillColor(pale);
    doc.roundedRect(x, y, cardWidth, 24, 2.5, 2.5, 'F');
    font(10.5, muted, 'Source Sans', 'bold');
    doc.text(item.label, x + 4, y + 6);
    font(19, navy, 'Spectral');
    doc.text(item.value, x + 4, y + 15);
    font(9.5, muted);
    doc.text(item.detail, x + 4, y + 20.3);
  };

  header('Tu avance en Kinesiología', 'Malla ' + report.plan + '  |  RUT ' + studentRut + '  |  ' + dateText, 44);
  const cardWidth = (width - 4) / 2;
  report.indicators.forEach((item, i) => countCard(item, margin + (i % 2) * (cardWidth + 4), 50 + Math.floor(i / 2) * 28, cardWidth));

  title('Tu situación actual', 115);
  font(11);
  let y = write(report.summary, margin, 123, width);
  const barY = y + 3;
  doc.setFillColor(pale);
  doc.rect(margin, barY, width, 6, 'F');
  let barX = margin;
  for (const state of progressStates) {
    const segmentWidth = report.total ? width * report.counts[state.id] / report.total : 0;
    if (segmentWidth > 0) {
      doc.setFillColor(state.color);
      doc.rect(barX, barY, segmentWidth, 6, 'F');
      barX += segmentWidth;
    }
  }
  progressStates.forEach((state, i) => {
    const x = margin + (i % 2) * (cardWidth + 4);
    const legendY = barY + 13 + Math.floor(i / 2) * 6.7;
    doc.setFillColor(state.color);
    doc.roundedRect(x, legendY - 3.1, 3.4, 3.4, .55, .55, 'F');
    font(10.5, ink, 'Source Sans', 'bold');
    doc.text(report.counts[state.id] + '  ' + state.label, x + 5.5, legendY);
  });
  y = barY + 28;
  font(10, muted);
  y = write(report.semesterNote, margin, y, width);
  y = write(report.residencyNote, margin, y, width);

  y += 7;
  title('Lo que falta por acreditar', y);
  font(11, ink, 'Source Sans', 'bold');
  y = write(report.whatRemains, margin, y + 7, width);
  font(10.5);
  if (report.unmatchedNote) y = write(report.unmatchedNote, margin, y + 1, width);
  font(10, muted);
  y = write(actaNote, margin, y + 1, width);
  const normalizedNote = note.trim().replace(/\s+/g, ' ');
  if (normalizedNote) {
    font(10.5, navy, 'Source Sans', 'bold');
    doc.text('Tu próximo paso', margin, y + 4.5);
    font(10.3);
    write(normalizedNote, margin, y + 10, width, 4.0);
  }

  if (report.semesters.length) {
    const gap = 8;
    const columnWidth = (width - gap) / 2;
    const startY = 55;
    const endY = pageHeight - 20;
    const detailHeader = () => {
      doc.addPage();
      header('Tu malla, semestre a semestre', 'Malla ' + report.plan + '  |  Revisa el estado de cada ramo con tu acta.', 42);
      font(9.1, ink, 'Source Sans', 'bold');
      doc.text('4+  Algún promedio de 4,0 o más     <4  Bajo 4,0     REV  Por revisar     S/N  Sin nota vinculada', margin, 49);
    };
    const measureCourse = course => {
      font(9.75);
      const lines = doc.splitTextToSize(course.name, columnWidth - 17);
      return { ...course, lines, height: lines.length * 3.8 + 2.0 };
    };
    const measured = report.semesters.map(semester => ({ ...semester, courses: semester.courses.map(measureCourse) }));
    const splitAt = Math.ceil(measured.length / 2);
    const optimisticHeight = list => list.reduce((total, item) =>
      total + 10 + item.courses.reduce((height, row) => height + row.height, 0), 0);
    // Mantener una secuencia por semestres y usar dos columnas cuando cabe.
    const balanced = [measured.slice(0, splitAt), measured.slice(splitAt)];
    const twoColumns = balanced.every(list => optimisticHeight(list) <= endY - startY);
    detailHeader();
    let column = 0;
    let rowY = startY;
    const drawSemester = (number, x, top, continuation = false) => {
      doc.setFillColor(pale);
      doc.roundedRect(x, top, columnWidth, 6.1, 1.3, 1.3, 'F');
      font(10, navy, 'Source Sans', 'bold');
      doc.text('Semestre ' + number + (continuation ? ' (cont.)' : ''), x + 2, top + 4.2);
      return top + 7.5;
    };
    const drawCourse = (course, x) => {
      const state = progressStates.find(item => item.id === course.state);
      font(9.75);
      course.lines.forEach((line, i) => doc.text(line, x + 1.2, rowY + 2.9 + 3.8 * i));
      font(8.3, state.color, 'Source Sans', 'bold');
      doc.text(marks[course.state] + (course.needsReview ? ' / REV' : ''), x + columnWidth - 1.2, rowY + 2.9, { align: 'right' });
      rowY += course.height;
      doc.setDrawColor('#dee6ea');
      doc.setLineWidth(.2);
      doc.line(x + 1, rowY - .9, x + columnWidth - 1, rowY - .9);
    };
    const drawColumn = list => {
      for (const semester of list) {
        if (rowY + 8 + (semester.courses[0]?.height ?? 0) > endY) {
          if (column === 1) detailHeader();
          column = 1 - column;
          rowY = startY;
        }
        let x = margin + column * (columnWidth + gap);
        rowY = drawSemester(semester.number, x, rowY);
        for (const course of semester.courses) {
          if (rowY + course.height > endY) {
            if (column === 1) detailHeader();
            column = 1 - column;
            rowY = startY;
            x = margin + column * (columnWidth + gap);
            rowY = drawSemester(semester.number, x, rowY, true);
          }
          drawCourse(course, x);
        }
        rowY += 2.5;
      }
    };
    if (twoColumns) {
      drawColumn(balanced[0]);
      column = 1;
      rowY = startY;
      drawColumn(balanced[1]);
    } else {
      drawColumn(measured);
    }
  }

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    doc.setDrawColor('#d5e1e7');
    doc.setLineWidth(.3);
    doc.line(margin, pageHeight - 13, pageWidth - margin, pageHeight - 13);
    font(8.5, muted);
    doc.text('Universidad Viña del Mar  /  UVM Analytics', margin, pageHeight - 8);
    doc.text(page + ' / ' + pages, pageWidth - margin, pageHeight - 8, { align: 'right' });
  }
  return doc;
}
