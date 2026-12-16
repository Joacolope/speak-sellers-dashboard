import { CLIENTE } from './cliente';
export type Source = 'ghl' | 'meta' | 'ig' | 'manual' | 'agente' | 'migracion';
/** Closer: el id corto de cliente.json (ej.: 'Marcos'). Los válidos están en CLOSERS. */
export type Closer = string;
export type Fuente = 'Instagram' | 'WhatsApp' | 'Webinar' | 'YouTube' | 'Referido' | 'Otro';
export type Asistio = 'Asistió' | 'No show' | 'Canceló' | 'Pendiente';
export type Compro = 'Si' | 'No' | 'Reserva';
export type MetodoPago = 'PIF' | 'Cuotas' | 'Reserva';
/** Por dónde entró la plata */
export type PlataformaPago = 'Stripe' | 'Wise' | 'Cripto' | 'Efectivo' | 'Mercado Pago' | 'DólarApp' | 'Hotmart' | 'Relay' | 'Payoneer' | 'Prex' | 'Ualá' | 'Otro';
export const PLATAFORMAS: PlataformaPago[] = ['Stripe', 'Wise', 'Cripto', 'Efectivo', 'Mercado Pago', 'DólarApp', 'Hotmart', 'Relay', 'Payoneer', 'Prex', 'Ualá', 'Otro'];

export const CLOSERS: Closer[] = CLIENTE.closers.map((c) => c.id);
/** Quién toma llamadas hoy. Los inactivos conservan su historial pero no se les asignan agendas nuevas. */
export const CLOSER_ACTIVO: Record<Closer, boolean> = Object.fromEntries(CLIENTE.closers.map((c) => [c.id, c.activo !== false]));
export const CLOSERS_ACTIVOS: Closer[] = CLOSERS.filter((c) => CLOSER_ACTIVO[c]);
/** Nombre completo para mostrar */
export const NOMBRE_CLOSER: Record<Closer, string> = Object.fromEntries(CLIENTE.closers.map((c) => [c.id, c.nombre]));
/** A quién se le asigna una agenda cuando GHL no dice de quién es: el primero de la lista. */
export const CLOSER_POR_DEFECTO: Closer = CLOSERS[0];

/** Funnel de origen del lead. Orgánico incluye Follow Me Ads (anuncios que llevan al perfil).
    Valores viejos ('Follow Me Ads', 'Lead magnet') o sin clasificar cuentan como Orgánico. */
export type Funnel = 'Orgánico' | 'Webinar' | 'YouTube';
export const FUNNELS: Funnel[] = ['Orgánico', 'Webinar', 'YouTube'];
/** Funnel efectivo: el cargado; si no hay, se deduce de la fuente (YouTube / Webinar); si no, Orgánico. */
export const funnelDeLead = (f: string | null | undefined, fuente?: string | null): Funnel =>
  f === 'Webinar' || f === 'YouTube' ? f : !f && (fuente === 'YouTube' || fuente === 'Webinar') ? fuente : 'Orgánico';
export const FUENTES: Fuente[] = ['Instagram', 'WhatsApp', 'Webinar', 'YouTube', 'Referido', 'Otro'];

export interface Lead {
  id: string;
  ghl_contact_id?: string | null;
  nombre: string;
  email?: string | null;
  telefono?: string | null;
  pais?: string | null;
  instagram?: string | null;
  fuente?: Fuente | null;
  /** Funnel por el que entró. null = sin clasificar */
  funnel?: Funnel | null;
  /** Inbound: el lead escribió primero. Outbound: salió de un mensaje en frío. */
  canal?: 'Inbound' | 'Outbound' | null;
  /** UTMs del link por el que agendó (vienen de la atribución de GoHighLevel) */
  utm_source?: string | null;
  utm_medium?: string | null;
  utm_campaign?: string | null;
  utm_content?: string | null;
  utm_term?: string | null;
  tags?: string[] | null;
  cualificacion_economica?: number | null;
  /** Respuestas del formulario de agenda (vienen de GoHighLevel) */
  closer_en_actividad?: string | null;
  rango_comisiones?: string | null;
  nicho?: string | null;
  dato_previo?: string | null;
  primer_punto_contacto?: string | null;
  ultimo_punto_contacto?: string | null;
  etapa_pipeline?: string | null;
  /** Link a la conversación de ManyChat (el DM donde se hizo el setting) */
  manychat_url?: string | null;
  /** Desde cuándo nos sigue (aprox.: se muestra por mes) */
  seguidor_desde?: string | null;
  /** Cómo llegó a la agenda: Setting, Link en bio, Directo con el closer… null = se deduce del UTM */
  como_agendo?: string | null;
  intervino_setter?: boolean | null;
  /** El camino de la venta en una línea (de dónde salió → qué lo movió → cómo agendó) */
  recorrido?: string | null;
  /** Etiquetas del contacto en ManyChat (las trae el sync) */
  manychat_tags?: string[] | null;
  /** Socio/a que compró junto con el lead: nombre, chat de ManyChat y sus etiquetas (cuentan para la atribución) */
  socio_nombre?: string | null;
  socio_manychat_url?: string | null;
  socio_email?: string | null;
  socio_manychat_tags?: string[] | null;
  /** Etiquetas de ManyChat de después de la compra: no cuentan para atribuir la venta. */
  tags_post_compra?: string[] | null;
  /** Primer contacto con la cuenta por DM (alta en ManyChat) */
  manychat_desde?: string | null;
  /** Alta del contacto en GoHighLevel (registro al webinar, formulario o primera agenda) */
  ghl_desde?: string | null;
  manychat_ultima?: string | null;
  source: Source;
  notas?: string | null;
}

