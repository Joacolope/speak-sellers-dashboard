import { NextResponse, type NextRequest } from 'next/server';
import { clienteAuth } from '@/lib/auth';
import { supabaseConfigurado } from '@/lib/env';
import { COOKIE_ACCESO, modoClave } from '@/lib/acceso';

export async function POST(req: NextRequest) {
  if (supabaseConfigurado() && !modoClave()) await clienteAuth().auth.signOut();
  const res = NextResponse.redirect(new URL('/login?salio=1', req.url), 303);
  res.cookies.delete(COOKIE_ACCESO);
  return res;
}
