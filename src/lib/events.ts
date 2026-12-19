import { supabase } from './supabase'

// ---- Tipos de evento ----
export type EventType =
  | 'entreno' | 'cardio' | 'habito'
  | 'peso' | 'perimetros' | 'fotos' | 'pasos'
  | 'nutricion' | 'reporte' | 'cambio' | 'encuesta'
  | 'video' | 'comida'
  | 'llamada' | 'revision'
export type MetricAction = 'weight' | 'perim' | 'photo' | 'steps'
export type FormLink = 'reporte' | 'cambio' | 'encuesta' | 'nutricion'

export interface EventTypeConfig {
  label: string
  color: string
  /** Si el evento enlaza a un formulario, su tipo. */
  form: FormLink | null
  /** Si el evento lleva a registrar una métrica. */
  metric?: MetricAction
  /** Si el evento abre WhatsApp del coach con un mensaje. */
  wa?: string
}

export const EVENT_TYPES: Record<EventType, EventTypeConfig> = {
  entreno: { label: 'Entrenamiento', color: '#db1809', form: null },
  cardio: { label: 'Objetivo cardio', color: '#f5a623', form: null },
  habito: { label: 'Hábito', color: '#4ade80', form: null },
  peso: { label: 'Registrar peso', color: '#60a5fa', form: null, metric: 'weight' },
  perimetros: { label: 'Registrar perímetros', color: '#f472b6', form: null, metric: 'perim' },
  fotos: { label: 'Registrar fotos', color: '#facc15', form: null, metric: 'photo' },
  pasos: { label: 'Registrar pasos', color: '#38bdf8', form: null, metric: 'steps' },
  nutricion: { label: 'Registro nutricional', color: '#34d399', form: 'nutricion' },
  reporte: { label: 'Rellenar reporte', color: '#2dd4bf', form: 'reporte' },
  cambio: { label: 'Cambio de planificación', color: '#a78bfa', form: 'cambio' },
  encuesta: { label: 'Encuesta de satisfacción', color: '#22d3ee', form: 'encuesta' },
  video: { label: 'Enviar vídeos al coach', color: '#fb923c', form: null, wa: 'Hola, estos son mis vídeos de esta semana:' },
  comida: { label: 'Enviar foto de comida', color: '#e879f9', form: null, wa: 'Hola, esta es una de mis comidas de hoy:' },
  llamada: { label: 'Llamada con el coach', color: '#818cf8', form: null },
  revision: { label: 'Revisión / entreno personal', color: '#f87171', form: null },
}

export const EVENT_ORDER: EventType[] = [
  'entreno', 'cardio', 'habito',
  'peso', 'perimetros', 'fotos', 'pasos',
  'nutricion', 'reporte', 'cambio', 'encuesta',
  'video', 'comida',
  'llamada', 'revision',
]

// Patrón predefinido del estudio inicial de un cliente nuevo: peso los 7 días,
// perímetros y fotos el lunes, registro nutricional el martes, pasos y vídeos
// el domingo. Disponible siempre como plantilla al programar la semana.
export const ESTUDIO_INICIAL_PATTERN: WeekPattern = {
  0: [{ type: 'peso' }, { type: 'perimetros' }, { type: 'fotos' }],
  1: [{ type: 'peso' }, { type: 'nutricion' }],
  2: [{ type: 'peso' }],
  3: [{ type: 'peso' }],
  4: [{ type: 'peso' }],
  5: [{ type: 'peso' }],
  6: [{ type: 'peso' }, { type: 'pasos' }, { type: 'video' }],
}

export interface CalEvent {
  id: string
  client_id: string
  event_date: string // YYYY-MM-DD
  type: EventType
  time: string | null
  detail: string | null
  title: string | null
  program_id: string | null
  program_name: string | null
  completed: boolean
  note: string | null
  created_at: string
}

export function todayStr(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Día de la semana (0=Lunes … 6=Domingo) de una fecha ISO. */
export function weekdayOfISO(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number)
  return (new Date(y, m - 1, d).getDay() + 6) % 7
}

/** Lunes de la semana actual. */
export function mondayOfTodayISO(): string {
  const t = todayStr()
  return isoAddDays(t, -weekdayOfISO(t))
}

