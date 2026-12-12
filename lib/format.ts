import { LOCALE, ZONA_HORARIA } from './cliente';

/** Miles con punto (1.200), USD con $ adelante, porcentajes con un decimal. */
const nf = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 });
const nf2 = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const DASH = '—';

export function num(v: number | null | undefined, decimals = 0): string {
  if (v === null || v === undefined || Number.isNaN(v)) return DASH;
  return decimals ? new Intl.NumberFormat(LOCALE, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(v) : nf.format(v);
}

export function usd(v: number | null | undefined, decimals = 0): string {
  if (v === null || v === undefined || Number.isNaN(v)) return DASH;
  const sign = v < 0 ? '-' : '';
  const abs = Math.abs(v);
  return `${sign}US$${decimals === 2 ? nf2.format(abs) : nf.format(Math.round(abs))}`;
}

export function pct(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return DASH;
  return `${(v * 100).toFixed(1).replace('.', ',')}%`;
}

export function ratio(a: number, b: number): number | null {
  if (!b) return null;
  return a / b;
}

export function fechaCorta(iso: string | null | undefined): string {
  if (!iso) return DASH;
  const d = new Date(iso);
  return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function fechaHora(iso: string | null | undefined): string {
  if (!iso) return DASH;
  const d = new Date(iso);
  return d.toLocaleString(LOCALE, { timeZone: ZONA_HORARIA, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

export const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

export function nombreMes(mes: string): string {
  const [y, m] = mes.split('-').map(Number);
  return `${MESES[m - 1]} ${y}`;
}

export function mesCorto(mes: string): string {
  const [y, m] = mes.split('-').map(Number);
  return `${MESES[m - 1].slice(0, 3)} ${String(y).slice(2)}`;
}

/** Fecha (YYYY-MM-DD) de un instante en la zona horaria del cliente: el servidor corre en UTC. */
export function diaLocal(d: Date = new Date()): string {
  // en-CA da AAAA-MM-DD directo
  return new Intl.DateTimeFormat('en-CA', { timeZone: ZONA_HORARIA, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

/** Fecha de hoy en la zona horaria del cliente (YYYY-MM-DD). El nombre quedó de cuando solo era Argentina. */
export function hoyAR(): string {
  return diaLocal();
}

export function sumarDias(fecha: string, n: number): string {
  return new Date(new Date(`${fecha.slice(0, 10)}T00:00:00Z`).getTime() + n * 86400000).toISOString().slice(0, 10);
}

export function mesActual(): string {
  return diaLocal().slice(0, 7);
}

export function mesAnterior(mes: string): string {
  const [y, m] = mes.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function mesDe(fecha: string): string {
  return fecha.slice(0, 7);
}

export function diasDelMes(mes: string): string[] {
  const [y, m] = mes.split('-').map(Number);
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${mes}-${String(i + 1).padStart(2, '0')}`);
}

export function variacion(actual: number | null, anterior: number | null): number | null {
  if (actual === null || anterior === null || !anterior) return null;
  return (actual - anterior) / Math.abs(anterior);
}

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
/** "Lunes 27 de octubre" */
export function fechaLarga(dia: string): string {
  const d = new Date(`${dia}T12:00:00Z`);
  const t = `${DIAS[d.getUTCDay()]} ${d.getUTCDate()} de ${MESES[d.getUTCMonth()].toLowerCase()}`;
  return t.charAt(0).toUpperCase() + t.slice(1);
}
