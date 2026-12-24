import { cargaEfectiva, pesoEnFecha, perfilEjercicio } from './perfilEjercicio'
import { activeMs, closeActive } from './activeTime'
import { supabase } from './supabase'
import { setEventCompleted } from './events'
import { isoAddDays, weekdayOfISO, todayStr } from './events'
import { GROUP_TECHNIQUES, type ParsedRoutine, type SetDetail, type SetKind, type Technique } from './routineContract'
import type { Exercise } from './exercises'

// ============================================================
//  Rutinas: lo pautado (routines → days → items → sets)
//  y lo registrado (workout_logs → set_logs)
// ============================================================

export type RoutineStatus = 'draft' | 'active' | 'archived'

export interface Routine {
  id: string
  client_id: string | null
  trainer_id: string | null
  name: string
  status: RoutineStatus
  weeks: number | null
  starts_on: string | null
  notes: string | null
  contract_version: string | null
  created_at: string
}

export interface RoutineDay {
  id: string
  routine_id: string
  position: number
  name: string
  weekday: number | null
  notes: string | null
}

export interface RoutineItem {
  id: string
  day_id: string
  exercise_id: string | null
  raw_name: string
  position: number
  technique: Technique
  group_id: string | null
  group_position: number | null
  notes: string | null
}

export interface RoutineSet {
  id: string
  item_id: string
  position: number
  kind: SetKind
  counts_for_progress: boolean
  reps: number | null
  reps_min: number | null
  reps_max: number | null
  target_weight: number | null
  rir: number | null
  rpe: number | null
  tempo: string | null
  rest_s: number | null
  duration_s: number | null
  detail: SetDetail
  notes: string | null
}

export interface FullItem extends RoutineItem {
  exercise: Exercise | null
  sets: RoutineSet[]
}
export interface FullDay extends RoutineDay {
  items: FullItem[]
}
export interface FullRoutine extends Routine {
  days: FullDay[]
}

// ---- Lectura ----
export async function listRoutines(clientId: string): Promise<Routine[]> {
  const { data, error } = await supabase
    .from('routines')
    .select('*')
    .eq('client_id', clientId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as Routine[]
}

export async function getActiveRoutine(clientId: string): Promise<FullRoutine | null> {
  const { data, error } = await supabase
    .from('routines')
    .select('id')
    .eq('client_id', clientId)
    .eq('status', 'active')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) throw error
  if (!data) return null
  return getRoutine(data.id as string)
}

export async function getRoutine(id: string): Promise<FullRoutine> {
  const [{ data: r, error: e1 }, { data: days, error: e2 }] = await Promise.all([
    supabase.from('routines').select('*').eq('id', id).single(),
    supabase.from('routine_days').select('*').eq('routine_id', id).order('position'),
  ])
  if (e1) throw e1
  if (e2) throw e2
  const dayIds = (days ?? []).map((d) => d.id as string)
  const { data: items, error: e3 } = dayIds.length
    ? await supabase.from('routine_items').select('*').in('day_id', dayIds).order('position')
    : { data: [], error: null }
  if (e3) throw e3
  const itemIds = (items ?? []).map((i) => i.id as string)
  const exIds = Array.from(new Set((items ?? []).map((i) => i.exercise_id as string | null).filter(Boolean))) as string[]
  const [{ data: sets, error: e4 }, { data: exs, error: e5 }] = await Promise.all([
    itemIds.length ? supabase.from('routine_sets').select('*').in('item_id', itemIds).order('position') : Promise.resolve({ data: [], error: null }),
    exIds.length ? supabase.from('exercises').select('*').in('id', exIds) : Promise.resolve({ data: [], error: null }),
  ])
  if (e4) throw e4
  if (e5) throw e5
  const exById = new Map((exs ?? []).map((e) => [e.id as string, e as Exercise]))
  const setsByItem = new Map<string, RoutineSet[]>()
  for (const s of (sets ?? []) as RoutineSet[]) {
    if (!setsByItem.has(s.item_id)) setsByItem.set(s.item_id, [])
    setsByItem.get(s.item_id)!.push(s)
  }
  const itemsByDay = new Map<string, FullItem[]>()
  for (const it of (items ?? []) as RoutineItem[]) {
    if (!itemsByDay.has(it.day_id)) itemsByDay.set(it.day_id, [])
    itemsByDay.get(it.day_id)!.push({ ...it, exercise: it.exercise_id ? exById.get(it.exercise_id) ?? null : null, sets: setsByItem.get(it.id) ?? [] })
  }
  return {
    ...(r as Routine),
    days: ((days ?? []) as RoutineDay[]).map((d) => ({ ...d, items: itemsByDay.get(d.id) ?? [] })),
  }
}

export async function setRoutineStatus(id: string, status: RoutineStatus): Promise<void> {
  const { error } = await supabase.from('routines').update({ status }).eq('id', id)
  if (error) throw error
}

export async function deleteRoutine(id: string): Promise<void> {
  // Los eventos de agenda generados llevan program_id = id de la rutina.
  await supabase.from('events').delete().eq('program_id', id).eq('completed', false)
  const { error } = await supabase.from('routines').delete().eq('id', id)
  if (error) throw error
}

/**
 * Archiva las rutinas activas de un cliente (menos `exceptId`) y quita de su
 * agenda los entrenos FUTUROS sin hacer de esas rutinas, para que no se le
 * dupliquen con los de la nueva. No se borra nada de lo ya entrenado: las
 * sesiones y series registradas se conservan para las gráficas y los récords.
 */
