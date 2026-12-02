import { supabase } from './supabase'

// ============================================================
//  Academia: módulos → lecciones (vídeo) + progreso por cliente
// ============================================================
// La fuente del vídeo es intercambiable (`video_source`): hoy YouTube; si
// algún día se aloja fuera, solo cambia el reproductor.

export interface AcademyModule {
  id: string
  title: string
  description: string | null
  position: number
  published: boolean
  visible_to_all: boolean
  sequential: boolean
  created_at: string
}

export type LessonKind = 'video' | 'link' | 'task'

export interface AcademyLesson {
  id: string
  module_id: string
  title: string
  description: string | null
  kind: LessonKind
  video_source: 'youtube' | 'own'
  video_id: string | null   // id de YouTube (video) o URL (link); vacío en task
  duration_s: number | null
  position: number
  published: boolean
  created_at: string
}

export interface LessonProgress {
  id: string
  client_id: string
  lesson_id: string
  seconds_watched: number
  last_position_s: number
  pct: number
  completed: boolean
  completed_at: string | null
  updated_at: string
}

export interface ModuleWithLessons extends AcademyModule {
  lessons: AcademyLesson[]
  clientIds: string[] // clientes con acceso (si no es visible_to_all)
}

/** Umbral de visionado para dar la lección por completada. */
export const COMPLETE_PCT = 90

export async function listModules(): Promise<ModuleWithLessons[]> {
  const [{ data: mods, error: e1 }, { data: les, error: e2 }, { data: mc }] = await Promise.all([
    supabase.from('academy_modules').select('*').order('position').order('created_at'),
    supabase.from('academy_lessons').select('*').order('position').order('created_at'),
    supabase.from('academy_module_clients').select('module_id, client_id'),
  ])
  if (e1) throw e1
  if (e2) throw e2
  const byMod = new Map<string, AcademyLesson[]>()
  for (const l of (les ?? []) as AcademyLesson[]) {
    if (!byMod.has(l.module_id)) byMod.set(l.module_id, [])
    byMod.get(l.module_id)!.push(l)
  }
  const clientsByMod = new Map<string, string[]>()
  for (const r of (mc ?? []) as { module_id: string; client_id: string }[]) {
    if (!clientsByMod.has(r.module_id)) clientsByMod.set(r.module_id, [])
    clientsByMod.get(r.module_id)!.push(r.client_id)
  }
  return ((mods ?? []) as AcademyModule[]).map((m) => ({ ...m, lessons: byMod.get(m.id) ?? [], clientIds: clientsByMod.get(m.id) ?? [] }))
}

// ---- Entrenador ----
export async function createModule(title: string, description: string | null): Promise<AcademyModule> {
  const { data: all } = await supabase.from('academy_modules').select('position').order('position', { ascending: false }).limit(1)
  const position = ((all?.[0]?.position as number | undefined) ?? -1) + 1
  const { data, error } = await supabase.from('academy_modules').insert({ title: title.trim(), description, position }).select('*').single()
  if (error) throw error
  return data as AcademyModule
}

export async function updateModule(id: string, patch: Partial<Pick<AcademyModule, 'title' | 'description' | 'published' | 'visible_to_all' | 'sequential' | 'position'>>): Promise<void> {
  const { error } = await supabase.from('academy_modules').update(patch).eq('id', id)
  if (error) throw error
}

export async function deleteModule(id: string): Promise<void> {
  const { error } = await supabase.from('academy_modules').delete().eq('id', id)
  if (error) throw error
}

export async function reorderModules(ids: string[]): Promise<void> {
  await Promise.all(ids.map((id, i) => supabase.from('academy_modules').update({ position: i }).eq('id', id)))
}

