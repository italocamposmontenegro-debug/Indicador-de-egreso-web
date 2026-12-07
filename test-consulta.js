import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import * as XLSX from 'xlsx';
import { consolidateGradeRecords, getOrigin, getStudentRecords, parseFile, parseWorkbook } from './src/utils/parsers.js';
import { automaticResidence, effectiveResidence } from './src/utils/residencia.js';
import { enrichGradesWithTraza } from './src/utils/mallaIndex.js';
import { criticalityForPlan, criticalityIndex } from './src/utils/criticality.js';
import { calculateExitIndicatorWithAudit, reconcileComponents } from './src/utils/calculators.js';

const json = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const plans = json('./src/data/planes.json');
const historical = json('./public/criticidad_kine_default.json');
const headers = ['PERIODO','RUT','COD_PROGRAMA','NRC','MATERIA','CURSO','ASIGNATURA','IDNOTA','PESO','NOTA','OPORTUNIDAD'];
const row = (code = 'KINE1032', overrides = {}) => {
  const parts = /^([A-Z]+)(\d+)$/.exec(code);
  const values = { PERIODO: 202210, RUT: 'DEMO01', COD_PROGRAMA: 'KINE1SP0234', NRC: 'SECCION-A',
    MATERIA: parts[1], CURSO: parts[2], ASIGNATURA: 'Neurofisiología', IDNOTA: 'EV1', PESO: 100, NOTA: 5.6, OPORTUNIDAD: 1, ...overrides };
  return headers.map(k => values[k]);
};

function workbook(table, filename = 'Prueba.xlsx', errorCells = []) {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(table);
  for (const cell of errorCells) ws[cell] = { t: 'e', v: 15 };
  XLSX.utils.book_append_sheet(wb, ws, 'Prueba');
  return parseWorkbook(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }), filename);
}
function consult(rows, id = '2015', catalogs = {}, residence, manual = {}) {
  const records = consolidateGradeRecords(workbook([headers, ...rows]).data);
  return calculateExitIndicatorWithAudit(enrichGradesWithTraza(records, plans[id]),
    criticalityForPlan(id, historical, catalogs, manual), plans[id], residence);
}

test('Los tres catálogos reproducen los conteos, los diez semestres y la fila fuente', () => {
  for (const [id, expected] of Object.entries({ 2015:46, 2025:43, 2026:44 })) {
    const p = plans[id];
    assert.deepEqual(p.semestres.map(s => s.semestre), [1,2,3,4,5,6,7,8,9,10]);
    const courses = p.semestres.flatMap(s => s.asignaturas);
    assert.equal(courses.length, expected);
    assert.equal(new Set(courses.map(c => c.codigo)).size, expected);
    assert.ok(courses.every(c => c.fila && c.codigo && c.nombre && c.sct > 0 && 'requisito' in c));
    assert.ok(p.archivo && p.hoja);
  }
  assert.equal(plans['2026'].hoja.trim(), '2. Plan de Estudios');
});

test('Tres homónimos con un mismo código de programa se resuelven por código de ramo', () => {
  const codes = { 2015:'KINE1010', 2025:'KINE1011', 2026:'KINE1014' };
  const rows = Object.values(codes).map(code => row(code, { ASIGNATURA:'Introducción a la Kinesiología' }));
  rows.push(row('ZZZZ9999',{ ASIGNATURA:'Nombre original ficticio' }));
  for (const [plan,code] of Object.entries(codes)) {
    const r = consult(rows, plan);
    assert.equal(r.malla, plan);
    assert.deepEqual(r.courseBreakdown.map(g => g.codigo), [code]);
    assert.equal(r.excluded.length, 3);
    assert.match(r.excluded.at(-1).motivo, /Código fuera/);
    assert.equal(r.excluded.at(-1).registro.nombreAsignatura,'Nombre original ficticio');
    assert.equal(r.components.criticality.aporte, null);
  }
});

test('Un código compartido cambia de semestre según el plan de la consulta', () => {
  const rows = [row('FG1', { ASIGNATURA:'Formación General' })];
  assert.deepEqual(Object.keys(plans).map(id => consult(rows,id).components.relevance.value), [0.3,0.5,0.7]);
});

test('Dos NRC no se promedian ni cuentan como dos intentos, incluso en archivos separados', () => {
  const a = workbook([headers,row('KINE1032',{ NOTA:4 })], 'a.xlsx');
  const b = workbook([headers,row('KINE1032',{ NOTA:6, NRC:'SECCION-B' })],'b.xlsx');
  const groups = consolidateGradeRecords([...a.data,...b.data]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].nota, null);
  assert.deepEqual(groups[0].nrcs,['SECCION-A','SECCION-B']);
  assert.deepEqual(groups[0].evaluaciones.map(e => [e.archivo,e.fila,e.nota]),[['a.xlsx',2,4],['b.xlsx',2,6]]);
  const r = consult([row(),row('KINE1032',{ NRC:'SECCION-B' })]);
  assert.equal(r.components.repetition.value,null);
  assert.match(r.components.repetition.excluidos[0].motivo,/Varios NRC/);
});

