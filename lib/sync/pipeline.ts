import type { SupabaseClient } from '@supabase/supabase-js';
import { ids } from '../cliente';
import { ghl, pipeline } from './ghl';

const BASE = 'https://services.leadconnectorhq.com';

async function ghlPut(path: string, body: unknown, method = 'PUT') {
  const res = await fetch(BASE + path, {
    method,
    headers: { Authorization: `Bearer ${process.env.GHL_TOKEN}`, Version: '2021-07-28', Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`GHL ${method} ${path} → ${res.status} ${await res.text()}`);
}

interface Opp { id: string; name?: string; pipelineStageId?: string; status?: string; contact?: { id: string }; contactId?: string }
interface Etapa { id: string; name: string }
interface Msg { direction?: string; dateAdded?: string; messageType?: string; body?: string }

/** Mensajes que el lead mandó (entrantes) entre dos fechas, mirando sus conversaciones de GHL (WhatsApp incluido). */
async function entrantes(locationId: string, contactId: string, desde: number, hasta: number, chat?: string[]): Promise<number | null> {
  try {
    const c = await ghl<{ conversations: { id: string }[] }>('/conversations/search', { locationId, contactId });
    let n = 0;
    const todos: Msg[] = [];
    for (const conv of c.conversations ?? []) {
      const m = await ghl<{ messages: { messages: Msg[] } }>(`/conversations/${conv.id}/messages`, { limit: '100' });
      for (const x of m.messages?.messages ?? []) {
        const t = Date.parse(x.dateAdded ?? '');
        if (x.direction === 'inbound' && t >= desde && t <= hasta) n++;
        if (t >= desde) todos.push(x);
      }
    }
    if (chat) for (const x of todos.sort((a, b) => (a.dateAdded ?? '').localeCompare(b.dateAdded ?? '')).slice(-14)) {
      if (x.body) chat.push(`${(x.dateAdded ?? '').slice(5, 16)} ${x.direction === 'inbound' ? 'LEAD' : 'NOS'}: ${x.body.replace(/\s+/g, ' ').slice(0, 160)}`);
    }
    return n;
  } catch {
    return null; // sin permiso o sin conversación: no se decide
  }
}

/**
 * Ordena el pipeline comercial de GHL según lo que dice el dashboard:
 * Compró → Cliente · Reserva → Reserva $ · llamada por venir → Agendado / Reunión Confirmada ·
 * llamada pasada con asistencia → Seguimiento · no show o cancelada → Seguimiento ·
 * llamada pasada sin resultado: si el lead no escribió nada por WhatsApp entre 3 días antes y 1 día después → No show (y Seguimiento);
 * si escribió, queda en "Revisar" para que el closer cargue el resultado.
 * Agenda con "No compró" y nota que diga "perdido" o "competencia" → oportunidad marcada como perdida.
 * Nunca baja a alguien que ya es Cliente, ni saca de Reserva salvo para pasar a Cliente.
 */
export async function ordenarPipeline(sb: SupabaseClient, dry = false, conChats = false, notaATodos = false): Promise<{ cambios: string[]; noShows: string[]; sinAgenda: string[]; perdidos: string[]; chats?: Record<string, string[]> }> {
  const locationId = ids.ghlLocation();
  if (!locationId) throw new Error('Falta el ID de la sub-cuenta de GHL');
  const pipelineId = await pipeline(locationId);
  const p = await ghl<{ pipelines: { id: string; stages: Etapa[] }[] }>('/opportunities/pipelines', { locationId });
  const etapas = p.pipelines.find((x) => x.id === pipelineId)?.stages ?? [];
  const id = (re: RegExp) => etapas.find((e) => re.test(e.name))?.id;
  const E = { agendado: id(/^agendad/i), confirmada: id(/confirmad/i), seguimiento: id(/seguimiento/i), reserva: id(/reserva/i), cliente: id(/cliente/i), revisar: id(/revisar/i) };
  const nombreEtapa = new Map(etapas.map((e) => [e.id, e.name]));

  // Todas las oportunidades del pipeline (de a 100)
  const opps: Opp[] = [];
  let startAfter: string | undefined;
  let startAfterId: string | undefined;
  for (let i = 0; i < 20; i++) {
    const q: Record<string, string> = { location_id: locationId, pipeline_id: pipelineId, limit: '100' };
    if (startAfter && startAfterId) { q.startAfter = startAfter; q.startAfterId = startAfterId; }
    const r = await ghl<{ opportunities: Opp[]; meta?: { startAfter?: number; startAfterId?: string } }>('/opportunities/search', q);
    const nuevas = (r.opportunities ?? []).filter((o) => !opps.some((x) => x.id === o.id));
    opps.push(...nuevas);
    if (!nuevas.length || !r.meta?.startAfterId || (r.opportunities ?? []).length < 100) break;
    startAfter = String(r.meta.startAfter);
    startAfterId = r.meta.startAfterId;
  }

  // Agendas del dashboard por contacto de GHL
  const { data: leads, error: e1 } = await sb.from('leads').select('id, nombre, ghl_contact_id').not('ghl_contact_id', 'is', null);
  if (e1) throw new Error(`leads: ${e1.message}`);
  const leadPorContacto = new Map((leads ?? []).map((l) => [l.ghl_contact_id as string, l]));
  const { data: agendas, error: e2 } = await sb.from('agendas').select('id, lead_id, fecha_llamada, asistio, compro, confirmada_whatsapp, notas').eq('ignorada', false);
  if (e2) throw new Error(`agendas: ${e2.message}`);
  const porLead = new Map<string, typeof agendas>();
  for (const a of agendas ?? []) porLead.set(a.lead_id, [...(porLead.get(a.lead_id) ?? []), a]);

  const ahora = Date.now();
  const cambios: string[] = [];
  const noShows: string[] = [];
  const sinAgenda: string[] = [];
  const chats: Record<string, string[]> = {};
  for (const o of opps) {
    const contactId = o.contact?.id ?? o.contactId;
    const lead = contactId ? leadPorContacto.get(contactId) : undefined;
    const ags = lead ? (porLead.get(lead.id) ?? []).sort((a, b) => b.fecha_llamada.localeCompare(a.fecha_llamada)) : [];
    // Las abandonadas solo se tocan para pasarlas a perdidas; las ganadas y perdidas no se tocan
    const esPerdido = !!ags.length && ags[0].compro === 'No' && /perdid|competencia/i.test(ags[0].notas ?? '');
    if (o.status && o.status !== 'open' && !(o.status === 'abandoned' && esPerdido)) continue;
    if (!ags.length) { sinAgenda.push(o.name ?? o.id); continue; }
    const actual = o.pipelineStageId;
    const hoyCorto = new Date().toISOString().slice(0, 10).split('-').reverse().slice(0, 2).join('/');
    // Perdido: la última agenda dice "No compró" y la nota lo da por perdido (o se fue con la competencia) → oportunidad perdida
    if (esPerdido && actual !== E.cliente) {
      cambios.push(`${o.name}: ${nombreEtapa.get(actual ?? '') ?? '—'} → Perdido (${(ags[0].notas ?? '').slice(0, 80)})`);
      if (!dry) {
        await ghlPut(`/opportunities/${o.id}`, { pipelineId, status: 'lost' });
        if (contactId) await ghlPut(`/contacts/${contactId}/notes`, { body: `${hoyCorto} · Oportunidad perdida: ${ags[0].notas}. Ordenado automático.` }, 'POST').catch(() => null);
      }
      continue;
    }
    let destino: string | undefined;
    let motivo = '';
    if (ags.some((a) => a.compro === 'Si')) { destino = E.cliente; motivo = 'compró'; }
    else if (ags.some((a) => a.compro === 'Reserva')) { destino = E.reserva; motivo = 'reservó'; }
    else {
      const ult = ags[0];
      const t = Date.parse(ult.fecha_llamada);
      if (t > ahora) {
        destino = ult.confirmada_whatsapp || actual === E.confirmada ? E.confirmada : E.agendado;
        motivo = 'llamada por venir';
      } else if (ult.asistio === 'Asistió') { destino = E.seguimiento; motivo = 'asistió y no compró todavía'; }
      else if (ult.asistio === 'No show' || ult.asistio === 'Canceló') { destino = E.seguimiento; motivo = ult.asistio === 'No show' ? 'no se presentó' : 'canceló'; }
      else if (t < ahora - 2 * 3600000) {
        const chat: string[] = [];
        const n = await entrantes(locationId, contactId!, t - 3 * 86400000, t + 86400000, conChats ? chat : undefined);
        if (conChats && n !== 0) chats[`${lead!.nombre} · llamada ${ult.fecha_llamada.slice(0, 16)}`] = chat;
        if (n === 0) {
          destino = E.seguimiento; motivo = 'no respondió el WhatsApp → no show';
          noShows.push(`${lead!.nombre} (${ult.fecha_llamada.slice(0, 10)})`);
          if (!dry) await sb.from('agendas').update({ asistio: 'No show', editado_por: 'auto-whatsapp' }).eq('id', ult.id);
        } else { destino = E.revisar; motivo = n === null ? 'sin chat para revisar: falta el resultado' : `respondió el WhatsApp (${n} mensajes): falta el resultado`; }
      }
    }
    if (!destino) continue;
    const hoy = new Date().toISOString().slice(0, 10).split('-').reverse().slice(0, 2).join('/');
    if (destino === actual || actual === E.cliente || (actual === E.reserva && destino !== E.cliente)) {
      // ?notas=1: deja asentado por qué está en la etapa en la que está, aunque no se mueva
      if (notaATodos && !dry && contactId) await ghlPut(`/contacts/${contactId}/notes`, { body: `${hoy} · Etapa: ${nombreEtapa.get(actual ?? '') ?? '—'} (${motivo}). Ordenado automático.` }, 'POST').catch(() => null);
      continue;
    }
    cambios.push(`${o.name}: ${nombreEtapa.get(actual ?? '') ?? '—'} → ${nombreEtapa.get(destino)} (${motivo})`);
    if (!dry) {
      await ghlPut(`/opportunities/${o.id}`, { pipelineId, pipelineStageId: destino });
      // Nota en el contacto: qué se movió y por qué (sin tareas a los closers)
      if (contactId) await ghlPut(`/contacts/${contactId}/notes`, { body: `${hoy} · ${nombreEtapa.get(actual ?? '') ?? '—'} → ${nombreEtapa.get(destino)}: ${motivo}. Ordenado automático.` }, 'POST').catch(() => null);
    }
  }
  // Leads que el dashboard da por perdidos: ¿qué oportunidad tienen en GHL y en qué estado?
  const perdidos = (agendas ?? []).filter((a) => a.compro === 'No' && /perdid|competencia/i.test(a.notas ?? ''));
  const contactoDeLead = new Map((leads ?? []).map((l) => [l.id, l]));
  const revisionPerdidos = perdidos.map((a) => {
    const l = contactoDeLead.get(a.lead_id);
    const o = opps.find((x) => (x.contact?.id ?? x.contactId) === l?.ghl_contact_id);
    return `${l?.nombre ?? a.lead_id}: ${o ? `${o.name} · ${o.status} · ${nombreEtapa.get(o.pipelineStageId ?? '') ?? o.pipelineStageId}` : l ? 'sin oportunidad en el pipeline' : 'lead sin contacto de GHL'}`;
  });
  return { cambios, noShows, sinAgenda, perdidos: revisionPerdidos, ...(conChats ? { chats } : {}) };
}
