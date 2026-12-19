import type { SocialPost } from '../types';

/** Emotes disponibles para reaccionar. */
export const REACTIONS = ['🔥', '👏', '😂', '😍', '🎉', '😭'] as const;

export const MAX_POST_LEN = 280;

export interface SocialWatch {
  comments: boolean;
  moments: boolean;
  /** Clave de reacciones al ganador que se está mostrando (o null). */
  winnerKey: string | null;
}

export interface SocialState {
  comments: SocialPost[];
  moments: SocialPost[];
  winner: { key: string | null; counts: Record<string, number> };
}

const EMPTY: SocialState = { comments: [], moments: [], winner: { key: null, counts: {} } };
const KEEP = 100;

export function newPostId(): string {
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Comentarios, "momentos del año" y reacciones. Vive fuera de rooms/<sala> para que el
 * polling principal no los descargue; cada pantalla solo consulta lo que necesita (watch).
 * Sin Firebase funciona en modo local (BroadcastChannel + localStorage).
 */
export class SocialClient {
  private room: string;
  private fb: string;
  private onState: (s: SocialState) => void;
  private state: SocialState = { ...EMPTY };
  private watch: SocialWatch = { comments: false, moments: false, winnerKey: null };
  private timer: number | null = null;
  private channel: BroadcastChannel | null = null;
  private local: { comments: SocialPost[]; moments: SocialPost[]; winner: Record<string, Record<string, number>> } = {
    comments: [],
    moments: [],
    winner: {},
  };

  constructor(room: string, firebaseUrl: string, onState: (s: SocialState) => void) {
    this.room = room;
    this.fb = firebaseUrl.trim().replace(/\/+$/, '');
    this.onState = onState;
  }

  private lsKey() {
    return `furros_social_${this.room}`;
  }

  start() {
    if (this.fb) {
      this.timer = window.setInterval(() => void this.poll(), 2500);
      return;
    }
    try {
      const raw = localStorage.getItem(this.lsKey());
      if (raw) this.local = { ...this.local, ...JSON.parse(raw) };
    } catch {
      // ignore
    }
    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(`furros_social_${this.room}`);
      this.channel.onmessage = (ev) => {
        this.local = ev.data;
        this.emitLocal();
      };
    }
    window.addEventListener('storage', this.onStorage);
    this.emitLocal();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.channel?.close();
    this.channel = null;
    window.removeEventListener('storage', this.onStorage);
  }

  private onStorage = (e: StorageEvent) => {
    if (e.key === this.lsKey() && e.newValue) {
      try {
        this.local = JSON.parse(e.newValue);
        this.emitLocal();
      } catch {
        // ignore
      }
    }
  };

  setWatch(w: SocialWatch) {
    const changed = JSON.stringify(w) !== JSON.stringify(this.watch);
    this.watch = w;
    if (!changed) return;
    if (this.fb) void this.poll();
    else this.emitLocal();
  }

  /* ---------- local ---------- */
  private emitLocal() {
    const key = this.watch.winnerKey;
    this.state = {
      comments: this.watch.comments ? this.local.comments : [],
      moments: this.watch.moments ? this.local.moments : [],
      winner: { key, counts: key ? { ...(this.local.winner[key] ?? {}) } : {} },
    };
    this.onState(this.state);
  }

  private saveLocal() {
    try {
      localStorage.setItem(this.lsKey(), JSON.stringify(this.local));
    } catch {
      // ignore
    }
    this.channel?.postMessage(this.local);
    this.emitLocal();
  }

  /* ---------- firebase ---------- */
  private url(sub: string, query = '') {
    return `${this.fb}/room-social/${encodeURIComponent(this.room)}/${sub}.json${query}`;
  }

  private async fetchPosts(kind: 'comments' | 'moments'): Promise<SocialPost[] | null> {
    try {
      const q = `?orderBy=%22$key%22&limitToLast=${KEEP}`;
      const res = await fetch(this.url(kind, q));
      if (!res.ok) return null;
      const data = (await res.json()) as Record<string, SocialPost> | null;
      return Object.values(data ?? {})
        .filter((p) => p && typeof p.text === 'string')
        .sort((a, b) => a.ts - b.ts);
    } catch {
      return null;
    }
  }

  private async poll() {
    const w = this.watch;
    const [comments, moments, counts] = await Promise.all([
      w.comments ? this.fetchPosts('comments') : Promise.resolve([] as SocialPost[]),
      w.moments ? this.fetchPosts('moments') : Promise.resolve([] as SocialPost[]),
      w.winnerKey
        ? fetch(this.url(`winner/${encodeURIComponent(w.winnerKey)}`))
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null)
        : Promise.resolve(null),
    ]);
    this.state = {
      comments: comments ?? this.state.comments,
      moments: moments ?? this.state.moments,
      winner: { key: w.winnerKey, counts: (counts as Record<string, number> | null) ?? {} },
    };
    this.onState(this.state);
  }

  /* ---------- acciones ---------- */
  async postPost(kind: 'comments' | 'moments', post: SocialPost) {
    if (!this.fb) {
      this.local[kind] = [...this.local[kind], post].slice(-KEEP);
      this.saveLocal();
      return;
    }
    // Optimista: se ve al instante y luego el polling lo confirma.
    this.state = { ...this.state, [kind]: [...this.state[kind], post] };
    this.onState(this.state);
    await fetch(this.url(`${kind}/${post.id}`), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(post),
    }).catch(() => {});
  }

  async deletePost(kind: 'comments' | 'moments', id: string) {
    if (!this.fb) {
      this.local[kind] = this.local[kind].filter((p) => p.id !== id);
      this.saveLocal();
      return;
    }
    this.state = { ...this.state, [kind]: this.state[kind].filter((p) => p.id !== id) };
    this.onState(this.state);
    await fetch(this.url(`${kind}/${id}`), { method: 'DELETE' }).catch(() => {});
  }

  async clearComments() {
    if (!this.fb) {
      this.local.comments = [];
      this.saveLocal();
      return;
    }
    this.state = { ...this.state, comments: [] };
    this.onState(this.state);
    await fetch(this.url('comments'), { method: 'DELETE' }).catch(() => {});
  }

  async reactMoment(id: string, emoji: string) {
    if (!this.fb) {
      this.local.moments = this.local.moments.map((p) =>
        p.id === id ? { ...p, r: { ...(p.r ?? {}), [emoji]: (p.r?.[emoji] ?? 0) + 1 } } : p
      );
      this.saveLocal();
      return;
    }
    this.state = {
      ...this.state,
      moments: this.state.moments.map((p) =>
        p.id === id ? { ...p, r: { ...(p.r ?? {}), [emoji]: (p.r?.[emoji] ?? 0) + 1 } } : p
      ),
    };
    this.onState(this.state);
    await fetch(this.url(`moments/${id}/r/${encodeURIComponent(emoji)}`), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ '.sv': { increment: 1 } }),
    }).catch(() => {});
  }

  async reactWinner(key: string, emoji: string) {
    if (!this.fb) {
      const cur = this.local.winner[key] ?? {};
      this.local.winner = { ...this.local.winner, [key]: { ...cur, [emoji]: (cur[emoji] ?? 0) + 1 } };
      this.saveLocal();
      return;
    }
    if (this.state.winner.key === key) {
      const c = this.state.winner.counts;
      this.state = { ...this.state, winner: { key, counts: { ...c, [emoji]: (c[emoji] ?? 0) + 1 } } };
      this.onState(this.state);
    }
    await fetch(this.url(`winner/${encodeURIComponent(key)}/${encodeURIComponent(emoji)}`), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ '.sv': { increment: 1 } }),
    }).catch(() => {});
  }
}
