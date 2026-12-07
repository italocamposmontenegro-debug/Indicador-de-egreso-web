import { useState, useMemo } from 'react';
import { Search, Users, ChevronDown, ChevronUp } from 'lucide-react';
import { evaluatePlanRecords } from '../utils/calculators';
import { enrichGradesWithTraza } from '../utils/mallaIndex';
import { quantity } from '../utils/seguimiento';
import { getStudentRecords, normalizeRut } from '../utils/parsers';

export default function StudentSearch({ gradesData, curriculumData, planConfirmations, onStudentSelect }) {
    const [rut, setRut] = useState('');
    const [searchResult, setSearchResult] = useState(null);
    const [showAllStudents, setShowAllStudents] = useState(false);
    const [sortColumn, setSortColumn] = useState('rut');
    const [sortDirection, setSortDirection] = useState('asc');

    // Calculate student statistics for the table
    const studentStats = useMemo(() => {
        if (!gradesData || gradesData.length === 0) return [];

        const statsMap = new Map();

        gradesData.forEach(record => {
            if (!record.rut) return;

            if (!statsMap.has(record.rut)) {
                statsMap.set(record.rut, {
                    rut: record.rut,
                    courses: new Set(),
                    grades: []
                });
            }

            const stats = statsMap.get(record.rut);
            const courseKey = record.codigoAsignatura || record.nombreAsignatura;

            if (!stats.courses.has(courseKey)) {
                stats.courses.add(courseKey);
            }

            if (record.nota > 0) {
                stats.grades.push(record.nota);
            }

        });

        return Array.from(statsMap.values()).map(s => ({
            rut: s.rut,
            totalCourses: s.courses.size,
            avgGrade: s.grades.length > 0
                ? (s.grades.reduce((a, b) => a + b, 0) / s.grades.length).toFixed(2)
                : '—'
        }));
    }, [gradesData]);

    // Filter and sort students
    const filteredStudents = useMemo(() => {
        let filtered = [...studentStats];

        // Filter by RUT search
        if (rut.trim()) {
            filtered = filtered.filter(s =>
                s.rut.toLowerCase().includes(rut.trim().toLowerCase())
            );
        }

        // Sort
        filtered.sort((a, b) => {
            let comparison = 0;
            switch (sortColumn) {
                case 'rut':
                    comparison = a.rut.localeCompare(b.rut);
                    break;
                case 'courses':
                    comparison = a.totalCourses - b.totalCourses;
                    break;
                case 'grade':
                    comparison = parseFloat(a.avgGrade) - parseFloat(b.avgGrade);
                    break;
                default:
                    comparison = 0;
            }
            return sortDirection === 'asc' ? comparison : -comparison;
        });

        return filtered;
    }, [studentStats, rut, sortColumn, sortDirection]);

    // Students to display (limited unless "show all" is clicked)
    const displayedStudents = showAllStudents
        ? filteredStudents
        : filteredStudents.slice(0, 10);

    const handleSort = (column) => {
        if (sortColumn === column) {
            setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
        } else {
            setSortColumn(column);
            setSortDirection('asc');
        }
    };

    const handleRowClick = (studentRut) => {
        setRut(studentRut);
        handleSearch(studentRut);
    };

    const handleSearch = (searchRut = rut) => {
        if (!searchRut.trim()) {
            setSearchResult({ error: 'Ingresa un RUT para buscar' });
            return;
        }

        if (!gradesData || gradesData.length === 0) {
            setSearchResult({ error: 'No hay datos cargados. Carga un archivo de notas primero.' });
            return;
        }

        const records = getStudentRecords(gradesData, searchRut);

        if (records.length === 0) {
            setSearchResult({ error: `No se encontraron registros para el RUT ${searchRut}` });
            return;
        }

        setSearchResult({
            success: true,
            id: normalizeRut(searchRut)
        });
    };

    const handleCalculate = () => {
        if (!searchResult?.success) return;

        onStudentSelect(searchResult.id);
    };

    const scope = useMemo(() => {
        if (!searchResult?.success) return null;
        const records = getStudentRecords(gradesData, searchResult.id);
        return evaluatePlanRecords(enrichGradesWithTraza(records, curriculumData, planConfirmations.get(searchResult.id))).coverage;
    }, [gradesData, curriculumData, planConfirmations, searchResult]);

    const sortIcon = column => {
        if (sortColumn !== column) return null;
        return sortDirection === 'asc' ? <ChevronUp size={14} /> : <ChevronDown size={14} />;
    };

    return (
        <div className="student-search-container">
            <h2 className="section-title" id="current-stage" tabIndex={-1}>
                <Search size={24} />
                Buscar a un estudiante
            </h2>

            <p className="flow-help">Elige la malla del estudiante en el selector de arriba y busca su RUT. Un intento es cada vez que cursó una asignatura.</p>

            <form className="search-form" onSubmit={e => { e.preventDefault(); handleSearch(); }}>
                <div className="search-input-group">
                    <label htmlFor="rut-input">RUT (sin dígito verificador)</label>
                    <div className="input-with-button">
                        <input
                            id="rut-input"
                            type="text"
                            value={rut}
                            onChange={e => { setRut(e.target.value); setSearchResult(null); }}
                            placeholder="Ej: 12345678"
                            className="search-input"
                            list="rut-suggestions"
                        />
                        <datalist id="rut-suggestions">
                            {filteredStudents.slice(0, 5).map(s => (
                                <option key={s.rut} value={s.rut} />
                            ))}
                        </datalist>
                        <button type="submit" className="btn btn-secondary">
                            <Search size={18} />
                            Buscar
                        </button>
                    </div>
                </div>

                {searchResult && (
                    <div role="status" className={`search-result ${searchResult.error ? 'error' : 'success'}`}>
                        {searchResult.error ? (
                            <p>{searchResult.error}</p>
                        ) : (
                            <>
                                <p><strong>Historial de notas.</strong> {quantity(scope.withGrade, 'intento con nota válida', 'intentos con notas válidas')} de {scope.total}.</p>
                                <p><strong>Malla {curriculumData.id}.</strong> {quantity(scope.included, 'intento con nota válida corresponde', 'intentos con notas válidas corresponden')} al plan seleccionado.</p>
                                {scope.withoutMatch > 0 && <p>En Resultados puedes revisar qué asignaturas falta vincular a la malla.</p>}
                            </>
                        )}
                    </div>
                )}
            </form>

            {searchResult?.success && (
                <div className="demographic-form">
                    <button onClick={handleCalculate} className="btn btn-primary btn-lg calculate-action">
                        {scope.withGrade ? 'Ver resultados' : 'Revisar por qué no hay puntaje'}
                    </button>
                </div>
            )}

            {/* Student Table */}
            {studentStats.length > 0 && (
                <details className="input-details students-table-section">
                    <summary>
                        <Users size={20} />
                        Ver estudiantes disponibles ({studentStats.length})
                    </summary>

                    <div className="table-container">
                        <table className="students-table">
                            <thead>
                                <tr>
                                    <th onClick={() => handleSort('rut')} className="sortable">
                                        RUT {sortIcon('rut')}
                                    </th>
                                    <th onClick={() => handleSort('courses')} className="sortable">
                                        Asignaturas del historial {sortIcon('courses')}
                                    </th>
                                    <th onClick={() => handleSort('grade')} className="sortable">
                                        Promedio del historial {sortIcon('grade')}
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {displayedStudents.map(student => (
                                    <tr
                                        key={student.rut}
                                        onClick={() => handleRowClick(student.rut)}
                                        className={rut === student.rut ? 'selected' : ''}
                                    >
                                        <td className="rut-cell"><button type="button" className="student-id-button">{student.rut}</button></td>
                                        <td>{student.totalCourses}</td>
                                        <td className={parseFloat(student.avgGrade) >= 4.0 ? 'grade-pass' : 'grade-fail'}>
                                            {student.avgGrade}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    {filteredStudents.length > 10 && (
                        <button
                            className="btn btn-ghost show-more-btn"
                            onClick={() => setShowAllStudents(!showAllStudents)}
                        >
                            {showAllStudents
                                ? `Mostrar menos`
                                : `Mostrar todos (${filteredStudents.length})`}
                        </button>
                    )}
                </details>
            )}


        </div>
    );
}
