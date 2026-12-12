'use client';

import Sparkline from './Sparkline';

import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ComposedChart, LabelList, Legend, Line,
  Pie, PieChart, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import type { DiaAgendas, PuntoMensual, SemanaAdsCash } from '@/lib/metrics';
import { num, usd } from '@/lib/format';

/* Curvas suaves, línea vertical punteada en el mes elegido, ejes mínimos y tooltip tipo píldora.
   Color semántico fijo: azul = volumen / revenue, verde = cash / bueno,
   rojo = costos / malo, amarillo = pendiente / atención. */
const B = 'var(--blue)';
const G = 'var(--green)';
const R = 'var(--red)';
const Y = 'var(--yellow)';
const BS = 'var(--blue-soft)';
const GS = 'var(--green-soft)';
const RS = 'var(--red-soft)';
const MUTED = 'var(--chart-muted)';
const H = 220;
const tick = { fontSize: 11, fill: 'var(--chart-axis)', fontFamily: 'var(--font-inter)' };
const valor = { fontSize: 11, fill: 'var(--text-muted)', fontFamily: 'var(--font-inter)' };
const valorChico = { ...valor, fontSize: 10 };
const leyenda = {
  verticalAlign: 'top' as const,
  align: 'left' as const,
  iconType: 'circle' as const,
  iconSize: 7,
  wrapperStyle: { fontSize: 12, paddingBottom: 8, fontFamily: 'var(--font-inter)' },
  formatter: (v: string) => <span style={{ color: 'var(--text-muted)' }}>{v}</span>,
};

/** Montos cortos para ejes y etiquetas de barras ("30k", "1,5k"): el US$ completo va en el tooltip. */
export const usdCorto = (v: number) => {
  if (!v) return '0';
  const abs = Math.abs(v);
  const s = abs >= 1000 ? `${(abs / 1000).toFixed(abs >= 10000 ? 0 : 1).replace('.', ',').replace(/,0$/, '')}k` : num(Math.round(abs));
  return `${v < 0 ? '-' : ''}${s}`;
};

type Fmt = (v: number) => string;
export type Color = 'blue' | 'green' | 'red' | 'yellow';
const COLOR: Record<Color, string> = { blue: B, green: G, red: R, yellow: Y };
interface PillProps {
  active?: boolean;
  label?: string | number;
  payload?: { name: string; value: number; color?: string; stroke?: string; fill?: string; dataKey?: string }[];
  fmt?: Fmt;
  prefijo?: string;
}

/** Tooltip tipo píldora, como el globo "User" de la referencia. */
function Pill({ active, label, payload, fmt = (v) => num(v), prefijo = '' }: PillProps) {
  if (!active || !payload?.length) return null;
  const filas = payload.filter((p) => p.value !== null && p.value !== undefined && p.dataKey !== 'parcial');
  return (
    <div className="rounded-xl border border-border bg-surface px-3 py-2 text-[12px]">
      <div className="mb-1 text-text-disabled">{prefijo}{label}</div>
      {filas.map((p) => (
        <div key={p.name} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-text-muted">
            <span className="dot !h-1.5 !w-1.5" style={{ background: p.stroke && p.stroke !== 'none' ? p.stroke : p.fill }} />
            {p.name}
          </span>
          <span className="tabular-nums text-text">{fmt(p.value)}</span>
        </div>
      ))}
    </div>
  );
}

const grid = <CartesianGrid stroke="var(--chart-grid)" vertical={false} />;

/** Marcador del mes elegido: línea punteada vertical + punto. */
function marcador(x: string | undefined, y: number | undefined, color = B) {
  if (!x) return null;
  return [
    <ReferenceLine key="rl" x={x} stroke={color} strokeDasharray="3 3" strokeOpacity={0.7} />,
    y !== undefined ? <ReferenceDot key="rd" x={x} y={y} r={4} fill={color} stroke="var(--surface)" strokeWidth={2} /> : null,
  ];
}

/** "Revenues": área con la tendencia; si el mes está en curso, el último tramo va punteado. */
export function TendenciaMes({ data, campo, nombre }: { data: PuntoMensual[]; campo: 'revenue' | 'cash'; enCurso: boolean; nombre: string }) {
  return (
    <div className="mt-auto">
      <Sparkline data={data.map((p) => p[campo])} labels={data.map((p) => p.label)} label={`${nombre}, últimos meses`} variant="area"
        color={campo === 'cash' ? G : B} height={110} strokeWidth={2} interactive formato="usd" />
      <EjeMeses labels={data.map((p) => p.label)} />
    </div>
  );
}

