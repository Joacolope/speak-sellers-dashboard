import { Suspense } from 'react';
import Filtros from '@/components/Filtros';
import ChipsFiltro, { leerChip, type OpcionChip } from '@/components/ChipsFiltro';
import { Def, DemoBanner, Seccion, Vacio } from '@/components/ui';
import { getBundle } from '@/lib/data';
import { leerFiltros, type SearchParams } from '@/lib/filtros';
import { agendasPorUtm, esVenta, mesesDisponibles, enPeriodo } from '@/lib/metrics';
import TablaUtm from '@/components/TablaUtm';
import { ChartCard } from '@/components/ui';
import { Iconos } from '@/components/StatCard';
import { fechaCorta, mesCorto, num, usd } from '@/lib/format';
import { COLOR_ORIGEN, comoAgendoPorUtm, origenSinUtm } from '@/lib/origen';
import { clavePieza, leerTags, tagsDeLaVenta, tiempoEntre } from '@/lib/manychat';
import { enPalabras, tramosDeCompra, velocidad, velocidadPorOrigen } from '@/lib/velocidad';
import { esCloser, rangoComisiones, RANGOS, tablaPerfil, type FilaPerfil } from '@/lib/perfil';
import { pct } from '@/lib/format';
import { piezasDelLead, primeraYUltima, reelsConDueño, type PiezaDelLead } from '@/lib/recorrido';
import type { Agenda } from '@/lib/types';

export const dynamic = 'force-dynamic';

/** Cómo llegó a la agenda: sin UTM = Setting (el setter le pasó el calendario); con UTM = el link que usó (el de Instagram es el link en bio). */
const comoAgendo = (a: Agenda): string => comoAgendoPorUtm(a.lead).nombre;
const huboSetter = (a: Agenda): boolean | null => a.lead?.intervino_setter ?? (comoAgendo(a) === 'Setting' ? true : null);

/** Cuando no comentó ninguna pieza: cómo llegó igual a la compra (setting, seguimiento, webinar, referido…). */
function contextoSinPieza(a: Agenda, etiquetas: string[]): string {
  const tags = etiquetas.join(' · ').toLowerCase();
  const fuente = (a.lead?.fuente ?? '').toLowerCase();
  const como = comoAgendo(a);
  const partes: string[] = [];
  if (/outbound/.test(tags)) partes.push('Outbound: le escribimos nosotros');
  else if (fuente === 'webinar' || /webinar/.test(tags)) partes.push('Llegó por el webinar');
  else if (fuente === 'referido') partes.push('Llegó referido');
  else if (/nuevo seguidor/.test(tags)) partes.push('Nuevo seguidor: arrancó con el mensaje de bienvenida');
  if (como === 'Setting') partes.push(/setteando|pitch agenda/.test(tags) ? 'el setter le hizo seguimiento por DM y lo agendó' : 'lo agendó el setter');
  else if (como === 'Link en bio') partes.push('agendó solo por el link en bio');
  else if (como) partes.push(como.toLowerCase());
  if (/fivestars|five stars/.test(tags)) partes.push('estuvo en Five Stars');
  const txt = partes.join(', ');
  return txt ? txt.charAt(0).toUpperCase() + txt.slice(1) + '.' : 'Sin datos de cómo llegó.';
}

interface Grupo { clave: string; ventas: number; cash: number; color?: string }
function agrupar(ventas: Agenda[], clave: (a: Agenda) => string, color?: (a: Agenda) => string): Grupo[] {
  const m = new Map<string, Grupo>();
  for (const a of ventas) {
    const k = clave(a);
    const g = m.get(k) ?? { clave: k, ventas: 0, cash: 0, color: color?.(a) };
    g.ventas++;
    g.cash += a.cash_collected ?? 0;
    m.set(k, g);
  }
  return Array.from(m.values()).sort((x, y) => y.cash - x.cash || y.ventas - x.ventas);
}

