import { agendasDelMes, enPeriodo, esPago, esVenta, plataDelPeriodo } from './metrics';
import { funnelDeLead, type Filtros, type RawBundle } from './types';
import { mesAnterior, mesCorto, mesDe } from './format';

export interface Rentabilidad {
  /** "2026-11" en la tabla mes a mes; vacío en el período o el acumulado */
  mes: string;
  label: string;
  inversion: number;
  invFollowMe: number;
  invWebinar: number;
  agendas: number;
  presentadas: number;
  ventas: number;
  ventasWebinar: number;
  ventasOrganico: number;
  /** Valor total de las ventas nuevas (lo vendido, cobrado o no) */
  vendido: number;
  /** Lo cobrado en el período de ventas cerradas en el período */
  frontEnd: number;
  /** Todo lo cobrado en el período (incluye cuotas de ventas anteriores y renovaciones) */
  facturacion: number;
  /** Lo cobrado hasta hoy (cualquier fecha) de las ventas cerradas en el período, menos reembolsos */
  cobradoClientes: number;
}

const div = (a: number, b: number) => (b ? a / b : null);
export const cac = (r: Rentabilidad) => div(r.inversion, r.ventas);
export const costoAgenda = (r: Rentabilidad) => div(r.inversion, r.agendas);
export const roas = (r: Rentabilidad) => div(r.frontEnd, r.inversion);
export const roasReal = (r: Rentabilidad) => div(r.cobradoClientes, r.inversion);
export const mer = (r: Rentabilidad) => div(r.facturacion, r.inversion);
export const ticket = (r: Rentabilidad) => div(r.vendido, r.ventas);
export const ltvCac = (r: Rentabilidad) => {
  const c = cac(r), t = ticket(r);
  return c && t !== null ? t / c : null;
};

/** Lo que invirtió y lo que trajo un período: CAC, ROAS y compañía. Sin filtro de closer ni fuente. */
export function rentabilidad(b: RawBundle, f: Filtros, label = ''): Rentabilidad {
  const ff: Filtros = { ...f, closer: 'todos', fuente: 'todas' };
  const ads = b.ads.filter((a) => enPeriodo(ff, a.fecha));
  const inv = (fn: (c: string) => boolean) => ads.filter((a) => fn(a.campana)).reduce((s, a) => s + a.inversion, 0);
  const ag = agendasDelMes(b, ff);
  const ventas = ag.filter(esVenta);
  const pagaron = new Set(ag.filter(esPago).map((a) => a.id));
  const plata = plataDelPeriodo(b, ff);
  const conCobro = new Set(b.cobranzas.map((c) => c.agenda_id));
  const cobradoClientes =
    b.cobranzas.filter((c) => pagaron.has(c.agenda_id)).reduce((s, c) => s + c.monto_cobrado, 0) +
    ag.filter((a) => pagaron.has(a.id) && !conCobro.has(a.id)).reduce((s, a) => s + (a.cash_collected ?? 0), 0);
  const funnel = (a: (typeof ag)[number]) => funnelDeLead(a.lead?.funnel, a.lead?.fuente);
  return {
    mes: '',
    label,
    inversion: inv(() => true),
    invFollowMe: inv((c) => c === 'follow_me'),
    invWebinar: inv((c) => c === 'webinar'),
    agendas: ag.length,
    presentadas: ag.filter((a) => a.asistio === 'Asistió').length,
    ventas: ventas.length,
    ventasWebinar: ventas.filter((a) => funnel(a) === 'Webinar').length,
    ventasOrganico: ventas.filter((a) => funnel(a) === 'Orgánico').length,
    vendido: ventas.reduce((s, a) => s + (a.revenue ?? a.cash_collected ?? 0), 0),
    frontEnd: plata.frontEnd,
    facturacion: plata.facturacion,
    cobradoClientes,
  };
}

/**
 * Mes a mes desde el primer mes con anuncios hasta el mes elegido (meses completos; el mes en curso, hasta hoy),
 * más el acumulado de todos esos meses.
 */
export function rentabilidadHistorica(b: RawBundle, f: Filtros): { meses: Rentabilidad[]; total: Rentabilidad } {
  const primero = b.ads.reduce<string | null>((m, a) => (a.inversion > 0 && (!m || a.fecha < m) ? a.fecha : m), null);
  const meses: Rentabilidad[] = [];
  if (primero) {
    const desde = mesDe(primero);
    const lista: string[] = [];
    for (let m = f.mes; m >= desde && lista.length < 36; m = mesAnterior(m)) lista.unshift(m);
    for (const mes of lista) {
      meses.push({ ...rentabilidad(b, { ...f, mes, dia: null, desde: null, hasta: null, rangoAuto: false }), mes, label: mesCorto(mes) });
    }
  }
  const total = meses.reduce<Rentabilidad>(
    (t, r) => ({
      ...t,
      inversion: t.inversion + r.inversion,
      invFollowMe: t.invFollowMe + r.invFollowMe,
      invWebinar: t.invWebinar + r.invWebinar,
      agendas: t.agendas + r.agendas,
      presentadas: t.presentadas + r.presentadas,
      ventas: t.ventas + r.ventas,
      ventasWebinar: t.ventasWebinar + r.ventasWebinar,
      ventasOrganico: t.ventasOrganico + r.ventasOrganico,
      vendido: t.vendido + r.vendido,
      frontEnd: t.frontEnd + r.frontEnd,
      facturacion: t.facturacion + r.facturacion,
      cobradoClientes: t.cobradoClientes + r.cobradoClientes,
    }),
    { mes: '', label: 'Total', inversion: 0, invFollowMe: 0, invWebinar: 0, agendas: 0, presentadas: 0, ventas: 0, ventasWebinar: 0, ventasOrganico: 0, vendido: 0, frontEnd: 0, facturacion: 0, cobradoClientes: 0 },
  );
  return { meses, total };
}