test('Ponderación parcial, redondeo y trazabilidad sin fusionar oportunidades distintas', () => {
  const r = consult([row('KINE1032',{ NOTA:3.5, PESO:40 }), row('KINE1032',{ NOTA:4.3, PESO:60, IDNOTA:'EV2' }),
    row('KINE1032',{ OPORTUNIDAD:2, PERIODO:202310, NOTA:5 })]);
  const grades = r.components.performance.incluidos;
  assert.deepEqual(grades.map(g => g.nota),[4,5]);
  assert.equal(grades[0].evaluaciones.length,2);
  assert.equal(r.components.approvalRate.value,1);
  assert.equal(r.components.repetition.value,0.5);
  assert.equal(r.components.criticality.value,1);
  assert.equal(r.courseBreakdown[0].registros.length,2);
});

test('El período especial conserva el código original y queda fuera de la permanencia', () => {
  const r = consult([row(),row('KINE1032',{ PERIODO:202215 })]);
  assert.equal(r.components.permanence.value,null);
  assert.equal(r.components.permanence.incluidos.length,1);
  const special = r.components.permanence.excluidos[0].registro;
  assert.equal(special.periodo,'202215');
  assert.equal(special.semestre,null);
  assert.equal(r.components.performance.incluidos.length,2);
});

test('Catálogo de criticidad 2015 y referencia 2025–2026 sin peso provisional', () => {
  const catalogs = { 2025:[{ codigo:'KINE1034', criticidad:'alta', estado:'confirmada', fuente:'Referencia sintética' }] };
  assert.equal(criticalityForPlan('2015',historical,{}).size, 10);
  assert.equal(consult([row('KINE1034')],'2025',catalogs).components.criticality.weight,0);
  const newer = consult([row('KINE1038')],'2026',catalogs);
  assert.equal(newer.courseBreakdown[0].criticidad.estado,'provisional por equivalencia');
  assert.match(newer.courseBreakdown[0].criticidad.fuente,/fila 30/);
  assert.equal(newer.components.criticality.aporte,null);
  assert.equal(consult([row('KINE1034')],'2026',catalogs).excluded.length,1);
  for (const bad of ['',-1,'#VALUE!']) {
    assert.equal(criticalityIndex([{ codigo:'A', Porcentaje_4:bad }],true).get('A').puntaje,null);
  }
  assert.equal(criticalityIndex([{ codigo:'A', Porcentaje_4:0 }],true).get('A').puntaje,1);
});

test('La procedencia distingue ausencia de archivo, cruce faltante, error de Excel y localidad disponible', () => {
  const data = workbook([['Categorías'],[],['RUT','CIUDAD ORIGEN','REGIÓN'],
    ['DE.MO01-X','error','error'],['DEMO02','','Región de prueba'],['DEMO03','Ciudad de prueba','Región de prueba'],
    ['DEMO04','una / otra','Región de prueba']], 'origen.xlsx', ['B4','C4']).data;
  assert.equal(getOrigin(null,'DEMO01').estado,'sin archivo');
  assert.equal(getOrigin(data,'DEMO09').estado,'sin cruce');
  for (const id of ['DEMO01','DEMO02','DEMO04']) assert.equal(getOrigin(data,id).estado,'sin dato');
  assert.equal(getOrigin(data,'DEMO03').estado,'disponible');
  assert.equal(getOrigin([...data,{ ...data[2], ciudad:'Otro lugar' }],'DEMO03').estado,'sin dato');
});

test('Excel, CSV y JSON comparten la identificación de ramo, pesos y oportunidad', async () => {
  const csv = '\uFEFF' + headers.join(';') + '\n' + row('KINE1032',{ NOTA:'5,6' }).join(';');
  const obj = Object.fromEntries(headers.map((h,i) => [h,row()[i]]));
  const parsed = await Promise.all([parseFile(new File([csv],'datos.csv')),parseFile(new File([JSON.stringify([obj])],'datos.json'))]);
  for (const p of parsed) {
    const [r] = consolidateGradeRecords(p.data);
    assert.equal(r.nota,5.6);
    assert.equal(r.codigoAsignatura,'KINE1032');
    assert.equal(r.evaluaciones[0].idnota,'EV1');
  }
});