function Reparto({ titulo, ayuda, grupos }: { titulo: string; ayuda: string; grupos: Grupo[] }) {
  const max = Math.max(1, ...grupos.map((g) => g.cash));
  return (
    <div className="card flex flex-col gap-3">
      <div>
        <div className="text-[15px] text-text">{titulo}</div>
        <div className="text-[12px] text-text-disabled">{ayuda}</div>
      </div>
      {grupos.length ? grupos.map((g) => (
        <div key={g.clave} className="flex flex-col gap-1">
          <div className="flex items-baseline justify-between gap-3 text-[14px]">
            <span className="flex min-w-0 items-center gap-2"><span className="dot shrink-0" style={{ background: g.color ?? 'var(--blue)' }} /><span className="truncate">{g.clave}</span></span>
            <span className="shrink-0 tabular-nums text-text-muted">{num(g.ventas)} · {usd(g.cash)}</span>
          </div>
          <div className="h-1.5 rounded-full bg-[var(--surface-2)]"><div className="h-1.5 rounded-full" style={{ width: `${(g.cash / max) * 100}%`, background: g.color ?? 'var(--blue)' }} /></div>
        </div>
      )) : <span className="text-[14px] text-text-disabled">—</span>}
    </div>
  );
}

function TablaPerfil({ titulo, filas }: { titulo: string; filas: FilaPerfil[] }) {
  return (
    <div className="card flex flex-col gap-4 !p-6">
      <div className="text-[15px] text-text">{titulo}</div>
      <div className="overflow-x-auto">
      <table className="w-full text-[14px]">
        <thead>
          <tr className="text-left text-[12px] text-text-disabled">
            <th className="pb-3 font-normal">Perfil</th>
            <th className="whitespace-nowrap pb-3 pl-4 text-right font-normal" title="Llamadas que se presentaron">Llamadas</th>
            <th className="whitespace-nowrap pb-3 pl-4 text-right font-normal">Ventas</th>
            <th className="whitespace-nowrap pb-3 pl-4 text-right font-normal" title="Ventas dividido llamadas presentadas">Cierre</th>
            <th className="whitespace-nowrap pb-3 pl-4 text-right font-normal" title="Cobrado promedio por venta">Ticket</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.segmento} className={`border-t border-[color-mix(in_srgb,var(--text)_10%,transparent)] ${f.segmento === 'Sin dato' ? 'text-text-disabled' : ''}`}>
              <td className="py-3 pr-3">{f.segmento}</td>
              <td className="whitespace-nowrap py-3 pl-4 text-right tabular-nums">{num(f.presentadas)}</td>
              <td className="whitespace-nowrap py-3 pl-4 text-right tabular-nums">{num(f.ventas)}</td>
              <td className="whitespace-nowrap py-3 pl-4 text-right tabular-nums">{f.presentadas >= 3 ? pct(f.pctCierre) : '—'}</td>
              <td className="whitespace-nowrap py-3 pl-4 text-right tabular-nums">{f.ticket === null ? '—' : usd(f.ticket)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </div>
  );
}

const Paso = ({ nombre, tramo, n }: { nombre: string; tramo?: string; n?: number }) => (
  <>
    {tramo !== undefined && (
      <div className="flex min-w-[130px] flex-1 flex-col items-center gap-1 px-2 text-center">
        <div className="text-[20px] leading-none tabular-nums text-text [font-family:var(--font-polysans)]">{tramo}</div>
        <div className="h-px w-full bg-[color-mix(in_srgb,var(--text)_25%,transparent)]" />
        <div className="text-[12px] text-text-disabled">{n ? `promedio de ${n} leads` : 'sin datos'}</div>
      </div>
    )}
    <div className="rounded-full bg-[var(--surface-2)] px-4 py-2 text-[14px] text-text">{nombre}</div>
  </>
);

const TAG_ETAPA = { TOFU: 'tag-blue', MOFU: 'tag-yellow', BOFU: 'tag-green' } as const;
const COLOR_ETAPA = { TOFU: 'var(--blue)', MOFU: 'var(--yellow)', BOFU: 'var(--green)' } as const;

