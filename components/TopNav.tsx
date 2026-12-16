'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import ThemeToggle from './ThemeToggle';
import { EYEBROW, TITULO } from '@/lib/cliente';

const SECCIONES = [
  { href: '/', label: 'Inicio' },
  { href: '/closers', label: 'Closers' },
  { href: '/setter', label: 'Setting' },
  { href: '/cobranzas', label: 'Cobranzas' },
  { href: '/metricas', label: 'Métricas' },
  { href: '/puntos-de-contacto', label: 'Contactos' },
  { href: '/anuncios', label: 'Anuncios' },
  { href: '/organico', label: 'Orgánico' },
  { href: '/marketing', label: 'Trazabilidad' },
  { href: '/costos', label: 'Costos' },
];

export default function TopNav({ email, rol, puedeCargar }: { email: string; rol: string; puedeCargar: boolean }) {
  const pathname = usePathname();
  const sp = useSearchParams();
  const query = sp.toString() ? `?${sp.toString()}` : '';
  const activo = (href: string) => (href === '/' ? pathname === '/' : pathname.startsWith(href));

  return (
    <header className="bg-bg">
      <div className="mx-auto flex h-20 max-w-[1280px] items-center justify-between gap-6 px-4 md:px-8">
        <Link href={`/${query}`} className="shrink-0 leading-tight">
          <div className="eyebrow">{EYEBROW}</div>
          <div className="h3">{TITULO}</div>
        </Link>

        {/* Navigation Pill Container */}
        <nav className="hidden min-w-0 items-center gap-0.5 rounded-full bg-[var(--nav-pill)] px-1.5 py-1.5 min-[1440px]:flex">
          {SECCIONES.map((s) => (
            <Link
              key={s.href}
              href={`${s.href}${query}`}
              className={`whitespace-nowrap rounded-full px-3 py-1.5 text-[14px] tracking-[-0.02em] [font-family:var(--font-polysans)] ${
                activo(s.href) ? 'bg-text text-surface' : 'text-text hover:text-accent'
              }`}
            >
              {s.label}
            </Link>
          ))}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          {rol === 'admin' && (
            <Link href="/conexiones" title="Qué está conectado y qué falta" className={`hidden h-9 items-center rounded-full px-3 text-[13px] lg:flex ${pathname.startsWith('/conexiones') ? 'bg-text text-surface' : 'bg-[var(--nav-pill)] text-text-muted hover:text-text'}`}>
              Conexiones
            </Link>
          )}
          {puedeCargar && <Link href={`/cargar${query}`} className="btn-primary hidden md:inline-block">Cargar</Link>}
          <ThemeToggle />
          <form method="POST" action="/auth/logout" className="hidden sm:block">
            <button
              type="submit"
              title={`${email} · ${rol} · cerrar sesión`}
              className="flex h-9 items-center gap-2 rounded-full bg-[var(--nav-pill)] px-3 text-[13px] text-text-muted hover:text-text"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--blue-soft)] text-[12px] font-medium text-[var(--blue-ink)]">
                {email.slice(0, 1).toUpperCase()}
              </span>
              Salir
            </button>
          </form>
        </div>
      </div>
      <nav className="mx-auto flex max-w-[1280px] gap-1 overflow-x-auto px-4 pb-3 md:px-8 min-[1440px]:hidden">
        {SECCIONES.map((s) => (
          <Link
            key={s.href}
            href={`${s.href}${query}`}
            className={`whitespace-nowrap rounded-full px-3 py-1.5 text-[14px] ${activo(s.href) ? 'bg-text text-surface' : 'text-text'}`}
          >
            {s.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