/** Etiquetas de los extremos debajo de una sparkline (primer y último punto). */
function EjeMeses({ labels }: { labels: string[] }) {
  if (labels.length < 2) return null;
  return (
    <div className="mt-1.5 flex justify-between pr-[76px] text-[11px] text-text-disabled">
      <span>{labels[0]}</span><span>{labels[labels.length - 1]}</span>
    </div>
  );
}

/** De cada dólar facturado (cobrado), cuánto queda como utilidad después de ads, software y comisiones. */
export function AnilloRentabilidad({ revenue, ads, software, comisiones, setters = 0, plataformas = null, cash }: { revenue: number; ads: number; software: number | null; comisiones: number | null; setters?: number; plataformas?: number | null; cash: number }) {
  const margen = revenue > 0 ? Math.max(0, Math.min(1, cash / revenue)) : null;
  const datos = margen === null ? [{ v: 1 }] : [{ v: margen }, { v: 1 - margen }];
  // Semáforo del margen: ≥ 50 % verde, 20–50 % amarillo, < 20 % rojo
  const colorMargen = margen === null ? MUTED : margen >= 0.5 ? G : margen >= 0.2 ? Y : R;
  const items = [
    { nombre: 'Facturación', valor: usd(revenue), color: B, clase: '' },
    { nombre: 'Ads', valor: `-${usd(ads)}`, color: R, clase: 'bad' },
    { nombre: 'Software', valor: software === null ? '—' : `-${usd(software)}`, color: 'color-mix(in srgb, var(--red) 50%, var(--surface))', clase: 'bad' },
    { nombre: 'Comisiones closers', valor: comisiones === null ? '—' : `-${usd(comisiones)}`, color: Y, clase: 'bad' },
    { nombre: 'Comisiones setters', valor: `-${usd(setters)}`, color: 'color-mix(in srgb, var(--yellow) 75%, var(--surface))', clase: 'bad' },
    { nombre: 'Plataformas', valor: plataformas === null ? '—' : `-${usd(plataformas)}`, color: 'color-mix(in srgb, var(--yellow) 50%, var(--surface))', clase: 'bad' },
    { nombre: 'Utilidad', valor: usd(cash), color: G, clase: cash < 0 ? 'bad' : 'ok' },
  ];
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
      <div className="relative h-[124px] w-[124px] shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={[{ v: 1 }]} dataKey="v" innerRadius={48} outerRadius={58} startAngle={90} endAngle={-270} fill="var(--surface-2)" stroke="none" isAnimationActive={false} />
            <Pie data={datos} dataKey="v" innerRadius={48} outerRadius={58} startAngle={90} endAngle={-270} cornerRadius={8} stroke="none">
              {datos.map((_, i) => <Cell key={i} fill={i === 0 && margen !== null ? colorMargen : 'transparent'} />)}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <div className="metric !text-[26px]" style={{ color: margen === null ? undefined : colorMargen === Y ? 'var(--yellow-ink)' : colorMargen === G ? 'var(--green-ink)' : 'var(--red-ink)' }}>{margen === null ? '—' : `${Math.round(margen * 100)}%`}</div>
          <div className="text-[12px] text-text-disabled">Margen</div>
        </div>
      </div>
      <ul className="flex w-full min-w-0 flex-col gap-2 text-[12.5px]">
        {items.map((it) => (
          <li key={it.nombre} className="flex items-center justify-between gap-3">
            <span className="flex min-w-0 items-center gap-2 truncate text-text-muted">
              <span className="inline-block h-2 w-3 shrink-0 rounded-[2px]" style={{ background: it.color }} />
              {it.nombre}
            </span>
            <span className={`shrink-0 whitespace-nowrap tabular-nums ${it.clase || 'text-text'}`}>{it.valor}</span>
          </li>
        ))}
        {(software === null || comisiones === null || plataformas === null) && (
          <li className="whitespace-normal text-[12px] text-text-disabled">
            Falta cargar {[software === null && 'software', comisiones === null && 'el % de comisión', plataformas === null && 'las comisiones de plataformas'].filter(Boolean).join(', ')} en Costos: el margen real es menor.
          </li>
        )}
      </ul>
    </div>
  );
}

