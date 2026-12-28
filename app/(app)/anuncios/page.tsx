import { Suspense, type ReactNode } from 'react';
import Filtros from '@/components/Filtros';
import { Def, DemoBanner, Seccion, SourceDot, Tag, Vacio } from '@/components/ui';
import { getBundle } from '@/lib/data';
import { getSesion, puede } from '@/lib/auth';
import { cruzarAngulos, rankingAngulos } from '@/lib/angulos';
import AngulosWebinar from '@/components/AngulosWebinar';
import { leerFiltros, periodoAnterior, type SearchParams } from '@/lib/filtros';
import { mesesDisponibles, enPeriodo } from '@/lib/metrics';
import { fechaCorta, fechaHora, hoyAR, mesAnterior, mesCorto, mesDe, num, pct, usd } from '@/lib/format';
import type { CampanaMeta } from '@/lib/types';
import { proximoWebinar, resumenWebinars, totalWebinars } from '@/lib/webinars';
import { cac, costoAgenda, ltvCac, mer, rentabilidad, rentabilidadHistorica, roas, roasReal, ticket } from '@/lib/rentabilidadAds';

function Dato({ valor, label, sub, ayuda }: { valor: string; label: string; sub?: ReactNode; ayuda?: string }) {
  return (
    <div className="card flex flex-col gap-2" title={ayuda}>
      <div className="metric">{valor}</div>
      <div className="text-[14px] text-text-muted">{label}</div>
      {sub && <div className="text-[13px] text-text-disabled">{sub}</div>}
    </div>
  );
}

/** "▼ 12 % vs. sep": verde si mejoró (en costos, bajar es mejorar). */
function Delta({ actual, antes, mes, menosEsMejor = false, neutro = false }: { actual: number | null; antes: number | null; mes: string; menosEsMejor?: boolean; neutro?: boolean }) {
  if (actual === null || antes === null || !antes) return null;
  const v = actual / antes - 1;
  if (!Number.isFinite(v)) return null;
  const mejor = menosEsMejor ? v <= 0 : v >= 0;
  return <span><span className={neutro ? 'text-text-muted' : mejor ? 'ok' : 'bad'}>{v >= 0 ? '▲' : '▼'} {pct(Math.abs(v))}</span> vs. {mes}</span>;
}

/** Totales de Follow Me Ads de un conjunto de días. Un costo es null si no hubo resultados. */
function totalesFM(dias: { inversion: number; seguidores?: number | null; conversaciones?: number | null; comentarios?: number | null; visitas_perfil?: number | null; impresiones?: number | null }[]) {
  const s = (fn: (d: (typeof dias)[number]) => number | null | undefined) => (dias.some((d) => fn(d) != null) ? dias.reduce((t, d) => t + (fn(d) ?? 0), 0) : null);
  const inv = dias.reduce((t, d) => t + d.inversion, 0);
  const seg = s((d) => d.seguidores), conv = s((d) => d.conversaciones), com = s((d) => d.comentarios), vis = s((d) => d.visitas_perfil), imp = s((d) => d.impresiones);
  const c = (n: number | null) => (n ? inv / n : null);
  return { inv, seg, conv, com, vis, cSeg: c(seg), cConv: c(conv), cCom: c(com), cVis: c(vis), cpm: imp ? (inv / imp) * 1000 : null };
}

const TIPO: Record<CampanaMeta['tipo'], { label: string; color: 'blue' | 'yellow' | 'gray' }> = {
  follow_me: { label: 'Follow Me Ads', color: 'blue' },
  webinar: { label: 'Webinar', color: 'yellow' },
  otra: { label: 'Otra', color: 'gray' },
};

const SINGULAR: Record<string, string> = { registros: 'registro', seguidores: 'seguidor', visitas: 'visita', conversaciones: 'conversación' };

