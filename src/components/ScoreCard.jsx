import { ChevronDown } from 'lucide-react';

const formatted = n => n.toLocaleString('es-CL', { maximumFractionDigits: 2 });

export default function ScoreCard({ component, expanded, onClick }) {
  const { label, aporte } = component;
  return <button type="button" className="metric-toggle audit-trigger" onClick={onClick}
    aria-expanded={expanded} aria-controls={expanded ? 'detalle-indicador' : undefined}>
    <span>{label}</span>
    <small>{component.weight === 0 ? 'No aplica' : component.withoutEvidence ? 'Sin ramos evaluables del catálogo' : aporte === null ? 'Pendiente' : formatted(aporte) + ' pts'}</small>
    <ChevronDown size={16} aria-hidden="true"/>
  </button>;
}
