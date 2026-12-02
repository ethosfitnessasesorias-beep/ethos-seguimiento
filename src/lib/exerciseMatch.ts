// ============================================================
//  Reconocimiento de nombres de ejercicio (ES)
// ============================================================
// Problema: al pautar, el mismo ejercicio se escribe de muchas maneras
// ("press banca plano con barra", "pres banca plano", "press de banca").
// El catálogo tiene UN nombre canónico. Comparar cadenas no sirve.
//
// Solución en capas:
//  1. Normalizar (minúsculas, sin acentos, sin puntuación).
//  2. Traducir cada palabra a un TOKEN canónico con un diccionario de
//     sinónimos y erratas del gimnasio español ("pres"→press, "mancus"→
//     mancuerna, "jalón"/"pulldown"→jalon...). Las palabras de relleno
//     ("de", "con", "en") se descartan.
//  3. Clasificar cada token: MOVIMIENTO (press, remo, curl...), MATERIAL
//     (barra, mancuerna, polea...), VARIANTE (plano, inclinado, supino...)
//     o genérico. Cada clase pesa distinto.
//  4. Puntuar por coincidencia de conjuntos con esos pesos (Dice ponderado).
//  5. Regla dura: si ambos nombres declaran un MOVIMIENTO y no es el mismo,
//     se descarta. Así "press banca" nunca cae en "remo con barra".
//
// El resultado NO es un sí/no, son tres niveles: seguro, sugerencia (se
// muestran los 3 mejores para que el entrenador elija de un toque) y sin
// coincidencia. Cada elección manual se guarda como alias, así que el
// catálogo aprende tu vocabulario y la segunda vez ya es exacta.

/** Quita acentos, puntuación y mayúsculas. */
export function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9ñ\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Palabras sin valor para identificar el ejercicio. */
const NOISE = new Set([
  'de', 'del', 'con', 'en', 'el', 'la', 'los', 'las', 'un', 'una', 'y', 'a',
  'al', 'para', 'sobre', 'tipo', 'ejercicio', 'variante', 'the', 'of', 'with',
])

/** Pares de palabras que se unen antes de nada (el orden importa). */
const BIGRAMS: [RegExp, string][] = [
  [/\bpeso\s+muerto\b/g, 'pesomuerto'],
  [/\bde\s+pie\b/g, 'depie'],
  [/\bpress\s+frances\b/g, 'pressfrances'],
  [/\bpatada\s+de\s+triceps\b/g, 'patadatriceps'],
  [/\bpeck\s*deck\b/g, 'apertura'],
  [/\bpull\s*over\b/g, 'pullover'],
  [/\bface\s*pull\b/g, 'facepull'],
  [/\bgood\s*morning\b/g, 'goodmorning'],
  [/\bhip\s*thrust\b/g, 'hipthrust'],
  [/\bleg\s*press\b/g, 'prensa'],
  [/\bleg\s*curl\b/g, 'femoral'],
  [/\bleg\s*extension\b/g, 'extensioncuadriceps'],
  [/\bpull\s*up[s]?\b/g, 'dominada'],
  [/\bchin\s*up[s]?\b/g, 'dominada'],
  [/\bpull\s*down\b/g, 'jalon'],
  [/\bbench\s*press\b/g, 'press banco'],
  [/\bcalf\s*raise[s]?\b/g, 'gemelo'],
]

/**
 * Diccionario de sinónimos: palabra tal como se escribe → token canónico.
 * Incluye erratas frecuentes ("pres", "mancuerna" en singular/plural),
 * inglés (porque el catálogo original viene en inglés) y jerga.
 */
