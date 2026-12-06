/**
 * Ingreso con clave (sin Google). Se activa solo si en Vercel está cargada CLAVE_ADMIN.
 * Una clave por rol: CLAVE_ADMIN, CLAVE_EDITOR (carga datos) y CLAVE_LECTOR (solo mira).
 * La cookie va firmada (HMAC con la clave de servicio de Supabase) y dura 30 días.
 * Si se cambia la clave de un rol en Vercel, las sesiones abiertas con la clave vieja dejan de valer.
 * Usa solo Web Crypto: corre igual en el middleware (edge) y en los route handlers.
 */

export type RolClave = 'admin' | 'editor' | 'lector';
export const COOKIE_ACCESO = 'ss_acceso';
export const DURACION_ACCESO = 30 * 86400; // segundos

const ROLES: RolClave[] = ['admin', 'editor', 'lector'];
const claveDe = (rol: RolClave) => (process.env[`CLAVE_${rol.toUpperCase()}`] ?? '').trim();
const secreto = () =>
  process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '';

export const modoClave = () => claveDe('admin').length > 0;

const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, '0')).join('');
const b64 = (s: string) => btoa(unescape(encodeURIComponent(s)));
const deB64 = (s: string) => decodeURIComponent(escape(atob(s)));

async function hmac(datos: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', enc.encode(secreto()), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, enc.encode(datos)));
}
/** Huella de la clave vigente del rol: si la clave cambia, la cookie vieja no sirve más. */
const huella = async (rol: RolClave) => hex(await crypto.subtle.digest('SHA-256', enc.encode(`${rol}:${claveDe(rol)}`))).slice(0, 16);

function igual(a: string, b: string): boolean {
  const ea = enc.encode(a);
  const eb = enc.encode(b);
  let diff = ea.length ^ eb.length;
  for (let i = 0; i < Math.max(ea.length, eb.length); i++) diff |= (ea[i % (ea.length || 1)] ?? 0) ^ (eb[i % (eb.length || 1)] ?? 0);
  return diff === 0 && ea.length > 0;
}

/** Qué rol abre esta clave (o null). Compara contra todas en tiempo constante. */
export function rolDeClave(clave: string): RolClave | null {
  let hallado: RolClave | null = null;
  for (const rol of ROLES) {
    const c = claveDe(rol);
    if (c.length >= 8 && igual(clave, c) && !hallado) hallado = rol;
  }
  return hallado;
}

export async function crearCookieAcceso(rol: RolClave, nombre: string): Promise<string> {
  const datos = b64(JSON.stringify({ rol, nombre: nombre.slice(0, 40), v: await huella(rol), exp: Date.now() + DURACION_ACCESO * 1000 }));
  return `${datos}.${await hmac(datos)}`;
}

export async function leerCookieAcceso(valor: string | undefined): Promise<{ email: string; nombre: string | null; rol: RolClave } | null> {
  if (!valor || !secreto()) return null;
  const [datos, firma] = valor.split('.');
  if (!datos || !firma || !igual(firma, await hmac(datos))) return null;
  try {
    const u = JSON.parse(deB64(datos)) as { rol: RolClave; nombre?: string; v: string; exp: number };
    if (!ROLES.includes(u.rol) || !claveDe(u.rol) || u.exp < Date.now() || u.v !== (await huella(u.rol))) return null;
    const nombre = u.nombre?.trim() || null;
    return { email: `${nombre ?? u.rol}@clave`, nombre: nombre ?? u.rol, rol: u.rol };
  } catch {
    return null;
  }
}
