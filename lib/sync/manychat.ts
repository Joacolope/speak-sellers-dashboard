import type { SupabaseClient } from '@supabase/supabase-js';

const API = 'https://api.manychat.com';

interface Suscriptor {
  id: string;
  name?: string | null;
  subscribed?: string | null;
  last_interaction?: string | null;
  ig_last_interaction?: string | null;
  ig_username?: string | null;
  tags?: { id: number; name: string }[];
}

export async function manychat<T>(path: string, params: Record<string, string> = {}): Promise<T> {
  const token = process.env.MANYCHAT_TOKEN;
  if (!token) throw new Error('Falta MANYCHAT_TOKEN');
  const url = new URL(`${API}${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}`, accept: 'application/json' }, cache: 'no-store', signal: AbortSignal.timeout(15000) });
  const cuerpo = (await res.json().catch(() => null)) as { status?: string; data?: T; message?: string } | null;
  if (!res.ok || cuerpo?.status !== 'success') throw new Error(`ManyChat ${path} → ${res.status} ${cuerpo?.message ?? ''}`.trim());
  return cuerpo.data as T;
}

const idDeLink = (url: string) => /\/chat\/(\d+)/.exec(url)?.[1] ?? null;
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Por cada lead con link de ManyChat trae sus etiquetas, desde cuándo está en ManyChat, la última interacción
 * y su usuario de Instagram. Solo lee: no manda mensajes ni cambia nada en ManyChat.
 */
export async function syncManychat(sb: SupabaseClient, dry = false): Promise<string> {
  if (!process.env.MANYCHAT_TOKEN) return 'sin configurar (falta MANYCHAT_TOKEN)';
  const nuevos = await vincularCompradores(sb, dry).catch((e) => ({ vinculados: [] as string[], sinEncontrar: [`error: ${e instanceof Error ? e.message : String(e)}`] }));
  const { data: leads, error } = await sb.from('leads').select('id, nombre, instagram, manychat_url, socio_nombre, socio_manychat_url, socio_email').not('manychat_url', 'is', null);
  if (error) throw new Error(`leads: ${error.message}`);
  let ok = 0;
  const fallas: string[] = [];
  for (const l of leads ?? []) {
    const id = idDeLink(String(l.manychat_url));
    if (!id) continue;
    try {
      const s = await manychat<Suscriptor>('/fb/subscriber/getInfo', { subscriber_id: id });
      if (!dry) {
        const { error: e } = await sb.from('leads').update({
          manychat_tags: (s.tags ?? []).map((t) => t.name),
          manychat_desde: s.subscribed ?? null,
          manychat_ultima: s.ig_last_interaction ?? s.last_interaction ?? null,
          ...(!l.instagram && s.ig_username ? { instagram: `@${s.ig_username}` } : {}),
        }).eq('id', l.id);
        if (e) throw new Error(e.message);
      }
      ok++;
    } catch (e) {
      fallas.push(`${l.nombre}: ${e instanceof Error ? e.message : String(e)}`.slice(0, 120));
    }
    await esperar(120); // ManyChat permite 10 pedidos por segundo
    // Socio/a que compró junto con el lead: si no tiene su chat todavía, se busca por nombre (solo si hay uno solo)
    if (l.socio_nombre || l.socio_manychat_url) {
      try {
        let url = l.socio_manychat_url as string | null;
        if (!url && l.socio_nombre) {
          const pagina = /^https:\/\/app\.manychat\.com\/fb\d+/.exec(String(l.manychat_url))?.[0];
          let hallados = await manychat<Suscriptor[]>('/fb/subscriber/findByName', { name: String(l.socio_nombre) }).catch(() => [] as Suscriptor[]);
          // Si por nombre no aparece, por email (el que dejó en algún formulario de ManyChat)
          if (!hallados?.length && l.socio_email) {
            const uno = await manychat<Suscriptor | Suscriptor[] | null>('/fb/subscriber/findBySystemField', { email: String(l.socio_email) }).catch(() => null);
            hallados = Array.isArray(uno) ? uno : uno ? [uno] : [];
          }
          if (pagina && hallados?.length === 1) url = `${pagina}/chat/${hallados[0].id}`;
          else fallas.push(`${l.socio_nombre}: ${hallados?.length ? `${hallados.length} contactos con ese nombre` : 'no está en ManyChat con ese nombre'}`);
        }
        const sid = url ? idDeLink(url) : null;
        if (sid) {
          const s = await manychat<Suscriptor>('/fb/subscriber/getInfo', { subscriber_id: sid });
          if (!dry) await sb.from('leads').update({ socio_manychat_url: url, socio_manychat_tags: (s.tags ?? []).map((t) => t.name) }).eq('id', l.id);
        }
      } catch (e) {
        fallas.push(`${l.socio_nombre ?? 'socio'}: ${e instanceof Error ? e.message : String(e)}`.slice(0, 120));
      }
      await esperar(120);
    }
  }
  if (fallas.length && !ok) throw new Error(fallas[0]);
  const vinc = nuevos.vinculados.length ? `${dry ? 'vincularía' : 'vinculó'} ${nuevos.vinculados.length} comprador(es) nuevos: ${nuevos.vinculados.join(', ')}. ` : '';
  const sinVinc = nuevos.sinEncontrar.length ? `Sin chat encontrado (${nuevos.sinEncontrar.length}): ${nuevos.sinEncontrar.join(', ')}. ` : '';
  return `${vinc}${sinVinc}${ok} contactos${fallas.length ? ` (${fallas.length} con error: ${fallas.slice(0, 2).join(' · ')})` : ''}`;
}

