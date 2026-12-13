import { supabase } from './supabase'
import { e1rm, fetchAll } from './routines'
import type { Profile } from './db'
import type { ZeusRango } from '../components/zeus/Zeus'

// ============================================================
//  LOGROS, PUNTOS (XP) Y RANGOS
// ============================================================
// Todo se calcula a partir de lo que el cliente ya registra en la app
// (entrenos, series, agenda, peso, fotos, pasos, reportes, academia). No hay
// tabla nueva: así funciona igual para el cliente y para el entrenador, y no
// se puede "trucar" marcando logros a mano.

export type LogroCat = 'constancia' | 'fuerza' | 'seguimiento' | 'objetivo' | 'compromiso' | 'fidelidad' | 'especial'

export const CATS: Record<LogroCat, { label: string; color: string; color2: string; icon: string }> = {
  constancia: { label: 'Constancia', color: '#FF7A1A', color2: '#FF3D00', icon: '🔥' },
  fuerza: { label: 'Fuerza', color: '#FF2B2B', color2: '#A80000', icon: '💪' },
  seguimiento: { label: 'Seguimiento', color: '#2DD4BF', color2: '#0E8F80', icon: '📊' },
  objetivo: { label: 'Objetivo físico', color: '#4ADE80', color2: '#15803D', icon: '🎯' },
  compromiso: { label: 'Compromiso', color: '#A78BFA', color2: '#6D28D9', icon: '📝' },
  fidelidad: { label: 'Fidelidad', color: '#60A5FA', color2: '#1D4ED8', icon: '🏛️' },
  especial: { label: 'Especiales', color: '#F5C542', color2: '#B7791F', icon: '⚡' },
}
export const CAT_ORDER: LogroCat[] = ['constancia', 'fuerza', 'seguimiento', 'objetivo', 'compromiso', 'fidelidad', 'especial']

export interface Logro {
  id: string
  cat: LogroCat
  title: string
  desc: string
  icon: string
  target: number
  /** Los especiales salen ocultos ("???") hasta conseguirlos. */
  secret?: boolean
  /** Unidad para la barra de progreso ("kg", "%"...). */
  unit?: string
}

export interface LogroState extends Logro { value: number; done: boolean }

// Rangos y umbrales de RAYOS (diseño "Los 6 rangos de Zeus").
// Los rayos nunca se pierden: el rango solo sube.
export const RANGOS: { id: ZeusRango; name: string; xp: number; lema: string }[] = [
  { id: 'mortal', name: 'Mortal', xp: 0, lema: 'Tu punto de partida. Zeus te acompaña desde el primer día.' },
  { id: 'espartano', name: 'Espartano', xp: 300, lema: 'Casco y lanza espartanos. Ya entrenas con disciplina.' },
  { id: 'heroe', name: 'Héroe', xp: 1000, lema: 'Capa roja y rayos a su alrededor. Tu constancia se nota.' },
  { id: 'semidios', name: 'Semidiós', xp: 2500, lema: 'Rayos, hombros y brazos de mármol. Medio año sin fallar.' },
  { id: 'titan', name: 'Titán', xp: 5000, lema: 'Musculatura y armadura de obsidiana y oro. Fuerza de otra era.' },
  { id: 'olimpico', name: 'Olímpico', xp: 9000, lema: 'Dios del Olimpo: corona de rayos, armadura dorada y aura.' },
]
/** Cómo se ganan rayos: solo con resultados medibles, no por marcar casillas. */
export const RAYOS_REGLAS: { pts: number; title: string; desc: string }[] = [
  { pts: 50, title: 'Cada logro', desc: 'Cada logro que consigues con tus datos.' },
  { pts: 40, title: 'Nuevo récord', desc: 'Cada PR real en tus series.' },
  { pts: 30, title: 'Medio kilo', desc: 'Cada 0,5 kg hacia tu objetivo de peso.' },
  { pts: 25, title: 'Semana a mejor', desc: 'Tu peso semanal mejora respecto a la anterior.' },
  { pts: 30, title: 'Centímetro', desc: 'Cada cm de cintura menos (o de brazo más, si ganas peso).' },
]