export interface Agenda {
  id: string;
  ghl_event_id?: string | null;
  lead_id: string;
  closer: Closer;
  fecha_llamada: string; // ISO
  fecha_agendada?: string | null;
  estado_ghl?: string | null;
  confirmada_whatsapp?: boolean | null;
  asistio: Asistio;
  oferta_hecha?: boolean | null;
  compro?: Compro | null;
  producto?: string | null;
  cash_collected?: number | null;
  revenue?: number | null;
  metodo_pago?: MetodoPago | null;
  reprogramada_desde?: string | null;
  source: Source;
  notas?: string | null;
  /** Link a la grabación de la llamada (Fathom) */
  fathom_url?: string | null;
  /**
   * Nueva (front end), o Renovación / Upsell de un cliente que ya había comprado (back end).
   * En el bundle ya viene resuelto: si no se cargó a mano, se deduce (ver resolverTipoVenta).
   */
  tipo_venta?: TipoVenta | null;
  lead?: Lead;
}

export type TipoVenta = 'Nueva' | 'Renovación' | 'Upsell';
export const TIPOS_VENTA: TipoVenta[] = ['Nueva', 'Renovación', 'Upsell'];

export interface Cobranza {
  id: string;
  agenda_id: string;
  fecha_cobro: string; // YYYY-MM-DD
  monto_cobrado: number;
  pendiente?: number | null;
  cuotas_restantes?: number | null;
  proximo_vencimiento?: string | null;
  closer: Closer;
  es_reembolso: boolean;
  plataforma?: PlataformaPago | null;
  /** Comisión del setter por este pago (USD), si intervino */
  comision_setter?: number | null;
  /** Seguimiento del saldo: quién lo sigue (si falta, el closer) y cuándo se lo contactó por última vez */
  responsable?: string | null;
  ultimo_contacto?: string | null;
  /** Plan de pagos de lo que falta (fecha y monto de cada cuota). Sin plan, todo el saldo vence en proximo_vencimiento. */
  plan_pagos?: { fecha: string; monto: number }[] | null;
  source: Source;
  notas?: string | null;
}

/** Mensajes de Instagram de un período (semana o rango), copiados de Meta Business Suite. */
export interface RespuestaSemanal {
  semana: string; // YYYY-MM-DD: inicio del período
  hasta?: string | null; // fin del período (si falta, semana + 6)
  contactos?: number | null; // contactos totales
  contactos_nuevos?: number | null;
  conv_organicas?: number | null;
  conv_pagadas?: number | null;
  tr_promedio_min: number | null; // promedio 24/7
  tr_horario_min?: number | null; // en horario de atención
  pct_respuesta?: number | null; // 0–1
  conversaciones?: number | null; // conversaciones nuevas
  notas?: string | null;
  source?: Source;
}

