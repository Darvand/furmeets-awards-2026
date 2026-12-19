/**
 * Imágenes 16:9 (1280×720) que el Host asigna al ganador de cada categoría del consejo.
 * Viven fuera de rooms/<sala> (como las fotos de perfil): cada imagen se baja una sola vez
 * y solo se consulta un mapa pequeño de versiones. Sin Firebase: localStorage + BroadcastChannel.
 */
export type WinnerImages = Record<string, string>;

export async function fileToWinnerImage(file: File, w = 1280, h = 720, quality = 0.7): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('no es una imagen');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('imagen ilegible'));
      el.src = url;
    });
    if (!img.naturalWidth || !img.naturalHeight) throw new Error('imagen vacía');
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('sin canvas');
    ctx.fillStyle = '#0d0a1f';
    ctx.fillRect(0, 0, w, h);
    // recorte "cover" centrado a 16:9
    const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    const sw = w / scale;
    const sh = h / scale;
    ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', quality);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export class WinnerImageStore {
  private room: string;
  private fb: string;
  private onChange: (m: WinnerImages) => void;
  private items: Record<string, { v: number; d: string }> = {};
  private timer: number | null = null;
  private channel: BroadcastChannel | null = null;

  constructor(room: string, firebaseUrl: string, onChange: (m: WinnerImages) => void) {
    this.room = room;
    this.fb = firebaseUrl.trim().replace(/\/+$/, '');
    this.onChange = onChange;
  }

  private lsKey() {
    return `furros_winner_images_${this.room}`;
  }

  private path(sub: string) {
    return `${this.fb}/room-images/${encodeURIComponent(this.room)}/${sub}.json`;
  }

  private emit(persist = true) {
    if (persist && !this.fb) {
      try {
        localStorage.setItem(this.lsKey(), JSON.stringify(this.items));
      } catch {
        // cuota llena
      }
    }
    const flat: WinnerImages = {};
    Object.entries(this.items).forEach(([id, x]) => (flat[id] = x.d));
    this.onChange(flat);
  }

  start() {
    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(`furros-winner-images-${this.room}`);
      this.channel.onmessage = (ev) => {
        const { id, dataUrl, v } = ev.data ?? {};
        if (!id) return;
        if (dataUrl) this.items[id] = { v: v ?? Date.now(), d: dataUrl };
        else delete this.items[id];
        this.emit(false);
      };
    }
    if (!this.fb) {
      try {
        const raw = localStorage.getItem(this.lsKey());
        if (raw) this.items = JSON.parse(raw);
      } catch {
        // ignorar
      }
      this.emit(false);
      return;
    }
    const tick = async () => {
      try {
        const res = await fetch(this.path('meta'));
        if (!res.ok) return;
        const meta = ((await res.json()) ?? {}) as Record<string, number>;
        let changed = false;
        for (const id of Object.keys(this.items)) {
          if (!(id in meta)) {
            delete this.items[id];
            changed = true;
          }
        }
        for (const [id, v] of Object.entries(meta)) {
          if (this.items[id]?.v === v) continue;
          const r = await fetch(this.path(`data/${encodeURIComponent(id)}`));
          if (!r.ok) continue;
          const d = await r.json();
          if (typeof d === 'string' && d.startsWith('data:image/')) {
            this.items[id] = { v, d };
            changed = true;
          }
        }
        if (changed) this.emit(false);
      } catch {
        // red transitoria
      }
    };
    void tick();
    this.timer = window.setInterval(tick, 5000);
  }

  stop() {
    this.channel?.close();
    this.channel = null;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async set(categoryId: string, dataUrl: string | null) {
    const v = Date.now();
    if (dataUrl) this.items[categoryId] = { v, d: dataUrl };
    else delete this.items[categoryId];
    this.emit();
    this.channel?.postMessage({ id: categoryId, dataUrl, v });
    if (!this.fb) return;
    const id = encodeURIComponent(categoryId);
    const put = (sub: string, body: unknown) =>
      fetch(this.path(sub), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }).catch(() => {});
    if (dataUrl) {
      await put(`data/${id}`, dataUrl);
      await put(`meta/${id}`, v);
    } else {
      await fetch(this.path(`meta/${id}`), { method: 'DELETE' }).catch(() => {});
      await fetch(this.path(`data/${id}`), { method: 'DELETE' }).catch(() => {});
    }
  }
}
