#!/usr/bin/env node
/**
 * Deja una sala limpia para la gala: borra votos, presencia, comentarios, momentos del año
 * y reacciones, y reinicia el estado en vivo (slide 1, votación en reposo, sin desempate).
 *
 * NO toca: la configuración del evento (rooms/<sala>/config), las fotos de perfil
 * (room-avatars) ni las imágenes de ganadores/consejo (room-images).
 *
 * Uso (primero en modo simulacro: solo muestra qué hay y qué se borraría):
 *   node scripts/reset-room.mjs
 *   ROOMS=FUR26,T9 node scripts/reset-room.mjs
 * Para borrar de verdad:
 *   CONFIRM=1 node scripts/reset-room.mjs
 *
 * Variables: ROOMS (por defecto FUR26, separadas por coma) y FIREBASE_URL.
 */
const FB = (process.env.FIREBASE_URL || 'https://furmeets-awards-2026-default-rtdb.firebaseio.com').replace(/\/+$/, '');
const ROOMS = (process.env.ROOMS || 'FUR26').split(',').map((s) => s.trim()).filter(Boolean);
const CONFIRM = process.env.CONFIRM === '1';

const url = (p, q = '') => `${FB}/${p}.json${q}`;
const jget = async (p, q = '') => {
  const r = await fetch(url(p, q));
  if (!r.ok) throw new Error(`GET ${p}: ${r.status}`);
  return r.json();
};
const count = (v) => (v && typeof v === 'object' ? Object.keys(v).length : v == null ? 0 : 1);

// Estado en vivo "de fábrica". null = borrar el campo (Firebase no guarda nulls).
const LIVE_RESET = {
  currentSlideIndex: 0,
  categoryStage: 'intro',
  revealedNomineeCount: 0,
  votingStatus: 'idle',
  votingEndsAt: null,
  votingRemainingMs: 45000,
  votingTotalDurationMs: 45000,
  activeAudioCue: null,
  voteRevealCount: 0,
  runoff: { categoryId: '', round: 0, candidateIds: [] },
  spotlightMomentId: '',
  chatHidden: false,
  raffle: null,
  raffleWinners: null,
};

async function main() {
  console.log(CONFIRM ? 'MODO REAL: se borrará.\n' : 'SIMULACRO (no se borra nada). Usa CONFIRM=1 para ejecutar.\n');
  const all = await jget('rooms', '?shallow=true');
  console.log('Salas en la base:', Object.keys(all ?? {}).join(', ') || '(ninguna)', '\n');

  for (const room of ROOMS) {
    const r = encodeURIComponent(room);
    if (!all || !(room in all)) console.log(`(sala ${room} no existe en rooms/, igual reviso lo social)`);
    const [votes, presence, social] = await Promise.all([
      jget(`rooms/${r}/votes`, '?shallow=true'),
      jget(`rooms/${r}/presence`, '?shallow=true'),
      jget(`room-social/${r}`, '?shallow=true'),
    ]);
    console.log(`Sala ${room}: categorías con votos=${count(votes)}, presentes=${count(presence)}, nodos sociales=${Object.keys(social ?? {}).join('/') || 0}`);
    if (!CONFIRM) continue;

    for (const p of [`rooms/${r}/votes`, `rooms/${r}/presence`, `room-social/${r}`]) {
      const res = await fetch(url(p), { method: 'DELETE' });
      if (!res.ok) throw new Error(`DELETE ${p}: ${res.status}`);
    }
    if (all && room in all) {
      const res = await fetch(url(`rooms/${r}/live`), {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(LIVE_RESET),
      });
      if (!res.ok) throw new Error(`PATCH live: ${res.status}`);
    }
    console.log(`  ✔ sala ${room} limpia (config, fotos e imágenes intactas)`);
  }
  if (!CONFIRM) console.log('\nNada se modificó. Ejecuta de nuevo con CONFIRM=1 para limpiar.');
}

main().catch((e) => {
  console.error('Error:', e.message);
  process.exit(1);
});
