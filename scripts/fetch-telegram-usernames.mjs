#!/usr/bin/env node
/**
 * Obtiene el @username actual de cada miembro con getChatMember del grupo.
 *
 * Uso:  BOT_TOKEN=123:ABC CHAT_ID=-100xxxxxxxxxx npm run usernames
 * Genera src/data/usernames.json  { "<tgId>": "@usuario" }
 * Quien no tiene username (o ya no está en el grupo) simplemente no aparece.
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TOKEN = process.env.BOT_TOKEN;
const CHAT_ID = process.env.CHAT_ID;
const API = (process.env.TELEGRAM_API || 'https://api.telegram.org').replace(/\/$/, '');
if (!TOKEN || !CHAT_ID) {
  console.error('Falta BOT_TOKEN o CHAT_ID. Ejemplo: BOT_TOKEN=123:ABC CHAT_ID=-100123 npm run usernames');
  process.exit(1);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function tg(method, params) {
  for (let i = 0; i < 5; i++) {
    const res = await fetch(`${API}/bot${TOKEN}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = await res.json().catch(() => ({}));
    if (data.ok) return data.result;
    if (data.error_code === 429) {
      await sleep(((data.parameters?.retry_after ?? 5) + 1) * 1000);
      continue;
    }
    throw new Error(`${data.error_code ?? res.status} ${data.description ?? 'error'}`);
  }
  throw new Error('demasiados reintentos');
}

const src = await readFile(path.join(ROOT, 'src/data/extractedMembers.ts'), 'utf8');
const ids = [...new Set([...src.matchAll(/"tgId":\s*"(\d+)"/g)].map((m) => m[1]))];
const out = {};
let none = 0, failed = 0;
for (const [i, id] of ids.entries()) {
  try {
    const m = await tg('getChatMember', { chat_id: CHAT_ID, user_id: Number(id) });
    const u = m.user?.username;
    if (u) out[id] = `@${u}`; else none++;
  } catch (e) {
    failed++;
    console.warn(`[${i + 1}/${ids.length}] ${id}: ${e.message}`);
  }
  await sleep(100);
}
const sorted = Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
await writeFile(path.join(ROOT, 'src/data/usernames.json'), JSON.stringify(sorted, null, 2) + '\n');
console.log(`Listo: ${Object.keys(out).length} usernames, ${none} sin username, ${failed} con error`);
if (failed) process.exitCode = 2;