/** Barras de a pares (ROAS, New/Old Cash): naranja + gris, valor arriba. */
export function BarrasMes({
  data, a, b, formato,
}: {
  data: PuntoMensual[];
  a: { key: keyof PuntoMensual; nombre: string; color?: Color };
  b: { key: keyof PuntoMensual; nombre: string; color?: Color };
  formato: 'usd' | 'x';
}) {
  const f = (v: number) => (formato === 'usd' ? usd(v) : `${String(v).replace('.', ',')}x`);
  const etiqueta = (v: number | null) => (v === null || v === undefined || v === 0 ? '' : formato === 'usd' ? usdCorto(v) : `${String(v).replace('.', ',')}x`);
  return (
    <ResponsiveContainer width="100%" height={H}>
      <BarChart data={data} margin={{ top: 18, right: 4, left: 0, bottom: 0 }} barGap={3}>
        {grid}
        <XAxis dataKey="label" tick={tick} axisLine={false} tickLine={false} dy={6} />
        <YAxis tick={tick} axisLine={false} tickLine={false} width={formato === 'usd' ? 38 : 30} tickFormatter={(v) => (formato === 'usd' ? usdCorto(v) : `${v}x`)} />
        <ReferenceLine y={0} stroke="var(--chart-axis)" strokeOpacity={0.3} />
        <Tooltip content={<Pill fmt={f} />} cursor={{ fill: 'var(--surface-2)' }} />
        <Legend {...leyenda} />
        <Bar dataKey={a.key as string} name={a.nombre} fill={COLOR[a.color ?? 'green']} radius={[4, 4, 0, 0]} maxBarSize={22}>
          <LabelList dataKey={a.key as string} position="top" formatter={etiqueta} style={valorChico} />
        </Bar>
        <Bar dataKey={b.key as string} name={b.nombre} fill={COLOR[b.color ?? 'blue']} radius={[4, 4, 0, 0]} maxBarSize={22}>
          <LabelList dataKey={b.key as string} position="top" formatter={etiqueta} style={valorChico} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Inversión en anuncios: barras durazno, el mes elegido en naranja. */
export function InversionMes({ data }: { data: PuntoMensual[] }) {
  return (
    <div className="mt-auto">
      <Sparkline data={data.map((p) => p.inversion)} labels={data.map((p) => p.label)} label="Inversión en anuncios, últimos meses" variant="area"
        color={R} height={110} strokeWidth={2} interactive formato="usd" />
      <EjeMeses labels={data.map((p) => p.label)} />
    </div>
  );
}

export function AgendasVentasMes({ data }: { data: PuntoMensual[] }) {
  const ult = data[data.length - 1];
  return (
    <ResponsiveContainer width="100%" height={H}>
      <ComposedChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
        {grid}
        <XAxis dataKey="label" tick={tick} axisLine={false} tickLine={false} dy={6} />
        <YAxis tick={tick} axisLine={false} tickLine={false} allowDecimals={false} width={30} />
        <Tooltip content={<Pill />} cursor={{ stroke: 'var(--chart-grid)' }} />
        <Legend {...leyenda} />
        <Area type="monotone" dataKey="agendas" name="Agendas" stroke={B} strokeWidth={1.5} fill={BS} fillOpacity={1} />
        <Line type="monotone" dataKey="ventas" name="Ventas" stroke={G} strokeWidth={2} dot={{ r: 3, fill: G, strokeWidth: 0 }} />
        {marcador(ult?.label, ult?.agendas, B)}
      </ComposedChart>
    </ResponsiveContainer>
  );
}

/** Ventas por país: barra con riel durazno de fondo y el número al final. */
export function VentasPorPais({ data }: { data: { pais: string; ventas: number }[] }) {
  const alto = Math.max(150, data.length * 34 + 10);
  return (
    <ResponsiveContainer width="100%" height={alto}>
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 28, left: 0, bottom: 0 }}>
        <XAxis type="number" hide allowDecimals={false} />
        <YAxis type="category" dataKey="pais" tick={{ ...tick, fill: 'var(--text)', fontSize: 13 }} axisLine={false} tickLine={false} width={112} />
        <Tooltip content={<Pill />} cursor={false} />
        <Bar dataKey="ventas" name="Ventas" fill={G} radius={6} barSize={12} background={{ fill: 'var(--surface-2)', radius: 6 }}>
          <LabelList dataKey="ventas" position="right" style={{ ...valor, fill: 'var(--text)' }} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Inversión (barras grises) vs. Cash cobrado (línea naranja), por semana. */
export function AdsVsCash({ data }: { data: SemanaAdsCash[] }) {
  const labels = data.map((d) => `Semana ${d.semana}`);
  return (
    <div className="flex flex-col gap-5">
      <div>
        <div className="mb-2 flex items-center gap-2 text-[12px] text-text-muted"><span className="dot" style={{ background: R }} />Inversión en ads por semana</div>
        <Sparkline data={data.map((d) => d.inversion)} labels={labels} label="Inversión en ads por semana" variant="area" color={R} height={72} strokeWidth={2} interactive formato="usd" />
      </div>
      <div>
        <div className="mb-2 flex items-center gap-2 text-[12px] text-text-muted"><span className="dot" style={{ background: G }} />Cash cobrado por semana</div>
        <Sparkline data={data.map((d) => d.cash)} labels={labels} label="Cash cobrado por semana" variant="area" color={G} height={72} strokeWidth={2} interactive formato="usd" />
      </div>
    </div>
  );
}

export function AgendasPorDia({ data, mes }: { data: DiaAgendas[]; mes?: string }) {
  const labels = data.map((d) => (mes ? `${Number(d.dia)}/${Number(mes.slice(5, 7))}` : d.dia));
  return (
    <div className="flex flex-col gap-5">
      <div>
        <div className="mb-2 flex items-center gap-2 text-[12px] text-text-muted"><span className="dot" style={{ background: B }} />Agendas por día</div>
        <Sparkline data={data.map((d) => d.agendas)} labels={labels} label="Agendas por día" variant="area" color={B} height={72} strokeWidth={2} interactive formato="num" />
      </div>
      <div>
        <div className="mb-2 flex items-center gap-2 text-[12px] text-text-muted"><span className="dot" style={{ background: G }} />Asistencias por día</div>
        <Sparkline data={data.map((d) => d.asistencias)} labels={labels} label="Asistencias por día" variant="area" color={G} height={72} strokeWidth={2} interactive formato="num" />
      </div>
    </div>
  );
}

export function BarrasSimples({ data, series }: { data: Record<string, string | number | null>[]; series: { key: string; nombre: string; color: 'main' | 'accent' | 'soft' }[] }) {
  const color = { main: B, accent: Y, soft: G };
  return (
    <ResponsiveContainer width="100%" height={H}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        {grid}
        <XAxis dataKey="x" tick={tick} axisLine={false} tickLine={false} interval={3} dy={6} />
        <YAxis tick={tick} axisLine={false} tickLine={false} width={30} />
        <Tooltip content={<Pill prefijo="Día " />} cursor={{ fill: 'var(--surface-2)' }} />
        <Legend {...leyenda} />
        {series.map((s, i) => (
          <Bar key={s.key} dataKey={s.key} name={s.nombre} stackId="a" fill={color[s.color]} maxBarSize={14} radius={i === series.length - 1 ? [3, 3, 0, 0] : 0} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Costos del mes a mes: Ads + Software apilados, utilidad como línea. */
export function CostosMes({ data }: { data: PuntoMensual[] }) {
  return (
    <ResponsiveContainer width="100%" height={H}>
      <ComposedChart data={data} margin={{ top: 18, right: 12, left: 0, bottom: 0 }}>
        {grid}
        <XAxis dataKey="label" tick={tick} axisLine={false} tickLine={false} dy={6} />
        <YAxis tick={tick} axisLine={false} tickLine={false} tickFormatter={usdCorto} width={38} />
        <ReferenceLine y={0} stroke="var(--chart-axis)" strokeOpacity={0.3} />
        <Tooltip content={<Pill fmt={(v) => usd(v, 2)} />} cursor={{ fill: 'var(--surface-2)' }} />
        <Legend {...leyenda} />
        <Bar dataKey="inversion" name="Ads" stackId="c" fill={R} maxBarSize={36} />
        <Bar dataKey="software" name="Software" stackId="c" fill="color-mix(in srgb, var(--red) 50%, var(--surface))" maxBarSize={36} />
        <Bar dataKey="comisiones" name="Comisiones" stackId="c" fill={Y} maxBarSize={36} />
        <Bar dataKey="plataformas" name="Plataformas" stackId="c" fill="color-mix(in srgb, var(--yellow) 50%, var(--surface))" radius={[6, 6, 0, 0]} maxBarSize={36} />
        <Line type="monotone" dataKey="cash" name="Utilidad" stroke={G} strokeWidth={2} dot={{ r: 3, fill: G, strokeWidth: 0 }} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

/** Barras horizontales con riel de fondo (categorías de costo, etc.). */
export function BarrasCategoria({ data, color = 'red' }: { data: { categoria: string; monto: number }[]; color?: Color }) {
  const alto = Math.max(120, data.length * 34 + 10);
  return (
    <ResponsiveContainer width="100%" height={alto}>
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 56, left: 0, bottom: 0 }}>
        <XAxis type="number" hide />
        <YAxis type="category" dataKey="categoria" tick={{ ...tick, fill: 'var(--text)', fontSize: 13 }} axisLine={false} tickLine={false} width={112} />
        <Tooltip content={<Pill fmt={(v) => usd(v, 2)} />} cursor={false} />
        <Bar dataKey="monto" name="Monto" fill={COLOR[color]} radius={6} barSize={12} background={{ fill: 'var(--surface-2)', radius: 6 }}>
          <LabelList dataKey="monto" position="right" formatter={(v: number) => usd(v, v % 1 ? 2 : 0)} style={{ ...valor, fill: 'var(--text)' }} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