export async function archiveActiveRoutines(clientId: string, exceptId?: string | null): Promise<void> {
  let q = supabase.from('routines').select('id').eq('client_id', clientId).eq('status', 'active')
  if (exceptId) q = q.neq('id', exceptId)
  const { data, error } = await q
  if (error) throw error
  const ids = (data ?? []).map((x) => x.id as string)
  if (ids.length === 0) return
  const { error: e2 } = await supabase.from('routines').update({ status: 'archived' }).in('id', ids)
  if (e2) throw e2
  await supabase.from('events').delete().in('program_id', ids).eq('completed', false).gte('event_date', todayStr())
}

/** Lee todas las filas de una consulta, de 1000 en 1000 (tope de Supabase por petición). */
export async function fetchAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>,
  max = 30000,
): Promise<T[]> {
  const PAGE = 1000
  const out: T[] = []
  for (let from = 0; from < max; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1)
    if (error) throw new Error(error.message)
    const rows = (data ?? []) as T[]
    out.push(...rows)
    if (rows.length < PAGE) break
  }
  return out
}

// ---- Importación desde el contrato ----
export interface ImportOptions {
  clientId: string
  /** Ejercicio elegido para cada item, por clave "día.índice". null = sin asignar. */
  exerciseIds: Map<string, string | null>
  startsOn: string | null
  weeks: number | null
  addToAgenda: boolean
  /** Si ya había una rutina activa, se archiva. */
  archivePrevious: boolean
}

export function itemKey(dayIdx: number, itemIdx: number): string {
  return `${dayIdx}.${itemIdx}`
}

/**
 * Guarda una rutina ya revisada. Devuelve el id. Si addToAgenda, crea un
 * evento 'entreno' por cada día de la semana durante `weeks` semanas, con
 * program_id = id de la rutina para poder borrarlos de golpe.
 */
export async function importRoutine(parsed: ParsedRoutine, opts: ImportOptions): Promise<string> {
  const { data: u } = await supabase.auth.getUser()
  // Se crea como BORRADOR (el cliente no la ve) y sólo al final, cuando está
  // completa, se archiva la anterior y se activa ésta. Si algo falla a medias
  // se borra el borrador y la rutina anterior sigue intacta y activa.
  const { data: r, error } = await supabase
    .from('routines')
    .insert({
      client_id: opts.clientId,
      trainer_id: u.user?.id ?? null,
      name: parsed.name,
      status: 'draft',
      weeks: opts.weeks,
      starts_on: opts.startsOn || null,
      notes: parsed.notes,
      contract_version: parsed.version,
      source_json: parsed,
    })
    .select('id')
    .single()
  if (error) throw error
  const routineId = r.id as string

  const int = (v: number | null): number | null => (v == null ? null : Math.round(v))
  try {
    const dayRows = parsed.days.map((d, i) => ({ routine_id: routineId, position: i, name: d.name, weekday: d.weekday, notes: d.notes }))
    const { data: days, error: e2 } = await supabase.from('routine_days').insert(dayRows).select('id, position')
    if (e2) throw e2
    const dayIdByPos = new Map((days ?? []).map((d) => [d.position as number, d.id as string]))

    // Items: los grupos de superserie comparten un uuid por día.
    const itemRows: Record<string, unknown>[] = []
    parsed.days.forEach((d, di) => {
      const groupIds = new Map<string, string>()
      const groupCount = new Map<string, number>()
      d.items.forEach((it, ii) => {
        let groupId: string | null = null
        let groupPos: number | null = null
        if (it.group_key) {
          if (!groupIds.has(it.group_key)) groupIds.set(it.group_key, crypto.randomUUID())
          groupId = groupIds.get(it.group_key)!
          groupPos = groupCount.get(it.group_key) ?? 0
          groupCount.set(it.group_key, groupPos + 1)
        }
        itemRows.push({
          day_id: dayIdByPos.get(di),
          exercise_id: opts.exerciseIds.get(itemKey(di, ii)) ?? null,
          raw_name: it.raw_name,
          position: ii,
          technique: it.technique,
          group_id: groupId,
          group_position: groupPos,
          notes: it.notes,
          _k: itemKey(di, ii),
        })
      })
    })
    const keys = itemRows.map((x) => x._k as string)
    for (const x of itemRows) delete x._k
    const { data: items, error: e3 } = await supabase.from('routine_items').insert(itemRows).select('id, day_id, position')
    if (e3) throw e3
    // Emparejar por (day_id, position) → clave.
    const dayPosById = new Map(Array.from(dayIdByPos.entries()).map(([pos, id]) => [id, pos]))
    const itemIdByKey = new Map<string, string>()
    for (const it of items ?? []) {
      const di = dayPosById.get(it.day_id as string)!
      itemIdByKey.set(itemKey(di, it.position as number), it.id as string)
    }
    void keys

    const setRows: Record<string, unknown>[] = []
    parsed.days.forEach((d, di) => {
      d.items.forEach((it, ii) => {
        const itemId = itemIdByKey.get(itemKey(di, ii))
        it.sets.forEach((s, si) => {
          setRows.push({
            item_id: itemId, position: si, kind: s.kind, counts_for_progress: s.counts_for_progress,
            // Estas columnas son enteras: un decimal en el JSON haría fallar la importación.
            reps: int(s.reps), reps_min: int(s.reps_min), reps_max: int(s.reps_max), target_weight: s.target_weight,
            rir: s.rir, rpe: s.rpe, tempo: s.tempo, rest_s: int(s.rest_s), duration_s: int(s.duration_s),
            detail: s.detail, notes: s.notes,
          })
        })
      })
    })
    for (let i = 0; i < setRows.length; i += 200) {
      const { error: e4 } = await supabase.from('routine_sets').insert(setRows.slice(i, i + 200))
      if (e4) throw e4
    }

    if (opts.addToAgenda && opts.startsOn) {
      const weeks = Math.max(1, opts.weeks ?? 4)
      const monday = isoAddDays(opts.startsOn, -weekdayOfISO(opts.startsOn))
      const evRows: Record<string, unknown>[] = []
      parsed.days.forEach((d, di) => {
        // Sin día de la semana: se reparten de lunes en adelante.
        const wd = d.weekday ?? Math.min(6, di)
        for (let w = 0; w < weeks; w++) {
          const date = isoAddDays(monday, w * 7 + wd)
          if (date < opts.startsOn!) continue
          evRows.push({
            client_id: opts.clientId, event_date: date, type: 'entreno', title: d.name,
            detail: dayIdByPos.get(di), // id del día de rutina, para abrirlo desde "Hoy"
            program_id: routineId, program_name: parsed.name,
          })
        }
      })
      for (let i = 0; i < evRows.length; i += 200) {
        const { error: e5 } = await supabase.from('events').insert(evRows.slice(i, i + 200))
        if (e5) throw e5
      }
    }

    // Todo guardado: se activa la nueva.
    const { error: eAct } = await supabase.from('routines').update({ status: 'active' }).eq('id', routineId)
    if (eAct) throw eAct
  } catch (e) {
    // Limpieza: fuera el borrador a medias (sus días, ejercicios y series caen en cascada).
    await supabase.from('events').delete().eq('program_id', routineId)
    await supabase.from('routines').delete().eq('id', routineId)
    throw e
  }
  // Y sólo con la nueva ya activa se archiva la anterior. En este orden el
  // cliente nunca se queda sin rutina, ni aunque este último paso fallara.
  if (opts.archivePrevious) await archiveActiveRoutines(opts.clientId, routineId).catch(() => {})
  return routineId
}

