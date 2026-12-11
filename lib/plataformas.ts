import type { Cobranza, ComisionPlataforma, PlataformaPago } from './types';
import { PLATAFORMAS } from './types';

function finDeMes(mes: string): string {
  const [y, m] = mes.split('-').map(Number);
  return `${mes}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
}

export interface Tarifa {
  porcentaje: number; // 0–100, sobre cada cobro
  fijo: number; // USD por cobro
}

/**
 * Tarifas por defecto de cada plataforma (planilla de pasarelas del cliente, 11/12/2026). Se usan cuando no hay
 * una tarifa cargada desde Costos para ese mes; la cargada desde Costos siempre manda.
 * Stripe va con la tarifa de tarjeta nacional, que es la que usa la planilla de finanzas para todos los pagos
 * (internacional 4,4 % + 0,30; transferencia ACH 0,8 % con tope de 5 USD). Cripto = Binance.
 */
export const TARIFAS_DEFAULT: Partial<Record<PlataformaPago, Tarifa>> = {
  Stripe: { porcentaje: 2.9, fijo: 0.3 },
  'Mercado Pago': { porcentaje: 7.25, fijo: 0 },
  Relay: { porcentaje: 0, fijo: 0 },
  Wise: { porcentaje: 0.5, fijo: 0 },
  Cripto: { porcentaje: 0, fijo: 0 },
  Hotmart: { porcentaje: 9.9, fijo: 0.5 },
  'DólarApp': { porcentaje: 0, fijo: 3 },
  Payoneer: { porcentaje: 3, fijo: 0 },
  Prex: { porcentaje: 2, fijo: 0 },
  'Ualá': { porcentaje: 0, fijo: 0 },
  Efectivo: { porcentaje: 0, fijo: 0 },
};

export function tarifaVigente(config: ComisionPlataforma[], plataforma: PlataformaPago, mes: string): Tarifa | null {
  const fin = finDeMes(mes);
  const inicio = `${mes}-01`;
  const v = config
    .filter((c) => c.plataforma === plataforma && c.fecha_alta <= fin && (!c.fecha_baja || c.fecha_baja >= inicio))
    .sort((a, b) => b.fecha_alta.localeCompare(a.fecha_alta))[0];
  return v ? { porcentaje: Number(v.porcentaje), fijo: Number(v.fijo) } : TARIFAS_DEFAULT[plataforma] ?? null;
}

export interface FilaPlataforma {
  plataforma: PlataformaPago | 'Sin indicar';
  cobrado: number; // neto (incluye reembolsos)
  cantidad: number; // cobros positivos
  porcentaje: number | null;
  fijo: number | null;
  monto: number | null; // comisión; null si falta la tarifa
}

export interface PlataformasMes {
  total: number;
  filas: FilaPlataforma[];
  sinConfigurar: boolean;
  /** Plataformas con cobros pero sin tarifa cargada */
  faltan: string[];
}

/** Comisión = % × cobros positivos + fijo por cada cobro. Los reembolsos no devuelven comisión. */
export function comisionesPlataformasDelMes(config: ComisionPlataforma[], cobranzasMes: Cobranza[], mes: string): PlataformasMes {
  const claves: (PlataformaPago | 'Sin indicar')[] = [...PLATAFORMAS, 'Sin indicar'];
  const filas = claves
    .map((p) => {
      const cobros = cobranzasMes.filter((c) => (c.plataforma ?? 'Sin indicar') === p);
      const positivos = cobros.filter((c) => Number(c.monto_cobrado) > 0);
      const bruto = positivos.reduce((s, c) => s + Number(c.monto_cobrado), 0);
      const tarifa = p === 'Sin indicar' ? null : tarifaVigente(config, p, mes);
      const fijos = tarifa ? positivos.length * tarifa.fijo : 0;
      const monto = tarifa ? Math.round((bruto * tarifa.porcentaje / 100 + fijos) * 100) / 100 : null;
      return {
        plataforma: p,
        cobrado: Math.round(cobros.reduce((s, c) => s + Number(c.monto_cobrado), 0) * 100) / 100,
        cantidad: positivos.length,
        porcentaje: tarifa?.porcentaje ?? null,
        fijo: tarifa?.fijo ?? null,
        monto,
      };
    })
    .filter((f) => f.cantidad > 0 || f.cobrado !== 0 || (f.plataforma !== 'Sin indicar' && f.porcentaje !== null));
  return {
    total: Math.round(filas.reduce((s, f) => s + (f.monto ?? 0), 0) * 100) / 100,
    filas,
    sinConfigurar: config.length === 0 && !Object.keys(TARIFAS_DEFAULT).length,
    faltan: filas.filter((f) => f.monto === null && f.cantidad > 0).map((f) => f.plataforma),
  };
}
