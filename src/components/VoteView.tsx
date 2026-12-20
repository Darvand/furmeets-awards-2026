import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  MessageCircle,
  Clock,
  LogOut,
  Search,
  Shield,
  Sparkles,
  Tv,
  Users,
  Vote,
  X,
} from 'lucide-react';
import type { Category, EventConfig, LiveState, Participant, PresenceMap, SocialPost, VotesMap } from '../types';
import {
  clearMyProfile,
  getActivePresenceCount,
  getOrCreateVoterToken,
  getTelegramUser,
  loadMyProfile,
  saveMyProfile,
  tallyVotes,
  type StoredProfile,
} from '../lib/sync';
import { fireMiniBurst } from '../lib/confetti';
import { activeCandidates, matchesSearch, voteKey } from '../lib/voting';
import { fileToAvatarDataUrl } from '../lib/image';
import { MAX_POST_LEN, newPostId, type SocialState } from '../lib/social';
import { Composer, EmoteBar, PostCard } from './SocialParts';
import { raffleDone } from '../lib/raffle';
import { Avatar } from './Avatar';

interface VoteViewProps {
  config: EventConfig;
  live: LiveState;
  votes: VotesMap;
  presence: PresenceMap;
  onCastVote: (categoryId: string, voterToken: string, candidateId: string) => void;
  onChangeAvatar: (participantId: string, dataUrl: string | null) => void;
  social: SocialState;
  onPostSocial: (kind: 'comments' | 'moments', post: SocialPost) => void;
  onReactMoment: (id: string, emoji: string) => void;
  onReactWinner: (key: string, emoji: string) => void;
  onSendPresence: (token: string, profile: StoredProfile) => void;
  onSwitchMode: (mode: 'tv' | 'host') => void;
}

