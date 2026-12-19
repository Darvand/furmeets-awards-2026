import type { EventConfig, LiveState, PresenceMap, PresenceMember, SyncSnapshot, TelegramUser, VotesMap } from '../types';
import { createDefaultConfig, createDefaultLiveState } from '../data/defaultEvent';

const STORAGE_PREFIX = 'furros_awards_2026_v3_';
const VOTER_TOKEN_KEY = 'furros_awards_voter_token';
const PROFILE_KEY = 'furros_awards_my_profile';

export function getOrCreateVoterToken(): string {
  let token = localStorage.getItem(VOTER_TOKEN_KEY);
  if (!token) {
    token = `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(VOTER_TOKEN_KEY, token);
  }
  return token;
}

export interface StoredProfile {
  participantId?: string;
  name: string;
  telegram?: string;
  species?: string;
  photoUrl?: string;
  source: 'telegram' | 'roster' | 'manual';
}

export function getTelegramUser(): TelegramUser | null {
  try {
    const wa = window.Telegram?.WebApp;
    if (wa?.initDataUnsafe?.user) {
      wa.ready?.();
      wa.expand?.();
      return wa.initDataUnsafe.user;
    }
  } catch {
    // ignore
  }
  return null;
}

export function loadMyProfile(): StoredProfile | null {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) return JSON.parse(raw) as StoredProfile;
  } catch {
    // ignore
  }
  return null;
}

export function saveMyProfile(profile: StoredProfile) {
  localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
}

export function clearMyProfile() {
  localStorage.removeItem(PROFILE_KEY);
}

export function normalizeFirebaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

export function getRoomCodeFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  return params.get('room');
}

export function getFirebaseUrlFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  const fb = params.get('fb');
  return fb ? normalizeFirebaseUrl(fb) : null;
}

export function buildJoinUrl(roomCode: string, mode: 'vote' | 'host' | 'tv', firebaseUrl?: string): string {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('mode', mode);
  url.searchParams.set('room', roomCode);
  if (firebaseUrl && normalizeFirebaseUrl(firebaseUrl)) {
    url.searchParams.set('fb', normalizeFirebaseUrl(firebaseUrl));
  }
  return url.toString();
}

export function loadLocalSnapshot(roomCode: string): SyncSnapshot {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${roomCode}`);
    if (raw) {
      const parsed = JSON.parse(raw) as SyncSnapshot;
      if (parsed && parsed.config && parsed.live) {
        return {
          config: parsed.config,
          live: parsed.live,
          votes: parsed.votes ?? {},
          presence: parsed.presence ?? {},
          updatedAt: parsed.updatedAt ?? Date.now(),
        };
      }
    }
  } catch {
    // ignore
  }
  const config = createDefaultConfig();
  config.roomCode = roomCode;
  return {
    config,
    live: createDefaultLiveState(),
    votes: {},
    presence: {},
    updatedAt: Date.now(),
  };
}

