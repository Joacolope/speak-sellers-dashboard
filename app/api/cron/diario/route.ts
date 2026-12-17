import { NextResponse, type NextRequest } from 'next/server';
import { refrescarDatos } from '@/lib/data';
import { supabase, supabaseConfigurado } from '@/lib/supabase';
import { bearerValido, env } from '@/lib/env';
import { ghl, syncGhl } from '@/lib/sync/ghl';
import { accionesMeta, syncMetaAds, syncMetaCampanas } from '@/lib/sync/meta';
import { comentariosDeUsuario, historialPublicaciones, revisarAutomatizacion, syncIgOrganico } from '@/lib/sync/ig';
import { CLIENTE, ids } from '@/lib/cliente';
import { manychat, syncManychat } from '@/lib/sync/manychat';
import { vencimientoMeta } from '@/lib/sync/vencimiento';
import { permisosMeta, syncTiempoRespuesta } from '@/lib/sync/respuesta';
import { conversacionesGhl } from '@/lib/sync/conversaciones';
import { controlPlanilla, planillaId } from '@/lib/sync/planilla';
import { cargarDesdePlanilla } from '@/lib/sync/planilla-carga';
import { autoCorregirAgendas } from '@/lib/sync/agendas-auto';
import { ordenarPipeline } from '@/lib/sync/pipeline';
import { mesActual, mesAnterior } from '@/lib/format';

export const maxDuration = 300;
export const dynamic = 'force-dynamic';

/**
 * Cron diario (06:00 AR = 09:00 UTC, ver vercel.json). La tarea programada de las 23:22 AR también lo llama.
 * Probar a mano: GET /api/cron/diario?dry=1 con header Authorization: Bearer $CRON_SECRET.
 * Si una fuente falla, las otras siguen; el error queda en log_agente.
 */
