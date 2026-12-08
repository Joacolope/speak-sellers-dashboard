import { CLIENTE, CONTACTO, EMPRESA, EYEBROW, TITULO } from '@/lib/cliente';

export const metadata = { title: `Política de privacidad · ${TITULO}` };

export default function Privacidad() {
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-5 px-4 py-16 text-[15px] leading-relaxed text-text-muted">
      <div className="eyebrow">{EYEBROW}</div>
      <h1 className="h1 text-text">Política de privacidad</h1>
      <p>{TITULO} es una herramienta interna de {CLIENTE.nombre}{EMPRESA !== CLIENTE.nombre ? ` (${EMPRESA})` : ''} para ver métricas comerciales. No es un servicio abierto al público.</p>
      <h2 className="h3 text-text">Qué datos usamos</h2>
      <p>Al ingresar con Google recibimos solo tu nombre, tu email y tu foto de perfil. Los usamos únicamente para verificar que tu email está autorizado y para registrar quién hizo cada carga de datos.</p>
      <h2 className="h3 text-text">Datos de Meta (Facebook e Instagram)</h2>
      <p>Con la autorización del dueño de la cuenta, el dashboard lee de Meta: el rendimiento de los anuncios, las estadísticas de la cuenta de Instagram y de sus publicaciones, y los mensajes directos de Instagram de la cuenta del negocio.</p>
      <p>De los mensajes directos solo usamos la fecha y la hora de cada mensaje y quién lo mandó (el negocio o el contacto), para contar las conversaciones de cada día y medir cuánto tarda el negocio en responder. No guardamos el texto de los mensajes, no respondemos ni mandamos mensajes desde el dashboard y no compartimos estos datos con nadie.</p>
      <h2 className="h3 text-text" id="borrar-datos">Cómo pedir que se borren los datos de Meta</h2>
      <p>El dueño de la cuenta puede quitarle el acceso a la app cuando quiera desde Facebook: Configuración → Apps y sitios web (o, en Meta Business, Usuarios del sistema → quitar el activo). Para que además borremos los datos ya guardados, escribí a {CONTACTO || 'un administrador'} y los eliminamos en un plazo de 30 días.</p>
      <h2 className="h3 text-text">Qué no hacemos</h2>
      <p>No vendemos, compartimos ni usamos tus datos para publicidad. No accedemos a tu Gmail, Drive ni a ningún otro servicio de Google.</p>
      <h2 className="h3 text-text">Dónde se guardan</h2>
      <p>Los datos se guardan en una base de datos privada (Supabase) con acceso restringido a usuarios autorizados.</p>
      <h2 className="h3 text-text">Borrar tus datos</h2>
      <p>Para pedir que borremos tu acceso o tus datos, escribí a {CONTACTO || 'un administrador'}.</p>
      <p className="text-[13px] text-text-disabled">Última actualización: diciembre de 2026.</p>
    </main>
  );
}
