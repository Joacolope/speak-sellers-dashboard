import { PRODUCTO } from '@/lib/cliente';
import { redirect } from 'next/navigation';
import { CLOSERS_ACTIVOS, NOMBRE_CLOSER, PLATAFORMAS } from '@/lib/types';
import { hoyAR } from '@/lib/format';
import { getSesion, puede } from '@/lib/auth';
import { getBundle } from '@/lib/data';
import { faltaTrazabilidad } from '@/lib/alertas';

export const dynamic = 'force-dynamic';

function Bloque({ titulo, cuando, boton, tipo, children }: { titulo: string; cuando: string; boton: string; tipo: string; children: React.ReactNode }) {
  return (
    <form method="POST" action="/api/cargar" className="card flex flex-col gap-5">
      <div>
        <h2 className="card-title">{titulo}</h2>
        <p className="card-sub mt-1">{cuando}</p>
      </div>
      <input type="hidden" name="tipo" value={tipo} />
      <div className="grid gap-5 sm:grid-cols-2">{children}</div>
      <div className="mt-auto flex justify-end pt-1">
        <button className="btn-primary" type="submit">{boton}</button>
      </div>
    </form>
  );
}

const Campo = ({ label, ayuda, ancho = false, children }: { label: string; ayuda?: string; ancho?: boolean; children: React.ReactNode }) => (
  <label className={`flex flex-col gap-1.5 text-[13px] text-text-muted ${ancho ? 'sm:col-span-2' : ''}`}>
    <span>{label}</span>
    {children}
    {ayuda && <span className="text-[12px] text-text-disabled">{ayuda}</span>}
  </label>
);

const OPC_PLATAFORMA = PLATAFORMAS.map((p) => <option key={p}>{p}</option>);

