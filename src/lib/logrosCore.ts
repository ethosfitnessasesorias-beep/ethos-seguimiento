// Núcleo de logros y rayos SIN dependencias del navegador: lo usa la app y
// también el servidor (avisos al móvil, resumen semanal y clasificación).
import type { ZeusRango } from '../components/zeus/Zeus'

/** Lo mínimo de un perfil que hace falta para calcular. */
export interface LogrosProfile { id: string; start_date: string | null; created_at: string; target_weight: number | null; current_weight: number | null }

/** 1RM estimado (Epley). */
export function e1rm(weight: number, reps: number): number {
  if (reps <= 0 || weight <= 0) return 0
  if (reps === 1) return weight
  return Math.round(weight * (1 + reps / 30) * 10) / 10
}

type PageRes = PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>
async function fetchAll<T>(page: (from: number, to: number) => PageRes, max = 30000): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; from < max; from += 1000) {
    const { data, error } = await page(from, from + 999)
    if (error) throw new Error(error.message)
    const rows = (data ?? []) as T[]
    out.push(...rows)
    if (rows.length < 1000) break
  }
  return out
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Sb = any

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
  /** Regalo de fidelidad que se desbloquea con este logro. */
  gift?: 'welcome' | '6m' | '12m' | '18m' | '24m' | '30m' | '36m'
}

export interface LogroState extends Logro { value: number; done: boolean }

// Rangos y umbrales de RAYOS (diseño "Los 6 rangos de Zeus").
// Los rayos nunca se pierden: el rango solo sube.
export const RANGOS: { id: ZeusRango; name: string; xp: number; lema: string }[] = [
  { id: 'mortal', name: 'Mortal', xp: 0, lema: 'Tu punto de partida. Zeus te acompaña desde el primer día.' },
  { id: 'espartano', name: 'Espartano', xp: 300, lema: 'Casco y lanza espartanos. Ya entrenas con disciplina.' },
  { id: 'heroe', name: 'Héroe', xp: 1000, lema: 'Capa roja y rayos a su alrededor. Tu constancia se nota.' },
  { id: 'semidios', name: 'Semidiós', xp: 2500, lema: 'Rayos, hombros y brazos de mármol. Meses de constancia sin fallar.' },
  { id: 'titan', name: 'Titán', xp: 5000, lema: 'Musculatura y armadura de obsidiana y oro. Fuerza de otra era.' },
  { id: 'olimpico', name: 'Olímpico', xp: 9000, lema: 'Dios del Olimpo: corona de rayos, armadura dorada y aura.' },
]
/** Cómo se ganan rayos: solo con resultados medibles, no por marcar casillas. */
export const RAYOS_REGLAS: { pts: number; title: string; desc: string }[] = [
  { pts: 50, title: 'Logro', desc: 'Cada logro que consigues con tus datos.' },
  { pts: 20, title: 'Récord', desc: 'Cada PR real en tus series (cuentan hasta 3 por semana).' },
  { pts: 20, title: 'Semana cumplida', desc: 'Semana con el 80 % o más de tu plan hecho.' },
  { pts: 10, title: 'Reporte', desc: 'Cada reporte semanal enviado.' },
  { pts: 30, title: 'Medio kilo', desc: 'Cada 0,5 kg hacia tu objetivo de peso.' },
  { pts: 25, title: 'Semana a mejor', desc: 'Tu peso semanal mejora respecto a la anterior.' },
  { pts: 30, title: 'Centímetro', desc: 'Cada cm de cintura menos (o de brazo más, si ganas peso).' },
  { pts: 5, title: 'Perímetros', desc: 'Cada registro de perímetros.' },
  { pts: 2, title: 'Pesaje', desc: 'Cada día que te pesas.' },
]