test('Línea base 9cb817d y conciliación sin normalizar el subtotal a cien', () => {
  // El flujo anterior emparejaba el bloque semestral completo y aplicaba criticidad mínima.
  const oldPoints = [25,16,20,10,2,3,5];
  assert.equal(oldPoints.reduce((a,b) => a+b),81);
  const r = consult([row()]);
  assert.deepEqual(Object.values(r.components).map(c => c.aporte),[25,16,20,10,10,3,null]);
  assert.equal(r.subtotal,84);
  assert.equal(r.totalScore,null);
  assert.equal(r.level,'No comparable');
  // Control matemático completo e independiente de cualquier estudiante o regla demográfica.
  const weights = Object.values(r.components).map(c => c.weight);
  const inputs = [0.44,0.73,0.81,0.55,0.29,0.60,0.20];
  const fixture = Object.fromEntries(weights.map((w,i) => [i,{ aporte:inputs[i]*w*100 }]));
  assert.ok(Math.abs(reconcileComponents(fixture).totalScore - 57.2) < 1e-10);
  assert.equal(reconcileComponents(fixture,false).totalScore,null);
  const incomplete = { ...fixture };
  delete incomplete[2];
  assert.equal(reconcileComponents(incomplete).totalScore,null);
});
function selectResidence(data, id = 'DEMO01', manual) {
  return effectiveResidence(automaticResidence(getStudentRecords(data ?? [],id), data !== null), manual);
}
function scoreWith(residence, rows = [row()]) {
  const records = consolidateGradeRecords(workbook([headers, ...rows]).data);
  return calculateExitIndicatorWithAudit(enrichGradesWithTraza(records, plans['2015']),
    criticalityForPlan('2015', historical, {}), plans['2015'], residence);
}
test('Residencia de origen automática por comuna y RUT, con una diferencia exacta de cinco puntos', () => {
  for (const [place,inside] of [['Viña del Mar',true],[' valparaiso ',true],['Concon',true],['QUILPUE',true],
    ['Villa Alemana',true],['Quillota',false],['San Antonio',false],['Santiago',false],['05103',true]]) {
    const data = workbook([['RUT','COMUNA DE RESIDENCIA ACTUAL','CIUDAD ORIGEN','REGIÓN'],
      ['DE.MO01-X','Santiago',place,'']]).data;
    const effective = selectResidence(data);
    const result = scoreWith(effective);
    assert.equal(effective.fuente,'Excel');
    assert.equal(effective.dentro,inside);
    assert.equal(result.components.demographic.weight,0.05);
    assert.equal(result.components.demographic.aporte,inside ? 5 : 0);
    assert.equal(result.subtotalAcademico,84);
    assert.equal(result.totalScore,inside ? 89 : 84);
    assert.equal(result.components.demographic.residencia.registros[0].fila,2);
  }
});

test('Residencia pendiente por falta de campo, cruce, vacío, texto desconocido, error o contradicción', () => {
  const h = ['RUT','COMUNA DE RESIDENCIA DE ORIGEN'];
  const currentOnly = workbook([['RUT','COMUNA DE RESIDENCIA ACTUAL','REGIÓN'],['DEMO01','Viña del Mar','Valparaíso']]).data;
  const cases = [
    [null,'sin archivo'],[currentOnly,'sin columna'],[workbook([h,['DEMO02','Quilpué']]).data,'sin cruce'],
    [workbook([h,['DEMO01','']]).data,'sin dato'],[workbook([h,['DEMO01','Viñña del Mar']]).data,'comuna sin identificar'],
    [workbook([h,['DEMO01','Valparaíso']], 'res.xlsx',['B2']).data,'error de Excel'],
    [workbook([h,['DEMO01','Concón'],['DEMO01','Quilpué']]).data,'contradictoria'],
    [workbook([h,['DEMO01','Concón'],['DEMO01','Quillota']]).data,'contradictoria']
  ];
  for (const [data,estado] of cases) {
    const effective = selectResidence(data);
    const result = scoreWith(effective);
    assert.equal(effective.estado,estado);
    assert.equal(result.components.demographic.aporte,null);
    assert.equal(result.totalScore,null);
    assert.equal(result.subtotalAcademico,84);
  }
});

test('La edición manual funciona sin Excel y prevalece hasta volver al dato automático', () => {
  assert.equal(scoreWith(selectResidence(null,'DEMO01',false)).totalScore,84);
  const data = workbook([['RUT','COMUNA DE ORIGEN'],['DEMO01','Concón']]).data;
  const automatic = selectResidence(data);
  const manual = effectiveResidence(automatic,false);
  assert.equal(manual.fuente,'Manual');
  assert.equal(scoreWith(manual).totalScore,84);
  assert.equal(scoreWith(effectiveResidence(automatic,null)).totalScore,89);
  assert.equal(automatic.dentro,true);
});

test('Se localiza la hoja por sus encabezados y se conserva la fila de residencia', () => {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([['Portada']]),'Inicio');
  XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([['Resumen'],[],['RUT','COMUNA DE RESIDENCIA DE ORIGEN'],['DEMO01','Valparaíso']]),'Residencias');
  const data = parseWorkbook(XLSX.write(wb,{type:'buffer',bookType:'xlsx'}),'prueba.xlsx','origin').data;
  const [trace] = selectResidence(data).registros;
  assert.equal(trace.hoja,'Residencias');
  assert.equal(trace.fila,4);
});

