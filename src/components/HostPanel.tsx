import { fileToWinnerImage } from '../lib/winnerImages';
import { RafflePanel } from './RafflePanel';
import { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Database,
  Download,
  Eye,
  EyeOff,
  Lock,
  MessageCircle,
  Music,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Settings,
  Shield,
  Sparkles,
  Trash2,
  Trophy,
  Tv,
  Upload,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AudioCue,
  Category,
  CategoryStage,
  EventConfig,
  Judge,
  LiveState,
  Participant,
  PresenceMap,
  VotesMap,
} from '../types';
import { buildSlidesFromCategories, createDefaultConfig, createDefaultLiveState } from '../data/defaultEvent';
import { buildJoinUrl, getActivePresenceCount, tallyVotes, type SyncTransport } from '../lib/sync';
import { NO_RUNOFF } from '../data/defaultEvent';
import { revealSteps, tiedForFirst, voteKey } from '../lib/voting';
import { Avatar } from './Avatar';
import { PostCard } from './SocialParts';
import { REACTIONS, type SocialState } from '../lib/social';

interface HostPanelProps {
  config: EventConfig;
  live: LiveState;
  votes: VotesMap;
  presence: PresenceMap;
  transport: SyncTransport;
  onUpdateLive: (patch: Partial<LiveState>) => void;
  onUpdateConfig: (next: EventConfig) => void;
  onClearCategoryVotes: (categoryId: string) => void;
  onResetAll: (config: EventConfig, live: LiveState) => void;
  social: SocialState;
  onDeleteSocial: (kind: 'comments' | 'moments', id: string) => void;
  onClearComments: () => void;
  winnerImages: Record<string, string>;
  onSetWinnerImage: (categoryId: string, dataUrl: string | null) => void;
  onSwitchMode: (mode: 'tv' | 'vote') => void;
}

type HostTab = 'remote' | 'audio' | 'participants' | 'judges' | 'settings';

const RANDOM_COLORS = ['#7c3aed', '#06b6d4', '#f59e0b', '#ec4899', '#22c55e', '#f97316', '#38bdf8', '#e879f9'];

