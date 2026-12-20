import { displayName } from '../lib/names';
import { useEffect, useMemo, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Award,
  BarChart3,
  Clock,
  Maximize2,
  Minimize2,
  Music,
  Radio,
  Shield,
  Smartphone,
  Sparkles,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Vote,
} from 'lucide-react';
import type { Category, EventConfig, LiveState, Participant, PresenceMap, SocialPost, VotesMap } from '../types';
import { audioEngine } from '../lib/audio';
import { fireWinnerConfetti } from '../lib/confetti';
import { getActivePresenceCount, tallyVotes, type SyncTransport } from '../lib/sync';
import { NO_RUNOFF } from '../data/defaultEvent';
import { activeCandidates, revealSteps, tiedForFirst, voteKey } from '../lib/voting';
import { Avatar } from './Avatar';
import { RaffleSlide } from './RaffleSlide';
import { PostCard } from './SocialParts';
import { REACTIONS, type SocialState } from '../lib/social';
import { QRCorner } from './QRCorner';

interface TVStageProps {
  config: EventConfig;
  live: LiveState;
  votes: VotesMap;
  presence: PresenceMap;
  joinUrl: string;
  hostUrl: string;
  transport: SyncTransport;
  onOpenHost: () => void;
  onOpenVote: () => void;
  onLocalLiveChange: (patch: Partial<LiveState>) => void;
  social: SocialState;
  winnerImages?: Record<string, string>;
}

export function TVStage({
  config,
  live,
  votes,
  presence,
  joinUrl,
  hostUrl,
  transport,
  onOpenHost,
  onOpenVote,
  onLocalLiveChange,
  social,
  winnerImages = {},
}: TVStageProps) {
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());
  const lastAudioTriggerRef = useRef<number>(live.audioTriggerId);
  const lastStageKeyRef = useRef<string>('');
  const lastTickSecRef = useRef<number>(-1);

  const slide = config.slides[live.currentSlideIndex] ?? config.slides[0];
  const category = useMemo<Category | undefined>(
    () => (slide?.kind === 'category' ? config.categories.find((c) => c.id === slide.categoryId) : undefined),
    [slide, config.categories]
  );

  const connectedCount = useMemo(
    () => Math.max(getActivePresenceCount(presence), Object.keys(presence).length),
    [presence]
  );

  const participantMap = useMemo(() => {
    const map = new Map<string, Participant>();
    config.participants.forEach((p) => map.set(p.id, p));
    return map;
  }, [config.participants]);

  // Live timer loop for countdown
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 120);
    return () => clearInterval(id);
  }, []);

  const remainingMs = useMemo(() => {
    if (live.votingStatus === 'open' && live.votingEndsAt) {
      return Math.max(0, live.votingEndsAt - nowMs);
    }
    return Math.max(0, live.votingRemainingMs);
  }, [live.votingStatus, live.votingEndsAt, live.votingRemainingMs, nowMs]);

  const remainingSec = Math.ceil(remainingMs / 1000);

  // Sync audio mute & volume
  useEffect(() => {
    audioEngine.setMuted(live.muted);
    audioEngine.setVolume(live.musicVolume);
  }, [live.muted, live.musicVolume]);

  // Trigger audio cues dispatched from Host
  useEffect(() => {
    if (live.audioTriggerId !== lastAudioTriggerRef.current) {
      lastAudioTriggerRef.current = live.audioTriggerId;
      if (live.activeAudioCue) {
        audioEngine.playCue(live.activeAudioCue, category?.customAudioDataUrl);
      }
    }
  }, [live.audioTriggerId, live.activeAudioCue, category?.customAudioDataUrl]);

  // Auto confetti + celebration on winner reveal
  useEffect(() => {
    const stageKey = `${slide?.id ?? ''}_${live.categoryStage}`;
    if (stageKey !== lastStageKeyRef.current) {
      lastStageKeyRef.current = stageKey;
      if (slide?.kind === 'category' && live.categoryStage === 'winner' && category?.type !== 'live_vote') {
        fireWinnerConfetti();
        audioEngine.stopTension();
        audioEngine.playCue('fanfare');
      } else if (slide?.kind === 'category' && live.categoryStage === 'suspense') {
        audioEngine.playCue('drumroll');
      } else if (slide?.kind === 'finale') {
        fireWinnerConfetti();
        audioEngine.playCue('fanfare');
      }
    }
  }, [slide?.id, slide?.kind, live.categoryStage, category?.type]);

  // Final 10 seconds countdown tick
  useEffect(() => {
    if (
      slide?.kind === 'category' &&
      category?.type === 'live_vote' &&
      live.votingStatus === 'open' &&
      remainingSec <= 10 &&
      remainingSec > 0 &&
      remainingSec !== lastTickSecRef.current
    ) {
      lastTickSecRef.current = remainingSec;
      audioEngine.playCue('tick');
    }
  }, [slide?.kind, category?.type, live.votingStatus, remainingSec]);

  // Fullscreen listener
  useEffect(() => {
    const onFs = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const unlockAudio = () => {
    setAudioUnlocked(true);
    audioEngine.playCue('chime');
  };

  // Keyboard navigation (convenient if connected to laptop/wireless presenter)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        if (live.currentSlideIndex < config.slides.length - 1) {
          onLocalLiveChange({
            currentSlideIndex: live.currentSlideIndex + 1,
            categoryStage: 'intro',
            revealedNomineeCount: 0,
            voteRevealCount: 0,
            runoff: NO_RUNOFF,
            spotlightMomentId: '',
            votingStatus: 'idle',
          });
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (live.currentSlideIndex > 0) {
          onLocalLiveChange({
            currentSlideIndex: live.currentSlideIndex - 1,
            categoryStage: 'intro',
            revealedNomineeCount: 0,
            voteRevealCount: 0,
            runoff: NO_RUNOFF,
            spotlightMomentId: '',
            votingStatus: 'idle',
          });
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [live.currentSlideIndex, config.slides.length, onLocalLiveChange]);

  const isWelcomeSlide = slide?.kind === 'welcome';

  return (
    <div
      className="gala-bg w-full min-h-screen h-screen overflow-hidden relative flex flex-col text-white"
      onClick={() => !audioUnlocked && unlockAudio()}
    >
      {/* Decorative Grid & Spotlights */}
      <div className="gala-grid absolute inset-0 pointer-events-none" />
      <div
        className="absolute -top-36 left-1/4 w-96 h-[680px] pointer-events-none animate-spotlight origin-top"
        style={{
          background:
            'linear-gradient(180deg, rgba(251,191,36,0.16) 0%, rgba(168,85,247,0.06) 45%, transparent 100%)',
          clipPath: 'polygon(35% 0%, 65% 0%, 100% 100%, 0% 100%)',
        }}
      />
      <div
        className="absolute -top-36 right-1/4 w-96 h-[680px] pointer-events-none animate-spotlight origin-top"
        style={{
          animationDelay: '-4s',
          background:
            'linear-gradient(180deg, rgba(34,211,238,0.15) 0%, rgba(168,85,247,0.05) 45%, transparent 100%)',
          clipPath: 'polygon(35% 0%, 65% 0%, 100% 100%, 0% 100%)',
        }}
      />

      {/* Top Broadcast Bar */}
      <header className="relative z-20 flex items-center justify-between px-6 lg:px-10 pt-4 pb-2">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-300 to-amber-600 flex items-center justify-center shadow-[0_0_24px_rgba(251,191,36,0.45)]">
            <Trophy className="w-5 h-5 text-[#1a1004]" />
          </div>
          <div>
            <div className="font-display font-extrabold tracking-wide text-sm uppercase text-amber-300">
              {config.eventTitle}
            </div>
            <div className="text-[11px] text-white/50 tracking-wider uppercase flex items-center gap-2">
              <span>
                {live.currentSlideIndex + 1} / {config.slides.length}
              </span>
              <span className="w-1 h-1 rounded-full bg-white/30" />
              <span className="inline-flex items-center gap-1 text-emerald-300/90">
                <Radio className="w-3 h-3 animate-pulse" />
                {transport === 'firebase' ? 'En Vivo (Nube)' : 'Local Demo'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden sm:inline-flex items-center gap-1.5 glass px-3 py-1.5 rounded-full text-xs font-semibold text-cyan-200">
            <Users className="w-3.5 h-3.5" />
            {connectedCount} conectados
          </span>
          {!audioUnlocked && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                unlockAudio();
              }}
              className="glass px-3 py-1.5 rounded-full text-xs font-semibold text-amber-200 border border-amber-400/40 flex items-center gap-1.5 hover:bg-amber-400/20 transition cursor-pointer"
            >
              <Music className="w-3.5 h-3.5" />
              Activar Audio
            </button>
          )}
          <button
            onClick={(e) => {
              e.stopPropagation();
              onLocalLiveChange({ muted: !live.muted });
            }}
            className="glass p-2 rounded-full hover:bg-white/15 transition cursor-pointer"
            title={live.muted ? 'Activar sonido' : 'Silenciar'}
          >
            {live.muted ? <VolumeX className="w-4 h-4 text-rose-300" /> : <Volume2 className="w-4 h-4 text-amber-200" />}
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              toggleFullscreen();
            }}
            className="glass p-2 rounded-full hover:bg-white/15 transition cursor-pointer"
            title="Pantalla completa"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Main Stage Area */}
      <main
        className={`relative z-10 flex-1 flex flex-col items-center justify-center px-6 lg:px-14 pb-8 pt-2 overflow-hidden transition-[padding] ${
          live.chatHidden ? '' : 'lg:pr-[22rem]'
        }`}
      >
        {slide?.kind === 'welcome' && (
          <WelcomeSlide
            config={config}
            joinUrl={joinUrl}
            hostUrl={hostUrl}
            connectedCount={connectedCount}
          />
        )}

        {slide?.kind === 'tribute' && (
          <TributeSlide
            emoji={slide.emoji ?? '🧠'}
            title={slide.title ?? ''}
            subtitle={slide.subtitle ?? ''}
            honoreeName={slide.honoreeName ?? 'Neilot'}
            honoreeTag={slide.honoreeTag}
          />
        )}

        {slide?.kind === 'section' && (
          <SectionSlide
            emoji={slide.emoji ?? '✨'}
            title={slide.title ?? ''}
            subtitle={slide.subtitle ?? ''}
            sectionType={slide.sectionType ?? 'objective'}
          />
        )}

        {slide?.kind === 'judges' && (
          <JudgesSlide config={config} image={winnerImages['judges']} />
        )}

        {slide?.kind === 'category' && category && (
          <CategoryStageView
            category={category}
            live={live}
            config={config}
            participantMap={participantMap}
            votes={votes[voteKey(category.id, live)]}
            connectedCount={connectedCount}
            remainingSec={remainingSec}
            winnerImage={winnerImages[category.id]}
          />
        )}

        {slide?.kind === 'moment' && (
          <MomentSlide
            slide={slide}
            moments={social.moments}
            spotlightId={live.spotlightMomentId}
            participantMap={participantMap}
          />
        )}

        {slide?.kind === 'raffle' && (
          <RaffleSlide slide={slide} live={live} participantMap={participantMap} presence={presence} />
        )}

        {slide?.kind === 'finale' && (
          <FinaleSlide config={config} />
        )}
      </main>

      {!live.chatHidden && <ChatPanel comments={social.comments} participantMap={participantMap} />}

      {slide?.kind === 'category' && category && live.categoryStage === 'winner' && (
        <ReactionLayer
          resetKey={`${category.id}_${live.runoff?.round ?? 0}`}
          counts={social.winner.key === voteKey(category.id, live) ? social.winner.counts : {}}
        />
      )}

      {/* Always-visible Corner QR (hidden on welcome since welcome has a giant QR) */}
      <QRCorner
        joinUrl={joinUrl}
        roomCode={config.roomCode}
        visible={live.qrVisible && !isWelcomeSlide}
        size={live.qrSize}
        connectedCount={connectedCount}
        highlight={category?.type === 'live_vote' && live.votingStatus === 'open'}
      />

      {/* Subtle Bottom-Left Quick Mode Switcher */}
      <div className="fixed bottom-4 left-4 z-30 flex items-center gap-2 opacity-60 hover:opacity-100 transition-opacity">
        <button
          onClick={(e) => {
            e.stopPropagation();
            onOpenHost();
          }}
          className="glass px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 hover:bg-amber-400/20 hover:border-amber-400/50 transition cursor-pointer"
        >
          <Shield className="w-3.5 h-3.5 text-amber-300" />
          Host
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onOpenVote();
          }}
          className="glass px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 hover:bg-cyan-400/20 hover:border-cyan-400/50 transition cursor-pointer"
        >
          <Smartphone className="w-3.5 h-3.5 text-cyan-300" />
          Votar
        </button>
      </div>
    </div>
  );
}