test('Los parciales se promedian por sección sin adjudicar el intento ni resolverlo mediante residencia', () => {
  const rows = [row('KINE1032',{ NRC:'A', IDNOTA:'P1',PESO:25,NOTA:2 }),
    row('KINE1032',{ NRC:'A', IDNOTA:'P2',PESO:75,NOTA:6 }),
    row('KINE1032',{ NRC:'B', IDNOTA:'P1',PESO:50,NOTA:4 }),
    row('KINE1032',{ NRC:'B', IDNOTA:'P2',PESO:50,NOTA:4 }),
    row('KINE1032',{ NRC:'A', OPORTUNIDAD:2,NOTA:6 })];
  const result = scoreWith(selectResidence(null,'DEMO01',true), rows);
  const {registro,motivo} = result.excluded[0];
  assert.match(motivo,/Varios NRC/);
  assert.equal(registro.nombreMalla,'Neurofisiología');
  assert.equal(registro.nota,null);
  assert.deepEqual(registro.secciones.map(s=>[s.nrc,s.nota,s.evaluaciones.length]),[['A',5,2],['B',4,2]]);
  assert.equal(result.components.repetition.incluidos.length,1);
  assert.equal(result.components.repetition.incluidos[0].oportunidad,2);
  assert.equal(result.components.demographic.aporte,5);
  assert.equal(result.afectadosNrc.length,6);
  assert.equal(result.totalScore,null);
});


test('Referencia protegida: hojas y columnas reordenadas, dos parciales y perfil residencial', () => {
  const h = ['ASIGNATURA','OPORTUNIDAD','PERIODO','RUT','CURSO','NRC','PESO','IDNOTA','MATERIA','NOTA'];
  const table = [['Consolidado histórico'],[],h,
    ['Neurofisiología',1,202210,'DEMO01',1032,'A',25,'E1','KINE',2],
    ['Neurofisiología',1,202210,'DEMO01',1032,'A',75,'E2','KINE',6]];
  const parsed = workbook(table,'archivo-renombrado.xlsx');
  const records = enrichGradesWithTraza(consolidateGradeRecords(parsed.data),plans['2015']);
  const r = calculateExitIndicatorWithAudit(records,criticalityForPlan('2015',historical,{}),plans['2015'],selectResidence(null,'DEMO01',true));
  assert.equal(records[0].nota,5);
  assert.deepEqual(records[0].evaluaciones.map(e=>e.fila),[4,5]);
  assert.ok(Math.abs(r.totalScore - (25 + 100/7 + 20 + 10 + 10 + 3 + 5)) < 1e-10);
});

test('Encabezado posterior a 30 filas; los títulos de bloque son texto informativo', () => {
  const table = Array.from({length:38},(_,i)=>[i===21 ? 'NOTAS PARCIALES' : 'Título de prueba']);
  table.push(headers,row());
  assert.equal(workbook(table).data[0].fila,40);
});

test('Dos encabezados compatibles en la misma hoja se notifican antes de incorporar datos', () => {
  assert.throws(()=>workbook([['Período de prueba'],headers,row(),[],['Otro período'],headers,row()]),/varias|más de un|múltipl/i);
});

test('Columnas obligatorias ausentes y NOTA duplicada tienen un diagnóstico específico', () => {
  for (const field of ['RUT','PERIODO','NRC','MATERIA','CURSO','ASIGNATURA','IDNOTA','PESO','NOTA','OPORTUNIDAD']) {
    const n = headers.indexOf(field);
    assert.throws(()=>workbook([headers.filter((_,i)=>i!==n),row().filter((_,i)=>i!==n)]), new RegExp(field,'i'));
  }
  assert.throws(()=>workbook([[...headers,'NOTA'],[...row(),4]]),/NOTA/i);
});

test('NSP explícito aporta 1,0 por evaluación; no se infiere de un 1,0, vacío o texto ajeno', () => {
  const first = row('KINE1032',{NOTA:' nsp ',IDNOTA:'P1',PESO:50});
  const second = row('KINE1032',{NOTA:6,IDNOTA:'P2',PESO:50});
  const [attempt] = consolidateGradeRecords(workbook([headers,first,second]).data);
  assert.equal(attempt.nota,3.5);
  assert.equal(attempt.evaluaciones[0].nsp,true);
  assert.equal(attempt.evaluaciones[0].nota,1);
  for (const [grade,expected] of [[1,1],['',null]]) {
    const r = workbook([[...headers,'NOMBRE_1'],[...row('KINE1032',{NOTA:grade}),'NSP']]).data[0];
    assert.equal(r.nota,expected);
    assert.equal(r.nsp,false);
  }
  const explicit = workbook([[...headers,'ESTADO EVALUACIÓN'],[...row('KINE1032',{NOTA:''}),'NSP']]).data[0];
  assert.equal(explicit.nota,1);
  assert.equal(explicit.nsp,true);
});

test('Secciones documentadas en la fila no asignan un resultado oficial ni se trasladan de período', () => {
  const h = [...headers,'TIPO DE SECCIÓN'];
  const rows = [h,[...row('KINE1032',{NRC:'A'}),'Teoría'],[...row('KINE1032',{NRC:'B'}),'Laboratorio'],
    [...row('KINE1032',{NRC:'A',PERIODO:202310}),'Taller']];
  const [conflict, next] = consolidateGradeRecords(workbook(rows).data);
  assert.equal(conflict.nota,null);
  assert.deepEqual(conflict.secciones.map(s=>s.tipos),[['Teoría'],['Laboratorio']]);
  assert.deepEqual(next.secciones[0].tipos,['Taller']);
});