const normal = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const usuarioIg = (t?: string | null) => (t ?? '').replace(/^@/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/[/?].*$/, '').toLowerCase().trim();

/**
 * Compradores (Compró = Si o Reserva) que todavía no tienen su chat de ManyChat: se buscan solos por email
 * y, si no, por nombre. Se vinculan solo si el resultado es uno (o si coincide el usuario de Instagram).
 * Así las ventas nuevas entran solas a "Ingeniería inversa" con sus etiquetas y piezas comentadas.
 */
export async function vincularCompradores(sb: SupabaseClient, dry = false): Promise<{ vinculados: string[]; sinEncontrar: string[] }> {
  const { data: ventas, error } = await sb.from('agendas').select('lead_id').in('compro', ['Si', 'Reserva']);
  if (error) throw new Error(`agendas: ${error.message}`);
  const ids = Array.from(new Set((ventas ?? []).map((v) => v.lead_id).filter(Boolean)));
  if (!ids.length) return { vinculados: [], sinEncontrar: [] };
  const { data: conChat } = await sb.from('leads').select('manychat_url').not('manychat_url', 'is', null).limit(1);
  const pagina = /^https:\/\/app\.manychat\.com\/fb\d+/.exec(String(conChat?.[0]?.manychat_url ?? ''))?.[0];
  if (!pagina) return { vinculados: [], sinEncontrar: [] };
  const leads: { id: string; nombre: string; email: string | null; instagram: string | null; telefono: string | null }[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error: e } = await sb.from('leads').select('id, nombre, email, instagram, telefono').in('id', ids.slice(i, i + 200)).is('manychat_url', null);
    if (e) throw new Error(`leads: ${e.message}`);
    leads.push(...((data ?? []) as typeof leads));
  }
  const vinculados: string[] = [];
  const sinEncontrar: string[] = [];
  for (const l of leads) {
    const ig = usuarioIg(l.instagram);
    let elegido: Suscriptor | null = null;
    if (l.email) {
      const uno = await manychat<Suscriptor | Suscriptor[] | null>('/fb/subscriber/findBySystemField', { email: l.email }).catch(() => null);
      const hall = Array.isArray(uno) ? uno : uno ? [uno] : [];
      if (hall.length === 1) elegido = hall[0];
      await esperar(120);
    }
    const tel = (l.telefono ?? '').replace(/[^\d+]/g, '');
    if (!elegido && tel.replace(/\D/g, '').length >= 8) {
      const uno = await manychat<Suscriptor | Suscriptor[] | null>('/fb/subscriber/findBySystemField', { phone: tel.startsWith('+') ? tel : `+${tel}` }).catch(() => null);
      const hall = Array.isArray(uno) ? uno : uno ? [uno] : [];
      if (hall.length === 1) elegido = hall[0];
      await esperar(120);
    }
    // Por nombre: el completo y, si tiene 3 o más palabras, también "primer nombre + primer apellido" y "primer nombre + último apellido"
    const nombre = l.nombre.replace(/\(.*?\)/g, '').trim();
    const palabras = nombre.split(/\s+/);
    const variantes = palabras.length >= 3 ? [nombre, `${palabras[0]} ${palabras[1]}`, `${palabras[0]} ${palabras[palabras.length - 2]}`, `${palabras[0]} ${palabras[palabras.length - 1]}`] : [nombre];
    for (const v of Array.from(new Set(variantes))) {
      if (elegido || v.split(/\s+/).length < 2) break;
      const hall = (await manychat<Suscriptor[]>('/fb/subscriber/findByName', { name: v }).catch(() => [] as Suscriptor[])) ?? [];
      const porIg = ig ? hall.filter((h) => usuarioIg(h.ig_username) === ig) : [];
      const exactos = hall.filter((h) => normal(h.name ?? '') === normal(v) || normal(h.name ?? '') === normal(nombre));
      // Con una variante corta se pide más: que coincida el Instagram o que sea el único con ese nombre exacto
      elegido = porIg.length === 1 ? porIg[0] : exactos.length === 1 ? exactos[0] : v === nombre && hall.length === 1 ? hall[0] : null;
      await esperar(120);
    }
    if (!elegido) { sinEncontrar.push(l.nombre); continue; }
    vinculados.push(`${l.nombre}${elegido.ig_username ? ` (@${elegido.ig_username})` : ''}`);
    if (!dry) await sb.from('leads').update({ manychat_url: `${pagina}/chat/${elegido.id}` }).eq('id', l.id);
  }
  return { vinculados, sinEncontrar };
}
