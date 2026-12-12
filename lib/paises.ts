/** Código de país del teléfono → país. Acepta "+54 9 11…", "0054…" o el número completo sin "+" (11+ dígitos). */
const PREFIJOS: [string, string][] = [
  ['1809', 'República Dominicana'], ['1829', 'República Dominicana'], ['1849', 'República Dominicana'],
  ['1787', 'Puerto Rico'], ['1939', 'Puerto Rico'],
  ['598', 'Uruguay'], ['595', 'Paraguay'], ['593', 'Ecuador'], ['591', 'Bolivia'],
  ['507', 'Panamá'], ['506', 'Costa Rica'], ['505', 'Nicaragua'], ['504', 'Honduras'], ['503', 'El Salvador'], ['502', 'Guatemala'],
  ['351', 'Portugal'], ['376', 'Andorra'],
  ['54', 'Argentina'], ['52', 'México'], ['56', 'Chile'], ['57', 'Colombia'], ['51', 'Perú'], ['58', 'Venezuela'],
  ['53', 'Cuba'], ['55', 'Brasil'], ['34', 'España'], ['39', 'Italia'], ['49', 'Alemania'], ['44', 'Reino Unido'],
  ['33', 'Francia'], ['41', 'Suiza'], ['31', 'Países Bajos'], ['61', 'Australia'], ['1', 'EE. UU.'],
];

export function paisPorPrefijo(tel?: string | null): string | null {
  if (!tel) return null;
  const limpio = tel.replace(/[^\d+]/g, '');
  const conCodigo = limpio.startsWith('+') || limpio.startsWith('00');
  const t = limpio.replace(/^(\+|00)/, '');
  if (!conCodigo && t.length < 11) return null; // número local: sin código de país no se adivina
  return PREFIJOS.find(([p]) => t.startsWith(p))?.[1] ?? null;
}