function TarjetaCampana({ c }: { c: CampanaMeta }) {
  const activa = c.estado === 'ACTIVE';
  return (
    <div className={`card flex min-w-0 flex-col gap-4 ${activa ? '' : 'opacity-70'}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="truncate text-[15px] font-medium text-text" title={c.nombre}>{c.nombre}</div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Tag color={TIPO[c.tipo].color}>{TIPO[c.tipo].label}</Tag>
            <Tag color={activa ? 'green' : 'gray'}>{activa ? 'Activa' : 'Pausada'}</Tag>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className="text-[15px] tabular-nums text-text">{c.presupuesto_diario ? `${usd(c.presupuesto_diario)}/día` : c.presupuesto_total ? usd(c.presupuesto_total) : '—'}</div>
          <div className="text-[12px] text-text-disabled">{c.presupuesto_diario || !c.presupuesto_total ? 'presupuesto' : 'presupuesto total'}</div>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-3 border-t border-border pt-4">
        <div><div className="text-[18px] tabular-nums text-text">{usd(c.inversion_7d, 2)}</div><div className="text-[12px] text-text-muted">Inversión 7 días</div></div>
        <div><div className="text-[18px] tabular-nums text-text">{num(c.resultados_7d)}</div><div className="text-[12px] text-text-muted capitalize">{c.resultado ?? 'resultados'} 7 días</div></div>
        <div><div className="text-[18px] tabular-nums text-text">{costo(c.inversion_7d ?? 0, c.resultados_7d ?? null)}</div><div className="text-[12px] text-text-muted">Costo por {SINGULAR[c.resultado ?? ''] ?? 'resultado'}</div></div>
      </div>
      <div className="text-[12px] text-text-disabled">
        En el mes: {usd(c.inversion_mes, 2)} · {num(c.resultados_mes)} {c.resultado ?? 'resultados'}
      </div>
    </div>
  );
}

const costo = (inv: number, n: number | null) => (n ? usd(inv / n, 2) : '—');
const de = (n: number | null, total: number | null, que: string) => (n !== null && total ? `${pct(n / total)} de ${que}` : undefined);

export const dynamic = 'force-dynamic';

export default async function Anuncios({ searchParams }: { searchParams: SearchParams }) {
  const bundle = await getBundle();
  const f = leerFiltros(searchParams);
  const meses = mesesDisponibles(bundle, f.mes);
  const ads = bundle.ads.filter((a) => enPeriodo(f, a.fecha)).sort((a, b) => a.fecha.localeCompare(b.fecha));
  const fm = ads.filter((a) => a.campana === 'follow_me');
  const web = ads.filter((a) => a.campana === 'webinar');
  const sum = <T,>(arr: T[], fn: (t: T) => number | null | undefined) => arr.reduce((s, t) => s + (fn(t) ?? 0), 0);

  const fmInv = sum(fm, (a) => a.inversion);
  const t = totalesFM(fm);
  const fp = periodoAnterior(f);
  const tp = totalesFM(bundle.ads.filter((a) => a.campana === 'follow_me' && enPeriodo(fp, a.fecha)));
  const mp = mesCorto(fp.mes).split(' ')[0].toLowerCase();
  const u2 = (v: number | null) => (v === null ? '—' : usd(v, 2));
  const activas = bundle.campanas.filter((c) => c.estado === 'ACTIVE').sort((a, b) => (b.inversion_7d ?? 0) - (a.inversion_7d ?? 0));
  const pausadasMes = bundle.campanas.filter((c) => c.estado !== 'ACTIVE' && (c.inversion_mes ?? 0) > 0);
  const actualizadoCamp = bundle.campanas.reduce<string | null>((m, c) => (c.updated_at && (!m || c.updated_at > m) ? c.updated_at : m), null);
  const webTotalMes = sum(web, (a) => a.inversion);
  const webinars = resumenWebinars(bundle, f);
  const w = totalWebinars(webinars);
  const prox = proximoWebinar(bundle, hoyAR());
  const editor = puede(await getSesion(), 'editor');
  const cruce = cruzarAngulos(bundle);
  const angulosWebinar = rankingAngulos(bundle.angulos.filter((a) => a.canal === 'webinar'), cruce);
  const rp = rentabilidad(bundle, f);
  const rpAnt = rentabilidad(bundle, fp);
  const historico = rentabilidadHistorica(bundle, f);
  const ht = historico.total;
  const x = (v: number | null) => (v === null ? '—' : `${num(v, 2)}x`);

  return (
    <>
      {bundle.demo && <DemoBanner />}
      <div className="flex flex-col gap-6">
        <div>
          <div className="eyebrow">Anuncios</div>
          <h1 className="h1 mt-2">Meta Ads</h1>
        </div>
        {typeof searchParams.ok === 'string' && <div className="ok text-[14px]">{searchParams.ok}</div>}
        {typeof searchParams.error === 'string' && <div className="bad text-[14px]">{searchParams.error}</div>}
        <Suspense>
          <Filtros filtros={f} meses={meses} mostrarCloser={false} mostrarFuente={false} />
        </Suspense>
      </div>

      <Seccion eyebrow="Inversión del mes por funnel">
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
          <Dato valor={usd(fmInv + webTotalMes, 2)} label="Total invertido" />
          <Dato valor={usd(fmInv, 2)} label="Orgánico · Follow Me Ads" sub={fmInv + webTotalMes ? `${pct(fmInv / (fmInv + webTotalMes))} del total` : undefined} />
          <Dato valor={usd(webTotalMes, 2)} label="Webinar" sub={fmInv + webTotalMes ? `${pct(webTotalMes / (fmInv + webTotalMes))} del total` : undefined} />
        </div>
      </Seccion>

      <Seccion
        eyebrow="Rentabilidad de los anuncios"
        titulo="Cuánto cuesta conseguir un cliente"
        info={<>
          <Def t="CAC">inversión total en anuncios dividido las ventas nuevas del período (todas las ventas, no solo las que vinieron por anuncios). Es el costo de adquisición combinado.</Def>
          <Def t="Costo por agenda">inversión dividido las llamadas agendadas del período.</Def>
          <Def t="ROAS">lo cobrado de ventas nuevas en el período, dividido la inversión. 2x = por cada dólar en anuncios entraron dos.</Def>
          <Def t="Facturación / inversión">todo lo que entró en el período (incluye cuotas viejas y renovaciones) dividido la inversión.</Def>
          <Def t="Ticket / CAC">cuánto vale una venta comparado con lo que costó conseguirla. Arriba de 3x es sano.</Def>
          <Def t="Ojo con el webinar">la plata se invierte antes del vivo y las ventas llegan después, a veces el mes siguiente. Por eso conviene mirar el acumulado.</Def>
        </>}
      >
        <div className="grid grid-cols-2 gap-5 md:grid-cols-3 lg:grid-cols-4">
          <Dato valor={u2(cac(rp))} label="CAC" ayuda="Inversión / ventas nuevas" sub={<>{num(rp.ventas)} ventas nuevas · <Delta actual={cac(rp)} antes={cac(rpAnt)} mes={mp} menosEsMejor /></>} />
          <Dato valor={u2(costoAgenda(rp))} label="Costo por agenda" ayuda="Inversión / agendas" sub={<>{num(rp.agendas)} agendas · <Delta actual={costoAgenda(rp)} antes={costoAgenda(rpAnt)} mes={mp} menosEsMejor /></>} />
          <Dato valor={x(roas(rp))} label="ROAS" ayuda="Cobrado de ventas nuevas / inversión" sub={<>{usd(rp.frontEnd)} cobrado de ventas nuevas</>} />
          <Dato valor={x(mer(rp))} label="Facturación / inversión" ayuda="Todo lo cobrado en el período / inversión" sub={<>{usd(rp.facturacion)} facturado</>} />
          <Dato valor={rp.ventasWebinar ? u2(rp.invWebinar / rp.ventasWebinar) : '—'} label="CAC webinar" ayuda="Inversión en webinar / ventas de leads del webinar" sub={`${num(rp.ventasWebinar)} ventas del webinar`} />
          <Dato valor={rp.ventasOrganico ? u2(rp.invFollowMe / rp.ventasOrganico) : '—'} label="CAC orgánico" ayuda="Inversión en Follow Me Ads / ventas del funnel orgánico" sub={`${num(rp.ventasOrganico)} ventas del orgánico`} />
          <Dato valor={u2(ticket(rp))} label="Ticket promedio" ayuda="Valor de las ventas nuevas / cantidad" sub={`${usd(rp.vendido)} vendido`} />
          <Dato valor={x(ltvCac(rp))} label="Ticket / CAC" ayuda="Cuántas veces vale una venta lo que costó conseguirla" />
        </div>
      </Seccion>

      <Seccion
        eyebrow="Acumulado"
        titulo={historico.meses.length ? `Desde ${historico.meses[0].label.toLowerCase()} hasta hoy` : 'Desde que hay anuncios'}
        info={<>
          <Def>Suma todos los meses con anuncios, hasta el mes elegido.</Def>
          <Def t="Cobrado de esos clientes">todo lo que pagaron hasta hoy los clientes que compraron en esos meses (incluye cuotas posteriores), menos reembolsos.</Def>
          <Def t="ROAS real">cobrado de esos clientes / inversión total.</Def>
        </>}
      >
        {historico.meses.length ? (
          <>
            <div className="grid grid-cols-2 gap-5 md:grid-cols-3 lg:grid-cols-4">
              <Dato valor={usd(ht.inversion, 2)} label="Invertido en total" sub={`Follow Me ${usd(ht.invFollowMe)} · Webinar ${usd(ht.invWebinar)}`} />
              <Dato valor={u2(cac(ht))} label="CAC acumulado" sub={`${num(ht.ventas)} ventas nuevas · ${num(ht.agendas)} agendas`} />
              <Dato valor={usd(ht.cobradoClientes)} label="Cobrado de esos clientes" sub={`${usd(ht.vendido)} vendido · ${usd(Math.max(0, ht.vendido - ht.cobradoClientes))} por cobrar`} />
              <Dato valor={x(roasReal(ht))} label="ROAS real" ayuda="Cobrado de los clientes de esos meses / inversión total" sub={<>Ganancia sobre anuncios: <span className={ht.cobradoClientes >= ht.inversion ? 'ok' : 'bad'}>{usd(ht.cobradoClientes - ht.inversion)}</span></>} />
            </div>
            <div className="card overflow-x-auto !p-0">
              <table className="table">
                <thead>
                  <tr>
                    <th>Mes</th>
                    <th className="num">Inversión</th>
                    <th className="num">Agendas</th>
                    <th className="num">Costo / agenda</th>
                    <th className="num">Ventas</th>
                    <th className="num">CAC</th>
                    <th className="num">Vendido</th>
                    <th className="num">Cobrado de esos clientes</th>
                    <th className="num">ROAS real</th>
                  </tr>
                </thead>
                <tbody>
                  {[...historico.meses].reverse().map((r) => (
                    <tr key={r.mes}>
                      <td>{r.label}</td>
                      <td className="num">{usd(r.inversion, 2)}</td>
                      <td className="num">{num(r.agendas)}</td>
                      <td className="num">{u2(costoAgenda(r))}</td>
                      <td className="num">{num(r.ventas)}</td>
                      <td className="num">{u2(cac(r))}</td>
                      <td className="num">{usd(r.vendido)}</td>
                      <td className="num">{usd(r.cobradoClientes)}</td>
                      <td className="num">{x(roasReal(r))}</td>
                    </tr>
                  ))}
                  <tr className="font-medium">
                    <td>Total</td>
                    <td className="num">{usd(ht.inversion, 2)}</td>
                    <td className="num">{num(ht.agendas)}</td>
                    <td className="num">{u2(costoAgenda(ht))}</td>
                    <td className="num">{num(ht.ventas)}</td>
                    <td className="num">{u2(cac(ht))}</td>
                    <td className="num">{usd(ht.vendido)}</td>
                    <td className="num">{usd(ht.cobradoClientes)}</td>
                    <td className="num">{x(roasReal(ht))}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </>
        ) : <Vacio texto="Todavía no hay inversión en anuncios cargada." />}
      </Seccion>

      <Seccion
        eyebrow="Ahora en Meta"
        titulo={`Campañas activas (${activas.length})`}
        aside={actualizadoCamp ? <span className="text-[13px] text-text-disabled">Actualizado {fechaHora(actualizadoCamp)}</span> : undefined}
      >
        {activas.length ? (
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {activas.map((c) => <TarjetaCampana key={c.id} c={c} />)}
          </div>
        ) : <Vacio texto={bundle.campanas.length ? 'No hay campañas corriendo ahora.' : process.env.META_TOKEN ? 'Meta está conectado pero la actualización todavía no trajo campañas. Corre sola a las 6:00 (Argentina); para forzarla: Vercel → Settings → Cron Jobs → Run en /api/cron/diario. Si falló, el motivo aparece en Avisos, al final de Inicio.' : 'Las campañas aparecen cuando se conecte Meta (META_TOKEN).'} />}
        {pausadasMes.length > 0 && (
          <details className="group">
            <summary className="cursor-pointer text-[14px] text-text-muted">Pausadas que gastaron este mes ({pausadasMes.length})</summary>
            <div className="mt-4 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
              {pausadasMes.map((c) => <TarjetaCampana key={c.id} c={c} />)}
            </div>
          </details>
        )}
      </Seccion>

      <Seccion eyebrow="Follow Me Ads · funnel orgánico" titulo="Cuánto cuesta cada resultado" info={<><Def>Follow Me Ads busca seguidores y conversaciones baratas, no ventas directas. Es un embudo lento: quien empieza a seguir hoy agenda dentro de unas semanas.</Def><Def t="Costo por seguidor">inversión dividido los seguimientos de Instagram que informa Meta para los anuncios.</Def><Def t="Cuándo preocuparse">si el costo por seguidor o por conversación sube varias semanas seguidas, el público se está agotando y conviene cambiar los creativos.</Def><Def t="CPM del mes">{u2(t.cpm)}.</Def></>}>
        <div className="grid grid-cols-2 gap-5 md:grid-cols-3 lg:grid-cols-5">
          <Dato valor={usd(t.inv, 2)} label="Inversión" sub={<Delta actual={t.inv} antes={tp.inv} mes={mp} neutro />} />
          <Dato valor={u2(t.cSeg)} label="Costo por seguidor" ayuda="Inversión / seguidores que trajeron los anuncios" sub={<>{num(t.seg)} seguidores · <Delta actual={t.cSeg} antes={tp.cSeg} mes={mp} menosEsMejor /></>} />
          <Dato valor={u2(t.cConv)} label="Costo por conversación" ayuda="Inversión / conversaciones iniciadas por mensaje" sub={<>{num(t.conv)} conversaciones · <Delta actual={t.cConv} antes={tp.cConv} mes={mp} menosEsMejor /></>} />
          <Dato valor={u2(t.cCom)} label="Costo por comentario" ayuda="Inversión / comentarios en los anuncios" sub={<>{num(t.com)} comentarios · <Delta actual={t.cCom} antes={tp.cCom} mes={mp} menosEsMejor /></>} />
          <Dato valor={u2(t.cVis)} label="Costo por visita al perfil" ayuda="Inversión / visitas al perfil" sub={<>{num(t.vis)} visitas · <Delta actual={t.cVis} antes={tp.cVis} mes={mp} menosEsMejor /></>} />
        </div>
      </Seccion>

      <Seccion eyebrow={`Webinars · ${webinars.length === 1 ? webinars[0].nombre : `${webinars.length} webinars en el mes`}`} info={<><Def>El webinar se mide por registros, no por conversaciones.</Def><Def t="Qué mirar">el costo por registro calificado (calidad del público) y el costo por venta (si el webinar se paga solo).</Def><Def t="Registrados, calificados y asistentes">se cargan en Cargar → Webinar. Si faltan los registrados, se usan los registros de Meta.</Def><Def t="Agendas y ventas">leads del funnel Webinar con llamada desde el vivo hasta el webinar siguiente.</Def></>}>
        {prox && (
          <div className="card flex flex-col gap-4">
            <div className="text-[14px] text-text-muted">Próximo webinar · <span className="text-text">{prox.nombre}</span> · {fechaCorta(prox.fecha)}</div>
            <div className="grid grid-cols-2 gap-5 md:grid-cols-4">
              <div><div className="metric">{prox.presupuesto !== null ? usd(prox.presupuesto) : '—'}</div><div className="text-[13px] text-text-disabled">Presupuesto</div></div>
              <div><div className="metric">{usd(prox.inversion, 2)}</div><div className="text-[13px] text-text-disabled">Invertido hasta hoy</div></div>
              <div><div className="metric">{prox.presupuesto !== null ? usd(Math.max(0, prox.presupuesto - prox.inversion), 2) : '—'}</div><div className="text-[13px] text-text-disabled">Queda por invertir</div></div>
              <div><div className="metric">{num(prox.registrados)}</div><div className="text-[13px] text-text-disabled">Registrados hasta hoy · {costo(prox.inversion, prox.registrados)} c/u</div></div>
            </div>
            {prox.presupuesto !== null && prox.presupuesto > 0 && (
              <div className="h-1.5 rounded-full bg-[var(--surface-2)]">
                <div className="h-1.5 rounded-full bg-[var(--accent)]" style={{ width: `${Math.min(100, (prox.inversion / prox.presupuesto) * 100)}%` }} />
              </div>
            )}
          </div>
        )}
        {webinars.length ? (
          <>
            <div className="grid grid-cols-2 gap-5 md:grid-cols-3 lg:grid-cols-4">
              <Dato valor={usd(w.inversion, 2)} label="Inversión" sub="Anuncios hasta el día del vivo" />
              <Dato valor={costo(w.inversion, w.registrados)} label="Costo por registro" ayuda="Inversión / registrados" sub={`${num(w.registrados)} registrados`} />
              <Dato valor={costo(w.inversion, w.calificados)} label="Costo por registro calificado" ayuda="Inversión / registrados que cumplen el perfil" sub={`${num(w.calificados)} calificados${w.calificados !== null && w.registrados ? ` · ${pct(w.calificados / w.registrados)}` : ''}`} />
              <Dato valor={costo(w.inversion, w.asistentes)} label="Costo por asistente" ayuda="Inversión / asistentes al vivo" sub={`${num(w.asistentes)} asistentes${w.asistentes !== null && w.registrados ? ` · ${pct(w.asistentes / w.registrados)} show` : ''}`} />
              <Dato valor={costo(w.inversion, w.agendas)} label="Costo por agenda" ayuda="Inversión / agendas de leads del webinar" sub={`${num(w.agendas)} agendas · ${num(w.presentadas)} presentadas`} />
              <Dato valor={costo(w.inversion, w.ventas)} label="Costo por venta" ayuda="Inversión / ventas (costo de adquisición)" sub={`${num(w.ventas)} ventas`} />
              <Dato valor={usd(w.cash)} label="Ventas nuevas (cobrado)" />
              <Dato valor={w.inversion ? `${num(w.cash / w.inversion, 2)}x` : '—'} label="ROAS" sub="Cobrado / inversión" />
            </div>
            {webinars.length > 1 && (
              <div className="card overflow-x-auto !p-0">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Webinar</th>
                      <th className="num">Inversión</th>
                      <th className="num">Registrados</th>
                      <th className="num">Calificados</th>
                      <th className="num">Asistentes</th>
                      <th className="num">Agendas</th>
                      <th className="num">Presentadas</th>
                      <th className="num">Ventas</th>
                      <th className="num">Ventas nuevas</th>
                    </tr>
                  </thead>
                  <tbody>
                    {webinars.map((x) => (
                      <tr key={x.fecha}>
                        <td>{x.nombre}</td>
                        <td className="num">{usd(x.inversion, 2)}</td>
                        <td className="num">{num(x.registrados)}</td>
                        <td className="num">{num(x.calificados)}</td>
                        <td className="num">{num(x.asistentes)}</td>
                        <td className="num">{num(x.agendas)}</td>
                        <td className="num">{num(x.presentadas)}</td>
                        <td className="num">{num(x.ventas)}</td>
                        <td className="num">{usd(x.cash)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        ) : !prox && <Vacio texto="No hubo webinars este mes. Se cargan en Cargar → Webinar." />}
      </Seccion>

      <AngulosWebinar angulos={angulosWebinar} cruce={cruce} editor={editor} />

      <Seccion eyebrow="Daily Webinar Tracker" titulo="Anuncios de webinar · día por día">
        {web.length ? (
          <div className="card overflow-x-auto !p-0">
            <table className="table">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th className="num">Inversión</th>
                  <th className="num">Impresiones</th>
                  <th className="num">Alcance</th>
                  <th className="num">CPM</th>
                  <th className="num">CTR</th>
                  <th className="num">Registros</th>
                  <th className="num">Costo / registro</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {web.map((a) => (
                  <tr key={a.fecha}>
                    <td>{fechaCorta(a.fecha)}</td>
                    <td className="num">{usd(a.inversion, 2)}</td>
                    <td className="num">{num(a.impresiones)}</td>
                    <td className="num">{num(a.alcance)}</td>
                    <td className="num">{usd(a.cpm, 2)}</td>
                    <td className="num">{pct(a.ctr)}</td>
                    <td className="num">{num(a.registros)}</td>
                    <td className="num">{costo(a.inversion, a.registros ?? null)}</td>
                    <td><SourceDot source={a.source} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Vacio texto="Sin anuncios de webinar este mes." />}
      </Seccion>

      <Seccion eyebrow="Daily FM Tracker" titulo="Follow Me Ads · día por día">
        {fm.length ? (
          <div className="card overflow-x-auto !p-0">
            <table className="table">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th className="num">Inversión</th>
                  <th className="num">Impresiones</th>
                  <th className="num">Alcance</th>
                  <th className="num">CPM</th>
                  <th className="num">CTR</th>
                  <th className="num">Frecuencia</th>
                  <th className="num">Visitas</th>
                  <th className="num">Seguidores</th>
                  <th className="num">Conversaciones</th>
                  <th className="num">Comentarios</th>
                  <th className="num">Conversión</th>
                  <th className="num">Costo / seguidor</th>
                  <th>Bitácora</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {fm.map((a) => (
                  <tr key={a.fecha}>
                    <td>{fechaCorta(a.fecha)}</td>
                    <td className="num">{usd(a.inversion, 2)}</td>
                    <td className="num">{num(a.impresiones)}</td>
                    <td className="num">{num(a.alcance)}</td>
                    <td className="num">{usd(a.cpm, 2)}</td>
                    <td className="num">{pct(a.ctr)}</td>
                    <td className="num">{num(a.frecuencia, 2)}</td>
                    <td className="num">{num(a.visitas_perfil)}</td>
                    <td className="num">{num(a.seguidores)}</td>
                    <td className="num">{num(a.conversaciones)}</td>
                    <td className="num">{num(a.comentarios)}</td>
                    <td className="num">{a.visitas_perfil && a.seguidores ? pct(a.seguidores / a.visitas_perfil) : '—'}</td>
                    <td className="num">{a.seguidores ? usd(a.inversion / a.seguidores, 2) : '—'}</td>
                    <td className="editable text-text-muted" title="Editable desde /cargar">{a.bitacora ?? ''}</td>
                    <td><SourceDot source={a.source} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Vacio texto="Sin datos de Follow Me Ads este mes." />}
      </Seccion>
    </>
  );
}
