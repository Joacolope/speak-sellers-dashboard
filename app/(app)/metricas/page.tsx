import { OBJETIVOS } from '@/lib/cliente';
import { Suspense } from 'react';
import Filtros from '@/components/Filtros';
import { Def, DemoBanner, Seccion, Semaforo } from '@/components/ui';
import { getBundle } from '@/lib/data';
import { leerFiltros, type SearchParams } from '@/lib/filtros';
import { agendasDelMes, mesesDisponibles, metricasMes } from '@/lib/metrics';
import { FUNNELS, funnelDeLead } from '@/lib/types';
import { colorRespuesta, formatoEspera, resumenRespuesta } from '@/lib/respuesta';
import { mesCorto, num, pct, usd } from '@/lib/format';

export const dynamic = 'force-dynamic';

export default async function Metricas({ searchParams }: { searchParams: SearchParams }) {
  const bundle = await getBundle();
  const f = leerFiltros(searchParams);
  const meses = mesesDisponibles(bundle, f.mes);
  const filas = meses.map((mes) => {
    const ag = agendasDelMes(bundle, { ...f, mes, dia: null });
    // Agendas separadas por funnel: mezclar webinar con orgánico sesga la tasa de agenda
    const porFunnel = Object.fromEntries(FUNNELS.map((fu) => [fu, ag.filter((a) => funnelDeLead(a.lead?.funnel, a.lead?.fuente) === fu).length]));
    const resp = resumenRespuesta(bundle.setter.filter((s) => s.fecha.startsWith(mes)));
    return { mes, m: metricasMes(bundle, { ...f, mes }), aj: bundle.ajustes.find((a) => a.mes.startsWith(mes)), porFunnel, resp };
  });

  return (
    <>
      {bundle.demo && <DemoBanner />}
      <div className="flex flex-col gap-6">
        <div>
          <div className="eyebrow">Métricas de Venta</div>
          <h1 className="h1 mt-2">Mes a mes</h1>
        </div>
        <Suspense>
          <Filtros filtros={f} meses={meses} />
        </Suspense>
      </div>

      <Seccion eyebrow="Métricas Ventas" titulo="Setter · Closer · Conversión" info={<><Def t="Conversaciones">charlas con ida y vuelta. Incluye a quienes escribieron (orgánicas y pagadas) y los mensajes en frío que tuvieron respuesta.</Def><Def t="Facturación">lo cobrado en el mes. Son las ventas nuevas (front end) más las cuotas de ventas anteriores (back end), menos los reembolsos. Lo que falta cobrar no cuenta hasta que entra; se ve en Cobranzas.</Def><Def t="Cash Collected">lo que queda de la facturación después de restar anuncios, software y comisiones de closers, setters y plataformas de pago. Esos gastos se cargan en Costos. Un asterisco (*) marca los meses sin software cargado.</Def><Def t="Venta">cuando el lead compró. Una reserva no cuenta como venta, pero su plata sí cuenta como cobrada.</Def><Def t="% cierre total">ventas dividido agendas.</Def><Def t="% cierre s/ no-show">ventas dividido agendas, sin contar los no-show.</Def><Def t="% cierre / presentadas">ventas dividido llamadas presentadas.</Def><Def t="Colores">verde cuando la asistencia llega a {pct(OBJETIVOS.asistencia)} y el cierre a {pct(OBJETIVOS.cierre)}.</Def><Def t="% Agenda inbound">agendas de gente que escribió, dividido las conversaciones de gente que escribió.</Def><Def t="% Agenda outbound">agendas que salieron de mensajes en frío, dividido las respuestas a esos mensajes.</Def></>}>
        <div className="card overflow-x-auto !p-0">
          <table className="table">
            <thead>
              <tr className="group-head">
                <th></th>
                <th colSpan={8}>Setter</th>
                <th colSpan={13 + FUNNELS.length}>Closer</th>
                <th colSpan={4}>Costos</th>
                <th colSpan={4}>Conversión</th>
              </tr>
              <tr>
                <th>Mes</th>
                <th className="num" title="Inbound orgánico">Conv. orgánicas</th>
                <th className="num" title="Inbound desde anuncios">Conv. pagadas</th>
                <th className="num" title="Mensajes en frío o de seguimiento que tuvieron respuesta">Conv. outbound</th>
                <th className="num" title="Inbound + outbound con ida y vuelta">Conversaciones</th>
                <th className="num">Seguimientos</th>
                <th className="num">Links</th>
                <th className="num" title="Tiempo típico de respuesta en los DMs de Instagram">Tiempo resp.</th>
                <th className="num">Agendas totales</th>
                {FUNNELS.map((fu) => <th key={fu} className="num">Agendas {fu.toLowerCase()}</th>)}
                <th className="num">Llamadas presentadas</th>
                <th className="num">% Asistencia</th>
                <th className="num">No show</th>
                <th className="num">% No show</th>
                <th className="num" title="Reservas (seña): no cuentan como venta">Reservas</th>
                <th className="num">Ventas</th>
                <th className="num" title="Ventas / agendas">% cierre total</th>
                <th className="num" title="Ventas / (agendas − no-shows)">% cierre s/ no-show</th>
                <th className="num" title="Ventas / llamadas presentadas">% cierre / presentadas</th>
                <th className="num" title="Lo que queda: Facturación − ads − software − comisiones de closers − comisiones de setters − comisiones de plataformas">Cash Collected</th>
                <th className="num" title="Lo que se cobró en el mes: front end + back end − reembolsos">Facturación</th>
                <th className="num" title="Cash de ventas cerradas en el mes">Front end</th>
                <th className="num" title="Cash de cuotas de ventas de meses anteriores">Back end</th>
                <th className="num">Inversión ads</th>
                <th className="num">Software</th>
                <th className="num">Comisiones</th>
                <th className="num" title="Lo que cobran Stripe, Wise, etc.">Plataformas</th>
                <th className="num" title="Agendas totales / conversaciones totales">% Agenda total</th>
                <th className="num" title="Agendas de leads que escribieron / conversaciones inbound (orgánicas + pagadas)">% Agenda inbound</th>
                <th className="num" title="Agendas de mensajes en frío / respuestas outbound">% Agenda outbound</th>
                <th className="num">% Agenda / Link</th>
              </tr>
            </thead>
            <tbody>
              {filas.map(({ mes, m, aj, porFunnel, resp }) => (
                <tr key={mes} className={mes === f.mes ? 'bg-surface-2' : ''}>
                  <td className="font-medium">{mesCorto(mes)}</td>
                  <td className="num">{num(m.conv_organicas)}</td>
                  <td className="num">{num(m.conv_pagadas)}</td>
                  <td className="num">{num(m.conv_outbound)}</td>
                  <td className="num font-medium">{num(m.conversaciones)}</td>
                  <td className="num">{num(m.seguimientos)}</td>
                  <td className="num">{num(m.links_enviados)}</td>
                  <td className={`num ${colorRespuesta(resp.medianaPeriodo)}`}>{formatoEspera(resp.medianaPeriodo)}</td>
                  <td className="num font-medium">{num(m.agendas)}</td>
                  {FUNNELS.map((fu) => <td key={fu} className="num">{num(porFunnel[fu])}</td>)}
                  <td className="num">{num(m.asistencias)}</td>
                  <td className="num"><Semaforo valor={m.pct_asistencia} objetivo={aj?.objetivo_asistencia ?? OBJETIVOS.asistencia} /></td>
                  <td className="num">{num(m.no_show)}</td>
                  <td className="num"><Semaforo valor={m.pct_no_show} objetivo={1 - (aj?.objetivo_asistencia ?? OBJETIVOS.asistencia)} invertir /></td>
                  <td className="num">{num(m.reservas)}</td>
                  <td className="num">{num(m.ventas)}</td>
                  <td className="num">{pct(m.pct_cierre_total)}</td>
                  <td className="num"><Semaforo valor={m.pct_cierre_sin_noshow} objetivo={aj?.objetivo_cierre_oferta ?? OBJETIVOS.cierre} /></td>
                  <td className="num"><Semaforo valor={m.pct_cierre_asistencia} objetivo={aj?.objetivo_cierre_oferta ?? OBJETIVOS.cierre} /></td>
                  <td className="num" title={m.costo_software === null ? 'Falta costo de software' : undefined}>{usd(m.cash_collected)}{m.costo_software === null && <span className="text-text-disabled">*</span>}</td>
                  <td className="num">{usd(m.revenue)}</td>
                  <td className="num">{usd(m.new_cash)}</td>
                  <td className="num">{usd(m.old_cash)}</td>
                  <td className="num">{usd(m.inversion_ads)}</td>
                  <td className="num">{m.costo_software === null ? '—' : usd(m.costo_software)}</td>
                  <td className="num">{m.comisiones === null ? '—' : usd(m.comisiones)}</td>
                  <td className="num">{m.comisiones_plataformas === null ? '—' : usd(m.comisiones_plataformas)}</td>
                  <td className="num">{pct(m.pct_agenda_conversacion)}</td>
                  <td className="num" title={`${num(m.agendas_inbound)} agendas / ${num(m.conv_inbound)} conv.`}>{pct(m.pct_agenda_inbound)}</td>
                  <td className="num" title={`${num(m.agendas_outbound)} agendas / ${num(m.conv_outbound)} conv.`}>{pct(m.pct_agenda_outbound)}</td>
                  <td className="num">{pct(m.pct_agenda_link)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Seccion>
    </>
  );
}