export const WEEKDAY_LABELS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']

/** Día de la semana de un día de rutina (0 = lunes … 6 = domingo, null = sin fijar). */
export async function updateDayWeekday(dayId: string, weekday: number | null): Promise<void> {
  const { error } = await supabase.from('routine_days').update({ weekday }).eq('id', dayId)
  if (error) throw error
}

/**
 * Regenera los entrenos de la agenda de una rutina tras cambiar los días de la
 * semana. Sólo toca los FUTUROS: los eventos pasados se conservan para no
 * perder el historial de adherencia. Devuelve cuántos ha creado.
 */
export async function regenerateAgenda(routineId: string): Promise<number> {
  const { data: r, error: e0 } = await supabase.from('routines').select('*').eq('id', routineId).maybeSingle()
  if (e0) throw e0
  if (!r || !r.starts_on) return 0
  const { data: days, error: e1 } = await supabase
    .from('routine_days').select('id, position, name, weekday').eq('routine_id', routineId).order('position')
  if (e1) throw e1
  const today = todayStr()
  // Se quitan sólo los entrenos de hoy en adelante que estén SIN HACER. Los
  // pasados y los ya completados (también el de hoy) no se tocan.
  const { data: kept } = await supabase
    .from('events').select('event_date, detail').eq('program_id', routineId).eq('completed', true).gte('event_date', today)
  const keep = new Set((kept ?? []).map((k) => `${k.event_date}|${k.detail}`))
  const { error: e2 } = await supabase.from('events').delete().eq('program_id', routineId).eq('completed', false).gte('event_date', today)
  if (e2) throw e2
  const startsOn = r.starts_on as string
  const weeks = Math.max(1, (r.weeks as number | null) ?? 4)
  const monday = isoAddDays(startsOn, -weekdayOfISO(startsOn))
  const rows: Record<string, unknown>[] = []
  ;(days ?? []).forEach((d, di) => {
    const wd = (d.weekday as number | null) ?? Math.min(6, di)
    for (let w = 0; w < weeks; w++) {
      const date = isoAddDays(monday, w * 7 + wd)
      if (date < startsOn || date < today) continue
      if (keep.has(`${date}|${d.id}`)) continue // ese día ya lo entrenó: se conserva tal cual
      rows.push({
        client_id: r.client_id, event_date: date, type: 'entreno', title: d.name,
        detail: d.id, program_id: routineId, program_name: r.name,
      })
    }
  })
  for (let i = 0; i < rows.length; i += 200) {
    const { error } = await supabase.from('events').insert(rows.slice(i, i + 200))
    if (error) throw error
  }
  return rows.length
}

// ---- Edición estructural de una rutina guardada ----

/** Renombrar la rutina, cambiar semanas o fecha de inicio. */
export async function updateRoutine(id: string, patch: Partial<Pick<Routine, 'name' | 'weeks' | 'starts_on' | 'notes'>>): Promise<void> {
  const { error } = await supabase.from('routines').update(patch).eq('id', id)
  if (error) throw error
}

/** Renombrar un día, cambiar sus notas o su día de la semana. */
export async function updateDay(dayId: string, patch: Partial<Pick<RoutineDay, 'name' | 'notes' | 'weekday'>>): Promise<void> {
  const { error } = await supabase.from('routine_days').update(patch).eq('id', dayId)
  if (error) throw error
}

/** Añade un día al final de la rutina. */
export async function addDay(routineId: string, position: number, name: string): Promise<RoutineDay> {
  const { data, error } = await supabase
    .from('routine_days')
    .insert({ routine_id: routineId, position, name, weekday: null, notes: null })
    .select('*')
    .single()
  if (error) throw error
  return data as RoutineDay
}

/** Borra un día con sus ejercicios y series, y sus entrenos de la agenda. */
export async function deleteDay(dayId: string): Promise<void> {
  await supabase.from('events').delete().eq('detail', dayId).eq('completed', false)
  const { error } = await supabase.from('routine_days').delete().eq('id', dayId)
  if (error) throw error
}