// ---------- Datos ----------
export interface LogrosData {
  startISO: string
  targetWeight: number | null
  profileWeight: number | null
  workouts: { id: string; log_date: string; started_at: string | null; finished_at: string }[]
  sets: { workout_log_id: string; exercise_id: string | null; weight: number | null; reps: number | null; counts_for_progress: boolean }[]
  exerciseNames: Map<string, string>
  events: { event_date: string; type: string; completed: boolean }[]
  weights: { log_date: string; weight: number }[]
  perimeters: number
  perimSeries: { log_date: string; cintura: number | null; brazo: number | null }[]
  photos: number
  steps: { log_date: string; steps: number }[]
  reports: string[] // created_at
  lessonsDone: number
  modulesDone: number
  modulesTotal: number
}

export async function loadLogrosData(p: Profile): Promise<LogrosData> {
  const id = p.id
  const safe = async <T,>(f: () => PromiseLike<{ data: T[] | null }>): Promise<T[]> => { try { return ((await f()).data ?? []) as T[] } catch { return [] } }
  const count = async (table: string): Promise<number> => {
    try { const { count: c } = await supabase.from(table).select('id', { count: 'exact', head: true }).eq('client_id', id); return c ?? 0 } catch { return 0 }
  }
  const [workouts, sets, events, weights, perims, photos, steps, reports, progress, lessons] = await Promise.all([
    safe<LogrosData['workouts'][number]>(() => supabase.from('workout_logs').select('id, log_date, started_at, finished_at').eq('client_id', id).not('finished_at', 'is', null).order('log_date')),
    fetchAll<LogrosData['sets'][number]>((from, to) => supabase.from('set_logs').select('workout_log_id, exercise_id, weight, reps, counts_for_progress').eq('client_id', id).eq('done', true).order('id').range(from, to)).catch(() => []),
    fetchAll<LogrosData['events'][number]>((from, to) => supabase.from('events').select('event_date, type, completed').eq('client_id', id).order('id').range(from, to)).catch(() => []),
    safe<LogrosData['weights'][number]>(() => supabase.from('weight_logs').select('log_date, weight').eq('client_id', id).order('log_date')),
    safe<{ log_date: string; cintura: number | null; brazo: number | null }>(() => supabase.from('perimeter_logs').select('log_date, cintura, brazo').eq('client_id', id).order('log_date')),
    count('progress_photos'),
    safe<LogrosData['steps'][number]>(() => supabase.from('step_logs').select('log_date, steps').eq('client_id', id)),
    safe<{ created_at: string }>(() => supabase.from('form_submissions').select('created_at').eq('client_id', id).eq('form_type', 'reporte')),
    safe<{ lesson_id: string }>(() => supabase.from('academy_progress').select('lesson_id').eq('client_id', id).eq('completed', true)),
    safe<{ id: string; module_id: string }>(() => supabase.from('academy_lessons').select('id, module_id').eq('published', true)),
  ])
  const exIds = Array.from(new Set(sets.map((s) => s.exercise_id).filter(Boolean))) as string[]
  const exRows = exIds.length ? await safe<{ id: string; name: string }>(() => supabase.from('exercises').select('id, name').in('id', exIds)) : []
  // Academia: un módulo cuenta como hecho cuando están todas sus lecciones.
  const done = new Set(progress.map((r) => r.lesson_id))
  const byMod = new Map<string, string[]>()
  for (const l of lessons) byMod.set(l.module_id, [...(byMod.get(l.module_id) ?? []), l.id])
  let modulesDone = 0
  for (const ids of byMod.values()) if (ids.length && ids.every((x) => done.has(x))) modulesDone++
  return {
    startISO: (p.start_date ?? p.created_at).slice(0, 10),
    targetWeight: p.target_weight,
    profileWeight: p.current_weight,
    workouts, sets, events,
    exerciseNames: new Map(exRows.map((r) => [r.id, r.name])),
    weights: weights.map((w) => ({ log_date: w.log_date, weight: Number(w.weight) })),
    perimeters: perims.length, perimSeries: perims.map((x) => ({ log_date: x.log_date, cintura: x.cintura != null ? Number(x.cintura) : null, brazo: x.brazo != null ? Number(x.brazo) : null })), photos, steps,
    reports: reports.map((r) => r.created_at),
    lessonsDone: done.size,
    modulesDone,
    modulesTotal: byMod.size,
  }
}

