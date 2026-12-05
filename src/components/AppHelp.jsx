import { BookOpen, ChevronDown } from 'lucide-react';

export default function AppHelp() {
  return <details className="app-help">
    <summary><BookOpen size={16} aria-hidden="true"/>Guía rápida de uso<ChevronDown size={15} aria-hidden="true"/></summary>
    <ol>
      <li><strong>Carga las notas.</strong> En Datos, selecciona el consolidado. El Excel sociodemográfico es opcional.</li>
      <li><strong>Busca al estudiante.</strong> En Consulta, elige la malla, ingresa el RUT y pulsa Buscar. Luego selecciona Calcular indicador de egreso.</li>
      <li><strong>Revisa el resumen.</strong> En Resultados, selecciona la residencia de origen para actualizar el puntaje. Puedes copiar el resumen o descargar el informe.</li>
    </ol>
  </details>;
}
