import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Pone al día solo las agendas que quedaron atrás cuando ya hay plata de por medio:
 * si la llamada ya pasó, sigue "Pendiente" (o vacía) y tiene cobros, cash cobrado o compra marcada → "Asistió".
 * Si tiene cobros y "Compró" está vacío → "Si" (o "Reserva" si lo cobrado es menos de la mitad del valor de la venta).
 * No toca lo que alguien ya marcó a mano (Asistió / No show / Canceló, y Compró con valor).
 */
export async function autoCorregirAgendas(sb: SupabaseClient, dry = false): Promise<{ cambios: string[] }> {
  const hoy = new Date().toISOString().slice(0, 10);
  const { data: agendas, error } = await sb
    .from('agendas')
    .select('id, fecha_llamada, asistio, compro, cash_collected, revenue, lead:leads(nombre)')
    .lte('fecha_llamada', hoy)
    .or('asistio.is.null,asistio.eq.Pendiente,compro.is.null');
  if (error) throw new Error(`agendas: ${error.message}`);
  const ids = (agendas ?? []).map((a) => a.id);
  const cobrado = new Map<string, number>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data: cobros, error: e } = await sb.from('cobranzas').select('agenda_id, monto_cobrado, es_reembolso').in('agenda_id', ids.slice(i, i + 200));
    if (e) throw new Error(`cobranzas: ${e.message}`);
    for (const c of cobros ?? []) if (!c.es_reembolso) cobrado.set(c.agenda_id, (cobrado.get(c.agenda_id) ?? 0) + Number(c.monto_cobrado ?? 0));
  }
  const cambios: string[] = [];
  for (const a of agendas ?? []) {
    const plata = Math.max(cobrado.get(a.id) ?? 0, Number(a.cash_collected ?? 0));
    const cambio: Record<string, unknown> = {};
    if ((!a.asistio || a.asistio === 'Pendiente') && (plata > 0 || a.compro === 'Si' || a.compro === 'Reserva')) cambio.asistio = 'Asistió';
    if (!a.compro && plata > 0) cambio.compro = a.revenue && plata < Number(a.revenue) / 2 ? 'Reserva' : 'Si';
    if (!Object.keys(cambio).length) continue;
    const lead = a.lead as unknown as { nombre?: string } | null;
    cambios.push(`${lead?.nombre ?? a.id} ${a.fecha_llamada}: ${Object.entries(cambio).map(([k, v]) => `${k}=${v}`).join(', ')}`);
    if (!dry) {
      const { error: e } = await sb.from('agendas').update({ ...cambio, editado_por: 'auto' }).eq('id', a.id);
      if (e) throw new Error(`agenda ${a.id}: ${e.message}`);
    }
  }
  return { cambios };
}