const SYNONYMS: Record<string, string> = {
  // --- movimientos ---
  pres: 'press', press: 'press', pressing: 'press', empuje: 'press', empujes: 'press',
  remo: 'remo', remos: 'remo', row: 'remo', rowing: 'remo',
  jalon: 'jalon', jalones: 'jalon', jalar: 'jalon',
  curl: 'curl', curls: 'curl', flexiones: 'curl',
  extension: 'extension', extensiones: 'extension', ext: 'extension',
  sentadilla: 'sentadilla', sentadillas: 'sentadilla', squat: 'sentadilla', squats: 'sentadilla',
  pesomuerto: 'pesomuerto', deadlift: 'pesomuerto', muerto: 'pesomuerto',
  elevacion: 'elevacion', elevaciones: 'elevacion', raise: 'elevacion', raises: 'elevacion',
  apertura: 'apertura', aperturas: 'apertura', cruce: 'apertura', cruces: 'apertura',
  fly: 'apertura', flyes: 'apertura', contractora: 'apertura',
  zancada: 'zancada', zancadas: 'zancada', lunge: 'zancada', lunges: 'zancada',
  desplante: 'zancada', desplantes: 'zancada',
  dominada: 'dominada', dominadas: 'dominada',
  fondo: 'fondo', fondos: 'fondo', dip: 'fondo', dips: 'fondo',
  prensa: 'prensa',
  patada: 'patada', patadas: 'patada', kickback: 'patada',
  encogimiento: 'encogimiento', encogimientos: 'encogimiento', shrug: 'encogimiento', shrugs: 'encogimiento',
  hiperextension: 'hiperextension', hiperextensiones: 'hiperextension',
  puente: 'puente', hipthrust: 'puente',
  pullover: 'pullover', facepull: 'facepull', goodmorning: 'goodmorning',
  pressfrances: 'pressfrances', frances: 'pressfrances',
  patadatriceps: 'patadatriceps',
  plancha: 'plancha', planchas: 'plancha', plank: 'plancha',
  crunch: 'crunch', crunches: 'crunch', abdominal: 'crunch', abdominales: 'crunch',
  elevaciontalones: 'gemelo', gemelo: 'gemelo', gemelos: 'gemelo', soleo: 'gemelo',
  femoral: 'femoral', femorales: 'femoral', isquio: 'femoral', isquios: 'femoral',
  isquiotibial: 'femoral', isquiotibiales: 'femoral', hamstring: 'femoral',
  extensioncuadriceps: 'extensioncuadriceps',
  peso: 'peso', // solo si no formó "peso muerto"

  // --- material ---
  barra: 'barra', barras: 'barra', barbell: 'barra', bb: 'barra',
  mancuerna: 'mancuerna', mancuernas: 'mancuerna', mancus: 'mancuerna',
  dumbbell: 'mancuerna', dumbbells: 'mancuerna', db: 'mancuerna',
  polea: 'polea', poleas: 'polea', cable: 'polea', cables: 'polea',
  maquina: 'maquina', maquinas: 'maquina', machine: 'maquina',
  multipower: 'multipower', smith: 'multipower', jaula: 'multipower',
  banda: 'banda', bandas: 'banda', goma: 'banda', gomas: 'banda', band: 'banda',
  kettlebell: 'kettlebell', kettlebells: 'kettlebell', kb: 'kettlebell', rusa: 'kettlebell',
  disco: 'disco', discos: 'disco', plate: 'disco',
  trx: 'trx', anillas: 'anillas',
  corporal: 'corporal', bodyweight: 'corporal', libre: 'corporal',
  banco: 'banco', banca: 'banco', bench: 'banco',
  paralelas: 'paralelas',

  // --- variantes ---
  plano: 'plano', flat: 'plano',
  inclinado: 'inclinado', inclinada: 'inclinado', incline: 'inclinado',
  declinado: 'declinado', declinada: 'declinado', decline: 'declinado',
  sentado: 'sentado', sentada: 'sentado', seated: 'sentado',
  depie: 'depie', standing: 'depie', parado: 'depie',
  tumbado: 'tumbado', tumbada: 'tumbado', acostado: 'tumbado', lying: 'tumbado',
  unilateral: 'unilateral', brazo: 'unilateral', pierna: 'unilateral',
  alterno: 'alterno', alternas: 'alterno', alternado: 'alterno', alternating: 'alterno',
  estrecho: 'estrecho', cerrado: 'estrecho', close: 'estrecho',
  ancho: 'ancho', abierto: 'ancho', wide: 'ancho',
  supino: 'supino', supina: 'supino', inverso: 'supino', invertido: 'supino',
  prono: 'prono', pronada: 'prono',
  neutro: 'neutro', neutra: 'neutro', martillo: 'martillo', hammer: 'martillo',
  concentrado: 'concentrado', concentration: 'concentrado',
  predicador: 'predicador', preacher: 'predicador', scott: 'predicador',
  trasnuca: 'trasnuca', nuca: 'trasnuca', overhead: 'overhead', militar: 'militar',
  cuerda: 'cuerda', rope: 'cuerda', agarre: 'agarre', grip: 'agarre',
  bulgara: 'bulgara', bulgarian: 'bulgara', sumo: 'sumo', rumano: 'rumano', romanian: 'rumano',
  frontal: 'frontal', front: 'frontal', posterior: 'posterior', rear: 'posterior',
  lateral: 'lateral', laterales: 'lateral', side: 'lateral',
  pecho: 'pecho', pectoral: 'pecho', pectorales: 'pecho', chest: 'pecho',
  espalda: 'espalda', dorsal: 'espalda', dorsales: 'espalda', back: 'espalda',
  lat: 'espalda', lats: 'espalda',
  hombro: 'hombro', hombros: 'hombro', deltoide: 'hombro', deltoides: 'hombro',
  biceps: 'biceps', triceps: 'triceps',
  cuadriceps: 'cuadriceps', quad: 'cuadriceps', quads: 'cuadriceps',
  gluteo: 'gluteo', gluteos: 'gluteo', glute: 'gluteo', glutes: 'gluteo',
}