// ---------- Utilidades ----------
const mondayOf = (iso: string) => { const [y, m, d] = iso.slice(0, 10).split('-').map(Number); const dt = new Date(y, m - 1, d); dt.setDate(dt.getDate() - ((dt.getDay() + 6) % 7)); return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}` }
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / 86400000)
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const nextMonday = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); const dt = new Date(y, m - 1, d + 7); return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}` }

/** Mejor racha de semanas seguidas que cumplen `ok`. Las semanas sin nada que hacer no cortan ni suman. */
function bestWeekStreak(weeks: Map<string, { total: number; done: number }>, ok: (w: { total: number; done: number }) => boolean): number {
  const keys = Array.from(weeks.keys()).sort()
  if (!keys.length) return 0
  const thisMonday = mondayOf(todayISO())
  let best = 0, cur = 0
  for (let k = keys[0]; k <= thisMonday; k = nextMonday(k)) {
    const w = weeks.get(k)
    if (!w || w.total === 0) continue
    if (ok(w)) { cur++; best = Math.max(best, cur) } else if (k < thisMonday) cur = 0 // la semana en curso no rompe la racha
  }
  return best
}

export interface Metrics {
  halfKg: number // medios kilos hacia el objetivo
  goodWeeks: number // semanas en que el peso mejora respecto a la anterior
  cmGain: number // cm de cintura menos (o de brazo más si el objetivo es ganar)
  perfectTrainingWeeksStreak: number
  workouts: number
  perfectWeeks: number
  prs: number
  rmGainPct: number
  bwRatio: number
  tons: number
  weights: number
  photos: number
  perimeters: number
  stepDays: number
  weightChange: number // en la dirección del objetivo (kg)
  goalReached: number // 0/1
  goalKeptDays: number
  reports: number
  reportStreak: number
  modulesDone: number
  academyAll: number // 0/1
  lessonsDone: number
  daysAsClient: number
  earlyBird: number
  nightOwl: number
  holiday: number
  comeback: number
}