test('La carga sociodemográfica conserva exclusivamente los campos utilizados', () => {
  const data = workbook([['CIUDAD ORIGEN','RUT','NOMBRE','DISCAPACIDAD','TRATAMIENTO SALUD MENTAL'],
    ['Concón','DEMO01','Campo ficticio descartado','Campo ficticio descartado','Campo ficticio descartado']]).data;
  assert.deepEqual(Object.keys(data[0]).sort(), ['rut','residencias','ciudad','region','archivo','hoja','fila'].sort());
  assert.ok(!JSON.stringify(data).includes('descartado'));
});



test('El borrador informa avance observado y recomienda revisar la evidencia de cada estudiante', async () => {
  const { buildDraft } = await import('./src/utils/informe.js');
  const result = consult([row('KINE1032',{NOTA:3.2}),row('KINE1032',{PERIODO:202310,NRC:'B'}),
    row('KINE1032',{PERIODO:202310,NRC:'C'})]);
  const draft = buildDraft(result);
  assert.match(draft.sections[0].lines.join(' '),/1 de 46/);
  assert.match(draft.sections[1].lines.join(' '),/KINE1032.*5\/5/);
  assert.match(draft.sections[2].lines.join(' '),/202310.*oportunidad 1.*B, C/);
  assert.match(draft.recommendations.join(' '),/202210.*3,2/);
  assert.match(draft.recommendations.join(' '),/acta.*202310/i);
  assert.match(draft.recommendations.join(' '),/residencia/i);
});
test('El borrador conserva criticidad pendiente por plan y un historial sin intentos admisibles', async () => {
  const { buildDraft } = await import('./src/utils/informe.js');
  const missing = buildDraft(consult([row('KINE1011')],'2025'));
  assert.doesNotMatch(missing.sections[2].lines.join(' '),/criticidad/i);
  assert.doesNotMatch(missing.recommendations.join(' '),/criticidad/i);
  assert.doesNotMatch(missing.sections[1].lines.join(' '),/KINE1011.*\d\/5/);
  const empty = buildDraft(consult([row('ZZZZ9999')],'2026'));
  assert.match(empty.sections[0].lines.join(' '),/0 de 44/);
  assert.match(empty.sections[2].lines.join(' '),/ZZZZ9999/);
  assert.match(empty.recommendations.join(' '),/ZZZZ9999/);
});

test('Los consejos del panel distinguen un promedio parcial bajo de una reprobación oficial', async () => {
  const { generateRecommendations } = await import('./src/utils/recommendations.js');
  const r = scoreWith(selectResidence(null,'DEMO01',true),[row('KINE1032',{ NOTA:3.2 })]);
  const recs = generateRecommendations(r, r.components.performance.incluidos);
  const actions = recs.find(group => group.category === 'Tasa de Aprobación').actions.join(' ');
  assert.doesNotMatch(actions,/asignaturas reprobadas|retomar estas asignaturas/i);
  assert.match(actions,/parcial/i);
});

test('Origen alternativo por estudiante cuando el Excel solo consigna residencia actual', () => {
  const data = workbook([['RUT','COMUNA DE RESIDENCIA ACTUAL'],['DEMO01','Concón'],['DEMO02','Quillota']]).data;
  const a = selectResidence(data);
  assert.equal(a.estado,'sin columna');
  assert.equal(scoreWith(effectiveResidence(a,true)).totalScore,89);
  assert.equal(scoreWith(effectiveResidence(a,false)).totalScore,84);
  assert.equal(scoreWith(effectiveResidence(a,null)).totalScore,null);
  assert.equal(selectResidence(data,'DEMO02').dentro,null);
});

test('La región sola no acredita la comuna y dos columnas de origen discordantes quedan pendientes', () => {
  const region = workbook([['RUT','REGIÓN'],['DEMO01','Valparaíso']]).data;
  assert.equal(selectResidence(region).dentro,null);
  const data = workbook([['RUT','CIUDAD ORIGEN','COMUNA DE ORIGEN'],['DEMO01','Quillota','Viña del Mar']]).data;
  assert.equal(selectResidence(data).estado,'contradictoria');
});

test('El indicador académico se obtiene con una asignatura y su escala excluye residencia y pesos pendientes', () => {
  const inside = scoreWith(selectResidence(null,'DEMO01',true));
  const outside = scoreWith(selectResidence(null,'DEMO01',false));
  assert.equal(inside.academicIndicator.points,84);
  assert.equal(inside.academicIndicator.maximum,95);
  assert.deepEqual(inside.academicIndicator,outside.academicIndicator);
  const partial = consult([row('FG1'),row('ZZZZ9999')]);
  assert.equal(partial.totalScore,null);
  assert.equal(partial.academicIndicator.maximum,85);
  assert.equal(partial.academicIndicator.points,partial.subtotalAcademico);
  assert.equal(consult([row('ZZZZ9999')]).academicIndicator.points,null);
});

