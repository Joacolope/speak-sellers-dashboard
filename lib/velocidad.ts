import { esVenta } from './metrics';
import { origenSinUtm, type Origen } from './origen';
import type { Agenda, Lead } from './types';

const DIA = 86400000;
const HORA = 3600000;

export const promedio = (v: number[]): number | null => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);
export const mediana = (v: number[]): number | null => {
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export type FuenteContacto = 'ManyChat' | 'GHL';

/**
 * Primer contacto del lead: lo primero entre
 *  - la alta en ManyChat (primer DM o comentario que disparó la respuesta automática) y
 *  - la alta del contacto en GoHighLevel (registro al webinar, formulario o la agenda misma).
 * Si lo único que hay es la alta en GHL y es del momento de agendar (menos de 1 hora antes), no dice nada
 * de cuándo nos conoció: se toma como "sin dato" para no meter ceros falsos.
 */
export function primerContacto(lead: Lead | null | undefined, agendo: string | null | undefined): { fecha: number; fuente: FuenteContacto } | null {
  const mc = lead?.manychat_desde ? Date.parse(lead.manychat_desde) : NaN;
  let ghl = lead?.ghl_desde ? Date.parse(lead.ghl_desde) : NaN;
  const ag = agendo ? Date.parse(agendo) : NaN;
  if (Number.isFinite(ghl) && Number.isFinite(ag) && ag - ghl < HORA) ghl = NaN;
  if (Number.isFinite(mc) && (!Number.isFinite(ghl) || mc <= ghl)) return { fecha: mc, fuente: 'ManyChat' };
  if (Number.isFinite(ghl)) return { fecha: ghl, fuente: 'GHL' };
  return null;
}

export interface Medida {
  /** Cuántos casos tienen el dato (primer contacto y fecha final) */
  n: number;
  /** Sobre cuántos casos se podría medir */
  total: number;
  mediana: number | null;
  promedio: number | null;
  tramos: { label: string; n: number }[];
  porFuente: Record<FuenteContacto, number>;
}

export const TRAMOS = [
  { label: 'El mismo día', hasta: 1 },
  { label: '1 a 7 días', hasta: 7 },
  { label: '8 a 30 días', hasta: 30 },
  { label: '1 a 3 meses', hasta: 90 },
  { label: 'Más de 3 meses', hasta: Infinity },
] as const;

function medir(casos: { lead: Lead | null | undefined; agendo: string | null | undefined; fin: string | null | undefined }[]): Medida {
  const dias: number[] = [];
  const porFuente: Record<FuenteContacto, number> = { ManyChat: 0, GHL: 0 };
  for (const c of casos) {
    const p = primerContacto(c.lead, c.agendo ?? c.fin);
    const fin = c.fin ? Date.parse(c.fin) : NaN;
    if (!p || !Number.isFinite(fin)) continue;
    const d = (fin - p.fecha) / DIA;
    if (d < 0) continue;
    dias.push(d);
    porFuente[p.fuente]++;
  }
  const tramos = TRAMOS.map((t, i) => ({
    label: t.label,
    n: dias.filter((d) => d < t.hasta && (i === 0 || d >= TRAMOS[i - 1].hasta)).length,
  }));
  return { n: dias.length, total: casos.length, mediana: mediana(dias), promedio: promedio(dias), tramos, porFuente };
}

/** La primera agenda de cada lead (las reprogramaciones y segundas llamadas no cuentan para Time to book). */
function primerasAgendas(agendas: Agenda[]): Agenda[] {
  const primera = new Map<string, Agenda>();
  for (const a of agendas) {
    const k = a.lead_id ?? a.id;
    const f = a.fecha_agendada ?? a.fecha_llamada;
    const prev = primera.get(k);
    if (!prev || f < (prev.fecha_agendada ?? prev.fecha_llamada)) primera.set(k, a);
  }
  return Array.from(primera.values());
}

/** Time to book: del primer contacto al día en que agendó su primera llamada. Sobre todos los que agendaron. */
export function timeToBook(agendas: Agenda[]): Medida {
  return medir(primerasAgendas(agendas).map((a) => ({ lead: a.lead, agendo: a.fecha_agendada, fin: a.fecha_agendada })));
}

/** Time to buy: del primer contacto a la llamada donde compró. Sobre las ventas. */
export function timeToBuy(agendas: Agenda[]): Medida {
  const primeraDe = new Map(primerasAgendas(agendas).map((a) => [a.lead_id ?? a.id, a.fecha_agendada]));
  return medir(agendas.filter(esVenta).map((a) => ({ lead: a.lead, agendo: primeraDe.get(a.lead_id ?? a.id) ?? a.fecha_agendada, fin: a.fecha_llamada })));
}

export function velocidadPorOrigen(agendas: Agenda[]): { origen: Origen; agendas: number; ventas: number; book: Medida; buy: Medida }[] {
  const grupos = new Map<Origen, Agenda[]>();
  for (const a of agendas) {
    const o = origenSinUtm(a);
    grupos.set(o, [...(grupos.get(o) ?? []), a]);
  }
  return Array.from(grupos.entries())
    .map(([origen, ag]) => ({ origen, agendas: new Set(ag.map((a) => a.lead_id ?? a.id)).size, ventas: ag.filter(esVenta).length, book: timeToBook(ag), buy: timeToBuy(ag) }))
    .sort((x, y) => y.ventas - x.ventas || y.agendas - x.agendas);
}

/** "3 días", "2 meses": para mostrar un tiempo. */
export function enPalabras(d: number | null): string {
  if (d === null) return '—';
  if (d < 1) return 'el mismo día';
  if (d < 45) return `${Math.round(d)} día${Math.round(d) === 1 ? '' : 's'}`;
  const m = Math.round(d / 30.4);
  return m < 12 ? `${m} meses` : `${(d / 365).toFixed(1).replace('.', ',')} años`;
}
