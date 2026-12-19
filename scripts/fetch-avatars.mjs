import fs from 'node:fs';
import path from 'node:path';

const TOKEN = process.env.TG_BOT_TOKEN?.trim();
if (!TOKEN) {
  console.error('Falta la variable TG_BOT_TOKEN. Ejemplo en PowerShell:');
  console.error('  $env:TG_BOT_TOKEN="123456:ABC..."; node scripts/fetch-avatars.mjs');
  process.exit(1);
}

const ROOT = process.cwd();
const MEMBERS_FILE = path.join(ROOT, 'src', 'data', 'extractedMembers.ts');
const OUT_DIR = path.join(ROOT, 'public', 'avatars');
const MANIFEST_FILE = path.join(ROOT, 'src', 'data', 'avatarManifest.json');

fs.mkdirSync(OUT_DIR, { recursive: true });

// Extract tgId list without needing a TypeScript loader
const source = fs.readFileSync(MEMBERS_FILE, 'utf8');
const ids = [...new Set([...source.matchAll(/"tgId":\s*"(\d+)"/g)].map((m) => m[1]))];

console.log(`Buscando primera foto de perfil para ${ids.length} usuarios...`);

const downloaded = [];
let skipped = 0;

for (let i = 0; i < ids.length; i++) {
  const tgId = ids[i];
  const dest = path.join(OUT_DIR, `${tgId}.jpg`);

  if (fs.existsSync(dest)) {
    downloaded.push(tgId);
    continue;
  }

  try {
    const res = await fetch(
      `https://api.telegram.org/bot${TOKEN}/getUserProfilePhotos?user_id=${tgId}&limit=1`
    );
    const data = await res.json();
    const photos = data?.result?.photos;

    if (!data?.ok || !Array.isArray(photos) || photos.length === 0) {
      skipped++;
      continue;
    }

    // First photo, pick medium/small size (index 1 if available for crisp TV look without huge file)
    const sizes = photos[0];
    const chosen = sizes[Math.min(1, sizes.length - 1)] || sizes[0];
    const fileRes = await fetch(
      `https://api.telegram.org/bot${TOKEN}/getFile?file_id=${chosen.file_id}`
    );
    const fileData = await fileRes.json();
    const filePath = fileData?.result?.file_path;

    if (!fileData?.ok || !filePath) {
      skipped++;
      continue;
    }

    const imgRes = await fetch(`https://api.telegram.org/file/bot${TOKEN}/${filePath}`);
    if (!imgRes.ok) {
      skipped++;
      continue;
    }

    const buf = Buffer.from(await imgRes.arrayBuffer());
    fs.writeFileSync(dest, buf);
    downloaded.push(tgId);
    process.stdout.write(`.`);
  } catch {
    skipped++;
  }

  // Gentle rate limit (avoid Telegram 429)
  await new Promise((r) => setTimeout(r, 80));
}

console.log('\n');
fs.writeFileSync(MANIFEST_FILE, JSON.stringify(downloaded, null, 2) + '\n', 'utf8');
console.log(`Listo! Descargadas: ${downloaded.length} | Sin foto visible: ${skipped}`);
console.log('Archivos guardados en public/avatars/ y manifest en src/data/avatarManifest.json');