test('La comparación temporal usa el intervalo registrado, incluye huecos y avisa solo al superar 14 semestres', () => {
  const start = row('KINE1032',{ PERIODO:201810 });
  const atLimit = consult([start,row('KINE1032',{ PERIODO:202420 })]).trajectory;
  assert.equal(atLimit.elapsed,14);
  assert.equal(atLimit.overSevenYears,false);
  const longer = consult([start,row('ZZZZ9999',{ PERIODO:202510 })]).trajectory;
  assert.equal(longer.elapsed,15);
  assert.equal(longer.overSevenYears,true);
  assert.equal(longer.activeTerms,2);
  assert.equal(longer.planTerms,10);
  const special = consult([row('KINE1032',{ PERIODO:202215 })]).trajectory;
  assert.equal(special.elapsed,null);
  assert.equal(special.unplaced,true);
});

test('Un semestre curricular requiere evidencia parcial suficiente para cada ramo distinto del semestre elegido', () => {
  const first = plans['2015'].semestres[0].asignaturas;
  const rows = first.map(c => row(c.codigo,{ NOTA:4.5 }));
  assert.equal(consult(rows).trajectory.covered,1);
  assert.equal(consult([...rows.slice(1),rows[1]]).trajectory.covered,0);
  assert.equal(consult([row('ZZZZ9999')]).trajectory.covered,null);
  const conflict = [...rows,[...rows[0]]];
  conflict.at(-1)[headers.indexOf('NRC')]='SEGUNDA';
  assert.equal(consult(conflict).trajectory.covered,0);
  assert.equal(consult([row('FG1')],'2026').trajectory.semesters.find(s=>s.semester===7).evaluated,1);
});

test('El promedio da un voto por intento redondeado y el resumen para copiar usa exclusivamente evidencia académica', async () => {
  const { studentSummary } = await import('./src/utils/seguimiento.js');
  const r = consult([row('KINE1032',{NOTA:1,PESO:25}),row('KINE1032',{NOTA:5,PESO:75,IDNOTA:'E2'}),
    row('KINE1032',{NOTA:2,OPORTUNIDAD:2}),row('ZZZZ9999')]);
  assert.equal(r.stats.averageGrade,'3.00');
  assert.equal(r.academicIndicator.gradeSum,6);
  const summary = studentSummary(r);
  assert.match(summary,/3 intentos/);
  assert.match(summary,/2 asignaturas/);
  assert.match(summary,/3,87/);
  assert.doesNotMatch(summary,/residencia|no comparable|retirado|excluido|faltan|DEMO01/i);
});

test('Una trayectoria inicial con seis intentos conserva el promedio y el puntaje en el borrador', async () => {
  const { buildDraft } = await import('./src/utils/informe.js');
  const { studentSummary } = await import('./src/utils/seguimiento.js');
  const cases = [
    ['QUIM1012', 1.5], ['ANAT1001', 2.1], ['FIPL1300', 2.7],
    ['KINE1010', 3.2], ['KINE1021', 2.3], ['QUIM1012', 4.0]
  ];
  const rows = cases.map(([code, nota], i) => row(code, {
    NOTA: nota, PERIODO: i < 4 ? 202410 : 202420, OPORTUNIDAD: i === 5 ? 2 : 1
  }));
  const result = consult([...rows, row('ZZZZ9999', { PERIODO: 202420 })]);
  assert.equal(result.stats.averageGrade, '2.63');
  assert.equal(result.stats.approvedCourses, 1);
  assert.equal(result.academicIndicator.points.toFixed(2), '52.02');
  assert.equal(result.academicIndicator.maximum, 95);
  assert.equal(result.trajectory.elapsed, 2);
  assert.equal(result.trajectory.covered, 0);
  assert.match(studentSummary(result), /52,02 de 95 puntos/);
  assert.equal(buildDraft(result).sections[0].lines[0], studentSummary(result));
});

test('En 2025 y 2026 la criticidad queda fuera y la residencia vale exactamente cinco puntos', () => {
  for (const [id, course] of [['2025','KINE1011'],['2026','KINE1014']]) {
    const calculate = origin => consult([row(course)], id, {}, selectResidence(null,'DEMO01',origin));
    const academic = calculate(null), inside = calculate(true), outside = calculate(false);
    assert.equal(academic.components.criticality.weight, 0);
    assert.equal(academic.components.criticality.aporte, null);
    const expected = (25 + 16 + 20 + 10 + 1) * 95 / 85;
    assert.ok(Math.abs(academic.exitIndicator.points - expected) < 1e-10);
    assert.equal(academic.exitIndicator.maximum, 95);
    assert.equal(inside.exitIndicator.maximum, 100);
    assert.equal(outside.exitIndicator.maximum, 100);
    assert.equal(inside.exitIndicator.points - outside.exitIndicator.points, 5);
    assert.equal(inside.totalScore, inside.exitIndicator.points);
    assert.equal(outside.exitIndicator.points, academic.exitIndicator.points);
    assert.equal(inside.stats.averageGrade, outside.stats.averageGrade);
  }
});

test('La residencia actualiza también el resultado parcial y nunca crea un puntaje sin notas', async () => {
  const { studentSummary } = await import('./src/utils/seguimiento.js');
  const rows = [row(), row('ZZZZ9999')];
  const inside = scoreWith(selectResidence(null,'DEMO01',true), rows);
  const outside = scoreWith(selectResidence(null,'DEMO01',false), rows);
  assert.deepEqual(inside.exitIndicator, { points: 89, maximum: 100 });
  assert.deepEqual(outside.exitIndicator, { points: 84, maximum: 100 });
  assert.match(studentSummary(inside), /89 de 100/);
  assert.match(studentSummary(outside), /84 de 100/);
  assert.equal(inside.totalScore, null);
  assert.equal(scoreWith(selectResidence(null,'DEMO01',true), [row('ZZZZ9999')]).exitIndicator.points, null);
});