const MOVEMENTS = new Set([
  'press', 'remo', 'jalon', 'curl', 'extension', 'sentadilla', 'pesomuerto',
  'elevacion', 'apertura', 'zancada', 'dominada', 'fondo', 'prensa', 'patada',
  'encogimiento', 'hiperextension', 'puente', 'pullover', 'facepull',
  'goodmorning', 'pressfrances', 'patadatriceps', 'plancha', 'crunch',
  'gemelo', 'femoral', 'extensioncuadriceps',
])

const EQUIPMENT = new Set([
  'barra', 'mancuerna', 'polea', 'maquina', 'multipower', 'banda', 'kettlebell',
  'disco', 'trx', 'anillas', 'corporal', 'paralelas',
])

const VARIANTS = new Set([
  'plano', 'inclinado', 'declinado', 'sentado', 'depie', 'tumbado', 'unilateral',
  'alterno', 'estrecho', 'ancho', 'supino', 'prono', 'neutro', 'martillo',
  'concentrado', 'predicador', 'trasnuca', 'overhead', 'militar', 'cuerda',
  'bulgara', 'sumo', 'rumano', 'frontal', 'posterior', 'lateral', 'banco',
])

/** Peso de cada token según su clase: el movimiento manda. */
function weightOf(t: string): number {
  if (MOVEMENTS.has(t)) return 3
  if (EQUIPMENT.has(t)) return 2
  if (VARIANTS.has(t)) return 1.5
  return 1
}

/** Convierte un nombre libre en su conjunto de tokens canónicos. */
export function tokenize(name: string): string[] {
  let s = normalize(name)
  for (const [re, rep] of BIGRAMS) s = s.replace(re, rep)
  const out: string[] = []
  for (const w of s.split(' ')) {
    if (!w || NOISE.has(w)) continue
    const t = SYNONYMS[w] ?? w
    if (t === 'peso') continue // "peso" suelto no identifica nada
    if (!out.includes(t)) out.push(t)
  }
  return out
}

