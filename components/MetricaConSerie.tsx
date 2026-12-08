'use client';

import { useState } from 'react';
import Sparkline, { FORMATOS, type FormatoSpark } from './Sparkline';

/**
 * Número grande de una tarjeta + su evolución. Al pasar el mouse (o el dedo) por el gráfico,
 * el punto se mueve y el número grande muestra el valor acumulado hasta ese día.
 */
export default function MetricaConSerie({
  valor, label, color, badge, serie,
}: {
  valor: string;
  label: string;
  color: string;
  badge: { texto: string; bueno: boolean } | null;
  serie: { data: readonly (number | null)[]; labels: readonly string[]; formato: FormatoSpark };
}) {
  const [activo, setActivo] = useState<number | null>(null);
  const v = activo === null ? null : serie.data[activo];
  return (
    <>
      <div className="flex items-baseline gap-2.5">
        <div className="metric">{v === null || v === undefined ? valor : FORMATOS[serie.formato](v)}</div>
        {activo !== null && serie.labels[activo] && <span className="text-[13px] text-text-disabled">al {serie.labels[activo]}</span>}
      </div>
      <Sparkline data={serie.data} labels={serie.labels} label={`${label}, evolución del período`} variant="area" color={color} height={40} badge={badge} formato={serie.formato} interactive sinLectura onActive={setActivo} />
    </>
  );
}
