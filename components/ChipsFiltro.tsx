import Link from 'next/link';
import type { SearchParams } from '@/lib/filtros';

export interface OpcionChip { value: string; label: string; n?: number }

/** Lee un filtro de tabla de la URL (valor válido o 'todos'). */
export function leerChip(sp: SearchParams, clave: string, opciones: OpcionChip[]): string {
  const v = sp[clave];
  return typeof v === 'string' && opciones.some((o) => o.value === v) ? v : 'todos';
}

/**
 * Fila de chips que filtran una tabla por URL (?clave=valor), sin perder los otros filtros de la página.
 * "ancla" deja la página en la tabla después del click.
 */
export default function ChipsFiltro({ sp, clave, titulo, opciones, activo, ancla }: {
  sp: SearchParams; clave: string; titulo: string; opciones: OpcionChip[]; activo: string; ancla?: string;
}) {
  const href = (v: string) => {
    const p = new URLSearchParams();
    for (const [k, val] of Object.entries(sp)) if (k !== clave && typeof val === 'string') p.set(k, val);
    if (v !== 'todos') p.set(clave, v);
    const q = p.toString();
    return `${q ? `?${q}` : '?'}${ancla ? `#${ancla}` : ''}`;
  };
  const total = opciones.reduce((s, o) => s + (o.n ?? 0), 0);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="mr-1 text-[13px] text-text-muted">{titulo}</span>
      {[{ value: 'todos', label: 'Todos', n: total }, ...opciones].map((o) => {
        const on = activo === o.value;
        return (
          <Link
            key={o.value}
            href={href(o.value)}
            scroll={false}
            className={`rounded-full border px-3 py-1 text-[13px] transition-colors ${on ? 'border-[var(--accent)] bg-[var(--accent)] text-white' : 'border-[color-mix(in_srgb,var(--text)_15%,transparent)] text-text hover:border-[var(--accent)]'}`}
          >
            {o.label}{o.n !== undefined && <span className={`ml-1.5 tabular-nums ${on ? 'opacity-80' : 'text-text-disabled'}`}>{o.n}</span>}
          </Link>
        );
      })}
    </div>
  );
}
