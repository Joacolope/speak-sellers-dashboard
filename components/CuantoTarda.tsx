import { enPalabras, tramosDeCompra, velocidad } from '@/lib/velocidad';
import type { Agenda } from '@/lib/types';
import { num } from '@/lib/format';

const COLORES_TRAMO = ['var(--green)', 'var(--blue)', 'var(--yellow)', 'var(--red)'];

function Tile({ nombre, valor, desc, n, unidad, destacado }: { nombre: string; valor: string; desc: string; n: number; unidad: string; destacado?: boolean }) {
  return (
    <div
      className={`card flex min-w-0 flex-col gap-2 ${destacado ? 'border-l-4' : ''}`}
      style={destacado ? { borderLeftColor: 'var(--accent)' } : undefined}
    >
      <div className="eyebrow truncate">{nombre}</div>
      <div className="metric break-words">{valor}</div>
      <div className="text-[14px] leading-snug text-text">{desc}</div>
      <div className="text-[13px] text-text-disabled">{n ? `Promedio de ${num(n)} ${unidad}` : 'Sin datos todavía'}</div>
    </div>
  );
}

/** Time to book, agenda → llamada y Time to buy, más cuánto tardaron los que compraron. */
export default function CuantoTarda({ agendas }: { agendas: Agenda[] }) {
  const v = velocidad(agendas);
  const tramos = tramosDeCompra(agendas);
  const total = tramos.reduce((s, t) => s + t.n, 0);
  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-5 md:grid-cols-3">
        <Tile destacado nombre="Time to book" valor={enPalabras(v.dmAAgenda.promedio)} desc="Del primer DM a agendar la llamada" n={v.dmAAgenda.n} unidad="leads" />
        <Tile nombre="Agenda → llamada" valor={enPalabras(v.agendaALlamada.promedio)} desc="De que agenda al día de la llamada" n={v.agendaALlamada.n} unidad="llamadas" />
        <Tile destacado nombre="Time to buy" valor={enPalabras(v.dmACompra.promedio)} desc="Del primer DM a la llamada donde compró" n={v.dmACompra.n} unidad="ventas" />
      </div>
      {total > 0 && (
        <div className="card flex min-w-0 flex-col gap-4">
          <div className="text-[15px] text-text">Cuánto tardaron en comprar los {num(total)} que compraron</div>
          <div className="flex h-3 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
            {tramos.map((t, i) => t.n > 0 && <div key={t.label} style={{ width: `${(t.n / total) * 100}%`, background: COLORES_TRAMO[i] }} />)}
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {tramos.map((t, i) => (
              <div key={t.label} className="flex min-w-0 items-start gap-2">
                <span className="dot mt-1.5 shrink-0" style={{ background: COLORES_TRAMO[i] }} />
                <div className="min-w-0">
                  <div className="text-[20px] leading-none tabular-nums text-text [font-family:var(--font-polysans)]">
                    {num(t.n)} <span className="text-[13px] text-text-disabled">· {Math.round((t.n / total) * 100)}%</span>
                  </div>
                  <div className="mt-1 text-[12px] text-text-disabled">{t.label}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
