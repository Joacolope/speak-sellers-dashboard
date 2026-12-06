import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { COOKIE_ACCESO, leerCookieAcceso, modoClave } from '@/lib/acceso';

/*
 * Primera barrera de seguridad (la segunda está en cada página y endpoint):
 *  1. Bloquea pedidos que cambian datos si vienen de otro sitio (CSRF).
 *  2. Exige sesión de Google válida (verificada contra Supabase, no solo leída de la cookie).
 *  3. Exige que el email esté en la tabla `usuarios` y activo.
 * Modo clave (CLAVE_ADMIN cargada en Vercel): en vez de 2 y 3, exige la cookie firmada del ingreso con clave.
 */

const PUBLICAS = ['/login', '/auth/', '/privacidad', '/terminos', '/bienvenida'];
const MAQUINA = ['/api/cron/', '/api/cargar', '/api/costos', '/api/setter', '/api/metas', '/api/leads/perfil', '/api/leads/fusionar', '/api/estado', '/api/agendas/', '/api/cobranzas/', '/api/angulos', '/api/piezas/', '/api/plataformas']; // validan su propio token Bearer

const url = () => process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const anon = () =>
  process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  process.env.SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || '';
const service = () =>
  process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '';

function mismoOrigen(req: NextRequest): boolean {
  const origin = req.headers.get('origin');
  if (origin) return origin === req.nextUrl.origin;
  const referer = req.headers.get('referer');
  if (referer) {
    try { return new URL(referer).origin === req.nextUrl.origin; } catch { return false; }
  }
  return false;
}

type Usuario = { email: string; nombre: string | null; rol: string };
// Caché corta por instancia: no consultar la lista de usuarios en cada clic (se revalida al minuto)
const usuariosCache = new Map<string, { u: Usuario | null; hasta: number }>();

async function permitido(email: string): Promise<Usuario | null> {
  const clave = email.toLowerCase();
  const c = usuariosCache.get(clave);
  if (c && c.hasta > Date.now()) return c.u;
  const res = await fetch(`${url()}/rest/v1/usuarios?select=email,nombre,rol&activo=eq.true&email=eq.${encodeURIComponent(clave)}`, {
    // Las claves nuevas (sb_secret_...) no son JWT: van solo en apikey
    headers: service().startsWith('eyJ') ? { apikey: service(), Authorization: `Bearer ${service()}` } : { apikey: service() },
    cache: 'no-store',
  });
  if (!res.ok) return null;
  const filas = (await res.json()) as Usuario[];
  const u = filas.length === 1 ? filas[0] : null;
  usuariosCache.set(clave, { u, hasta: Date.now() + 60_000 });
  return u;
}