export function computeMetrics(d: LogrosData): Metrics {
  // --- agenda: semanas
  const trainW = new Map<string, { total: number; done: number }>()
  const allW = new Map<string, { total: number; done: number }>()
  const today = todayISO()
  for (const e of d.events) {
    if (e.event_date > today && !e.completed) continue // lo futuro aún no cuenta
    const k = mondayOf(e.event_date)
    const a = allW.get(k) ?? { total: 0, done: 0 }; a.total++; if (e.completed) a.done++; allW.set(k, a)
    if (e.type === 'entreno') { const t = trainW.get(k) ?? { total: 0, done: 0 }; t.total++; if (e.completed) t.done++; trainW.set(k, t) }
  }
  const perfectWeeks = Array.from(allW.values()).filter((w) => w.total > 0 && w.done === w.total).length

  // --- fuerza: récords por ejercicio
  const wDate = new Map(d.workouts.map((w) => [w.id, w.log_date]))
  const perEx = new Map<string, Map<string, { e: number; top: number }>>()
  let kg = 0
  for (const s of d.sets) {
    const w = Number(s.weight ?? 0), r = Number(s.reps ?? 0)
    if (w > 0 && r > 0) kg += w * r
    if (!s.exercise_id || !s.counts_for_progress || !wDate.has(s.workout_log_id) || w <= 0 || r <= 0) continue
    const m = perEx.get(s.exercise_id) ?? new Map()
    const cur = m.get(s.workout_log_id) ?? { e: 0, top: 0 }
    cur.e = Math.max(cur.e, e1rm(w, r)); cur.top = Math.max(cur.top, w)
    m.set(s.workout_log_id, cur); perEx.set(s.exercise_id, m)
  }
  let prs = 0, rmGain = 0
  const topByEx = new Map<string, number>()
  for (const [ex, m] of perEx) {
    const ses = Array.from(m.entries()).map(([wid, v]) => ({ date: wDate.get(wid)!, ...v })).sort((a, b) => a.date.localeCompare(b.date))
    let best = 0
    ses.forEach((x, i) => { if (i > 0 && x.e > best + 0.01) prs++; best = Math.max(best, x.e) })
    if (ses.length >= 2 && ses[0].e > 0) rmGain = Math.max(rmGain, (best / ses[0].e - 1) * 100)
    topByEx.set(ex, Math.max(...ses.map((x) => x.top)))
  }
  const bw = d.weights.length ? d.weights[d.weights.length - 1].weight : d.profileWeight
  let bwRatio = 0
  if (bw && bw > 0) {
    for (const [ex, top] of topByEx) {
      const n = (d.exerciseNames.get(ex) ?? '').toLowerCase()
      if (/sentadilla|peso muerto|press (de )?banca/.test(n)) bwRatio = Math.max(bwRatio, top / bw)
    }
  }

  // --- objetivo físico
  let weightChange = 0, goalReached = 0, goalKeptDays = 0
  if (d.weights.length) {
    const first = d.weights[0].weight, last = d.weights[d.weights.length - 1].weight
    const lose = d.targetWeight != null ? d.targetWeight < first : true
    weightChange = Math.max(0, lose ? first - last : last - first)
    if (d.targetWeight != null) {
      const t = d.targetWeight
      const hit = d.weights.find((w) => (lose ? w.weight <= t + 0.2 : w.weight >= t - 0.2))
      if (hit) {
        goalReached = 1
        const after = d.weights.filter((w) => w.log_date >= hit.log_date)
        if (after.every((w) => Math.abs(w.weight - t) <= 1.5)) goalKeptDays = daysBetween(hit.log_date, after[after.length - 1].log_date)
      }
    }
  }

  // --- reportes: semanas seguidas con reporte
  const repW = new Map<string, { total: number; done: number }>()
  for (const r of d.reports) repW.set(mondayOf(r), { total: 1, done: 1 })
  let reportStreak = 0
  { const ks = Array.from(repW.keys()).sort(); let cur = 0, prev = ''; for (const k of ks) { cur = prev && nextMonday(prev) === k ? cur + 1 : 1; reportStreak = Math.max(reportStreak, cur); prev = k } }

  // --- especiales
  const hour = (iso: string | null) => (iso ? new Date(iso).getHours() : -1)
  const earlyBird = d.workouts.some((w) => { const h = hour(w.started_at); return h >= 4 && h < 7 }) ? 1 : 0
  const nightOwl = d.workouts.some((w) => hour(w.started_at) >= 22) ? 1 : 0
  const holiday = d.workouts.some((w) => /-(12-25|01-01)$/.test(w.log_date)) ? 1 : 0
  const dates = Array.from(new Set(d.workouts.map((w) => w.log_date))).sort()
  const comeback = dates.some((x, i) => i > 0 && daysBetween(dates[i - 1], x) > 14) ? 1 : 0

  const doneEntrenos = d.events.filter((e) => e.type === 'entreno' && e.completed).length
  // Rayos: progreso medible del cuerpo.
  const loseGoal = d.weights.length && d.targetWeight != null ? d.targetWeight < d.weights[0].weight : true
  const halfKg = Math.floor(weightChange * 2)
  // Peso de cada semana = el último registro de esa semana.
  const wk = new Map<string, number>()
  for (const w of d.weights) wk.set(mondayOf(w.log_date), w.weight)
  const wkVals = Array.from(wk.entries()).sort(([a], [b]) => a.localeCompare(b)).map(([, v]) => v)
  let goodWeeks = 0
  for (let i = 1; i < wkVals.length; i++) { const dd = wkVals[i] - wkVals[i - 1]; if (loseGoal ? dd <= -0.1 : dd >= 0.1) goodWeeks++ }
  const cin = d.perimSeries.filter((x) => x.cintura != null).map((x) => x.cintura!)
  const bra = d.perimSeries.filter((x) => x.brazo != null).map((x) => x.brazo!)
  const cmGain = Math.max(0, Math.floor(loseGoal
    ? (cin.length > 1 ? cin[0] - Math.min(...cin) : 0)
    : (bra.length > 1 ? Math.max(...bra) - bra[0] : 0)))
  return {
    halfKg, goodWeeks, cmGain,
    perfectTrainingWeeksStreak: bestWeekStreak(trainW, (w) => w.done === w.total),
    workouts: Math.max(d.workouts.length, doneEntrenos),
    perfectWeeks,
    prs,
    rmGainPct: Math.floor(rmGain),
    bwRatio: Math.floor(bwRatio * 100) / 100,
    tons: Math.floor(kg / 1000),
    weights: d.weights.length,
    photos: d.photos,
    perimeters: d.perimeters,
    stepDays: d.steps.filter((s) => s.steps >= 10000).length,
    weightChange: Math.floor(weightChange * 10) / 10,
    goalReached,
    goalKeptDays,
    reports: d.reports.length,
    reportStreak,
    modulesDone: d.modulesDone,
    academyAll: d.modulesTotal > 0 && d.modulesDone >= d.modulesTotal ? 1 : 0,
    lessonsDone: d.lessonsDone,
    daysAsClient: Math.max(0, daysBetween(d.startISO, today)),
    earlyBird, nightOwl, holiday, comeback,
  }
}