test('La selección de criticidad por malla pondera los ramos elegidos con notas y cuenta cada código una vez', () => {
  const manual = {
    2025: { KINE1011: 4, FG1: 2 },
    2026: { KINE1014: 5 }
  };
  const rows = [row('KINE1011'), row('KINE1011', { PERIODO: 202310, OPORTUNIDAD: 2 }),
    row('FG1'), row('KINE1034')];
  const residence = selectResidence(null,'DEMO01',true);
  const selected = consult(rows, '2025', {}, residence, manual);
  const unaffected = consult(rows, '2025', {}, residence);
  assert.equal(selected.components.criticality.weight, 0.1);
  assert.equal(selected.components.criticality.aporte, 6);
  assert.deepEqual(selected.components.criticality.incluidos.map(r => r.codigoMalla), ['KINE1011','KINE1011','FG1']);
  assert.equal(selected.components.criticality.excluidos.length, 1);
  assert.equal(selected.exitIndicator.maximum, 100);
  assert.equal(selected.components.demographic.aporte, 5);
  assert.deepEqual(selected.stats, unaffected.stats);
  assert.equal(consult([row('KINE1034')], '2025', {}, residence, manual).components.criticality.weight, 0);
  assert.equal(consult([row('KINE1014')], '2026', {}, residence, manual).components.criticality.aporte, 10);
  assert.equal(consult([row('FG1')], '2026', {}, residence, manual).components.criticality.weight, 0);
});

test('La selección manual no cambia el catálogo de 2015 y el informe distingue las asignaturas elegidas', async () => {
  const { buildDraft } = await import('./src/utils/informe.js');
  const history = [row('KINE1032'), row('FG1')];
  const manual = { 2015: { FG1: 5 }, 2025: { KINE1011: 3 } };
  assert.equal(consult(history, '2015', {}, undefined, manual).components.criticality.aporte, 10);
  const result = consult([row('KINE1011'), row('FG1')], '2025', {}, undefined, manual);
  const draft = buildDraft(result);
  assert.match(draft.sections[1].lines.join(' '), /KINE1011.*3\/5.*Selección manual/);
  assert.doesNotMatch(draft.sections[2].lines.join(' '), /FG1.*criticidad/i);
});

test('La malla 2015 calcula el aporte solo con códigos catalogados y con notas utilizables', () => {
  const result = consult([row('KINE1032'), row('KINE1032', { PERIODO:202310, OPORTUNIDAD:2 }),
    row('FIHB1400'), row('FG1')]);
  const critical = result.components.criticality;
  assert.ok(Math.abs(critical.aporte - 8) < 1e-10);
  assert.equal(critical.weight, 0.10);
  assert.deepEqual(critical.incluidos.map(r => r.codigoMalla), ['KINE1032','KINE1032','FIHB1400']);
  assert.deepEqual(critical.excluidos.map(({registro}) => registro.codigoMalla), ['FG1']);
  assert.equal(result.exitIndicator.maximum, 95);
  const noMatch = consult([row('FG1')]);
  assert.equal(noMatch.components.criticality.aporte, null);
  assert.equal(noMatch.components.criticality.withoutEvidence, true);
  assert.equal(noMatch.exitIndicator.maximum, 85);
});

test('El diagnóstico distingue notas de otros planes de intentos sin nota utilizable', async () => {
  const { studentSummary } = await import('./src/utils/seguimiento.js');
  const oldPlan = consult([row('ZZZZ9999', { NOTA:4.8 }), row('ZZZZ9998', { NOTA:5.2 })]);
  assert.deepEqual(oldPlan.coverage, { total:2, included:0, withGrade:2, withoutMatch:2 });
  assert.equal(oldPlan.exitIndicator.points,null);
  assert.match(studentSummary(oldPlan),/2 intentos evaluados.*malla 2015 requiere confirmar/);
  const unreadable = consult([row('KINE1032', { NOTA:'' })]);
  assert.deepEqual(unreadable.coverage, { total:1, included:0, withGrade:0, withoutMatch:0 });
  assert.match(studentSummary(unreadable),/1 intento.*revisión de las evaluaciones/);
  const mixed = consult([row('KINE1032'),row('ZZZZ9999'),row('ZZZZ9998', { NOTA:'' })]);
  assert.deepEqual(mixed.coverage,{ total:3,included:1,withGrade:2,withoutMatch:1 });
  assert.equal(mixed.exitIndicator.points,84);
});

