import type { RawBundle } from './types';
import { funnelDeLead } from './types';
import { cuotasPorCobrar, totalCuotas } from './cuotas';
import type { ProgresoMeta } from './metas';
import { num, pct, sumarDias, usd } from './format';
import { OBJETIVO_RESPUESTA_MIN, formatoEspera } from './respuesta';

export interface Alerta {
  nivel: 'red' | 'yellow' | 'blue';
  texto: string;
  href?: string;
}

const nombres = (arr: string[], max = 3) => (arr.length > max ? `${arr.slice(0, max).join(', ')} y ${arr.length - max} más` : arr.join(', '));

/** Lo que conviene mirar hoy. Rojo = plata en riesgo, amarillo = revisar, azul = falta un dato. */
export function alertas(b: RawBundle, hoy: string, metas: ProgresoMeta[] = []): Alerta[] {
  const out: Alerta[] = [];
  const ayer = sumarDias(hoy, -1);
  const dia = (iso: string) => iso.slice(0, 10);

  // Cuotas vencidas
  const { vencidas, semana, sinFecha } = cuotasPorCobrar(b, hoy);
  if (vencidas.length)
    out.push({ nivel: 'red', texto: `${vencidas.length === 1 ? '1 pago vencido' : `${vencidas.length} pagos vencidos`} (cuotas y reservas sin completar) por ${usd(totalCuotas(vencidas))}: ${nombres(vencidas.map((c) => c.nombre))}`, href: '/cobranzas' });

  // Vencen esta semana y nadie los contactó en los últimos 7 días
  const sinAviso = semana.filter((c) => c.dias_sin_contacto === null || c.dias_sin_contacto > 7);
  if (sinAviso.length)
    out.push({ nivel: 'yellow', texto: `${sinAviso.length === 1 ? 'Vence 1 pago' : `Vencen ${sinAviso.length} pagos`} esta semana por ${usd(totalCuotas(sinAviso))} y todavía no se ${sinAviso.length === 1 ? 'lo' : 'los'} contactó: ${nombres(sinAviso.map((c) => c.nombre))}`, href: '/cobranzas' });
  // Deben plata y no tienen fecha de pago acordada
  if (sinFecha.length)
    out.push({ nivel: 'yellow', texto: `${sinFecha.length === 1 ? '1 cliente debe' : `${sinFecha.length} clientes deben`} ${usd(totalCuotas(sinFecha))} sin fecha de pago acordada: ${nombres(sinFecha.map((c) => c.nombre))}`, href: '/cobranzas' });

  // Metas que a este ritmo no llegan
  const lejos = metas.filter((m) => m.estado === 'red' && m.meta !== null && m.proyeccion !== null);
  if (lejos.length) {
    const v = (m: ProgresoMeta, x: number) => (m.esUsd ? usd(x) : num(x));
    out.push({
      nivel: 'red',
      texto: `A este ritmo no se llega a la meta: ${lejos.map((m) => `${m.label} ${v(m, m.proyeccion!)} de ${v(m, m.meta!)} (${pct(m.avance)})`).join(' · ')}`,
      href: '/#metas',
    });
  }

  // No-shows de ayer
  const noShows = b.agendas.filter((a) => dia(a.fecha_llamada) === ayer && a.asistio === 'No show');
  if (noShows.length)
    out.push({ nivel: 'yellow', texto: `${noShows.length === 1 ? '1 no-show' : `${noShows.length} no-shows`} ayer: ${nombres(noShows.map((a) => a.lead?.nombre ?? 'Sin nombre'))}. Reagendar.`, href: '/closers' });

  // Llamadas pasadas sin resultado cargado (últimos 14 días)
  // Se saltean los duplicados: GHL a veces trae el lead con otro nombre ("gustavo") y la misma llamada
  // ya está cargada con el nombre completo ("Gustavo Fernando Acosta") y su resultado.
  const norm = (s?: string | null) => (s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
  const esDuplicada = (a: RawBundle['agendas'][number]) => {
    const n = norm(a.lead?.nombre);
    if (!n) return false;
    const t = Date.parse(a.fecha_llamada);
    return b.agendas.some((o) => {
      if (o.id === a.id || o.asistio === 'Pendiente' || Math.abs(Date.parse(o.fecha_llamada) - t) > 3 * 3600000) return false;
      const m = norm(o.lead?.nombre);
      return !!m && (m.startsWith(`${n} `) || n.startsWith(`${m} `) || m === n);
    });
  };
  const sinMarcar = b.agendas
    .filter((a) => dia(a.fecha_llamada) < hoy && dia(a.fecha_llamada) >= sumarDias(hoy, -14) && a.asistio === 'Pendiente' && !esDuplicada(a))
    .sort((x, y) => x.fecha_llamada.localeCompare(y.fecha_llamada));
  if (sinMarcar.length) {
    // El link abre el mes de la más vieja (Closers muestra un mes a la vez)
    const mes = dia(sinMarcar[0].fecha_llamada).slice(0, 7);
    const quienes = nombres(sinMarcar.map((a) => `${a.lead?.nombre ?? 'Sin nombre'} (${Number(dia(a.fecha_llamada).slice(8, 10))}/${Number(dia(a.fecha_llamada).slice(5, 7))})`));
    out.push({ nivel: 'yellow', texto: `${sinMarcar.length === 1 ? '1 llamada pasada' : `${sinMarcar.length} llamadas pasadas`} sin marcar si asistió: ${quienes}`, href: `/closers?mes=${mes}&todo=1` });
  }

  // Costo por resultado de anuncios: últimos 7 días vs. los 7 anteriores
  const ventanas = [
    { campana: 'follow_me' as const, nombre: 'Follow Me Ads', resultado: 'seguidor', de: (a: RawBundle['ads'][number]) => a.seguidores },
    { campana: 'webinar' as const, nombre: 'Webinar', resultado: 'registro', de: (a: RawBundle['ads'][number]) => a.registros },
  ];
  for (const w of ventanas) {
    const costo = (desde: string, hasta: string) => {
      const ads = b.ads.filter((a) => a.campana === w.campana && a.fecha >= desde && a.fecha <= hasta);
      const res = ads.reduce((s, a) => s + (w.de(a) ?? 0), 0);
      const inv = ads.reduce((s, a) => s + a.inversion, 0);
      return res > 0 && ads.length >= 3 ? inv / res : null;
    };
    const ahora = costo(sumarDias(hoy, -7), ayer);
    const antes = costo(sumarDias(hoy, -14), sumarDias(hoy, -8));
    if (ahora !== null && antes !== null && ahora >= antes * 1.3)
      out.push({ nivel: 'yellow', texto: `Costo por ${w.resultado} de ${w.nombre} subió ${pct(ahora / antes - 1)} esta semana (${usd(ahora, 2)} vs. ${usd(antes, 2)})`, href: '/anuncios' });
  }

  // Velocidad de respuesta del setter (ayer)
  const sAyer = b.setter.find((s) => s.fecha === ayer);
  if (sAyer?.tr_mediana_min != null && sAyer.tr_mediana_min > OBJETIVO_RESPUESTA_MIN)
    out.push({ nivel: sAyer.tr_mediana_min > OBJETIVO_RESPUESTA_MIN * 2 ? 'red' : 'yellow', texto: `Tiempo de respuesta en DMs ayer: ${formatoEspera(sAyer.tr_mediana_min)} (objetivo ${OBJETIVO_RESPUESTA_MIN} min)`, href: '/setter' });
  if (sAyer?.sin_respuesta)
    out.push({ nivel: 'yellow', texto: `${sAyer.sin_respuesta === 1 ? '1 mensaje' : `${sAyer.sin_respuesta} mensajes`} de ayer ${sAyer.sin_respuesta === 1 ? 'quedó' : 'quedaron'} sin responder en Instagram`, href: '/setter' });

  // Cierres nuevos (últimos 30 días) sin todo lo que hace falta para la trazabilidad inversa
  // Hasta 3 van uno por uno; si son más, un solo aviso que cuenta qué falta (el detalle completo está en Cargar)
  const traza = faltaTrazabilidad(b, hoy);
  const fechaCorta = (iso: string) => `${Number(dia(iso).slice(8, 10))}/${Number(dia(iso).slice(5, 7))}`;
  if (traza.length <= 3)
    for (const t of traza) out.push({ nivel: 'blue', texto: `Cierre de ${t.nombre} (${fechaCorta(t.fecha)}): falta ${t.faltan.join(', ')}`, href: '/cargar#trazabilidad' });
  else {
    const cuenta = (que: string) => traza.filter((t) => t.faltan.includes(que)).length;
    const partes = [
      ['la grabación de Fathom', 'sin Fathom'], ['la plataforma del pago', 'sin plataforma del pago'],
      ['el link del chat de ManyChat', 'sin chat de ManyChat'], ['el primer punto de contacto', 'sin origen'],
    ].map(([k, txt]) => [cuenta(k), txt] as const).filter(([n]) => n > 0).map(([n, txt]) => `${n} ${txt}`);
    out.push({ nivel: 'blue', texto: `${traza.length} cierres de los últimos 30 días con trazabilidad incompleta: ${partes.join(', ')}. En Cargar → Trazabilidad está el detalle de cada uno.`, href: '/cargar#trazabilidad' });
  }

  // Datos que faltan
  // Una fila que solo tiene datos automáticos (ManyChat, tiempos de respuesta) no cuenta como reporte del setter
  const cargoSetter = (s: RawBundle['setter'][number]) => [s.conv_organicas, s.conv_pagadas, s.conv_frio, s.frio_wa, s.seguimientos, s.links_enviados, s.agendas].some((v) => v != null) || Boolean(s.notas);
  if (b.setter.length && !b.setter.some((s) => s.fecha === ayer && cargoSetter(s)))
    out.push({ nivel: 'blue', texto: 'Falta cargar el setter de ayer', href: '/setter' });

  return out;
}

export interface FaltaTrazabilidad { agendaId: string; nombre: string; fecha: string; faltan: string[] }

/**
 * Ventas y reservas de los últimos 30 días a las que les falta algo para saber de dónde salieron:
 * la grabación de la llamada (Fathom), el chat de ManyChat (no se pide en webinar ni outbound, que no pasan por el DM),
 * el primer punto de contacto y la plataforma de cada pago.
 */
/** La plataforma del pago se pide solo en las ventas desde esta fecha (las anteriores se descartaron). */
const PLATAFORMA_DESDE = '2026-12-08';

export function faltaTrazabilidad(b: RawBundle, hoy: string): FaltaTrazabilidad[] {
  const desde = sumarDias(hoy, -30);
  return b.agendas
    .filter((a) => (a.compro === 'Si' || a.compro === 'Reserva') && a.fecha_llamada.slice(0, 10) >= desde && a.fecha_llamada.slice(0, 10) <= hoy)
    .sort((x, y) => y.fecha_llamada.localeCompare(x.fecha_llamada))
    .map((a) => {
      const l = a.lead;
      const funnel = funnelDeLead(l?.funnel, l?.fuente);
      const faltan: string[] = [];
      if (!a.fathom_url) faltan.push('la grabación de Fathom');
      // Referidos o ventas sin setter pueden no tener chat de ManyChat: ahí no se pide
           if (!l?.manychat_url && funnel !== 'Webinar' && l?.canal !== 'Outbound' && l?.fuente !== 'Referido' && l?.intervino_setter !== false) faltan.push('el link del chat de ManyChat');
      if (!l?.primer_punto_contacto?.trim()) faltan.push('el primer punto de contacto');
      if (a.fecha_llamada.slice(0, 10) >= PLATAFORMA_DESDE && b.cobranzas.some((c) => c.agenda_id === a.id && !c.es_reembolso && !c.plataforma)) faltan.push('la plataforma del pago');
      return { agendaId: a.id, nombre: l?.nombre ?? 'Sin nombre', fecha: a.fecha_llamada, faltan };
    })
    .filter((t) => t.faltan.length > 0);
}
