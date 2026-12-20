import type { PresenceMap, RaffleState } from '../types';

/** Duración total de la animación del sorteo (ms). */
export const RAFFLE_MS = 10000;
/**
 * "En sala" = misma regla que el contador de la TV (presencia en los últimos 15 min).
 * El celular manda presencia cada 15 s, pero con la pantalla bloqueada o la pestaña en segundo
 * plano el navegador pausa el temporizador; una ventana de 1 minuto dejaba fuera a casi todos.
 */
export const RAFFLE_ONLINE_MS = 15 * 60_000;

export interface RaffleEntry {
  token: string;
  name: string;
  pid?: string;
}

/** Conectados en este momento, sin repetidos y sin quienes ya ganaron un premio. */
export function raffleCandidates(presence: PresenceMap, excludeTokens: string[], now = Date.now()): RaffleEntry[] {
  const seen = new Set<string>();
  const out: RaffleEntry[] = [];
  for (const p of Object.values(presence)) {
    if (now - p.lastSeen > RAFFLE_ONLINE_MS || excludeTokens.includes(p.token)) continue;
    const key = p.participantId || p.name.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({ token: p.token, name: p.name, pid: p.participantId });
  }
  return out;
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
