import { displayName } from '../lib/names';
import { useState } from 'react';
import { Send, Trash2 } from 'lucide-react';
import type { Participant, SocialPost } from '../types';
import { MAX_POST_LEN, REACTIONS } from '../lib/social';
import { Avatar } from './Avatar';

export function timeAgo(ts: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 10) return 'ahora';
  if (s < 60) return `hace ${s}s`;
  const m = Math.round(s / 60);
  if (m < 60) return `hace ${m} min`;
  return `hace ${Math.round(m / 60)} h`;
}

/** Caja de texto con contador y pausa corta entre envíos (anti-spam). */
export function Composer({
  placeholder,
  buttonLabel = 'Enviar',
  onSend,
  cooldownMs = 4000,
  rows = 3,
}: {
  placeholder: string;
  buttonLabel?: string;
  onSend: (text: string) => void;
  cooldownMs?: number;
  rows?: number;
}) {
  const [text, setText] = useState('');
  const [wait, setWait] = useState(false);
  const clean = text.trim();
  const send = () => {
    if (!clean || wait) return;
    onSend(clean.slice(0, MAX_POST_LEN));
    setText('');
    setWait(true);
    window.setTimeout(() => setWait(false), cooldownMs);
  };
  return (
    <div className="space-y-2">
      <textarea
        value={text}
        maxLength={MAX_POST_LEN}
        rows={rows}
        onChange={(e) => setText(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-xl bg-white/10 border border-white/15 px-3.5 py-2.5 text-sm outline-none focus:border-amber-400 resize-none"
      />
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-white/40">
          {text.length}/{MAX_POST_LEN}
        </span>
        <button
          onClick={send}
          disabled={!clean || wait}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl font-display font-bold text-sm bg-gradient-to-r from-amber-400 to-amber-500 text-[#1a1004] disabled:opacity-40 cursor-pointer active:scale-95"
        >
          <Send className="w-4 h-4" /> {wait ? 'Enviado ✓' : buttonLabel}
        </button>
      </div>
    </div>
  );
}

export function PostCard({
  post,
  participants,
  onReact,
  onDelete,
  onSpotlight,
  spotlighted,
  big = false,
}: {
  post: SocialPost;
  participants: Map<string, Participant>;
  /** Si se pasa, se muestran los 6 emotes tocables; si no, solo los que tienen conteo. */
  onReact?: (emoji: string) => void;
  onDelete?: () => void;
  onSpotlight?: () => void;
  spotlighted?: boolean;
  big?: boolean;
}) {
  const p = post.pid ? participants.get(post.pid) : undefined;
  const reactions = REACTIONS.filter((e) => onReact || (post.r?.[e] ?? 0) > 0);
  return (
    <div
      className={`glass rounded-2xl p-3.5 space-y-2 ${
        spotlighted ? 'border border-amber-400/70 shadow-[0_0_28px_rgba(251,191,36,0.3)]' : ''
      }`}
    >
      <div className="flex items-center gap-2.5">
        <Avatar
          name={displayName(post.name)}
          avatarUrl={p?.avatarUrl}
          emoji={p?.emoji ?? '🐾'}
          color={p?.color ?? '#a855f7'}
          size={big ? 'md' : 'xs'}
        />
        <div className="min-w-0 flex-1">
          <div className={`font-bold truncate ${big ? 'text-xl' : 'text-sm'}`}>{displayName(post.name)}</div>
          <div className="text-[10px] text-white/45">{timeAgo(post.ts)}</div>
        </div>
        {onSpotlight && (
          <button
            onClick={onSpotlight}
            className={`text-[11px] font-bold px-2 py-1 rounded-lg cursor-pointer ${
              spotlighted ? 'bg-amber-400 text-[#1a1004]' : 'glass text-amber-200'
            }`}
          >
            {spotlighted ? 'En pantalla' : '📺 Destacar'}
          </button>
        )}
        {onDelete && (
          <button onClick={onDelete} aria-label="Borrar" className="text-white/40 hover:text-rose-300 cursor-pointer">
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </div>
      <p className={`whitespace-pre-wrap break-words ${big ? 'text-2xl leading-snug' : 'text-sm'} text-white/90`}>
        {post.text}
      </p>
      {reactions.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {reactions.map((e) => {
            const n = post.r?.[e] ?? 0;
            const cls = `inline-flex items-center gap-1 rounded-full px-2.5 py-1 border ${
              big ? 'text-lg' : 'text-sm'
            } ${n > 0 ? 'bg-white/12 border-white/25' : 'bg-white/5 border-white/10'}`;
            return onReact ? (
              <button key={e} onClick={() => onReact(e)} className={`${cls} cursor-pointer active:scale-90 transition`}>
                {e}
                {n > 0 && <span className="text-xs font-bold">{n}</span>}
              </button>
            ) : (
              <span key={e} className={cls}>
                {e}
                <span className="text-xs font-bold">{n}</span>
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Barra de emotes para reaccionar al ganador. */
export function EmoteBar({ counts, onReact }: { counts: Record<string, number>; onReact: (emoji: string) => void }) {
  return (
    <div className="glass rounded-3xl p-3 flex items-center justify-center gap-2 flex-wrap">
      {REACTIONS.map((e) => (
        <button
          key={e}
          onClick={() => onReact(e)}
          className="flex flex-col items-center gap-0.5 w-14 py-2 rounded-2xl bg-white/5 hover:bg-white/12 active:scale-90 transition cursor-pointer"
        >
          <span className="text-3xl leading-none">{e}</span>
          <span className="text-[11px] font-bold text-white/60">{counts[e] ?? 0}</span>
        </button>
      ))}
    </div>
  );
}
