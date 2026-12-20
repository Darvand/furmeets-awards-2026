import { useMemo } from 'react';
import { Crown, Gift, Trophy } from 'lucide-react';
import type { Category, EventConfig, LiveState, Participant, VotesMap } from '../types';
import { Avatar } from './Avatar';
import { tallyVotes } from '../lib/sync';
import { tiedForFirst } from '../lib/voting';
import { canonicalId, displayName } from '../lib/names';

interface Props {
  config: EventConfig;
  live: LiveState;
  votes: VotesMap;
  winnerImages: Record<string, string>;
}

const SECTIONS: { type: Category['type']; title: string; emoji: string }[] = [
  { type: 'objective', title: 'Premios del grupo', emoji: '📊' },
  { type: 'recognition', title: 'Premios del Consejo', emoji: '⚖️' },
  { type: 'live_vote', title: 'Votaciones en vivo', emoji: '🗳️' },
];

/** Resultado final de una votación en vivo: la última ronda (desempate) si existe. */
function finalTally(votes: VotesMap, categoryId: string) {
  let key = categoryId;
  for (let r = 1; r <= 9; r++) {
    const k = `${categoryId}__r${r}`;
    if (votes[k] && Object.keys(votes[k]).length > 0) key = k;
  }
  const t = tallyVotes(votes[key]);
  const base = tallyVotes(votes[categoryId]);
  return { ...t, key, base };
}

function Person({ p, size, fallback }: { p?: Participant; size: 'sm' | 'md' | 'xl' | '2xl'; fallback: string }) {
  return (
    <Avatar
      name={p?.name ?? fallback}
      avatarUrl={p?.avatarUrl}
      emoji={p?.emoji ?? '🐾'}
      color={p?.color ?? '#f59e0b'}
      size={size}
    />
  );
}

