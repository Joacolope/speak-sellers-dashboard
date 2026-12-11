import type { SupabaseClient } from '@supabase/supabase-js';
import { CLOSERS, PLATAFORMAS, type PlataformaPago } from '../types';
import { bajarPlanilla, compararPlanilla, leerPlanilla, planillaId, type CobroDashboard, type PagoPlanilla } from './planilla';

/**
 * Carga automática desde la planilla de finanzas. Cada pago de la pestaña del mes que no está en Cobranzas
 * se carga solo: se busca el lead por nombre y se suma el cobro a su llamada; si el lead no existe, se crea.
 * Nunca pisa lo cargado: solo agrega cobros y completa campos vacíos de la llamada. Lo dudoso no se carga
 * y queda en el aviso del control (nombre que se parece a dos leads, pago sin fecha, mismo pago con otro monto).
 */

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const VACIAS = new Set(['del', 'las', 'los', 'por', 'con']);
const palabras = (s: string) => norm(s).split(' ').filter((p) => p.length >= 3 && !VACIAS.has(p));

/** Dos palabras de un nombre son "la misma" si son iguales, una empieza con la otra (Rafa / Rafael) o difieren en una letra (Emanuel / Emmanuel). */
function parecidas(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a))) return true;
  if (a.length < 5 || b.length < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, dif = 0;
  while (i < a.length && j < b.length) {
    if (a.at(i) === b.at(j)) { i++; j++; continue; }
    if (++dif > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return dif + (a.length - i) + (b.length - j) <= 1;
}
const enComun = (x: string, y: string) => { const ys = palabras(y); return palabras(x).filter((p) => ys.some((q) => parecidas(p, q))).length; };

/** Un lead es el de la planilla si comparten 2 palabras del nombre, o 1 cuando alguno de los dos nombres tiene una sola. */
function buscarLead(cliente: string, leads: { id: string; nombre: string }[]): { lead?: { id: string; nombre: string }; dudoso: boolean; porUnaPalabra?: boolean } {
  const puntaje = leads.map((l) => ({ l, n: enComun(cliente, l.nombre), corto: Math.min(palabras(cliente).length, palabras(l.nombre).length) <= 1 }));
  const ok = puntaje.filter((p) => p.n >= 2 || (p.n === 1 && p.corto));
  if (ok.length) {
    const max = Math.max(...ok.map((p) => p.n));
    const mejores = ok.filter((p) => p.n === max);
    return mejores.length === 1 ? { lead: mejores[0].l, dudoso: false, porUnaPalabra: max === 1 } : { dudoso: true };
  }
  // Se parece a alguien por una sola palabra (Santiago, David): no se carga a ciegas ni se crea un lead repetido
  return { dudoso: puntaje.some((p) => p.n >= 1) };
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
/** "3 dic", "10DIC 500 - 10ENE 1500", "2 dici 550 usd" → la primera fecha que aparece, en el año que corresponde. */
export function proximaFecha(texto: string | undefined, desde: string): string | null {
  const m = norm(texto ?? '').replace(/(\d)([a-z])/g, '$1 $2').match(/\b(\d{1,2}) (?:de )?(ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)/);
  if (!m) return null;
  const mes = MESES.indexOf(m[2]) + 1;
  let anio = Number(desde.slice(0, 4));
  if (mes < Number(desde.slice(5, 7))) anio++;
  const dia = Math.min(Number(m[1]), 31);
  return `${anio}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

function plataformaDe(medio: string | undefined): PlataformaPago | null {
  const m = norm(medio ?? '');
  if (!m) return null;
  if (m.includes('stripe')) return 'Stripe';
  if (m.includes('wise')) return 'Wise';
  if (/binance|usdt|cripto|crypto/.test(m)) return 'Cripto';
  if (m.includes('mercado')) return 'Mercado Pago';
  if (m.includes('dolarapp') || m.includes('dolar app')) return 'DólarApp';
  if (m.includes('efectivo')) return 'Efectivo';
  if (m.includes('hotmart')) return 'Hotmart';
  if (m.includes('relay')) return 'Relay';
  if (m.includes('payoneer')) return 'Payoneer';
  if (m.includes('prex')) return 'Prex';
  if (m.includes('uala')) return 'Ualá';
  return (PLATAFORMAS as string[]).includes('Otro') ? 'Otro' : null;
}

const closerDe = (texto: string) => CLOSERS.find((c) => norm(texto).startsWith(norm(c))) ?? null;

function fuenteDe(texto: string | undefined): { fuente: string; funnel: string | null } {
  const f = norm(texto ?? '');
  if (f.startsWith('webinar')) return { fuente: 'Webinar', funnel: 'Webinar' };
  if (f.startsWith('instagram')) return { fuente: 'Instagram', funnel: null };
  if (f.startsWith('referid')) return { fuente: 'Referido', funnel: null };
  if (f.startsWith('youtube')) return { fuente: 'YouTube', funnel: 'YouTube' };
  return { fuente: 'Otro', funnel: null };
}

export interface ResultadoCarga {
  cargados: string[];
  creados: string[];
  saltados: string[];
}

/** Carga los pagos del mes que faltan en el dashboard. Con `dry` solo dice qué haría. */
export async function cargarDesdePlanilla(sb: SupabaseClient, mes: string, dry = false): Promise<ResultadoCarga> {
  const id = planillaId();
  if (!id) throw new Error('falta el ID de la planilla');
  const planilla = leerPlanilla(await bajarPlanilla(id, mes));
  const [y, m] = mes.split('-').map(Number);
  const fin = `${mes}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;

  type Cobro = { fecha_cobro: string; monto_cobrado: number; es_reembolso: boolean; agenda_id: string; agendas: { lead_id: string; leads: { nombre: string } | null } | null };
  const { data: cobs, error } = await sb.from('cobranzas').select('fecha_cobro, monto_cobrado, es_reembolso, agenda_id, agendas(lead_id, leads(nombre))').gte('fecha_cobro', `${mes}-01`).lte('fecha_cobro', fin);
  if (error) throw new Error(`cobranzas: ${error.message}`);
  const cobros = ((cobs ?? []) as unknown as Cobro[]).filter((c) => !c.es_reembolso);
  const delDashboard: (CobroDashboard & { lead: string | null })[] = cobros.map((c) => ({ nombre: c.agendas?.leads?.nombre ?? 'Sin nombre', fecha: c.fecha_cobro, usd: Number(c.monto_cobrado), lead: c.agendas?.lead_id ?? null }));
  const comp = compararPlanilla(planilla, delDashboard);

  const { data: leadsData, error: eL } = await sb.from('leads').select('id, nombre');
  if (eL) throw new Error(`leads: ${eL.message}`);
  const leads = (leadsData ?? []) as { id: string; nombre: string }[];

  const res: ResultadoCarga = { cargados: [], creados: [], saltados: [] };
  const sobran = comp.sobranEnDashboard as (CobroDashboard & { lead: string | null })[];

  for (const p of comp.faltanEnDashboard as PagoPlanilla[]) {
    const quien = `${p.cliente} USD ${p.usd}`;
    if (!p.fecha) { res.saltados.push(`${quien}: sin fecha de pago`); continue; }
    const { lead, dudoso, porUnaPalabra } = buscarLead(p.cliente, leads);
    if (!lead && dudoso) { res.saltados.push(`${quien}: el nombre se parece a más de un lead`); continue; }
    // Coincide solo el nombre de pila ("Sebastian"): vale si ese lead tuvo una llamada a ±10 días del pago
    if (lead && porUnaPalabra) {
      const t = Date.parse(`${p.fecha}T12:00:00-03:00`);
      const { data: cerca } = await sb.from('agendas').select('id').eq('lead_id', lead.id).eq('ignorada', false)
        .gte('fecha_llamada', new Date(t - 10 * 86400000).toISOString()).lte('fecha_llamada', new Date(t + 10 * 86400000).toISOString()).limit(1);
      if (!cerca?.length) { res.saltados.push(`${quien}: solo coincide el nombre con ${lead.nombre} y no tuvo llamada esos días`); continue; }
    }
    // Mismo lead, cobro del dashboard sin pareja a ±7 días: es el mismo pago con otro monto (tipo de cambio), no uno nuevo
    if (lead && sobran.some((s) => s.lead === lead.id && Math.abs(Date.parse(s.fecha) - Date.parse(p.fecha!)) <= 7 * 86400000)) {
      res.saltados.push(`${quien}: ya hay un cobro de ${lead.nombre} con otro monto esos días`);
      continue;
    }
    const closer = closerDe(p.closer);
    const { fuente, funnel } = fuenteDe(p.fuente);
    const completo = /complet/i.test(p.estado ?? '') || p.pendiente === 0;

    if (dry) { (lead ? res.cargados : res.creados).push(lead ? `${quien} → ${lead.nombre}` : `${quien} (lead nuevo)`); continue; }

    // La llamada a la que se suma el cobro: la del lead más cercana a la fecha del pago; si no tiene, se crea
    type AgendaMin = { id: string; closer: string; compro: string | null; metodo_pago: string | null; revenue: number | null; asistio: string };
    let agenda: AgendaMin | null = null;
    let leadId = lead?.id ?? null;
    if (!leadId) {
      if (!closer) { res.saltados.push(`${quien}: lead nuevo sin closer reconocible ("${p.closer}")`); continue; }
      const { data: nuevo, error: eN } = await sb.from('leads')
        .insert({ nombre: p.cliente.replace(/\s+/g, ' ').trim(), fuente, ...(funnel ? { funnel } : {}), source: 'agente', notas: 'Creado desde la planilla de finanzas', editado_por: 'planilla' })
        .select('id').single();
      if (eN || !nuevo) { res.saltados.push(`${quien}: no se pudo crear el lead`); continue; }
      leadId = nuevo.id as string;
      leads.push({ id: leadId, nombre: p.cliente });
    } else {
      const { data: ags } = await sb.from('agendas').select('id, closer, compro, metodo_pago, revenue, asistio, fecha_llamada').eq('lead_id', leadId).eq('ignorada', false);
      const t = Date.parse(`${p.fecha}T12:00:00-03:00`);
      const cerca = (ags ?? []).filter((a) => Date.parse(a.fecha_llamada) <= t + 3 * 86400000).sort((a, b) => Date.parse(b.fecha_llamada) - Date.parse(a.fecha_llamada));
      agenda = (cerca.at(0) ?? (ags ?? []).at(0) ?? null) as AgendaMin | null;
    }
    if (!agenda) {
      const c = closer ?? null;
      if (!c) { res.saltados.push(`${quien}: no tiene llamada y la planilla no dice el closer`); continue; }
      const { data: nueva, error: eA } = await sb.from('agendas')
        .insert({ lead_id: leadId, closer: c, fecha_llamada: `${p.fecha}T19:00:00-03:00`, asistio: 'Asistió', oferta_hecha: true, source: 'agente', editado_por: 'planilla', notas: 'Creada desde la planilla de finanzas', ...(p.renovacion ? { tipo_venta: 'Renovación' } : {}) })
        .select('id, closer, compro, metodo_pago, revenue, asistio').single();
      if (eA || !nueva) { res.saltados.push(`${quien}: no se pudo crear la llamada`); continue; }
      agenda = nueva as AgendaMin;
    }

    // Lo que falta: lo que dice la planilla; si no lo dice, el valor total menos todo lo cobrado
    const { data: previos } = await sb.from('cobranzas').select('monto_cobrado').eq('agenda_id', agenda!.id);
    const yaCobrado = (previos ?? []).reduce((s, c) => s + Number(c.monto_cobrado), 0);
    const valor = agenda!.revenue ?? p.ticket ?? null;
    const pendiente = completo ? 0 : p.pendiente ?? (valor ? Math.max(0, Math.round((valor - yaCobrado - p.usd) * 100) / 100) : null);
    const { error: eC } = await sb.from('cobranzas').insert({
      agenda_id: agenda!.id,
      fecha_cobro: p.fecha,
      monto_cobrado: p.usd,
      pendiente,
      cuotas_restantes: completo ? 0 : null,
      proximo_vencimiento: completo ? null : proximaFecha(p.proximo, p.fecha),
      closer: agenda!.closer,
      es_reembolso: false,
      plataforma: plataformaDe(p.plataforma),
      source: 'agente',
      editado_por: 'planilla',
      notas: `Cargado desde la planilla (${p.original}${p.proximo ? ` · próximo pago: ${p.proximo}` : ''})`,
    });
    if (eC) { res.saltados.push(`${quien}: no se pudo guardar el cobro`); continue; }

    // Completar la llamada sin pisar lo cargado: compró, método, valor total y lo cobrado (suma de sus cobros)
    const total = Math.round((yaCobrado + p.usd) * 100) / 100;
    const patch: Record<string, unknown> = { cash_collected: total, editado_por: 'planilla', updated_at: new Date().toISOString() };
    // Menos de la mitad del ticket pagado y sin estar completo = reserva, no venta
    const esReserva = !completo && !!p.ticket && total < p.ticket / 2;
    if (!agenda!.compro || agenda!.compro === 'No') patch.compro = esReserva ? 'Reserva' : 'Si';
    if (agenda!.compro === 'Reserva' && completo) patch.compro = 'Si';
    if (!agenda!.metodo_pago) patch.metodo_pago = completo && total >= (p.ticket ?? total) ? 'PIF' : 'Cuotas';
    if (agenda!.revenue == null && p.ticket) patch.revenue = p.ticket;
    if (agenda!.asistio === 'Pendiente') { patch.asistio = 'Asistió'; patch.oferta_hecha = true; }
    await sb.from('agendas').update(patch).eq('id', agenda!.id);
    (lead ? res.cargados : res.creados).push(lead ? `${quien} → ${lead.nombre}` : `${quien} (lead nuevo)`);
  }
  return res;
}