/** Añade un ejercicio a un día, con unas series por defecto editables. */
export async function addItem(
  dayId: string,
  position: number,
  opts: { exerciseId: string | null; rawName: string; sets?: number; reps?: number; rest?: number },
): Promise<string> {
  const { data, error } = await supabase
    .from('routine_items')
    .insert({ day_id: dayId, exercise_id: opts.exerciseId, raw_name: opts.rawName, position, technique: 'normal' })
    .select('id')
    .single()
  if (error) throw error
  const itemId = data.id as string
  const nSets = Math.max(1, opts.sets ?? 3)
  const rows = Array.from({ length: nSets }, (_, i) => ({
    item_id: itemId, position: i, kind: 'normal', counts_for_progress: true,
    reps: opts.reps ?? 10, rest_s: opts.rest ?? 90, detail: {},
  }))
  const { error: e2 } = await supabase.from('routine_sets').insert(rows)
  if (e2) throw e2
  return itemId
}

/** Borra un ejercicio del día (sus series caen en cascada). */
export async function deleteItem(itemId: string): Promise<void> {
  const { error } = await supabase.from('routine_items').delete().eq('id', itemId)
  if (error) throw error
}

/**
 * Reordena los ejercicios de un día: recibe los ids en el orden deseado y
 * reescribe sus posiciones. Para arrastrar y soltar.
 */
export async function reorderItems(orderedIds: string[]): Promise<void> {
  for (let i = 0; i < orderedIds.length; i++) {
    const { error } = await supabase.from('routine_items').update({ position: i }).eq('id', orderedIds[i])
    if (error) throw error
  }
}

/** Crea una rutina vacía (sin pasar por el JSON) con los días indicados. */
export async function createEmptyRoutine(opts: {
  clientId: string
  name: string
  dayNames: string[]
  weeks: number | null
  startsOn: string | null
  archivePrevious: boolean
}): Promise<string> {
  const { data: u } = await supabase.auth.getUser()
  const { data: r, error } = await supabase
    .from('routines')
    .insert({
      client_id: opts.clientId, trainer_id: u.user?.id ?? null, name: opts.name, status: 'draft',
      weeks: opts.weeks, starts_on: opts.startsOn || null, contract_version: null, source_json: null,
    })
    .select('id')
    .single()
  if (error) throw error
  const routineId = r.id as string
  const names = opts.dayNames.length ? opts.dayNames : ['Día 1']
  const { error: e2 } = await supabase
    .from('routine_days')
    .insert(names.map((nm, i) => ({ routine_id: routineId, position: i, name: nm, weekday: null, notes: null })))
  if (e2) { await supabase.from('routines').delete().eq('id', routineId); throw e2 }
  // Creada entera: se activa ésta y después se archiva la anterior.
  const { error: e3 } = await supabase.from('routines').update({ status: 'active' }).eq('id', routineId)
  if (e3) { await supabase.from('routines').delete().eq('id', routineId); throw e3 }
  if (opts.archivePrevious) await archiveActiveRoutines(opts.clientId, routineId).catch(() => {})
  return routineId
}

// Cambios puntuales desde la revisión del entrenador (ya guardada).
export async function updateItemExercise(itemId: string, exerciseId: string | null): Promise<void> {
  const { error } = await supabase.from('routine_items').update({ exercise_id: exerciseId }).eq('id', itemId)
  if (error) throw error
}

// ============================================================
//  Registro de entrenamientos
// ============================================================
export interface WorkoutLog {
  id: string
  client_id: string
  routine_id: string | null
  day_id: string | null
  event_id: string | null
  log_date: string
  started_at: string | null
  finished_at: string | null
  /** Segundos con la sesión abierta (columna opcional; ver activeTime.ts). */
  active_s?: number | null
  notes: string | null
  created_at: string
}

export interface SetLog {
  id: string
  workout_log_id: string
  client_id: string
  exercise_id: string | null
  item_id: string | null
  set_id: string | null
  position: number
  kind: SetKind
  counts_for_progress: boolean
  weight: number | null
  reps: number | null
  rir: number | null
  rpe: number | null
  duration_s: number | null
  done: boolean
  detail: SetDetail & { note?: string }
  notes: string | null
  created_at: string
}

/** 1RM estimado (Epley). Para 1 rep devuelve el peso tal cual. */
export function e1rm(weight: number, reps: number): number {
  if (reps <= 0 || weight <= 0) return 0
  if (reps === 1) return weight
  return Math.round(weight * (1 + reps / 30) * 10) / 10
}

export async function startWorkout(clientId: string, routineId: string | null, dayId: string | null, eventId: string | null): Promise<WorkoutLog> {
  // Si hoy ya hay una sesión abierta para este día, se reutiliza.
  const today = todayStr()
  if (dayId) {
    const { data: open } = await supabase
      .from('workout_logs')
      .select('*')
      .eq('client_id', clientId)
      .eq('day_id', dayId)
      .eq('log_date', today)
      .is('finished_at', null)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (open) return open as WorkoutLog
  }
  const { data, error } = await supabase
    .from('workout_logs')
    .insert({ client_id: clientId, routine_id: routineId, day_id: dayId, event_id: eventId, log_date: today, started_at: new Date().toISOString() })
    .select('*')
    .single()
  if (error) throw error
  return data as WorkoutLog
}

export async function listSetLogs(workoutId: string): Promise<SetLog[]> {
  const { data, error } = await supabase.from('set_logs').select('*').eq('workout_log_id', workoutId).order('position')
  if (error) throw error
  return (data ?? []) as SetLog[]
}

export interface SetLogInput {
  workout_log_id: string
  client_id: string
  exercise_id: string | null
  item_id: string | null
  set_id: string | null
  position: number
  kind: SetKind
  counts_for_progress: boolean
  weight: number | null
  reps: number | null
  rir: number | null
  rpe: number | null
  duration_s: number | null
  done: boolean
  detail: SetDetail & { note?: string }
}

