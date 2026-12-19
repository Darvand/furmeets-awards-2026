import type { Category, LiveState, Participant } from '../types';
import type { tallyVotes } from './sync';

type Sorted = ReturnType<typeof tallyVotes>['sorted'];

/** Cantidad de puestos que se revelan en una votación en vivo. */
export const TOP_REVEAL = 5;

/** Clave bajo la cual se guardan los votos de la categoría (ronda original o desempate). */
export function voteKey(categoryId: string, live: Pick<LiveState, 'runoff'>): string {
  const r = live.runoff;
  return r && r.categoryId === categoryId && r.round > 0 ? `${categoryId}__r${r.round}` : categoryId;
}

/** Candidatos habilitados para votar ahora (desempate > lista de la categoría > todos). */
export function activeCandidates(
  category: Category,
  live: Pick<LiveState, 'runoff'>,
  participants: Participant[]
): Participant[] {
  const byId = new Map(participants.map((p) => [p.id, p]));
  const r = live.runoff;
  const ids = r && r.round > 0 && r.categoryId === category.id ? r.candidateIds ?? [] : category.candidates;
  if (ids && ids.length > 0) return ids.map((id) => byId.get(id)).filter(Boolean) as Participant[];
  return participants;
}

/** Los que comparten el primer lugar. Vacío si no hay empate. */
export function tiedForFirst(sorted: Sorted): string[] {
  if (sorted.length < 2) return [];
  const top = sorted[0].count;
  const tied = sorted.filter((s) => s.count === top);
  return tied.length > 1 ? tied.map((s) => s.candidateId) : [];
}

/** Cuántos pasos de revelado tiene el top (máx. 5, o menos si hay menos votados). */
export function revealSteps(sorted: Sorted): number {
  return Math.min(TOP_REVEAL, sorted.length);
}

/** Normaliza para búsqueda: sin tildes, minúsculas, sin @ inicial. */
export function normalizeSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/^@+/, '');
}

/** Filtra por nombre o por @usuario/@tag de Telegram (con o sin @). */
export function matchesSearch(p: Participant, query: string): boolean {
  const q = normalizeSearch(query);
  if (!q) return true;
  const haystack = [p.name, p.telegram ?? '', p.species ?? ''].map(normalizeSearch);
  return haystack.some((h) => h.includes(q));
}
