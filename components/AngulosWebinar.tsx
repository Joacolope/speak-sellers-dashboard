import { Seccion, Vacio } from '@/components/ui';
import { CamposAngulo, ListasAngulo } from '@/components/AnguloCampos';
import { num, usd } from '@/lib/format';
import type { CruceAngulo } from '@/lib/angulos';
import type { Angulo } from '@/lib/types';

const TAG_ETAPA = { TOFU: 'tag-blue', MOFU: 'tag-yellow', BOFU: 'tag-green' } as const;
const TAG_ESTADO = { Funcionando: 'tag-green', Probando: 'tag-yellow', Descartado: 'tag-gray' } as const;

const Numero = ({ valor, label }: { valor: string; label: string }) => (
  <div className="flex flex-col gap-1">
    <div className="text-[22px] leading-none tabular-nums text-text [font-family:var(--font-polysans)]">{valor}</div>
    <div className="text-[12px] text-text-disabled">{label}</div>
  </div>
);

/**
 * Ángulos de los anuncios que llevan al webinar. Separados de los de Marketing (orgánico):
 * se cruzan solo con los leads que entraron por el webinar, por el nombre del anuncio en su UTM.
 */
export default function AngulosWebinar({ angulos, cruce, editor }: { angulos: Angulo[]; cruce: Map<string, CruceAngulo>; editor: boolean }) {
  return (
    <div id="angulos-webinar" className="scroll-mt-6">
      <Seccion eyebrow="Webinar · anuncios de Meta" titulo={`Ángulos del webinar · ${num(angulos.filter((a) => a.estado !== 'Descartado').length)}`}>
        <ListasAngulo />
        <p className="max-w-3xl text-[14px] text-text-muted">
          Qué mensaje usa cada anuncio que lleva al webinar y cuántas ventas trae. Se cruza solo con los leads que entraron por el webinar, por el nombre del anuncio en su UTM: no se mezcla con los ángulos del contenido orgánico (Marketing).
        </p>
        {editor && (
          <details className="card !p-6">
            <summary className="cursor-pointer text-[15px] text-text">+ Nuevo ángulo de webinar</summary>
            <form method="POST" action="/api/angulos" className="mt-5 flex flex-col gap-4">
              <input type="hidden" name="accion" value="alta" />
              <CamposAngulo canal="webinar" />
              <div className="flex justify-end"><button className="btn-primary" type="submit">Guardar ángulo</button></div>
            </form>
          </details>
        )}
        {angulos.length ? angulos.map((a) => {
          const c = cruce.get(a.id);
          const compraron = c?.leads.filter((l) => l.compro) ?? [];
          return (
            <article key={a.id} className={`card flex flex-col gap-5 !p-6 ${a.estado === 'Descartado' ? 'opacity-60' : ''}`}>
              <header className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex min-w-0 flex-col gap-1.5">
                  <h3 className="h3">{a.nombre}</h3>
                  {(a.tipo || a.formato) && <div className="text-[13px] text-text-muted">{[a.tipo, a.formato].filter(Boolean).join(' · ')}</div>}
                  {a.hook && <div className="text-[14px] italic text-text-muted">{a.hook}</div>}
                </div>
                <div className="flex shrink-0 gap-2">
                  <span className={`tag ${TAG_ETAPA[a.etapa]}`}>{a.etapa}</span>
                  <span className={`tag ${TAG_ESTADO[a.estado]}`}>{a.estado}</span>
                </div>
              </header>
              <div className="grid grid-cols-3 gap-x-8 gap-y-4 sm:max-w-md">
                <Numero valor={c?.ventas ? usd(c.cash) : '—'} label="cobrado (su parte)" />
                <Numero valor={c?.ventas ? num(c.ventas) : '—'} label="ventas" />
                <Numero valor={c?.agendas ? num(c.agendas) : '—'} label="agendas" />
              </div>
              {(compraron.length > 0 || a.resultado || a.notas || a.palabras_clave.length > 0) && (
                <div className="flex flex-col gap-2 rounded-xl bg-[var(--surface-2)] p-5 text-[14px]">
                  {compraron.length > 0 && <div><span className="text-text-disabled">Compraron: </span><span className="text-text">{compraron.map((l) => l.nombre).join(', ')}</span></div>}
                  {a.resultado && <div className="text-text-muted">{a.resultado}</div>}
                  {a.notas && <div className="text-text-muted">{a.notas}</div>}
                  <div className="text-[12px] text-text-disabled">Anuncio (UTM): {a.palabras_clave.join(', ') || 'sin cargar'}{a.fuente ? ` · Fuente: ${a.fuente}` : ''}</div>
                </div>
              )}
              {editor && (
                <details className="text-[13px]">
                  <summary className="cursor-pointer text-text-muted hover:text-text">Editar</summary>
                  <form method="POST" action="/api/angulos" className="mt-4 flex flex-col gap-4">
                    <input type="hidden" name="accion" value="editar" />
                    <input type="hidden" name="id" value={a.id} />
                    <CamposAngulo a={a} canal="webinar" />
                    <div className="flex justify-end"><button className="btn-primary" type="submit">Guardar cambios</button></div>
                  </form>
                  <form method="POST" action="/api/angulos" className="mt-2 flex justify-end">
                    <input type="hidden" name="accion" value="borrar" />
                    <input type="hidden" name="id" value={a.id} />
                    <input type="hidden" name="canal" value="webinar" />
                    <button className="btn-secondary" type="submit">Borrar ángulo</button>
                  </form>
                </details>
              )}
            </article>
          );
        }) : <Vacio texto="Todavía no hay ángulos de webinar cargados." />}
        <p className="text-[13px] text-text-disabled">
          Agendas, ventas y cobrado: leads del webinar cuyo UTM o primer contacto tiene el nombre del anuncio. Si un lead coincide con dos ángulos del webinar, lo que pagó se reparte entre los dos.
        </p>
      </Seccion>
    </div>
  );
}
