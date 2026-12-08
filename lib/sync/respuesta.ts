import { ids } from '../cliente';
import type { SupabaseClient } from '@supabase/supabase-js';
import { cuentaInstagram } from './cuentaIg';

const GRAPH = 'https://graph.facebook.com/v21.0';
/** Una respuesta que sale antes de esto se toma como automática (ManyChat) y no cuenta. */
const AUTOMATICA_SEG = 15;
/** "Rápida" = respondida en menos de esto. */
export const RAPIDA_MIN = 5;

async function graph<T>(path: string, params: Record<string, string>, token: string): Promise<T> {
  const url = path.startsWith('http') ? new URL(path) : new URL(`${GRAPH}/${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set('access_token', token);
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Mensajes ${url.pathname} → ${res.status} ${await res.text()}`);
  return res.json() as Promise<T>;
}

interface Mensaje { created_time: string; from?: { id: string; username?: string } }
interface Conversacion {
  id: string;
  updated_time: string;
  participants?: { data: { id: string; username?: string }[] };
  messages?: { data: Mensaje[] };
}

export interface RespuestaLenta { usuario: string; llego: string; espera_min: number | null }

const diaAR = (iso: string) => new Date(Date.parse(iso) - 3 * 3600000).toISOString().slice(0, 10);

export function mediana(v: number[]): number | null {
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * Tiempo de respuesta del setter en los DMs de Instagram (día anterior, hora Argentina).
 * Por cada mensaje que inicia un turno del lead, mide cuánto tardó la primera respuesta humana.
 * Necesita META_TOKEN con instagram_manage_messages y META_PAGE_ID (la página de Facebook conectada a Instagram).
 */
export function calcularRespuesta(conversaciones: Conversacion[], igUser: string, dia: string) {
  const esperas: number[] = [];
  const lentas: RespuestaLenta[] = [];
  let sinRespuesta = 0;
  let idaYVuelta = 0;
  for (const c of conversaciones) {
    const msgs = [...(c.messages?.data ?? [])].sort((a, b) => a.created_time.localeCompare(b.created_time));
    const usuario = c.participants?.data.find((p) => p.id !== igUser)?.username ?? 'sin usuario';
    const delDia = msgs.filter((m) => diaAR(m.created_time) === dia);
    if (delDia.some((m) => m.from?.id !== igUser) && delDia.some((m) => m.from?.id === igUser)) idaYVuelta++;
    for (let i = 0; i < msgs.length; i++) {
      const m = msgs[i];
      const delLead = m.from?.id !== igUser;
      const iniciaTurno = delLead && (i === 0 || msgs[i - 1].from?.id === igUser);
      if (!iniciaTurno || diaAR(m.created_time) !== dia) continue;
      const t0 = Date.parse(m.created_time);
      const resp = msgs.slice(i + 1).find((x) => x.from?.id === igUser && Date.parse(x.created_time) - t0 >= AUTOMATICA_SEG * 1000);
      if (resp) {
        const min = (Date.parse(resp.created_time) - t0) / 60000;
        esperas.push(min);
        lentas.push({ usuario, llego: m.created_time, espera_min: Math.round(min) });
      } else {
        sinRespuesta++;
        lentas.push({ usuario, llego: m.created_time, espera_min: null });
      }
    }
  }
  const med = mediana(esperas);
  return {
    tr_mediana_min: med === null ? null : Math.round(med * 10) / 10,
    tr_promedio_min: esperas.length ? Math.round((esperas.reduce((a, b) => a + b, 0) / esperas.length) * 10) / 10 : null,
    pct_rapidas: esperas.length + sinRespuesta ? esperas.filter((e) => e < RAPIDA_MIN).length / (esperas.length + sinRespuesta) : null,
    sin_respuesta: sinRespuesta,
    conv_api: idaYVuelta,
    // Sin responder primero; después las más lentas
    respuestas_lentas: lentas.sort((a, b) => (b.espera_min ?? Infinity) - (a.espera_min ?? Infinity)).slice(0, 10),
  };
}

/** Permisos que tiene hoy el token de Meta (para saber qué falta conectar). */
export async function permisosMeta(): Promise<{ concedidos: string[]; faltan: string[]; token_info: Record<string, unknown> | null }> {
  const token = process.env.META_TOKEN;
  if (!token) throw new Error('Falta META_TOKEN');
  const r = await graph<{ data: { permission: string; status: string }[] }>('me/permissions', {}, token);
  const concedidos = (r.data ?? []).filter((p) => p.status === 'granted').map((p) => p.permission);
  const necesarios = ['instagram_manage_messages', 'pages_messaging', 'pages_manage_metadata', 'pages_read_engagement', 'instagram_basic'];
  // De qué app es el token, de qué tipo (usuario de sistema o persona) y a qué cuentas alcanza cada permiso
  const info = await graph<{ data?: { app_id?: string; application?: string; type?: string; expires_at?: number; granular_scopes?: { scope: string; target_ids?: string[] }[] } }>(
    'debug_token', { input_token: token }, token,
  ).then((d) => d.data ?? null).catch(() => null);
  const token_info = info ? {
    app_id: info.app_id, app: info.application, tipo: info.type, vence: info.expires_at ? new Date(info.expires_at * 1000).toISOString().slice(0, 10) : 'nunca',
    alcance: (info.granular_scopes ?? []).filter((g) => /messag|instagram_basic|pages_manage_metadata/.test(g.scope)),
  } : null;
  return { concedidos, faltan: necesarios.filter((n) => !concedidos.includes(n)), token_info };
}

/**
 * Lee los DMs de Instagram y guarda, por día, las conversaciones con ida y vuelta (conv_api) y el tiempo de respuesta.
 * `dias` = cuántos días hacia atrás desde ayer (1 = solo ayer). No toca lo que cargó el setter.
 */
export async function syncTiempoRespuesta(sb: SupabaseClient, dry = false, dias = 1): Promise<string> {
  const token = process.env.META_TOKEN;
  const page = ids.metaPagina();
  if (!token) throw new Error('Falta META_TOKEN');
  if (!page) throw new Error('Falta META_PAGE_ID');
  const igUser = await cuentaInstagram();
  const n = Math.min(30, Math.max(1, Math.floor(dias)));
  const fechas = Array.from({ length: n }, (_, i) => diaAR(new Date(Date.now() - (i + 1) * 86400000).toISOString()));
  const ayer = fechas[0];
  const desde = Date.now() - (n + 2) * 86400000;

  // La API de mensajes pide el token de la página, que se obtiene con el del usuario de sistema
  const { access_token: pageToken } = await graph<{ access_token: string }>(page, { fields: 'access_token' }, token);
  const convs: Conversacion[] = [];
  // Meta corta con "reduce the amount of data" si se piden muchas conversaciones con muchos mensajes:
  // se empieza chico y, si igual se queja, se achica a la mitad y se reintenta.
  let tam = 20;
  let next: string | null = `${page}/conversations`;
  const armar = () => ({ platform: 'instagram', fields: `updated_time,participants,messages.limit(${Math.max(10, tam)}){created_time,from}`, limit: String(tam) });
  let params: Record<string, string> = armar();
  for (let paginas = 0; next && paginas < 60 * n; paginas++) {
    let r: { data: Conversacion[]; paging?: { next?: string } };
    try {
      r = await graph(next, params, pageToken);
    } catch (e) {
      if (tam > 5 && /reduce the amount of data/i.test(String(e))) {
        tam = Math.floor(tam / 2);
        if (params.limit) params = armar();
        else next = next.replace(/limit=\d+/, `limit=${tam}`).replace(/messages\.limit\(\d+\)/, `messages.limit(${Math.max(10, tam)})`);
        paginas--;
        continue;
      }
      if (/2534084|advanced access/i.test(String(e))) {
        throw new Error('Meta no deja leer los DMs: la app necesita "acceso avanzado" a instagram_manage_messages (revisión de la app en developers.facebook.com). Hasta entonces las conversaciones no se pueden leer solas.');
      }
      throw e;
    }
    convs.push(...r.data);
    // Vienen ordenadas por última actividad: cortar cuando ya son viejas
    if (!r.data.length || Date.parse(r.data[r.data.length - 1].updated_time) < desde) break;
    next = r.paging?.next ?? null;
    params = {};
  }

  const porDia: string[] = [];
  for (const fecha of fechas) {
    const res = calcularRespuesta(convs, igUser, fecha);
    porDia.push(`${fecha.slice(8, 10)}/${fecha.slice(5, 7)}: ${res.conv_api}`);
    if (!dry) {
      const { error } = await sb.from('setter_diario').upsert({ fecha, ...res, updated_at: new Date().toISOString() }, { onConflict: 'fecha' });
      if (error) throw new Error(`setter_diario: ${error.message}`);
    }
  }
  const r1 = calcularRespuesta(convs, igUser, ayer);
  return `${convs.length} chats leídos · conversaciones con ida y vuelta ${porDia.join(', ')} · respuesta mediana de ayer ${r1.tr_mediana_min ?? '—'} min, ${r1.sin_respuesta} sin responder`;
}