// ---------- Catálogo ----------
type Def = Logro & { metric: keyof Metrics }
const L: Def[] = []
const tiers = (cat: LogroCat, metric: keyof Metrics, icon: string, list: [number, string, string][], unit?: string) => {
  for (const [target, title, desc] of list) L.push({ id: `${metric}-${target}`, cat, metric, icon, target, title, desc, unit })
}

tiers('constancia', 'perfectTrainingWeeksStreak', '🔥', [
  [1, 'Primera semana', '1 semana sin fallar ningún entreno'],
  [2, 'Doble o nada', '2 semanas seguidas sin fallar ningún entreno'],
  [4, 'Un mes de hierro', '4 semanas seguidas sin fallar ningún entreno'],
  [8, 'Imparable', '8 semanas seguidas sin fallar ningún entreno'],
  [12, 'Tres meses de fuego', '12 semanas seguidas sin fallar ningún entreno'],
  [16, 'Voluntad de acero', '16 semanas seguidas sin fallar ningún entreno'],
  [20, 'Máquina', '20 semanas seguidas sin fallar ningún entreno'],
  [26, 'Medio año invicto', '26 semanas seguidas sin fallar ningún entreno'],
  [39, 'Leyenda viva', '39 semanas seguidas sin fallar ningún entreno'],
  [52, 'Un año perfecto', '52 semanas seguidas sin fallar ningún entreno'],
], 'semanas')
tiers('constancia', 'workouts', '🏋️', [
  [10, 'Calentando motores', '10 entrenos completados'],
  [25, 'Ya es costumbre', '25 entrenos completados'],
  [50, 'Medio centenar', '50 entrenos completados'],
  [100, 'Centurión', '100 entrenos completados'],
  [250, 'Veterano', '250 entrenos completados'],
  [500, 'Inmortal', '500 entrenos completados'],
], 'entrenos')
tiers('constancia', 'perfectWeeks', '✅', [
  [1, 'Semana perfecta', 'Todas las tareas de la Agenda hechas en una semana'],
  [5, 'Perfeccionista', '5 semanas perfectas'],
  [10, 'Sin fisuras', '10 semanas perfectas'],
  [25, 'Ejemplar', '25 semanas perfectas'],
], 'semanas')

tiers('fuerza', 'prs', '🏆', [
  [1, 'Primer récord', 'Tu primer récord personal'],
  [10, 'Rompe-récords', '10 récords personales'],
  [25, 'Coleccionista de PRs', '25 récords personales'],
  [50, 'Sin techo', '50 récords personales'],
  [100, 'Fuerza de dios', '100 récords personales'],
], 'PRs')
tiers('fuerza', 'rmGainPct', '📈', [
  [10, '+10 % de fuerza', 'Sube un 10 % el RM de un ejercicio'],
  [25, '+25 % de fuerza', 'Sube un 25 % el RM de un ejercicio'],
  [50, '+50 % de fuerza', 'Sube un 50 % el RM de un ejercicio'],
], '%')
L.push(
  { id: 'bw-1', cat: 'fuerza', metric: 'bwRatio', icon: '⚖️', target: 1, title: 'Tu propio peso', desc: 'Levanta tu peso corporal en sentadilla, peso muerto o press banca', unit: '× peso' },
  { id: 'bw-1.5', cat: 'fuerza', metric: 'bwRatio', icon: '⚖️', target: 1.5, title: 'Peso y medio', desc: 'Levanta 1,5 veces tu peso corporal en un básico', unit: '× peso' },
  { id: 'bw-2', cat: 'fuerza', metric: 'bwRatio', icon: '⚖️', target: 2, title: 'Doble de ti', desc: 'Levanta el doble de tu peso corporal en un básico', unit: '× peso' },
)
tiers('fuerza', 'tons', '🪨', [
  [10, '10 toneladas', 'Mueve 10 toneladas en total'],
  [100, '100 toneladas', 'Mueve 100 toneladas en total'],
  [1000, 'Mil toneladas', 'Mueve 1.000 toneladas en total'],
], 't')

