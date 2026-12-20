import type { Category, EventConfig, Judge, LiveState, Participant, RunoffState, Slide } from '../types';
import { EXTRACTED_MEMBERS } from './extractedMembers';

/** Firebase descarta null/[]; por eso "sin desempate" es un objeto con round 0. */
export const NO_RUNOFF: RunoffState = { categoryId: '', round: 0, candidateIds: [] };
import avatarManifest from './avatarManifest.json';
import TGID_OVERRIDES from './tgIdOverrides.json';

const AVATAR_SET = new Set<string>(avatarManifest as string[]);

const PALETTE = [
  '#7c3aed', '#06b6d4', '#f59e0b', '#ec4899', '#22c55e',
  '#f97316', '#38bdf8', '#e879f9', '#ef4444', '#14b8a6',
  '#eab308', '#a855f7', '#fb7185', '#60a5fa', '#4ade80',
];

const EMOJIS = [
  '🐺', '🦊', '🐱', '🐉', '🐻', '🐰', '🐾', '🐯', '🦦', '🐶',
  '🦇', '🦁', '🐼', '🦝', '🦌', '🦄', '🐦', '🦈', '🐆', '🦔',
];

/** Como slug, pero también pliega letras decorativas (𝗪𝗔𝗡𝗗𝗬 -> wandy) SOLO para comparar nombres. */
/** Nombre a mostrar en lugar del de Telegram (el id del participante no cambia, para no perder sus votos). */
const NAME_OVERRIDES: Record<string, string> = { '1455544313': 'Hur4ce' };

function matchSlug(name: string): string {
  return slug(name.normalize('NFKD'));
}