/** Marca un evento como hecho / no hecho y recalcula la adherencia. */
export async function setEventCompleted(eventId: string, clientId: string, completed: boolean) {
  const { error } = await supabase.from('events').update({ completed }).eq('id', eventId)
  if (error) throw error
  await recomputeAdherence(clientId)
}

export async function setEventNote(eventId: string, note: string) {
  const { error } = await supabase.from('events').update({ note: note || null }).eq('id', eventId)
  if (error) throw error
}

export interface AdherenceStats {
  weekCompleted: number
  weekTotal: number
  weekPct: number
  planCompleted: number
  planTotal: number
  planPct: number
}

/**
 * Qué tareas cuentan para el cumplimiento del plan: las que ya tocaban (fecha
 * anterior a hoy) y las que ya están hechas (también las de hoy o adelantadas).
 * Las futuras y las de hoy aún pendientes NO cuentan: si no, una agenda con
 * tareas repetidas todo el año hundía el porcentaje aunque estuviera todo hecho.
 */
export function planAdherence(events: { completed: boolean; event_date: string }[], today: string): { completed: number; total: number; pct: number } {
  const due = events.filter((e) => e.completed || e.event_date < today)
  const done = due.filter((e) => e.completed).length
  return { completed: done, total: due.length, pct: due.length ? Math.round((done / due.length) * 100) : 0 }
}

/** Cumplimiento de la semana actual (progreso de la semana) y del plan hasta hoy. */
export async function getAdherenceStats(clientId: string): Promise<AdherenceStats> {
  const { data } = await supabase.from('events').select('completed, event_date').eq('client_id', clientId)
  const all = data ?? []
  const monday = mondayOfTodayISO()
  const sunday = isoAddDays(monday, 6)
  const week = all.filter((e) => e.event_date >= monday && e.event_date <= sunday)
  const pct = (c: number, t: number) => (t === 0 ? 0 : Math.round((c / t) * 100))
  const wc = week.filter((e) => e.completed).length
  const plan = planAdherence(all, todayStr())
  return {
    weekCompleted: wc,
    weekTotal: week.length,
    weekPct: pct(wc, week.length),
    planCompleted: plan.completed,
    planTotal: plan.total,
    planPct: plan.pct,
  }
}

/** Recalcula y guarda en el perfil el % total del plan. */
export async function recomputeAdherence(clientId: string): Promise<number> {
  const stats = await getAdherenceStats(clientId)
  await supabase.from('profiles').update({ adherence: stats.planPct }).eq('id', clientId)
  return stats.planPct
}

// ---- Utilidades de fecha (seguras, sin dependencias) ----
export function isoAddDays(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  dt.setDate(dt.getDate() + n)
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
}

// ---- CRUD de eventos ----
export async function listEvents(clientId: string, fromISO: string, toISO: string): Promise<CalEvent[]> {
  const { data, error } = await supabase
    .from('events')
    .select('*')
    .eq('client_id', clientId)
    .gte('event_date', fromISO)
    .lte('event_date', toISO)
    .order('event_date', { ascending: true })
  if (error) throw error
  return (data ?? []) as CalEvent[]
}

/**
 * Formularios "pendientes" del cliente: eventos de agenda enlazados a un
 * formulario (reporte, cambio, encuesta, nutrición) cuya fecha ya ha llegado
 * y que aún no están hechos. El cliente solo puede rellenar estos.
 */
export async function listDueFormEvents(clientId: string): Promise<CalEvent[]> {
  const today = todayStr()
  const formTypes = (Object.keys(EVENT_TYPES) as EventType[]).filter((t) => EVENT_TYPES[t].form)
  const { data, error } = await supabase
    .from('events')
    .select('*')
    .eq('client_id', clientId)
    .lte('event_date', today)
    .eq('completed', false)
    .in('type', formTypes)
    .order('event_date', { ascending: true })
  if (error) throw error
  return (data ?? []) as CalEvent[]
}

export async function addEvent(
  clientId: string,
  e: { event_date: string; type: EventType; title?: string; time?: string; detail?: string },
) {
  const { error } = await supabase.from('events').insert({
    client_id: clientId,
    event_date: e.event_date,
    type: e.type,
    title: e.title || null,
    time: e.time || null,
    detail: e.detail || null,
  })
  if (error) throw error
}