/** Crea o actualiza una serie registrada (una fila por item+posición). */
export async function upsertSetLog(input: SetLogInput, existingId?: string | null): Promise<SetLog> {
  if (existingId) {
    const { data, error } = await supabase.from('set_logs').update(input).eq('id', existingId).select('*').single()
    if (error) throw error
    return data as SetLog
  }
  const { data, error } = await supabase.from('set_logs').insert(input).select('*').single()
  if (error) throw error
  return data as SetLog
}

export async function deleteSetLog(id: string): Promise<void> {
  const { error } = await supabase.from('set_logs').delete().eq('id', id)
  if (error) throw error
}

/** Sesiones de un cliente en una fecha: para saber qué día ya está hecho o a medias. */
export async function workoutsOn(clientId: string, date: string): Promise<{ id: string; day_id: string | null; finished_at: string | null }[]> {
  const { data, error } = await supabase
    .from('workout_logs').select('id, day_id, finished_at').eq('client_id', clientId).eq('log_date', date)
  if (error) throw error
  return (data ?? []) as { id: string; day_id: string | null; finished_at: string | null }[]
}

export interface SessionInfo { id: string; day_id: string | null; log_date: string; finished_at: string | null; created_at: string; nsets: number }
/** Sesiones (terminadas o a medias) entre dos fechas, con cuántas series llevan apuntadas. */
export async function sessionsBetween(clientId: string, from: string, to: string): Promise<SessionInfo[]> {
  const { data, error } = await supabase
    .from('workout_logs').select('id, day_id, log_date, finished_at, created_at, set_logs(count)')
    .eq('client_id', clientId).gte('log_date', from).lte('log_date', to).order('created_at', { ascending: true })
  if (error) throw error
  return ((data ?? []) as unknown as (Omit<SessionInfo, 'nsets'> & { set_logs: { count: number }[] | null })[])
    .map(({ set_logs, ...w }) => ({ ...w, nsets: set_logs?.[0]?.count ?? 0 }))
}
export async function getWorkout(id: string): Promise<WorkoutLog> {
  const { data, error } = await supabase.from('workout_logs').select('*').eq('id', id).single()
  if (error) throw error
  return data as WorkoutLog
}

/**
 * Volumen (kg × reps de las series hechas) de la sesión anterior del MISMO día
 * de rutina, para comparar al terminar. null si es la primera vez.
 */
