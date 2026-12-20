import { useEffect, useMemo, useRef, useState } from 'react';
import { Gift, Trophy } from 'lucide-react';
import type { LiveState, Participant, Slide } from '../types';
import { Avatar } from './Avatar';
import { audioEngine } from '../lib/audio';
import { fireWinnerConfetti } from '../lib/confetti';
import { RAFFLE_MS, raffleDone, raffleSchedule } from '../lib/raffle';

interface Props {
  slide: Slide;
  live: LiveState;
  participantMap: Map<string, Participant>;
  connectedCount: number;
}

/** Pantalla de TV del sorteo: pasa rápido por los conectados y frena poco a poco hasta el ganador. */
export function RaffleSlide({ slide, live, participantMap, connectedCount }: Props) {
  const raffle = live.raffle && live.raffle.slideId === slide.id ? live.raffle : undefined;
  const no = slide.raffleNo ?? raffle?.no ?? 1;
  const pool = raffle?.pool ?? [];

  // Orden de aparición: aleatorio sin repetir seguido; el último paso es siempre el ganador.
  const schedule = useMemo(() => raffleSchedule(), []);
  const sequence = useMemo(() => {
    if (!raffle || pool.length === 0) return [] as number[];
    let wi = pool.findIndex((e) => e.n === raffle.winnerName && e.p === raffle.winnerPid);
    if (wi < 0) wi = 0;
    const seq: number[] = [];
    let prev = -1;
    for (let k = 0; k < schedule.length - 1; k++) {
      let i = Math.floor(Math.random() * pool.length);
      if (pool.length > 1 && i === prev) i = (i + 1) % pool.length;
      seq.push(i);
      prev = i;
    }
    if (pool.length > 1 && seq[seq.length - 1] === wi) seq[seq.length - 1] = (wi + 1) % pool.length;
    seq.push(wi);
    return seq;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [raffle?.startedAt, raffle?.slideId]);

  const [step, setStep] = useState(-1);
  const celebratedRef = useRef<number>(0);

  useEffect(() => {
    if (!raffle) {
      setStep(-1);
      return;
    }
    if (raffleDone(raffle)) {
      setStep(schedule.length - 1);
      return;
    }
    const timers: number[] = [];
    const elapsed = Date.now() - raffle.startedAt;
    if (elapsed < 1500) audioEngine.playCue('drumroll');
    schedule.forEach((t, k) => {
      timers.push(window.setTimeout(() => setStep(k), Math.max(0, t - elapsed)));
    });
    // asegura el estado final aunque el último timer se retrase
    timers.push(window.setTimeout(() => setStep(schedule.length - 1), Math.max(0, RAFFLE_MS - elapsed)));
    return () => timers.forEach((id) => window.clearTimeout(id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [raffle?.startedAt, raffle?.slideId]);

  const finished = !!raffle && step >= schedule.length - 1;
  useEffect(() => {
    if (finished && raffle && celebratedRef.current !== raffle.startedAt) {
      celebratedRef.current = raffle.startedAt;
      if (Date.now() - raffle.startedAt < RAFFLE_MS + 4000) {
        fireWinnerConfetti();
        audioEngine.stopTension();
        audioEngine.playCue('fanfare');
      }
    }
  }, [finished, raffle]);

  const current = raffle && step >= 0 && pool.length ? pool[sequence[Math.min(step, sequence.length - 1)] ?? 0] : null;
  const shown = finished && raffle ? { n: raffle.winnerName, p: raffle.winnerPid } : current;
  const person = shown?.p ? participantMap.get(shown.p) : undefined;

  // ---- Esperando que el host lance el sorteo ----
  if (!raffle) {
    return (
      <div className="w-full max-w-3xl mx-auto flex flex-col items-center text-center gap-5 animate-pop-in">
        <span className="glass-gold px-5 py-1.5 rounded-full text-xs font-extrabold uppercase tracking-[0.25em] text-amber-200">
          Sorteo sorpresa #{no}
        </span>
        <div className="text-[9rem] leading-none animate-float-slow">🎁</div>
        <h2 className="font-display font-black text-5xl lg:text-6xl text-gold-gradient">¡Hay un premio para uno de ustedes!</h2>
        <p className="text-xl text-white/75">
          Participan todos los que estén conectados desde su celular
          <span className="block text-amber-200 font-bold mt-1">{connectedCount} furros listos en sala</span>
        </p>
      </div>
    );
  }

  return (
    <div className="w-full max-w-5xl mx-auto flex flex-col items-center text-center gap-5">
      <span className="glass-gold px-5 py-1.5 rounded-full text-xs font-extrabold uppercase tracking-[0.25em] text-amber-200 inline-flex items-center gap-2">
        {finished ? <Trophy className="w-4 h-4" /> : <Gift className="w-4 h-4" />}
        {finished ? `¡Ganador del premio #${no}!` : `Sorteo sorpresa #${no}`}
      </span>

      <div
        key={finished ? 'win' : 'spin'}
        className={`glass${finished ? '-gold' : ''} rounded-[2rem] px-14 py-9 flex flex-col items-center gap-4 min-w-[26rem] ${
          finished ? 'animate-winner' : ''
        }`}
      >
        <Avatar
          name={shown?.n ?? '…'}
          avatarUrl={person?.avatarUrl}
          emoji={person?.emoji ?? '🎲'}
          color={person?.color ?? '#f59e0b'}
          size="2xl"
          glow={finished}
          crown={finished}
        />
        <div
          className={`font-display font-black leading-tight ${
            finished ? 'text-6xl lg:text-7xl text-gold-gradient' : 'text-5xl text-white'
          }`}
        >
          {shown?.n ?? '…'}
        </div>
        {finished && person?.telegram && <div className="text-lg text-white/75 font-semibold">{person.telegram}</div>}
      </div>

      {/* Todos los participantes: el actual se ilumina */}
      <div className="flex flex-wrap justify-center gap-1.5 max-w-4xl max-h-[11rem] overflow-hidden">
        {pool.slice(0, 48).map((e, i) => {
          const active = shown && e.n === shown.n && e.p === shown.p;
          return (
            <span
              key={`${e.n}-${i}`}
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border transition-colors duration-75 ${
                active
                  ? 'bg-amber-400 text-[#1a1004] border-amber-300 scale-110'
                  : 'bg-white/5 text-white/45 border-white/10'
              }`}
            >
              {e.n}
            </span>
          );
        })}
      </div>
    </div>
  );
}
