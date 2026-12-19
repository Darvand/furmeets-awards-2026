#!/usr/bin/env node
/**
 * Descarga la foto de perfil ACTUAL de cada miembro usando el bot de Telegram.
 *
 * Uso:
 *   BOT_TOKEN=123456:ABC... npm run avatars
 *   (opcional) TELEGRAM_API=https://api.telegram.org  FORCE=1 (re-descarga todo)
 *
 * Genera:
 *   public/avatars/<tgId>.jpg     la foto (tamaño más grande disponible)
 *   src/data/avatars.json         { "<tgId>": "avatars/<tgId>.jpg" }
 *
 * Los tgId se leen de src/data/extractedMembers.ts. El token solo se lee
 * del entorno; nunca se escribe en disco ni se imprime.
 */
import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TOKEN = process.env.BOT_TOKEN;
const API = (process.env.TELEGRAM_API || 'https://api.telegram.org').replace(/\/$/, '');
const FORCE = process.env.FORCE === '1';
const OUT_DIR = path.join(ROOT, 'public', 'avatars');
const MANIFEST = path.join(ROOT, 'src', 'data', 'avatars.json');
const MEMBERS = path.join(ROOT, 'src', 'data', 'extractedMembers.ts');

if (!TOKEN) {
  console.error('Falta BOT_TOKEN. Ejemplo: BOT_TOKEN=123:ABC npm run avatars');
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const exists = (p) => access(p).then(() => true, () => false);

async function tg(method, params = {}) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(`${API}/bot${TOKEN}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = await res.json().catch(() => ({}));
    if (data.ok) return data.result;
    if (data.error_code === 429) {
      const wait = (data.parameters?.retry_after ?? 5) + 1;
      console.warn(`  rate limit, esperando ${wait}s...`);
      await sleep(wait * 1000);
      continue;
    }
    throw new Error(`${method}: ${data.error_code ?? res.status} ${data.description ?? 'error'}`);
  }
  throw new Error(`${method}: demasiados reintentos`);
}

async function downloadFile(filePath) {
  const res = await fetch(`${API}/file/bot${TOKEN}/${filePath}`);
  if (!res.ok) throw new Error(`descarga falló (${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}

async function readManifest() {
  try {
    return JSON.parse(await readFile(MANIFEST, 'utf8'));
  } catch {
    return {};
  }
}

async function main() {
  const src = await readFile(MEMBERS, 'utf8');
  const ids = [...new Set([...src.matchAll(/"tgId":\s*"(\d+)"/g)].map((m) => m[1]))];
  console.log(`${ids.length} miembros en extractedMembers.ts`);

  await mkdir(OUT_DIR, { recursive: true });
  const manifest = await readManifest();
  const stats = { ok: 0, skipped: 0, noPhoto: 0, failed: 0 };

  for (const [i, id] of ids.entries()) {
    const tag = `[${i + 1}/${ids.length}] ${id}`;
    const rel = `avatars/${id}.jpg`;
    const dest = path.join(ROOT, 'public', rel);
    try {
      if (!FORCE && manifest[id] && (await exists(dest))) {
        stats.skipped++;
        continue;
      }
      // El primer elemento es la foto actual; cada foto trae varios tamaños.
      const photos = await tg('getUserProfilePhotos', { user_id: Number(id), limit: 1 });
      if (!photos.total_count || !photos.photos?.length) {
        console.log(`${tag} sin foto (o la tiene oculta por privacidad)`);
        delete manifest[id];
        stats.noPhoto++;
      } else {
        const sizes = photos.photos[0];
        const best = sizes.reduce((a, b) => (b.width * b.height > a.width * a.height ? b : a));
        const file = await tg('getFile', { file_id: best.file_id });
        await writeFile(dest, await downloadFile(file.file_path));
        manifest[id] = rel;
        console.log(`${tag} ok (${best.width}x${best.height})`);
        stats.ok++;
      }
    } catch (err) {
      console.warn(`${tag} error: ${err.message}`);
      stats.failed++;
    }
    await sleep(100); // ~10 req/s, bajo el límite del bot
  }

  const sorted = Object.fromEntries(Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b)));
  await writeFile(MANIFEST, JSON.stringify(sorted, null, 2) + '\n');
  console.log(`\nListo: ${stats.ok} descargadas, ${stats.skipped} ya existían, ${stats.noPhoto} sin foto, ${stats.failed} con error`);
  if (stats.failed) process.exitCode = 2;
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