export interface SetterDiario {
  fecha: string;
  conv_organicas?: number | null;
  conv_pagadas?: number | null;
  bienvenidas?: number | null;
  conv_frio?: number | null;
  mensajes_seguimiento?: number | null;
  respuestas?: number | null;
  /** Outbound por WhatsApp (los tres de arriba son Instagram) */
  frio_wa?: number | null;
  seguimiento_wa?: number | null;
  respuestas_wa?: number | null;
  /** Velocidad de respuesta en DMs de Instagram (automática) */
  tr_mediana_min?: number | null;
  tr_promedio_min?: number | null;
  pct_rapidas?: number | null;
  sin_respuesta?: number | null;
  conv_api?: number | null;
  /** Conversaciones nuevas del día contadas por el webhook de ManyChat */
  conv_manychat?: number | null;
  /** Personas distintas que escribieron ese día según ManyChat (nuevas o no) */
  chats_manychat?: number | null;
  notas?: string | null;
  respuestas_lentas?: { usuario: string; llego: string; espera_min: number | null }[] | null;
  seguimientos?: number | null;
  links_enviados?: number | null;
  agendas?: number | null;
  source: Source;
}

export interface AdsDiario {
  fecha: string;
  campana: 'follow_me' | 'webinar';
  inversion: number;
  impresiones?: number | null;
  alcance?: number | null;
  frecuencia?: number | null;
  cpm?: number | null;
  ctr?: number | null;
  visitas_perfil?: number | null;
  seguidores?: number | null;
  conversaciones?: number | null;
  /** Solo campañas de webinar: registros que reporta Meta. */
  registros?: number | null;
  /** Comentarios en los anuncios (Follow Me Ads) */
  comentarios?: number | null;
  bitacora?: string | null;
  source: Source;
}

export interface CampanaMeta {
  id: string;
  nombre: string;
  estado: string; // ACTIVE, PAUSED, ...
  objetivo?: string | null;
  tipo: 'follow_me' | 'webinar' | 'otra';
  presupuesto_diario?: number | null;
  presupuesto_total?: number | null;
  inicio?: string | null;
  fin?: string | null;
  inversion_7d?: number | null;
  resultados_7d?: number | null;
  inversion_mes?: number | null;
  resultados_mes?: number | null;
  resultado?: string | null;
  updated_at?: string | null;
  source: Source;
}

export interface OrganicoDiario {
  fecha: string;
  tipo_historia?: 'CTA a LM' | 'CTA de Venta' | 'Nutrición' | 'Q&A' | 'Personal' | null;
  views_primera?: number | null;
  views_ultima?: number | null;
  cantidad_historias?: number | null;
  respuestas?: number | null;
  respuestas_encuesta?: number | null;
  formato_reel?: 'Reel' | 'Carrusel' | 'Imagen' | null;
  tipo_cta?: string | null;
  comentarios_48h?: number | null;
  /** Seguidores nuevos de la cuenta ese día (orgánico + pauta) */
  seguidores_nuevos?: number | null;
  notas?: string | null;
  source: Source;
}

export interface OrganicoPieza {
  ig_media_id: string;
  fecha: string;
  tipo: 'reel' | 'historia';
  titulo: string;
  views?: number | null;
  alcance?: number | null;
  comentarios?: number | null;
  respuestas?: number | null;
  guardados?: number | null;
  compartidos?: number | null;
  /** Cuentas que empezaron a seguir desde esta pieza */
  seguidores?: number | null;
  visitas_perfil?: number | null;
  promocionado: boolean;
  url?: string | null;
  a_confirmar?: boolean;
  /** Descripción de la publicación en Instagram */
  caption?: string | null;
  /** Etapa del embudo cargada a mano (si falta, se deduce del ángulo) */
  etapa?: Etapa | null;
}

export interface AjusteMensual {
  mes: string; // YYYY-MM-01
  costo_software?: number | null;
  objetivo_asistencia?: number | null; // 0.6
  objetivo_cierre_oferta?: number | null; // 0.3
  meta_revenue?: number | null;
  meta_cash?: number | null;
  meta_ventas?: number | null;
  meta_agendas?: number | null;
  notas?: string | null;
}

export type FrecuenciaCosto = 'Mensual' | 'Anual' | 'Único';
export const CATEGORIAS_COSTO = ['CRM y ventas', 'Mensajería', 'Contenido', 'Editores', 'IA', 'Infraestructura', 'Pagos', 'Equipo', 'Otro'] as const;
export type CategoriaCosto = (typeof CATEGORIAS_COSTO)[number];

/** Un costo fijo del negocio (software, herramienta, servicio).
    Se cuenta desde fecha_alta hasta fecha_baja (incluida). Anual = monto / 12 por mes.
    Único = se cuenta entero en el mes de fecha_alta. */
export interface Costo {
  id: string;
  nombre: string;
  categoria: CategoriaCosto;
  frecuencia: FrecuenciaCosto;
  monto: number; // USD tal cual se cobra
  fecha_alta: string; // YYYY-MM-DD
  fecha_baja?: string | null;
  notas?: string | null;
  source: Source;
}