export default async function Cargar({ searchParams }: { searchParams: { ok?: string; error?: string } }) {
  const sesion = await getSesion();
  if (!puede(sesion, 'editor')) redirect('/');
  const hoy = hoyAR();
  const faltan = faltaTrazabilidad(await getBundle(), hoy);
  return (
    <>
      <div>
        <div className="eyebrow">Cargar</div>
        <h1 className="h1 mt-2">Cargar datos</h1>
        <p className="mt-2 max-w-2xl text-[15px] text-text-muted">
          Elegí qué pasó y completá solo lo que sepas. El lead se busca por nombre: si hay dos con el mismo, escribí el nombre completo.
          Lo que cargues acá no lo pisa la actualización automática.
        </p>
        {searchParams.ok && <div className="ok mt-3 text-[14px]">Guardado: {searchParams.ok}</div>}
        {searchParams.error && <div className="bad mt-3 text-[14px]">{searchParams.error}</div>}
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Bloque titulo="Nueva venta" cuando="Cuando alguien compra o reserva en la llamada." boton="Guardar venta" tipo="venta">
          <Campo label="Nombre del lead" ancho><input className="input" name="nombre" required placeholder="Ej.: Juan Pérez" /></Campo>
          <Campo label="¿Qué pasó?">
            <select className="input" name="compro" defaultValue="Si">
              <option value="Si">Compró</option><option value="Reserva">Reservó (seña)</option><option value="No">No compró</option>
            </select>
          </Campo>
          <Campo label="Forma de pago">
            <select className="input" name="metodo_pago" defaultValue="PIF">
              <option value="PIF">Pago completo</option><option value="Cuotas">En cuotas</option><option value="Reserva">Reserva</option>
            </select>
          </Campo>
          <Campo label="Cobrado hoy (USD)" ayuda="Lo que entró en este pago."><input className="input" name="cash_collected" type="number" step="0.01" inputMode="decimal" placeholder="0" /></Campo>
          <Campo label="Valor total de la venta (USD)" ayuda="Si es en cuotas, lo que falta queda como pendiente."><input className="input" name="revenue" type="number" step="0.01" inputMode="decimal" placeholder="0" /></Campo>
          <Campo label="Plataforma de cobro"><select className="input" name="plataforma" defaultValue="Stripe">{OPC_PLATAFORMA}</select></Campo>
          <Campo label="Producto"><input className="input" name="producto" defaultValue={PRODUCTO} /></Campo>
          <Campo label="Grabación de la llamada (Fathom, opcional)" ancho><input className="input" name="fathom_url" type="url" placeholder="https://fathom.video/share/..." /></Campo>
          <Campo label="Conversación de ManyChat (opcional)" ayuda="El link del chat donde se hizo el setting." ancho><input className="input" name="manychat_url" type="url" placeholder="https://app.manychat.com/fb.../chat/..." /></Campo>
        </Bloque>

        <div id="trazabilidad" className="lg:col-span-2 scroll-mt-6">
          <Bloque titulo="Completar trazabilidad de una venta" cuando="Para saber de dónde salió cada cierre. Completá solo lo que falte; lo demás queda como está." boton="Guardar trazabilidad" tipo="trazabilidad">
            {faltan.length > 0 && (
              <div className="sm:col-span-2 flex flex-col gap-1 text-[13px]">
                <span className="text-text-muted">Cierres de los últimos 30 días con datos faltantes:</span>
                {faltan.map((t) => (
                  <span key={t.agendaId} className="text-[var(--yellow-ink)]">{t.nombre} ({t.fecha.slice(8, 10)}/{t.fecha.slice(5, 7)}): falta {t.faltan.join(', ')}</span>
                ))}
              </div>
            )}
            <Campo label="Nombre del lead" ancho><input className="input" name="nombre" required placeholder="Ej.: Juan Pérez" list="cierres-sin-trazabilidad" /></Campo>
            <datalist id="cierres-sin-trazabilidad">{faltan.map((t) => <option key={t.agendaId} value={t.nombre} />)}</datalist>
            <Campo label="Grabación de la llamada (Fathom)"><input className="input" name="fathom_url" type="url" placeholder="https://fathom.video/share/..." /></Campo>
            <Campo label="Chat de ManyChat"><input className="input" name="manychat_url" type="url" placeholder="https://app.manychat.com/fb.../chat/..." /></Campo>
            <Campo label="Primer punto de contacto" ayuda="De dónde salió: el reel, el anuncio, quién lo refirió…"><input className="input" name="primer_punto_contacto" placeholder="Ej.: Reel «PRO» · Instagram" /></Campo>
            <Campo label="Plataforma de los pagos" ayuda="Solo se pone en los pagos que no la tienen."><select className="input" name="plataforma" defaultValue=""><option value="">Dejar como está</option>{OPC_PLATAFORMA}</select></Campo>
          </Bloque>
        </div>

        <Bloque titulo="Cobro de cuota o reembolso" cuando="Cuando entra una cuota de una venta anterior, o se devuelve plata." boton="Guardar cobro" tipo="cobranza">
          <Campo label="Nombre del lead" ancho><input className="input" name="nombre" required placeholder="Ej.: Juan Pérez" /></Campo>
          <Campo label="Fecha del cobro"><input className="input" name="fecha_cobro" type="date" required defaultValue={hoy} /></Campo>
          <Campo label="Monto (USD)" ayuda="Para un reembolso, en negativo: -500."><input className="input" name="monto_cobrado" type="number" step="0.01" inputMode="decimal" required placeholder="0" /></Campo>
          <Campo label="Plataforma de cobro"><select className="input" name="plataforma" defaultValue="Stripe">{OPC_PLATAFORMA}</select></Campo>
          <Campo label="Cuánto falta pagar (USD)"><input className="input" name="pendiente" type="number" step="0.01" inputMode="decimal" placeholder="0" /></Campo>
          <Campo label="Cuotas que faltan"><input className="input" name="cuotas_restantes" type="number" min="0" inputMode="numeric" placeholder="0" /></Campo>
          <Campo label="Vence la próxima"><input className="input" name="proximo_vencimiento" type="date" /></Campo>
        </Bloque>

        <Bloque titulo="Resultado de una llamada" cuando="Si alguien no se presentó o canceló y no quedó marcado en GoHighLevel." boton="Guardar resultado" tipo="asistencia">
          <Campo label="Nombre del lead" ancho><input className="input" name="nombre" required placeholder="Ej.: Juan Pérez" /></Campo>
          <Campo label="¿Se presentó?">
            <select className="input" name="asistio" defaultValue="Asistió">
              <option value="Asistió">Sí, se presentó</option><option value="No show">No se presentó</option><option value="Canceló">Canceló</option><option value="Pendiente">Todavía no fue</option>
            </select>
          </Campo>
          <Campo label="Closer" ayuda="Solo si quedó asignado al closer equivocado.">
            <select className="input" name="closer" defaultValue="">
              <option value="">Dejar como está</option>{CLOSERS_ACTIVOS.map((c) => <option key={c} value={c}>{NOMBRE_CLOSER[c]}</option>)}
            </select>
          </Campo>
        </Bloque>

        <Bloque titulo="Datos de un webinar" cuando="Antes del webinar (fecha y presupuesto) y después (registrados y asistentes). Si el día ya estaba cargado, se corrige." boton="Guardar webinar" tipo="webinar">
          <Campo label="Fecha del webinar"><input className="input" name="fecha" type="date" required /></Campo>
          <Campo label="Nombre (opcional)"><input className="input" name="nombre_webinar" placeholder="Ej.: Webinar 4/10" /></Campo>
          <Campo label="Presupuesto de anuncios (USD)" ayuda="Lo que piensan invertir en total. El dashboard muestra cuánto queda."><input className="input" name="presupuesto" type="number" min="0" step="any" inputMode="decimal" placeholder="Ej.: 5000" /></Campo>
          <Campo label="Registrados"><input className="input" name="registrados" type="number" min="0" inputMode="numeric" placeholder="0" /></Campo>
          <Campo label="Registrados calificados" ayuda="Los que cumplen el perfil."><input className="input" name="registrados_calificados" type="number" min="0" inputMode="numeric" placeholder="0" /></Campo>
          <Campo label="Asistentes al vivo"><input className="input" name="asistentes" type="number" min="0" inputMode="numeric" placeholder="0" /></Campo>
        </Bloque>
      </div>
    </>
  );
}