function movementOf(tokens: string[]): string | null {
  return tokens.find((t) => MOVEMENTS.has(t)) ?? null
}

/**
 * Parecido entre dos nombres, de 0 a 1 (Dice ponderado por clase de token).
 * Devuelve 0 si ambos declaran un movimiento distinto.
 */
export function similarity(a: string, b: string): number {
  const ta = tokenize(a)
  const tb = tokenize(b)
  if (ta.length === 0 || tb.length === 0) return 0
  const ma = movementOf(ta)
  const mb = movementOf(tb)
  if (ma && mb && ma !== mb) return 0
  const sa = new Set(ta)
  const sb = new Set(tb)
  let inter = 0
  for (const t of sa) if (sb.has(t)) inter += weightOf(t)
  const sumA = ta.reduce((s, t) => s + weightOf(t), 0)
  const sumB = tb.reduce((s, t) => s + weightOf(t), 0)
  return (2 * inter) / (sumA + sumB)
}

export interface MatchCandidate {
  id: string
  name: string
  aliases?: string[] | null
  muscle_group?: string | null
}

export interface MatchResult {
  /** 'exacto' = alias o nombre idéntico · 'seguro' = se asigna solo
   *  'sugerencia' = el entrenador elige entre los mejores
   *  'ninguno' = placeholder y asignación a mano */
  level: 'exacto' | 'seguro' | 'sugerencia' | 'ninguno'
  best: MatchCandidate | null
  score: number
  /** Los mejores candidatos ordenados, para que el entrenador elija. */
  options: { candidate: MatchCandidate; score: number }[]
}

export const AUTO_THRESHOLD = 0.8
export const SUGGEST_THRESHOLD = 0.45

/**
 * Busca el ejercicio del catálogo que corresponde a un nombre pautado.
 * `muscleGroup` (si el JSON lo trae) restringe el universo y sube mucho el
 * acierto; si no hay candidatos en ese grupo se reintenta con todos.
 */
export function matchExercise(
  rawName: string,
  catalog: MatchCandidate[],
  muscleGroup?: string | null,
): MatchResult {
  const q = normalize(rawName)
  if (!q) return { level: 'ninguno', best: null, score: 0, options: [] }

  // 1 · coincidencia exacta por nombre o por alias ya aprendido
  for (const c of catalog) {
    if (normalize(c.name) === q) return { level: 'exacto', best: c, score: 1, options: [{ candidate: c, score: 1 }] }
    for (const a of c.aliases ?? []) {
      if (normalize(a) === q) return { level: 'exacto', best: c, score: 1, options: [{ candidate: c, score: 1 }] }
    }
  }

  // 2 · parecido, primero dentro del grupo muscular pautado
  const scoreAll = (pool: MatchCandidate[]) =>
    pool
      .map((c) => {
        const names = [c.name, ...(c.aliases ?? [])]
        return { candidate: c, score: Math.max(...names.map((n) => similarity(rawName, n))) }
      })
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score)

  const g = muscleGroup ? normalize(muscleGroup) : null
  let ranked = g ? scoreAll(catalog.filter((c) => normalize(c.muscle_group ?? '') === g)) : []
  if (ranked.length === 0) ranked = scoreAll(catalog)

  const options = ranked.slice(0, 5)
  const top = options[0]
  if (!top) return { level: 'ninguno', best: null, score: 0, options: [] }

  // Si el segundo está muy cerca del primero, no se decide solo: son
  // ambiguos de verdad (p. ej. "press banca plano" sin decir el material).
  const close = options[1] && top.score - options[1].score < 0.08
  if (top.score >= AUTO_THRESHOLD && !close) {
    return { level: 'seguro', best: top.candidate, score: top.score, options }
  }
  if (top.score >= SUGGEST_THRESHOLD) {
    return { level: 'sugerencia', best: top.candidate, score: top.score, options }
  }
  return { level: 'ninguno', best: null, score: top.score, options }
}