tiers('seguimiento', 'weights', '⚖️', [
  [10, 'Báscula amiga', '10 registros de peso'],
  [50, 'Constante', '50 registros de peso'],
  [100, 'Cien pesadas', '100 registros de peso'],
  [250, 'Obsesión sana', '250 registros de peso'],
], 'registros')
tiers('seguimiento', 'photos', '📸', [
  [3, 'Antes y después', '3 fotos de progreso'],
  [12, 'Álbum del cambio', '12 fotos de progreso'],
  [24, 'Documental', '24 fotos de progreso'],
], 'fotos')
tiers('seguimiento', 'perimeters', '📏', [
  [10, 'Cinta métrica', '10 registros de perímetros'],
  [50, 'Milimétrico', '50 registros de perímetros'],
], 'registros')
tiers('seguimiento', 'stepDays', '👟', [
  [7, 'Andarín', '7 días con 10.000 pasos o más'],
  [30, 'Caminante', '30 días con 10.000 pasos o más'],
  [100, 'Hermes', '100 días con 10.000 pasos o más'],
], 'días')

tiers('objetivo', 'weightChange', '🎯', [
  [1, 'El primer kilo', 'Tu primer kilo en la dirección de tu objetivo'],
  [5, 'Cinco fuera', '5 kg en la dirección de tu objetivo'],
  [10, 'Transformación', '10 kg en la dirección de tu objetivo'],
], 'kg')
L.push(
  { id: 'goal-hit', cat: 'objetivo', metric: 'goalReached', icon: '🥇', target: 1, title: 'Objetivo cumplido', desc: 'Alcanza tu peso objetivo' },
  { id: 'goal-keep', cat: 'objetivo', metric: 'goalKeptDays', icon: '🛡️', target: 90, title: 'Y ahí me quedo', desc: 'Mantén tu objetivo 3 meses', unit: 'días' },
)

tiers('compromiso', 'reports', '📝', [
  [4, 'Buen alumno', '4 reportes semanales enviados'],
  [12, 'Comunicador', '12 reportes semanales enviados'],
  [26, 'Medio año de reportes', '26 reportes semanales enviados'],
  [52, 'Un año contándolo todo', '52 reportes semanales enviados'],
], 'reportes')
tiers('compromiso', 'reportStreak', '📬', [
  [4, 'Puntual', '4 semanas seguidas enviando reporte'],
  [12, 'Reloj suizo', '12 semanas seguidas enviando reporte'],
  [26, 'Infalible', '26 semanas seguidas enviando reporte'],
], 'semanas')
tiers('compromiso', 'modulesDone', '🎓', [
  [1, 'Primer módulo', 'Completa un módulo de la Academia'],
  [3, 'Estudiante aplicado', 'Completa 3 módulos de la Academia'],
], 'módulos')
L.push({ id: 'academy-all', cat: 'compromiso', metric: 'academyAll', icon: '📚', target: 1, title: 'Sabio del Olimpo', desc: 'Completa toda la Academia' })

tiers('fidelidad', 'daysAsClient', '🏛️', [
  [30, 'Un mes en Ethos', '1 mes entrenando con nosotros'],
  [90, 'Tres meses', '3 meses entrenando con nosotros'],
  [180, 'Medio año', '6 meses entrenando con nosotros'],
  [365, 'Un año', '1 año entrenando con nosotros'],
  [730, 'Dos años', '2 años entrenando con nosotros'],
], 'días')

L.push(
  { id: 'early', cat: 'especial', metric: 'earlyBird', icon: '🌅', target: 1, secret: true, title: 'Madrugador', desc: 'Entrena antes de las 7:00' },
  { id: 'owl', cat: 'especial', metric: 'nightOwl', icon: '🦉', target: 1, secret: true, title: 'Búho', desc: 'Entrena después de las 22:00' },
  { id: 'holiday', cat: 'especial', metric: 'holiday', icon: '🎄', target: 1, secret: true, title: 'Sin vacaciones', desc: 'Entrena en Navidad o en Año Nuevo' },
  { id: 'comeback', cat: 'especial', metric: 'comeback', icon: '🔄', target: 1, secret: true, title: 'El regreso', desc: 'Vuelve a entrenar tras más de 2 semanas parado' },
)

