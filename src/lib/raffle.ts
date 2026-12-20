import type { PresenceMap, RaffleState } from '../types';

/** Duración total de la animación del sorteo (ms). */
export const RAFFLE_MS = 10000;
export interface RaffleEntry {
  token: string;
  name: string;
  pid?: string;
}

export interface RaffleStats {
  /** Registros de presencia (lo que cuenta el "N en sala" de la TV). */
  total: number;
  /** Personas distintas (un mismo furro puede tener varios registros: otro celular o navegador). */
  unique: number;
  /** Excluidos por haber ganado ya un premio. */
  winners: number;
}

/**
 * Participantes del sorteo: TODOS los que cuenta el "en sala" (mismo criterio que el contador de
 * la TV, que no descarta por antigüedad), sin repetir personas y sin quienes ya ganaron.
 * Antes se filtraba por "señal reciente": con el celular bloqueado el navegador pausa la señal y
 * quedaban fuera casi todos.
 */
export function raffleCandidates(
  presence: PresenceMap,
  excludeTokens: string[]
): { list: RaffleEntry[]; stats: RaffleStats } {
  const seen = new Set<string>();
  const list: RaffleEntry[] = [];
  const members = Object.values(presence);
  let unique = 0;
  let winners = 0;
  // los más recientes primero, así de cada persona se conserva su registro más activo
  members.sort((a, b) => b.lastSeen - a.lastSeen);
  for (const p of members) {
    const key = p.participantId || (p.name ?? '').trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique++;
    if (excludeTokens.includes(p.token)) {
      winners++;
      continue;
    }
    list.push({ token: p.token, name: p.name, pid: p.participantId });
  }
  return { list, stats: { total: members.length, unique, winners } };
}

export function buildRaffle(slideId: string, no: number, pool: RaffleEntry[]): RaffleState {
  const w = pool[Math.floor(Math.random() * pool.length)];
  return {
    slideId,
    no,
    startedAt: Date.now(),
    winnerToken: w.token,
    winnerName: w.name,
    winnerPid: w.pid ?? '',
    pool: pool.map((e) => ({ n: e.name, p: e.pid ?? '' })),
  };
}

/** Tiempos (ms desde el inicio) de cada cambio de nombre: rápido al principio, cada vez más lento. */
export function raffleSchedule(totalMs = RAFFLE_MS): number[] {
  const times: number[] = [];
  let t = 0;
  let d = 55;
  while (t < totalMs - 700) {
    times.push(t);
    t += d;
    d *= 1.13;
  }
  times.push(totalMs - 700);
  return times;
}

/** ¿Ya terminó la animación (para mostrar el resultado en celulares y al recargar)? */
export function raffleDone(r: RaffleState, now = Date.now()): boolean {
  return now - r.startedAt >= RAFFLE_MS;
}
