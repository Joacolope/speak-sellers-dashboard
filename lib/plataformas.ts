import type { Cobranza, ComisionPlataforma, PlataformaPago } from './types';
import { PLATAFORMAS } from './types';

function finDeMes(mes: string): string {
  const [y, m] = mes.split('-').map(Number);
  return `${mes}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
}

export interface Tarifa {
  porcentaje: number; // 0–100, sobre cada cobro
  fijo: number; // USD por cobro
  /** Cobros de hasta este monto (USD) pagan fijoChico en vez de fijo (Hotmart: <= USD 15 → 0,10) */
  hastaChico?: number;
  fijoChico?: number;
}

/**
 * Tarifas por defecto de cada plataforma (planilla de plataformas del cliente). Se usan cuando no hay
 * una tarifa cargada desde Costos para ese mes; la cargada desde Costos siempre manda.
 * - Stripe (cuenta de EE. UU., cobra en USD): tarjeta internacional 4,4 % + 1 % de conversión + 0,30 USD.
 *   Es la modalidad por defecto porque casi todos los compradores pagan con tarjeta de fuera de EE. UU.
 *   Referencia: tarjeta nacional 2,9 % + 0,30 · tarjeta ingresada a mano 2,9 % + 0,5 % de conversión + 0,30.
 * - Mercado Pago (transferencia bancaria en ARS): sin comisión.
 * - Hotmart (global, USD): 9,9 % + 1 USD por venta mayor a USD 15; hasta USD 15, 9,9 % + 0,10 USD.
 */
export const TARIFAS_DEFAULT: Partial<Record<PlataformaPago, Tarifa>> = {
  Stripe: { porcentaje: 5.4, fijo: 0.3 },
  'Mercado Pago': { porcentaje: 0, fijo: 0 },
  Hotmart: { porcentaje: 9.9, fijo: 1, hastaChico: 15, fijoChico: 0.1 },
};

export function tarifaVigente(config: ComisionPlataforma[], plataforma: PlataformaPago, mes: string): Tarifa | null {
  const fin = finDeMes(mes);
  const inicio = `${mes}-01`;
  const v = config
    .filter((c) => c.plataforma === plataforma && c.fecha_alta <= fin && (!c.fecha_baja || c.fecha_baja >= inicio))
    .sort((a, b) => b.fecha_alta.localeCompare(a.fecha_alta))[0];
  return v ? { porcentaje: Number(v.porcentaje), fijo: Number(v.fijo) } : TARIFAS_DEFAULT[plataforma] ?? null;
}

/** Fijo que paga un cobro según su monto (Hotmart cobra menos fijo en ventas chicas) */
function fijoDe(t: Tarifa, monto: number): number {
  return t.hastaChico !== undefined && t.fijoChico !== undefined && monto <= t.hastaChico ? t.fijoChico : t.fijo;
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
      const fijos = tarifa ? positivos.reduce((s, c) => s + fijoDe(tarifa, Number(c.monto_cobrado)), 0) : 0;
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
