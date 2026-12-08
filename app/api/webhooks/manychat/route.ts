import { createHmac } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { refrescarDatos } from '@/lib/data';
import { env, igualSeguro } from '@/lib/env';
import { supabase, supabaseConfigurado } from '@/lib/supabase';
import { hoyAR } from '@/lib/format';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

/**
 * Webhook de ManyChat: cuenta solas las conversaciones nuevas de cada día.
 *
 * En ManyChat, en la automatización que se dispara cuando alguien escribe (respuesta predeterminada,
 * palabra clave, respuesta a historia…), se agrega la acción "Solicitud externa" (External Request):
 *   POST https://<dominio>/api/webhooks/manychat?token=<secreto>
 *   Cuerpo: "Agregar datos completos del contacto" (Full Contact Data)
 * Cada contacto cuenta una vez por día. "Nueva" = el contacto se creó hoy en ManyChat (campo subscribed);
 * si el cuerpo no trae esa fecha, es nueva la primera vez que el dashboard ve a ese contacto.
 * Por día quedan en setter_diario las nuevas (conv_manychat, se usan cuando el setter no cargó su reporte)
 * y todas las personas que escribieron (chats_manychat).
 *
 * El secreto es MANYCHAT_WEBHOOK_SECRET si está definido en Vercel; si no, uno derivado de CARGA_API_TOKEN
 * (así la URL que se pega en ManyChat no expone el token de carga). Con ?prueba=1 valida y no guarda.
 */
export function secretoManychat(): string {
  const propio = process.env.MANYCHAT_WEBHOOK_SECRET;
  if (propio && propio.length >= 16) return propio;
  const base = env.cargaToken();
  return base ? createHmac('sha256', base).update('manychat-webhook').digest('hex').slice(0, 40) : '';
}

const texto = (v: unknown, max: number) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, max) || null : null);
/** Día en hora Argentina de una fecha ISO o de un timestamp en segundos / milisegundos. */
function diaAR(v: unknown): string | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : /^\d{9,13}$/.test(String(v)) ? Number(v) : NaN;
  const t = Number.isNaN(n) ? Date.parse(String(v)) : n < 1e11 ? n * 1000 : n;
  return Number.isFinite(t) ? new Date(t - 3 * 3600000).toISOString().slice(0, 10) : null;
}

async function manejarPOST(req: NextRequest): Promise<{ res: NextResponse; guardo: boolean }> {
  const no = (error: string, status: number) => ({ res: NextResponse.json({ error }, { status }), guardo: false });
  const secreto = secretoManychat();
  const token = req.nextUrl.searchParams.get('token') ?? (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!secreto || !igualSeguro(token, secreto)) return no('No autorizado', 401);
  if (!supabaseConfigurado()) return no('Supabase no configurado', 503);

  const crudo = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  // ManyChat manda el contacto en la raíz; por si se arma el cuerpo a mano, también se aceptan estas envolturas
  const c = ((crudo.subscriber ?? crudo.contact ?? crudo.data ?? crudo) as Record<string, unknown>) ?? {};
  const id = texto(c.id ?? c.subscriber_id ?? c.user_id ?? c.ig_id, 40);
  if (!id || !/^[A-Za-z0-9_-]{3,40}$/.test(id)) return no('Falta el id del contacto (mandá los datos completos del contacto)', 400);

  const fecha = hoyAR();
  const alta = diaAR(c.subscribed ?? c.subscribed_at ?? c.created_at);
  const sb = supabase();
  let nuevo: boolean;
  if (alta) nuevo = alta === fecha;
  else {
    const { count } = await sb.from('conversaciones_manychat').select('subscriber_id', { count: 'exact', head: true }).eq('subscriber_id', id).lt('fecha', fecha);
    nuevo = !count;
  }
  const nombre = texto(c.name ?? [c.first_name, c.last_name].filter(Boolean).join(' '), 120);
  const instagram = texto(c.ig_username ?? c.instagram, 60);
  if (req.nextUrl.searchParams.get('prueba') === '1') {
    return { res: NextResponse.json({ ok: true, prueba: true, fecha, contacto: id, nombre, instagram, nueva: nuevo }), guardo: false };
  }

  // Una fila por contacto y día: si vuelve a escribir el mismo día, no se cuenta de nuevo
  const { error } = await sb.from('conversaciones_manychat').upsert({ fecha, subscriber_id: id, nombre, instagram, nuevo }, { onConflict: 'fecha,subscriber_id', ignoreDuplicates: true });
  if (error) return no('No se pudo guardar', 500);
  const [{ count: nuevas }, { count: chats }] = await Promise.all([
    sb.from('conversaciones_manychat').select('subscriber_id', { count: 'exact', head: true }).eq('fecha', fecha).eq('nuevo', true),
    sb.from('conversaciones_manychat').select('subscriber_id', { count: 'exact', head: true }).eq('fecha', fecha),
  ]);
  // Solo se pisan los contadores de ManyChat: lo que cargó el setter queda como está
  const { error: e2 } = await sb.from('setter_diario').upsert({ fecha, conv_manychat: nuevas ?? 0, chats_manychat: chats ?? 0, updated_at: new Date().toISOString() }, { onConflict: 'fecha' });
  if (e2) return no('No se pudo guardar el total del día', 500);
  return { res: NextResponse.json({ ok: true, fecha, nueva: nuevo, nuevas_hoy: nuevas ?? 0, conversaciones_hoy: chats ?? 0 }), guardo: true };
}

/** Después de escribir se descarta la caché de datos, así el dashboard muestra lo nuevo al instante. */
export async function POST(req: NextRequest) {
  const { res, guardo } = await manejarPOST(req);
  if (guardo) refrescarDatos();
  return res;
}
