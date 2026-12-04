const formatted = n => n.toLocaleString('es-CL', { maximumFractionDigits: 2 });

export default function ScoreCard({ component, expanded, onClick }) {
  const { label, value, weight, aporte } = component;
  const color = value === null ? 'pending' : value >= 0.8 ? 'high' : value < 0.5 ? 'low' : 'medium';
  return (
    <button type="button" className={'score-card audit-trigger ' + color} onClick={onClick}
      aria-expanded={expanded} aria-controls={expanded ? 'detalle-indicador' : undefined}>
      <span className="score-card-header"><strong>{label}</strong><span className="score-weight">{weight * 100}%</span></span>
      <span className="score-percentage">{value === null ? 'Pendiente' : formatted(value * 100) + '%'}</span>
      <span className="score-details">{aporte === null ? 'Sin aporte calculado' : formatted(aporte) + ' puntos de aporte'}</span>
      {component.alcanceParcial && <span>Alcance parcial por NRC</span>}
      <span className="audit-link">{expanded ? 'Cerrar detalle' : 'Ver cálculo'}</span>
    </button>
  );
}