/** Crea varios eventos puntuales del mismo día en UNA sola llamada (rápido). */
export async function addEventsBatch(
  clientId: string,
  eventDate: string,
  entries: { type: EventType; title?: string; time?: string }[],
) {
  if (entries.length === 0) return
  const rows = entries.map((e) => ({
    client_id: clientId,
    event_date: eventDate,
    type: e.type,
    title: e.title || null,
    time: e.time || null,
    detail: null,
  }))
  const { error } = await supabase.from('events').insert(rows)
  if (error) throw error
}

export async function deleteEvent(id: string) {
  const { error } = await supabase.from('events').delete().eq('id', id)
  if (error) throw error
}

// ---- Hábitos del cliente (solo tipo 'habito') ----
/** Crea un hábito en una o varias fechas (para repetirlo). */
export async function addHabitOccurrences(
  clientId: string,
  dates: string[],
  h: { title?: string; time?: string; detail?: string },
) {
  const rows = dates.map((d) => ({
    client_id: clientId,
    event_date: d,
    type: 'habito' as EventType,
    title: h.title || null,
    time: h.time || null,
    detail: h.detail || null,
  }))
  if (rows.length === 0) return 0
  const { error } = await supabase.from('events').insert(rows)
  if (error) throw error
  return rows.length
}

// ---- Programas semanales ----
// pattern: para cada día (0=Lunes … 6=Domingo) una lista de eventos.
// Cada entrada puede tener su propia frecuencia (everyWeeks: 1 = todas las
// semanas, 2 = semanas alternas…) y su hora opcional.
export type WeekPattern = Record<number, { type: EventType; title?: string; time?: string; everyWeeks?: number }[]>

export interface ProgramTemplate {
  id: string
  trainer_id: string
  name: string
  pattern: WeekPattern
  created_at: string
}

interface ProgramRow {
  client_id: string
  event_date: string
  type: EventType
  time: string | null
  title: string | null
  program_id: string
  program_name: string
}

/** Genera eventos aplicando un patrón semanal desde una fecha, N semanas, cada `intervalWeeks`. */
export async function generateProgram(
  clientId: string,
  pattern: WeekPattern,
  startMondayISO: string,
  weeks: number,
  programName: string,
  intervalWeeks = 1,
) {
  const programId = crypto.randomUUID()
  const rows: ProgramRow[] = []
  const step = Math.max(1, intervalWeeks)
  for (let w = 0; w < weeks; w += step) {
    for (let day = 0; day <= 6; day++) {
      const entries = pattern[day] || []
      if (entries.length === 0) continue
      const date = isoAddDays(startMondayISO, w * 7 + day)
      for (const e of entries) {
        // Frecuencia propia de cada tarea: solo se incluye en sus semanas.
        const every = Math.max(1, e.everyWeeks ?? 1)
        if (w % every !== 0) continue
        rows.push({
          client_id: clientId,
          event_date: date,
          type: e.type,
          time: e.time || null,
          title: e.title || null,
          program_id: programId,
          program_name: programName,
        })
      }
    }
  }
  if (rows.length === 0) return 0
  const { error } = await supabase.from('events').insert(rows)
  if (error) throw error
  return rows.length
}

/** Elimina todos los eventos de un programa. */
export async function deleteProgram(programId: string) {
  const { error } = await supabase.from('events').delete().eq('program_id', programId)
  if (error) throw error
}

export async function listTemplates(): Promise<ProgramTemplate[]> {
  const { data, error } = await supabase.from('program_templates').select('*').order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as ProgramTemplate[]
}

export async function saveTemplate(name: string, pattern: WeekPattern) {
  const { data: userData } = await supabase.auth.getUser()
  const trainerId = userData.user?.id
  const { error } = await supabase.from('program_templates').insert({ trainer_id: trainerId, name, pattern })
  if (error) throw error
}

export async function updateTemplate(id: string, name: string, pattern: WeekPattern) {
  const { error } = await supabase.from('program_templates').update({ name, pattern }).eq('id', id)
  if (error) throw error
}

export async function deleteTemplate(id: string) {
  const { error } = await supabase.from('program_templates').delete().eq('id', id)
  if (error) throw error
}