export function HostPanel({
  config,
  live,
  votes,
  presence,
  transport,
  onUpdateLive,
  onUpdateConfig,
  onClearCategoryVotes,
  onResetAll,
  social,
  onDeleteSocial,
  onClearComments,
  winnerImages,
  onSetWinnerImage,
  onSwitchMode,
}: HostPanelProps) {
  const [unlocked, setUnlocked] = useState(() => sessionStorage.getItem('furros_host_unlocked') === '1');
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState(false);
  const [tab, setTab] = useState<HostTab>('remote');
  const [copiedMsg, setCopiedMsg] = useState<string | null>(null);
  const participantMap = useMemo(() => new Map(config.participants.map((p) => [p.id, p])), [config.participants]);

  // Participant form state
  const [newName, setNewName] = useState('');
  const [newTelegram, setNewTelegram] = useState('');
  const [newSpecies, setNewSpecies] = useState('');
  const [newEmoji, setNewEmoji] = useState('🐾');
  const [newAvatarUrl, setNewAvatarUrl] = useState('');
  const [bulkText, setBulkText] = useState('');

  // Config form state
  const [fbUrlInput, setFbUrlInput] = useState(config.firebaseDatabaseUrl ?? '');
  const [tgBotUrlInput, setTgBotUrlInput] = useState(config.telegramBotUrl ?? '');

  const slide = config.slides[live.currentSlideIndex] ?? config.slides[0];
  const category = useMemo<Category | undefined>(
    () => (slide?.kind === 'category' ? config.categories.find((c) => c.id === slide.categoryId) : undefined),
    [slide, config.categories]
  );

  const connectedCount = Math.max(getActivePresenceCount(presence), Object.keys(presence).length);
  const activeVoteKey = category ? voteKey(category.id, live) : '';
  const currentVotes = category ? tallyVotes(votes[activeVoteKey]) : { counts: {}, total: 0, sorted: [] };
  const runoffRound = category && live.runoff && live.runoff.categoryId === category.id ? live.runoff.round : 0;
  const revealTotal = revealSteps(currentVotes.sorted);
  const revealedNow = Math.min(live.voteRevealCount ?? 0, revealTotal);
  const tiedIds = tiedForFirst(currentVotes.sorted);
  const nameOf = (id: string) => config.participants.find((p) => p.id === id)?.name ?? id;

  const copyText = (text: string, label: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedMsg(label);
    setTimeout(() => setCopiedMsg(null), 1800);
  };

  const triggerAudio = (cue: AudioCue) => {
    onUpdateLive({
      activeAudioCue: cue,
      audioTriggerId: Date.now() + Math.floor(Math.random() * 1000),
      ambientPlaying: cue === 'ambient_toggle' ? !live.ambientPlaying : cue === 'stop_all' ? false : live.ambientPlaying,
    });
  };

  const goToSlide = (index: number) => {
    const clamped = Math.max(0, Math.min(config.slides.length - 1, index));
    const targetSlide = config.slides[clamped];
    const targetCat =
      targetSlide?.kind === 'category'
        ? config.categories.find((c) => c.id === targetSlide.categoryId)
        : undefined;
    const defaultDur = (targetCat?.voteDurationSec ?? 45) * 1000;

    onUpdateLive({
      currentSlideIndex: clamped,
      categoryStage: 'intro',
      revealedNomineeCount: 0,
      voteRevealCount: 0,
      runoff: NO_RUNOFF,
      spotlightMomentId: '',
      votingStatus: 'idle',
      votingEndsAt: null,
      votingRemainingMs: defaultDur,
      votingTotalDurationMs: defaultDur,
    });
  };

  const setStage = (stage: CategoryStage) => {
    if (stage === 'voting' && category?.type === 'live_vote') {
      const dur = Math.max(5000, live.votingRemainingMs || (category.voteDurationSec ?? 45) * 1000);
      onUpdateLive({
        categoryStage: 'voting',
        voteRevealCount: 0,
        votingStatus: 'open',
        votingEndsAt: Date.now() + dur,
        votingRemainingMs: dur,
        votingTotalDurationMs: Math.max(live.votingTotalDurationMs, dur),
      });
    } else {
      onUpdateLive({
        categoryStage: stage,
        ...(stage === 'winner' || stage === 'suspense' ? { voteRevealCount: 0 } : {}),
        votingStatus: stage === 'voting' ? 'open' : live.votingStatus === 'open' ? 'closed' : live.votingStatus,
      });
    }
  };

  const addVoteSeconds = (extraSec: number) => {
    const extraMs = extraSec * 1000;
    if (live.votingStatus === 'open' && live.votingEndsAt) {
      const baseEnd = Math.max(Date.now(), live.votingEndsAt);
      const nextEnd = baseEnd + extraMs;
      onUpdateLive({
        votingEndsAt: nextEnd,
        votingRemainingMs: nextEnd - Date.now(),
        votingTotalDurationMs: live.votingTotalDurationMs + extraMs,
      });
    } else {
      const nextRem = Math.max(0, live.votingRemainingMs) + extraMs;
      onUpdateLive({
        votingRemainingMs: nextRem,
        votingTotalDurationMs: live.votingTotalDurationMs + extraMs,
      });
    }
  };

  const togglePauseVote = () => {
    if (live.votingStatus === 'open' && live.votingEndsAt) {
      onUpdateLive({
        votingStatus: 'paused',
        votingRemainingMs: Math.max(0, live.votingEndsAt - Date.now()),
        votingEndsAt: null,
      });
    } else {
      const rem = Math.max(5000, live.votingRemainingMs || 30000);
      onUpdateLive({
        categoryStage: 'voting',
        votingStatus: 'open',
        votingEndsAt: Date.now() + rem,
      });
    }
  };

  const startRunoff = () => {
    if (!category || tiedIds.length < 2) return;
    const names = tiedIds.map(nameOf).join(', ');
    if (!confirm(`¿Iniciar votación de desempate entre ${names}? Se abrirá de inmediato.`)) return;
    const dur = (category.voteDurationSec ?? 45) * 1000;
    onUpdateLive({
      runoff: { categoryId: category.id, round: runoffRound + 1, candidateIds: tiedIds },
      categoryStage: 'voting',
      voteRevealCount: 0,
      votingStatus: 'open',
      votingEndsAt: Date.now() + dur,
      votingRemainingMs: dur,
      votingTotalDurationMs: dur,
    });
  };

  const closeVote = () => {
    onUpdateLive({
      votingStatus: 'closed',
      votingEndsAt: null,
      votingRemainingMs: 0,
    });
  };

  // PIN Lock screen
  if (!unlocked) {
    return (
      <div className="gala-bg min-h-screen text-white flex items-center justify-center p-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (pinInput.trim() === config.hostPin) {
              sessionStorage.setItem('furros_host_unlocked', '1');
              setUnlocked(true);
              setPinError(false);
            } else {
              setPinError(true);
            }
          }}
          className="glass-gold rounded-3xl p-7 w-full max-w-sm space-y-5 text-center"
        >
          <div className="w-16 h-16 rounded-2xl bg-amber-400/20 border border-amber-400/40 mx-auto flex items-center justify-center">
            <Lock className="w-8 h-8 text-amber-300" />
          </div>
          <div className="space-y-1">
            <h1 className="font-display font-black text-2xl text-gold-gradient">Control de Host</h1>
            <p className="text-xs text-white/65">
              Ingresa el PIN de anfitrión
            </p>
          </div>
          <input
            type="password"
            inputMode="numeric"
            autoFocus
            value={pinInput}
            onChange={(e) => {
              setPinInput(e.target.value);
              setPinError(false);
            }}
            placeholder="PIN"
            className="w-full text-center font-display font-bold text-2xl tracking-[0.4em] rounded-2xl bg-black/40 border border-white/20 py-3 outline-none focus:border-amber-400"
          />
          {pinError && <p className="text-xs text-rose-300 font-semibold">PIN incorrecto</p>}
          <button
            type="submit"
            className="w-full py-3 rounded-2xl font-display font-bold bg-gradient-to-r from-amber-400 to-amber-500 text-[#1a1004] cursor-pointer"
          >
            Entrar al Panel
          </button>
          <button
            type="button"
            onClick={() => onSwitchMode('tv')}
            className="text-xs text-white/50 hover:text-white inline-flex items-center gap-1 cursor-pointer"
          >
            <Tv className="w-3.5 h-3.5" /> Volver a pantalla TV
          </button>
        </form>
      </div>
    );
  }

  const addParticipant = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const p: Participant = {
      id: `p_${Date.now().toString(36)}`,
      name: newName.trim(),
      telegram: newTelegram.trim()
        ? newTelegram.trim().startsWith('@')
          ? newTelegram.trim()
          : `@${newTelegram.trim()}`
        : undefined,
      species: newSpecies.trim() || undefined,
      emoji: newEmoji.trim() || '🐾',
      avatarUrl: newAvatarUrl.trim() || undefined,
      color: RANDOM_COLORS[config.participants.length % RANDOM_COLORS.length],
    };
    onUpdateConfig({ ...config, participants: [...config.participants, p] });
    setNewName('');
    setNewTelegram('');
    setNewSpecies('');
    setNewAvatarUrl('');
  };

  const handleBulkImport = () => {
    const lines = bulkText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const added: Participant[] = lines.map((line, idx) => {
      // Supports: Nombre, @telegram, Especie, Emoji
      const parts = line.split(',').map((s) => s.trim());
      return {
        id: `p_${Date.now().toString(36)}_${idx}`,
        name: parts[0] || `Furro ${idx + 1}`,
        telegram: parts[1] || undefined,
        species: parts[2] || undefined,
        emoji: parts[3] || '🐾',
        color: RANDOM_COLORS[(config.participants.length + idx) % RANDOM_COLORS.length],
      };
    });

    onUpdateConfig({ ...config, participants: [...config.participants, ...added] });
    setBulkText('');
    setCopiedMsg(`${added.length} importados`);
    setTimeout(() => setCopiedMsg(null), 2000);
  };

  const handlePhotoUpload = (file: File | undefined, callback: (dataUrl: string) => void) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') callback(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const updateJudge = (id: string, patch: Partial<Judge>) => {
    onUpdateConfig({
      ...config,
      judges: config.judges.map((j) => (j.id === id ? { ...j, ...patch } : j)),
    });
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `furros-awards-${config.year}-config.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const importJson = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as EventConfig;
        if (parsed.categories && parsed.participants && parsed.judges) {
          onUpdateConfig({
            ...parsed,
            slides: parsed.slides?.length ? parsed.slides : buildSlidesFromCategories(parsed.categories),
          });
          setCopiedMsg('Configuración importada');
          setTimeout(() => setCopiedMsg(null), 2200);
        }
      } catch {
        alert('Archivo JSON inválido');
      }
    };
    reader.readAsText(file);
  };

  const tvUrl = buildJoinUrl(config.roomCode, 'tv', config.firebaseDatabaseUrl);
  const voteUrl = buildJoinUrl(config.roomCode, 'vote', config.firebaseDatabaseUrl);
  const hostUrl = buildJoinUrl(config.roomCode, 'host', config.firebaseDatabaseUrl);

  return (
    <div className="gala-bg min-h-screen text-white pb-20">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-30 glass border-b border-white/10 px-4 py-3">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-amber-400/20 border border-amber-400/40 flex items-center justify-center shrink-0">
              <Shield className="w-4 h-4 text-amber-300" />
            </div>
            <div className="min-w-0">
              <div className="font-display font-bold text-sm leading-tight truncate">
                Host • {config.roomCode}
              </div>
              <div className="text-[10px] text-white/55 flex items-center gap-1.5">
                <span className={transport === 'firebase' ? 'text-emerald-300' : 'text-amber-300'}>
                  {transport === 'firebase' ? '● Nube Firebase' : '● Local Demo'}
                </span>
                <span>• {connectedCount} en sala</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {copiedMsg && (
              <span className="text-[10px] font-bold bg-emerald-500/25 text-emerald-200 px-2 py-1 rounded-full">
                {copiedMsg}
              </span>
            )}
            <button
              onClick={() => onSwitchMode('tv')}
              className="glass px-2.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Tv className="w-3.5 h-3.5 text-cyan-300" /> TV
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="max-w-3xl mx-auto flex gap-1.5 mt-3 overflow-x-auto pb-0.5">
          {(
            [
              { id: 'remote', label: 'Remoto', icon: Sparkles },
              { id: 'audio', label: 'Música', icon: Music },
              { id: 'participants', label: `Perfiles (${config.participants.length})`, icon: Users },
              { id: 'judges', label: 'Jurados', icon: Trophy },
              { id: 'settings', label: 'Config', icon: Settings },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition cursor-pointer ${
                tab === id
                  ? 'bg-amber-400 text-[#1a1004]'
                  : 'glass text-white/75 hover:bg-white/10'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>
      </header>

      <main className="max-w-3xl mx-auto p-4 space-y-4">
        {/* ==================== TAB: REMOTE ==================== */}
        {tab === 'remote' && (
          <div className="space-y-4">
            {/* Current Slide Card */}
            <div className="glass-gold rounded-3xl p-4 space-y-3">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-amber-200">
                <span>
                  Slide {live.currentSlideIndex + 1} / {config.slides.length}
                </span>
                <span>{category ? category.type.replace('_', ' ') : slide?.kind}</span>
              </div>
              <div className="font-display font-black text-2xl leading-tight">
                {category ? `${category.emoji} ${category.title}` : `${slide?.emoji ?? ''} ${slide?.title ?? ''}`}
              </div>
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  onClick={() => goToSlide(live.currentSlideIndex - 1)}
                  disabled={live.currentSlideIndex <= 0}
                  className="glass py-3.5 rounded-2xl font-display font-bold flex items-center justify-center gap-1.5 disabled:opacity-35 cursor-pointer active:scale-95"
                >
                  <ChevronLeft className="w-5 h-5" /> Anterior
                </button>
                <button
                  onClick={() => goToSlide(live.currentSlideIndex + 1)}
                  disabled={live.currentSlideIndex >= config.slides.length - 1}
                  className="bg-gradient-to-r from-amber-400 to-amber-500 text-[#1a1004] py-3.5 rounded-2xl font-display font-bold flex items-center justify-center gap-1.5 disabled:opacity-35 cursor-pointer active:scale-95"
                >
                  Siguiente <ChevronRight className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Category Stage Controls */}
            {category && (
              <div className="glass rounded-3xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-extrabold uppercase tracking-widest text-cyan-300">
                    Etapa de la categoría
                  </h2>
                  <span className="text-[11px] font-bold uppercase text-amber-300">
                    Actual: {live.categoryStage}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <button
                    onClick={() => setStage('intro')}
                    className={`py-3 rounded-2xl text-xs font-bold cursor-pointer ${
                      live.categoryStage === 'intro' ? 'bg-cyan-400 text-[#071318]' : 'glass'
                    }`}
                  >
                    1. Intro
                  </button>
                  {category.type === 'live_vote' ? (
                    <button
                      onClick={() => setStage('voting')}
                      className={`py-3 rounded-2xl text-xs font-bold cursor-pointer ${
                        live.categoryStage === 'voting' ? 'bg-fuchsia-400 text-[#190521]' : 'glass'
                      }`}
                    >
                      2. Votar En Vivo
                    </button>
                  ) : (
                    <button
                      onClick={() => {
                        onUpdateLive({ categoryStage: 'nominees', revealedNomineeCount: 0, voteRevealCount: 0 });
                      }}
                      className={`py-3 rounded-2xl text-xs font-bold cursor-pointer ${
                        live.categoryStage === 'nominees' ? 'bg-cyan-400 text-[#071318]' : 'glass'
                      }`}
                    >
                      2. {category.type === 'objective' ? 'Ranking' : 'Nominados'}
                    </button>
                  )}
                  <button
                    onClick={() => setStage('suspense')}
                    className={`py-3 rounded-2xl text-xs font-bold cursor-pointer ${
                      live.categoryStage === 'suspense' ? 'bg-orange-400 text-[#1d0e02]' : 'glass'
                    }`}
                  >
                    3. Suspenso 🥁
                  </button>
                  <button
                    onClick={() => setStage('winner')}
                    className={`py-3 rounded-2xl text-xs font-bold cursor-pointer ${
                      live.categoryStage === 'winner' ? 'bg-amber-400 text-[#1a1004]' : 'glass'
                    }`}
                  >
                    4. Ganador 🏆
                  </button>
                </div>

                {/* Progressive nominee reveal for recognition */}
                {category.type === 'recognition' && (category.nominees?.length ?? 0) > 0 && (
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      onClick={() =>
                        onUpdateLive({
                          categoryStage: 'nominees',
                          revealedNomineeCount:
                            live.revealedNomineeCount >= (category.nominees?.length ?? 0)
                              ? 1
                              : Math.min((category.nominees?.length ?? 0), (live.revealedNomineeCount || 0) + 1),
                        })
                      }
                      className="flex-1 glass py-2 rounded-xl text-xs font-bold text-amber-200 cursor-pointer"
                    >
                      Revelar nominado 1 a 1 ({live.revealedNomineeCount || 'Todos'})
                    </button>
                    <button
                      onClick={() => onUpdateLive({ categoryStage: 'nominees', revealedNomineeCount: 0 })}
                      className="glass px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                    >
                      Mostrar todos
                    </button>
                  </div>
                )}

                {category.dynamicNote && (
                  <p className="text-xs text-white/60 bg-white/5 rounded-xl px-3 py-2">
                    💡 {category.dynamicNote}
                  </p>
                )}
              </div>
            )}

            {/* Chat en vivo en la TV */}
            <div className="glass rounded-3xl p-3 flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-widest text-cyan-300 inline-flex items-center gap-1.5">
                <MessageCircle className="w-4 h-4" /> Chat en la TV
              </span>
              <div className="flex gap-2">
                <button
                  onClick={() => onUpdateLive({ chatHidden: !live.chatHidden })}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                    live.chatHidden ? 'glass text-white/70' : 'bg-cyan-400 text-[#071318]'
                  }`}
                >
                  {live.chatHidden ? 'Mostrar' : 'Visible'}
                </button>
                <button
                  onClick={() => {
                    if (confirm('¿Borrar todos los comentarios del chat?')) onClearComments();
                  }}
                  className="glass px-3 py-1.5 rounded-xl text-xs font-bold text-white/70 cursor-pointer"
                >
                  Limpiar
                </button>
              </div>
            </div>

            {/* Sorteo entre los conectados */}
            {slide?.kind === 'raffle' && (
              <RafflePanel slide={slide} live={live} presence={presence} onUpdateLive={onUpdateLive} />
            )}

            {/* Su momento del año: feed en vivo para que el host interactúe */}
            {slide?.kind === 'moment' && (
              <div className="glass rounded-3xl p-4 space-y-3 border border-amber-400/35">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-extrabold uppercase tracking-widest text-amber-300">
                    ✨ Su momento del año ({social.moments.length})
                  </h2>
                  {live.spotlightMomentId && (
                    <button
                      onClick={() => onUpdateLive({ spotlightMomentId: '' })}
                      className="text-[11px] font-bold glass px-2.5 py-1 rounded-lg text-white/70 cursor-pointer"
                    >
                      Quitar de pantalla
                    </button>
                  )}
                </div>
                {social.moments.length === 0 ? (
                  <p className="text-xs text-white/55">Aún nadie ha publicado. Los momentos aparecerán aquí en vivo.</p>
                ) : (
                  <div className="space-y-2 max-h-[28rem] overflow-y-auto pr-1">
                    {[...social.moments].reverse().map((m) => (
                      <PostCard
                        key={m.id}
                        post={m}
                        participants={participantMap}
                        spotlighted={live.spotlightMomentId === m.id}
                        onSpotlight={() => onUpdateLive({ spotlightMomentId: live.spotlightMomentId === m.id ? '' : m.id })}
                        onDelete={() => {
                          if (live.spotlightMomentId === m.id) onUpdateLive({ spotlightMomentId: '' });
                          onDeleteSocial('moments', m.id);
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Reacciones del público al ganador */}
            {category && live.categoryStage === 'winner' && (
              <div className="glass rounded-3xl p-3 flex items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-widest text-white/55">Reacciones</span>
                <div className="flex gap-2.5 text-sm">
                  {REACTIONS.map((e) => (
                    <span key={e} className="inline-flex items-center gap-1">
                      {e}
                      <b className="text-xs">
                        {social.winner.key === activeVoteKey ? social.winner.counts[e] ?? 0 : 0}
                      </b>
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Revelado uno a uno del ranking (categorías objetivas) */}
            {category?.type === 'objective' && live.categoryStage === 'nominees' && (() => {
              const n = category.entries?.length ?? 0;
              const rev = Math.min(live.voteRevealCount ?? 0, n);
              return (
                <div className="glass rounded-3xl p-4 space-y-3 border border-cyan-400/35">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xs font-extrabold uppercase tracking-widest text-cyan-300">
                      ❓ Revelar ranking
                    </h2>
                    <span className="font-display font-black text-lg text-white">{rev}/{n}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      onClick={() => onUpdateLive({ voteRevealCount: Math.min(n, rev + 1) })}
                      disabled={rev >= n}
                      className="col-span-2 bg-gradient-to-r from-cyan-400 to-sky-400 text-[#071318] py-3 rounded-xl text-sm font-display font-bold disabled:opacity-35 cursor-pointer active:scale-95"
                    >
                      {rev >= n ? 'Todo revelado' : rev + 1 === n ? 'Revelar #1 🥇' : `Revelar #${n - rev}`}
                    </button>
                    <button
                      onClick={() => onUpdateLive({ voteRevealCount: 0 })}
                      className="glass py-3 rounded-xl text-xs font-bold text-white/70 cursor-pointer"
                    >
                      Ocultar
                    </button>
                  </div>
                  <button
                    onClick={() => onUpdateLive({ voteRevealCount: n })}
                    className="w-full glass py-2 rounded-xl text-xs font-semibold text-white/60 cursor-pointer"
                  >
                    Mostrar todo de una vez
                  </button>
                </div>
              );
            })()}

            {/* Revelado del top 5 + desempate (votación en vivo) */}
            {category?.type === 'live_vote' && live.categoryStage === 'winner' && (
              <div className="glass rounded-3xl p-4 space-y-3 border border-amber-400/35">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-extrabold uppercase tracking-widest text-amber-300">
                    🏆 Revelar top {revealTotal || 5}
                    {runoffRound > 0 ? ` · desempate #${runoffRound}` : ''}
                  </h2>
                  <span className="font-display font-black text-lg text-white">
                    {revealedNow}/{revealTotal}
                  </span>
                </div>
                {revealTotal === 0 ? (
                  <p className="text-xs text-white/60">Aún no hay votos en esta ronda.</p>
                ) : (
                  <>
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        onClick={() => onUpdateLive({ voteRevealCount: Math.min(revealTotal, revealedNow + 1) })}
                        disabled={revealedNow >= revealTotal}
                        className="col-span-2 bg-gradient-to-r from-amber-400 to-amber-500 text-[#1a1004] py-3 rounded-xl text-sm font-display font-bold disabled:opacity-35 cursor-pointer active:scale-95"
                      >
                        {revealedNow === 0
                          ? `Revelar #${revealTotal}`
                          : revealedNow + 1 === revealTotal
                          ? 'Revelar #1 🥇'
                          : `Revelar #${revealTotal - revealedNow}`}
                      </button>
                      <button
                        onClick={() => onUpdateLive({ voteRevealCount: 0 })}
                        className="glass py-3 rounded-xl text-xs font-bold text-white/70 cursor-pointer"
                      >
                        Reiniciar
                      </button>
                    </div>
                    <button
                      onClick={() => onUpdateLive({ voteRevealCount: revealTotal })}
                      className="w-full glass py-2 rounded-xl text-xs font-semibold text-white/60 cursor-pointer"
                    >
                      Mostrar todo de una vez
                    </button>
                  </>
                )}
                {revealedNow >= revealTotal && revealTotal > 0 && tiedIds.length > 1 && (
                  <div className="rounded-2xl border border-rose-400/50 bg-rose-500/15 p-3 space-y-2">
                    <p className="text-sm font-bold text-rose-100">
                      ⚔️ Empate en 1.º lugar: {tiedIds.map(nameOf).join(', ')} ({currentVotes.sorted[0]?.count} votos c/u)
                    </p>
                    <button
                      onClick={startRunoff}
                      className="w-full bg-rose-500 text-white py-3 rounded-xl text-sm font-display font-bold cursor-pointer active:scale-95"
                    >
                      Votación de desempate con los {tiedIds.length} empatados
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Live Voting Timer Controls */}
            {category?.type === 'live_vote' && (
              <div className="glass rounded-3xl p-4 space-y-3 border border-fuchsia-400/35">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-extrabold uppercase tracking-widest text-fuchsia-300 flex items-center gap-1.5">
                    <Clock className="w-4 h-4" /> Control de Votación en Vivo
                  </h2>
                  <span className="font-display font-black text-lg text-amber-300">
                    {currentVotes.total} votos
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    onClick={() => addVoteSeconds(15)}
                    className="glass py-2.5 rounded-xl text-xs font-bold text-cyan-200 hover:bg-cyan-400/20 cursor-pointer"
                  >
                    +15 seg
                  </button>
                  <button
                    onClick={() => addVoteSeconds(30)}
                    className="glass py-2.5 rounded-xl text-xs font-bold text-cyan-200 hover:bg-cyan-400/20 cursor-pointer"
                  >
                    +30 seg
                  </button>
                  <button
                    onClick={() => addVoteSeconds(60)}
                    className="glass py-2.5 rounded-xl text-xs font-bold text-cyan-200 hover:bg-cyan-400/20 cursor-pointer"
                  >
                    +60 seg
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    onClick={togglePauseVote}
                    className="bg-fuchsia-500/30 border border-fuchsia-400/40 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                  >
                    {live.votingStatus === 'open' ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    {live.votingStatus === 'open' ? 'Pausar' : 'Abrir / Seguir'}
                  </button>
                  <button
                    onClick={closeVote}
                    className="bg-rose-500/25 border border-rose-400/40 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
                  >
                    Cerrar ya
                  </button>
                  <button
                    onClick={() => {
                      if (confirm(runoffRound > 0 ? '¿Reiniciar los votos del desempate?' : '¿Reiniciar los votos de esta categoría?')) {
                        onClearCategoryVotes(activeVoteKey);
                      }
                    }}
                    className="glass py-2.5 rounded-xl text-xs font-bold text-white/70 flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Borrar
                  </button>
                </div>
              </div>
            )}

            {/* Slide Jumper */}
            <div className="glass rounded-3xl p-4 space-y-2.5">
              <h2 className="text-xs font-extrabold uppercase tracking-widest text-white/60">
                Saltar a cualquier sección
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-72 overflow-y-auto pr-1">
                {config.slides.map((s, idx) => {
                  const cat =
                    s.kind === 'category' ? config.categories.find((c) => c.id === s.categoryId) : undefined;
                  const active = idx === live.currentSlideIndex;
                  return (
                    <button
                      key={s.id}
                      onClick={() => goToSlide(idx)}
                      className={`px-3 py-2 rounded-xl text-left text-xs font-semibold flex items-center gap-2 transition cursor-pointer ${
                        active
                          ? 'bg-amber-400/25 border border-amber-400/60 text-amber-200'
                          : 'glass hover:bg-white/10 text-white/80'
                      }`}
                    >
                      <span className="text-white/40 w-5">{idx + 1}.</span>
                      <span className="truncate">
                        {cat ? `${cat.emoji} ${cat.title}` : `${s.emoji ?? ''} ${s.title ?? s.kind}`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ==================== TAB: AUDIO & QR ==================== */}
        {tab === 'audio' && (
          <div className="space-y-4">
            <div className="glass rounded-3xl p-4 space-y-3">
              <h2 className="text-xs font-extrabold uppercase tracking-widest text-amber-300">
                Efectos y Dinámicas Musicales (en el TV)
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <button
                  onClick={() => triggerAudio('drumroll')}
                  className="glass py-4 rounded-2xl font-bold text-sm hover:bg-amber-400/20 cursor-pointer"
                >
                  🥁 Redoble
                </button>
                <button
                  onClick={() => triggerAudio('fanfare')}
                  className="glass py-4 rounded-2xl font-bold text-sm hover:bg-amber-400/20 cursor-pointer"
                >
                  🎉 Fanfarria
                </button>
                <button
                  onClick={() => triggerAudio('applause')}
                  className="glass py-4 rounded-2xl font-bold text-sm hover:bg-cyan-400/20 cursor-pointer"
                >
                  👏 Aplausos
                </button>
                <button
                  onClick={() => triggerAudio('tension')}
                  className="glass py-4 rounded-2xl font-bold text-sm hover:bg-fuchsia-400/20 cursor-pointer"
                >
                  💓 Pulso Tensión
                </button>
                <button
                  onClick={() => triggerAudio('chime')}
                  className="glass py-4 rounded-2xl font-bold text-sm hover:bg-cyan-400/20 cursor-pointer"
                >
                  🔔 Brillo / Chime
                </button>
                <button
                  onClick={() => triggerAudio('ambient_toggle')}
                  className={`py-4 rounded-2xl font-bold text-sm cursor-pointer ${
                    live.ambientPlaying ? 'bg-emerald-500/30 border border-emerald-400' : 'glass'
                  }`}
                >
                  🎵 Ambiente {live.ambientPlaying ? 'ON' : 'OFF'}
                </button>
              </div>

              <button
                onClick={() => triggerAudio('stop_all')}
                className="w-full py-2.5 rounded-xl bg-rose-500/20 border border-rose-400/40 text-xs font-bold cursor-pointer"
              >
                ⏹️ Detener música / loops
              </button>

              <div className="flex items-center gap-3 pt-2">
                <button
                  onClick={() => onUpdateLive({ muted: !live.muted })}
                  className="glass p-2.5 rounded-xl cursor-pointer"
                >
                  {live.muted ? <VolumeX className="w-4 h-4 text-rose-300" /> : <Volume2 className="w-4 h-4 text-amber-300" />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={live.musicVolume}
                  onChange={(e) => onUpdateLive({ musicVolume: parseFloat(e.target.value) })}
                  className="flex-1 accent-amber-400"
                />
                <span className="text-xs font-mono w-10 text-right">{Math.round(live.musicVolume * 100)}%</span>
              </div>
            </div>

            <div className="glass rounded-3xl p-4 space-y-3">
              <h2 className="text-xs font-extrabold uppercase tracking-widest text-cyan-300">
                QR de la esquina en TV
              </h2>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => onUpdateLive({ qrVisible: !live.qrVisible })}
                  className={`flex-1 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                    live.qrVisible ? 'bg-emerald-500/25 border border-emerald-400/50' : 'glass'
                  }`}
                >
                  {live.qrVisible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  {live.qrVisible ? 'Visible' : 'Oculto'}
                </button>
                {(['sm', 'md', 'lg'] as const).map((sz) => (
                  <button
                    key={sz}
                    onClick={() => onUpdateLive({ qrSize: sz })}
                    className={`px-4 py-2.5 rounded-xl text-xs font-bold uppercase cursor-pointer ${
                      live.qrSize === sz ? 'bg-amber-400 text-[#1a1004]' : 'glass'
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ==================== TAB: PARTICIPANTS ==================== */}
        {tab === 'participants' && (
          <div className="space-y-4">
            <form onSubmit={addParticipant} className="glass rounded-3xl p-4 space-y-3">
              <h2 className="text-xs font-extrabold uppercase tracking-widest text-amber-300 flex items-center gap-1.5">
                <Plus className="w-4 h-4" /> Agregar participante
              </h2>
              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  placeholder="Nombre / Fursona"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="rounded-xl bg-white/10 border border-white/15 px-3 py-2 text-sm outline-none focus:border-amber-400"
                />
                <input
                  placeholder="@telegram"
                  value={newTelegram}
                  onChange={(e) => setNewTelegram(e.target.value)}
                  className="rounded-xl bg-white/10 border border-white/15 px-3 py-2 text-sm outline-none focus:border-amber-400"
                />
                <input
                  placeholder="Especie"
                  value={newSpecies}
                  onChange={(e) => setNewSpecies(e.target.value)}
                  className="rounded-xl bg-white/10 border border-white/15 px-3 py-2 text-sm outline-none focus:border-amber-400"
                />
                <input
                  placeholder="Emoji (ej: 🐺)"
                  value={newEmoji}
                  onChange={(e) => setNewEmoji(e.target.value)}
                  className="rounded-xl bg-white/10 border border-white/15 px-3 py-2 text-sm outline-none focus:border-amber-400"
                />
              </div>
              <div className="flex items-center gap-2">
                <input
                  placeholder="URL de foto (opcional)"
                  value={newAvatarUrl}
                  onChange={(e) => setNewAvatarUrl(e.target.value)}
                  className="flex-1 rounded-xl bg-white/10 border border-white/15 px-3 py-2 text-sm outline-none focus:border-amber-400"
                />
                <label className="glass px-3 py-2 rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1 shrink-0">
                  <Upload className="w-3.5 h-3.5" /> Subir
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handlePhotoUpload(e.target.files?.[0], (url) => setNewAvatarUrl(url))}
                  />
                </label>
              </div>
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-amber-400 text-[#1a1004] font-display font-bold text-sm cursor-pointer"
              >
                Agregar a la lista
              </button>
            </form>

            {/* Bulk Import */}
            <div className="glass rounded-3xl p-4 space-y-2.5">
              <h2 className="text-xs font-extrabold uppercase tracking-widest text-cyan-300">
                Importación rápida (una línea por furro)
              </h2>
              <textarea
                rows={3}
                placeholder={'Kuro, @kuro_wolf, Lobo, 🐺\nNori, @nori_fox, Zorro, 🦊'}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                className="w-full rounded-xl bg-white/10 border border-white/15 px-3 py-2 text-xs font-mono outline-none focus:border-cyan-400"
              />
              <button
                onClick={handleBulkImport}
                className="glass px-4 py-2 rounded-xl text-xs font-bold text-cyan-200 cursor-pointer"
              >
                Importar lista
              </button>
            </div>

            {/* Existing participants */}
            <div className="glass rounded-3xl p-4 space-y-2">
              {config.participants.map((p) => (
                <div key={p.id} className="flex items-center gap-3 p-2 rounded-2xl bg-white/5">
                  <Avatar name={p.name} avatarUrl={p.avatarUrl} emoji={p.emoji} color={p.color} size="sm" />
                  <div className="flex-1 min-w-0">
                    <div className="font-bold text-sm truncate">
                      {p.name} {p.species && <span className="text-xs text-white/50 font-normal">• {p.species}</span>}
                    </div>
                    <div className="text-[11px] text-white/45 font-mono truncate">{p.telegram ?? 'Sin @telegram'}</div>
                  </div>
                  <label className="glass p-2 rounded-lg text-white/60 hover:text-cyan-300 cursor-pointer" title="Cambiar foto">
                    <Upload className="w-3.5 h-3.5" />
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) =>
                        handlePhotoUpload(e.target.files?.[0], (url) =>
                          onUpdateConfig({
                            ...config,
                            participants: config.participants.map((x) =>
                              x.id === p.id ? { ...x, avatarUrl: url } : x
                            ),
                          })
                        )
                      }
                    />
                  </label>
                  <button
                    onClick={() =>
                      onUpdateConfig({
                        ...config,
                        participants: config.participants.filter((x) => x.id !== p.id),
                      })
                    }
                    className="glass p-2 rounded-lg text-white/50 hover:text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ==================== TAB: 5 JUDGES ==================== */}
        {tab === 'judges' && (
          <div className="space-y-3">
            {config.judges.map((j, idx) => (
              <div key={j.id} className="glass rounded-3xl p-4 space-y-2.5">
                <div className="flex items-center gap-3">
                  <Avatar name={j.name} avatarUrl={j.avatarUrl} emoji={j.emoji} color={j.color} size="sm" />
                  <div className="font-display font-bold text-sm text-amber-300">Jurado #{idx + 1}</div>
                  <label className="ml-auto glass px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer inline-flex items-center gap-1">
                    <Upload className="w-3 h-3" /> Foto
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) =>
                        handlePhotoUpload(e.target.files?.[0], (url) => updateJudge(j.id, { avatarUrl: url }))
                      }
                    />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={j.name}
                    onChange={(e) => updateJudge(j.id, { name: e.target.value })}
                    placeholder="Nombre"
                    className="rounded-xl bg-white/10 border border-white/15 px-3 py-1.5 text-sm outline-none"
                  />
                  <input
                    value={j.role}
                    onChange={(e) => updateJudge(j.id, { role: e.target.value })}
                    placeholder="Rol en el consejo"
                    className="rounded-xl bg-white/10 border border-white/15 px-3 py-1.5 text-sm outline-none"
                  />
                  <input
                    value={j.telegram ?? ''}
                    onChange={(e) => updateJudge(j.id, { telegram: e.target.value })}
                    placeholder="@telegram"
                    className="rounded-xl bg-white/10 border border-white/15 px-3 py-1.5 text-sm outline-none"
                  />
                  <input
                    value={j.emoji}
                    onChange={(e) => updateJudge(j.id, { emoji: e.target.value })}
                    placeholder="Emoji"
                    className="rounded-xl bg-white/10 border border-white/15 px-3 py-1.5 text-sm outline-none"
                  />
                </div>
                <input
                  value={j.quote ?? ''}
                  onChange={(e) => updateJudge(j.id, { quote: e.target.value })}
                  placeholder="Frase corta"
                  className="w-full rounded-xl bg-white/10 border border-white/15 px-3 py-1.5 text-xs outline-none"
                />
              </div>
            ))}

            <div className="glass rounded-3xl p-4 space-y-2.5">
              <div className="font-display font-bold text-sm text-amber-300">🖼️ Imagen del ganador (16:9)</div>
              <p className="text-[11px] text-white/55">
                Se muestra en la TV: arriba de los 5 jurados y al revelar el ganador de cada premio del consejo. Se ajusta sola a 1280×720
                (JPEG liviano).
              </p>
              {[
                { id: 'judges', title: 'Presentación del Consejo (5 jurados)', emoji: '⚖️' },
                ...config.categories.filter((c) => c.type === 'recognition'),
              ].map((c) => (
                  <div key={c.id} className="flex items-center gap-3">
                    {winnerImages[c.id] ? (
                      <img src={winnerImages[c.id]} alt="" className="w-24 aspect-video object-cover rounded-lg border border-white/20" />
                    ) : (
                      <div className="w-24 aspect-video rounded-lg border border-dashed border-white/20 grid place-items-center text-lg">
                        {c.emoji}
                      </div>
                    )}
                    <div className="flex-1 min-w-0 text-xs font-semibold truncate">{c.title}</div>
                    <label className="glass px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer inline-flex items-center gap-1">
                      <Upload className="w-3 h-3" /> {winnerImages[c.id] ? 'Cambiar' : 'Imagen'}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          if (!f) return;
                          try {
                            onSetWinnerImage(c.id, await fileToWinnerImage(f));
                          } catch {
                            alert('No se pudo leer esa imagen.');
                          }
                        }}
                      />
                    </label>
                    {winnerImages[c.id] && (
                      <button
                        onClick={() => onSetWinnerImage(c.id, null)}
                        className="glass px-2 py-1 rounded-lg text-[11px] font-bold text-rose-300"
                      >
                        Quitar
                      </button>
                    )}
                  </div>
              ))}
            </div>
          </div>
        )}

        {/* ==================== TAB: SETTINGS & SYNC ==================== */}
        {tab === 'settings' && (
          <div className="space-y-4">
            {/* Firebase Realtime Sync */}
            <div className="glass rounded-3xl p-4 space-y-3 border border-cyan-400/30">
              <h2 className="text-xs font-extrabold uppercase tracking-widest text-cyan-300 flex items-center gap-1.5">
                <Database className="w-4 h-4" /> Sincronización en Vivo (TV + Celulares)
              </h2>
              <p className="text-xs text-white/70 leading-relaxed">
                Sin URL funciona en <b>modo Local Demo</b> (pestañas del mismo navegador). Para conectar el TV con celulares por Wi-Fi/4G desde GitHub Pages, pega la URL de una <b>Firebase Realtime Database</b> (gratis).
              </p>
              <input
                value={fbUrlInput}
                onChange={(e) => setFbUrlInput(e.target.value)}
                placeholder="https://tu-proyecto-default-rtdb.firebaseio.com"
                className="w-full rounded-xl bg-white/10 border border-white/15 px-3 py-2 text-xs font-mono outline-none focus:border-cyan-400"
              />
              <button
                onClick={() => {
                  onUpdateConfig({ ...config, firebaseDatabaseUrl: fbUrlInput.trim() });
                  setCopiedMsg('Sync guardado');
                  setTimeout(() => setCopiedMsg(null), 1800);
                }}
                className="bg-cyan-400 text-[#071318] px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
              >
                Guardar y conectar
              </button>
            </div>

            {/* Telegram Mini App QR */}
            <div className="glass rounded-3xl p-4 space-y-3 border border-sky-400/30">
              <h2 className="text-xs font-extrabold uppercase tracking-widest text-sky-300">
                QR → Telegram Mini App (opcional)
              </h2>
              <p className="text-xs text-white/70 leading-relaxed">
                Pega el enlace de tu Mini App de BotFather (ej. <code>https://t.me/TuBot/awards</code>). Al guardarlo, el QR del TV abrirá directamente Telegram con el usuario identificado.
              </p>
              <input
                value={tgBotUrlInput}
                onChange={(e) => setTgBotUrlInput(e.target.value)}
                placeholder="https://t.me/TuBot/awards"
                className="w-full rounded-xl bg-white/10 border border-white/15 px-3 py-2 text-xs font-mono outline-none focus:border-sky-400"
              />
              <button
                onClick={() => {
                  onUpdateConfig({ ...config, telegramBotUrl: tgBotUrlInput.trim() });
                  setCopiedMsg('Link Telegram guardado');
                  setTimeout(() => setCopiedMsg(null), 1800);
                }}
                className="bg-sky-400 text-[#06131d] px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
              >
                Usar en el QR
              </button>
            </div>

            {/* Share links */}
            <div className="glass rounded-3xl p-4 space-y-2.5">
              <h2 className="text-xs font-extrabold uppercase tracking-widest text-amber-300">
                Enlaces directos de esta sala
              </h2>
              {[
                { label: 'Pantalla TV', url: tvUrl },
                { label: 'Votantes (QR)', url: voteUrl },
                { label: 'Control Host', url: hostUrl },
              ].map((item) => (
                <div key={item.label} className="flex items-center gap-2 bg-white/5 rounded-xl p-2">
                  <div className="flex-1 min-w-0">
                    <div className="text-[10px] font-bold uppercase text-white/50">{item.label}</div>
                    <div className="text-xs font-mono truncate text-cyan-200">{item.url}</div>
                  </div>
                  <button
                    onClick={() => copyText(item.url, `Copiado: ${item.label}`)}
                    className="glass p-2 rounded-lg cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            {/* Export / Import JSON */}
            <div className="glass rounded-3xl p-4 space-y-3">
              <h2 className="text-xs font-extrabold uppercase tracking-widest text-white/70">
                Respaldo / Cargar Categorías (JSON)
              </h2>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={exportJson}
                  className="glass py-2.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Exportar JSON
                </button>
                <label className="glass py-2.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" /> Importar JSON
                  <input
                    type="file"
                    accept="application/json"
                    className="hidden"
                    onChange={(e) => importJson(e.target.files?.[0])}
                  />
                </label>
              </div>
              <button
                onClick={() => {
                  if (confirm('¿Restablecer todo a los datos de demostración?')) {
                    onResetAll(createDefaultConfig(), createDefaultLiveState());
                  }
                }}
                className="w-full py-2.5 rounded-xl bg-rose-500/20 border border-rose-400/40 text-xs font-bold text-rose-200 cursor-pointer"
              >
                Restablecer evento demo
              </button>
            </div>

            {/* General settings */}
            <div className="glass rounded-3xl p-4 space-y-2.5">
              <h2 className="text-xs font-extrabold uppercase tracking-widest text-white/70">
                Ajustes generales
              </h2>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] text-white/50 uppercase">PIN de Host</label>
                  <input
                    value={config.hostPin}
                    onChange={(e) => onUpdateConfig({ ...config, hostPin: e.target.value })}
                    className="w-full rounded-xl bg-white/10 border border-white/15 px-3 py-2 text-sm font-mono outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-white/50 uppercase">Código de sala</label>
                  <input
                    value={config.roomCode}
                    onChange={(e) => onUpdateConfig({ ...config, roomCode: e.target.value.toUpperCase() })}
                    className="w-full rounded-xl bg-white/10 border border-white/15 px-3 py-2 text-sm font-mono outline-none"
                  />
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
