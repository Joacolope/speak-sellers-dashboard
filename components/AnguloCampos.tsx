import { ESTADOS_ANGULO, ETAPAS, type Angulo, type CanalAngulo } from '@/lib/types';

const TIPOS = ['Problema', 'Solución', 'Prueba social', 'Oferta', 'Objeción', 'Identidad', 'Autoridad', 'Historia personal'];
const FORMATOS = ['Reel', 'Historia', 'Anuncio', 'Carrusel', 'Post', 'DM', 'Webinar', 'YouTube'];
const FUENTES = ['ManyChat (etiquetas)', 'Chat del equipo', 'Instagram', 'Anuncios de Meta', 'Llamadas de venta'];

/** Listas de sugerencias de los campos del ángulo (una vez por página). */
export const ListasAngulo = () => (
  <>
    <datalist id="tipos-angulo">{TIPOS.map((t) => <option key={t} value={t} />)}</datalist>
    <datalist id="formatos-angulo">{FORMATOS.map((t) => <option key={t} value={t} />)}</datalist>
    <datalist id="fuentes-angulo">{FUENTES.map((t) => <option key={t} value={t} />)}</datalist>
  </>
);

const Campo = ({ label, ayuda, ancho, children }: { label: string; ayuda?: string; ancho?: boolean; children: React.ReactNode }) => (
  <label className={`flex flex-col gap-1.5 text-[13px] text-text-muted ${ancho ? 'sm:col-span-2' : ''}`}>
    {label}
    {children}
    {ayuda && <span className="text-[12px] text-text-disabled">{ayuda}</span>}
  </label>
);

/** Campos del ángulo: los mismos para cargar uno nuevo y para editar. El canal va oculto: lo fija la página. */
export function CamposAngulo({ a, canal }: { a?: Angulo; canal: CanalAngulo }) {
  const webinar = canal === 'webinar';
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <input type="hidden" name="canal" value={canal} />
      <Campo label="Ángulo" ancho><input className="input" name="nombre" required defaultValue={a?.nombre} placeholder="Ej.: Decir el precio al principio de la llamada" /></Campo>
      <Campo label="Etapa del embudo">
        <select className="input" name="etapa" defaultValue={a?.etapa ?? 'TOFU'}>{ETAPAS.map((e) => <option key={e} value={e}>{e}</option>)}</select>
      </Campo>
      <Campo label="¿Funciona?">
        <select className="input" name="estado" defaultValue={a?.estado ?? 'Probando'}>{ESTADOS_ANGULO.map((e) => <option key={e} value={e}>{e}</option>)}</select>
      </Campo>
      <Campo label="Tipo"><input className="input" name="tipo" list="tipos-angulo" defaultValue={a?.tipo ?? ''} placeholder="Problema, Solución, Objeción…" /></Campo>
      <Campo label="Formato"><input className="input" name="formato" list="formatos-angulo" defaultValue={a?.formato ?? ''} placeholder="Reel, Historia, Anuncio…" /></Campo>
      <Campo label="Hook / frase" ancho><input className="input" name="hook" defaultValue={a?.hook ?? ''} placeholder="La frase con la que abre" /></Campo>
      <Campo label="Palabras clave" ayuda={webinar ? 'Separadas por coma: el nombre del anuncio tal como llega en el UTM (utm_content). Con esto se cruza con los leads del webinar.' : 'Separadas por coma. Con esto se cruza solo con los reels, las etiquetas de ManyChat y el origen de los leads orgánicos.'} ancho>
        <input className="input" name="palabras_clave" defaultValue={a?.palabras_clave.join(', ') ?? ''} placeholder={webinar ? 'jens y maximo, me pasas tu whatsapp' : 'precio al principio, cta info'} />
      </Campo>
      <Campo label="De dónde sale el dato"><input className="input" name="fuente" list="fuentes-angulo" defaultValue={a?.fuente ?? ''} placeholder="Chat del equipo, ManyChat…" /></Campo>
      <Campo label="Link a la pieza"><input className="input" name="url" type="url" defaultValue={a?.url ?? ''} placeholder={webinar ? 'https://www.facebook.com/adsmanager/…' : 'https://www.instagram.com/reel/…'} /></Campo>
      <Campo label="Por qué funciona (evidencia)" ancho><input className="input" name="resultado" defaultValue={a?.resultado ?? ''} placeholder="Ej.: 170 comentarios, 3 agendas en 2 días" /></Campo>
      <Campo label="Notas" ancho><input className="input" name="notas" defaultValue={a?.notas ?? ''} /></Campo>
    </div>
  );
}

