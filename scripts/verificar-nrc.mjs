import { automaticResidence } from '../src/utils/residencia.js';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import * as XLSX from 'xlsx';
import { consolidateGradeRecords, parseWorkbook } from '../src/utils/parsers.js';
import { enrichGradesWithTraza } from '../src/utils/mallaIndex.js';
import plans from '../src/data/planes.json' with { type: 'json' };

// Uso: node scripts/verificar-nrc.mjs <carpeta de originales>. Salida exclusivamente agregada.
const filename = 'KINESIOLOGÍA CONSOLIDADO_NOTAS_PARCIALES_2018-2025.xlsx';
const bytes = readFileSync(join(process.argv[2], filename));
const hash = createHash('sha256').update(bytes).digest('hex');
const trim = v => String(v ?? '').trim();
const compact = v => trim(v).toUpperCase().normalize('NFD').replace(/[^A-Z0-9]/g,'');
function summarize(label, groups) {
  const conflicts = groups.filter(g => g.nrcs.length > 1);
  const n = list => list.reduce((a,g) => a + g.filas, 0);
  console.log(label, { filas: n(groups), grupos: groups.length, gruposMultiNRC: conflicts.length, filasAfectadas: n(conflicts) });
}

function countByKey(rows, keyOf, sectionOf) {
  const groups = new Map();
  for (const row of rows) {
    const id = JSON.stringify(keyOf(row));
    if (!groups.has(id)) groups.set(id,{ nrcs:new Set(), filas:0 });
    const group = groups.get(id);
    group.filas++;
    const nrc = trim(sectionOf(row));
    if (nrc) group.nrcs.add(nrc);
  }
  return Array.from(groups.values(), g => ({ ...g,nrcs:[...g.nrcs] }));
}

function readRaw() {
  const wb = XLSX.read(bytes,{ type:'buffer',sheets:0 });
  const sheet = wb.SheetNames[0];
  console.log('Hoja y huella',sheet,hash);
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheet],{ defval:'' });
  const raw = r => [r.RUT,r.PERIODO,r.MATERIA,r.CURSO,r.OPORTUNIDAD];
  const normalized = r => [trim(r.RUT).toUpperCase().replace(/[.\s]/g,'').split('-')[0],trim(r.PERIODO),
    compact(r.MATERIA)+compact(r.CURSO),Number(r.OPORTUNIDAD)];
  summarize('Celdas sin normalizar',countByKey(rows,raw,r=>r.NRC));
  const stages = [
    ['RUT normalizado', r => [normalized(r)[0],r.PERIODO,r.MATERIA,r.CURSO,r.OPORTUNIDAD]],
    ['PERIODO como texto original', r => [normalized(r)[0],trim(r.PERIODO),r.MATERIA,r.CURSO,r.OPORTUNIDAD]],
    ['Solo CURSO convertido a texto', r => [normalized(r)[0],trim(r.PERIODO),r.MATERIA,String(r.CURSO),r.OPORTUNIDAD]],
    ['Tipos de MATERIA y CURSO convertidos a texto', r => [normalized(r)[0],trim(r.PERIODO),String(r.MATERIA),String(r.CURSO),r.OPORTUNIDAD]],
    ['MATERIA y CURSO como texto normalizado', r => [normalized(r)[0],trim(r.PERIODO),compact(r.MATERIA),compact(r.CURSO),r.OPORTUNIDAD]],
    ['Código concatenado',r => [...normalized(r).slice(0,3),r.OPORTUNIDAD]]
  ];
  for (const [label,fn] of stages) summarize(label,countByKey(rows,fn,r=>r.NRC));
  summarize('Clave normalizada independiente',countByKey(rows,normalized,r=>r.NRC));
}
readRaw();
const imported = parseWorkbook(bytes,filename,'grades').data;
summarize('Filas del importador',countByKey(imported,r=>[r.rut,r.periodo,r.codigoAsignatura,r.oportunidad],r=>r.nrc));
const groups = consolidateGradeRecords(imported);
const metrics = rows => rows.map(g => ({ nrcs:g.nrcs, filas:g.evaluaciones.length }));
summarize('Claves después de consolidar',metrics(groups));
console.log('Secciones conservadas',groups.reduce((sum,g)=>sum+g.secciones.length,0));
summarize('Elegibles antes de mapear',metrics(groups.filter(g=>!g.motivos.length)));
summarize('Elegibilidad excluida antes de mapear',metrics(groups.filter(g=>g.motivos.length)));
for (const [id,plan] of Object.entries(plans)) {
  const mapped = enrichGradesWithTraza(groups,plan).filter(g=>g.enMalla);
  summarize('Mapeados en '+id,metrics(mapped));
  summarize('Elegibles en '+id,metrics(mapped.filter(g=>!g.motivos.length)));
}
const studentIds = new Set(imported.map(r => r.rut));
const socioFile = 'Datos Socio demográficos 2026.xlsx';
const socio = parseWorkbook(readFileSync(join(process.argv[2],socioFile)),socioFile,'origin').data;
console.log('Cruce: filas sociodemográficas, con origen clasificable, con historial',socio.length,
  socio.filter(r=>automaticResidence([r],true).dentro !== null).length,
  socio.filter(r=>studentIds.has(r.rut)).length);
