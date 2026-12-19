import type { EventConfig } from '../types';
import avatars from '../data/avatars.json';

// Generado por `npm run avatars`: { "<tgId>": "avatars/<tgId>.jpg" }
const AVATARS = avatars as Record<string, string>;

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
 * Rellena avatarUrl con las fotos descargadas de Telegram. No pisa un avatarUrl
 * ya definido (p. ej. editado desde el panel Host) y no se guarda en la config
 * persistida, así que sirve también con snapshots antiguos de localStorage/Firebase.
 */
export function applyAvatars(config: EventConfig): EventConfig {
  const byId = new Map(config.participants.map((p) => [p.id, p]));
  const participants = config.participants.map((p) => {
    if (p.avatarUrl || !p.tgId || !AVATARS[p.tgId]) return p;
    return { ...p, avatarUrl: withBase(AVATARS[p.tgId]) };
  });
  const judges = config.judges.map((j) => {
    if (j.avatarUrl) return j;
    const match = byId.get(slug(j.name));
    const rel = match?.tgId ? AVATARS[match.tgId] : undefined;
    return rel ? { ...j, avatarUrl: withBase(rel) } : j;
  });
  return { ...config, participants, judges };
}
