export type CategoryType = 'objective' | 'recognition' | 'live_vote';

export type CategoryStage = 'intro' | 'nominees' | 'voting' | 'suspense' | 'winner';

export type AudioCue =
  | 'drumroll'
  | 'fanfare'
  | 'applause'
  | 'tension'
  | 'chime'
  | 'tick'
  | 'ambient_toggle'
  | 'custom_category'
  | 'stop_all';

export interface Participant {
  id: string;
  tgId?: string;
  name: string;
  telegram?: string;
  species?: string;
  avatarUrl?: string;
  emoji?: string;
  color: string;
  bio?: string;
  badge?: string;
}

export interface Judge {
  id: string;
  name: string;
  telegram?: string;
  species?: string;
  role: string;
  avatarUrl?: string;
  emoji: string;
  color: string;
  quote?: string;
}

export interface ObjectiveEntry {
  participantId: string;
  value: number;
  label?: string;
}

export interface Category {
  id: string;
  type: CategoryType;
  title: string;
  subtitle: string;
  emoji: string;
  accentColor: string;
  dynamicNote?: string;
  customAudioDataUrl?: string;
  // Objective category fields
  entries?: ObjectiveEntry[];
  statUnit?: string;
  lowerIsBetter?: boolean;
  highlightNote?: string;
  // Recognition category fields
  nominees?: string[];
  winnerId?: string;
  winnerStatus?: 'normal' | 'unanimous' | 'tiebreaker' | 'no_consensus' | 'pending';
  judgeNote?: string;
  // Live vote fields
  candidates?: string[]; // empty = all registered participants
  voteDurationSec?: number;
  isSpecial?: boolean;
}

export type SlideKind = 'welcome' | 'tribute' | 'section' | 'judges' | 'category' | 'moment' | 'raffle' | 'finale';

export interface Slide {
  id: string;
  kind: SlideKind;
  title?: string;
  subtitle?: string;
  emoji?: string;
  honoreeName?: string;
  honoreeTag?: string;
  sectionType?: CategoryType;
  categoryId?: string;
  /** Slide de sorteo: número de premio (1..6). */
  raffleNo?: number;
}

export interface EventConfig {
  eventTitle: string;
  eventSubtitle: string;
  year: number;
  hostPin: string;
  roomCode: string;
  firebaseDatabaseUrl: string;
  telegramBotUrl: string;
  participants: Participant[];
  judges: Judge[];
  categories: Category[];
  slides: Slide[];
}

export interface RunoffState {
  categoryId: string;
  /** 1 = primer desempate, 2 = segundo, ... */
  round: number;
  candidateIds: string[];
}

export interface LiveState {
  currentSlideIndex: number;
  categoryStage: CategoryStage;
  revealedNomineeCount: number;
  votingStatus: 'idle' | 'open' | 'paused' | 'closed';
  votingEndsAt: number | null;
  votingRemainingMs: number;
  votingTotalDurationMs: number;
  qrVisible: boolean;
  qrSize: 'sm' | 'md' | 'lg';
  activeAudioCue: AudioCue | null;
  audioTriggerId: number;
  muted: boolean;
  musicVolume: number;
  ambientPlaying: boolean;
  /** Votación en vivo: cuántos puestos del top 5 ya se revelaron (0 = ninguno). */
  voteRevealCount?: number;
  /** Desempate activo para una categoría de votación en vivo. */
  runoff?: RunoffState;
  /** Slide "Su momento del año": id del momento destacado por el host ('' = ninguno). */
  spotlightMomentId?: string;
  /** Panel de comentarios en la TV (por defecto visible). */
  chatHidden?: boolean;
  /** Sorteo en curso/terminado del slide actual. */
  raffle?: RaffleState;
  /** Ganadores de sorteos (no repiten premio). */
  raffleWinners?: { t: string; n: string; no: number }[];
}

/** Sorteo entre los conectados. Vive en LiveState; solo vale para el slide `slideId`. */
export interface RaffleState {
  slideId: string;
  no: number;
  startedAt: number;
  winnerToken: string;
  winnerName: string;
  winnerPid: string;
  pool: { n: string; p: string }[];
}

export interface PresenceMember {
  token: string;
  participantId?: string;
  name: string;
  telegram?: string;
  lastSeen: number;
}

/**
 * Votes stored anonymously by voter token per category:
 * votes[categoryId][voterToken] = candidateParticipantId
 */
export type VotesMap = Record<string, Record<string, string>>;
export type PresenceMap = Record<string, PresenceMember>;

export interface SyncSnapshot {
  config: EventConfig;
  live: LiveState;
  votes: VotesMap;
  presence: PresenceMap;
  updatedAt: number;
}

export interface TelegramUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: {
        ready: () => void;
        expand: () => void;
        initDataUnsafe?: {
          user?: TelegramUser;
        };
      };
    };
  }
}

/** Comentario al host o "momento del año": mismo formato. */
export interface SocialPost {
  id: string;
  ts: number;
  token: string;
  /** Perfil de la lista; la foto se resuelve al mostrar (incluye la foto que el votante cambió). */
  pid?: string;
  name: string;
  text: string;
  /** Reacciones: emoji -> cantidad (solo momentos). */
  r?: Record<string, number>;
}