function slug(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

const KNOWN_HANDLES: Record<string, { telegram?: string; emoji?: string; display?: string; species?: string }> = {
  zelev: { telegram: '@Zelev07', emoji: '🦊', display: 'Zelev 🦊🐰' },
  donato: { telegram: '@Donatodiuwu', emoji: '🐾', display: 'Donato' },
  furhex: { telegram: '@FURHEX', emoji: '🐺', display: 'Furhex' },
  wolfrik: { telegram: '@LeaBnHp', emoji: '🐺', display: 'Wolfrik' },
  darvand: { telegram: '@DarvandFrovonwill', emoji: '🐉', display: 'Darvand Frovonwill' },
  neilot: { emoji: '🧠', display: 'Neilot' },
  moxx: { emoji: '🌙', display: 'Moxx ☾' },
  polillona: { emoji: '🦋', display: 'Polillona' },
  mango: { emoji: '🥭', display: 'Mango 🍃' },
  suitsvp: { emoji: '🎵', display: 'SuitSVP 💚' },
  zephyr: { emoji: '✨', display: 'Zephyr ✨' },
};

const ALL_NAMES: string[] = [
  // Judges & key figures
  'Zelev', 'Donato', 'Furhex', 'Wolfrik', 'Darvand', 'Neilot',
  // Objective & stats
  'Moxx', 'Akitaar', 'Hyp3', 'Polillona', 'Shortie', 'Kidaracash',
  'Santi', 'Chester', 'Puff', 'Bill', 'Taro', 'Toxic Silver',
  'Jack', 'Gizmo', 'Mailo', 'Orion', 'Dayemondt', 'Farrosky',
  'Mango', 'Shippering', 'Jay Carpenter', 'SuitSVP', 'Rusher',
  'Frodo', 'Zephyr', 'Eden', 'Wandy', 'Joseph', 'Syzygye3n',
  'Hazel', 'Noa',
  // Recognition nominees
  'Somex', 'Liam', 'Farro', 'Hielo', 'Lian', 'Safe', 'Ribatos',
  'Nick', 'Ryder', 'Cronos', 'Conex', 'Vlue', 'Diw', 'Noah',
  'Silver', 'Stardust', 'Sharki', 'Stiven', 'Jay', 'Hurace',
  'Nikko', 'Baretico', 'Luk', 'Ren', 'Kriko', 'Vander', 'Slum',
  'Minelex', 'Wander', 'Luto', 'Demi', 'Evan', 'Anhu',
  'Illuminati', 'Strik', 'Devon', 'Pancake', 'Vanistella',
  'Meowly', 'Anfur', 'Bareto', 'Jardany', 'Kida',
];

export const DEFAULT_PARTICIPANTS: Participant[] = (() => {
  const list: Participant[] = ALL_NAMES.map((rawName, idx) => {
    const id = slug(rawName);
    const known = KNOWN_HANDLES[id];
    return {
      id,
      name: known?.display ?? rawName,
      telegram: known?.telegram,
      species: known?.species,
      emoji: known?.emoji ?? EMOJIS[idx % EMOJIS.length],
      color: PALETTE[idx % PALETTE.length],
    };
  });

  const existingBySlug = new Map<string, Participant>();
  list.forEach((p) => existingBySlug.set(p.id, p));

  // Asignación manual (id de participante -> tgId) para los casos que el nombre no resuelve.
  Object.entries(TGID_OVERRIDES as Record<string, string>).forEach(([pid, tgId]) => {
    const p = existingBySlug.get(pid);
    if (p) p.tgId = tgId;
  });
  const claimed = new Set(list.map((p) => p.tgId).filter(Boolean) as string[]);

  // Un tgId SOLO se asocia a un participante si el nombre coincide de verdad. Antes había un
  // "match parcial" laxo: los nombres con letras decorativas (𝙵𝙾𝙼𝙰𝙻𝙷𝙰𝚄𝚃, ✨𝘡𝘦𝘱𝘩𝘺𝘳✨...) daban un slug
  // vacío y se pegaban al primer participante libre, mostrando la foto de otra persona.
  // Pasada 1: coincidencia exacta de nombre.
  const pending: { m: (typeof EXTRACTED_MEMBERS)[number]; idx: number }[] = [];
  EXTRACTED_MEMBERS.forEach((m, idx) => {
    if (claimed.has(m.tgId)) return;
    const direct = existingBySlug.get(matchSlug(m.name));
    if (direct && !direct.tgId) {
      direct.tgId = m.tgId;
      claimed.add(m.tgId);
      return;
    }
    pending.push({ m, idx });
  });
  // Pasada 2: "Darvand Frovonwill" -> darvand (solo prefijo en límite de palabra, >= 4 letras).
  pending.forEach(({ m, idx }) => {
    const mSlug = matchSlug(m.name);
    const idSlug = slug(m.name);
    const partial = mSlug
      ? list.find((p) => !p.tgId && p.id.length >= 4 && mSlug.startsWith(`${p.id}-`))
      : undefined;
    if (partial) {
      partial.tgId = m.tgId;
      return;
    }
    const id = idSlug && !existingBySlug.has(idSlug) ? idSlug : `tg-${m.tgId}`;
    const added: Participant = {
      id,
      tgId: m.tgId,
      name: NAME_OVERRIDES[m.tgId] ?? m.name,
      emoji: EMOJIS[(list.length + idx) % EMOJIS.length],
      color: PALETTE[(list.length + idx) % PALETTE.length],
    };
    list.push(added);
    existingBySlug.set(added.id, added);
  });

  list.forEach((p) => {
    if (p.tgId && AVATAR_SET.has(p.tgId) && !p.avatarUrl) {
      p.avatarUrl = `./avatars/${p.tgId}.jpg`;
    }
  });

  return list;
})();

export const DEFAULT_JUDGES: Judge[] = [
  {
    id: 'j1',
    name: 'Zelev',
    telegram: '@Zelev07',
    role: 'Consejo de Jurados',
    emoji: '🦊',
    color: '#f97316',
  },
  {
    id: 'j2',
    name: 'Donato',
    telegram: '@Donatodiuwu',
    role: 'Consejo de Jurados',
    emoji: '🐾',
    color: '#06b6d4',
  },
  {
    id: 'j3',
    name: 'Furhex',
    telegram: '@FURHEX',
    role: 'Consejo de Jurados',
    emoji: '🐺',
    color: '#a855f7',
  },
  {
    id: 'j4',
    name: 'Wolfrik',
    telegram: '@LeaBnHp',
    role: 'Consejo de Jurados',
    emoji: '🐺',
    color: '#3b82f6',
  },
  {
    id: 'j5',
    name: 'Darvand',
    telegram: '@DarvandFrovonwill',
    role: 'Consejo de Jurados',
    emoji: '🐉',
    color: '#fbbf24',
  },
];

// Normalize alias slugs to canonical participant IDs
function pid(name: string): string {
  const s = slug(name);
  if (s === 'diew') return 'diw';
  if (s === 'stive') return 'stiven';
  if (s === 'sharky') return 'sharki';
  if (s === 'akitar') return 'akitaar';
  if (s === 'darvand-frovonwill') return 'darvand';
  if (s === 'joseph-jenkins') return 'joseph';
  if (s === 'chester-uwu') return 'chester';
  return s;
}

export const MOMENT_SLIDE: Slide = {
  id: 'slide-momento',
  kind: 'moment',
  title: 'Su momento del año',
  subtitle: 'Cuéntanos tu momento favorito de 2026 desde tu celular y reacciona a los de los demás',
  emoji: '✨',
};

export const RAFFLE_COUNT = 6;

/**
 * Reparte los 6 sorteos entre los slides: el rango (sin las primeras 3 ni las últimas 2) se
 * divide en 6 tramos y se elige una posición al azar en cada uno. El azar usa una semilla fija
 * para que Host, TV y celulares calculen exactamente el mismo orden.
 */
function insertRaffles(slides: Slide[]): Slide[] {
  if (slides.some((s) => s.kind === 'raffle')) return slides;
  const lo = 3;
  const hi = slides.length - 2; // posición de inserción máxima (antes de los últimos 2)
  if (hi - lo < RAFFLE_COUNT) return slides;
  let seed = 20260;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  const span = (hi - lo) / RAFFLE_COUNT;
  const positions = Array.from({ length: RAFFLE_COUNT }, (_, i) =>
    Math.min(hi, lo + Math.floor(i * span + rnd() * span))
  );
  const out = [...slides];
  // de atrás hacia adelante para no mover las posiciones pendientes
  [...positions].reverse().forEach((pos, k) => {
    const no = RAFFLE_COUNT - k;
    out.splice(pos, 0, {
      id: `slide-sorteo-${no}`,
      kind: 'raffle',
      raffleNo: no,
      title: `Sorteo sorpresa #${no}`,
      subtitle: 'Un afortunado entre los conectados se lleva un premio',
      emoji: '🎁',
    });
  });
  return out;
}

export const DEFAULT_CATEGORIES: Category[] = [
  // ==================== 17 CATEGORÍAS OBJETIVAS (Imagen: "Los premios del grupo") ====================
  {
    id: 'obj-noctambulo',
    type: 'objective',
    title: 'Noctámbulo',
    subtitle: '% de sus mensajes enviados entre medianoche y las 5 a. m.',
    emoji: '🌙',
    accentColor: '#a855f7',
    statUnit: '%',
    entries: [
      { participantId: pid('Moxx'), value: 37 },
      { participantId: pid('Akitaar'), value: 32 },
      { participantId: pid('Hyp3'), value: 31 },
    ],
  },
  {
    id: 'obj-madrugador',
    type: 'objective',
    title: 'Madrugador',
    subtitle: '% de sus mensajes enviados antes de las 9 a. m.',
    emoji: '🌅',
    accentColor: '#34d399',
    statUnit: '%',
    entries: [
      { participantId: pid('Polillona'), value: 30 },
      { participantId: pid('Zelev'), value: 27 },
      { participantId: pid('Shortie'), value: 24 },
    ],
  },
  {
    id: 'obj-mas-reaccionado',
    type: 'objective',
    title: 'El Más Reaccionado',
    subtitle: 'Reacciones por cada mensaje que envía',
    emoji: '🔥',
    accentColor: '#4ade80',
    statUnit: 'reacciones/msg',
    highlightNote: 'Destacado: Foto "Bruh" · 28 abr 2026 · 10:48 · 11 reacciones',
    entries: [
      { participantId: pid('Kidaracash'), value: 0.3 },
      { participantId: pid('Santi'), value: 0.3 },
      { participantId: pid('Chester'), value: 0.3 },
    ],
  },
  {
    id: 'obj-mas-respondido',
    type: 'objective',
    title: 'El Más Respondido',
    subtitle: '% de sus mensajes que reciben al menos una respuesta',
    emoji: '💬',
    accentColor: '#f97316',
    statUnit: '%',
    highlightNote: 'Destacado: Encuesta "Oe híbridos. Me gustaría que tuvieramos un servidor de algún juego..." · 1 ago 2026 · 12 respuestas',
    entries: [
      { participantId: pid('Darvand'), value: 78 },
      { participantId: pid('Donato'), value: 72 },
      { participantId: pid('Chester'), value: 70 },
    ],
  },
  {
    id: 'obj-mas-mencionado',
    type: 'objective',
    title: 'El Más Mencionado',
    subtitle: 'Veces que alguien lo nombró en un mensaje',
    emoji: '📢',
    accentColor: '#60a5fa',
    statUnit: 'menciones',
    entries: [
      { participantId: pid('Puff'), value: 169 },
      { participantId: pid('Bill'), value: 138 },
      { participantId: pid('Taro'), value: 113 },
    ],
  },
  {
    id: 'obj-conector',
    type: 'objective',
    title: 'El Conector',
    subtitle: 'Personas distintas con las que habló (respuestas, menciones o reacciones)',
    emoji: '🕸️',
    accentColor: '#38bdf8',
    statUnit: 'personas',
    entries: [
      { participantId: pid('Wolfrik'), value: 144 },
      { participantId: pid('Toxic Silver'), value: 138 },
      { participantId: pid('Jack'), value: 136 },
    ],
  },
  {
    id: 'obj-rompehielos',
    type: 'objective',
    title: 'Rompehielos',
    subtitle: 'Conversaciones iniciadas tras 3 horas de silencio',
    emoji: '🧊',
    accentColor: '#22d3ee',
    statUnit: 'veces',
    entries: [
      { participantId: pid('Kidaracash'), value: 20 },
      { participantId: pid('Gizmo'), value: 14 },
      { participantId: pid('Shortie'), value: 10 },
    ],
  },
  {
    id: 'obj-relampago',
    type: 'objective',
    title: 'Respuesta Relámpago',
    subtitle: 'Tiempo que tarda en contestar (mediana — ¡menor es más rápido!)',
    emoji: '⚡',
    accentColor: '#fbbf24',
    statUnit: 's',
    lowerIsBetter: true,
    entries: [
      { participantId: pid('Mailo'), value: 2 },
      { participantId: pid('Orion'), value: 17 },
      { participantId: pid('Dayemondt'), value: 18 },
    ],
  },
  {
    id: 'obj-stickers',
    type: 'objective',
    title: 'Rey de los Stickers',
    subtitle: 'Total de stickers enviados durante 2026',
    emoji: '🎭',
    accentColor: '#fb923c',
    statUnit: 'stickers',
    entries: [
      { participantId: pid('Jack'), value: 8961 },
      { participantId: pid('Farrosky'), value: 8108 },
      { participantId: pid('Shortie'), value: 6652 },
    ],
  },
  {
    id: 'obj-emojis',
    type: 'objective',
    title: 'Rey de los Emojis',
    subtitle: 'Emojis escritos dentro de sus mensajes',
    emoji: '😎',
    accentColor: '#60a5fa',
    statUnit: 'emojis',
    entries: [
      { participantId: pid('Mango'), value: 1677 },
      { participantId: pid('Shippering'), value: 1530 },
      { participantId: pid('Jay Carpenter'), value: 1360 },
    ],
  },
  {
    id: 'obj-podcastero',
    type: 'objective',
    title: 'Podcastero',
    subtitle: 'Minutos de notas de voz enviadas (en 200 audios)',
    emoji: '🎙️',
    accentColor: '#fbbf24',
    statUnit: 'min',
    entries: [
      { participantId: pid('SuitSVP'), value: 352 },
      { participantId: pid('Rusher'), value: 297 },
      { participantId: pid('Gizmo'), value: 266 },
    ],
  },
  {
    id: 'obj-pregunton',
    type: 'objective',
    title: 'El Preguntón',
    subtitle: '% de sus mensajes que son preguntas',
    emoji: '❓',
    accentColor: '#4ade80',
    statUnit: '%',
    entries: [
      { participantId: pid('Frodo'), value: 27 },
      { participantId: pid('SuitSVP'), value: 20 },
      { participantId: pid('Zephyr'), value: 17 },
    ],
  },
  {
    id: 'obj-siempre-presente',
    type: 'objective',
    title: 'Siempre Presente',
    subtitle: 'Días con al menos un mensaje (de 353 que tiene el archivo)',
    emoji: '📅',
    accentColor: '#22c55e',
    statUnit: 'días',
    highlightNote: 'Racha más larga: 304 días seguidos',
    entries: [
      { participantId: pid('Kidaracash'), value: 352 },
      { participantId: pid('Eden'), value: 352 },
      { participantId: pid('Santi'), value: 351 },
    ],
  },
  {
    id: 'obj-mensaje-largo',
    type: 'objective',
    title: 'Mensaje Más Largo',
    subtitle: 'Caracteres en un solo mensaje',
    emoji: '📜',
    accentColor: '#f97316',
    statUnit: 'caracteres',
    highlightNote: 'Enviado el 20 feb 2026 · 16:25',
    entries: [
      { participantId: pid('Wandy'), value: 4096 },
      { participantId: pid('Wolfrik'), value: 3455 },
      { participantId: pid('Joseph'), value: 3202 },
    ],
  },
  {
    id: 'obj-corrector',
    type: 'objective',
    title: 'El Corrector',
    subtitle: 'Mensajes editados después de enviarlos',
    emoji: '✏️',
    accentColor: '#38bdf8',
    statUnit: 'edits',
    entries: [
      { participantId: pid('Wolfrik'), value: 3606 },
      { participantId: pid('Kidaracash'), value: 3289 },
      { participantId: pid('Toxic Silver'), value: 3035 },
    ],
  },
  {
    id: 'obj-escritor',
    type: 'objective',
    title: 'El Escritor',
    subtitle: 'Palabras por mensaje — el más extenso',
    emoji: '📖',
    accentColor: '#4ade80',
    statUnit: 'palabras/msg',
    entries: [
      { participantId: pid('Kidaracash'), value: 9.8 },
      { participantId: pid('Syzygye3n'), value: 8.1 },
      { participantId: pid('Puff'), value: 7.7 },
    ],
  },
  {
    id: 'obj-directo',
    type: 'objective',
    title: 'Directo al Grano',
    subtitle: 'Palabras por mensaje — el más breve (¡menor gana!)',
    emoji: '🎯',
    accentColor: '#22d3ee',
    statUnit: 'palabras/msg',
    lowerIsBetter: true,
    entries: [
      { participantId: pid('Hazel'), value: 3.5 },
      { participantId: pid('SuitSVP'), value: 3.5 },
      { participantId: pid('Noa'), value: 3.6 },
    ],
  },

  // ==================== 30 CATEGORÍAS DE RECONOCIMIENTO ====================
  {
    id: 'rec-exhibicionista',
    type: 'recognition',
    title: 'Furro más exhibicionista',
    subtitle: 'Elegido por el consejo de 5 jurados',
    emoji: '📸',
    accentColor: '#fbbf24',
    nominees: ['Somex', 'Darvand', 'Furhex', 'Liam'].map(pid),
    winnerId: pid('Somex'),
  },
  {
    id: 'rec-fursona-simple',
    type: 'recognition',
    title: 'Fursona más simple',
    subtitle: 'Minimalismo en su máxima expresión',
    emoji: '✨',
    accentColor: '#f59e0b',
    nominees: ['Somex', 'Farro', 'Wolfrik', 'Hielo', 'Orion', 'Lian'].map(pid),
    winnerId: pid('Somex'),
  },
  {
    id: 'rec-fantasma',
    type: 'recognition',
    title: 'El furro más fantasma',
    subtitle: 'Se aparece solo cuando hay eclipse lunar',
    emoji: '👻',
    accentColor: '#94a3b8',
    nominees: ['Neilot', 'Safe', 'Ribatos', 'Dayemondt', 'Nick', 'Ryder', 'Cronos', 'Conex', 'Vlue'].map(pid),
    winnerId: pid('Safe'),
  },
  {
    id: 'rec-farandulero',
    type: 'recognition',
    title: 'El más farandulero',
    subtitle: 'Siempre en el foco y con el chisme listo',
    emoji: '🌟',
    accentColor: '#fbbf24',
    nominees: ['Sharki', 'Liam', 'Stiven'].map(pid),
    winnerId: pid('Liam'),
    winnerStatus: 'unanimous',
  },
  {
    id: 'rec-rogado',
    type: 'recognition',
    title: 'Furro más rogado',
    subtitle: 'Hay que hacer fila para que aparezca',
    emoji: '🙏',
    accentColor: '#f59e0b',
    nominees: ['Jack', 'Moxx', 'Jay'].map(pid),
    winnerId: pid('Jack'),
    winnerStatus: 'unanimous',
  },
  {
    id: 'rec-alcoholico',
    type: 'recognition',
    title: 'El furro más alcohólico',
    subtitle: 'Hidratación de calidad dudosa en cada meet',
    emoji: '🍻',
    accentColor: '#eab308',
    nominees: ['Hurace', 'Lian', 'Furhex', 'Nikko', 'Baretico'].map(pid),
    winnerId: pid('Hurace'),
    winnerStatus: 'unanimous',
  },
  {
    id: 'rec-canibal',
    type: 'recognition',
    title: 'Caníbal del grupo',
    subtitle: 'Elegido por el consejo de 5 jurados',
    emoji: '🦷',
    accentColor: '#ef4444',
    nominees: ['Silver', 'Liam', 'Somex', 'Stive'].map(pid),
    winnerId: pid('Liam'),
  },
  {
    id: 'rec-invitado-honor',
    type: 'recognition',
    title: 'Invitado de honor',
    subtitle: 'Siempre bienvenido a la manada',
    emoji: '🎖️',
    accentColor: '#fbbf24',
    nominees: ['Luk', 'Ren', 'Gizmo'].map(pid),
    winnerId: pid('Luk'),
  },
  {
    id: 'rec-needy',
    type: 'recognition',
    title: 'El más needy',
    subtitle: 'Requiere atención 24/7 con urgencia',
    emoji: '🥺',
    accentColor: '#f472b6',
    nominees: ['Hazel', 'Farro', 'Kriko', 'Frodo', 'Taro'].map(pid),
    winnerId: pid('Taro'),
  },
  {
    id: 'rec-servicial',
    type: 'recognition',
    title: 'El más servicial',
    subtitle: 'Siempre dispuesto a dar una pata',
    emoji: '🤝',
    accentColor: '#34d399',
    nominees: ['Vander', 'Kriko', 'Slum', 'Santi', 'Furhex'].map(pid),
    winnerId: pid('Slum'),
  },
  {
    id: 'rec-quien-adopta',
    type: 'recognition',
    title: '¿Quién me adopta?',
    subtitle: 'Elegido por el consejo de 5 jurados',
    emoji: '🏠',
    accentColor: '#fbbf24',
    nominees: ['Somex', 'Liam', 'Sharki', 'Minelex', 'Wander'].map(pid),
    winnerId: pid('Somex'),
  },
  {
    id: 'rec-niero',
    type: 'recognition',
    title: 'Ñero del año',
    subtitle: 'Cultura de barrio con honores',
    emoji: '🧢',
    accentColor: '#f97316',
    nominees: ['Orion', 'Furhex', 'Somex', 'Luto', 'Demi'].map(pid),
    winnerId: pid('Furhex'),
  },
  {
    id: 'rec-ansiedad',
    type: 'recognition',
    title: 'Exceso en ansiedad',
    subtitle: 'Pensando 30 escenarios posibles por segundo',
    emoji: '😰',
    accentColor: '#a855f7',
    nominees: ['Vander', 'Wander', 'Evan'].map(pid),
    winnerId: pid('Wander'),
  },
  {
    id: 'rec-sijin',
    type: 'recognition',
    title: 'Buscado por la SIJIN',
    subtitle: 'El consejo recomienda no hacer preguntas',
    emoji: '🚨',
    accentColor: '#ef4444',
    nominees: ['Anhu', 'Illuminati', 'Strik', 'Bill', 'Joseph', 'Devon'].map(pid),
    winnerId: pid('Joseph'),
  },
  {
    id: 'rec-pala',
    type: 'recognition',
    title: 'Agarra la pala',
    subtitle: 'Demasiado tiempo libre certificado',
    emoji: '⛏️',
    accentColor: '#f59e0b',
    nominees: ['Shortie', 'Somex', 'Sharky'].map(pid),
    winnerId: pid('Somex'),
  },
  {
    id: 'rec-capitalismo',
    type: 'recognition',
    title: 'Esclavo del capitalismo',
    subtitle: 'Le vende su alma al turno extra',
    emoji: '💼',
    accentColor: '#38bdf8',
    nominees: ['Chester', 'Moxx', 'Neilot', 'Nikko', 'Jack'].map(pid),
    winnerId: pid('Jack'),
  },
  {
    id: 'rec-desarrollo',
    type: 'recognition',
    title: 'Mayor desarrollo de personaje',
    subtitle: 'El mejor arco de 2026',
    emoji: '🦋',
    accentColor: '#22d3ee',
    nominees: ['Diew', 'Silver', 'Liam', 'Vanistella'].map(pid),
    winnerId: pid('Diw'),
  },
  {
    id: 'rec-elevado',
    type: 'recognition',
    title: 'El más elevado',
    subtitle: 'Volando muy alto en otro plano astral',
    emoji: '🚀',
    accentColor: '#c084fc',
    nominees: ['Zephyr', 'Farro', 'Mango'].map(pid),
    winnerId: pid('Farro'),
  },
  {
    id: 'rec-no-dura',
    type: 'recognition',
    title: 'No dura en meets',
    subtitle: 'Leche tibia y a mimir',
    emoji: '😴',
    accentColor: '#818cf8',
    nominees: ['Farro', 'Joseph', 'Santi', 'Shortie', 'Kriko'].map(pid),
    winnerId: pid('Farro'),
  },
  {
    id: 'rec-come-mucho',
    type: 'recognition',
    title: 'Come mucho (y no hablamos de comida)',
    subtitle: 'Sin comentarios adicionales de la mesa',
    emoji: '🍽️',
    accentColor: '#fb7185',
    nominees: ['Joseph', 'Meowly', 'Anfur', 'Bareto', 'Furhex', 'Wander', 'Moxx'].map(pid),
    winnerId: pid('Meowly'),
  },
  {
    id: 'rec-muro',
    type: 'recognition',
    title: 'Muro implacable',
    subtitle: 'Pida un deseo si te responde',
    emoji: '🧱',
    accentColor: '#94a3b8',
    nominees: ['Darvand', 'Anfur', 'Chester'].map(pid),
    winnerId: pid('Darvand'),
  },
  {
    id: 'rec-fetiches',
    type: 'recognition',
    title: 'Más fetiches que dedos',
    subtitle: 'Sí a todo',
    emoji: '🫣',
    accentColor: '#e879f9',
    nominees: ['Joseph', 'Chester', 'Shortie', 'Diew', 'Moxx', 'Luto'].map(pid),
    winnerId: pid('Luto'),
  },
  {
    id: 'rec-mas-flaco',
    type: 'recognition',
    title: 'Más flaco del grupo',
    subtitle: 'Se esconde detrás de un palo de escoba',
    emoji: '🦴',
    accentColor: '#38bdf8',
    nominees: ['Jack', 'Meowly', 'Wander'].map(pid),
    winnerId: pid('Meowly'),
  },
  {
    id: 'rec-hiperactivo',
    type: 'recognition',
    title: 'El más hiperactivo',
    subtitle: 'Energía infinita sin botón de pausa',
    emoji: '⚡',
    accentColor: '#facc15',
    nominees: ['Somex', 'Wander', 'Liam'].map(pid),
    winnerId: pid('Wander'),
  },
  {
    id: 'rec-hetero',
    type: 'recognition',
    title: 'Hetero menos hetero',
    subtitle: 'Elegido por el consejo de 5 jurados',
    emoji: '🌈',
    accentColor: '#f472b6',
    nominees: ['Somex', 'Jardany'].map(pid),
    winnerId: pid('Jardany'),
  },
  {
    id: 'rec-backup',
    type: 'recognition',
    title: 'Furro backup',
    subtitle: 'Siempre tiene un plan B guardado',
    emoji: '💾',
    accentColor: '#34d399',
    nominees: ['Donato', 'Luto'].map(pid),
    winnerId: pid('Donato'),
  },
  {
    id: 'rec-antibackup',
    type: 'recognition',
    title: 'Furro antibackup',
    subtitle: 'Viviendo al límite sin red de seguridad',
    emoji: '💣',
    accentColor: '#ef4444',
    nominees: ['Orion', 'Chester'].map(pid),
    winnerId: pid('Orion'),
  },
  // ==================== 8 VOTACIONES EN VIVO + 1 ESPECIAL ====================
  {
    id: 'vote-patoso',
    type: 'live_vote',
    title: 'El furro más patoso',
    subtitle: 'Votación en vivo y anónima — ¡escanea el QR! 🤕',
    emoji: '🤕',
    accentColor: '#fb923c',
    candidates: [],
    voteDurationSec: 45,
  },
  {
    id: 'vote-creativo',
    type: 'live_vote',
    title: 'El furro más creativo',
    subtitle: 'Votación en vivo y anónima — ¡escanea el QR! 🎨',
    emoji: '🎨',
    accentColor: '#a78bfa',
    candidates: [],
    voteDurationSec: 45,
  },
  {
    id: 'vote-acustico',
    type: 'live_vote',
    title: 'El furro más acústico',
    subtitle: 'El gran músico del grupo — ¡vota desde el QR! 🎸',
    emoji: '🎸',
    accentColor: '#34d399',
    candidates: [],
    voteDurationSec: 45,
  },
  {
    id: 'vote-popufur',
    type: 'live_vote',
    title: 'El mejor popufur',
    subtitle: 'Votación en vivo y anónima — ¡escanea el QR!',
    emoji: '✨',
    accentColor: '#a855f7',
    candidates: [],
    voteDurationSec: 45,
  },
  {
    id: 'vote-sorpresa',
    type: 'live_vote',
    title: 'Furro sorpresa del año',
    subtitle: 'Votación en vivo y anónima',
    emoji: '🎁',
    accentColor: '#22d3ee',
    candidates: [],
    voteDurationSec: 45,
  },
  {
    id: 'vote-furhead',
    type: 'live_vote',
    title: 'La mejor furhead',
    subtitle: 'Votación en vivo y anónima',
    emoji: '🦊',
    accentColor: '#f59e0b',
    candidates: [],
    voteDurationSec: 45,
  },
  {
    id: 'vote-organizador',
    type: 'live_vote',
    title: 'Organizador',
    subtitle: 'Votación en vivo y anónima',
    emoji: '📋',
    accentColor: '#34d399',
    candidates: [],
    voteDurationSec: 45,
  },
  {
    id: 'vote-sexy',
    type: 'live_vote',
    title: 'El furro que me comería',
    subtitle: 'Votación en vivo y anónima',
    emoji: '😏',
    accentColor: '#fb7185',
    candidates: [],
    voteDurationSec: 45,
  },
  {
    id: 'vote-dramas',
    type: 'live_vote',
    title: 'El dramas',
    subtitle: 'Votación en vivo y anónima',
    emoji: '🎭',
    accentColor: '#e879f9',
    candidates: [],
    voteDurationSec: 45,
  },
  {
    id: 'vote-horny',
    type: 'live_vote',
    title: 'El más horny',
    subtitle: 'Votación en vivo y anónima',
    emoji: '🔥',
    accentColor: '#ef4444',
    candidates: [],
    voteDurationSec: 45,
  },
  {
    id: 'vote-diseno-fursona',
    type: 'live_vote',
    title: 'El mejor diseño de fursona',
    subtitle: 'Votación en vivo y anónima',
    emoji: '🖌️',
    accentColor: '#38bdf8',
    candidates: [],
    voteDurationSec: 45,
  },
  {
    id: 'rec-artista',
    type: 'live_vote',
    title: 'Artista del año',
    subtitle: 'Votación en vivo y anónima — ¡escanea el QR! 🎨',
    emoji: '🎨',
    accentColor: '#ec4899',
    candidates: [],
    voteDurationSec: 45,
  },
  {
    id: 'rec-palabroso',
    type: 'live_vote',
    title: 'El más palabroso',
    subtitle: 'El más grosero: suelta insultos y malas palabras a cada rato 🤬',
    emoji: '🤬',
    accentColor: '#ef4444',
    candidates: [],
    voteDurationSec: 45,
  },
  {
    id: 'vote-otaku',
    type: 'live_vote',
    title: 'El furro más otaku',
    subtitle: 'Anime, manga y mucho más — votación en vivo y anónima 🎌',
    emoji: '🎌',
    accentColor: '#f43f5e',
    candidates: [],
    voteDurationSec: 45,
  },
  {
    id: 'vote-consejero',
    type: 'live_vote',
    title: 'El mejor consejero',
    subtitle: 'Siempre listo para aconsejarte y escuchar tus situaciones 🧑‍⚖️',
    emoji: '🧑‍⚖️',
    accentColor: '#38bdf8',
    candidates: [],
    voteDurationSec: 45,
  },
  {
    id: 'vote-gracioso',
    type: 'live_vote',
    title: 'El furro más gracioso',
    subtitle: 'Votación en vivo y anónima — ¡escanea el QR! 😂',
    emoji: '😂',
    accentColor: '#facc15',
    candidates: [],
    voteDurationSec: 45,
  },
  {
    id: 'vote-furro-del-anio',
    type: 'live_vote',
    title: 'Furro del Año 2026',
    subtitle: '¡CATEGORÍA ESPECIAL! El premio máximo elegido por toda la comunidad',
    emoji: '👑',
    accentColor: '#fbbf24',
    candidates: [],
    voteDurationSec: 60,
    isSpecial: true,
    dynamicNote: '¡Gran final! Pon tensión, redoble y celebra con fanfarria + confeti.',
  },
];

export function buildSlidesFromCategories(categories: Category[]): Slide[] {
  const slides: Slide[] = [
    {
      id: 'slide-welcome',
      kind: 'welcome',
      title: 'FURROS AWARDS 2026',
      subtitle: 'Gala de Cierre de Año • ¡Escanea el QR para participar!',
      emoji: '🏆',
    },
  ];

  const objectives = categories.filter((c) => c.type === 'objective');
  const recognitions = categories.filter((c) => c.type === 'recognition');
  const liveVotes = categories.filter((c) => c.type === 'live_vote');

  if (objectives.length > 0) {
    // Dedicated tribute slide to Neilot before Objective awards!
    slides.push({
      id: 'slide-tribute-neilot',
      kind: 'tribute',
      title: 'Mención Especial',
      honoreeName: 'Neilot',
      subtitle:
        'Por tomarse el tiempo de analizar el historial del grupo y sacar todos los números reales de las categorías objetivas 2026.',
      emoji: '🧠📊',
    });
    slides.push({
      id: 'slide-sec-obj',
      kind: 'section',
      sectionType: 'objective',
      title: 'Los Premios del Grupo',
      subtitle: '17 categorías objetivas con datos reales de todo el 2026',
      emoji: '📊',
    });
    objectives.forEach((c) =>
      slides.push({ id: `slide-${c.id}`, kind: 'category', categoryId: c.id })
    );
  }

  if (recognitions.length > 0) {
    slides.push({
      id: 'slide-judges',
      kind: 'judges',
      title: 'El Consejo de Jurados',
      subtitle: '5 furros se reunieron para deliberar nominados y ganadores',
      emoji: '⚖️',
    });
    slides.push({
      id: 'slide-sec-rec',
      kind: 'section',
      sectionType: 'recognition',
      title: 'Categorías de Reconocimiento',
      subtitle: '30 categorías elegidas por el consejo',
      emoji: '🎖️',
    });
    const middle = Math.floor(recognitions.length / 2);
    recognitions.forEach((c, i) => {
      if (i === middle) slides.push({ ...MOMENT_SLIDE });
      slides.push({ id: `slide-${c.id}`, kind: 'category', categoryId: c.id });
    });
  }

  if (liveVotes.length > 0) {
    slides.push({
      id: 'slide-sec-vote',
      kind: 'section',
      sectionType: 'live_vote',
      title: 'Votación en Vivo',
      subtitle: '¡Ahora ustedes tienen el poder! Votación 100% anónima',
      emoji: '🗳️',
    });
    liveVotes.forEach((c) =>
      slides.push({ id: `slide-${c.id}`, kind: 'category', categoryId: c.id })
    );
  }

  slides.push({
    id: 'slide-finale',
    kind: 'finale',
    title: '¡Feliz Cierre 2026!',
    subtitle: 'Gracias por hacer de cada furmeet un recuerdo épico 🐾✨',
    emoji: '🥂',
  });

  return insertRaffles(slides);
}

export function createDefaultConfig(): EventConfig {
  return {
    eventTitle: 'Furros Awards 2026',
    eventSubtitle: 'Gala de Cierre de Año',
    year: 2026,
    hostPin: '0165',
    roomCode: 'FUR26',
    firebaseDatabaseUrl: 'https://furmeets-awards-2026-default-rtdb.firebaseio.com',
    telegramBotUrl: '',
    participants: DEFAULT_PARTICIPANTS,
    judges: DEFAULT_JUDGES,
    categories: DEFAULT_CATEGORIES,
    slides: buildSlidesFromCategories(DEFAULT_CATEGORIES),
  };
}

export function createDefaultLiveState(): LiveState {
  return {
    currentSlideIndex: 0,
    categoryStage: 'intro',
    revealedNomineeCount: 0,
    votingStatus: 'idle',
    votingEndsAt: null,
    votingRemainingMs: 45000,
    votingTotalDurationMs: 45000,
    qrVisible: true,
    qrSize: 'md',
    activeAudioCue: null,
    audioTriggerId: 0,
    muted: false,
    musicVolume: 0.75,
    ambientPlaying: false,
    voteRevealCount: 0,
    runoff: NO_RUNOFF,
  };
}

/**
 * Mueve "Artista del año" de reconocimiento (consejo) a votación en vivo en
 * configuraciones ya guardadas (localStorage/Firebase). Es idempotente y
 * determinista, así que Host, TV y votantes calculan lo mismo.
 */
function migrateToLive(
  config: EventConfig,
  id: string,
  patch: Pick<Category, 'subtitle'> & Partial<Pick<Category, 'emoji' | 'accentColor'>>
): EventConfig {
  const old = config.categories.find((c) => c.id === id);
  if (!old || old.type !== 'recognition') return config;

  const migrated: Category = {
    id: old.id,
    type: 'live_vote',
    title: old.title,
    subtitle: patch.subtitle,
    emoji: patch.emoji ?? old.emoji,
    accentColor: patch.accentColor ?? old.accentColor,
    candidates: [], // vacío = vota todo el grupo
    voteDurationSec: 45,
  };
  const categories = config.categories.map((c) => (c.id === old.id ? migrated : c));

  // La diapositiva pasa a la sección de votación en vivo, antes del premio especial.
  const slideId = config.slides.find((s) => s.kind === 'category' && s.categoryId === old.id)?.id;
  let slides = config.slides;
  if (slideId) {
    const moving = slides.find((s) => s.id === slideId)!;
    const rest = slides.filter((s) => s.id !== slideId);
    const isLive = (id?: string) => categories.find((c) => c.id === id)?.type === 'live_vote';
    const special = rest.findIndex(
      (s) => s.kind === 'category' && categories.find((c) => c.id === s.categoryId)?.isSpecial
    );
    let at = special;
    if (at < 0) {
      const lastLive = rest.map((s, i) => (s.kind === 'category' && isLive(s.categoryId) ? i : -1)).filter((i) => i >= 0).pop();
      at = lastLive !== undefined ? lastLive + 1 : rest.findIndex((s) => s.kind === 'finale');
    }
    if (at < 0) at = rest.length;
    slides = [...rest.slice(0, at), moving, ...rest.slice(at)];
  }
  return { ...config, categories, slides };
}

const NEW_LIVE_IDS = ['vote-consejero', 'vote-gracioso', 'vote-otaku'];

/** Agrega las categorías nuevas de votación en vivo y el slide "Su momento del año" si faltan. */
function migrateAdditions(config: EventConfig): EventConfig {
  let categories = config.categories;
  let slides = config.slides;
  const isSpecialSlide = (s: Slide) =>
    s.kind === 'category' && categories.find((c) => c.id === s.categoryId)?.isSpecial;

  for (const id of NEW_LIVE_IDS) {
    if (categories.some((c) => c.id === id)) continue;
    const def = DEFAULT_CATEGORIES.find((c) => c.id === id);
    if (!def) continue;
    categories = [...categories, def];
    if (!slides.some((s) => s.kind === 'category' && s.categoryId === id)) {
      const at = slides.findIndex(isSpecialSlide);
      const slide: Slide = { id: `slide-${id}`, kind: 'category', categoryId: id };
      slides = at >= 0 ? [...slides.slice(0, at), slide, ...slides.slice(at)] : [...slides, slide];
    }
  }

  if (!slides.some((s) => s.kind === 'moment')) {
    const recIdx = slides
      .map((s, i) => (s.kind === 'category' && categories.find((c) => c.id === s.categoryId)?.type === 'recognition' ? i : -1))
      .filter((i) => i >= 0);
    if (recIdx.length > 0) {
      const at = recIdx[Math.floor(recIdx.length / 2)];
      slides = [...slides.slice(0, at), { ...MOMENT_SLIDE }, ...slides.slice(at)];
    }
  }
  return categories === config.categories && slides === config.slides ? config : { ...config, categories, slides };
}

/** "El más patoso", "El más creativo" y "El más acústico": van al inicio de las votaciones en vivo. */
const START_LIVE_IDS = ['vote-patoso', 'vote-creativo', 'vote-acustico'];
function migrateStartLive(config: EventConfig): EventConfig {
  let categories = config.categories;
  let slides = config.slides;
  let prevId: string | null = null;
  for (const id of START_LIVE_IDS) {
    if (!categories.some((c) => c.id === id)) {
      const def = DEFAULT_CATEGORIES.find((c) => c.id === id);
      if (!def) continue;
      categories = [...categories, def];
    }
    if (!slides.some((s) => s.kind === 'category' && s.categoryId === id)) {
      // justo después del slide anterior de la lista; el primero va tras "Votación en Vivo"
      const prevAt = prevId ? slides.findIndex((s) => s.kind === 'category' && s.categoryId === prevId) : -1;
      const sec = slides.findIndex((s) => s.kind === 'section' && s.sectionType === 'live_vote');
      const first = slides.findIndex(
        (s) => s.kind === 'category' && categories.find((c) => c.id === s.categoryId)?.type === 'live_vote'
      );
      const at = prevAt >= 0 ? prevAt + 1 : sec >= 0 ? sec + 1 : first;
      if (at >= 0) {
        const slide: Slide = { id: `slide-${id}`, kind: 'category', categoryId: id };
        slides = [...slides.slice(0, at), slide, ...slides.slice(at)];
      }
    }
    prevId = id;
  }
  return categories === config.categories && slides === config.slides ? config : { ...config, categories, slides };
}

/** "El mejor consejero" ya no es el consejo: es quien da buenos consejos (vota todo el grupo). */
function migrateConsejero(config: EventConfig): EventConfig {
  const c = config.categories.find((x) => x.id === 'vote-consejero');
  const def = DEFAULT_CATEGORIES.find((x) => x.id === 'vote-consejero');
  const council = ['zelev', 'donato', 'furhex', 'wolfrik', 'darvand'];
  // Solo corrige la versión anterior (exactamente los 5 del consejo); respeta ediciones del host.
  const isOld = !!c?.candidates && c.candidates.length === 5 && council.every((id) => c.candidates!.includes(id));
  if (!c || !def || !isOld) return config;
  return {
    ...config,
    categories: config.categories.map((x) =>
      x.id === c.id ? { ...x, subtitle: def.subtitle, candidates: [] } : x
    ),
  };
}

/** Quita categorías eliminadas del evento (y su slide) de configuraciones guardadas. */
const REMOVED_IDS = ['rec-sin-chamba'];
function migrateRemovals(config: EventConfig): EventConfig {
  if (!config.categories.some((c) => REMOVED_IDS.includes(c.id))) return config;
  return {
    ...config,
    categories: config.categories.filter((c) => !REMOVED_IDS.includes(c.id)),
    slides: config.slides.filter((s) => !(s.kind === 'category' && s.categoryId && REMOVED_IDS.includes(s.categoryId))),
  };
}

/**
 * Corrige configuraciones guardadas con tgId/foto equivocados (bug del match de nombres):
 * para participantes por defecto, el tgId se vuelve a tomar de los valores por defecto y se
 * descarta la foto derivada (./avatars/<id>.jpg). Las fotos puestas a mano no se tocan.
 */
function migrateTgIds(config: EventConfig): EventConfig {
  const ref = new Map(DEFAULT_PARTICIPANTS.map((p) => [p.id, p]));
  let changed = false;
  const participants = config.participants.map((p) => {
    const d = ref.get(p.id);
    if (!d) return p;
    const derived = !p.avatarUrl || /^\.\/avatars\/\d+\.jpg$/.test(p.avatarUrl);
    if (p.tgId === d.tgId && (!derived || p.avatarUrl === d.avatarUrl)) return p;
    changed = true;
    const next = { ...p, tgId: d.tgId };
    if (derived) next.avatarUrl = d.avatarUrl;
    return next;
  });
  return changed ? { ...config, participants } : config;
}

/** "Hurace" y "Hur4ce" son la misma persona: se unifican en el participante con foto de Telegram. */
function migrateMergeHurace(config: EventConfig): EventConfig {
  const from = 'hurace';
  const to = 'esteban-cosa-bien-hecha';
  if (!config.participants.some((p) => p.id === from)) return config;
  const dedupe = (ids: string[]) => ids.filter((id, i) => ids.indexOf(id) === i);
  const map = (id: string) => (id === from ? to : id);
  return {
    ...config,
    participants: config.participants.filter((p) => p.id !== from),
    categories: config.categories.map((c) => ({
      ...c,
      nominees: c.nominees ? dedupe(c.nominees.map(map)) : c.nominees,
      candidates: c.candidates ? dedupe(c.candidates.map(map)) : c.candidates,
      winnerId: c.winnerId ? map(c.winnerId) : c.winnerId,
      entries: c.entries ? c.entries.map((e) => ({ ...e, participantId: map(e.participantId) })) : c.entries,
    })),
  };
}

export function migrateConfig(config: EventConfig): EventConfig {
  config = migrateMergeHurace(config);
  // Renombre: "Esteban Cosa Bien Hecha" -> "Hur4ce" (mismo id).
  if (config.participants.some((p) => p.tgId === '1455544313' && p.name === 'Esteban Cosa Bien Hecha')) {
    config = {
      ...config,
      participants: config.participants.map((p) =>
        p.tgId === '1455544313' && p.name === 'Esteban Cosa Bien Hecha' ? { ...p, name: 'Hur4ce' } : p
      ),
    };
  }
  // Renombre: "El más sexy" -> "El furro que me comería" (un título personalizado se respeta).
  if (config.categories.some((c) => c.id === 'vote-sexy' && c.title === 'El más sexy')) {
    config = {
      ...config,
      categories: config.categories.map((c) =>
        c.id === 'vote-sexy' && c.title === 'El más sexy' ? { ...c, title: 'El furro que me comería' } : c
      ),
    };
  }
  // El PIN antiguo por defecto (2026) se reemplaza; uno personalizado se respeta.
  if (config.hostPin === '2026') config = { ...config, hostPin: '0165' };
  config = migrateTgIds(migrateRemovals(config));
  let c = migrateToLive(config, 'rec-artista', { subtitle: 'Votación en vivo y anónima — ¡escanea el QR! 🎨' });
  c = migrateToLive(c, 'rec-palabroso', {
    subtitle: 'El más grosero: suelta insultos y malas palabras a cada rato 🤬',
    emoji: '🤬',
    accentColor: '#ef4444',
  });
  c = migrateStartLive(migrateConsejero(migrateAdditions(c)));
  const withRaffles = insertRaffles(c.slides);
  return withRaffles === c.slides ? c : { ...c, slides: withRaffles };
}