export const LOGROS: Logro[] = L
const META: Logro[] = [
  { id: 'meta-25', cat: 'especial', icon: '👑', target: 25, secret: true, title: 'Coleccionista', desc: 'Consigue 25 logros' },
  { id: 'meta-50', cat: 'especial', icon: '🌟', target: 50, secret: true, title: 'Panteón', desc: 'Consigue 50 logros' },
]
export const TOTAL_LOGROS = L.length + META.length

// ---------- Aspecto de la medalla ----------
export type Glyph = 'flame' | 'dumbbell' | 'calendar' | 'trophy' | 'chart' | 'balance' | 'kettlebell' | 'scale' | 'camera' | 'tape' | 'steps' | 'target' | 'summit' | 'shield' | 'scroll' | 'hourglass' | 'cap' | 'book' | 'temple' | 'sunrise' | 'moon' | 'gift' | 'cycle' | 'crown' | 'star'
/** 0 bronce · 1 plata · 2 oro · 3 platino */
export type Metal = 0 | 1 | 2 | 3

const GLYPH_BY_METRIC: Partial<Record<keyof Metrics, Glyph>> = {
  perfectTrainingWeeksStreak: 'flame', workouts: 'dumbbell', perfectWeeks: 'calendar', prs: 'trophy', rmGainPct: 'chart', bwRatio: 'balance', tons: 'kettlebell',
  weights: 'scale', photos: 'camera', perimeters: 'tape', stepDays: 'steps', weightChange: 'target', goalReached: 'summit', goalKeptDays: 'shield',
  reports: 'scroll', reportStreak: 'hourglass', modulesDone: 'cap', academyAll: 'book', daysAsClient: 'temple', earlyBird: 'sunrise', nightOwl: 'moon', holiday: 'gift', comeback: 'cycle',
}
const BADGE = new Map<string, { glyph: Glyph; metal: Metal }>()
{
  const fam = new Map<string, Def[]>()
  for (const l of L) fam.set(l.metric, [...(fam.get(l.metric) ?? []), l])
  for (const list of fam.values()) {
    const sorted = [...list].sort((a, b) => a.target - b.target)
    sorted.forEach((l, i) => {
      // Reparte los metales a lo largo de la familia: el primero bronce, el último platino.
      const n = sorted.length
      const metal = (l.cat === 'especial' || n === 1 ? 2 : n === 2 ? (i ? 3 : 1) : Math.round((i / (n - 1)) * 3)) as Metal
      BADGE.set(l.id, { glyph: GLYPH_BY_METRIC[l.metric] ?? 'star', metal })
    })
  }
  BADGE.set('meta-25', { glyph: 'crown', metal: 2 })
  BADGE.set('meta-50', { glyph: 'star', metal: 3 })
}
export const badgeOf = (id: string) => BADGE.get(id) ?? { glyph: 'star' as Glyph, metal: 2 as Metal }

export interface Progreso {
  logros: LogroState[]
  done: number
  xp: number
  rango: (typeof RANGOS)[number]
  next: (typeof RANGOS)[number] | null
  /** 0-1 dentro del rango actual. */
  pct: number
  metrics: Metrics
}

export function computeProgreso(d: LogrosData): Progreso {
  const m = computeMetrics(d)
  const base: LogroState[] = L.map((l) => { const value = Number(m[(l as Def).metric]) || 0; return { ...l, value, done: value >= l.target } })
  const n = base.filter((l) => l.done).length
  const meta: LogroState[] = META.map((l) => ({ ...l, value: n, done: n >= l.target }))
  const logros = [...base, ...meta]
  const done = logros.filter((l) => l.done).length
  // Rayos: solo resultados medibles (logros, récords y progreso del cuerpo), nada que se consiga con un clic.
  const xp = done * 50 + m.prs * 40 + m.halfKg * 30 + m.goodWeeks * 25 + m.cmGain * 30
  let ri = 0
  RANGOS.forEach((r, i) => { if (xp >= r.xp) ri = i })
  const rango = RANGOS[ri], next = RANGOS[ri + 1] ?? null
  const pct = next ? (xp - rango.xp) / (next.xp - rango.xp) : 1
  return { logros, done, xp, rango, next, pct, metrics: m }
}

