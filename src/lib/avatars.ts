import type { EventConfig } from '../types';
import avatars from '../data/avatars.json';
import usernames from '../data/usernames.json';

// Generado por `npm run avatars`: { "<tgId>": "avatars/<tgId>.jpg" }
const AVATARS = avatars as Record<string, string>;
// Generado por `npm run usernames`: { "<tgId>": "@usuario" }
const USERNAMES = usernames as Record<string, string>;

function withBase(rel: string): string {
  return `${import.meta.env.BASE_URL}${rel}`;
}

function slug(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * Rellena avatarUrl: primero la foto elegida por el votante (overrides), luego las
 * descargadas de Telegram. No pisa un avatarUrl definido desde el panel Host y no se guarda en la config
 * persistida, así que sirve también con snapshots antiguos de localStorage/Firebase.
 */
export function applyAvatars(config: EventConfig, overrides: Record<string, string> = {}): EventConfig {
  const byId = new Map(config.participants.map((p) => [p.id, p]));
  const participants = config.participants.map((p0) => {
    // Completa el @ para el buscador si no estaba definido a mano.
    const p = !p0.telegram && p0.tgId && USERNAMES[p0.tgId] ? { ...p0, telegram: USERNAMES[p0.tgId] } : p0;
    // La foto que el propio votante eligió manda sobre todo lo demás.
    if (overrides[p.id]) return { ...p, avatarUrl: overrides[p.id] };
    if (p.avatarUrl || !p.tgId || !AVATARS[p.tgId]) return p;
    return { ...p, avatarUrl: withBase(AVATARS[p.tgId]) };
  });
  const judges = config.judges.map((j) => {
    const match = byId.get(slug(j.name));
    if (match && overrides[match.id]) return { ...j, avatarUrl: overrides[match.id] };
    if (j.avatarUrl) return j;
    const rel = match?.tgId ? AVATARS[match.tgId] : undefined;
    return rel ? { ...j, avatarUrl: withBase(rel) } : j;
  });
  return { ...config, participants, judges };
}