export function VoteView({
  config,
  live,
  votes,
  presence,
  onCastVote,
  onChangeAvatar,
  social,
  onPostSocial,
  onReactMoment,
  onReactWinner,
  onSendPresence,
  onSwitchMode,
}: VoteViewProps) {
  const voterToken = useMemo(() => getOrCreateVoterToken(), []);
  const [profile, setProfile] = useState<StoredProfile | null>(() => loadMyProfile());
  const [manualName, setManualName] = useState('');
  const [manualTelegram, setManualTelegram] = useState('');
  const [manualSpecies, setManualSpecies] = useState('');
  const [nowMs, setNowMs] = useState(Date.now());
  const [justVotedId, setJustVotedId] = useState<string | null>(null);
  const [candidateQuery, setCandidateQuery] = useState('');
  const [rosterQuery, setRosterQuery] = useState('');
  const [photoSheet, setPhotoSheet] = useState<{ preview: string | null; busy: boolean; error: string | null } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [commentSent, setCommentSent] = useState(false);
  const inTelegram = useMemo(() => !!getTelegramUser(), []);

  // Auto-detect Telegram Mini App user if available
  useEffect(() => {
    const tg = getTelegramUser();
    if (tg && !profile) {
      const matched = config.participants.find(
        (p) =>
          (p.tgId && p.tgId === String(tg.id)) ||
          (tg.username && p.telegram?.replace('@', '').toLowerCase() === tg.username.toLowerCase())
      );
      const next: StoredProfile = {
        participantId: matched?.id,
        name: matched?.name ?? [tg.first_name, tg.last_name].filter(Boolean).join(' '),
        telegram: tg.username ? `@${tg.username}` : matched?.telegram,
        species: matched?.species,
        photoUrl: tg.photo_url ?? matched?.avatarUrl,
        source: 'telegram',
      };
      saveMyProfile(next);
      setProfile(next);
    }
  }, [config.participants, profile]);

  // Send presence heartbeat
  useEffect(() => {
    if (!profile) return;
    onSendPresence(voterToken, profile);
    const id = window.setInterval(() => {
      onSendPresence(voterToken, profile);
    }, 15000);
    return () => clearInterval(id);
  }, [profile, voterToken, onSendPresence]);

  // Live countdown ticker
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 200);
    return () => clearInterval(id);
  }, []);

  const slide = config.slides[live.currentSlideIndex] ?? config.slides[0];
  const category = useMemo<Category | undefined>(
    () => (slide?.kind === 'category' ? config.categories.find((c) => c.id === slide.categoryId) : undefined),
    [slide, config.categories]
  );

  const remainingMs =
    live.votingStatus === 'open' && live.votingEndsAt
      ? Math.max(0, live.votingEndsAt - nowMs)
      : Math.max(0, live.votingRemainingMs);
  const remainingSec = Math.ceil(remainingMs / 1000);

  const activeKey = category ? voteKey(category.id, live) : '';
  const isRunoff = !!category && activeKey !== category.id;
  const myVote = category ? votes[activeKey]?.[voterToken] : undefined;
  const { total: totalVotes } = useMemo(
    () => tallyVotes(category ? votes[activeKey] : undefined),
    [category, votes, activeKey]
  );
  const raffleLive = slide?.kind === 'raffle' && live.raffle?.slideId === slide.id ? live.raffle : undefined;
  const iWonRaffle = !!raffleLive && raffleDone(raffleLive, nowMs) && raffleLive.winnerToken === voterToken;
  const connectedCount = Math.max(getActivePresenceCount(presence), Object.keys(presence).length, totalVotes, 1);
  const progressPct = Math.min(100, Math.round((totalVotes / connectedCount) * 100));

  const pickFromRoster = (p: Participant) => {
    const next: StoredProfile = {
      participantId: p.id,
      name: p.name,
      telegram: p.telegram,
      species: p.species,
      photoUrl: p.avatarUrl,
      source: 'roster',
    };
    saveMyProfile(next);
    setProfile(next);
    onSendPresence(voterToken, next);
  };

  const submitManualProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualName.trim()) return;
    const next: StoredProfile = {
      name: manualName.trim(),
      telegram: manualTelegram.trim()
        ? manualTelegram.trim().startsWith('@')
          ? manualTelegram.trim()
          : `@${manualTelegram.trim()}`
        : undefined,
      species: manualSpecies.trim() || undefined,
      source: 'manual',
    };
    saveMyProfile(next);
    setProfile(next);
    onSendPresence(voterToken, next);
  };

  const myParticipant = profile?.participantId
    ? config.participants.find((p) => p.id === profile.participantId)
    : undefined;
  const myAvatar = myParticipant?.avatarUrl ?? profile?.photoUrl;

  const onPickPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoSheet({ preview: null, busy: true, error: null });
    try {
      setPhotoSheet({ preview: await fileToAvatarDataUrl(file), busy: false, error: null });
    } catch {
      setPhotoSheet({ preview: null, busy: false, error: 'No pude leer esa imagen. Prueba con otra.' });
    }
  };

  const savePhoto = () => {
    if (!profile || !photoSheet?.preview) return;
    const next: StoredProfile = { ...profile, photoUrl: photoSheet.preview };
    saveMyProfile(next);
    setProfile(next);
    if (profile.participantId) onChangeAvatar(profile.participantId, photoSheet.preview);
    setPhotoSheet(null);
  };

  const restorePhoto = () => {
    if (!profile) return;
    const next: StoredProfile = { ...profile, photoUrl: undefined };
    saveMyProfile(next);
    setProfile(next);
    if (profile.participantId) onChangeAvatar(profile.participantId, null);
    setPhotoSheet(null);
  };

  const participantMap = useMemo(() => new Map(config.participants.map((p) => [p.id, p])), [config.participants]);
  const sendPost = (kind: 'comments' | 'moments', text: string) => {
    if (!profile) return;
    onPostSocial(kind, {
      id: newPostId(),
      ts: Date.now(),
      token: voterToken,
      pid: profile.participantId,
      name: profile.name,
      text,
    });
  };

  const handleVote = (candidateId: string) => {
    if (!category || live.votingStatus !== 'open') return;
    onCastVote(activeKey, voterToken, candidateId);
    setJustVotedId(candidateId);
    fireMiniBurst();
  };

  // Profile onboarding screen
  if (!profile) {
    return (
      <div className="gala-bg min-h-screen text-white p-4 pb-10">
        <div className="max-w-md mx-auto space-y-5 pt-4">
          <div className="text-center space-y-2">
            <div className="inline-flex items-center gap-1.5 glass px-3.5 py-1 rounded-full text-xs font-bold uppercase tracking-widest text-amber-300 border-amber-400/35">
              <Sparkles className="w-3.5 h-3.5" />
              {config.eventTitle}
            </div>
            <h1 className="font-display font-black text-3xl text-gold-gradient">
              ¡Bienvenido a la Gala!
            </h1>
            <p className="text-sm text-white/70">
              Identifícate una sola vez para unirte a la sala. Tus votos en vivo serán{' '}
              <span className="text-emerald-300 font-semibold">100% anónimos</span>.
            </p>
          </div>

          {/* Roster picker */}
          <div className="glass rounded-3xl p-4 space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-widest text-cyan-300">
              ¿Están en la lista? Toca tu perfil
            </h2>
            <SearchBox value={rosterQuery} onChange={setRosterQuery} />
            <div className="grid grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
              {config.participants.filter((p) => matchesSearch(p, rosterQuery)).map((p) => (
                <button
                  key={p.id}
                  onClick={() => pickFromRoster(p)}
                  className="glass rounded-2xl p-2.5 flex items-center gap-2.5 text-left hover:border-amber-400/60 hover:bg-white/10 transition active:scale-95 cursor-pointer"
                >
                  <Avatar name={p.name} avatarUrl={p.avatarUrl} emoji={p.emoji} color={p.color} size="xs" />
                  <div className="min-w-0">
                    <div className="text-sm font-bold truncate">{p.name}</div>
                    <div className="text-[10px] text-white/50 truncate">{p.species ?? p.telegram ?? ''}</div>
                  </div>
                </button>
              ))}
              {config.participants.every((p) => !matchesSearch(p, rosterQuery)) && (
                <p className="col-span-2 text-center text-xs text-white/50 py-3">Sin resultados</p>
              )}
            </div>
          </div>

          {/* Manual fallback */}
          <form onSubmit={submitManualProfile} className="glass rounded-3xl p-4 space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-widest text-amber-300">
              O entra rápido con tu nombre
            </h2>
            <input
              type="text"
              required
              placeholder="Tu nombre o fursona"
              value={manualName}
              onChange={(e) => setManualName(e.target.value)}
              className="w-full rounded-xl bg-white/10 border border-white/15 px-3.5 py-2.5 text-sm outline-none focus:border-amber-400"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                placeholder="@telegram (opcional)"
                value={manualTelegram}
                onChange={(e) => setManualTelegram(e.target.value)}
                className="w-full rounded-xl bg-white/10 border border-white/15 px-3 py-2 text-sm outline-none focus:border-amber-400"
              />
              <input
                type="text"
                placeholder="Especie (opcional)"
                value={manualSpecies}
                onChange={(e) => setManualSpecies(e.target.value)}
                className="w-full rounded-xl bg-white/10 border border-white/15 px-3 py-2 text-sm outline-none focus:border-amber-400"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-xl py-3 font-display font-bold text-sm bg-gradient-to-r from-amber-400 to-amber-500 text-[#1a1004] shadow-lg active:scale-98 transition cursor-pointer"
            >
              Entrar a los Furros Awards
            </button>
          </form>

          <div className="flex items-center justify-center gap-4 pt-2">
            <button
              onClick={() => onSwitchMode('tv')}
              className="text-xs text-white/50 hover:text-white inline-flex items-center gap-1 cursor-pointer"
            >
              <Tv className="w-3.5 h-3.5" /> Ver pantalla TV
            </button>
            <button
              onClick={() => onSwitchMode('host')}
              className="text-xs text-white/50 hover:text-amber-300 inline-flex items-center gap-1 cursor-pointer"
            >
              <Shield className="w-3.5 h-3.5" /> Soy Host
            </button>
          </div>
        </div>
      </div>
    );
  }

  const candidateList: Participant[] =
    category && category.type === 'live_vote' ? activeCandidates(category, live, config.participants) : [];
  const filteredCandidates = candidateList.filter((p) => matchesSearch(p, candidateQuery));

  return (
    <div className="gala-bg min-h-screen text-white p-4 pb-28 flex flex-col">
      {/* Compact top bar */}
      <header className="max-w-md mx-auto w-full flex items-center justify-between gap-2 pb-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="relative shrink-0">
            <Avatar
              name={profile.name}
              avatarUrl={myAvatar}
              emoji={myParticipant?.emoji ?? '🐾'}
              color={myParticipant?.color ?? '#a855f7'}
              size="sm"
            />
            <button
              onClick={() => setPhotoSheet({ preview: null, busy: false, error: null })}
              aria-label="Cambiar mi foto de perfil"
              className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-amber-400 text-[#1a1004] flex items-center justify-center shadow-lg cursor-pointer active:scale-90"
            >
              <Camera className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold truncate flex items-center gap-1.5">
              {profile.name}
              {profile.source === 'telegram' && (
                <span className="text-[9px] px-1.5 py-0.5 rounded bg-sky-500/25 text-sky-300 uppercase">TG</span>
              )}
            </div>
            <div className="text-[11px] text-white/50 truncate">Sala {config.roomCode}</div>
          </div>
        </div>
        {/* Con Telegram el perfil viene de la cuenta: no se puede cambiar de identidad. */}
        {profile.source !== 'telegram' && !inTelegram && (
          <button
            onClick={() => {
              clearMyProfile();
              setProfile(null);
            }}
            className="glass px-2.5 py-1.5 rounded-full text-[11px] text-white/60 hover:text-white inline-flex items-center gap-1 cursor-pointer"
          >
            <LogOut className="w-3 h-3" /> Cambiar
          </button>
        )}
      </header>

      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onPickPhoto} />

      {photoSheet && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center p-4"
          onClick={() => setPhotoSheet(null)}
        >
          <div
            className="glass rounded-3xl p-5 w-full max-w-sm space-y-4 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display font-black text-lg">Tu foto de perfil</h2>
              <button onClick={() => setPhotoSheet(null)} aria-label="Cerrar" className="text-white/60 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex justify-center">
              <Avatar
                name={profile.name}
                avatarUrl={photoSheet.preview ?? myAvatar}
                emoji={myParticipant?.emoji ?? '🐾'}
                color={myParticipant?.color ?? '#a855f7'}
                size="xl"
                glow={!!photoSheet.preview}
              />
            </div>
            {photoSheet.error && <p className="text-xs text-rose-300">{photoSheet.error}</p>}
            {!profile.participantId && (
              <p className="text-[11px] text-white/50">
                Solo se verá en tu celular: no estás vinculado a un perfil de la lista de la gala.
              </p>
            )}
            <div className="space-y-2">
              <button
                onClick={() => fileRef.current?.click()}
                disabled={photoSheet.busy}
                className="w-full glass py-3 rounded-xl text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Camera className="w-4 h-4" /> {photoSheet.preview ? 'Elegir otra' : 'Elegir una foto'}
              </button>
              {photoSheet.preview && (
                <button
                  onClick={savePhoto}
                  className="w-full py-3 rounded-xl font-display font-bold text-sm bg-gradient-to-r from-amber-400 to-amber-500 text-[#1a1004] cursor-pointer"
                >
                  Guardar foto
                </button>
              )}
              {(profile.photoUrl || myParticipant) && (
                <button
                  onClick={restorePhoto}
                  className="w-full text-xs text-white/55 hover:text-white py-1.5 cursor-pointer"
                >
                  Volver a mi foto original
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <main className="max-w-md mx-auto w-full flex-1 flex flex-col gap-4">
        {/* LIVE VOTING OPEN */}
        {category?.type === 'live_vote' && live.categoryStage === 'voting' && (
          <div className="space-y-4 animate-pop-in">
            <div className="glass-gold rounded-3xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-amber-200">
                  <Vote className="w-4 h-4" /> Votación en vivo
                </span>
                <span
                  className={`inline-flex items-center gap-1 font-display font-black text-lg ${
                    remainingSec <= 10 ? 'text-rose-300 animate-pulse' : 'text-cyan-200'
                  }`}
                >
                  <Clock className="w-4 h-4" /> {remainingSec}s
                </span>
              </div>
              <div>
                {isRunoff && (
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-500/25 border border-rose-400/50 text-[11px] font-extrabold uppercase tracking-wider text-rose-200">
                    ⚔️ Desempate · solo los empatados
                  </div>
                )}
                <h1 className="font-display font-black text-2xl leading-tight">
                  {category.emoji} {category.title}
                </h1>
                <p className="text-xs text-white/75 mt-1">
                  Elige a tu favorito. Tu voto es <span className="text-emerald-300 font-semibold">anónimo</span>.
                </p>
              </div>
              {/* Progress bar */}
              <div className="space-y-1">
                <div className="h-2.5 rounded-full bg-black/30 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${progressPct}%`,
                      background: 'linear-gradient(90deg, #22d3ee, #a855f7, #fbbf24)',
                    }}
                  />
                </div>
                <div className="flex justify-between text-[11px] text-white/70 font-semibold">
                  <span>{totalVotes} votos recibidos</span>
                  <span>{progressPct}%</span>
                </div>
              </div>
            </div>

            {myVote ? (
              <div className="glass rounded-3xl p-6 text-center space-y-3 border border-emerald-400/40">
                <CheckCircle2 className="w-14 h-14 text-emerald-400 mx-auto" />
                <div className="font-display font-black text-2xl text-emerald-200">
                  ¡Voto registrado!
                </div>
                <p className="text-sm text-white/70">
                  Gracias por participar de forma anónima. Mira el televisor para el conteo y ganador.
                </p>
                {live.votingStatus === 'open' && justVotedId && (
                  <p className="text-[11px] text-white/45">
                    Puedes cambiar tu voto antes de que termine el reloj si quieres.
                  </p>
                )}
              </div>
            ) : null}

            {live.votingStatus === 'open' && candidateList.length > 8 && (
              <SearchBox
                value={candidateQuery}
                onChange={setCandidateQuery}
                placeholder="Buscar por nombre o @usuario"
                count={filteredCandidates.length}
              />
            )}

            {live.votingStatus === 'open' ? (
              <div className="grid grid-cols-2 gap-2.5">
                {filteredCandidates.length === 0 && (
                  <p className="col-span-2 text-center text-sm text-white/55 py-6">
                    Nadie coincide con “{candidateQuery}”
                  </p>
                )}
                {filteredCandidates.map((p) => {
                  const selected = myVote === p.id;
                  return (
                    <button
                      key={p.id}
                      onClick={() => handleVote(p.id)}
                      className={`glass rounded-2xl p-3 flex flex-col items-center text-center gap-2 transition active:scale-95 cursor-pointer border ${
                        selected
                          ? 'border-amber-400 bg-amber-400/20 shadow-[0_0_24px_rgba(251,191,36,0.35)]'
                          : 'border-white/10 hover:border-fuchsia-400/50'
                      }`}
                    >
                      <Avatar
                        name={p.name}
                        avatarUrl={p.avatarUrl}
                        emoji={p.emoji}
                        color={p.color}
                        size="md"
                        glow={selected}
                      />
                      <div className="min-w-0 w-full">
                        <div className="font-display font-bold text-base truncate">{p.name}</div>
                        {p.species && (
                          <div className="text-[10px] text-white/55 truncate">{p.species}</div>
                        )}
                      </div>
                      {selected && (
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                          ✓ Tu voto
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="glass rounded-2xl p-4 text-center text-sm text-amber-200 font-semibold">
                {live.votingStatus === 'paused'
                  ? '⏸️ Votación en pausa momentánea'
                  : '⏳ Esperando a que el Host abra la votación'}
              </div>
            )}
          </div>
        )}

        {/* SU MOMENTO DEL AÑO */}
        {slide?.kind === 'moment' && (
          <div className="space-y-4 animate-pop-in">
            <div className="glass-gold rounded-3xl p-4 space-y-3">
              <div>
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-200">✨ En vivo</div>
                <h1 className="font-display font-black text-2xl leading-tight">Su momento del año</h1>
                <p className="text-xs text-white/75 mt-1">
                  Cuéntanos tu momento favorito de 2026 y reacciona a los de los demás.
                </p>
              </div>
              <Composer
                placeholder="Mi momento del año fue..."
                buttonLabel="Publicar mi momento"
                onSend={(t) => sendPost('moments', t)}
              />
            </div>
            <div className="space-y-2.5">
              {social.moments.length === 0 && (
                <p className="text-center text-sm text-white/50 py-4">Sé el primero en compartir un momento ✨</p>
              )}
              {[...social.moments].reverse().map((m) => (
                <PostCard
                  key={m.id}
                  post={m}
                  participants={participantMap}
                  spotlighted={live.spotlightMomentId === m.id}
                  onReact={(e) => onReactMoment(m.id, e)}
                />
              ))}
            </div>
          </div>
        )}

        {/* WAITING / WATCHING TV */}
        {!(category?.type === 'live_vote' && live.categoryStage === 'voting') && slide?.kind !== 'moment' && (
          <div className="flex-1 flex flex-col items-center justify-center text-center gap-5 py-8 animate-pop-in">
            <div className="w-24 h-24 rounded-full glass flex items-center justify-center text-5xl animate-float-slow border-amber-400/35">
              {category ? category.emoji : slide?.emoji ?? '🏆'}
            </div>
            <div className="space-y-2">
              <div className="text-xs font-extrabold uppercase tracking-[0.22em] text-amber-300">
                {category ? category.title : slide?.title ?? config.eventTitle}
              </div>
              {iWonRaffle && (
                <div className="glass-gold rounded-2xl px-5 py-3 font-display font-black text-xl text-gold-gradient animate-winner">
                  🎉 ¡GANASTE EL PREMIO #{raffleLive?.no}! 🎁
                  <div className="text-xs font-semibold text-white/75 pt-1">Avisa al anfitrión para reclamarlo</div>
                </div>
              )}
              <h2 className="font-display font-black text-2xl">
                {slide?.kind === 'raffle' ? '¡Sorteo en pantalla! 🎁' : '¡Atento a la pantalla!'}
              </h2>
              <p className="text-sm text-white/70 max-w-xs mx-auto leading-relaxed">
                {slide?.kind === 'raffle'
                  ? 'Estás participando por estar conectado. ¡Mantén esta pantalla abierta!'
                  : category?.type === 'live_vote' && live.categoryStage === 'winner'
                  ? '¡Ya se reveló el ganador en el televisor! 🎉'
                  : category?.type === 'live_vote'
                  ? 'En segundos se abrirá la votación anónima aquí mismo en tu celular.'
                  : 'Disfruta la presentación. Cuando toque una categoría de votación en vivo, te aparecerán las opciones aquí.'}
              </p>
            </div>
            <div className="glass px-4 py-2 rounded-full inline-flex items-center gap-2 text-xs text-cyan-200">
              <Users className="w-3.5 h-3.5" />
              {connectedCount} furros conectados en sala
            </div>
            {slide?.kind === 'category' && category && live.categoryStage === 'winner' && (
              <div className="w-full space-y-2">
                <div className="text-xs font-extrabold uppercase tracking-[0.2em] text-amber-300">
                  ¡Reacciona al ganador!
                </div>
                <EmoteBar
                  counts={social.winner.key === voteKey(category.id, live) ? social.winner.counts : {}}
                  onReact={(e) => onReactWinner(voteKey(category.id, live), e)}
                />
              </div>
            )}
          </div>
        )}
      </main>

      {commentSent && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 glass px-4 py-2 rounded-full text-xs font-bold text-emerald-300">
          Comentario enviado ✓
        </div>
      )}

      <footer className="max-w-md mx-auto w-full flex items-center justify-center gap-5 pt-4 text-[11px] text-white/40">
        <button onClick={() => onSwitchMode('tv')} className="hover:text-white inline-flex items-center gap-1 cursor-pointer">
          <Tv className="w-3.5 h-3.5" /> TV
        </button>
        <button onClick={() => onSwitchMode('host')} className="hover:text-amber-300 inline-flex items-center gap-1 cursor-pointer">
          <Shield className="w-3.5 h-3.5" /> Panel Host
        </button>
      </footer>

      <ChatBar
        onSend={(t) => {
          sendPost('comments', t);
          setCommentSent(true);
          window.setTimeout(() => setCommentSent(false), 2500);
        }}
      />
    </div>
  );
}

/** Barra fija abajo: siempre disponible para escribir al chat en vivo de la TV. */
function ChatBar({ onSend }: { onSend: (text: string) => void }) {
  const [text, setText] = useState('');
  const [wait, setWait] = useState(false);
  const clean = text.trim();
  const send = () => {
    if (!clean || wait) return;
    onSend(clean.slice(0, MAX_POST_LEN));
    setText('');
    setWait(true);
    window.setTimeout(() => setWait(false), 4000);
  };
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 px-3 pb-3 pt-2 bg-gradient-to-t from-[#0b0818] via-[#0b0818]/95 to-transparent">
      <div className="max-w-md mx-auto flex items-center gap-2 glass rounded-2xl pl-3 pr-1.5 py-1.5 border border-white/15">
        <MessageCircle className="w-4 h-4 text-amber-300/80 shrink-0" />
        <input
          value={text}
          maxLength={MAX_POST_LEN}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') send();
          }}
          placeholder="Escribe al chat en vivo de la TV…"
          enterKeyHint="send"
          className="flex-1 min-w-0 bg-transparent outline-none text-sm placeholder:text-white/40 py-1.5"
        />
        <button
          onClick={send}
          disabled={!clean || wait}
          aria-label="Enviar comentario"
          className="shrink-0 px-3.5 py-2 rounded-xl font-display font-bold text-xs bg-gradient-to-r from-amber-400 to-amber-500 text-[#1a1004] disabled:opacity-40 cursor-pointer active:scale-95"
        >
          Enviar
        </button>
      </div>
      <p className="max-w-md mx-auto text-center text-[10px] text-white/35 pt-1">
        Sale en la TV con tu nombre y foto · tus votos siguen siendo anónimos
      </p>
    </div>
  );
}


function SearchBox({
  value,
  onChange,
  placeholder = 'Buscar por nombre o @usuario',
  count,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  count?: number;
}) {
  return (
    <div className="relative">
      <Search className="w-4 h-4 text-white/45 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
      <input
        type="search"
        inputMode="search"
        autoCapitalize="none"
        autoCorrect="off"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-xl bg-white/10 border border-white/15 pl-9 pr-16 py-2.5 text-sm outline-none focus:border-amber-400"
      />
      {value && (
        <button
          onClick={() => onChange('')}
          aria-label="Limpiar búsqueda"
          className="absolute right-2 top-1/2 -translate-y-1/2 text-white/60 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
        >
          {count !== undefined && <span className="text-white/40">{count}</span>}
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}
