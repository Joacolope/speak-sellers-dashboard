# Carga de datos dictándole a Claude

El cliente (o quien opere) dicta, Claude escribe en la base. Patrón de uso en cualquier chat del proyecto.

## Cómo escribir

Opción A (preferida): MCP de Supabase, tablas `agendas`, `cobranzas`, `leads`, `ajustes_mensuales`.
Opción B: `POST https://<dominio-del-dashboard>/api/cargar` con JSON y el header `Authorization: Bearer $CARGA_API_TOKEN`:

```json
{ "tipo": "venta", "nombre": "Elías Sánchez", "compro": "Si", "metodo_pago": "PIF", "cash_collected": 1200, "revenue": 1200 }
{ "tipo": "cobranza", "nombre": "Betina", "fecha_cobro": "2026-10-27", "monto_cobrado": 670, "pendiente": 1000, "cuotas_restantes": 1, "proximo_vencimiento": "2026-11-15" }
{ "tipo": "cobranza", "nombre": "Martinetti", "fecha_cobro": "2026-10-18", "monto_cobrado": -1500 }
{ "tipo": "asistencia", "nombre": "Axel", "asistio": "No show" }
```

Costos (software): `POST /api/costos`

```json
{ "accion": "alta", "nombre": "ManyChat Pro", "categoria": "Mensajería", "frecuencia": "Mensual", "monto": 15 }
{ "accion": "precio", "id": "<uuid>", "monto": 297, "fecha": "2026-11-01" }
{ "accion": "baja", "id": "<uuid>", "fecha": "2026-10-31" }
```

## Traducción de frases

| Dicen | Claude hace |
|---|---|
| "Elías pagó 1200 PIF" | agenda de Elías: `asistio=Asistió`, `oferta_hecha=true`, `compro=Si`, `metodo_pago=PIF`, `cash_collected=1200`, `revenue=1200`, `source=manual` + cobranza de 1200 |
| "Betina pagó 670 hoy, le quedan 1000 para mediados de noviembre" | cobranza 670 con `pendiente=1000`, `proximo_vencimiento=2026-11-15`; `cash_collected` acumulado |
| "Les devolvimos a Martinetti y Murakami" | cobranzas negativas (`es_reembolso=true`) y `compro=No` |
| "Axel fue no show" | `asistio=No show` |
| "Sumamos ManyChat, 15 USD por mes" | `costos`: alta `nombre=ManyChat`, `categoria=Mensajería`, `frecuencia=Mensual`, `monto=15`, `fecha_alta=hoy` |
| "Canva lo pagamos anual, 120" | `costos`: alta con `frecuencia=Anual`, `monto=120` (cuenta 10 por mes) |
| "GHL subió a 297 desde noviembre" | `costos`: cerrar la fila actual con `fecha_baja=2026-10-31` y abrir una nueva con `monto=297`, `fecha_alta=2026-11-01` |
| "La comisión de Andrea es 10%" | `comisiones`: `closer=Andrea`, `porcentaje=10`, `fecha_alta` = desde cuándo (o `POST /api/comisiones`) |
| "Este lead vino por el webinar / por YouTube" | `leads.funnel = 'Webinar'` o `'YouTube'` (si no, `Orgánico`, que incluye Follow Me Ads) |
| "El webinar del 4/10 tuvo 975 registrados y 240 asistentes" | `webinars` (upsert por fecha) o `POST /api/cargar` con `tipo: "webinar"`, `fecha`, `registrados`, `asistentes` |
| "Este es el Fathom de la llamada de Elías" | `POST /api/cargar` con `tipo: "fathom"`, `nombre`, `fathom_url` (y `fecha` si tiene más de una llamada) |
| "Dimos de baja Zoom" | `costos`: `fecha_baja` = último día pagado |

## Reglas

1. Buscar el lead por nombre (ilike). Si hay más de un match, preguntar antes de escribir.
2. Escribir solo en celdas vacías, o confirmar antes de pisar un valor existente.
3. Siempre `source = manual`. El cron nunca pisa lo manual.
4. Montos en USD tal cual se cobran. Si es ARS, pedir el equivalente en USD; no convertir solo.
5. Responder con el cambio hecho y el efecto en el total del mes, en una línea.
6. Si el dato no tiene dónde ir, decirlo. No inventar columnas.
7. Links de Fathom: cada vez que aparezca un link `fathom.video/...` (en un mensaje, un chat exportado o un reporte de venta), se carga en la llamada de esa venta en el momento, sin esperar a que lo pidan. La venta se identifica por el nombre o la fecha que acompaña al link en el reporte. Si no queda claro de quién es, se pregunta en la misma respuesta mostrando el link completo. Nunca se deja un link sin cargar ni sin preguntar.
8. Links de ManyChat (`app.manychat.com/fb.../chat/<id>`): cada vez que llega uno, en el momento y sin que lo pidan, se averigua por qué reel llegó el lead, para adjudicarle la agenda o la venta a ese reel:
   - `GET /api/cron/diario?solo=buscar&id=<id>`: nombre, usuario de Instagram, desde cuándo está en ManyChat y etiquetas.
   - Una etiqueta con fecha (`06/11/26 INFO a video masterclass 3min`) es la publicación que comentó; el dashboard la cruza sola con el reel de ese día.
   - Si no hay etiqueta de publicación: `GET /api/cron/diario?solo=comentarios&usuario=<ig>&dias=120` devuelve los reels que comentó, del primero al último. El primero va como `primer_punto_contacto` («Reel "<caption corto>" DD/MM · <link>»).
   - Hubo setting si tiene la etiqueta `setteando` (o el setter aparece en el chat): `intervino_setter=true`, `como_agendo=Setting`.
   - Se carga todo con `POST /api/leads/perfil` (`manychat_url`, `instagram`, `primer_punto_contacto`, `como_agendo`, `intervino_setter`, `nota`). Si el lead todavía no está en el dashboard (agendó hoy), se corre `GET /api/cron/diario` para traerlo de GHL y se carga después.
   - Si no comentó ningún reel ni tiene etiqueta de publicación, se dice así ("entró por DM, sin reel identificable") y no se inventa un reel.
9. Nombres que se pisan: `POST /api/cargar` busca el lead por parte del nombre ("Eliana" encuentra a "Janette Eliana Agonil"). Para crear un lead nuevo con un nombre que ya está contenido en otro, mandar `"exacto": true` junto con `"crear": true`. Si una nota quedó en el lead equivocado, `POST /api/leads/perfil` con `"quitar_nota": "<texto exacto>"` la saca.
10. Llamada agendada a mano (sin GHL): `POST /api/cargar` con `"tipo": "agenda"`, `nombre`, `closer`, `fecha` (AAAA-MM-DD), `hora` (HH:MM) y `zona` (huso de esa hora, ej. `"-06:00"` México; por defecto Argentina). Crea el lead si no existe; si ya tiene una llamada a ±3 días, la reprograma.
11. Etiqueta de ManyChat de después de la compra (comentó un reel ya siendo alumno): `POST /api/leads/perfil` con `"post_compra": "<etiqueta tal cual>"`. Deja de contar para el ángulo y el recorrido de esa venta.
12. Reporte de venta con mail y celular: `POST /api/leads/perfil` con `email` y `telefono` (con código de país). Solo completa si estaba vacío; `"pisar": true` corrige.