/** Firma el usuario ya validado para pasárselo a la página sin volver a consultarlo (HMAC + vencimiento corto). */
async function firmarSesion(u: Usuario): Promise<string> {
  const datos = btoa(unescape(encodeURIComponent(JSON.stringify({ ...u, t: Date.now() }))));
  const clave = await crypto.subtle.importKey('raw', new TextEncoder().encode(service()), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const firma = await crypto.subtle.sign('HMAC', clave, new TextEncoder().encode(datos));
  const hex = Array.from(new Uint8Array(firma)).map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${datos}.${hex}`;
}

function aLogin(req: NextRequest, params: Record<string, string> = {}) {
  const destino = req.nextUrl.clone();
  destino.pathname = '/login';
  destino.search = '';
  for (const [k, v] of Object.entries(params)) destino.searchParams.set(k, v);
  return NextResponse.redirect(destino);
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const metodo = req.method.toUpperCase();
  const tieneBearer = /^Bearer\s+/i.test(req.headers.get('authorization') ?? '');
  // Los webhooks entrantes (GHL) validan su propio secreto en la URL o en el header
  const esMaquina = (MAQUINA.some((p) => pathname.startsWith(p)) && tieneBearer) || pathname.startsWith('/api/webhooks/');

  // 1. CSRF: todo lo que no es lectura tiene que venir de este mismo sitio (o traer token de máquina)
  if (!['GET', 'HEAD', 'OPTIONS'].includes(metodo) && !esMaquina && !mismoOrigen(req)) {
    return NextResponse.json({ error: 'Origen no permitido' }, { status: 403 });
  }

  // Archivo de verificación de Google Search Console (público, sin login)
  if (/^\/google[a-z0-9]+\.html$/.test(pathname)) return NextResponse.next();

  if (PUBLICAS.some((p) => pathname.startsWith(p)) || esMaquina || pathname.startsWith('/api/cron/')) {
    return NextResponse.next();
  }

  // Sin Supabase: en local se ve el demo; publicado, nada se abre hasta configurarlo.
  if (!url() || !anon() || !service()) {
    if (process.env.VERCEL_ENV) return pathname === '/' ? NextResponse.rewrite(new URL('/bienvenida', req.url)) : aLogin(req, { falta: '1' });
    return NextResponse.next();
  }

  // Modo clave: sin Google ni tabla de usuarios. La cookie firmada dice el rol.
  if (modoClave()) {
    const u = await leerCookieAcceso(req.cookies.get(COOKIE_ACCESO)?.value);
    if (!u) {
      if (pathname.startsWith('/api/')) return NextResponse.json({ error: 'Iniciá sesión' }, { status: 401 });
      const r = aLogin(req, pathname === '/' ? {} : { next: pathname + req.nextUrl.search });
      if (req.cookies.get(COOKIE_ACCESO)) r.cookies.delete(COOKIE_ACCESO);
      return r;
    }
    const hc = new Headers(req.headers);
    hc.set('x-ss-sesion', await firmarSesion(u));
    return NextResponse.next({ request: { headers: hc } });
  }

  // 2. Sesión: refresca cookies y valida el usuario contra Supabase
  let res = NextResponse.next({ request: req });
  const sb = createServerClient(url(), anon(), {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (lista) => {
        for (const { name, value } of lista) req.cookies.set(name, value);
        res = NextResponse.next({ request: req });
        for (const { name, value, options } of lista) {
          res.cookies.set(name, value, { ...options, httpOnly: true, secure: true, sameSite: 'lax', path: '/' });
        }
      },
    },
  });
  // getClaims valida el JWT localmente cuando el proyecto usa claves asimétricas (sin ir a la red);
  // si no puede, hace lo mismo que getUser. Si falla por cualquier motivo, se usa getUser.
  let email: string | undefined;
  try {
    const { data } = await sb.auth.getClaims();
    email = (data?.claims as { email?: string } | undefined)?.email;
  } catch {
    email = undefined;
  }
  if (!email) {
    const { data } = await sb.auth.getUser();
    email = data.user?.email;
  }

  if (!email) {
    if (pathname.startsWith('/api/')) return NextResponse.json({ error: 'Iniciá sesión' }, { status: 401 });
    // La dirección principal sin sesión muestra la presentación pública (la pide Google para verificar la marca)
    if (pathname === '/') return NextResponse.rewrite(new URL('/bienvenida', req.url));
    return aLogin(req, pathname === '/' ? {} : { next: pathname + req.nextUrl.search });
  }

  // 3. Lista de usuarios permitidos
  const usuario = await permitido(email);
  if (!usuario) {
    await sb.auth.signOut();
    const r = pathname.startsWith('/api/') ? NextResponse.json({ error: 'No autorizado' }, { status: 403 }) : aLogin(req, { error: 'no_autorizado' });
    for (const c of req.cookies.getAll()) if (c.name.startsWith('sb-')) r.cookies.delete(c.name);
    return r;
  }

  // 4. La página recibe el usuario ya validado (firmado) y no repite las consultas
  const h = new Headers(req.headers);
  h.set('x-ss-sesion', await firmarSesion(usuario));
  const final = NextResponse.next({ request: { headers: h } });
  for (const c of res.cookies.getAll()) final.cookies.set(c);
  return final;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|robots.txt).*)'],
};