/** Etapas por las que pasó el lead hasta agendar (TOFU → MOFU → BOFU), sin repetir la misma seguida. */
function etapasDe(pu: ReturnType<typeof primeraYUltima>): (keyof typeof TAG_ETAPA)[] {
  return [pu.primera, ...pu.medio, pu.ultima].map((x) => x?.etapa).filter((e): e is NonNullable<typeof e> => Boolean(e))
    .filter((e, i, arr) => i === 0 || arr[i - 1] !== e);
}

/** El recorrido bien visible: una etiqueta de color por etapa, con flechas. */
function CaminoEtapas({ etapas }: { etapas: (keyof typeof TAG_ETAPA)[] }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {etapas.map((e, i) => (
        <span key={i} className="flex items-center gap-1.5">
          {i > 0 && <span className="text-text-disabled">→</span>}
          <span className={`tag ${TAG_ETAPA[e]}`}>{e}</span>
        </span>
      ))}
    </div>
  );
}

function Pieza({ rotulo, p }: { rotulo: string; p: PiezaDelLead }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="text-[11px] uppercase tracking-wide text-text-disabled">{rotulo}</div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
        {p.etapa && <span className={`tag ${TAG_ETAPA[p.etapa]}`}>{p.etapa}</span>}
        <span className="text-text">{p.nombre}</span>
        <span className="text-text-disabled">{fechaCorta(p.fecha)}</span>
        {p.url
          ? <a className="text-[var(--accent)] hover:underline" href={p.url} target="_blank" rel="noopener noreferrer" title={p.encontradaPor === 'fecha' ? 'Es la única publicación de ese día: puede no ser exactamente esta pieza' : 'Coincide la palabra clave del reel'}>{p.encontradaPor === 'fecha' ? 'Publicación de ese día ↗' : 'Ver en Instagram ↗'}</a>
          : <span className="text-text-disabled" title="No se encontró la publicación de ese día">sin link</span>}
      </div>
    </div>
  );
}

const promedio = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);