export function SummaryView({ config, live, votes, winnerImages }: Props) {
  const byId = useMemo(() => new Map(config.participants.map((p) => [p.id, p])), [config.participants]);
  const name = (id: string) => byId.get(id)?.name ?? id;

  // Orden de la gala: el de los slides.
  const categories = useMemo(() => {
    const seen = new Set<string>();
    const out: Category[] = [];
    for (const s of config.slides) {
      if (s.kind !== 'category' || !s.categoryId || seen.has(s.categoryId)) continue;
      const c = config.categories.find((x) => x.id === s.categoryId);
      if (c) {
        seen.add(c.id);
        out.push(c);
      }
    }
    return out;
  }, [config.slides, config.categories]);

  const raffleWinners = live.raffleWinners ?? [];

  // Tops: premios ganados y nominaciones (nominados del Consejo + top 5 de cada votación en vivo).
  const { topWins, topNoms } = useMemo(() => {
    const wins = new Map<string, number>();
    const noms = new Map<string, number>();
    const add = (m: Map<string, number>, id?: string) => {
      if (!id) return;
      const k = canonicalId(id);
      m.set(k, (m.get(k) ?? 0) + 1);
    };
    for (const c of categories) {
      if (c.type === 'objective') {
        const list = [...(c.entries ?? [])].sort((a, b) => (c.lowerIsBetter ? a.value - b.value : b.value - a.value));
        add(wins, list[0]?.participantId);
      } else if (c.type === 'recognition') {
        add(wins, c.winnerId);
        (c.nominees ?? []).forEach((id) => add(noms, id));
      } else {
        const t = finalTally(votes, c.id);
        if (t.total === 0) continue;
        if (tiedForFirst(t.sorted).length === 0) add(wins, t.sorted[0]?.candidateId);
        // nominados: los 5 más votados de la primera ronda
        t.base.sorted.slice(0, 5).forEach((x) => add(noms, x.candidateId));
      }
    }
    const rank = (m: Map<string, number>) => {
      const all = [...m.entries()].sort((a, b) => b[1] - a[1] || name(a[0]).localeCompare(name(b[0])));
      const rows = all.slice(0, 5);
      const last = rows[rows.length - 1]?.[1];
      // cuántos más empatan con el último puesto y quedaron fuera
      const tiedMore = last === undefined ? 0 : all.slice(5).filter(([, n]) => n === last).length;
      return { rows, tiedMore, last: last ?? 0 };
    };
    return { topWins: rank(wins), topNoms: rank(noms) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categories, votes, byId]);

  const renderObjective = (c: Category) => {
    const list = [...(c.entries ?? [])].sort((a, b) => (c.lowerIsBetter ? a.value - b.value : b.value - a.value));
    const w = list[0];
    if (!w) return <p className="text-white/50 text-sm">Sin datos.</p>;
    const unit = c.statUnit ?? '';
    return (
      <>
        <Winner p={byId.get(w.participantId)} fallback={w.participantId} sub={`${w.value.toLocaleString('es-ES')} ${unit}`.trim()} />
        {list.length > 1 && (
          <ol className="mt-4 grid sm:grid-cols-2 gap-x-6 gap-y-1 text-sm text-white/70">
            {list.slice(1, 6).map((e, i) => (
              <li key={e.participantId} className="flex justify-between gap-3 border-b border-white/10 py-1">
                <span>
                  {i + 2}. {name(e.participantId)}
                </span>
                <span className="font-semibold text-white/85">
                  {e.value.toLocaleString('es-ES')} {unit}
                </span>
              </li>
            ))}
          </ol>
        )}
      </>
    );
  };

  const renderRecognition = (c: Category) => {
    const winner = c.winnerId ? byId.get(c.winnerId) : undefined;
    const img = winnerImages[c.id];
    const status =
      c.winnerStatus === 'unanimous'
        ? 'Ganador unánime'
        : c.winnerStatus === 'tiebreaker'
          ? 'Ganador por desempate'
          : undefined;
    return (
      <>
        {img && <img src={img} alt="" className="w-full aspect-video object-cover rounded-2xl border border-amber-300/40 mb-4" />}
        {winner ? (
          <Winner p={winner} fallback={c.winnerId ?? ''} sub={status} />
        ) : (
          <p className="text-white/60 text-sm">
            {c.winnerStatus === 'no_consensus' ? 'Sin consenso del Consejo.' : 'Sin ganador definido.'}
          </p>
        )}
        {c.judgeNote && <p className="mt-3 text-sm italic text-amber-100/80">“{c.judgeNote}”</p>}
        {(c.nominees?.length ?? 0) > 0 && (
          <div className="mt-4">
            <div className="text-[11px] uppercase tracking-widest text-white/45 mb-1.5">Nominados</div>
            <div className="flex flex-wrap gap-1.5">
              {c.nominees!.map((id) => (
                <span
                  key={id}
                  className={`px-2.5 py-1 rounded-full text-xs font-semibold border ${
                    id === c.winnerId
                      ? 'bg-amber-400 text-[#1a1004] border-amber-300'
                      : 'bg-white/5 text-white/75 border-white/10'
                  }`}
                >
                  {id === c.winnerId && '🏆 '}
                  {name(id)}
                </span>
              ))}
            </div>
          </div>
        )}
      </>
    );
  };

  const renderLive = (c: Category) => {
    const t = finalTally(votes, c.id);
    if (t.total === 0) return <p className="text-white/50 text-sm">Sin votos registrados.</p>;
    const tied = tiedForFirst(t.sorted);
    const top = t.sorted[0];
    return (
      <>
        {tied.length > 1 ? (
          <div>
            <div className="text-amber-300 font-bold mb-2">Empate en el primer lugar</div>
            <div className="flex flex-wrap gap-3">
              {tied.map((id) => (
                <div key={id} className="flex items-center gap-2">
                  <Person p={byId.get(id)} size="md" fallback={id} />
                  <span className="font-display font-bold text-lg">{name(id)}</span>
                </div>
              ))}
            </div>
            <div className="text-white/60 text-sm mt-1">{top.count} votos cada uno</div>
          </div>
        ) : (
          <Winner
            p={byId.get(top.candidateId)}
            fallback={top.candidateId}
            sub={`${top.count} voto${top.count === 1 ? '' : 's'} · ${Math.round(top.percent)}%`}
          />
        )}
        {t.sorted.length > 1 && (
          <ol className="mt-4 grid sm:grid-cols-2 gap-x-6 gap-y-1 text-sm text-white/70">
            {t.sorted.slice(1, 5).map((s, i) => (
              <li key={s.candidateId} className="flex justify-between gap-3 border-b border-white/10 py-1">
                <span>
                  {i + 2}. {name(s.candidateId)}
                </span>
                <span className="font-semibold text-white/85">
                  {s.count} voto{s.count === 1 ? '' : 's'}
                </span>
              </li>
            ))}
          </ol>
        )}
        <div className="text-[11px] text-white/40 mt-2">
          {t.total} votos{t.key !== c.id ? ' (ronda de desempate)' : ''}
        </div>
      </>
    );
  };

  return (
    <div className="gala-bg min-h-screen text-white">
      <header className="text-center px-4 pt-10 pb-6">
        <div className="text-5xl">🏆</div>
        <h1 className="font-display font-black text-4xl sm:text-6xl text-gold-gradient mt-2">{config.eventTitle}</h1>
        <p className="text-white/70 mt-1">Resumen de la gala</p>
        <nav className="flex flex-wrap justify-center gap-2 mt-5 text-xs font-bold">
          {SECTIONS.map((s) => (
            <a key={s.type} href={`#sec-${s.type}`} className="glass px-3 py-1.5 rounded-full">
              {s.emoji} {s.title}
            </a>
          ))}
          {raffleWinners.length > 0 && (
            <a href="#sec-raffle" className="glass px-3 py-1.5 rounded-full">
              🎁 Sorteos
            </a>
          )}
        </nav>
      </header>

      <main className="max-w-5xl mx-auto px-4 pb-16 space-y-12">
        {SECTIONS.map((sec) => {
          const list = categories.filter((c) => c.type === sec.type);
          if (list.length === 0) return null;
          return (
            <section key={sec.type} id={`sec-${sec.type}`}>
              {sec.type === 'recognition' && winnerImages['judges'] && (
                <figure className="mb-8">
                  <img
                    src={winnerImages['judges']}
                    alt="El Consejo de Jurados"
                    className="w-full aspect-video object-cover rounded-3xl border-2 border-amber-300/50 shadow-[0_0_60px_rgba(251,191,36,0.2)]"
                  />
                  <figcaption className="text-center mt-3 text-white/75 text-sm">
                    <b className="text-amber-200">El Consejo de Jurados</b>
                    {config.judges.length > 0 && <> · {config.judges.slice(0, 5).map((j) => j.name).join(' · ')}</>}
                  </figcaption>
                </figure>
              )}
              <h2 className="font-display font-black text-2xl sm:text-3xl mb-4 flex items-center gap-2">
                <span>{sec.emoji}</span> {sec.title}
              </h2>
              <div className={`grid gap-4 ${sec.type === 'recognition' ? 'md:grid-cols-2' : 'md:grid-cols-2'}`}>
                {list.map((c) => (
                  <article
                    key={c.id}
                    className="glass rounded-3xl p-5 border border-white/10"
                    style={{ borderTop: `3px solid ${c.accentColor}` }}
                  >
                    <h3 className="font-display font-extrabold text-lg mb-3 flex items-center gap-2">
                      <span className="text-2xl">{c.emoji}</span> {c.title}
                    </h3>
                    {c.type === 'objective' && renderObjective(c)}
                    {c.type === 'recognition' && renderRecognition(c)}
                    {c.type === 'live_vote' && renderLive(c)}
                  </article>
                ))}
              </div>
            </section>
          );
        })}

        {(topWins.rows.length > 0 || topNoms.rows.length > 0) && (
          <section id="sec-tops">
            <h2 className="font-display font-black text-xl sm:text-2xl mb-3 flex items-center gap-2">
              <Trophy className="w-6 h-6 text-amber-300" /> Los más destacados
            </h2>
            <div className="grid sm:grid-cols-2 gap-4">
              {[
                { title: '🏆 Más premios ganados', ...topWins, unit: 'premio' },
                { title: '⭐ Más nominaciones', ...topNoms, unit: 'nominación' },
              ].map((t) => (
                <div key={t.title} className="glass rounded-3xl p-4">
                  <div className="font-display font-bold text-sm text-amber-300 mb-2">{t.title}</div>
                  {t.rows.length === 0 ? (
                    <p className="text-white/50 text-sm">Sin datos.</p>
                  ) : (
                    <ol className="space-y-1.5">
                      {t.rows.map(([id, n], i) => (
                        <li key={id} className="flex items-center gap-2.5 text-sm">
                          <span className="w-5 text-white/45 font-bold">{i + 1}</span>
                          <Person p={byId.get(id)} size="sm" fallback={id} />
                          <span className="flex-1 min-w-0 truncate font-semibold">{name(id)}</span>
                          <span className="font-bold text-amber-200">
                            {n} {t.unit === 'nominación' && n !== 1 ? 'nominacion' : t.unit}
                            {n === 1 ? '' : t.unit === 'nominación' ? 'es' : 's'}
                          </span>
                        </li>
                      ))}
                    </ol>
                  )}
                  {t.tiedMore > 0 && (
                    <p className="text-[11px] text-white/45 mt-2">
                      + {t.tiedMore} más empatados con {t.last}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {raffleWinners.length > 0 && (
          <section id="sec-raffle">
            <h2 className="font-display font-black text-2xl sm:text-3xl mb-4 flex items-center gap-2">
              <Gift className="w-7 h-7 text-amber-300" /> Sorteos sorpresa
            </h2>
            <div className="glass rounded-3xl p-5 grid sm:grid-cols-2 gap-2">
              {[...raffleWinners]
                .sort((a, b) => a.no - b.no)
                .map((w, i) => (
                  <div key={`${w.t}-${i}`} className="flex justify-between border-b border-white/10 py-1.5">
                    <span className="text-white/70">Premio #{w.no}</span>
                    <b className="text-amber-200">{displayName(w.n)}</b>
                  </div>
                ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

function Winner({ p, fallback, sub }: { p?: Participant; fallback: string; sub?: string }) {
  return (
    <div className="flex items-center gap-4">
      <div className="relative shrink-0">
        <Person p={p} size="xl" fallback={fallback} />
        <Crown className="absolute -top-3 -right-2 w-7 h-7 text-amber-300 rotate-12" />
      </div>
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-widest text-amber-300">
          <Trophy className="w-3.5 h-3.5" /> Ganador
        </div>
        <div className="font-display font-black text-3xl sm:text-4xl text-gold-gradient leading-tight break-words">
          {p?.name ?? fallback}
        </div>
        {sub && <div className="text-lg font-bold text-white/85">{sub}</div>}
      </div>
    </div>
  );
}
