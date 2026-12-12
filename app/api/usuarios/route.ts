import { NextResponse, type NextRequest } from 'next/server';
import { supabase } from '@/lib/supabase';
import { exigir } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ROLES = ['editor', 'lector'];

/**
 * Quién puede entrar al dashboard. Solo admin (sesión) o "Authorization: Bearer $CARGA_API_TOKEN".
 * GET: lista de usuarios. POST { email, rol: "editor" | "lector", nombre?, activo? }: alta, cambio de rol o baja (activo: false).
 * Por acá no se crean admins ni se toca a un admin: eso queda en ADMIN_EMAILS de Vercel.
 * Así los mails no quedan escritos en el repositorio.
 */
export async function GET() {
  const auth = await exigir('admin', { permitirToken: true });
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { data, error } = await supabase().from('usuarios').select('email, nombre, rol, activo, ultimo_ingreso').order('rol').order('email');
  if (error) return NextResponse.json({ error: 'No se pudo leer' }, { status: 500 });
  return NextResponse.json(data ?? []);
}

export async function POST(req: NextRequest) {
  const auth = await exigir('admin', { permitirToken: true });
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const d = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const email = typeof d?.email === 'string' ? d.email.trim().toLowerCase() : '';
  if (!EMAIL.test(email) || email.length > 200) return NextResponse.json({ error: 'Email inválido' }, { status: 400 });
  const sb = supabase();
  const { data: actual } = await sb.from('usuarios').select('rol').eq('email', email).maybeSingle();
  if (actual?.rol === 'admin') return NextResponse.json({ error: 'Es admin: se cambia desde ADMIN_EMAILS en Vercel' }, { status: 409 });
  const fila: Record<string, unknown> = { email, updated_at: new Date().toISOString() };
  if (d?.rol !== undefined) {
    if (!ROLES.includes(String(d.rol))) return NextResponse.json({ error: 'Rol: editor o lector' }, { status: 400 });
    fila.rol = d.rol;
  } else if (!actual) fila.rol = 'lector';
  if (typeof d?.nombre === 'string') fila.nombre = d.nombre.trim().slice(0, 80) || null;
  fila.activo = d?.activo === false ? false : true;
  const { error } = await sb.from('usuarios').upsert(fila, { onConflict: 'email' });
  if (error) return NextResponse.json({ error: 'No se pudo guardar' }, { status: 500 });
  return NextResponse.json({ ok: `${email}: ${fila.activo ? (fila.rol ?? actual?.rol) : 'sin acceso'}` });
}
