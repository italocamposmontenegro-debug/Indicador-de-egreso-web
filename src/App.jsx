import { useState, useEffect, useMemo, useRef } from 'react';
import { GraduationCap, Database, BarChart3, Sun, Moon } from 'lucide-react';
import FileUpload from './components/FileUpload';
import StudentSearch from './components/StudentSearch';
import Dashboard from './components/Dashboard';
import AppHelp from './components/AppHelp';
import { consolidateGradeRecords, getOrigin, getStudentRecords } from './utils/parsers';
import { criticalityForPlan, supportsManualCriticality } from './utils/criticality';
import plans from './data/planes.json';
import { automaticResidence, effectiveResidence } from './utils/residencia';
import historical from '../public/criticidad_kine_default.json';
import uvmLogo from './assets/uvm-logo.png';
import './App.css';

const emptyConfirmations = new Map();

function App() {
  const [loadedFiles, setLoadedFiles] = useState({});
  const [gradeFiles, setGradeFiles] = useState({});
  const [catalogs, setCatalogs] = useState({});
  const [manualCriticality, setManualCriticality] = useState({});
  const [courseConfirmations, setCourseConfirmations] = useState(() => new Map());
  const [customPlan, setCustomPlan] = useState(null);
  const [planId, setPlanId] = useState('2015');
  const [origins, setOrigins] = useState(null);
  const gradesData = useMemo(() => consolidateGradeRecords(Object.values(gradeFiles).flat()), [gradeFiles]);
  const curriculumData = planId === 'personalizada' ? customPlan : plans[planId];
  const planConfirmations = courseConfirmations.get(curriculumData) ?? emptyConfirmations;
  const criticalityData = useMemo(() => criticalityForPlan(planId, historical, catalogs, manualCriticality), [planId, catalogs, manualCriticality]);
  const [manualResidence, setManualResidence] = useState(new Map());
  const [studentRut, setStudentRut] = useState('');
  const automatic = automaticResidence(getStudentRecords(origins ?? [], studentRut), origins !== null);
  const residence = effectiveResidence(automatic, manualResidence.get(studentRut));
  const [activeTab, setActiveTab] = useState('upload');
  const previousTab = useRef(activeTab);
  const [theme, setTheme] = useState('dark');

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    if (previousTab.current === activeTab) return;
    previousTab.current = activeTab;
    document.getElementById('current-stage')?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [activeTab]);

  const toggleTheme = () => {
    setTheme(prev => prev === 'dark' ? 'light' : 'dark');
  };

  const handleDataLoaded = (type, data, filename) => {
    let label = type;
    if (type === 'grades') {
      setGradeFiles(prev => ({ ...prev, [filename]: data }));
      label = 'grades/' + filename;
    } else if (type === 'origin') {
      setOrigins(data);
    } else if (type === 'criticality') {
      const id = String(data.plan ?? '');
      if (!Object.hasOwn(plans, id) || !Array.isArray(data.cursos)) {
        throw new Error('La criticidad adicional requiere plan, cursos por código, estado y fuente.');
      }
      const codes = new Set(plans[id].semestres.flatMap(s => s.asignaturas.map(c => c.codigo)));
      if (!data.cursos.every(c => codes.has(c.codigo) && c.fuente && ['confirmada','provisional por equivalencia','sin dato'].includes(c.estado))) {
        throw new Error('Revisa el código, el estado y la fuente de cada entrada para este plan.');
      }
      setCatalogs(prev => ({ ...prev, [id]: data.cursos }));
      label = 'criticality/' + id;
    } else if (type === 'curriculum') {
      if (!Array.isArray(data.semestres) || !data.semestres.length || !data.semestres.every(s => Number(s.semestre) > 0 &&
        Array.isArray(s.asignaturas) && s.asignaturas.every(c => c.codigo && c.nombre))) {
        throw new Error('La malla adicional requiere asignaturas con nombre, código y semestre explícitos.');
      }
      setCustomPlan({ ...data, id: 'personalizada', archivo: filename });
    }
    setLoadedFiles(prev => ({ ...prev, [label]: { count: data.length, filename, type } }));
  };

  const handleStudentSelect = rut => {
    setStudentRut(rut);
    setActiveTab('results');
  };

  const setResidence = value => {
    setManualResidence(previous => {
      const next = new Map(previous);
      if (typeof value === 'boolean') next.set(studentRut, value);
      else next.delete(studentRut);
      return next;
    });
  };

  const changeCriticality = (code, points) => {
    if (!supportsManualCriticality(planId)) return;
    setManualCriticality(previous => {
      const courses = { ...previous[planId] };
      if (points === null) delete courses[code];
      else courses[code] = points;
      return { ...previous, [planId]: courses };
    });
  };

  const changeCourseConfirmation = (source, target) => {
    setCourseConfirmations(previous => {
      const byStudent = new Map(previous.get(curriculumData));
      const matches = new Map(byStudent.get(studentRut));
      if (target === null) matches.delete(source);
      else matches.set(source, target);
      byStudent.set(studentRut, matches);
      return new Map(previous).set(curriculumData, byStudent);
    });
  };

  const handleReset = () => {
    setLoadedFiles({});
    setGradeFiles({});
    setOrigins(null);
    setCatalogs({});
    setManualCriticality({});
    setCustomPlan(null);
    setPlanId('2015');
    setManualResidence(new Map());
    setCourseConfirmations(new Map());
    setStudentRut('');
    setActiveTab('upload');
  };

  return (
    <div className="app">
      <header className="app-header">
        <div className="header-content">
          <div className="logo-section">
            <img src={uvmLogo} alt="UVM Logo" className="logo-image" />
            <div className="logo-text">
              <h1>UVM Analytics</h1>
              <p>Sistema de Analítica Académica - Kinesiología</p>
            </div>
          </div>

          <nav className="header-nav" aria-label="Pasos de la consulta">
            <button
              className="nav-tab"
              onClick={toggleTheme}
              title={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
            >
              {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <div className="nav-divider" style={{ width: '1px', background: 'var(--border-color)', margin: '0 8px' }}></div>
            <button
              className={`nav-tab ${activeTab === 'upload' ? 'active' : ''}`}
              aria-current={activeTab === 'upload' ? 'step' : undefined}
              onClick={() => setActiveTab('upload')}
            >
              <Database size={18} />
              Datos
            </button>
            <button
              className={`nav-tab ${activeTab === 'search' ? 'active' : ''}`}
              aria-current={activeTab === 'search' ? 'step' : undefined}
              onClick={() => setActiveTab('search')}
              disabled={gradesData.length === 0}
            >
              <BarChart3 size={18} />
              Consulta
            </button>
            <button
              className={`nav-tab ${activeTab === 'results' ? 'active' : ''}`}
              aria-current={activeTab === 'results' ? 'step' : undefined}
              onClick={() => setActiveTab('results')}
              disabled={!studentRut}
            >
              <GraduationCap size={18} />
              Resultados
            </button>
          </nav>

          {(gradesData.length > 0 || Object.keys(loadedFiles).length > 0) && (
            <button className="btn btn-ghost" onClick={handleReset} title="Borra los archivos y ajustes de esta sesión">
              Reiniciar
            </button>
          )}
        </div>
      </header>

      <main className="app-main">
        <div className="container">
          <div className="consult-toolbar">
            {activeTab !== 'upload' && <div className="query-plan">
              <label htmlFor="plan-consulta">Malla para esta consulta</label>
              <select id="plan-consulta" value={planId} onChange={e => setPlanId(e.target.value)}>
                {Object.keys(plans).map(id => <option key={id} value={id}>{id}</option>)}
                {customPlan && <option value="personalizada">Adicional · {customPlan.archivo}</option>}
              </select>
            </div>}
            <AppHelp/>
          </div>
          {activeTab === 'upload' && (
            <div className="tab-content fade-in">
              <FileUpload
                onDataLoaded={handleDataLoaded}
                loadedFiles={loadedFiles}
              />

              {gradesData.length > 0 && (
                <div className="action-prompt">
                  <button
                    className="btn btn-primary"
                    onClick={() => setActiveTab('search')}
                  >
                    Continuar a consulta
                  </button>
                </div>
              )}
            </div>
          )}

          {activeTab === 'search' && (
            <div className="tab-content fade-in">
              <StudentSearch
                gradesData={gradesData}
                curriculumData={curriculumData}
                planConfirmations={planConfirmations}
                onStudentSelect={handleStudentSelect}
              />
            </div>
          )}

          {activeTab === 'results' && (
            <div className="tab-content fade-in">
              <Dashboard
                studentRecords={getStudentRecords(gradesData, studentRut)}
                origin={getOrigin(origins, studentRut)}
                confirmations={planConfirmations.get(studentRut) ?? emptyConfirmations}
                onCourseConfirmation={changeCourseConfirmation}
                criticalityData={criticalityData}
                onCriticalityChange={changeCriticality}
                curriculumData={curriculumData}
                residence={residence}
                automatic={automatic}
                setResidence={setResidence}
                key={studentRut}
                studentRut={studentRut}
              />
            </div>
          )}
        </div>
      </main>

      <footer className="app-footer">
        <p>Universidad Viña del Mar • Escuela de Kinesiología • Sistema de Analítica Académica</p>
      </footer>
    </div>
  );
}

export default App;