export async function createLesson(moduleId: string, title: string, opts: { kind: LessonKind; videoId?: string | null; durationS?: number | null; description?: string | null }): Promise<AcademyLesson> {
  const { data: all } = await supabase.from('academy_lessons').select('position').eq('module_id', moduleId).order('position', { ascending: false }).limit(1)
  const position = ((all?.[0]?.position as number | undefined) ?? -1) + 1
  const { data, error } = await supabase
    .from('academy_lessons')
    .insert({ module_id: moduleId, title: title.trim(), kind: opts.kind, video_source: 'youtube', video_id: opts.videoId ?? null, duration_s: opts.durationS ?? null, description: opts.description ?? null, position })
    .select('*')
    .single()
  if (error) throw error
  return data as AcademyLesson
}

export async function updateLesson(id: string, patch: Partial<Pick<AcademyLesson, 'title' | 'description' | 'video_id' | 'kind' | 'duration_s' | 'published' | 'position' | 'module_id'>>): Promise<void> {
  const { error } = await supabase.from('academy_lessons').update(patch).eq('id', id)
  if (error) throw error
}

export async function deleteLesson(id: string): Promise<void> {
  const { error } = await supabase.from('academy_lessons').delete().eq('id', id)
  if (error) throw error
}

export async function reorderLessons(ids: string[]): Promise<void> {
  await Promise.all(ids.map((id, i) => supabase.from('academy_lessons').update({ position: i }).eq('id', id)))
}

export async function listModuleClients(moduleId: string): Promise<string[]> {
  const { data } = await supabase.from('academy_module_clients').select('client_id').eq('module_id', moduleId)
  return (data ?? []).map((r) => r.client_id as string)
}

export async function setModuleClients(moduleId: string, clientIds: string[]): Promise<void> {
  await supabase.from('academy_module_clients').delete().eq('module_id', moduleId)
  if (clientIds.length > 0) {
    const { error } = await supabase.from('academy_module_clients').insert(clientIds.map((c) => ({ module_id: moduleId, client_id: c })))
    if (error) throw error
  }
}

/** Progreso de todos los clientes (para "visto por N"). */
export async function allProgress(): Promise<LessonProgress[]> {
  const { data, error } = await supabase.from('academy_progress').select('*')
  if (error) throw error
  return (data ?? []) as LessonProgress[]
}

// ---- Cliente ----
export async function myProgress(clientId: string): Promise<Map<string, LessonProgress>> {
  const { data, error } = await supabase.from('academy_progress').select('*').eq('client_id', clientId)
  if (error) throw error
  return new Map(((data ?? []) as LessonProgress[]).map((p) => [p.lesson_id, p]))
}

/** Guarda posición y % visto; marca completada al pasar del umbral. */
export async function saveProgress(clientId: string, lessonId: string, positionS: number, durationS: number | null, forceComplete?: boolean): Promise<LessonProgress> {
  const { data: cur } = await supabase.from('academy_progress').select('*').eq('client_id', clientId).eq('lesson_id', lessonId).maybeSingle()
  const prev = cur as LessonProgress | null
  const pct = durationS && durationS > 0 ? Math.min(100, Math.round((positionS / durationS) * 100)) : prev?.pct ?? 0
  const completed = forceComplete === true ? true : forceComplete === false ? false : (prev?.completed ?? false) || pct >= COMPLETE_PCT
  const row = {
    client_id: clientId,
    lesson_id: lessonId,
    seconds_watched: Math.max(prev?.seconds_watched ?? 0, Math.round(positionS)),
    last_position_s: Math.round(positionS),
    pct: Math.max(prev?.pct ?? 0, pct),
    completed,
    completed_at: completed ? prev?.completed_at ?? new Date().toISOString() : null,
    updated_at: new Date().toISOString(),
  }
  const { data, error } = await supabase.from('academy_progress').upsert(row, { onConflict: 'client_id,lesson_id' }).select('*').single()
  if (error) throw error
  return data as LessonProgress
}

export function fmtDuration(s: number | null): string {
  if (!s) return ''
  const m = Math.floor(s / 60)
  const r = s % 60
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}:${String(r).padStart(2, '0')}`
}