export default async function PuntosDeContacto({ searchParams }: { searchParams: SearchParams }) {
  const bundle = await getBundle();
  const f = leerFiltros(searchParams);
  const meses = mesesDisponibles(bundle, f.mes);
  const ventasDelPeriodo = bundle.agendas
    .filter((a) => esVenta(a) && enPeriodo(f, a.fecha_llamada) && (f.closer === 'todos' || a.closer === f.closer) && (f.fuente === 'todas' || a.lead?.fuente === f.fuente))
    .sort((a, b) => b.fecha_llamada.localeCompare(a.fecha_llamada));
  // Filtros de la ingeniería inversa (?io_origen=, ?io_agenda=, ?io_setter=, ?io_chat=): cada chip cuenta con los otros ya aplicados
  const dims: { clave: string; titulo: string; de: (a: Agenda) => string }[] = [
    { clave: 'io_origen', titulo: 'Origen', de: (a) => origenSinUtm(a) },
    { clave: 'io_agenda', titulo: 'Cómo agendó', de: (a) => comoAgendo(a) || 'Sin dato' },
    { clave: 'io_setter', titulo: 'Setter', de: (a) => { const s = huboSetter(a); return s === null ? 'Sin dato' : s ? 'Con setter' : 'Sin setter'; } },
    { clave: 'io_chat', titulo: 'ManyChat', de: (a) => (a.lead?.manychat_url ? 'Con chat' : 'Sin chat') },
    { clave: 'io_compro', titulo: 'Compró', de: (a) => (a.compro === 'Reserva' ? 'Reserva' : 'Venta') },
  ];
  const valoresDe = (d: (typeof dims)[number]) => Array.from(new Set(ventasDelPeriodo.map(d.de))).sort();
  const activos = dims.map((d) => leerChip(searchParams, d.clave, valoresDe(d).map((v) => ({ value: v, label: v }))));
  const pasa = (a: Agenda, salvo = -1) => dims.every((d, i) => i === salvo || activos[i] === 'todos' || d.de(a) === activos[i]);
  const filtrosIo = dims.map((d, i) => ({
    ...d,
    activo: activos[i],
    opciones: valoresDe(d).map((v): OpcionChip => ({ value: v, label: v, n: ventasDelPeriodo.filter((a) => pasa(a, i) && d.de(a) === v).length })),
  }));
  const compradores = ventasDelPeriodo.filter((a) => pasa(a));
  const utms = agendasPorUtm(bundle, f);

  const sinChat = compradores.filter((a) => !a.lead?.manychat_url).length;
  // Para desempatar los días con más de un reel (ver lib/recorrido)
  const dueños = reelsConDueño(bundle.leads, bundle.piezas);
  const porOrigen = agrupar(compradores, origenSinUtm, (a) => COLOR_ORIGEN[origenSinUtm(a)]);
  const porAgenda = agrupar(compradores, comoAgendo);
  const recorridoDe = (a: Agenda): string => {
    const pu = primeraYUltima(piezasDelLead(a.lead, bundle.piezas, bundle.angulos, dueños), a.fecha_agendada ?? a.fecha_llamada);
    const e = etapasDe(pu);
    return e.length ? e.join(' → ') : pu.primera ? 'Reels sin etapa' : 'Sin reel comentado';
  };
  const porRecorrido = agrupar(compradores, recorridoDe, (a) => {
    const e = recorridoDe(a).split(' → ').pop() as keyof typeof COLOR_ETAPA;
    return COLOR_ETAPA[e] ?? 'var(--text-disabled)';
  });
  const porSetter = agrupar(compradores, (a) => { const s = huboSetter(a); return s === null ? 'Sin dato' : s ? 'Con setter' : 'Sin setter'; });

  // Días desde el primer DM (alta en ManyChat) hasta la llamada donde compró
  const diasHastaCompra = compradores
    .filter((a) => a.lead?.manychat_desde)
    .map((a) => Math.max(0, Math.round((Date.parse(a.fecha_llamada) - Date.parse(a.lead!.manychat_desde!)) / 86400000)));
  const med = promedio(diasHastaCompra);
  // Time to book: del primer DM al día en que agendó
  const diasHastaAgenda = compradores
    .filter((a) => a.lead?.manychat_desde && a.fecha_agendada)
    .map((a) => Math.max(0, Math.round((Date.parse(a.fecha_agendada!) - Date.parse(a.lead!.manychat_desde!)) / 86400000)));
  const medAgenda = promedio(diasHastaAgenda);
  const rapidas = diasHastaCompra.filter((d) => d <= 14).length;

  // Qué tocaron los que compraron: piezas (etiquetas con fecha), aperturas y material que se les mandó
  const toques = new Map<string, { tipo: string; nombre: string; fecha: string | null; ventas: number; cash: number; quienes: string[] }>();
  const sumar = (tipo: string, nombre: string, fecha: string | null, a: Agenda) => {
    const k = `${tipo}:${clavePieza(nombre)}`;
    const t = toques.get(k) ?? { tipo, nombre, fecha, ventas: 0, cash: 0, quienes: [] };
    const quien = a.lead?.nombre ?? '—';
    if (!t.quienes.includes(quien)) {
      t.ventas++;
      t.cash += a.cash_collected ?? 0;
      t.quienes.push(quien);
    }
    if (fecha && (!t.fecha || fecha > t.fecha)) t.fecha = fecha;
    toques.set(k, t);
  };
  for (const a of compradores) {
    const t = leerTags(tagsDeLaVenta(a.lead));
    for (const p of t.piezas) sumar('Pieza', p.nombre, p.fecha, a);
    for (const r of t.ranteos) sumar('Material enviado', r, null, a);
    for (const ap of t.aperturas) sumar('Apertura', ap, null, a);
  }
  // Velocidad del proceso y perfil: con todo el historial cargado, no solo el período del filtro
  const todas = bundle.agendas.filter((a) => f.closer === 'todos' || a.closer === f.closer);
  const vel = velocidad(todas);
  const velOrigen = velocidadPorOrigen(todas).filter((o) => o.v.dmAAgenda.n + o.v.agendaALlamada.n + o.v.dmACompra.n > 0);
  const tramos = tramosDeCompra(todas);
  const perfilComisiones = tablaPerfil(todas, (a) => rangoComisiones(a.lead?.rango_comisiones), RANGOS);
  const perfilCloser = tablaPerfil(todas, (a) => esCloser(a.lead?.closer_en_actividad));
  const perfilPais = tablaPerfil(todas, (a) => a.lead?.pais);

  const filasToques = Array.from(toques.values()).sort((x, y) => y.ventas - x.ventas || y.cash - x.cash);
  const conTags = compradores.filter((a) => tagsDeLaVenta(a.lead).length).length;

  return (
    <>
      {bundle.demo && <DemoBanner />}
      <div className="flex flex-col gap-6">
        <div>
          <div className="eyebrow">Contactos</div>
          <h1 className="h1 mt-2">De dónde vienen las ventas</h1>
        </div>
        <Suspense>
          <Filtros filtros={f} meses={meses} />
        </Suspense>
      </div>

      <div id="inversa" className="scroll-mt-24">
      <Seccion
        eyebrow="Ingeniería inversa"
        titulo={`${num(compradores.length)}${compradores.length !== ventasDelPeriodo.length ? ` de ${num(ventasDelPeriodo.length)}` : ''} ventas · ${usd(compradores.reduce((s, a) => s + (a.cash_collected ?? 0), 0))} cobrados`}
        aside={sinChat > 0 ? <span className="tag tag-gray">{num(sinChat)} sin conversación de ManyChat</span> : undefined}
        info={<><Def t="Nos sigue desde y piezas">salen de las etiquetas de ManyChat: &quot;Nuevo Seguidor…&quot; y las que empiezan con una fecha.</Def><Def t="Link a Instagram">se busca entre los reels publicados ese día.</Def><Def t="Etapa (TOFU, MOFU, BOFU)">es la del ángulo de Trazabilidad de esa pieza.</Def><Def t="Primer DM">el día en que el contacto se creó en ManyChat.</Def><Def t="Actualización">cada mañana, para las ventas que tienen cargada su conversación de ManyChat.</Def></>}
      >
        {ventasDelPeriodo.length > 0 && (
          <div className="flex flex-col gap-3">
            {filtrosIo.filter((d) => d.opciones.length > 1 || d.activo !== 'todos').map((d) => (
              <ChipsFiltro key={d.clave} sp={searchParams} clave={d.clave} titulo={d.titulo} opciones={d.opciones} activo={d.activo} ancla="inversa" />
            ))}
          </div>
        )}
        {compradores.length ? (
          <>
            <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
              <Reparto titulo="Por origen" ayuda="De dónde salió el lead · ventas y cobrado" grupos={porOrigen} />
              <Reparto titulo="Cómo agendó" ayuda="Setting = sin UTM · Link en bio = con UTM de Instagram" grupos={porAgenda} />
              <Reparto titulo="Setter" ayuda="Si hubo conversación con el setter antes de agendar" grupos={porSetter} />
              <Reparto titulo="Recorrido hasta agendar" ayuda="Etapas de los reels que comentó, en orden · el color es la última" grupos={porRecorrido} />
              <div className="card flex flex-col gap-2">
                <div className="text-[15px] text-text">Del primer DM a la agenda</div>
                <div className="metric">{medAgenda === null ? '—' : `${num(Math.round(medAgenda))} días`}</div>
                <div className="text-[13px] text-text-disabled">
                  {medAgenda === null ? 'Falta el dato de ManyChat o la fecha de agenda.' : `Time to book · promedio de ${num(diasHastaAgenda.length)} ventas`}
                </div>
              </div>
              <div className="card flex flex-col gap-2">
                <div className="text-[15px] text-text">Del primer DM a la compra</div>
                <div className="metric">{med === null ? '—' : `${num(Math.round(med))} días`}</div>
                <div className="text-[13px] text-text-disabled">
                  {med === null
                    ? 'Falta el dato de ManyChat de estas ventas.'
                    : `Promedio de ${num(diasHastaCompra.length)} de ${num(compradores.length)} ventas · ${num(rapidas)} compraron en 2 semanas o menos`}
                </div>
              </div>
            </div>

            {/* Más ancha que el resto de la página para que se lea todo sin scroll de costado */}
            <div className="card relative left-1/2 w-[min(calc(100vw-32px),1720px)] -translate-x-1/2 overflow-x-auto !p-0">
              <table className="table">
                <thead>
                  <tr>
                    <th>Cierre</th>
                    <th>Quién</th>
                    <th>Links</th>
                    <th className="num">Cobrado</th>
                    <th>Origen</th>
                    <th>Nos sigue desde</th>
                    <th>Primer DM</th>
                    <th>Cómo agendó</th>
                    <th>Setter</th>
                    <th>Primera y última pieza que comentó (o cómo llegó)</th>
                  </tr>
                </thead>
                <tbody>
                  {compradores.map((a) => {
                    const l = a.lead;
                    const t = leerTags(tagsDeLaVenta(l));
                    const piezas = piezasDelLead(l, bundle.piezas, bundle.angulos, dueños);
                    const pu = primeraYUltima(piezas, a.fecha_agendada ?? a.fecha_llamada);
                    const sigue = l?.seguidor_desde?.slice(0, 7) ?? t.seguidorDesde;
                    const setter = huboSetter(a);
                    const origen = origenSinUtm(a);
                    return (
                      <tr key={a.id} className="align-top">
                        <td className="whitespace-nowrap">{fechaCorta(a.fecha_llamada)}</td>
                        <td className="min-w-[180px]">
                          <div className="font-medium">{l?.nombre}</div>
                          {l?.instagram && <div className="text-[12px] text-text-muted">{l.instagram}</div>}
                          {l?.socio_nombre && <div className="mt-1 text-[12px] text-text-muted">Compró con {l.socio_nombre}</div>}
                        </td>
                        <td className="whitespace-nowrap text-[13px]">
                          <div className="flex flex-col gap-1">
                            {l?.manychat_url
                              ? <a className="text-[var(--accent)] hover:underline" href={l.manychat_url} target="_blank" rel="noopener noreferrer" title="Abrir la conversación en ManyChat">Chat ↗</a>
                              : <span className="text-text-disabled">Sin chat</span>}
                            {l?.socio_manychat_url && <a className="text-[var(--accent)] hover:underline" href={l.socio_manychat_url} target="_blank" rel="noopener noreferrer" title={`Conversación de ${l.socio_nombre ?? 'su socio/a'} en ManyChat`}>Chat socia ↗</a>}
                            {a.fathom_url
                              ? <a className="text-[var(--accent)] hover:underline" href={a.fathom_url} target="_blank" rel="noopener noreferrer" title="Ver la grabación de la llamada en Fathom">Llamada ↗</a>
                              : <span className="text-text-disabled">Sin llamada</span>}
                          </div>
                        </td>
                        <td className="num">{usd(a.cash_collected)}</td>
                        <td className="whitespace-nowrap">
                          <span className="flex items-center gap-2"><span className="dot shrink-0" style={{ background: COLOR_ORIGEN[origen] }} />{origen}</span>
                          {l?.primer_punto_contacto && !/^(social media|direct traffic)$/i.test(l.primer_punto_contacto) && <div className="max-w-[220px] whitespace-normal text-[12px] text-text-muted">{l.primer_punto_contacto}</div>}
                        </td>
                        <td className="whitespace-nowrap">
                          {sigue ? <>{mesCorto(sigue)}<div className="text-[12px] text-text-muted">{tiempoEntre(`${sigue}-15`, a.fecha_llamada) ?? '—'} antes</div></> : <span className="text-text-disabled">—</span>}
                        </td>
                        <td className="whitespace-nowrap">
                          {l?.manychat_desde ? <>{fechaCorta(l.manychat_desde)}<div className="text-[12px] text-text-muted">{tiempoEntre(l.manychat_desde, a.fecha_llamada) ?? '—'} antes</div></> : <span className="text-text-disabled">—</span>}
                        </td>
                        <td className="whitespace-nowrap">{comoAgendo(a)}</td>
                        <td>{setter === null ? <span className="text-text-disabled">—</span> : setter ? 'Sí' : 'No'}</td>
                        <td className="min-w-[420px] whitespace-normal">
                          <div className="flex flex-col gap-3">
                            {etapasDe(pu).length > 0 && <CaminoEtapas etapas={etapasDe(pu)} />}
                            {pu.primera && l?.fuente === 'Referido' && <div><span className="tag tag-yellow" title="Llegó recomendado por alguien: las piezas que comentó suman, pero no explican solas la venta">Vino referido: el reel no explica toda la venta</span></div>}
                            {pu.primera && <Pieza rotulo={pu.ultima ? 'Primera' : 'Única pieza'} p={pu.primera} />}
                            {pu.ultima && <Pieza rotulo="Última antes de agendar" p={pu.ultima} />}
                            {pu.medio.length > 0 && (
                              <div className="flex flex-col gap-1">
                                <div className="text-[11px] uppercase tracking-wide text-text-disabled">En el medio ({num(pu.medio.length)})</div>
                                <div className="flex flex-col gap-1 text-[13px]">
                                  {pu.medio.map((x) => (
                                    <div key={x.fecha + x.nombre} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                      {x.etapa && <span className={`tag ${TAG_ETAPA[x.etapa]}`}>{x.etapa}</span>}
                                      {x.url
                                        ? <a className="text-text hover:underline" href={x.url} target="_blank" rel="noopener noreferrer">{x.nombre} ↗</a>
                                        : <span className="text-text">{x.nombre}</span>}
                                      <span className="text-text-disabled">{fechaCorta(x.fecha)}</span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {pu.despues && <div className="text-[12px] text-text-disabled">Las comentó después de comprar.</div>}
                            {l?.recorrido && <div className="text-[13px] text-text-muted">{l.recorrido}</div>}
                            {!pu.primera && (
                              <div className="flex flex-col gap-1">
                                <div className="text-[11px] uppercase tracking-wide text-text-disabled">Sin reel comentado</div>
                                <div className="text-[13px] text-text">{contextoSinPieza(a, tagsDeLaVenta(l))}</div>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        ) : <Vacio texto="Sin ventas para este filtro." />}
      </Seccion>
      </div>

      {filasToques.length > 0 && (
        <Seccion eyebrow="Qué tocaron los que compraron" titulo={`${num(filasToques.length)} piezas y materiales en ${num(conTags)} ventas`} info={<><Def>Cada fila muestra en cuántas ventas del período aparece esa pieza.</Def><Def>Una venta puede pasar por varias piezas, así que el cobrado no se suma entre filas.</Def><Def>Sirve para ver qué contenido acompaña a las ventas, no cuál la cerró.</Def></>}>
          <div className="card overflow-x-auto !p-0">
            <table className="table">
              <thead>
                <tr>
                  <th>Pieza o material</th>
                  <th>Tipo</th>
                  <th className="num">Ventas</th>
                  <th className="num">Cobrado</th>
                  <th>Quiénes</th>
                </tr>
              </thead>
              <tbody>
                {filasToques.map((t) => (
                  <tr key={t.tipo + t.nombre}>
                    <td className="font-medium">{t.nombre}{t.fecha && <span className="ml-2 text-[12px] text-text-muted">{fechaCorta(t.fecha)}</span>}</td>
                    <td className="text-text-muted">{t.tipo}</td>
                    <td className="num">{num(t.ventas)}</td>
                    <td className="num">{usd(t.cash)}</td>
                    <td className="max-w-[420px] whitespace-normal text-text-muted">{t.quienes.join(', ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Seccion>
      )}

      <Seccion eyebrow="Proceso de venta · todo el historial" titulo="Cuánto tarda" info={<><Def t="Tiempos">son promedios: la suma de lo que tardó cada lead, dividido la cantidad de leads.</Def><Def t="Entre paréntesis">cuántas llamadas tienen ese dato.</Def><Def t="Primer DM">el día en que el contacto se creó en ManyChat. Solo se conoce en los leads con su conversación cargada.</Def><Def t="Fecha de agenda">viene de GoHighLevel.</Def></>}>
        <div className="card flex flex-col gap-7 !p-7">
          <div className="flex flex-wrap items-center gap-y-4">
            <Paso nombre="Primer DM" />
            <Paso nombre="Agenda" tramo={enPalabras(vel.dmAAgenda.promedio)} n={vel.dmAAgenda.n} />
            <Paso nombre="Llamada" tramo={enPalabras(vel.agendaALlamada.promedio)} n={vel.agendaALlamada.n} />
          </div>
          <div className="flex flex-wrap items-end gap-x-12 gap-y-5">
            <div>
              <div className="metric">{enPalabras(vel.dmACompra.promedio)}</div>
              <div className="text-[13px] text-text-disabled">del primer DM a la compra · promedio de {num(vel.dmACompra.n)} ventas</div>
            </div>
            <div className="flex flex-wrap gap-x-8 gap-y-3">
              {tramos.map((t) => (
                <div key={t.label}>
                  <div className="text-[20px] leading-none tabular-nums text-text [font-family:var(--font-polysans)]">{num(t.n)}</div>
                  <div className="mt-1 text-[12px] text-text-disabled">{t.label}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
        {velOrigen.length > 0 && (
          <div className="card overflow-x-auto !p-0">
            <table className="table">
              <thead>
                <tr>
                  <th>Origen</th>
                  <th className="num">Agendas</th>
                  <th className="num">Ventas</th>
                  <th className="num">Primer DM → agenda</th>
                  <th className="num">Agenda → llamada</th>
                  <th className="num">Primer DM → compra</th>
                </tr>
              </thead>
              <tbody>
                {velOrigen.map((o) => (
                  <tr key={o.origen}>
                    <td><span className="flex items-center gap-2"><span className="dot shrink-0" style={{ background: COLOR_ORIGEN[o.origen] }} />{o.origen}</span></td>
                    <td className="num">{num(o.agendas)}</td>
                    <td className="num">{num(o.ventas)}</td>
                    <td className="num">{enPalabras(o.v.dmAAgenda.promedio)}{o.v.dmAAgenda.n > 0 && <span className="ml-1 text-[12px] text-text-disabled">({o.v.dmAAgenda.n})</span>}</td>
                    <td className="num">{enPalabras(o.v.agendaALlamada.promedio)}{o.v.agendaALlamada.n > 0 && <span className="ml-1 text-[12px] text-text-disabled">({o.v.agendaALlamada.n})</span>}</td>
                    <td className="num">{enPalabras(o.v.dmACompra.promedio)}{o.v.dmACompra.n > 0 && <span className="ml-1 text-[12px] text-text-disabled">({o.v.dmACompra.n})</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Seccion>

      <Seccion eyebrow="Perfil · todo el historial" titulo="Qué perfil compra" info={<><Def t="Llamadas">solo las que se presentaron.</Def><Def t="Cierre">de cada 100 llamadas presentadas, cuántas terminaron en venta. Aparece con 3 llamadas o más.</Def><Def t="Ticket">lo que pagó en promedio cada comprador de ese perfil.</Def><Def t="De dónde sale">de las respuestas del formulario de agenda y del teléfono del lead.</Def></>}>
        <div className="grid gap-5 md:grid-cols-2 min-[1500px]:grid-cols-3">
          <TablaPerfil titulo="Cuánto comisiona por mes (USD)" filas={perfilComisiones} />
          <TablaPerfil titulo="¿Es closer?" filas={perfilCloser} />
          <TablaPerfil titulo="País" filas={perfilPais} />
        </div>
      </Seccion>

      <ChartCard titulo="Cómo agendaron" sub="Todas las agendas del período: por setting o por el link en bio" icono={Iconos.tendencia} color="blue" info={<><Def t="Setting">agendó con el calendario que le pasó el setter por Instagram. Ese link no lleva UTM.</Def><Def t="Link en bio">agendó por su cuenta desde el link del perfil. Ese link lleva UTM de Instagram.</Def></>}>
        <TablaUtm datos={utms} />
      </ChartCard>
    </>
  );
}