export async function previousSessionVolume(clientId: string, dayId: string | null, excludeWorkoutId: string): Promise<{ date: string; volume: number } | null> {
  if (!dayId) return null
  const { data: prev } = await supabase
    .from('workout_logs')
    .select('id, log_date')
    .eq('client_id', clientId)
    .eq('day_id', dayId)
    .neq('id', excludeWorkoutId)
    .not('finished_at', 'is', null)
    .order('log_date', { ascending: false })
    .order('finished_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (!prev) return null
  const { data: sets } = await supabase.from('set_logs').select('weight, reps').eq('workout_log_id', prev.id).eq('done', true)
  const volume = (sets ?? []).reduce((s, r) => s + Number(r.weight ?? 0) * Number(r.reps ?? 0), 0)
  return { date: prev.log_date as string, volume }
}

/** Nota y esfuerzo de una sesión ya terminada (no cambia la hora de fin). */
export async function saveWorkoutNotes(id: string, notes: string | null, sessionRpe: number | null): Promise<void> {
  const { error } = await supabase
    .from('workout_logs')
    .update({ notes: [notes, sessionRpe != null ? `RPE sesión: ${sessionRpe}` : null].filter(Boolean).join('\n') || null })
    .eq('id', id)
  if (error) throw error
}

export async function finishWorkout(id: string, notes: string | null, sessionRpe: number | null, eventId: string | null): Promise<void> {
  const { error } = await supabase
    .from('workout_logs')
    .update({ finished_at: new Date().toISOString(), notes: [notes, sessionRpe != null ? `RPE sesión: ${sessionRpe}` : null].filter(Boolean).join('\n') || null })
    .eq('id', id)
  if (error) throw error
  // Tiempo activo (solo con la sesión abierta). Si la columna aún no existe, se ignora.
  closeActive(id)
  const ms = activeMs(id)
  if (ms != null && ms > 0) await Promise.resolve(supabase.from('workout_logs').update({ active_s: Math.round(ms / 1000) }).eq('id', id)).catch(() => {})
  if (eventId) await supabase.from('events').update({ completed: true }).eq('id', eventId)
}

/**
 * Reabre una sesión terminada (p. ej. se pulsó «Terminar» sin querer): vuelve a
 * quedar «a medias» con todo lo apuntado y su tarea de agenda deja de estar hecha.
 */
export async function reopenWorkout(id: string): Promise<void> {
  const { data, error } = await supabase.from('workout_logs').update({ finished_at: null }).eq('id', id).select('client_id, event_id').single()
  if (error) throw error
  if (data?.event_id) await setEventCompleted(data.event_id as string, data.client_id as string, false).catch(() => {})
}

export async function listWorkouts(clientId: string, limit = 40): Promise<WorkoutLog[]> {
  const { data, error } = await supabase
    .from('workout_logs')
    .select('*')
    .eq('client_id', clientId)
    .order('log_date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw error
  return (data ?? []) as WorkoutLog[]
}

/** Últimas series registradas de un ejercicio (sesión anterior terminada). */
export async function lastSetsForExercise(clientId: string, exerciseId: string, beforeWorkoutId?: string | null): Promise<{ date: string; sets: SetLog[]; note: string | null } | null> {
  let q = supabase
    .from('set_logs')
    .select('*, workout_logs!inner(log_date, finished_at)')
    .eq('client_id', clientId)
    .eq('exercise_id', exerciseId)
    .eq('done', true)
    .not('workout_logs.finished_at', 'is', null)
    .order('created_at', { ascending: false })
    .limit(40)
  if (beforeWorkoutId) q = q.neq('workout_log_id', beforeWorkoutId)
  const { data, error } = await q
  if (error) throw error
  const rows = (data ?? []) as unknown as (SetLog & { workout_logs: { log_date: string } })[]
  if (rows.length === 0) return null
  const lastWorkout = rows[0].workout_log_id
  const sets = rows.filter((r) => r.workout_log_id === lastWorkout).sort((a, b) => a.position - b.position)
  const note = sets.find((s) => s.detail?.note)?.detail.note ?? null
  return { date: rows[0].workout_logs.log_date, sets, note }
}

/**
 * Igual que lastSetsForExercise pero para TODOS los ejercicios de un día en
 * una sola consulta (evita el N+1 al abrir la sesión). Devuelve, por
 * exercise_id, las series de su última sesión terminada.
 */
export async function lastSetsForDay(
  clientId: string,
  exerciseIds: string[],
  beforeWorkoutId?: string | null,
): Promise<Map<string, { date: string; sets: SetLog[]; note: string | null }>> {
  const out = new Map<string, { date: string; sets: SetLog[]; note: string | null }>()
  const ids = Array.from(new Set(exerciseIds))
  if (ids.length === 0) return out
  let q = supabase
    .from('set_logs')
    .select('*, workout_logs!inner(log_date, finished_at)')
    .eq('client_id', clientId)
    .in('exercise_id', ids)
    .eq('done', true)
    .not('workout_logs.finished_at', 'is', null)
    .order('created_at', { ascending: false })
    .limit(800)
  if (beforeWorkoutId) q = q.neq('workout_log_id', beforeWorkoutId)
  const { data, error } = await q
  if (error) throw error
  const rows = (data ?? []) as unknown as (SetLog & { workout_logs: { log_date: string } })[]
  // Para cada ejercicio, su workout más reciente = el del primer row (orden desc).
  const latestWorkout = new Map<string, string>()
  for (const r of rows) {
    if (!r.exercise_id) continue
    if (!latestWorkout.has(r.exercise_id)) latestWorkout.set(r.exercise_id, r.workout_log_id)
  }
  const bucket = new Map<string, (SetLog & { workout_logs: { log_date: string } })[]>()
  for (const r of rows) {
    if (!r.exercise_id) continue
    if (latestWorkout.get(r.exercise_id) !== r.workout_log_id) continue
    const arr = bucket.get(r.exercise_id) ?? []
    arr.push(r)
    bucket.set(r.exercise_id, arr)
  }
  for (const [exId, arr] of bucket) {
    const sets = arr.sort((a, b) => a.position - b.position)
    const note = sets.find((s) => s.detail?.note)?.detail.note ?? null
    out.set(exId, { date: arr[0].workout_logs.log_date, sets, note })
  }
  // Si la tanda vino llena, un ejercicio que se hace poco puede haberse quedado
  // fuera: esos se piden uno a uno, para no dar por "primera vez" lo que no lo es.
  if (rows.length >= 800) {
    const missing = ids.filter((id) => !out.has(id))
    await Promise.all(missing.map(async (id) => {
      const one = await lastSetsForExercise(clientId, id, beforeWorkoutId).catch(() => null)
      if (one) out.set(id, one)
    }))
  }
  return out
}

export interface ExerciseSession {
  date: string
  workout_id: string
  sets: SetLog[]
  bestE1rm: number
  topWeight: number
  volume: number
}

/** Historial completo de un ejercicio, agrupado por sesión (más reciente primero). */
export async function exerciseHistory(clientId: string, exerciseId: string): Promise<ExerciseSession[]> {
  // Historial completo, por páginas (sin el corte de 1000 filas).
  const rows = await fetchAll<SetLog & { workout_logs: { log_date: string } }>((from, to) => supabase
    .from('set_logs')
    .select('*, workout_logs!inner(log_date, finished_at)')
    .eq('client_id', clientId)
    .eq('exercise_id', exerciseId)
    .eq('done', true)
    .eq('counts_for_progress', true)
    .not('workout_logs.finished_at', 'is', null)
    .order('created_at', { ascending: false })
    .order('id')
    .range(from, to))
  const cx = await contextoCarga(clientId, [exerciseId])
  const byW = new Map<string, ExerciseSession>()
  for (const r of rows) {
    const s = byW.get(r.workout_log_id) ?? { date: r.workout_logs.log_date, workout_id: r.workout_log_id, sets: [], bestE1rm: 0, topWeight: 0, volume: 0 }
    s.sets.push(r)
    const w = cx.carga(exerciseId, Number(r.weight ?? 0), r.workout_logs.log_date)
    const reps = Number(r.reps ?? 0)
    s.volume += w * reps
    s.topWeight = Math.max(s.topWeight, w)
    s.bestE1rm = Math.max(s.bestE1rm, e1rm(w, reps))
    byW.set(r.workout_log_id, s)
  }
  return Array.from(byW.values()).map((s) => ({ ...s, sets: s.sets.sort((a, b) => a.position - b.position) }))
}

/** Récords previos por ejercicio (para detectar PR al terminar la sesión). */
export async function previousBests(clientId: string, exerciseIds: string[], excludeWorkoutId: string): Promise<Map<string, { e1rm: number; weight: number }>> {
  const out = new Map<string, { e1rm: number; weight: number }>()
  if (exerciseIds.length === 0) return out
  // Todo el historial, por páginas: un récord sólo es récord si se compara con TODO.
  const cx = await contextoCarga(clientId, exerciseIds)
  const data = await fetchAll<{ exercise_id: string; weight: number | null; reps: number | null; workout_logs: { log_date: string } }>((from, to) => supabase
    .from('set_logs')
    .select('exercise_id, weight, reps, workout_logs!inner(log_date)')
    .eq('client_id', clientId)
    .in('exercise_id', exerciseIds)
    .eq('done', true)
    .eq('counts_for_progress', true)
    .neq('workout_log_id', excludeWorkoutId)
    .order('id')
    .range(from, to))
  for (const r of data) {
    const id = r.exercise_id as string
    const w = cx.carga(id, Number(r.weight ?? 0), r.workout_logs.log_date)
    const cur = out.get(id) ?? { e1rm: 0, weight: 0 }
    cur.e1rm = Math.max(cur.e1rm, e1rm(w, Number(r.reps ?? 0)))
    cur.weight = Math.max(cur.weight, w)
    out.set(id, cur)
  }
  return out
}

/** Resumen por ejercicio para la lista "progreso de ejercicios". */
export interface LiftSummary {
  exercise_id: string
  sessions: { date: string; e1rm: number }[]
  current: number
  delta: number
  /** Comparación serie a serie con la sesión anterior (aunque el 1RM no cambie). */
  trend: LiftTrend | null
}

/** Para calcular la carga real: perfil de cada ejercicio y pesos del cliente. */
export async function contextoCarga(clientId: string, exerciseIds: string[]) {
  const ids = Array.from(new Set(exerciseIds.filter(Boolean)))
  const [exs, pesos, prof] = await Promise.all([
    ids.length ? Promise.resolve(supabase.from('exercises').select('*').in('id', ids)).then((r) => (r.data ?? []) as Exercise[]).catch(() => [] as Exercise[]) : Promise.resolve([] as Exercise[]),
    Promise.resolve(supabase.from('weight_logs').select('log_date, weight').eq('client_id', clientId).order('log_date', { ascending: true })).then((r) => (r.data ?? []) as { log_date: string; weight: number }[]).catch(() => []),
    Promise.resolve(supabase.from('profiles').select('current_weight').eq('id', clientId).maybeSingle()).then((r) => (r.data as { current_weight: number | null } | null)?.current_weight ?? null).catch(() => null),
  ])
  const perfil = new Map(exs.map((e) => [e.id, perfilEjercicio(e)]))
  const pf = (id: string) => perfil.get(id) ?? { tipo: 'externa' as const, pct: 0, unilateral: false }
  return {
    perfil: pf,
    /** Carga real de una serie (kg) para el 1RM y el progreso. */
    carga: (id: string, kg: number, fecha: string) => cargaEfectiva(pf(id), kg, pesoEnFecha(pesos, fecha, prof)),
    /** Peso para comparar series: en peso corporal, el lastre (o la asistencia en negativo). */
    comparable: (id: string, kg: number) => { const t = pf(id).tipo; return t === 'asistida' ? -kg : kg },
    pesoHoy: () => pesoEnFecha(pesos, '9999-12-31', prof),
  }
}

export interface LiftTrend { dir: 'up' | 'down' | 'same'; label: string }

/**
 * Compara dos sesiones serie a serie (series efectivas, en orden). Mejora si se
 * sube peso o, con el mismo peso, se hacen más repeticiones; p. ej. 70×6 → 70×7
 * es «+1 rep» aunque la mejor serie (y el 1RM) sean iguales.
 */
export function compareSessions(prev: { w: number; r: number }[], cur: { w: number; r: number }[]): LiftTrend | null {
  const n = Math.min(prev.length, cur.length)
  if (!n) return null
  let score = 0, sameW = true, reps = 0, kg = 0
  for (let i = 0; i < n; i++) {
    const a = prev[i], b = cur[i]
    if (a.w !== b.w) sameW = false
    reps += b.r - a.r
    kg = Math.max(kg, b.w - a.w)
    score += e1rm(b.w, b.r) - e1rm(a.w, a.r)
  }
  const dir: LiftTrend['dir'] = sameW ? (reps > 0 ? 'up' : reps < 0 ? 'down' : 'same') : score > 0.05 ? 'up' : score < -0.05 ? 'down' : 'same'
  const n1 = (v: number) => String(Math.round(v * 10) / 10).replace('.', ',')
  const label = dir === 'same' ? 'Igual'
    : sameW ? `${reps > 0 ? '+' : '−'}${Math.abs(reps)} rep${Math.abs(reps) === 1 ? '' : 's'}`
    : dir === 'up' && kg > 0 ? `+${n1(kg)} kg`
    : dir === 'up' ? 'Mejor'
    : kg > 0 ? 'Más kg, menos reps' : 'Menos'
  return { dir, label }
}

export async function liftSummaries(clientId: string, exerciseIds: string[]): Promise<LiftSummary[]> {
  if (exerciseIds.length === 0) return []
  type Row = { exercise_id: string; weight: number | null; reps: number | null; position: number; workout_log_id: string; workout_logs: { log_date: string } }
  // Todo el historial, por páginas (sin el corte de 1000 filas de Supabase).
  const data = await fetchAll<Row>((from, to) => supabase
    .from('set_logs')
    .select('exercise_id, weight, reps, position, workout_log_id, workout_logs!inner(log_date, finished_at)')
    .eq('client_id', clientId)
    .in('exercise_id', exerciseIds)
    .eq('done', true)
    .eq('counts_for_progress', true)
    .not('workout_logs.finished_at', 'is', null)
    .order('id')
    .range(from, to))
  const cx = await contextoCarga(clientId, exerciseIds)
  const byEx = new Map<string, Map<string, { date: string; e1rm: number; sets: { w: number; r: number; p: number }[] }>>()
  for (const r of data) {
    const m = byEx.get(r.exercise_id) ?? new Map()
    const cur = m.get(r.workout_log_id) ?? { date: r.workout_logs.log_date, e1rm: 0, sets: [] }
    const kg = Number(r.weight ?? 0), reps = Number(r.reps ?? 0)
    // Peso corporal: la carga es el peso del cliente (+ lastre / − asistencia).
    const w = cx.carga(r.exercise_id, kg, r.workout_logs.log_date)
    cur.e1rm = Math.max(cur.e1rm, e1rm(w, reps))
    if (w > 0 && reps > 0) cur.sets.push({ w: cx.perfil(r.exercise_id).tipo === 'externa' ? w : cx.comparable(r.exercise_id, kg), r: reps, p: r.position ?? 0 })
    m.set(r.workout_log_id, cur)
    byEx.set(r.exercise_id, m)
  }
  return Array.from(byEx.entries()).map(([exercise_id, m]) => {
    const all = Array.from(m.values()).sort((a, b) => a.date.localeCompare(b.date))
    const sessions = all.map(({ date, e1rm: v }) => ({ date, e1rm: v }))
    const current = sessions[sessions.length - 1]?.e1rm ?? 0
    const prev = sessions.length > 1 ? sessions[sessions.length - 2].e1rm : current
    const ord = (x: { sets: { w: number; r: number; p: number }[] }) => [...x.sets].sort((a, b) => a.p - b.p)
    const trend = all.length > 1 ? compareSessions(ord(all[all.length - 2]), ord(all[all.length - 1])) : null
    return { exercise_id, sessions, current, delta: current - prev, trend }
  })
}

// ---- Superseries: unir / separar ejercicios ----
// `links[i]` = el ejercicio i va encadenado con el i+1 (misma superserie).
// Devuelve, por ejercicio, su grupo (id o null), posición en el grupo y la
// técnica resultante. Las técnicas no-grupo (dropset, myoreps…) se conservan
// en los ejercicios sueltos.
export function computeGroups(
  items: { technique: Technique }[],
  links: boolean[],
  makeId: () => string,
): { group_id: string | null; group_position: number | null; technique: Technique }[] {
  const out: { group_id: string | null; group_position: number | null; technique: Technique }[] = new Array(items.length)
  let i = 0
  while (i < items.length) {
    let j = i
    while (j < items.length - 1 && links[j]) j++
    const runLen = j - i + 1
    if (runLen >= 2) {
      const id = makeId()
      for (let k = i; k <= j; k++) {
        // Unir NO borra la técnica propia del ejercicio (tempo, parciales, al
        // fallo…): la superserie la marca el grupo. Sólo un ejercicio "normal"
        // pasa a llamarse "superserie".
        const t = items[k].technique
        out[k] = { group_id: id, group_position: k - i, technique: t === 'normal' ? 'superserie' : t }
      }
    } else {
      const tech = GROUP_TECHNIQUES.includes(items[i].technique) ? 'normal' : items[i].technique
      out[i] = { group_id: null, group_position: null, technique: tech }
    }
    i = j + 1
  }
  return out
}

// ---- Edición de una rutina ya guardada (series, reps, técnica…) ----
export async function updateSet(id: string, patch: Partial<Pick<RoutineSet, 'reps' | 'reps_min' | 'reps_max' | 'target_weight' | 'rir' | 'rpe' | 'tempo' | 'rest_s' | 'duration_s' | 'kind' | 'counts_for_progress' | 'detail' | 'notes'>>): Promise<void> {
  const { error } = await supabase.from('routine_sets').update(patch).eq('id', id)
  if (error) throw error
}

export async function addSetRow(itemId: string, position: number, like?: Partial<RoutineSet>): Promise<RoutineSet> {
  const { data, error } = await supabase
    .from('routine_sets')
    .insert({ item_id: itemId, position, kind: like?.kind ?? 'normal', counts_for_progress: like?.counts_for_progress ?? true, reps: like?.reps ?? null, reps_min: like?.reps_min ?? null, reps_max: like?.reps_max ?? null, target_weight: like?.target_weight ?? null, rir: like?.rir ?? null, rpe: like?.rpe ?? null, tempo: like?.tempo ?? null, rest_s: like?.rest_s ?? null, duration_s: like?.duration_s ?? null, detail: {} })
    .select('*')
    .single()
  if (error) throw error
  return data as RoutineSet
}

export async function deleteSetRow(id: string): Promise<void> {
  const { error } = await supabase.from('routine_sets').delete().eq('id', id)
  if (error) throw error
}

export async function updateItem(id: string, patch: Partial<Pick<RoutineItem, 'technique' | 'notes' | 'raw_name' | 'position' | 'group_id' | 'group_position'>>): Promise<void> {
  const { error } = await supabase.from('routine_items').update(patch).eq('id', id)
  if (error) throw error
}

/** Intercambia la posición de dos ejercicios de un día. */
export async function swapItems(aId: string, aPos: number, bId: string, bPos: number): Promise<void> {
  await Promise.all([
    supabase.from('routine_items').update({ position: bPos }).eq('id', aId),
    supabase.from('routine_items').update({ position: aPos }).eq('id', bId),
  ])
}

/** Fecha del último entreno terminado de cada cliente (para avisar de inactivos). */
export async function lastWorkoutDates(clientIds: string[]): Promise<Map<string, string>> {
  if (clientIds.length === 0) return new Map()
  const data = await fetchAll<{ client_id: string; log_date: string }>((from, to) => supabase
    .from('workout_logs')
    .select('client_id, log_date')
    .in('client_id', clientIds)
    .not('finished_at', 'is', null)
    .order('log_date', { ascending: false })
    .order('id')
    .range(from, to)).catch(() => [])
  const m = new Map<string, string>()
  for (const r of data) {
    const id = r.client_id as string
    if (!m.has(id)) m.set(id, r.log_date as string)
  }
  return m
}
