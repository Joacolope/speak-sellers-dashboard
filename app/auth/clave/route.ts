import { NextResponse, type NextRequest } from 'next/server';
import { rutaSegura } from '@/lib/auth';
import { COOKIE_ACCESO, DURACION_ACCESO, crearCookieAcceso, modoClave, rolDeClave } from '@/lib/acceso';

/** Ingreso con clave (modo sin Google). La clave define el rol; el nombre queda como autor de lo que se cargue. */
export async function POST(req: NextRequest) {
  if (!modoClave()) return NextResponse.redirect(new URL('/login', req.url), 303);
  const form = await req.formData();
  const next = rutaSegura(String(form.get('next') ?? '/'));
  const nombre = String(form.get('nombre') ?? '').trim().replace(/[^\p{L}\p{N} .'-]/gu, '').slice(0, 40);
  const rol = rolDeClave(String(form.get('clave') ?? ''));
  if (!rol) {
    // Pausa ante una clave incorrecta: hace inútil probar claves a lo bruto
    await new Promise((r) => setTimeout(r, 800));
    const url = new URL('/login', req.url);
    url.searchParams.set('error', 'clave');
    if (next !== '/') url.searchParams.set('next', next);
    return NextResponse.redirect(url, 303);
  }
  const res = NextResponse.redirect(new URL(next, req.url), 303);
  res.cookies.set(COOKIE_ACCESO, await crearCookieAcceso(rol, nombre), {
    httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: DURACION_ACCESO,
  });
  return res;
}