/** % de comisión de un closer sobre lo cobrado. Vigente desde fecha_alta hasta fecha_baja.
    Un cambio de % cierra la fila vieja y abre una nueva (los meses pasados no cambian). */
export interface Comision {
  id: string;
  closer: Closer;
  porcentaje: number; // 0–100
  fecha_alta: string; // YYYY-MM-DD
  fecha_baja?: string | null;
  notas?: string | null;
  source: Source;
}

/** Comisión que cobra una plataforma de pago: % sobre cada cobro + fijo por cobro (USD). Con historial. */
export interface ComisionPlataforma {
  id: string;
  plataforma: PlataformaPago;
  porcentaje: number; // 0–100
  fijo: number; // USD por cobro
  fecha_alta: string;
  fecha_baja?: string | null;
  source: Source;
}

/** Un webinar: registrados y asistentes (se cargan a mano o por Claude). */
export interface Webinar {
  id: string;
  fecha: string; // YYYY-MM-DD
  nombre?: string | null;
  registrados?: number | null;
  registrados_calificados?: number | null;
  asistentes?: number | null;
  /** Presupuesto de anuncios del webinar (USD) */
  presupuesto?: number | null;
  notas?: string | null;
  source: Source;
}

export interface LogAgente {
  id: string;
  fecha: string;
  resumen: string;
  cambios?: unknown;
  pendientes?: string[] | null;
  source: Source;
}

export interface UltimaActualizacion {
  fuente: 'GHL' | 'Meta Ads' | 'Instagram' | 'Agente';
  fecha: string | null;
  ok: boolean;
  detalle?: string;
}

/** Todo lo que el dashboard necesita, crudo, sin filtrar por mes. */
export const ETAPAS = ['TOFU', 'MOFU', 'BOFU'] as const;
export type Etapa = (typeof ETAPAS)[number];
export const ESTADOS_ANGULO = ['Funcionando', 'Probando', 'Descartado'] as const;
export type EstadoAngulo = (typeof ESTADOS_ANGULO)[number];
/** Orgánico = contenido de Instagram (Marketing); webinar = anuncios que llevan al webinar (Anuncios). No se mezclan. */
export const CANALES_ANGULO = ['organico', 'webinar'] as const;
export type CanalAngulo = (typeof CANALES_ANGULO)[number];
/** Ángulo de comunicación: el mensaje, en qué etapa del embudo va y si está funcionando. */
export interface Angulo {
  id: string;
  nombre: string;
  etapa: Etapa;
  estado: EstadoAngulo;
  canal: CanalAngulo;
  /** Problema, Solución, Prueba social, Oferta, Objeción, Identidad… */
  tipo?: string | null;
  /** Reel, Historia, Anuncio, Carrusel, Post, DM, Webinar… */
  formato?: string | null;
  hook?: string | null;
  /** Evidencia de que funciona (números, comentarios, ventas) */
  resultado?: string | null;
  /** De dónde sale el dato: chat del equipo, ManyChat, Instagram… */
  fuente?: string | null;
  url?: string | null;
  /** Para cruzar con las etiquetas de ManyChat y los títulos de los reels */
  palabras_clave: string[];
  notas?: string | null;
  updated_at?: string;
  source: Source;
}

export interface RawBundle {
  demo: boolean;
  leads: Lead[];
  agendas: Agenda[];
  cobranzas: Cobranza[];
  setter: SetterDiario[];
  ads: AdsDiario[];
  campanas: CampanaMeta[];
  organico: OrganicoDiario[];
  piezas: OrganicoPieza[];
  ajustes: AjusteMensual[];
  costos: Costo[];
  comisiones: Comision[];
  comisionesPlataformas: ComisionPlataforma[];
  webinars: Webinar[];
  respuestaSemanal: RespuestaSemanal[];
  angulos: Angulo[];
  log: LogAgente[];
  actualizaciones: UltimaActualizacion[];
}

export interface Filtros {
  mes: string; // YYYY-MM
  /** Día puntual (YYYY-MM-DD). Si está, todo se filtra a ese día. */
  dia?: string | null;
  /** Rango dentro del mes (YYYY-MM-DD). Por defecto, en el mes en curso: del 1 a hoy. */
  desde?: string | null;
  hasta?: string | null;
  /** true si el rango es el automático (1 → hoy) y no lo eligió el usuario */
  rangoAuto?: boolean;
  closer: Closer | 'todos';
  fuente: Fuente | 'todas';
}
