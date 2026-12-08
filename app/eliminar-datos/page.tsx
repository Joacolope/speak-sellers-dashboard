import { CLIENTE, CONTACTO, EYEBROW, TITULO } from '@/lib/cliente';

export const metadata = { title: `Eliminación de datos · ${TITULO}` };

/** Instrucciones para borrar los datos (Meta pide una URL propia, distinta de la política de privacidad). */
export default function EliminarDatos() {
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-5 px-4 py-16 text-[15px] leading-relaxed text-text-muted">
      <div className="eyebrow">{EYEBROW}</div>
      <h1 className="h1 text-text">Cómo pedir que se borren tus datos</h1>
      <p>{TITULO} es una herramienta interna de {CLIENTE.nombre}. Si conectaste tu cuenta de Facebook o Instagram, o ingresaste con Google, podés pedir que borremos tus datos en cualquier momento.</p>
      <h2 className="h3 text-text">1. Quitarle el acceso a la app</h2>
      <p>En Facebook: Configuración y privacidad → Configuración → Apps y sitios web → elegí {TITULO} → Eliminar. En Meta Business: Configuración → Usuarios del sistema → quitar los activos asignados.</p>
      <h2 className="h3 text-text">2. Pedir que borremos lo guardado</h2>
      <p>Escribí a {CONTACTO || 'un administrador'} con el asunto “Eliminar mis datos”. Borramos todos los datos asociados a tu cuenta en un plazo de 30 días y te confirmamos por email.</p>
      <p className="text-[13px] text-text-disabled">Última actualización: diciembre de 2026.</p>
    </main>
  );
}