test('El indicador del historial se obtiene con la misma escala en cada malla y conserva el cálculo curricular aparte', () => {
  const rows = [row('ZZZZ9999',{NOTA:5.6}), row('KINE1032',{NOTA:2}),
    row('KINE1032',{NOTA:4, PERIODO:202310, OPORTUNIDAD:2}), row('KINE1031',{NOTA:''})];
  const inside = selectResidence(null,'DEMO01',true);
  const result = consult(rows,'2015',{},inside);
  assert.equal(result.history.attempts,3);
  assert.equal(result.history.totalCourses,2);
  assert.equal(result.history.averageGrade,'3.87');
  assert.equal(result.history.indicator.maximum,80);
  assert.deepEqual(result.history.indicator,consult(rows,'2025',{},inside).history.indicator);
  assert.deepEqual(result.history.indicator,consult(rows,'2026',{},inside).history.indicator);
  const outside=consult(rows,'2026',{},selectResidence(null,'DEMO01',false)).history.indicator;
  assert.ok(Math.abs(result.history.indicator.points-outside.points-5)<1e-10);
  assert.equal(result.academicIndicator.attempts,2);
  const missing = consult([row('KINE1032',{NOTA:''})],'2015',{},inside);
  assert.deepEqual(missing.history.indicator,{points:null,maximum:0});
});

test('Las abreviaturas y las erratas proponen equivalencias por malla y la confirmación es reversible', () => {
  const raw = consolidateGradeRecords(workbook([headers,
    row('ZZZZ9000',{ASIGNATURA:'FISIOLOGÍA CLÍNICA DEL EJERC'}), row('ZZZZ9001',{ASIGNATURA:'NEUROFISIOLOJIA'}),
    row('ZZZZ9002',{ASIGNATURA:'Práctica Integrada II'}), row('KINE1040',{ASIGNATURA:'Nombre con error de captura'})]).data);
  const [short, typo, ordinal, exact] = enrichGradesWithTraza(raw, plans['2015']);
  assert.equal(short.enMalla,false);
  assert.equal(short.mapping.candidates[0].course.codigo,'KINE1062');
  assert.equal(typo.mapping.candidates[0].course.codigo,'KINE1032');
  assert.deepEqual(ordinal.mapping.candidates.map(c => c.course.codigo),['KINE1050']);
  assert.equal(exact.mapping.status,'codigo');
  const chosen = new Map([[short.mapping.key,'KINE1062']]);
  const enriched=enrichGradesWithTraza(raw,plans['2015'],chosen);
  assert.equal(enriched[0].mapping.status,'confirmada');
  assert.equal(enriched[0].codigoMalla,'KINE1062');
  const before = calculateExitIndicatorWithAudit(enrichGradesWithTraza(raw,plans['2015']), undefined, plans['2015']);
  const after = calculateExitIndicatorWithAudit(enriched, undefined, plans['2015']);
  assert.deepEqual(before.history.indicator, after.history.indicator);
  assert.equal(after.coverage.included, before.coverage.included + 1);
  assert.equal(enrichGradesWithTraza(raw,plans['2025'],chosen)[0].enMalla,false);
  assert.equal(enrichGradesWithTraza(raw,plans['2015'])[0].enMalla,false);
});

test('Una coincidencia ambigua se muestra y un código oficial ocupado no se fusiona con otro', () => {
  const raw = consolidateGradeRecords(workbook([headers,
    row('ZZZZ9000',{ASIGNATURA:'Formación General'}), row('ZZZZ9001',{ASIGNATURA:'Neurofisiología'}), row('KINE1032')]).data);
  const [generic, near] = enrichGradesWithTraza(raw,plans['2015']);
  assert.equal(generic.mapping.candidates.length,4);
  assert.equal(near.mapping.status,'sugerida');
  assert.equal(generic.enMalla,false);
  assert.ok(near.mapping.candidates[0].occupied);
  const chosen=new Map([[near.mapping.key,'KINE1032']]);
  assert.equal(enrichGradesWithTraza(raw,plans['2015'],chosen)[1].enMalla,false);
});

test('El informe para el estudiante cubre toda la malla y distingue notas parciales de registros por revisar', async () => {
  const { buildStudentReport, studentReportText } = await import('./src/utils/informeEstudiante.js');
  const result = consult([
    row('KINE1032',{NOTA:4.5}),row('KINE1032',{PERIODO:202310,OPORTUNIDAD:2,NOTA:3.5}),
    row('KINE1062',{NOTA:3.2}),row('KINE1071',{NOTA:''}),row('ZZZZ9999',{NOTA:4.7})
  ]);
  const report = buildStudentReport(result,plans['2015']);
  assert.deepEqual(report.counts,{threshold:1, below:1, review:1, missing:43});
  assert.equal(report.pending,45);
  assert.equal(report.semesters.length,10);
  assert.equal(report.unmatchedAttempts,1);
  const text = studentReportText(report,'DEMO01','Revisa tus actas.');
  assert.match(text,/Tu avance en Kinesiología/);
  assert.match(text,/45 de 46/);
  assert.match(text,/KINE1062.*Bajo 4,0/);
  assert.match(text,/KINE1071.*Por revisar/);
  assert.match(text,/KINE1101.*Sin nota vinculada/);
  assert.match(text,/Revisa tus actas/);
  assert.doesNotMatch(text,/ramos aprobados|ramos reprobados/i);
});
