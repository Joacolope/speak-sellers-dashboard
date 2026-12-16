import { enPalabras, timeToBook, timeToBuy, velocidadPorOrigen, type Medida } from '@/lib/velocidad';
import { COLOR_ORIGEN } from '@/lib/origen';
import type { Agenda } from '@/lib/types';
import { num } from '@/lib/format';

const COLORES_TRAMO = ['var(--green)', 'var(--blue)', 'var(--yellow)', 'var(--accent-2)', 'var(--red)'];

function Tarjeta({ nombre, desde, hasta, m, unidad }: { nombre: string; desde: string; hasta: string; m: Medida; unidad: string }) {
  const conDatos = m.tramos.reduce((s, t) => s + t.n, 0);
  return (
    <div className="card flex min-w-0 flex-col gap-4">
      <div className="flex flex-col gap-1">
        <div className="eyebrow">{nombre}</div>
        <div className="text-[14px] text-text-muted">
          {desde} → {hasta}
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
        <div className="metric-xl">{enPalabras(m.mediana)}</div>
        <div className="pb-1 text-[13px] leading-snug text-text-disabled">
          caso típico (mediana)
          <br />
          promedio {enPalabras(m.promedio)}
        </div>
      </div>
      {conDatos > 0 && (
        <div className="flex flex-col gap-3">
          <div className="flex h-3 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
            {m.tramos.map((t, i) => t.n > 0 && <div key={t.label} title={`${t.label}: ${t.n}`} style={{ width: `${(t.n / conDatos) * 100}%`, background: COLORES_TRAMO[i] }} />)}
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
            {m.tramos.map((t, i) => (
              <div key={t.label} className="flex min-w-0 items-center gap-2 text-[13px]">
                <span className="dot shrink-0" style={{ background: COLORES_TRAMO[i] }} />
                <span className="truncate text-text-muted">{t.label}</span>
                <span className="ml-auto tabular-nums text-text">{num(t.n)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="mt-auto border-t border-border pt-3 text-[13px] text-text-disabled">
        Medido en {num(m.n)} de {num(m.total)} {unidad}
        {m.n > 0 && ` · primer contacto por ManyChat ${num(m.porFuente.ManyChat)} · por GHL ${num(m.porFuente.GHL)}`}
      </div>
    </div>
  );
}

/** Time to book y Time to buy: desde el primer contacto (ManyChat o GHL), con la mediana como número principal. */
export default function CuantoTarda({ agendas, porOrigen = false }: { agendas: Agenda[]; porOrigen?: boolean }) {
  const book = timeToBook(agendas);
  const buy = timeToBuy(agendas);
  const origenes = porOrigen ? velocidadPorOrigen(agendas).filter((o) => o.book.n + o.buy.n > 0) : [];
  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-5 lg:grid-cols-2">
        <Tarjeta nombre="Time to book" desde="Primer contacto" hasta="agenda su primera llamada" m={book} unidad="leads que agendaron" />
        <Tarjeta nombre="Time to buy" desde="Primer contacto" hasta="llamada donde compró" m={buy} unidad="ventas" />
      </div>
      {origenes.length > 0 && (
        <div className="card overflow-x-auto !p-0">
          <table className="table">
            <thead>
              <tr>
                <th>Origen</th>
                <th className="num">Agendaron</th>
                <th className="num">Compraron</th>
                <th className="num">Time to book</th>
                <th className="num">Time to buy</th>
              </tr>
            </thead>
            <tbody>
              {origenes.map((o) => (
                <tr key={o.origen}>
                  <td><span className="flex items-center gap-2"><span className="dot shrink-0" style={{ background: COLOR_ORIGEN[o.origen] }} />{o.origen}</span></td>
                  <td className="num">{num(o.agendas)}</td>
                  <td className="num">{num(o.ventas)}</td>
                  <td className="num whitespace-nowrap">{enPalabras(o.book.mediana)}{o.book.n > 0 && <span className="ml-1 text-[12px] text-text-disabled">({o.book.n})</span>}</td>
                  <td className="num whitespace-nowrap">{enPalabras(o.buy.mediana)}{o.buy.n > 0 && <span className="ml-1 text-[12px] text-text-disabled">({o.buy.n})</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
