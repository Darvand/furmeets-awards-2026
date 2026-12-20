import { useEffect, useState } from 'react';
import type { LiveState, PresenceMap, Slide } from '../types';
import { RAFFLE_MS, buildRaffle, raffleCandidates, raffleDone } from '../lib/raffle';

interface Props {
  slide: Slide;
  live: LiveState;
  presence: PresenceMap;
  onUpdateLive: (patch: Partial<LiveState>) => void;
}

/** Control del Host para el slide de sorteo: sortea entre los conectados en ese instante. */
export function RafflePanel({ slide, live, presence, onUpdateLive }: Props) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, []);

  const no = slide.raffleNo ?? 1;
  const winners = live.raffleWinners ?? [];
  const raffle = live.raffle && live.raffle.slideId === slide.id ? live.raffle : undefined;
  const running = !!raffle && !raffleDone(raffle);
  const { list: candidates, stats } = raffleCandidates(presence, winners.map((w) => w.t));

  const draw = () => {
    if (candidates.length === 0 || running) return;
    if (raffle && !confirm('Ya hay un ganador en este sorteo. ¿Sortear de nuevo? (el anterior no podrá volver a ganar)')) return;
    const r = buildRaffle(slide.id, no, candidates);
    // Si es un re-sorteo en este mismo slide, el ganador anterior ya está en raffleWinners.
    onUpdateLive({
      raffle: r,
      raffleWinners: [...winners, { t: r.winnerToken, n: r.winnerName, no }],
    });
  };

  return (
    <div className="glass rounded-3xl p-4 space-y-3 border border-amber-400/35">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-extrabold uppercase tracking-widest text-amber-300">🎁 Sorteo sorpresa #{no}</h2>
        <span className="text-[11px] text-white/60">{candidates.length} participando</span>
      </div>

      {raffle && (
        <div className="text-sm">
          {running ? (
            <span className="text-amber-200 font-bold">Sorteando… ({Math.ceil((RAFFLE_MS - (Date.now() - raffle.startedAt)) / 1000)}s)</span>
          ) : (
            <span>
              Ganador: <b className="text-amber-300">{raffle.winnerName}</b>
            </span>
          )}
        </div>
      )}

      <button
        onClick={draw}
        disabled={candidates.length === 0 || running}
        className="w-full py-3 rounded-2xl font-display font-black text-base bg-gradient-to-r from-amber-400 to-amber-500 text-[#1a1004] disabled:opacity-40 cursor-pointer active:scale-95"
      >
        {raffle ? '🎲 Sortear de nuevo' : '🎲 ¡Sortear ahora!'}
      </button>
      <p className="text-[11px] text-white/50">
        {stats.total} registros en sala → {stats.unique} personas distintas
        {stats.winners > 0 ? ` → ${stats.winners} ya ganaron` : ''} → {candidates.length} participan.
        {stats.total > stats.unique && ' (Un mismo furro con varios celulares o navegadores cuenta una sola vez.)'}
      </p>

      {winners.length > 0 && (
        <div className="text-[11px] text-white/55 border-t border-white/10 pt-2">
          Ganadores: {winners.map((w) => `#${w.no} ${w.n}`).join(' · ')}
        </div>
      )}
    </div>
  );
}