export function saveLocalSnapshot(roomCode: string, snap: SyncSnapshot) {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${roomCode}`, JSON.stringify(snap));
  } catch {
    // ignore quota errors
  }
}

export type SyncTransport = 'local' | 'firebase';

export class AwardsSyncClient {
  private roomCode: string;
  private firebaseUrl: string;
  private channel: BroadcastChannel | null = null;
  private onSnapshot: (snap: SyncSnapshot, transport: SyncTransport) => void;
  private pollTimer: number | null = null;
  private eventSource: EventSource | null = null;
  private lastKnownSnapshot: SyncSnapshot;

  constructor(
    roomCode: string,
    firebaseUrl: string,
    onSnapshot: (snap: SyncSnapshot, transport: SyncTransport) => void
  ) {
    this.roomCode = roomCode;
    this.firebaseUrl = normalizeFirebaseUrl(firebaseUrl);
    this.onSnapshot = onSnapshot;
    this.lastKnownSnapshot = loadLocalSnapshot(roomCode);
    if (this.firebaseUrl) {
      this.lastKnownSnapshot.config.firebaseDatabaseUrl = this.firebaseUrl;
    }
  }

  getTransport(): SyncTransport {
    return this.firebaseUrl ? 'firebase' : 'local';
  }

  start() {
    // Always set up BroadcastChannel for instant multi-tab sync
    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(`furros_awards_${this.roomCode}`);
      this.channel.onmessage = (ev) => {
        if (ev.data?.type === 'snapshot' && ev.data.payload) {
          this.lastKnownSnapshot = ev.data.payload;
          this.onSnapshot(ev.data.payload, this.getTransport());
        }
      };
    }

    // Listen to localStorage changes across tabs as fallback
    window.addEventListener('storage', this.handleStorageEvent);

    if (this.firebaseUrl) {
      this.startFirebaseSync();
    } else {
      this.onSnapshot(this.lastKnownSnapshot, 'local');
    }
  }

  stop() {
    if (this.channel) {
      this.channel.close();
      this.channel = null;
    }
    window.removeEventListener('storage', this.handleStorageEvent);
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = null;
    }
  }

  updateFirebaseUrl(url: string) {
    const clean = normalizeFirebaseUrl(url);
    if (clean === this.firebaseUrl) return;
    this.stop();
    this.firebaseUrl = clean;
    this.lastKnownSnapshot.config.firebaseDatabaseUrl = clean;
    saveLocalSnapshot(this.roomCode, this.lastKnownSnapshot);
    this.start();
  }

  private handleStorageEvent = (e: StorageEvent) => {
    if (e.key === `${STORAGE_PREFIX}${this.roomCode}` && e.newValue) {
      try {
        const snap = JSON.parse(e.newValue) as SyncSnapshot;
        this.lastKnownSnapshot = snap;
        this.onSnapshot(snap, this.getTransport());
      } catch {
        // ignore
      }
    }
  };

  private getFirebasePath(sub = ''): string {
    const base = `${this.firebaseUrl}/rooms/${encodeURIComponent(this.roomCode)}`;
    return sub ? `${base}/${sub}.json` : `${base}.json`;
  }

  private async startFirebaseSync() {
    // Initial pull
    try {
      const res = await fetch(this.getFirebasePath());
      if (res.ok) {
        const data = await res.json();
        if (data && data.config && data.live) {
          this.mergeAndEmit(data);
        } else {
          // Initialize room on Firebase with current snapshot
          await fetch(this.getFirebasePath(), {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(this.lastKnownSnapshot),
          });
          this.onSnapshot(this.lastKnownSnapshot, 'firebase');
        }
      }
    } catch {
      this.onSnapshot(this.lastKnownSnapshot, 'local');
    }

    // Real-time SSE listener (supported natively by Firebase Realtime Database REST API!)
    try {
      this.eventSource = new EventSource(this.getFirebasePath());
      this.eventSource.addEventListener('put', () => {
        this.fetchLatestFirebase();
      });
      this.eventSource.addEventListener('patch', () => {
        this.fetchLatestFirebase();
      });
      this.eventSource.onerror = () => {
        // Polling fallback handles transient disconnects
      };
    } catch {
      // ignore
    }

    // Gentle polling fallback every 2s
    this.pollTimer = window.setInterval(() => {
      this.fetchLatestFirebase();
    }, 2000);
  }

  private async fetchLatestFirebase() {
    if (!this.firebaseUrl) return;
    try {
      const res = await fetch(this.getFirebasePath());
      if (!res.ok) return;
      const data = await res.json();
      if (data && data.config && data.live) {
        this.mergeAndEmit(data);
      }
    } catch {
      // ignore transient network errors
    }
  }

  private mergeAndEmit(data: Partial<SyncSnapshot>) {
    const snap: SyncSnapshot = {
      config: {
        ...this.lastKnownSnapshot.config,
        ...(data.config ?? {}),
        firebaseDatabaseUrl: this.firebaseUrl || data.config?.firebaseDatabaseUrl || '',
      },
      live: {
        ...this.lastKnownSnapshot.live,
        ...(data.live ?? {}),
      },
      votes: (data.votes as VotesMap) ?? {},
      presence: (data.presence as PresenceMap) ?? {},
      updatedAt: data.updatedAt ?? Date.now(),
    };
    this.lastKnownSnapshot = snap;
    saveLocalSnapshot(this.roomCode, snap);
    this.onSnapshot(snap, this.getTransport());
  }

  private broadcastLocal(snap: SyncSnapshot) {
    this.lastKnownSnapshot = snap;
    saveLocalSnapshot(this.roomCode, snap);
    this.channel?.postMessage({ type: 'snapshot', payload: snap });
    this.onSnapshot(snap, this.getTransport());
  }

  async pushConfig(config: EventConfig) {
    const next: SyncSnapshot = {
      ...this.lastKnownSnapshot,
      config,
      updatedAt: Date.now(),
    };
    this.broadcastLocal(next);
    if (this.firebaseUrl) {
      await fetch(this.getFirebasePath('config'), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config),
      }).catch(() => {});
      await fetch(this.getFirebasePath('updatedAt'), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next.updatedAt),
      }).catch(() => {});
    }
  }

  async pushLive(live: LiveState) {
    const next: SyncSnapshot = {
      ...this.lastKnownSnapshot,
      live,
      updatedAt: Date.now(),
    };
    this.broadcastLocal(next);
    if (this.firebaseUrl) {
      await fetch(this.getFirebasePath('live'), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(live),
      }).catch(() => {});
      await fetch(this.getFirebasePath('updatedAt'), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next.updatedAt),
      }).catch(() => {});
    }
  }

  async castVote(categoryId: string, voterToken: string, candidateId: string) {
    const votes: VotesMap = {
      ...this.lastKnownSnapshot.votes,
      [categoryId]: {
        ...(this.lastKnownSnapshot.votes[categoryId] ?? {}),
        [voterToken]: candidateId,
      },
    };
    const next: SyncSnapshot = {
      ...this.lastKnownSnapshot,
      votes,
      updatedAt: Date.now(),
    };
    this.broadcastLocal(next);
    if (this.firebaseUrl) {
      await fetch(this.getFirebasePath(`votes/${encodeURIComponent(categoryId)}/${encodeURIComponent(voterToken)}`), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(candidateId),
      }).catch(() => {});
    }
  }

  async clearCategoryVotes(categoryId: string) {
    const votes: VotesMap = { ...this.lastKnownSnapshot.votes };
    delete votes[categoryId];
    const next: SyncSnapshot = {
      ...this.lastKnownSnapshot,
      votes,
      updatedAt: Date.now(),
    };
    this.broadcastLocal(next);
    if (this.firebaseUrl) {
      await fetch(this.getFirebasePath(`votes/${encodeURIComponent(categoryId)}`), {
        method: 'DELETE',
      }).catch(() => {});
    }
  }

  async sendPresence(member: PresenceMember) {
    const presence: PresenceMap = {
      ...this.lastKnownSnapshot.presence,
      [member.token]: member,
    };
    const next: SyncSnapshot = {
      ...this.lastKnownSnapshot,
      presence,
      updatedAt: Date.now(),
    };
    this.broadcastLocal(next);
    if (this.firebaseUrl) {
      await fetch(this.getFirebasePath(`presence/${encodeURIComponent(member.token)}`), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(member),
      }).catch(() => {});
    }
  }

  async resetAll(config: EventConfig, live: LiveState) {
    const next: SyncSnapshot = {
      config,
      live,
      votes: {},
      presence: {},
      updatedAt: Date.now(),
    };
    this.broadcastLocal(next);
    if (this.firebaseUrl) {
      await fetch(this.getFirebasePath(), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
      }).catch(() => {});
    }
  }
}

export function getActivePresenceCount(presence: PresenceMap, windowMs = 1000 * 60 * 15): number {
  const cutoff = Date.now() - windowMs;
  return Object.values(presence).filter((p) => p.lastSeen >= cutoff).length;
}

export function tallyVotes(categoryVotes: Record<string, string> | undefined): {
  counts: Record<string, number>;
  total: number;
  sorted: Array<{ candidateId: string; count: number; percent: number }>;
} {
  const counts: Record<string, number> = {};
  let total = 0;
  if (categoryVotes) {
    Object.values(categoryVotes).forEach((candidateId) => {
      counts[candidateId] = (counts[candidateId] ?? 0) + 1;
      total++;
    });
  }
  const sorted = Object.entries(counts)
    .map(([candidateId, count]) => ({
      candidateId,
      count,
      percent: total > 0 ? Math.round((count / total) * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count);

  return { counts, total, sorted };
}