async function manejarGET(req: NextRequest) {
  // Vercel manda CRON_SECRET (mín. 32 caracteres) en el header. También se puede correr a mano con CARGA_API_TOKEN.
  const authz = req.headers.get('authorization');
  if (!bearerValido(authz, env.cronSecret()) && !bearerValido(authz, env.cargaToken())) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  }
  if (!supabaseConfigurado()) return NextResponse.json({ error: 'Supabase no configurado' }, { status: 503 });

  const dry = req.nextUrl.searchParams.get('dry') === '1';
  const sb = supabase();
  const resultados: Record<string, string> = {};
  const errores: string[] = [];

  const correr = async (nombre: string, fn: () => Promise<string>) => {
    try {
      resultados[nombre] = await fn();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      errores.push(`${nombre} error: ${msg}`);
      resultados[nombre] = `error: ${msg}`;
    }
  };

  // ?solo=manychat corre una sola fuente (para probar o refrescar sin esperar a la mañana)
  const solo = req.nextUrl.searchParams.get('solo');
  // ?solo=pipeline[&dry=1] ordena las etapas del pipeline de GHL según el dashboard y los chats de WhatsApp
  if (solo === 'pipeline') {
    try {
      return NextResponse.json({ ok: true, dry, ...(await ordenarPipeline(sb, dry, req.nextUrl.searchParams.get('chats') === '1', req.nextUrl.searchParams.get('notas') === '1')) });
    } catch (e) {
      return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 502 });
    }
  }
  // ?solo=metaacciones → qué acciones informa Meta por campaña (solo lee; sirve para ubicar la de seguidores)
  if (solo === 'metaacciones') return NextResponse.json(await accionesMeta().catch((e) => ({ error: (e as Error).message })));
  // ?solo=meta[&dry=1] trae solo los anuncios de Meta (gasto, conversaciones, seguidores) y la foto de las campañas
  if (solo === 'meta') {
    await correr('Meta Ads', () => syncMetaAds(sb, dry));
    await correr('Campañas', () => syncMetaCampanas(sb, dry));
    return NextResponse.json({ ok: errores.length === 0, dry, resultados, errores });
  }
  if (solo === 'agendas') {
    await correr('Agendas', async () => (await autoCorregirAgendas(sb, dry)).cambios.join('; ') || 'nada que corregir');
    return NextResponse.json({ ok: errores.length === 0, dry, resultados, errores });
  }
  if (solo === 'manychat') {
    await correr('ManyChat', () => syncManychat(sb, dry));
    return NextResponse.json({ ok: errores.length === 0, dry, resultados, errores });
  }
  // ?solo=respuesta[&dias=7][&dry=1] lee los DMs de Instagram: conversaciones por día y tiempo de respuesta.
  // Devuelve también los permisos del token de Meta, para saber qué falta conectar si Meta lo rechaza.
  if (solo === 'respuesta') {
    const dias = Math.min(30, Math.max(1, Number(req.nextUrl.searchParams.get('dias')) || 1));
    const permisos = await permisosMeta().catch((e) => ({ error: e instanceof Error ? e.message : String(e) }));
    await correr('Mensajes IG', () => syncTiempoRespuesta(sb, dry, dias));
    if (!dry && !errores.length) refrescarDatos();
    return NextResponse.json({ ok: errores.length === 0, dry, resultados, errores, permisos });
  }
  // ?solo=conversaciones&dias=7 cuenta las conversaciones de GoHighLevel por día y canal (solo lee)
  if (solo === 'conversaciones') {
    const dias = Math.min(60, Math.max(1, Number(req.nextUrl.searchParams.get('dias')) || 7));
    try {
      return NextResponse.json({ ok: true, dias, ...(await conversacionesGhl(dias)) });
    } catch (e) {
      return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 502 });
    }
  }
  // ?solo=buscar&nombre=...&email=... busca un contacto en ManyChat (solo lee): id, nombre, usuario de IG y etiquetas
  if (solo === 'buscar') {
    const q = req.nextUrl.searchParams;
    type S = { id: string; name?: string; ig_username?: string | null; subscribed?: string | null; tags?: { name: string }[] };
    const hallados: S[] = [];
    const nombre = q.get('nombre')?.trim();
    const email = q.get('email')?.trim();
    // ?id= devuelve la ficha completa del contacto (campos personalizados incluidos)
    const id = q.get('id')?.trim();
    if (id && /^\d+$/.test(id)) return NextResponse.json(await manychat<unknown>('/fb/subscriber/getInfo', { subscriber_id: id }).catch((e) => ({ error: String(e) })));
    if (nombre) hallados.push(...(await manychat<S[]>('/fb/subscriber/findByName', { name: nombre }).catch(() => [] as S[])));
    if (email) {
      const uno = await manychat<S | S[] | null>('/fb/subscriber/findBySystemField', { email }).catch(() => null);
      hallados.push(...(Array.isArray(uno) ? uno : uno ? [uno] : []));
    }
    return NextResponse.json(hallados.slice(0, 20).map((h) => ({ id: h.id, nombre: h.name, ig: h.ig_username, desde: h.subscribed, tags: (h.tags ?? []).map((t) => t.name) })));
  }
  // ?solo=telefonos&nombres=Ana Pérez|Juan Gómez → busca el teléfono de cada uno en el dashboard, ManyChat y GHL (solo lee)
  if (solo === 'telefonos') {
    const nombres = (req.nextUrl.searchParams.get('nombres') ?? '').split('|').map((n) => n.trim()).filter(Boolean).slice(0, 40);
    const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
    const digitos = (t?: string | null) => { const d = (t ?? '').replace(/\D/g, ''); return d.length >= 7 ? `+${d}` : null; };
    const loc = ids.ghlLocation() ?? '';
    type Hall = { fuente: string; nombre: string; tel: string };
    type Sub = { id: string; name?: string | null; phone?: string | null; whatsapp_phone?: string | null; ig_username?: string | null };
    const coincide = (buscado: string, hallado: string) => {
      const b = norm(buscado).split(' ').filter((x) => x.length > 2);
      const h = norm(hallado).split(' ');
      if (!b.length) return false;
      const ok = b.filter((x) => h.some((y) => y === x || (x.length > 3 && (y.startsWith(x) || x.startsWith(y)))));
      return b.length === 1 ? ok.length === 1 : ok.length >= 2;
    };
    const salida: { nombre: string; hallados: Hall[] }[] = [];
    for (const nombre of nombres) {
      const hallados: Hall[] = [];
      const add = (fuente: string, n: string, t?: string | null) => { const tel = digitos(t); if (tel && !hallados.some((x) => x.tel === tel)) hallados.push({ fuente, nombre: n, tel }); };
      const palabras = norm(nombre).split(' ');
      const variantes = Array.from(new Set([nombre, palabras.length >= 3 ? `${palabras[0]} ${palabras[1]}` : '', palabras.length >= 2 ? `${palabras[0]} ${palabras[palabras.length - 1]}` : '', palabras[palabras.length - 1]].filter((v) => v && v.length > 2)));
      // Dashboard: todos los leads, por apellido
      const apellido = palabras[palabras.length - 1];
      const { data: ls } = await sb.from('leads').select('nombre, telefono, email, manychat_url, ghl_contact_id').ilike('nombre', `%${apellido.replace(/[aeiou]/g, '_')}%`).limit(30);
      const propios = (ls ?? []).filter((l) => coincide(nombre, l.nombre));
      const emails = new Set<string>();
      for (const l of propios) {
        add('dashboard', l.nombre, l.telefono);
        if (l.email) emails.add(l.email);
        const mc = /\/chat\/(\d+)/.exec(l.manychat_url ?? '')?.[1];
        if (mc) {
          const i = await manychat<Sub>('/fb/subscriber/getInfo', { subscriber_id: mc }).catch(() => null);
          if (i) { add('manychat', i.name ?? l.nombre, i.whatsapp_phone); add('manychat', i.name ?? l.nombre, i.phone); }
        }
        if (l.ghl_contact_id) {
          const c = await ghl<{ contact: { firstName?: string; lastName?: string; phone?: string } }>(`/contacts/${l.ghl_contact_id}`).catch(() => null);
          if (c?.contact) add('ghl', `${c.contact.firstName ?? ''} ${c.contact.lastName ?? ''}`.trim(), c.contact.phone);
        }
      }
      // ManyChat por nombre
      for (const v of variantes.filter((x) => x.includes(' '))) {
        const subs = (await manychat<Sub[]>('/fb/subscriber/findByName', { name: v }).catch(() => [] as Sub[])) ?? [];
        for (const sub of subs.filter((x) => coincide(nombre, x.name ?? ''))) { add('manychat', sub.name ?? '', sub.whatsapp_phone); add('manychat', sub.name ?? '', sub.phone); }
        await new Promise((r) => setTimeout(r, 120));
      }
      for (const e of Array.from(emails)) {
        const uno = await manychat<Sub | Sub[] | null>('/fb/subscriber/findBySystemField', { email: e }).catch(() => null);
        for (const sub of Array.isArray(uno) ? uno : uno ? [uno] : []) { add('manychat', sub.name ?? '', sub.whatsapp_phone); add('manychat', sub.name ?? '', sub.phone); }
      }
      // GHL: contactos y conversaciones (WhatsApp), por cada variante y por email
      if (loc) {
        for (const q of [...variantes, ...Array.from(emails)]) {
          const r = await fetch('https://services.leadconnectorhq.com/contacts/search', {
            method: 'POST', cache: 'no-store',
            headers: { Authorization: `Bearer ${process.env.GHL_TOKEN}`, Version: '2021-07-28', Accept: 'application/json', 'Content-Type': 'application/json' },
            body: JSON.stringify({ locationId: loc, pageLimit: 20, query: q }),
          }).then(async (x) => (x.ok ? x.json() : (errores.push(`ghl ${x.status} ${(await x.text()).slice(0, 80)}`), null))).catch((e) => (errores.push(String(e).slice(0, 80)), null)) as { contacts?: { firstName?: string; lastName?: string; contactName?: string; phone?: string; email?: string }[] } | null;
          for (const c of r?.contacts ?? []) {
            const n = c.contactName || `${c.firstName ?? ''} ${c.lastName ?? ''}`;
            if (coincide(nombre, n) || (c.email && emails.has(c.email))) add('ghl', n.trim(), c.phone);
          }
          const cv = await ghl<{ conversations: { fullName?: string; contactName?: string; phone?: string; email?: string }[] }>('/conversations/search', { locationId: loc, query: q, limit: '20' }).catch((e) => (errores.push(String(e).slice(0, 80)), null));
          for (const c of cv?.conversations ?? []) {
            const n = c.fullName || c.contactName || '';
            if (coincide(nombre, n) || (c.email && emails.has(c.email))) add('ghl-chat', n.trim(), c.phone);
          }
          await new Promise((r) => setTimeout(r, 150));
        }
      }
      salida.push({ nombre, hallados });
    }
    return NextResponse.json({ salida, errores: Array.from(new Set(errores)).slice(0, 5) });
  }
  // ?solo=ghldesde completa la fecha de alta en GHL de los leads que no la tienen (solo lee GHL)
  if (solo === 'ghldesde') {
    const sb = supabase();
    const { data: faltan } = await sb.from('leads').select('id, ghl_contact_id').not('ghl_contact_id', 'is', null).is('ghl_desde', null).limit(250);
    let ok = 0;
    const fallas: string[] = [];
    for (const l of faltan ?? []) {
      try {
        const c = (await ghl<{ contact: { dateAdded?: string } }>(`/contacts/${l.ghl_contact_id}`)).contact;
        if (c?.dateAdded) {
          await sb.from('leads').update({ ghl_desde: c.dateAdded }).eq('id', l.id);
          ok++;
        }
      } catch (e) {
        fallas.push(String(e).slice(0, 80));
      }
      await new Promise((r) => setTimeout(r, 150));
    }
    return NextResponse.json({ pendientes: faltan?.length ?? 0, completados: ok, fallas: fallas.length, ejemplo: fallas[0] });
  }
  // ?solo=comentarios&usuario=@alguien[&dias=120] → en qué publicaciones comentó ese usuario, del primero al último (solo lee)
  if (solo === 'comentarios') {
    const usuario = req.nextUrl.searchParams.get('usuario')?.trim() ?? '';
    if (!/^@?[\w.]{1,30}$/.test(usuario)) return NextResponse.json({ error: 'Usuario de Instagram inválido' }, { status: 400 });
    const dias = Math.min(365, Math.max(1, Number(req.nextUrl.searchParams.get('dias')) || 120));
    try {
      return NextResponse.json(await comentariosDeUsuario(usuario, dias));
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
    }
  }
  // ?solo=automatizacion&dias=7 → por cada publicación reciente, cuántos comentarios recibieron la respuesta automática
  if (solo === 'automatizacion') {
    const dias = Math.min(60, Math.max(1, Number(req.nextUrl.searchParams.get('dias')) || 7));
    try {
      return NextResponse.json(await revisarAutomatizacion(dias, CLIENTE.meta.instagram ?? ''));
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
    }
  }
  // ?solo=planilla&mes=AAAA-MM compara el mes contra la planilla de finanzas y devuelve las diferencias.
  // Con &cargar=1 además carga los pagos que faltan (con dry=1, solo dice qué cargaría).
  if (solo === 'planilla') {
    const mes = /^\d{4}-\d{2}$/.test(req.nextUrl.searchParams.get('mes') ?? '') ? req.nextUrl.searchParams.get('mes')! : mesActual();
    try {
      const carga = req.nextUrl.searchParams.get('cargar') === '1' ? await cargarDesdePlanilla(sb, mes, dry) : null;
      const r = await controlPlanilla(sb, mes);
      if (carga) return NextResponse.json({ ok: !r.aviso, mes, dry, carga, resumen: r.resumen, aviso: r.aviso });
      return NextResponse.json({ ok: !r.aviso, mes, resumen: r.resumen, aviso: r.aviso, detalle: r.detalle });
    } catch (e) {
      return NextResponse.json({ ok: false, mes, error: e instanceof Error ? e.message : String(e) }, { status: 502 });
    }
  }
  // ?solo=historial&dias=365 trae los links de publicaciones viejas (sin métricas), para el recorrido de los compradores
  if (solo === 'historial') {
    const dias = Math.min(1095, Math.max(7, Number(req.nextUrl.searchParams.get('dias')) || 365));
    await correr('Historial IG', () => historialPublicaciones(sb, dias, dry));
    return NextResponse.json({ ok: errores.length === 0, dry, resultados, errores });
  }

  await correr('GHL', () => syncGhl(sb, dry));
  await correr('Meta', () => syncMetaAds(sb, dry));
  await correr('Campañas', () => syncMetaCampanas(sb, dry));
  await correr('IG', () => syncIgOrganico(sb, dry));
  // ¿ManyChat está respondiendo los comentarios? Publicaciones de los últimos 3 días con comentarios y casi ninguna respuesta
  if (process.env.META_TOKEN && process.env.MANYCHAT_TOKEN && CLIENTE.meta.instagram) await correr('Automatización', async () => {
    const reels = await revisarAutomatizacion(3, CLIENTE.meta.instagram ?? '');
    const caidos = reels.filter((r) => (r.palabra && r.comentarios >= 5 && r.respondidos / r.comentarios < 0.2) || (r.comentarios >= 8 && r.respondidos === 0));
    if (caidos.length) {
      errores.push(`ManyChat no está respondiendo los comentarios: ${caidos.map((r) => `${r.palabra ? `«${r.palabra}»` : 'publicación'} del ${Number(r.fecha.slice(8, 10))}/${Number(r.fecha.slice(5, 7))} tiene ${r.comentarios} comentarios y ${r.respondidos} ${r.respondidos === 1 ? 'respuesta' : 'respuestas'}`).join(' · ')}. Revisar la automatización y los permisos de Instagram en ManyChat.`);
    }
    return `${reels.length} publicaciones revisadas${caidos.length ? `, ${caidos.length} sin respuesta automática` : ''}`;
  });
  // Planilla de finanzas: carga sola los pagos que faltan y después controla. El mes en curso y los dos anteriores,
  // porque las cuotas de una venta se anotan en la pestaña del mes en que se vendió
  // Apagado: la planilla de finanzas se trabaja por otro lado. Para volver a prenderla, PLANILLA_AUTOMATICA=1 en Vercel.
  if (planillaId() && process.env.PLANILLA_AUTOMATICA === '1') {
    const meses = [mesActual()];
    meses.unshift(mesAnterior(meses[0]));
    meses.unshift(mesAnterior(meses[0]));
    for (const mes of meses) {
      await correr(`Planilla ${mes}`, async () => {
        const c = await cargarDesdePlanilla(sb, mes, dry);
        const r = await controlPlanilla(sb, mes);
        if (r.aviso) errores.push(r.aviso);
        const cargados = [...c.cargados, ...c.creados];
        return `${cargados.length ? `${dry ? 'cargaría' : 'cargó'} ${cargados.length} pago(s): ${cargados.join('; ')}. ` : ''}${c.saltados.length ? `Sin cargar: ${c.saltados.join('; ')}. ` : ''}${r.resumen}`;
      });
    }
  }
  // Agendas pasadas que siguen "Pendiente" pero ya tienen pagos → Asistió / Compró
  await correr('Agendas', async () => {
    const r = await autoCorregirAgendas(sb, dry);
    return r.cambios.length ? `${dry ? 'corregiría' : 'corrigió'} ${r.cambios.length}: ${r.cambios.join('; ')}` : 'nada que corregir';
  });
  // Pipeline de GHL: cada lead en su etapa según el dashboard y su chat de WhatsApp
  await correr('Pipeline', async () => {
    const r = await ordenarPipeline(sb, dry);
    return r.cambios.length ? `${dry ? 'movería' : 'movió'} ${r.cambios.length}: ${r.cambios.join('; ')}` : 'todo en su etapa';
  });
  // ManyChat (etiquetas y chat de cada comprador) ya no corre todos los días: el link del chat se carga con la
  // trazabilidad de cada venta. Se puede correr a mano con ?solo=manychat.
  // Tiempo de respuesta por DMs: Meta no lo permite sin "acceso avanzado"; sale de Business Suite (Setter)

  // El token de Meta de 60 días vence: avisar 10 días antes (queda en Avisos del Inicio)
  const vence = await vencimientoMeta().catch(() => null);
  const dias = vence ? Math.ceil((vence.getTime() - Date.now()) / 86400000) : null;
  if (dias !== null && dias <= 10) {
    errores.push(`El token de Meta vence ${dias <= 0 ? 'hoy' : `en ${dias} días`} (${vence!.toISOString().slice(0, 10)}): renovarlo en developers.facebook.com/tools/explorer y actualizar META_TOKEN en Vercel`);
  }

  if (env.cronSecret().length < 32) {
    errores.push('Falta CRON_SECRET en Vercel (mín. 32 caracteres): el sync automático de las 6:00 no puede correr. Cargalo en Settings → Environment Variables y redeployá.');
  }

  const resumen = `cron ${errores.length ? 'con errores' : 'ok'}: ${Object.entries(resultados).map(([k, v]) => `${k} ${v}`).join(', ')}`;
  if (!dry) {
    await sb.from('log_agente').insert({ fecha: new Date().toISOString(), resumen, cambios: resultados, pendientes: errores, source: 'ghl' });
  }
  return NextResponse.json({ ok: errores.length === 0, dry, resultados, errores });
}

/** Después de escribir se descarta la caché de datos, así el dashboard muestra lo nuevo al instante. */
export async function GET(...args: Parameters<typeof manejarGET>) {
  const res = await manejarGET(...args);
  refrescarDatos();
  return res;
}
