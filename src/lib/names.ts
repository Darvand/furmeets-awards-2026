/**
 * Correcciones de nombre/identidad que deben verse igual en TODAS partes, incluso en datos ya
 * guardados (presencia de celulares, comentarios, sorteos) que conservan el nombre antiguo.
 */
export const NAME_ALIASES: Record<string, string> = {
  'Esteban Cosa Bien Hecha': 'Hur4ce',
  Hurace: 'Hur4ce',
};

export function displayName(name: string): string {
  return NAME_ALIASES[name.trim()] ?? name;
}

/** Ids de participante que son la misma persona: el id antiguo cuenta como el nuevo. */
export const ID_ALIASES: Record<string, string> = {
  hurace: 'esteban-cosa-bien-hecha',
};

export function canonicalId(id: string): string {
  return ID_ALIASES[id] ?? id;
}
