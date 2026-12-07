import { useState, useRef } from 'react';
import { Upload, FileText, CheckCircle, AlertCircle } from 'lucide-react';
import { parseFile } from '../utils/parsers';

export default function FileUpload({ onDataLoaded, loadedFiles }) {
    const [dragActive, setDragActive] = useState(false);
    const [errors, setErrors] = useState([]);
    const fileInputRef = useRef(null);

    const handleDrag = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.type === 'dragenter' || e.type === 'dragover') {
            setDragActive(true);
        } else if (e.type === 'dragleave') {
            setDragActive(false);
        }
    };

    const processFiles = async (files, expected) => {
        setErrors([]);
        const newErrors = [];

        for (const file of files) {
            try {
                const { type, data } = await parseFile(file, expected);
                if (expected === 'origin' && type !== 'origin') throw new Error('Selecciona un archivo sociodemográfico.');
                if (!expected && type === 'origin') throw new Error('Usa la carga separada de Excel sociodemográfico.');
                onDataLoaded(type, data, file.name);
            } catch (error) {
                newErrors.push({ file: file.name, error: error.message });
            }
        }

        if (newErrors.length > 0) {
            setErrors(newErrors);
        }
    };

    const handleDrop = async (e) => {
        e.preventDefault();
        e.stopPropagation();
        setDragActive(false);

        const files = [...e.dataTransfer.files];
        await processFiles(files);
    };

    const handleFileInput = async (e) => {
        const files = [...e.target.files];
        e.target.value = '';
        await processFiles(files);
    };

    const handleClick = () => {
        fileInputRef.current?.click();
    };

    return (
        <div className="file-upload-container">
            <h2 className="section-title" id="current-stage" tabIndex={-1}>
                <Upload size={24} />
                Carga de notas
            </h2>

            <p className="flow-help">Empieza con el Excel consolidado de notas de Kinesiología. Luego podrás buscar a un estudiante por su RUT.</p>

            <div
                className={`dropzone ${dragActive ? 'active' : ''}`}
                onDragEnter={handleDrag}
                onDragLeave={handleDrag}
                onDragOver={handleDrag}
                onDrop={handleDrop}
                role="button" tabIndex={0} aria-label="Seleccionar archivo de notas o catálogo"
                onKeyDown={e => { if (e.target === e.currentTarget && ['Enter', ' '].includes(e.key)) { e.preventDefault(); handleClick(); } }}
                onClick={handleClick}
            >
                <input
                    aria-label="Notas y catálogos"
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept=".xlsx,.xls,.csv,.json"
                    onChange={handleFileInput}
                    style={{ display: 'none' }}
                />

                <div className="dropzone-content">
                    <Upload size={48} className="dropzone-icon" />
                    <p className="dropzone-text">
                        Arrastra el consolidado de notas o <span className="dropzone-link">haz clic para seleccionar</span>
                    </p>
                    <p className="dropzone-hint">
                        Excel, CSV o JSON
                    </p>
                </div>
            </div>

            <details className="input-details">
                <summary>Agregar Excel sociodemográfico (opcional)</summary>
                <p>Si tienes este Excel, úsalo para completar la residencia de origen de los estudiantes. Se busca por RUT en la columna «CIUDAD ORIGEN» o «COMUNA DE ORIGEN». También puedes indicarla al revisar el resultado de cada estudiante.</p>
                <input id="archivo-sociodemografico" aria-label="Excel sociodemográfico (opcional)" type="file" accept=".xlsx,.xls" onChange={e => {
                    const files = Array.from(e.target.files);
                    e.target.value = '';
                    processFiles(files, 'origin');
                }}/>
            </details>
            {errors.length > 0 && (
                <div className="upload-errors" role="alert">
                    {errors.map((err, idx) => (
                        <div key={idx} className="error-item">
                            <AlertCircle size={16} />
                            <span><strong>{err.file}:</strong> {err.error}</span>
                        </div>
                    ))}
                </div>
            )}

            {loadedFiles && Object.keys(loadedFiles).length > 0 && (
                <div className="loaded-files">
                    <h3>Archivos cargados</h3>
                    <div className="files-list">
                        {Object.entries(loadedFiles).map(([type, info]) => (
                            <div key={type} className="file-item">
                                <CheckCircle size={16} className="success-icon" />
                                <FileText size={16} />
                                <span className="file-name">{info.filename}</span>
                                <span className="file-type-badge">{getTypeLabel(info.type)}</span>
                                <span className="file-count">
                                    {Number.isFinite(info.count) ? `${info.count} filas` : 'Datos cargados'}
                                </span>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            <details className="input-details">
                <summary>Formatos de archivo y catálogos de malla</summary>
                <ul>
                    <li><strong>Notas parciales.</strong> Carga el consolidado para consultar el historial académico. Un archivo con el mismo nombre reemplaza su carga anterior en esta sesión.</li>
                    <li><strong>Procedencia opcional.</strong> La residencia de origen se consulta en la carga sociodemográfica y puede editarse para cada estudiante.</li>
                    <li>Las mallas 2015, 2025 y 2026 ya están disponibles. La malla 2015 incluye el catálogo histórico de criticidad. En 2025 y 2026 puedes seleccionar las asignaturas críticas desde Resultados. Puedes cargar un catálogo de referencia o una malla adicional con códigos.</li>
                </ul>
            </details>
        </div>
    );
}

function getTypeLabel(type) {
    const labels = {
        grades: 'Notas', origin: 'Sociodemográfico',
        criticality: 'Criticidad',
        curriculum: 'Malla',
        unknown: 'Desconocido'
    };
    return labels[type] || type;
}
