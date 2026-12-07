import { BookOpen, ChevronDown } from 'lucide-react';

export default function AppHelp() {
  return <details className="app-help">
    <summary><BookOpen size={16} aria-hidden="true"/>Guía rápida de uso<ChevronDown size={15} aria-hidden="true"/></summary>
    <ol>
      <li><strong>Carga las notas.</strong> En Datos, selecciona el Excel consolidado de Kinesiología y pulsa Continuar a consulta.</li>
      <li><strong>Busca al estudiante.</strong> En Consulta, elige su plan de estudios, ingresa su RUT sin dígito verificador y pulsa Buscar. Luego pulsa Ver resultados.</li>
      <li><strong>Lee el resultado.</strong> Empieza por el indicador base. Si necesitas revisar el avance en el plan, mira el indicador con malla y abre las coincidencias pendientes. Usa Copiar resumen para llevar el texto al informe.</li>
    </ol>
  </details>;
}