export async function loadProgreso(p: Profile): Promise<Progreso> {
  return computeProgreso(await loadLogrosData(p))
}

// ---------- Lo ya celebrado (para animar sólo lo nuevo) ----------
// Se guarda en la cuenta del cliente (no se repite en otro móvil) y en el dispositivo.
interface Seen { logros: string[]; rango: string }
const LS = (uid: string) => `ethos.logros.v1.${uid}`

export async function getSeen(uid: string): Promise<Seen | null> {
  try { const v = localStorage.getItem(LS(uid)); if (v) return JSON.parse(v) as Seen } catch { /* nada */ }
  try {
    const { data } = await supabase.auth.getUser()
    const s = data.user?.user_metadata?.logros_seen as Seen | undefined
    return s && Array.isArray(s.logros) ? s : null
  } catch { return null }
}

// ---------- Modo demostración (cuentas de pruebas) ----------
// Muestra todo desbloqueado para enseñar la app; no toca los datos reales.
const DEMO = (uid: string) => `ethos.logros.demo.${uid}`
export function demoOn(uid: string): boolean { try { return localStorage.getItem(DEMO(uid)) === '1' } catch { return false } }
export function setDemo(uid: string, on: boolean) {
  try { if (on) localStorage.setItem(DEMO(uid), '1'); else localStorage.removeItem(DEMO(uid)) } catch { /* nada */ }
  window.dispatchEvent(new Event('ethos:zeus'))
}
export function applyDemo(p: Progreso): Progreso {
  const top = RANGOS[RANGOS.length - 1]
  return { ...p, logros: p.logros.map((l) => ({ ...l, done: true, value: Math.max(l.value, l.target) })), done: p.logros.length, xp: Math.max(p.xp, top.xp + 1240), rango: top, next: null, pct: 1 }
}

// ---------- Zeus elegido ----------
// Cada cliente puede vestir a Zeus con cualquier rango que ya haya desbloqueado.
const SKIN = (uid: string) => `ethos.zeus.skin.${uid}`
export function getSkin(uid: string): ZeusRango | null {
  try { const v = localStorage.getItem(SKIN(uid)); return (RANGOS.find((r) => r.id === v)?.id ?? null) } catch { return null }
}
export async function setSkin(uid: string, r: ZeusRango | null) {
  try { if (r) localStorage.setItem(SKIN(uid), r); else localStorage.removeItem(SKIN(uid)) } catch { /* nada */ }
  window.dispatchEvent(new Event('ethos:zeus'))
  try { await supabase.auth.updateUser({ data: { zeus_skin: r } }) } catch { /* se queda en el dispositivo */ }
}
/** Recupera el Zeus elegido desde la cuenta (otro móvil). */
export async function syncSkin(uid: string) {
  if (getSkin(uid)) return
  try {
    const { data } = await supabase.auth.getUser()
    const r = data.user?.user_metadata?.zeus_skin as string | undefined
    if (r && RANGOS.some((x) => x.id === r)) { localStorage.setItem(SKIN(uid), r); window.dispatchEvent(new Event('ethos:zeus')) }
  } catch { /* nada */ }
}

/** Rango alcanzado guardado en este dispositivo. */
export function rangoAlcanzado(uid: string): ZeusRango {
  if (demoOn(uid)) return RANGOS[RANGOS.length - 1].id
  try { const v = localStorage.getItem(LS(uid)); const r = v ? (JSON.parse(v) as Seen).rango : null; return (RANGOS.find((x) => x.id === r)?.id ?? 'mortal') } catch { return 'mortal' }
}
/** El Zeus que se muestra: el elegido (si ya está desbloqueado) o el del rango alcanzado. */
export function rangoLocal(uid: string): ZeusRango {
  const max = rangoAlcanzado(uid)
  const skin = getSkin(uid)
  const idx = (r: string) => RANGOS.findIndex((x) => x.id === r)
  return skin && idx(skin) <= idx(max) ? skin : max
}

export async function saveSeen(uid: string, s: Seen): Promise<void> {
  try { localStorage.setItem(LS(uid), JSON.stringify(s)) } catch { /* nada */ }
  window.dispatchEvent(new Event('ethos:zeus'))
  try { await supabase.auth.updateUser({ data: { logros_seen: s } }) } catch { /* se queda en el dispositivo */ }
}
