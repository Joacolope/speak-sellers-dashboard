import { CLIENTE } from '../cliente';
import { ghl } from './ghl';

interface ConvGhl {
  id: string;
  contactId?: string;
  dateAdded?: number | string;
  lastMessageDate?: number | string;
  lastMessageType?: string;
  lastMessageDirection?: string;
  type?: string;
}

const ms = (v: number | string | undefined) => (v === undefined ? NaN : typeof v === 'number' ? v : /^\d+$/.test(v) ? Number(v) : Date.parse(v));
const diaAR = (t: number) => new Date(t - 3 * 3600000).toISOString().slice(0, 10);
/** TYPE_INSTAGRAM → Instagram, TYPE_WHATSAPP → WhatsApp… */
const canal = (t?: string) => {
  const s = (t ?? '').toUpperCase();
  return s.includes('INSTAGRAM') ? 'Instagram' : s.includes('WHATSAPP') ? 'WhatsApp' : s.includes('FACEBOOK') || s.includes('FB') ? 'Facebook' : s.includes('SMS') ? 'SMS' : s.includes('EMAIL') ? 'Email' : s.includes('CALL') ? 'Llamada' : s || 'Otro';
};

/**
 * Conversaciones de GoHighLevel de los últimos `dias` (solo lee): por día y canal, cuántas se abrieron
 * (chat nuevo) y cuántas tuvieron su último mensaje ese día.
 */
export async function conversacionesGhl(dias: number): Promise<{ leidas: number; tipos: Record<string, number>; nuevas: Record<string, Record<string, number>>; activas: Record<string, Record<string, number>>; ejemplo: unknown }> {
  const locationId = CLIENTE.ghl.locationId ?? process.env.GHL_LOCATION_ID ?? '';
  const desde = Date.now() - dias * 86400000;
  const convs: ConvGhl[] = [];
  let cursor: string | null = null;
  for (let p = 0; p < 40; p++) {
    const params: Record<string, string> = { locationId, limit: '100', sortBy: 'last_message_date', sort: 'desc' };
    if (cursor) params.startAfterDate = cursor;
    const r = await ghl<{ conversations: ConvGhl[] }>('/conversations/search', params);
    const lote = r.conversations ?? [];
    convs.push(...lote);
    const ultimo = lote[lote.length - 1];
    const t = ms(ultimo?.lastMessageDate);
    if (lote.length < 100 || !Number.isFinite(t) || t < desde) break;
    cursor = String(t);
  }
  const tipos: Record<string, number> = {};
  const nuevas: Record<string, Record<string, number>> = {};
  const activas: Record<string, Record<string, number>> = {};
  const sumar = (o: Record<string, Record<string, number>>, dia: string, c: string) => { (o[dia] ??= {})[c] = (o[dia][c] ?? 0) + 1; };
  const vistos = new Set<string>();
  for (const c of convs) {
    if (vistos.has(c.id)) continue;
    vistos.add(c.id);
    const k = canal(c.lastMessageType ?? c.type);
    tipos[`${c.lastMessageType ?? '—'} / ${c.type ?? '—'}`] = (tipos[`${c.lastMessageType ?? '—'} / ${c.type ?? '—'}`] ?? 0) + 1;
    const alta = ms(c.dateAdded);
    const ult = ms(c.lastMessageDate);
    if (Number.isFinite(alta) && alta >= desde) sumar(nuevas, diaAR(alta), k);
    if (Number.isFinite(ult) && ult >= desde) sumar(activas, diaAR(ult), k);
  }
  const e = convs[0] as unknown as Record<string, unknown> | undefined;
  // Un ejemplo sin datos personales, para ver qué campos manda GHL
  const ejemplo = e ? Object.fromEntries(Object.entries(e).map(([key, v]) => [key, /name|email|phone|body|contactId|id$/i.test(key) ? '…' : v])) : null;
  return { leidas: vistos.size, tipos, nuevas, activas, ejemplo };
}