// ---------- Datos ----------
export interface LogrosData {
  startISO: string
  targetWeight: number | null
  profileWeight: number | null
  /** complete = se hizo al menos el 80 % de las series pautadas (solo esas suman como entreno cumplido). */
  workouts: { id: string; log_date: string; started_at: string | null; finished_at: string; day_id?: string | null; complete?: boolean }[]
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

/** Umbral de entreno cumplido: fracción mínima de series pautadas hechas. */
export const MIN_SESSION_PCT = 0.8
export function sessionComplete(done: number, planned: number): boolean {
  return planned <= 0 || done / planned >= MIN_SESSION_PCT
}

export async function loadLogrosDataWith(supabase: Sb, p: LogrosProfile): Promise<LogrosData> {
  const id = p.id
  const safe = async <T,>(f: () => PromiseLike<{ data: T[] | null }>): Promise<T[]> => { try { return ((await f()).data ?? []) as T[] } catch { return [] } }
  const count = async (table: string): Promise<number> => {
    try { const { count: c } = await supabase.from(table).select('id', { count: 'exact', head: true }).eq('client_id', id); return c ?? 0 } catch { return 0 }
  }
  const [workouts, sets, events, weights, perims, photos, steps, reports, progress, lessons] = await Promise.all([
    safe<LogrosData['workouts'][number]>(() => supabase.from('workout_logs').select('id, log_date, started_at, finished_at, day_id').eq('client_id', id).not('finished_at', 'is', null).order('log_date')),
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
  // Entreno cumplido = al menos el 80 % de las series pautadas de ese día hechas.
  // (Si el día ya no existe o no tiene series pautadas, cuenta como cumplido.)
  const dayIds = Array.from(new Set(workouts.map((w) => w.day_id).filter(Boolean))) as string[]
  const planned = new Map<string, number>()
  for (let i = 0; i < dayIds.length; i += 100) {
    const items = await safe<{ id: string; day_id: string }>(() => supabase.from('routine_items').select('id, day_id').in('day_id', dayIds.slice(i, i + 100)))
    const dayOf = new Map(items.map((it) => [it.id, it.day_id]))
    const itemIds = items.map((it) => it.id)
    for (let k = 0; k < itemIds.length; k += 150) {
      const rs = await safe<{ item_id: string }>(() => supabase.from('routine_sets').select('item_id').in('item_id', itemIds.slice(k, k + 150)))
      for (const r of rs) { const d = dayOf.get(r.item_id); if (d) planned.set(d, (planned.get(d) ?? 0) + 1) }
    }
  }
  const doneBy = new Map<string, number>()
  for (const st of sets) doneBy.set(st.workout_log_id, (doneBy.get(st.workout_log_id) ?? 0) + 1)
  for (const w of workouts) { const pl = w.day_id ? planned.get(w.day_id) ?? 0 : 0; w.complete = sessionComplete(doneBy.get(w.id) ?? 0, pl) }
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
/** Meses completos desde la fecha de alta (igual que el calendario de regalos). */
const monthsSince = (startISO: string, todayIso: string) => {
  const [y, m, d] = startISO.slice(0, 10).split('-').map(Number)
  const [ty, tm, td] = todayIso.split('-').map(Number)
  let n = (ty - y) * 12 + (tm - m)
  if (td < d) n--
  return Math.max(0, n)
}
const nextMonday = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); const dt = new Date(y, m - 1, d + 7); return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}` }

/** Mejor racha de semanas seguidas que cumplen `ok`. Las semanas sin nada que hacer no cortan ni suman. */
function bestWeekStreak(weeks: Map<string, { total: number; done: number }>, ok: (w: { total: number; done: number }) => boolean, today: string): number {
  const keys = Array.from(weeks.keys()).sort()
  if (!keys.length) return 0
  const thisMonday = mondayOf(today)
  let best = 0, cur = 0
  for (let k = keys[0]; k <= thisMonday; k = nextMonday(k)) {
    const w = weeks.get(k)
    if (!w || w.total === 0) continue
    if (ok(w)) { cur++; best = Math.max(best, cur) } else if (k < thisMonday) cur = 0 // la semana en curso no rompe la racha
  }
  return best
}

export interface Metrics {
  prDates: string[] // fechas de cada récord
  halfKg: number // medios kilos hacia el objetivo
  goodWeeks: number // semanas en que el peso mejora respecto a la anterior
  planWeeks: number // semanas con el 80 % o más del plan hecho
  weighDays: number // días distintos con pesaje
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
  videos: number // tareas «Enviar vídeos al coach» hechas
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
  monthsAsClient: number
  earlyBird: number
  nightOwl: number
  holiday: number
  comeback: number
}

export function computeMetrics(d: LogrosData, today: string = todayISO()): Metrics {
  // --- agenda: semanas
  const trainW = new Map<string, { total: number; done: number }>()
  const allW = new Map<string, { total: number; done: number }>()
  for (const e of d.events) {
    if (e.event_date > today && !e.completed) continue // lo futuro aún no cuenta
    const k = mondayOf(e.event_date)
    const a = allW.get(k) ?? { total: 0, done: 0 }; a.total++; if (e.completed) a.done++; allW.set(k, a)
    if (e.type === 'entreno') { const t = trainW.get(k) ?? { total: 0, done: 0 }; t.total++; if (e.completed) t.done++; trainW.set(k, t) }
  }
  const perfectWeeks = Array.from(allW.values()).filter((w) => w.total > 0 && w.done === w.total).length
  const planWeeks = Array.from(allW.values()).filter((w) => w.total > 0 && w.done / w.total >= 0.8).length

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
  const prDates: string[] = []
  const topByEx = new Map<string, number>()
  for (const [ex, m] of perEx) {
    const ses = Array.from(m.entries()).map(([wid, v]) => ({ date: wDate.get(wid)!, ...v })).sort((a, b) => a.date.localeCompare(b.date))
    let best = 0
    ses.forEach((x, i) => { if (i > 0 && x.e > best + 0.01) { prs++; prDates.push(x.date) } best = Math.max(best, x.e) })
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
  // Solo los entrenos cumplidos (≥ 80 %) cuentan como entreno; los récords salen de todas las series reales.
  const full = d.workouts.filter((w) => w.complete !== false)
  const earlyBird = full.some((w) => { const h = hour(w.started_at); return h >= 4 && h < 7 }) ? 1 : 0
  const nightOwl = full.some((w) => hour(w.started_at) >= 22) ? 1 : 0
  const holiday = full.some((w) => /-(12-25|01-01)$/.test(w.log_date)) ? 1 : 0
  const dates = Array.from(new Set(full.map((w) => w.log_date))).sort()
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
    prDates, halfKg, goodWeeks, cmGain, planWeeks,
    weighDays: new Set(d.weights.map((w) => w.log_date)).size,
    perfectTrainingWeeksStreak: bestWeekStreak(trainW, (w) => w.done === w.total, today),
    workouts: Math.max(full.length, doneEntrenos),
    perfectWeeks,
    prs,
    rmGainPct: Math.floor(rmGain),
    bwRatio: Math.floor(bwRatio * 100) / 100,
    tons: Math.floor(kg / 1000),
    weights: d.weights.length,
    photos: d.photos,
    videos: d.events.filter((e) => e.type === 'video' && e.completed && e.event_date <= today).length,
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
    monthsAsClient: monthsSince(d.startISO, today),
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
  [10, 'Calentando motores', '10 entrenos completados (al 80 % o más)'],
  [25, 'Ya es costumbre', '25 entrenos completados (al 80 % o más)'],
  [50, 'Medio centenar', '50 entrenos completados (al 80 % o más)'],
  [100, 'Centurión', '100 entrenos completados (al 80 % o más)'],
  [250, 'Veterano', '250 entrenos completados (al 80 % o más)'],
  [500, 'Inmortal', '500 entrenos completados (al 80 % o más)'],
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
tiers('seguimiento', 'videos', '🎥', [
  [1, 'Primera toma', 'Tu primer envío de vídeos de técnica'],
  [5, 'Técnica a examen', '5 envíos de vídeos al coach'],
  [15, 'Ojo de entrenador', '15 envíos de vídeos al coach'],
  [30, 'Filmoteca', '30 envíos de vídeos al coach'],
], 'envíos')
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

// Fidelidad: los regalos van dentro de estos logros (mismo calendario que los regalos).
L.push(
  { id: 'fid-0', cat: 'fidelidad', metric: 'monthsAsClient', icon: '🎁', target: 0, title: 'Bienvenido al Olimpo', desc: 'Empiezas en Ethos. Incluye tu regalo de bienvenida.', gift: 'welcome', unit: 'meses' },
  { id: 'fid-1', cat: 'fidelidad', metric: 'monthsAsClient', icon: '🏛️', target: 1, title: 'Un mes en Ethos', desc: '1 mes entrenando con nosotros', unit: 'meses' },
  { id: 'fid-3', cat: 'fidelidad', metric: 'monthsAsClient', icon: '🏛️', target: 3, title: 'Tres meses', desc: '3 meses entrenando con nosotros', unit: 'meses' },
  { id: 'fid-6', cat: 'fidelidad', metric: 'monthsAsClient', icon: '🎁', target: 6, title: 'Medio año', desc: '6 meses con nosotros. Incluye un regalo.', gift: '6m', unit: 'meses' },
  { id: 'fid-12', cat: 'fidelidad', metric: 'monthsAsClient', icon: '🎁', target: 12, title: 'Un año', desc: '1 año con nosotros. Incluye un regalo.', gift: '12m', unit: 'meses' },
  { id: 'fid-18', cat: 'fidelidad', metric: 'monthsAsClient', icon: '🎁', target: 18, title: 'Año y medio', desc: '1,5 años con nosotros. Incluye un regalo.', gift: '18m', unit: 'meses' },
  { id: 'fid-24', cat: 'fidelidad', metric: 'monthsAsClient', icon: '🎁', target: 24, title: 'Dos años', desc: '2 años con nosotros. Incluye un regalo.', gift: '24m', unit: 'meses' },
  { id: 'fid-30', cat: 'fidelidad', metric: 'monthsAsClient', icon: '🎁', target: 30, title: 'Dos años y medio', desc: '2,5 años con nosotros. Incluye un regalo.', gift: '30m', unit: 'meses' },
  { id: 'fid-36', cat: 'fidelidad', metric: 'monthsAsClient', icon: '🎁', target: 36, title: 'Tres años', desc: '3 años con nosotros. Incluye un regalo.', gift: '36m', unit: 'meses' },
)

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
export type Glyph = 'flame' | 'dumbbell' | 'calendar' | 'trophy' | 'chart' | 'balance' | 'kettlebell' | 'scale' | 'camera' | 'video' | 'tape' | 'steps' | 'target' | 'summit' | 'shield' | 'scroll' | 'hourglass' | 'cap' | 'book' | 'temple' | 'sunrise' | 'moon' | 'gift' | 'cycle' | 'crown' | 'star'
/** 0 bronce · 1 plata · 2 oro · 3 platino */
export type Metal = 0 | 1 | 2 | 3

const GLYPH_BY_METRIC: Partial<Record<keyof Metrics, Glyph>> = {
  perfectTrainingWeeksStreak: 'flame', workouts: 'dumbbell', perfectWeeks: 'calendar', prs: 'trophy', rmGainPct: 'chart', bwRatio: 'balance', tons: 'kettlebell',
  weights: 'scale', photos: 'camera', videos: 'video', perimeters: 'tape', stepDays: 'steps', weightChange: 'target', goalReached: 'summit', goalKeptDays: 'shield',
  reports: 'scroll', reportStreak: 'hourglass', modulesDone: 'cap', academyAll: 'book', daysAsClient: 'temple', monthsAsClient: 'temple', earlyBird: 'sunrise', nightOwl: 'moon', holiday: 'gift', comeback: 'cycle',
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
      BADGE.set(l.id, { glyph: l.gift ? 'gift' : GLYPH_BY_METRIC[l.metric] ?? 'star', metal })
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

// ---------- Rayos ----------
// Desde el 25-12-2026 los récords valen +20 y cuentan como mucho 3 por semana
// (antes +40 sin límite), para que llegar a Olímpico cumpliendo al 100 % lleve
// alrededor de un año. Lo ganado antes de esa fecha se conserva tal cual: nadie
// pierde rayos ni baja de rango.
export const RAYOS_V2_DESDE = '2026-12-25'
const MAX_PR_SEMANA = 3

function lunesDe(iso: string): string { const [y, mo, dd] = iso.split('-').map(Number); const dt = new Date(Date.UTC(y, mo - 1, dd)); dt.setUTCDate(dt.getUTCDate() - ((dt.getUTCDay() + 6) % 7)); return dt.toISOString().slice(0, 10) }
/** Récords que suman rayos con la regla nueva: como mucho 3 por semana. */
function prsConTope(dates: string[]): number {
  const porSemana = new Map<string, number>()
  for (const d of dates) { const k = lunesDe(d); porSemana.set(k, (porSemana.get(k) ?? 0) + 1) }
  let n = 0
  porSemana.forEach((v) => { n += Math.min(MAX_PR_SEMANA, v) })
  return n
}
function xpDe(m: Metrics, done: number, nueva: boolean): number {
  // Rayos: cumplir el plan, registrar métricas y progresar (logros, récords, peso, medidas). No cuenta quién levanta más.
  const pr = nueva ? prsConTope(m.prDates) * 20 : m.prs * 40
  return done * 50 + pr + m.planWeeks * 20 + m.reports * 10 + m.halfKg * 30 + m.goodWeeks * 25 + m.cmGain * 30 + m.perimeters * 5 + m.weighDays * 2
}
function baseProgreso(d: LogrosData, today?: string) {
  const m = computeMetrics(d, today)
  const base: LogroState[] = L.map((l) => { const value = Number(m[(l as Def).metric]) || 0; return { ...l, value, done: value >= l.target } })
  const n = base.filter((l) => l.done).length
  const meta: LogroState[] = META.map((l) => ({ ...l, value: n, done: n >= l.target }))
  const logros = [...base, ...meta]
  return { m, logros, done: logros.filter((l) => l.done).length }
}

export function computeProgreso(d: LogrosData, today?: string): Progreso {
  const { m, logros, done } = baseProgreso(d, today)
  const hoy = today ?? new Date().toISOString().slice(0, 10)
  let xp = xpDe(m, done, true)
  const hayAntes = d.workouts.some((w) => w.log_date < RAYOS_V2_DESDE) || d.weights.some((w) => w.log_date < RAYOS_V2_DESDE) || d.events.some((e) => e.event_date < RAYOS_V2_DESDE)
  if (hayAntes) {
    // Lo de antes del cambio, con la regla de antes; lo de después, con la nueva.
    const corte = hoy < RAYOS_V2_DESDE ? null : RAYOS_V2_DESDE
    if (!corte) xp = xpDe(m, done, false)
    else {
      const a = baseProgreso(datosHasta(d, corte), isoAdd(corte, -1))
      xp = xpDe(a.m, a.done, false) + Math.max(0, xp - xpDe(a.m, a.done, true))
    }
  }
  let ri = 0
  RANGOS.forEach((r, i) => { if (xp >= r.xp) ri = i })
  const rango = RANGOS[ri], next = RANGOS[ri + 1] ?? null
  const pct = next ? (xp - rango.xp) / (next.xp - rango.xp) : 1
  return { logros, done, xp, rango, next, pct, metrics: m }
}


// ---------- Rayos hasta una fecha (para la clasificación del mes) ----------
export function datosHasta(d: LogrosData, cutISO: string): LogrosData {
  const ws = d.workouts.filter((w) => w.log_date < cutISO)
  const ids = new Set(ws.map((w) => w.id))
  return {
    ...d,
    workouts: ws,
    sets: d.sets.filter((s) => ids.has(s.workout_log_id)),
    events: d.events.filter((e) => e.event_date < cutISO),
    weights: d.weights.filter((w) => w.log_date < cutISO),
    perimSeries: d.perimSeries.filter((p) => p.log_date < cutISO),
    perimeters: d.perimSeries.filter((p) => p.log_date < cutISO).length,
    steps: d.steps.filter((s) => s.log_date < cutISO),
    reports: d.reports.filter((r) => r.slice(0, 10) < cutISO),
  }
}
/** Rayos ganados desde `fromISO` (incluido) hasta hoy. */
export function rayosDesde(d: LogrosData, fromISO: string, today: string): number {
  const ahora = computeProgreso(d, today).xp
  const antes = computeProgreso(datosHasta(d, fromISO), isoAdd(fromISO, -1)).xp
  return Math.max(0, ahora - antes)
}
const isoAdd = (iso: string, n: number) => { const [y, m, dd] = iso.split('-').map(Number); const dt = new Date(Date.UTC(y, m - 1, dd + n)); return dt.toISOString().slice(0, 10) }

// ---------- Resumen de la semana ----------
export interface ResumenSemana {
  monday: string
  pesoCambio: number | null // kg respecto a la semana anterior (último registro de cada una)
  pesoBueno: boolean | null // en la dirección del objetivo
  records: number
  hechas: number
  total: number
  pct: number
  rayos: number
  texto: string // comentario de Zeus
}
export function resumenSemana(d: LogrosData, today: string = todayISO()): ResumenSemana {
  const monday = mondayOf(today)
  const prevMonday = isoAdd(monday, -7)
  const lastIn = (from: string, to: string) => { const w = d.weights.filter((x) => x.log_date >= from && x.log_date <= to); return w.length ? w[w.length - 1].weight : null }
  const esta = lastIn(monday, today)
  const antes = lastIn(prevMonday, isoAdd(monday, -1)) ?? (d.weights.filter((x) => x.log_date < monday).slice(-1)[0]?.weight ?? null)
  const pesoCambio = esta != null && antes != null ? Math.round((esta - antes) * 10) / 10 : null
  const lose = d.weights.length && d.targetWeight != null ? d.targetWeight < d.weights[0].weight : true
  const pesoBueno = pesoCambio == null ? null : Math.abs(pesoCambio) < 0.1 ? null : lose ? pesoCambio < 0 : pesoCambio > 0
  const m = computeMetrics(d, today)
  const records = m.prDates.filter((x) => x >= monday && x <= today).length
  const ev = d.events.filter((e) => e.event_date >= monday && e.event_date <= today)
  const hechas = ev.filter((e) => e.completed).length
  const total = ev.length
  const pct = total ? Math.round((hechas / total) * 100) : 0
  const rayos = rayosDesde(d, monday, today)
  const n1 = (v: number) => (Math.round(Math.abs(v) * 10) / 10).toString().replace('.', ',')
  const partes: string[] = []
  if (pesoBueno === true) partes.push(`${lose ? 'Has bajado' : 'Has subido'} ${n1(pesoCambio!)} kg: vas en la buena dirección.`)
  else if (pesoBueno === false) partes.push('El peso no ha ido a favor esta semana: es solo una medida, la próxima irá mejor.')
  else if (pesoCambio != null) partes.push('Peso estable esta semana.')
  else partes.push('Esta semana no te has pesado: no te olvides la próxima.')
  if (records) partes.push(`${records} ${records === 1 ? 'récord nuevo' : 'récords nuevos'}. ¡Eso es fuerza de dios!`)
  if (total) partes.push(pct >= 90 ? `Has cumplido el ${pct} % del plan. Semana de 10.` : pct >= 60 ? `Has cumplido el ${pct} % del plan. Bien, pero se puede más.` : `Solo el ${pct} % del plan. La semana que viene, sin excusas.`)
  return { monday, pesoCambio, pesoBueno, records, hechas, total, pct, rayos, texto: partes.join(' ') }
}
