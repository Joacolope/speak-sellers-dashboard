import Info from '@/components/Info';
import { Def, DemoBanner, Seccion, Vacio } from '@/components/ui';
import { getBundle } from '@/lib/data';
import { getSesion, puede } from '@/lib/auth';
import { num, usd } from '@/lib/format';
import { cruzarAngulos, embudoPorEtapa, rankingAngulos, type CruceAngulo } from '@/lib/angulos';
import { type Angulo, type Etapa } from '@/lib/types';
import { CamposAngulo, ListasAngulo } from '@/components/AnguloCampos';

export const dynamic = 'force-dynamic';

const ETAPA: Record<Etapa, { color: string; tag: string; ancho: string }> = {
  TOFU: { color: 'var(--blue)', tag: 'tag-blue', ancho: '100%' },
  MOFU: { color: 'var(--yellow)', tag: 'tag-yellow', ancho: '86%' },
  BOFU: { color: 'var(--green)', tag: 'tag-green', ancho: '72%' },
};
const TAG_ESTADO = { Funcionando: 'tag-green', Probando: 'tag-yellow', Descartado: 'tag-gray' } as const;

const Numero = ({ valor, label }: { valor: string; label: string }) => (
  <div className="flex flex-col gap-1">
    <div className="text-[22px] leading-none tabular-nums text-text [font-family:var(--font-polysans)]">{valor}</div>
    <div className="text-[12px] text-text-disabled">{label}</div>
  </div>
);

const Fila = ({ titulo, children }: { titulo: string; children: React.ReactNode }) => (
  <div className="flex flex-col gap-2 sm:flex-row sm:gap-4">
    <div className="w-[150px] shrink-0 pt-0.5 text-[12px] uppercase tracking-wide text-text-disabled">{titulo}</div>
    <div className="flex min-w-0 flex-1 flex-wrap gap-x-4 gap-y-2 text-[14px]">{children}</div>
  </div>
);

/** En qué se basa cada número: las conversaciones de ManyChat, las etiquetas que coincidieron y los reels. */
function Evidencia({ a, c }: { a: Angulo; c: CruceAngulo }) {
  const compraron = c.leads.filter((l) => l.compro);
  const agendaron = c.leads.filter((l) => !l.compro);
  // "$150 de $600": la parte que le toca a este ángulo y lo que pagó el lead
  const monto = (l: CruceAngulo['leads'][number]) => (l.entre > 1 ? `${usd(l.cash)} de ${usd(l.total)}` : usd(l.cash));
  const Lead = ({ l }: { l: CruceAngulo['leads'][number] }) =>
    l.chat
      ? <a className="text-[var(--accent)] hover:underline" href={l.chat} target="_blank" rel="noopener noreferrer" title="Abrir la conversación en ManyChat">{l.nombre}{l.compro ? ` · ${monto(l)}` : ''} ↗</a>
      : <span className="text-text-muted">{l.nombre}{l.compro ? ` · ${monto(l)}` : ''}</span>;
  const hay = c.leads.length > 0 || c.porWebinar.length > 0 || c.listaReels.length > 0 || c.piezas.length > 0 || a.url || a.fuente || a.resultado;
  if (!hay) return <div className="text-[13px] text-text-disabled">Todavía sin conversaciones ni reels que coincidan con: {a.palabras_clave.join(', ') || 'sin palabras clave'}.</div>;
  return (
    <div className="flex flex-col gap-4 rounded-xl bg-[var(--surface-2)] p-5">
      <div className="text-[13px] text-text-muted">En qué se basa</div>
      {compraron.length > 0 && <Fila titulo="Compraron (su parte)">{compraron.map((l) => <Lead key={l.nombre} l={l} />)}</Fila>}
      {agendaron.length > 0 && <Fila titulo="Agendaron">{agendaron.map((l) => <Lead key={l.nombre} l={l} />)}</Fila>}
      {c.porWebinar.length > 0 && (
        <Fila titulo="Entraron por el webinar (no suman acá)">{c.porWebinar.map((n) => <span key={n} className="text-text-muted">{n}</span>)}</Fila>
      )}
      {c.origenes.length > 0 && (
        <Fila titulo="Origen del lead">{c.origenes.map((t) => <span key={t} className="tag tag-gray">{t}</span>)}</Fila>
      )}
      {c.etiquetas.length > 0 && (
        <Fila titulo="Etiquetas de ManyChat">{c.etiquetas.map((t) => <span key={t} className="tag tag-gray">{t}</span>)}</Fila>
      )}
      {c.piezas.length > 0 && (
        <Fila titulo="Reels que trajeron agendas">
          {c.piezas.map((p) => {
            const txt = `${p.fecha.slice(8, 10)}/${p.fecha.slice(5, 7)}/${p.fecha.slice(2, 4)} ${p.nombre}`;
            return p.url
              ? <a key={p.fecha + p.nombre} className="text-[var(--accent)] hover:underline" href={p.url} target="_blank" rel="noopener noreferrer" title="Abrir la publicación en Instagram">{txt} ↗</a>
              : <span key={p.fecha + p.nombre} className="text-text-muted" title="No se encontró el reel de ese día">{txt}</span>;
          })}
        </Fila>
      )}
      {c.piezas.length === 0 && c.listaReels.length > 0 && (
        <Fila titulo="Reels del tema (todavía sin agendas)">
          {c.listaReels.slice(0, 3).map((r, i) => r.url
            ? <a key={i} className="text-[var(--accent)] hover:underline" href={r.url} target="_blank" rel="noopener noreferrer">{r.titulo.slice(0, 48)} · {num(r.views)} views ↗</a>
            : <span key={i} className="text-text-muted">{r.titulo.slice(0, 48)} · {num(r.views)} views</span>)}
        </Fila>
      )}
      {(a.url || a.fuente || a.resultado) && (
        <Fila titulo="Además">
          {a.resultado && <span className="text-text-muted">{a.resultado}</span>}
          {a.fuente && <span className="text-text-muted">Fuente: {a.fuente}</span>}
          {a.url && <a className="text-[var(--accent)] hover:underline" href={a.url} target="_blank" rel="noopener noreferrer">Ver pieza ↗</a>}
        </Fila>
      )}
    </div>
  );
}

