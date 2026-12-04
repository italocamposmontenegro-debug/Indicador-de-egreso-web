"""Uso: python scripts/verificar_nrc.py CARPETA_EXCEL (requiere openpyxl). Solo imprime agregados."""
import hashlib
import re
import sqlite3
import sys
import unicodedata
from collections import Counter
from pathlib import Path
from openpyxl import load_workbook

folder = Path(sys.argv[1])
grades = folder / 'KINESIOLOGÍA CONSOLIDADO_NOTAS_PARCIALES_2018-2025.xlsx'
socio = folder / 'Datos Socio demográficos 2026.xlsx'

def text(value):
    return '' if value is None else str(value).strip()

def rut(value):
    return re.sub(r'[.\s]', '', text(value)).split('-')[0].upper()

def code(value):
    return re.sub('[^A-Z0-9]', '', unicodedata.normalize('NFD', text(value).upper()))

def fingerprint(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()

db = sqlite3.connect(':memory:')
db.execute('PRAGMA temp_store=MEMORY')
db.execute('CREATE TABLE grades (id,period,code,op,section,course,subject,name)')
wb = load_workbook(grades, read_only=True, data_only=True)
ws = wb['Sheet 1']
rows = iter(ws.values)
headers = next(rows)
def read_rows():
    for values in rows:
        r = dict(zip(headers, values))
        yield (rut(r['RUT']), text(r['PERIODO']), code(r['MATERIA']) + code(r['CURSO']),
               text(r['OPORTUNIDAD']), text(r['NRC']), code(r['CURSO']), code(r['MATERIA']), text(r['ASIGNATURA']))
db.executemany('INSERT INTO grades VALUES(?,?,?,?,?,?,?,?)', read_rows())
print('Notas', ws.title, 'SHA256', fingerprint(grades))
wb.close()
print('Filas, claves incompletas, NRC vacíos:', db.execute(
    "SELECT count(*),sum(id='' OR period='' OR code='' OR op=''),sum(section='') FROM grades").fetchone())
for label, fields in [('Clave completa', 'id,period,code,op'), ('Solo CURSO', 'id,period,course,op'),
                      ('Solo MATERIA','id,period,subject,op'), ('Nombre del ramo','id,period,name,op'),
                      ('Sin oportunidad','id,period,code'), ('Sin período','id,code,op')]:
    # Los nombres de columna proceden exclusivamente de las constantes anteriores.
    stat = db.execute(f"""SELECT count(*),sum(nrc>1),sum(CASE WHEN nrc>1 THEN n ELSE 0 END)
        FROM (SELECT count(*) n,count(DISTINCT nullif(section,'')) nrc FROM grades GROUP BY {fields})""").fetchone()
    print(label, 'grupos, grupos multi-NRC, filas afectadas:', stat)
print('Secciones por clave y NRC:', db.execute(
    'SELECT count(*) FROM (SELECT 1 FROM grades GROUP BY id,period,code,op,section)').fetchone()[0])
ids = {r[0] for r in db.execute('SELECT DISTINCT id FROM grades')}
wb = load_workbook(socio, read_only=True, data_only=True)
ws = wb['Hoja1']
it = enumerate(ws.values, 1)
header_row, header = next((i,r) for i,r in it if 'RUT' in r and 'CIUDAD ORIGEN' in r)
counts = Counter()
for _,values in it:
    row = dict(zip(header, values))
    if not rut(row['RUT']):
        continue
    counts['filas'] += 1
    counts['cruzan'] += rut(row['RUT']) in ids
    counts['error ciudad de origen'] += row['CIUDAD ORIGEN'] == '#VALUE!'
    counts['error región'] += row['REGIÓN'] == '#VALUE!'
print('Sociodemográfico', ws.title, 'encabezado', header_row, 'SHA256', fingerprint(socio))
print('Encabezados reales:', [str(v) for v in header if v])
print(dict(counts))
wb.close()
db.close()