/* ==================== WELCOME SLIDE ==================== */
function WelcomeSlide({
  config,
  joinUrl,
  connectedCount,
}: {
  config: EventConfig;
  joinUrl: string;
  hostUrl: string;
  connectedCount: number;
}) {
  return (
    <div className="w-full max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-center animate-pop-in">
      <div className="lg:col-span-7 flex flex-col items-center lg:items-start text-center lg:text-left gap-5">
        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full glass border-amber-400/40 text-amber-300 text-xs font-bold tracking-[0.2em] uppercase">
          <Sparkles className="w-4 h-4" />
          {config.eventSubtitle} • {config.year}
        </div>

        <h1 className="font-display font-black text-5xl sm:text-6xl lg:text-7xl xl:text-8xl leading-[0.95] tracking-tight">
          <span className="text-gold-gradient animate-shimmer block">FURROS</span>
          <span className="text-white drop-shadow-[0_0_30px_rgba(168,85,247,0.45)] block">
            AWARDS {config.year}
          </span>
        </h1>

        <p className="text-lg sm:text-xl text-white/75 max-w-xl leading-relaxed">
          Premiando los datos épicos, el talento del año elegido por nuestro consejo y los momentos más locos con{' '}
          <span className="text-cyan-300 font-semibold">votación anónima en vivo</span>.
        </p>

        <div className="flex flex-wrap items-center justify-center lg:justify-start gap-3 pt-2">
          <div className="glass px-4 py-2 rounded-xl flex items-center gap-2 text-sm">
            <BarChart3 className="w-4 h-4 text-cyan-300" />
            <span>{config.categories.filter((c) => c.type === 'objective').length} Objetivas</span>
          </div>
          <div className="glass px-4 py-2 rounded-xl flex items-center gap-2 text-sm">
            <Award className="w-4 h-4 text-amber-300" />
            <span>{config.categories.filter((c) => c.type === 'recognition').length} Reconocimiento</span>
          </div>
          <div className="glass px-4 py-2 rounded-xl flex items-center gap-2 text-sm">
            <Vote className="w-4 h-4 text-fuchsia-300" />
            <span>{config.categories.filter((c) => c.type === 'live_vote').length} En Vivo</span>
          </div>
        </div>
      </div>

      <div className="lg:col-span-5 flex flex-col items-center">
        <div className="glass-gold rounded-3xl p-6 flex flex-col items-center gap-4 animate-float-slow max-w-xs w-full">
          <span className="text-xs font-extrabold uppercase tracking-[0.22em] text-amber-200">
            ¡Únete desde tu celular!
          </span>
          <div className="bg-white rounded-2xl p-3 shadow-2xl">
            <QRCodeSVG value={joinUrl} size={200} level="M" fgColor="#090714" bgColor="#ffffff" />
          </div>
          <div className="text-center space-y-1">
            <div className="font-display font-bold text-2xl tracking-widest text-amber-300">
              {config.roomCode}
            </div>
            <div className="text-xs text-white/70 flex items-center justify-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-cyan-300" />
              <span>{connectedCount} furros listos en sala</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ==================== TRIBUTE SLIDE (NEILOT) ==================== */
function TributeSlide({
  emoji,
  title,
  subtitle,
  honoreeName,
  honoreeTag,
}: {
  emoji: string;
  title: string;
  subtitle: string;
  honoreeName: string;
  honoreeTag?: string;
}) {
  return (
    <div className="w-full max-w-4xl mx-auto flex flex-col items-center text-center gap-6 animate-pop-in">
      <div className="glass-gold rounded-3xl p-10 sm:p-12 flex flex-col items-center gap-5 w-full relative overflow-hidden">
        <span className="glass px-4 py-1 rounded-full text-xs font-extrabold uppercase tracking-[0.22em] text-amber-200 border border-amber-400/40">
          {title}
        </span>
        <div className="text-7xl sm:text-8xl animate-float-slow select-none">{emoji}</div>
        <h2 className="font-display font-black text-5xl sm:text-6xl text-gold-gradient tracking-tight">
          {honoreeName}
        </h2>
        {honoreeTag && (
          <div className="font-mono text-sm text-cyan-200/90 -mt-3">{honoreeTag}</div>
        )}
        <p className="text-lg sm:text-2xl text-white/85 max-w-2xl leading-relaxed">
          {subtitle}
        </p>
        <div className="pt-2 text-xs font-bold uppercase tracking-[0.22em] text-amber-200/75">
          ¡Un aplauso para {honoreeName}! 👏✨
        </div>
      </div>
    </div>
  );
}

/* ==================== SECTION DIVIDER SLIDE ==================== */
function SectionSlide({
  emoji,
  title,
  subtitle,
  sectionType,
}: {
  emoji: string;
  title: string;
  subtitle: string;
  sectionType: Category['type'];
}) {
  const palette =
    sectionType === 'objective'
      ? { badge: 'text-cyan-300 border-cyan-400/40', label: 'Datos Reales 2026', glow: 'rgba(34,211,238,0.35)' }
      : sectionType === 'recognition'
      ? { badge: 'text-amber-300 border-amber-400/40', label: 'Selección del Consejo', glow: 'rgba(251,191,36,0.35)' }
      : { badge: 'text-fuchsia-300 border-fuchsia-400/40', label: 'Tiempo Real • Anónimo', glow: 'rgba(232,121,249,0.38)' };

  return (
    <div className="flex flex-col items-center text-center gap-6 max-w-4xl animate-pop-in">
      <div
        className="text-8xl sm:text-9xl animate-float-slow select-none"
        style={{ filter: `drop-shadow(0 0 40px ${palette.glow})` }}
      >
        {emoji}
      </div>
      <span className={`glass px-5 py-1.5 rounded-full text-xs font-extrabold uppercase tracking-[0.22em] border ${palette.badge}`}>
        {palette.label}
      </span>
      <h2 className="font-display font-black text-5xl sm:text-6xl lg:text-7xl tracking-tight text-white drop-shadow-2xl">
        {title}
      </h2>
      <p className="text-xl sm:text-2xl text-white/70 max-w-2xl leading-relaxed">{subtitle}</p>
    </div>
  );
}

/* ==================== 5 JUDGES COUNCIL SLIDE ==================== */
function JudgesSlide({ config, image }: { config: EventConfig; image?: string }) {
  return (
    <div className={`w-full max-w-7xl mx-auto flex flex-col items-center ${image ? 'gap-4' : 'gap-8'} animate-pop-in`}>
      <div className="text-center space-y-2">
        <span className="glass px-4 py-1 rounded-full text-xs font-extrabold uppercase tracking-[0.22em] text-amber-300 border border-amber-400/35 inline-flex items-center gap-1.5">
          ⚖️ Delibero Oficial 2026
        </span>
        <h2 className={`font-display font-black ${image ? 'text-4xl' : 'text-4xl sm:text-6xl'} tracking-tight text-gold-gradient`}>
          El Consejo de Jurados
        </h2>
        <p className={`text-base sm:text-xl text-white/70 max-w-2xl mx-auto ${image ? 'hidden' : ''}`}>
          Ellos son los 5 furros que eligieron los nominados y ganadores de las categorías de reconocimiento
        </p>
      </div>

      {image && (
        <img
          src={image}
          alt=""
          className="h-[36vh] max-w-full aspect-video object-cover rounded-3xl border-2 border-amber-300/50 shadow-[0_0_60px_rgba(251,191,36,0.25)]"
        />
      )}

      <div className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 lg:gap-5 w-full ${image ? 'lg:pr-40' : ''}`}>
        {config.judges.slice(0, 5).map((judge, idx) => (
          <div
            key={judge.id}
            className="glass rounded-3xl p-5 flex flex-col items-center text-center gap-3 border border-white/15 hover:border-amber-400/50 transition-all animate-pop-in relative overflow-hidden"
            style={{ animationDelay: `${idx * 110}ms` }}
          >
            <div
              className="absolute inset-x-0 top-0 h-1"
              style={{ background: `linear-gradient(90deg, transparent, ${judge.color}, transparent)` }}
            />
            <span className="text-[10px] font-bold uppercase tracking-widest text-white/45">
              Jurado #{idx + 1}
            </span>
            <Avatar
              name={judge.name}
              avatarUrl={judge.avatarUrl}
              emoji={judge.emoji}
              color={judge.color}
              size={image ? 'md' : 'lg'}
            />
            <div className="space-y-0.5">
              <h3 className="font-display font-bold text-xl text-white">{judge.name}</h3>
              {judge.species && (
                <div className="text-xs font-semibold text-amber-200/80">{judge.species}</div>
              )}
              <div className="text-[11px] font-semibold uppercase tracking-wide text-cyan-300/90 pt-1">
                {judge.role}
              </div>
              {judge.telegram && (
                <div className="text-[11px] text-white/45 font-mono">{judge.telegram}</div>
              )}
            </div>
            {judge.quote && !image && (
              <p className="text-xs text-white/65 italic leading-snug border-t border-white/10 pt-2.5 mt-auto">
                “{judge.quote}”
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ==================== CATEGORY STAGE VIEW ==================== */
function CategoryStageView({
  category,
  live,
  config,
  participantMap,
  votes,
  connectedCount,
  remainingSec,
  winnerImage,
}: {
  category: Category;
  live: LiveState;
  config: EventConfig;
  participantMap: Map<string, Participant>;
  votes: Record<string, string> | undefined;
  connectedCount: number;
  remainingSec: number;
  winnerImage?: string;
}) {
  const typeMeta = category.isSpecial
    ? { label: '⭐ Categoría Especial 2026', color: 'text-amber-200 border-amber-400/70' }
    : category.type === 'objective'
    ? { label: 'Categoría Objetiva', color: 'text-cyan-300 border-cyan-400/40' }
    : category.type === 'recognition'
    ? { label: 'Reconocimiento del Consejo', color: 'text-amber-300 border-amber-400/40' }
    : { label: 'Votación en Vivo • Anónima', color: 'text-fuchsia-300 border-fuchsia-400/40' };

  return (
    <div className="w-full max-w-6xl mx-auto flex flex-col items-center gap-6">
      {/* Category Header */}
      <div className="text-center space-y-2 animate-pop-in">
        <span
          className={`glass px-4 py-1 rounded-full text-xs font-extrabold uppercase tracking-[0.22em] border inline-flex items-center gap-2 ${typeMeta.color}`}
        >
          <span>{category.emoji}</span>
          {typeMeta.label}
        </span>
        <h2 className="font-display font-black text-4xl sm:text-5xl lg:text-6xl tracking-tight text-white">
          {category.title}
        </h2>
        <p className="text-base sm:text-lg text-white/70 max-w-2xl mx-auto">
          {category.subtitle}
        </p>
      </div>

      {/* Stage Body */}
      {live.categoryStage === 'intro' && (
        <div className="flex flex-col items-center gap-6 py-8 animate-pop-in">
          <div
            className="w-40 h-40 rounded-full glass flex items-center justify-center text-8xl relative animate-float-slow"
            style={{
              borderColor: category.accentColor,
              boxShadow: `0 0 80px ${category.accentColor}55`,
            }}
          >
            <div
              className="absolute inset-0 rounded-full animate-pulse-ring border-2"
              style={{ borderColor: category.accentColor }}
            />
            {category.emoji}
          </div>
          <p className="text-white/50 text-sm uppercase tracking-[0.25em] font-semibold">
            {category.type === 'live_vote'
              ? 'Prepárense para votar desde su celular'
              : category.type === 'objective'
              ? 'Cargando estadísticas reales del 2026...'
              : 'Nominados deliberados por los 5 jurados'}
          </p>
        </div>
      )}

      {category.type === 'objective' && live.categoryStage !== 'intro' && (
        <ObjectiveStageBody
          category={category}
          live={live}
          participantMap={participantMap}
        />
      )}

      {category.type === 'recognition' && live.categoryStage !== 'intro' && (
        <RecognitionStageBody
          category={category}
          live={live}
          participantMap={participantMap}
          image={winnerImage}
        />
      )}

      {category.type === 'live_vote' && live.categoryStage !== 'intro' && (
        <LiveVoteStageBody
          category={category}
          live={live}
          config={config}
          participantMap={participantMap}
          votes={votes}
          connectedCount={connectedCount}
          remainingSec={remainingSec}
        />
      )}
    </div>
  );
}

/* ==================== OBJECTIVE STATS VIEW ==================== */
function ObjectiveStageBody({
  category,
  live,
  participantMap,
}: {
  category: Category;
  live: LiveState;
  participantMap: Map<string, Participant>;
}) {
  const entries = useMemo(() => {
    const list = [...(category.entries ?? [])];
    return category.lowerIsBetter
      ? list.sort((a, b) => a.value - b.value)
      : list.sort((a, b) => b.value - a.value);
  }, [category.entries, category.lowerIsBetter]);

  const maxVal = Math.max(...entries.map((e) => e.value), 1);
  const minVal = Math.max(Math.min(...entries.map((e) => e.value), 0.1), 0.001);
  const showWinner = live.categoryStage === 'winner';
  const showSuspense = live.categoryStage === 'suspense';
  // Ranking con incógnitas: las cifras se ven, los nombres se revelan de abajo hacia arriba.
  const total = entries.length;
  const revealed = Math.min(live.voteRevealCount ?? 0, total);
  const lastChimeRef = useRef(0);
  useEffect(() => {
    if (live.categoryStage !== 'nominees') {
      lastChimeRef.current = 0;
      return;
    }
    if (revealed > lastChimeRef.current) audioEngine.playCue('chime');
    lastChimeRef.current = revealed;
  }, [live.categoryStage, revealed]);

  if (showSuspense) {
    return (
      <div className="glass-gold rounded-3xl p-12 flex flex-col items-center gap-4 animate-drum-shake">
        <div className="text-7xl">🥁</div>
        <div className="font-display font-black text-3xl sm:text-4xl text-gold-gradient tracking-wide">
          ¿Quién lidera los números?
        </div>
      </div>
    );
  }

  if (showWinner && entries[0]) {
    const winner = participantMap.get(entries[0].participantId);
    return (
      <div className="w-full max-w-4xl flex flex-col items-center gap-6 animate-winner">
        <div className="glass-gold rounded-3xl px-10 py-8 flex flex-col sm:flex-row items-center gap-7 w-full justify-center relative overflow-hidden">
          <Avatar
            name={winner?.name ?? 'Ganador'}
            avatarUrl={winner?.avatarUrl}
            emoji={winner?.emoji ?? '🏆'}
            color={winner?.color ?? category.accentColor}
            size="2xl"
            glow
            crown
          />
          <div className="text-center sm:text-left space-y-2 max-w-lg">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-[0.22em] text-amber-300">
              <Trophy className="w-4 h-4" /> #1 Oficial 2026
            </span>
            <h3 className="font-display font-black text-4xl sm:text-5xl text-white leading-tight">
              {winner?.name ?? entries[0].participantId}
            </h3>
            {winner?.species && (
              <div className="text-base text-amber-200/90 font-semibold">
                {winner.species} {winner.telegram ? `• ${winner.telegram}` : ''}
              </div>
            )}
            <div className="font-display font-black text-4xl sm:text-5xl text-gold-gradient pt-1">
              {entries[0].value.toLocaleString('es-ES')}{' '}
              <span className="text-xl text-amber-200/80 font-bold">{category.statUnit ?? ''}</span>
            </div>
            {category.highlightNote && (
              <div className="text-xs sm:text-sm text-amber-100/80 bg-black/25 border border-amber-400/25 rounded-xl px-3.5 py-2 italic">
                {category.highlightNote}
              </div>
            )}
          </div>
        </div>

        {/* Runner-up bars */}
        <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
          {entries.slice(1, 3).map((entry, idx) => {
            const p = participantMap.get(entry.participantId);
            return (
              <div key={entry.participantId} className="glass rounded-2xl p-4 flex items-center gap-3">
                <span className="font-display font-black text-xl text-white/40 w-7">#{idx + 2}</span>
                <Avatar name={p?.name ?? ''} avatarUrl={p?.avatarUrl} emoji={p?.emoji} color={p?.color} size="sm" />
                <div className="min-w-0">
                  <div className="font-bold truncate">{p?.name ?? entry.participantId}</div>
                  <div className="text-xs text-cyan-300 font-semibold">
                    {entry.value.toLocaleString('es-ES')} {category.statUnit ?? ''}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-4xl flex flex-col gap-3.5 animate-pop-in">
      {entries.map((entry, idx) => {
        const known = idx >= total - revealed;
        const justRevealed = known && idx === total - revealed;
        const p = known ? participantMap.get(entry.participantId) : undefined;
        const rawPct = category.lowerIsBetter
          ? Math.round((minVal / Math.max(entry.value, 0.001)) * 100)
          : Math.round((entry.value / maxVal) * 100);
        const pct = Math.max(14, Math.min(100, rawPct));
        return (
          <div
            key={entry.participantId}
            className={`glass rounded-2xl p-4 flex items-center gap-4 animate-pop-in ${
              justRevealed ? 'border border-amber-400/60 shadow-[0_0_30px_rgba(251,191,36,0.25)]' : ''
            }`}
            style={{ animationDelay: `${idx * 120}ms` }}
          >
            <div className="font-display font-black text-2xl w-9 text-center text-white/50">
              #{idx + 1}
            </div>
            {known ? (
              <Avatar name={p?.name ?? ''} avatarUrl={p?.avatarUrl} emoji={p?.emoji} color={p?.color} size="md" glow={justRevealed} />
            ) : (
              <div className="w-16 h-16 shrink-0 rounded-full border-2 border-white/25 bg-white/10 flex items-center justify-center font-display font-black text-3xl text-white/70">
                ?
              </div>
            )}
            <div className="flex-1 min-w-0 space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <div className="font-display font-bold text-xl truncate">
                  {known ? (
                    <>
                      {p?.name ?? entry.participantId}{' '}
                      {p?.species && <span className="text-xs text-white/50 font-normal">• {p.species}</span>}
                    </>
                  ) : (
                    <span className="text-white/60 tracking-[0.3em]">? ? ?</span>
                  )}
                </div>
                <div className="font-display font-extrabold text-xl text-cyan-300 shrink-0">
                  {entry.value.toLocaleString('es-ES')} {category.statUnit ?? ''}
                </div>
              </div>
              <div className="h-3 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-1000"
                  style={{
                    width: `${pct}%`,
                    background: known
                      ? `linear-gradient(90deg, ${p?.color ?? category.accentColor}, ${category.accentColor})`
                      : 'linear-gradient(90deg, rgba(255,255,255,0.25), rgba(255,255,255,0.12))',
                  }}
                />
              </div>
            </div>
          </div>
        );
      })}
      {category.highlightNote && revealed >= total && (
        <div className="text-center text-xs sm:text-sm text-white/65 italic pt-1">
          {category.highlightNote}
        </div>
      )}
    </div>
  );
}

/* ==================== RECOGNITION VIEW ==================== */
function RecognitionStageBody({
  category,
  live,
  participantMap,
  image,
}: {
  category: Category;
  live: LiveState;
  participantMap: Map<string, Participant>;
  image?: string;
}) {
  const nomineeIds = category.nominees ?? [];
  const winner = category.winnerId ? participantMap.get(category.winnerId) : undefined;

  if (live.categoryStage === 'suspense') {
    return (
      <div className="glass-gold rounded-3xl px-14 py-12 flex flex-col items-center gap-4 animate-drum-shake">
        <div className="text-8xl">✉️</div>
        <div className="font-display font-black text-4xl text-gold-gradient">
          Y el ganador es...
        </div>
      </div>
    );
  }

  if (live.categoryStage === 'winner') {
    if (category.winnerStatus === 'no_consensus') {
      return (
        <div className="w-full max-w-3xl glass rounded-3xl px-10 py-10 flex flex-col items-center text-center gap-4 animate-winner border border-amber-400/45">
          <div className="text-7xl">🤷‍♂️</div>
          <span className="px-4 py-1 rounded-full bg-rose-500/20 border border-rose-400/45 text-xs font-extrabold uppercase tracking-[0.22em] text-rose-200">
            No hubo consenso en el consejo
          </span>
          <h3 className="font-display font-black text-4xl sm:text-5xl text-white">
            ¡Empate / Decisión en la sala!
          </h3>
          {category.judgeNote && (
            <p className="text-base text-white/75 max-w-xl">{category.judgeNote}</p>
          )}
        </div>
      );
    }

    if (category.winnerStatus === 'tiebreaker') {
      return (
        <div className="w-full max-w-3xl glass-gold rounded-3xl px-10 py-10 flex flex-col items-center text-center gap-4 animate-winner">
          <div className="text-7xl">⚖️</div>
          <span className="px-4 py-1 rounded-full bg-amber-400/20 border border-amber-400/50 text-xs font-extrabold uppercase tracking-[0.22em] text-amber-200">
            Desempate en vivo
          </span>
          <h3 className="font-display font-black text-4xl sm:text-5xl text-gold-gradient">
            {category.judgeNote || '¡Furhex desempata esta categoría!'}
          </h3>
        </div>
      );
    }

    if (category.winnerStatus === 'pending' || !winner) {
      return (
        <div className="w-full max-w-3xl glass rounded-3xl px-10 py-10 flex flex-col items-center text-center gap-4 animate-pop-in border border-cyan-400/40">
          <div className="text-7xl">✉️</div>
          <span className="px-4 py-1 rounded-full bg-cyan-500/20 border border-cyan-400/40 text-xs font-extrabold uppercase tracking-[0.22em] text-cyan-200">
            Sobre sellado
          </span>
          <h3 className="font-display font-black text-4xl text-white">
            Ganador por anunciar en vivo
          </h3>
          {category.judgeNote && (
            <p className="text-base text-white/70 max-w-xl">{category.judgeNote}</p>
          )}
        </div>
      );
    }

    const badge = (
      <span className="px-4 py-1 rounded-full bg-amber-400/20 border border-amber-400/50 text-xs font-extrabold uppercase tracking-[0.22em] text-amber-200 inline-flex items-center gap-1.5">
        <Trophy className="w-4 h-4" />
        {category.winnerStatus === 'unanimous' ? '¡Ganador UNÁNIME del Consejo!' : 'Ganador del Consejo'}
      </span>
    );
    const note = category.judgeNote && (
      <p className="text-base sm:text-lg text-amber-100/85 italic max-w-2xl border-t border-white/15 pt-3">
        “{category.judgeNote}”
      </p>
    );

    if (image) {
      // Con imagen: banner arriba, imagen grande al centro, nombre debajo.
      return (
        <div className="w-full max-w-6xl flex flex-col items-center text-center gap-3 animate-winner">
          {badge}
          <img
            src={image}
            alt=""
            className="h-[42vh] max-w-full aspect-video object-cover rounded-3xl border-2 border-amber-300/50 shadow-[0_0_60px_rgba(251,191,36,0.25)]"
          />
          <h3 className="font-display font-black text-5xl lg:text-6xl text-gold-gradient leading-tight">
            {winner.name}
          </h3>
          {(winner.species || winner.telegram) && (
            <div className="text-lg text-white/80 font-semibold -mt-1">
              {winner.species ?? ''} {winner.telegram ? `• ${winner.telegram}` : ''}
            </div>
          )}
          {note}
        </div>
      );
    }

    return (
      <div className="w-full max-w-3xl glass-gold rounded-3xl px-10 py-10 flex flex-col items-center text-center gap-5 animate-winner relative">
        {badge}
        <Avatar
          name={winner.name}
          avatarUrl={winner.avatarUrl}
          emoji={winner.emoji}
          color={winner.color}
          size="2xl"
          glow
          crown
        />
        <div className="space-y-1">
          <h3 className="font-display font-black text-6xl text-gold-gradient">{winner.name}</h3>
          {(winner.species || winner.telegram) && (
            <div className="text-lg text-white/80 font-semibold">
              {winner.species ?? ''} {winner.telegram ? `• ${winner.telegram}` : ''}
            </div>
          )}
        </div>
        {note}
      </div>
    );
  }

  // Show nominees (all if revealedNomineeCount === 0 or >= length, else progressive reveal!)
  const revealCount =
    live.revealedNomineeCount <= 0 ? nomineeIds.length : Math.min(live.revealedNomineeCount, nomineeIds.length);
  const gridCols =
    nomineeIds.length <= 2
      ? 'grid-cols-2 max-w-2xl'
      : nomineeIds.length === 3
      ? 'grid-cols-3 max-w-4xl'
      : nomineeIds.length === 4
      ? 'grid-cols-2 lg:grid-cols-4 max-w-5xl'
      : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 max-w-6xl';
  const compact = nomineeIds.length > 4;

  return (
    <div className={`grid ${gridCols} gap-4 w-full`}>
      {nomineeIds.map((nid, idx) => {
        const p = participantMap.get(nid);
        const visible = idx < revealCount;
        return (
          <div
            key={nid}
            className={`glass rounded-3xl ${compact ? 'p-4' : 'p-6'} flex flex-col items-center text-center gap-2.5 transition-all duration-500 border border-white/15 ${
              visible ? 'opacity-100 scale-100 animate-pop-in' : 'opacity-20 scale-95 blur-[3px]'
            }`}
            style={{ animationDelay: `${idx * 70}ms` }}
          >
            <Avatar
              name={p?.name ?? 'Nominado'}
              avatarUrl={p?.avatarUrl}
              emoji={visible ? p?.emoji : '❓'}
              color={p?.color ?? category.accentColor}
              size={compact ? 'lg' : 'xl'}
            />
            <div className="space-y-0.5">
              <div className={`font-display font-bold ${compact ? 'text-lg' : 'text-2xl'} text-white`}>
                {visible ? p?.name ?? nid : '???'}
              </div>
              {visible && p?.species && (
                <div className="text-xs font-semibold text-amber-200/80">{p.species}</div>
              )}
              {visible && p?.telegram && (
                <div className="text-[11px] text-white/45 font-mono">{p.telegram}</div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ==================== LIVE VOTING VIEW ==================== */
function LiveVoteStageBody({
  category,
  live,
  config,
  participantMap,
  votes,
  connectedCount,
  remainingSec,
}: {
  category: Category;
  live: LiveState;
  config: EventConfig;
  participantMap: Map<string, Participant>;
  votes: Record<string, string> | undefined;
  connectedCount: number;
  remainingSec: number;
}) {
  const { total, sorted } = useMemo(() => tallyVotes(votes), [votes]);
  const lastRevealRef = useRef('');
  useEffect(() => {
    if (live.categoryStage !== 'winner' || !sorted.length) return;
    const revealed = Math.min(live.voteRevealCount ?? 0, revealSteps(sorted));
    const key = `${category.id}_${live.runoff?.round ?? 0}_${revealed}`;
    if (key === lastRevealRef.current) return;
    lastRevealRef.current = key;
    if (revealed === 0) return;
    if (revealed < revealSteps(sorted)) {
      audioEngine.playCue('chime');
    } else if (tiedForFirst(sorted).length > 1) {
      audioEngine.playCue('tension');
    } else {
      fireWinnerConfetti();
      audioEngine.stopTension();
      audioEngine.playCue('fanfare');
    }
  }, [live.categoryStage, live.voteRevealCount, live.runoff?.round, sorted, category.id]);
  const participationDenominator = Math.max(connectedCount, total, config.participants.length > 0 ? 1 : 0);
  const progressPct =
    participationDenominator > 0 ? Math.min(100, Math.round((total / participationDenominator) * 100)) : 0;

  const isUrgent = live.votingStatus === 'open' && remainingSec <= 10;
  const isWarning = live.votingStatus === 'open' && remainingSec <= 20 && remainingSec > 10;

  if (live.categoryStage === 'suspense') {
    return (
      <div className="glass-gold rounded-3xl px-14 py-12 flex flex-col items-center gap-4 animate-drum-shake">
        <div className="text-8xl">🗳️</div>
        <div className="font-display font-black text-4xl text-gold-gradient">
          Contando los votos anónimos...
        </div>
        <div className="text-white/75 text-lg font-semibold">
          Total recibido: {total} {total === 1 ? 'voto' : 'votos'}
        </div>
      </div>
    );
  }

  if (live.categoryStage === 'winner') {
    if (!sorted.length) {
      return (
        <div className="glass rounded-3xl p-10 text-center space-y-2">
          <div className="text-5xl">🙈</div>
          <div className="font-display font-bold text-2xl">Aún no se registraron votos</div>
        </div>
      );
    }

    const steps = revealSteps(sorted);
    const revealed = Math.min(live.voteRevealCount ?? 0, steps);
    const done = revealed >= steps;
    const tied = tiedForFirst(sorted);
    const rankOf = (count: number) => sorted.findIndex((s) => s.count === count) + 1;
    // Cuenta regresiva: primero el puesto más bajo del top, el #1 al final.
    const shown = sorted.slice(steps - revealed, steps).reverse(); // de peor a mejor
    const rest = done ? shown.filter((x) => rankOf(x.count) !== 1) : shown;
    const top = sorted[0];
    const winner = participantMap.get(top.candidateId);
    const runoffRound = live.runoff && live.runoff.categoryId === category.id ? live.runoff.round : 0;

    const row = (item: (typeof sorted)[number], isNewest: boolean) => {
      const p = participantMap.get(item.candidateId);
      const rank = rankOf(item.count);
      return (
        <div
          key={item.candidateId}
          className={`glass rounded-2xl px-5 py-3 flex items-center gap-4 ${
            isNewest ? 'animate-pop-in border border-amber-400/60 shadow-[0_0_30px_rgba(251,191,36,0.25)]' : ''
          }`}
        >
          <span className="font-display font-black text-3xl text-amber-300 w-14 text-center">#{rank}</span>
          <Avatar name={p?.name ?? ''} avatarUrl={p?.avatarUrl} emoji={p?.emoji} color={p?.color} size="md" />
          <div className="flex-1 min-w-0">
            <div className="font-display font-extrabold text-2xl truncate">{p?.name ?? item.candidateId}</div>
          </div>
          <div className="text-right shrink-0">
            <div className="font-display font-black text-3xl text-cyan-300 leading-none">{item.count}</div>
            <div className="text-[11px] uppercase tracking-widest text-white/55">
              {item.count === 1 ? 'voto' : 'votos'} · {item.percent}%
            </div>
          </div>
        </div>
      );
    };

    return (
      <div className="w-full max-w-3xl flex flex-col items-center gap-5">
        {runoffRound > 0 && (
          <span className="px-4 py-1 rounded-full bg-rose-500/25 border border-rose-400/50 text-xs font-extrabold uppercase tracking-[0.22em] text-rose-200">
            ⚔️ Resultado del desempate{runoffRound > 1 ? ` #${runoffRound}` : ''}
          </span>
        )}

        {revealed === 0 && (
          <div className="glass-gold rounded-3xl px-12 py-10 flex flex-col items-center gap-3 animate-pop-in">
            <div className="text-7xl">🏁</div>
            <div className="font-display font-black text-4xl text-gold-gradient">
              Top {steps} de la comunidad
            </div>
            <div className="text-white/70 text-lg">Total: {total} {total === 1 ? 'voto' : 'votos'}</div>
          </div>
        )}

        {done && tied.length > 1 && (
          <div className="glass-gold rounded-3xl px-10 py-7 w-full flex flex-col items-center gap-4 animate-winner border border-rose-400/50">
            <span className="text-xs font-extrabold uppercase tracking-[0.25em] text-rose-200">
              ⚔️ ¡Empate en el primer lugar!
            </span>
            <div className="flex flex-wrap justify-center gap-6">
              {tied.map((id) => {
                const p = participantMap.get(id);
                const item = sorted.find((x) => x.candidateId === id)!;
                return (
                  <div key={id} className="flex flex-col items-center gap-2">
                    <Avatar name={p?.name ?? ''} avatarUrl={p?.avatarUrl} emoji={p?.emoji} color={p?.color} size="xl" glow />
                    <div className="font-display font-black text-2xl">{p?.name ?? id}</div>
                    <div className="font-display font-extrabold text-xl text-cyan-300">
                      {item.count} {item.count === 1 ? 'voto' : 'votos'}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="text-white/70 text-base">Se decide en una votación de desempate</div>
          </div>
        )}

        {done && tied.length <= 1 && (
          <div className="glass-gold rounded-3xl px-10 py-8 flex flex-col sm:flex-row items-center gap-7 w-full justify-center animate-winner">
            <Avatar
              name={winner?.name ?? 'Ganador'}
              avatarUrl={winner?.avatarUrl}
              emoji={winner?.emoji ?? '👑'}
              color={winner?.color ?? category.accentColor}
              size="2xl"
              glow
              crown
            />
            <div className="text-center sm:text-left space-y-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-[0.22em] text-amber-300">
                <Trophy className="w-4 h-4" /> Elegido por la comunidad
              </span>
              <h3 className="font-display font-black text-5xl sm:text-6xl text-gold-gradient">
                {winner?.name ?? top.candidateId}
              </h3>
              {winner?.species && (
                <div className="text-lg text-white/80 font-semibold">
                  {winner.species} {winner.telegram ? `• ${winner.telegram}` : ''}
                </div>
              )}
              <div className="text-2xl font-display font-extrabold text-cyan-300">
                {top.count} {top.count === 1 ? 'voto' : 'votos'} ({top.percent}%)
              </div>
            </div>
          </div>
        )}

        {rest.length > 0 && (
          <div className={`w-full ${done ? 'grid grid-cols-1 sm:grid-cols-2 gap-3' : 'flex flex-col gap-3'}`}>
            {(done ? [...rest].reverse() : rest).map((item, i, arr) =>
              row(item, !done && i === arr.length - 1)
            )}
          </div>
        )}
      </div>
    );
  }

  // ACTIVE VOTING SCREEN: Timer + Anonymous Participation Progress Bar!
  const candidates = activeCandidates(category, live, config.participants);
  const inRunoff = !!live.runoff && live.runoff.round > 0 && live.runoff.categoryId === category.id;

  return (
    <div className="w-full max-w-4xl flex flex-col items-center gap-6 animate-pop-in">
      {inRunoff && (
        <span className="px-5 py-1.5 rounded-full bg-rose-500/25 border border-rose-400/50 text-sm font-extrabold uppercase tracking-[0.22em] text-rose-200 animate-pulse">
          ⚔️ Votación de desempate · {candidates.length} empatados
        </span>
      )}
      {/* Timer + Status Pill */}
      <div className="glass rounded-3xl px-8 py-6 w-full flex flex-col md:flex-row items-center justify-between gap-6 border border-fuchsia-400/35 shadow-[0_0_50px_rgba(168,85,247,0.22)]">
        <div className="flex items-center gap-5">
          <div
            className={`w-24 h-24 rounded-full flex flex-col items-center justify-center border-4 font-display font-black transition-all ${
              isUrgent
                ? 'border-rose-400 text-rose-300 bg-rose-500/20 scale-105 animate-pulse'
                : isWarning
                ? 'border-amber-400 text-amber-300 bg-amber-500/15'
                : 'border-cyan-400 text-cyan-200 bg-cyan-500/15'
            }`}
          >
            <span className="text-4xl leading-none">{remainingSec}</span>
            <span className="text-[10px] uppercase tracking-widest opacity-80">seg</span>
          </div>
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-[0.2em]">
              <Clock className="w-3.5 h-3.5 text-fuchsia-300" />
              {live.votingStatus === 'open'
                ? 'Votación abierta'
                : live.votingStatus === 'paused'
                ? 'Votación en pausa'
                : live.votingStatus === 'closed'
                ? 'Votación cerrada'
                : 'Listo para abrir'}
            </div>
            <div className="font-display font-bold text-2xl sm:text-3xl text-white">
              ¡Escanea el QR y vota!
            </div>
            <div className="text-xs text-white/60">
              Tu voto es <span className="text-emerald-300 font-semibold">100% anónimo</span>. Los resultados se revelan al final.
            </div>
          </div>
        </div>

        {/* Participation Bar */}
        <div className="w-full md:w-72 space-y-2">
          <div className="flex items-baseline justify-between text-sm">
            <span className="font-bold text-white/80">Participación</span>
            <span className="font-display font-black text-xl text-amber-300">
              {total} / {Math.max(connectedCount, total)}
            </span>
          </div>
          <div className="h-4 rounded-full bg-white/10 overflow-hidden p-0.5 border border-white/10">
            <div
              className="h-full rounded-full transition-all duration-500 relative overflow-hidden"
              style={{
                width: `${progressPct}%`,
                background: 'linear-gradient(90deg, #22d3ee, #a855f7, #fbbf24)',
              }}
            />
          </div>
          <div className="text-right text-xs font-semibold text-cyan-200/80">
            {progressPct}% han votado ya
          </div>
        </div>
      </div>

      {/* Candidate preview strip */}
      <div className="flex flex-wrap items-center justify-center gap-3 max-w-4xl">
        {candidates.slice(0, 12).map((p) => (
          <div key={p.id} className="glass rounded-full pl-1.5 pr-4 py-1.5 flex items-center gap-2 border border-white/10">
            <Avatar name={p.name} avatarUrl={p.avatarUrl} emoji={p.emoji} color={p.color} size="xs" />
            <span className="text-sm font-semibold">{p.name}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ==================== FINALE SLIDE ==================== */
function FinaleSlide({ config }: { config: EventConfig }) {
  return (
    <div className="flex flex-col items-center text-center gap-6 max-w-4xl animate-winner">
      <div className="text-8xl sm:text-9xl animate-float-slow">🥂</div>
      <span className="glass px-5 py-1.5 rounded-full text-xs font-extrabold uppercase tracking-[0.25em] text-amber-300 border border-amber-400/40">
        {config.eventTitle}
      </span>
      <h2 className="font-display font-black text-5xl sm:text-7xl text-gold-gradient leading-tight">
        ¡Feliz Cierre {config.year}!
      </h2>
      <p className="text-xl sm:text-2xl text-white/75 max-w-2xl">
        Gracias a cada furro, al consejo de jurados y a toda la comunidad por un año inolvidable. ¡A brindar por el {config.year + 1}! 🐾✨
      </p>
      <div className="flex flex-wrap justify-center gap-2 pt-2 max-w-3xl">
        {config.participants.map((p) => (
          <div key={p.id} className="transition hover:scale-110">
            <Avatar name={p.name} avatarUrl={p.avatarUrl} emoji={p.emoji} color={p.color} size="sm" />
          </div>
        ))}
      </div>
    </div>
  );
}

/* ==================== SU MOMENTO DEL AÑO ==================== */
function MomentSlide({
  slide,
  moments,
  spotlightId,
  participantMap,
}: {
  slide: { title?: string; subtitle?: string; emoji?: string };
  moments: SocialPost[];
  spotlightId?: string;
  participantMap: Map<string, Participant>;
}) {
  const spotlight = spotlightId ? moments.find((m) => m.id === spotlightId) : undefined;
  const latest = [...moments].reverse().filter((m) => m.id !== spotlight?.id).slice(0, spotlight ? 3 : 6);
  return (
    <div className="w-full max-w-5xl mx-auto flex flex-col items-center gap-5">
      <div className="text-center space-y-2 animate-pop-in">
        <div className="text-6xl animate-float-slow">{slide.emoji ?? '✨'}</div>
        <h2 className="font-display font-black text-5xl lg:text-6xl text-gold-gradient">{slide.title}</h2>
        <p className="text-lg text-white/70 max-w-2xl mx-auto">
          Escribe el tuyo desde tu celular y reacciona a los de los demás · {moments.length}{' '}
          {moments.length === 1 ? 'momento' : 'momentos'}
        </p>
      </div>
      {spotlight && (
        <div className="w-full max-w-3xl animate-winner">
          <PostCard post={spotlight} participants={participantMap} big spotlighted />
        </div>
      )}
      {latest.length > 0 ? (
        <div className={`w-full grid gap-3 ${spotlight ? 'grid-cols-3' : 'grid-cols-2 lg:grid-cols-3'}`}>
          {latest.map((m) => (
            <PostCard key={m.id} post={m} participants={participantMap} />
          ))}
        </div>
      ) : (
        !spotlight && <p className="text-white/50 text-lg">Esperando los primeros momentos…</p>
      )}
    </div>
  );
}

/* ==================== REACCIONES AL GANADOR ==================== */
function ReactionLayer({ counts, resetKey }: { counts: Record<string, number>; resetKey: string }) {
  const prev = useRef<{ key: string; counts: Record<string, number> }>({ key: resetKey, counts: {} });
  const [floaters, setFloaters] = useState<Array<{ id: number; emoji: string; left: number }>>([]);
  const nextId = useRef(0);

  useEffect(() => {
    if (prev.current.key !== resetKey) prev.current = { key: resetKey, counts: {} };
    const spawn: Array<{ id: number; emoji: string; left: number }> = [];
    for (const e of REACTIONS) {
      const delta = (counts[e] ?? 0) - (prev.current.counts[e] ?? 0);
      for (let i = 0; i < Math.min(delta, 5); i++) {
        spawn.push({ id: nextId.current++, emoji: e, left: 8 + Math.random() * 84 });
      }
    }
    prev.current.counts = { ...counts };
    if (spawn.length === 0) return;
    const ids = new Set(spawn.map((f) => f.id));
    setFloaters((f) => [...f, ...spawn].slice(-60));
    window.setTimeout(() => setFloaters((f) => f.filter((x) => !ids.has(x.id))), 3400);
  }, [counts, resetKey]);

  const total = REACTIONS.reduce((n, e) => n + (counts[e] ?? 0), 0);
  return (
    <>
      <div className="pointer-events-none fixed inset-0 z-30 overflow-hidden">
        {floaters.map((f) => (
          <span key={f.id} className="react-float absolute bottom-24 text-5xl" style={{ left: `${f.left}%` }}>
            {f.emoji}
          </span>
        ))}
      </div>
      {total > 0 && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 glass rounded-full px-5 py-2 flex items-center gap-4">
          {REACTIONS.filter((e) => (counts[e] ?? 0) > 0).map((e) => (
            <span key={e} className="inline-flex items-center gap-1.5 text-xl">
              {e}
              <b className="text-base text-white/80">{counts[e]}</b>
            </span>
          ))}
        </div>
      )}
    </>
  );
}

/* ==================== CHAT EN VIVO (estilo stream) ==================== */
function ChatPanel({
  comments,
  participantMap,
}: {
  comments: SocialPost[];
  participantMap: Map<string, Participant>;
}) {
  const recent = comments.slice(-14);
  return (
    <aside className="fixed right-4 top-20 bottom-52 w-80 z-20 hidden lg:flex flex-col glass rounded-3xl overflow-hidden border border-cyan-400/20">
      <div className="px-4 py-2.5 border-b border-white/10 flex items-center justify-between shrink-0">
        <span className="text-xs font-extrabold uppercase tracking-[0.2em] text-cyan-300">💬 Chat en vivo</span>
        <span className="text-[11px] text-white/40">{comments.length}</span>
      </div>
      <div
        className="flex-1 min-h-0 flex flex-col justify-end gap-2.5 px-3 py-3 overflow-hidden"
        style={{ maskImage: 'linear-gradient(to bottom, transparent 0, black 14%)', WebkitMaskImage: 'linear-gradient(to bottom, transparent 0, black 14%)' }}
      >
        {recent.length === 0 ? (
          <p className="text-center text-sm text-white/45 px-4 py-6">
            Escribe desde tu celular con “Comentar en el chat” y aparecerás aquí 👋
          </p>
        ) : (
          recent.map((c) => {
            const p = c.pid ? participantMap.get(c.pid) : undefined;
            return (
              <div key={c.id} className="flex items-start gap-2.5 animate-pop-in">
                <Avatar name={displayName(c.name)} avatarUrl={p?.avatarUrl} emoji={p?.emoji ?? '🐾'} color={p?.color ?? '#a855f7'} size="xs" />
                <div className="min-w-0 leading-snug">
                  <span className="text-sm font-bold mr-1.5" style={{ color: p?.color ?? '#67e8f9' }}>
                    {displayName(c.name)}
                  </span>
                  <span className="text-sm text-white/90 break-words">{c.text}</span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