export default async function Marketing({ searchParams }: { searchParams: { ok?: string; error?: string } }) {
  const bundle = await getBundle();
  const editor = puede(await getSesion(), 'editor');
  const cruce = cruzarAngulos(bundle);
  // Solo ángulos orgánicos: los de los anuncios del webinar se miden en Anuncios
  const organicos = bundle.angulos.filter((a) => a.canal === 'organico');
  const embudo = embudoPorEtapa(bundle, cruce, 'organico');
  const ranking = rankingAngulos(organicos, cruce);

  return (
    <>
      {bundle.demo && <DemoBanner />}
      <div className="flex flex-col gap-3">
        <div className="eyebrow">Trazabilidad</div>
        <div className="flex items-center gap-3"><h1 className="h1">Ángulos de comunicación</h1><Info><Def>Muestra qué mensajes usa el contenido orgánico, en qué etapa del embudo va cada uno y cuáles terminan en ventas.</Def><Def>Los ángulos de los anuncios del webinar están aparte, en Anuncios.</Def></Info></div>
        {searchParams.ok && <div className="ok text-[14px]">{searchParams.ok}</div>}
        {searchParams.error && <div className="bad text-[14px]">{searchParams.error}</div>}
      </div>

      <ListasAngulo />

      <Seccion eyebrow="Embudo" titulo="Por etapa" info={<><Def>Tocá la flecha de cada etapa para ver sus ángulos.</Def><Def t="Views">reels de Instagram que usan las palabras clave del ángulo.</Def><Def t="Agendas, ventas y cobrado">leads orgánicos con esas palabras en sus etiquetas de ManyChat o en su origen (fuente, primer contacto o UTM).</Def><Def t="Ventas del webinar">no suman acá. Están en Anuncios → Ángulos del webinar.</Def><Def t="Lead con varios ángulos">la venta cuenta en cada uno, y lo que pagó se reparte en partes iguales para no repetir la plata.</Def></>}>
        <div className="card flex flex-col items-center gap-3 !p-6">
          {embudo.map((e) => {
            const deEtapa = ranking.filter((a) => a.etapa === e.etapa && a.estado !== 'Descartado');
            return (
              <details key={e.etapa} className="group rounded-2xl px-7 py-6" style={{ width: ETAPA[e.etapa].ancho, minWidth: 'min(100%, 620px)', background: `color-mix(in srgb, ${ETAPA[e.etapa].color} 14%, transparent)`, borderLeft: `4px solid ${ETAPA[e.etapa].color}` }}>
                <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-x-10 gap-y-5 [&::-webkit-details-marker]:hidden" title="Ver los ángulos de esta etapa">
                  <div className="flex items-center gap-4">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--surface)] text-[13px] text-text transition-transform group-open:rotate-90" aria-hidden>▶</span>
                    <div>
                      <div className="h3">{e.etapa}</div>
                      <div className="mt-1 text-[13px] text-text-muted">{num(e.angulos)} {e.angulos === 1 ? 'ángulo' : 'ángulos'} · {num(e.funcionando)} funcionando</div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-x-10 gap-y-4">
                    <Numero valor={num(e.views)} label={`views · ${num(e.reels)} reels`} />
                    <Numero valor={num(e.agendas)} label="agendas" />
                    <Numero valor={num(e.ventas)} label="ventas" />
                    <Numero valor={usd(e.cash)} label="cobrado" />
                  </div>
                </summary>
                <div className="mt-6 flex flex-col gap-1 border-t border-[color-mix(in_srgb,var(--text)_14%,transparent)] pt-5">
                  {deEtapa.length ? deEtapa.map((a) => {
                    const c = cruce.get(a.id)!;
                    return (
                      <a key={a.id} href={`#angulo-${a.id}`} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 rounded-lg px-3 py-2.5 text-[14px] hover:bg-[var(--surface)]">
                        <span className="flex min-w-0 items-center gap-2 text-text"><span className={`tag ${TAG_ESTADO[a.estado]}`}>{a.estado}</span><span className="truncate">{a.nombre}</span></span>
                        <span className="shrink-0 tabular-nums text-text-muted">
                          {c.ventas ? `${num(c.ventas)} venta${c.ventas === 1 ? '' : 's'} · ${usd(c.cash)}` : c.agendas ? `${num(c.agendas)} agenda${c.agendas === 1 ? '' : 's'}` : c.reels ? `${num(c.views)} views` : 'sin datos todavía'} →
                        </span>
                      </a>
                    );
                  }) : <span className="px-3 text-[14px] text-text-disabled">Todavía no hay ángulos en esta etapa.</span>}
                </div>
              </details>
            );
          })}
        </div>
      </Seccion>

      <Seccion eyebrow="Ranking" titulo={`Los ángulos que más están funcionando · ${num(ranking.filter((a) => a.estado !== 'Descartado').length)}`}>
        {editor && (
          <details className="card !p-6">
            <summary className="cursor-pointer text-[15px] text-text">+ Nuevo ángulo</summary>
            <form method="POST" action="/api/angulos" className="mt-5 flex flex-col gap-4">
              <input type="hidden" name="accion" value="alta" />
              <CamposAngulo canal="organico" />
              <div className="flex justify-end"><button className="btn-primary" type="submit">Guardar ángulo</button></div>
            </form>
          </details>
        )}
        {ranking.length ? ranking.map((a, i) => {
          const c = cruce.get(a.id)!;
          return (
            <article key={a.id} id={`angulo-${a.id}`} className={`card flex scroll-mt-6 flex-col gap-6 !p-7 ${a.estado === 'Descartado' ? 'opacity-60' : ''}`}>
              <header className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex min-w-0 items-start gap-4">
                  <div className="mt-0.5 text-[15px] tabular-nums text-text-disabled">{String(i + 1).padStart(2, '0')}</div>
                  <div className="flex min-w-0 flex-col gap-1.5">
                    <h3 className="h3">{a.nombre}</h3>
                    {(a.tipo || a.formato) && <div className="text-[13px] text-text-muted">{[a.tipo, a.formato].filter(Boolean).join(' · ')}</div>}
                    {a.hook && <div className="text-[14px] italic text-text-muted">{a.hook}</div>}
                  </div>
                </div>
                <div className="flex shrink-0 gap-2">
                  <span className={`tag ${ETAPA[a.etapa].tag}`}>{a.etapa}</span>
                  <span className={`tag ${TAG_ESTADO[a.estado]}`}>{a.estado}</span>
                </div>
              </header>

              <div className="grid grid-cols-2 gap-x-8 gap-y-5 sm:grid-cols-3 lg:grid-cols-6">
                <Numero valor={c.ventas ? usd(c.cash) : '—'} label="cobrado (su parte)" />
                <Numero valor={c.ventas ? num(c.ventas) : '—'} label="ventas" />
                <Numero valor={c.agendas ? num(c.agendas) : '—'} label="agendas" />
                <Numero valor={c.reels ? num(c.views) : '—'} label="views" />
                <Numero valor={c.reels ? num(c.comentarios) : '—'} label="comentarios" />
                <Numero valor={c.reels ? num(c.reels) : '—'} label="reels" />
              </div>

              <Evidencia a={a} c={c} />

              {editor && (
                <details className="text-[13px]">
                  <summary className="cursor-pointer text-text-muted hover:text-text">Editar</summary>
                  <form method="POST" action="/api/angulos" className="mt-4 flex flex-col gap-4">
                    <input type="hidden" name="accion" value="editar" />
                    <input type="hidden" name="id" value={a.id} />
                    <CamposAngulo a={a} canal="organico" />
                    <div className="flex justify-end"><button className="btn-primary" type="submit">Guardar cambios</button></div>
                  </form>
                  <form method="POST" action="/api/angulos" className="mt-2 flex justify-end">
                    <input type="hidden" name="accion" value="borrar" />
                    <input type="hidden" name="canal" value="organico" />
                    <input type="hidden" name="id" value={a.id} />
                    <button className="btn-secondary" type="submit">Borrar ángulo</button>
                  </form>
                </details>
              )}
            </article>
          );
        }) : <Vacio texto="Todavía no hay ángulos cargados." />}
      </Seccion>
    </>
  );
}
