import { supabase } from './supabase'
import { EXERCISE_SEED } from '../data/exerciseSeed'
import { matchExercise, type MatchResult } from './exerciseMatch'

// ============================================================
//  Catálogo de ejercicios
// ============================================================
// Cada ejercicio tiene un nombre canónico, alias (las formas en las que el
// entrenador lo ha escrito) y un medio visual. La FUENTE del medio es
// intercambiable: hoy los GIFs vienen de ExerciseGymGifsDB vía jsDelivr;
// mañana pueden ser vídeos propios en YouTube cambiando solo `media_source`
// y `media_path`, sin tocar ninguna pantalla.

export type MediaSource = 'repo' | 'youtube' | 'own' | 'none'

export interface Exercise {
  id: string
  name: string
  aliases: string[]
  muscle_group: string | null
  equipment: string | null
  slug: string | null
  media_source: MediaSource
  media_path: string | null
  created_by: string | null
  created_at: string
  /** Tipo de carga (opcional; si falta se deduce del nombre). Ver perfilEjercicio.ts */
  load_type?: 'externa' | 'corporal' | 'asistida' | null
  bw_pct?: number | null
  unilateral?: boolean | null
}

/** Versión fija del catálogo de GIFs: los archivos no se mueven. */
const GIF_BASE = 'https://cdn.jsdelivr.net/gh/JahelCuadrado/ExerciseGymGifsDB@v1.1.0/'

/** Saca el id de un enlace de YouTube (youtu.be, watch?v=, shorts/, embed/). */
export function youtubeId(url: string): string | null {
  const s = url.trim()
  if (/^[\w-]{11}$/.test(s)) return s
  const m = s.match(/(?:youtu\.be\/|v=|shorts\/|embed\/|live\/)([\w-]{11})/)
  return m ? m[1] : null
}

// Las miniaturas de YouTube tienen siempre la misma dirección: si se cambia la
// miniatura en YouTube, el móvil seguía mostrando la vieja guardada en caché.
// Con una «versión» en la dirección se pide una copia nueva: cambia sola cada
// día y, en este dispositivo, al pulsar «Actualizar miniaturas».
const THUMB_KEY = 'ethos.thumbs.v'
function thumbVersion(): string {
  const d = new Date()
  const dia = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`
  let extra = ''
  try { extra = localStorage.getItem(THUMB_KEY) ?? '' } catch { /* sin almacenamiento */ }
  return extra ? `${dia}-${extra}` : dia
}
export function youtubeThumb(id: string): string {
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg?v=${thumbVersion()}`
}
/** Fuerza a volver a descargar las miniaturas en este dispositivo. */
export function refreshThumbs(): void {
  try { localStorage.setItem(THUMB_KEY, String(Date.now())) } catch { /* sin almacenamiento */ }
  window.dispatchEvent(new Event('ethos:thumbs'))
}

export function youtubeEmbed(id: string, autoplay = false): string {
  const p = new URLSearchParams({ modestbranding: '1', rel: '0', playsinline: '1', enablejsapi: '1' })
  if (autoplay) p.set('autoplay', '1')
  return `https://www.youtube-nocookie.com/embed/${id}?${p.toString()}`
}

/** Imagen/animación del ejercicio (GIF o miniatura del vídeo), o null. */
export function exerciseImageUrl(ex: Pick<Exercise, 'media_source' | 'media_path'>): string | null {
  if (!ex.media_path) return null
  switch (ex.media_source) {
    case 'repo': return GIF_BASE + ex.media_path + (ex.media_path.endsWith('.gif') ? '' : '.gif')
    case 'youtube': { const id = youtubeId(ex.media_path); return id ? youtubeThumb(id) : null }
    case 'own': return ex.media_path
    default: return null
  }
}

/** Si el medio es un vídeo, su id de YouTube. */
export function exerciseVideoId(ex: Pick<Exercise, 'media_source' | 'media_path'>): string | null {
  if (ex.media_source !== 'youtube' || !ex.media_path) return null
  return youtubeId(ex.media_path)
}

export async function listExercises(): Promise<Exercise[]> {
  const { data, error } = await supabase.from('exercises').select('*').order('name', { ascending: true })
  if (error) throw error
  return (data ?? []) as Exercise[]
}

/**
 * Siembra el catálogo con la lista curada. Es idempotente: usa el slug
 * "seed:<nombre>" para no duplicar y respeta los alias que el entrenador
 * haya añadido después (solo suma los nuevos).
 */
export async function seedCatalog(): Promise<{ added: number; updated: number }> {
  const { data: u } = await supabase.auth.getUser()
  const existing = await listExercises()
  const bySlug = new Map(existing.filter((e) => e.slug).map((e) => [e.slug as string, e]))
  let added = 0
  let updated = 0
  const inserts: Record<string, unknown>[] = []
  for (const [name, group, gif, ...aliases] of EXERCISE_SEED) {
    const slug = `seed:${name.toLowerCase()}`
    const cur = bySlug.get(slug)
    if (!cur) {
      inserts.push({
        name, slug, muscle_group: group, aliases,
        media_source: gif ? 'repo' : 'none', media_path: gif,
        created_by: u.user?.id ?? null,
      })
      added++
    } else {
      const merged = Array.from(new Set([...(cur.aliases ?? []), ...aliases]))
      if (merged.length !== (cur.aliases ?? []).length) {
        const { error } = await supabase.from('exercises').update({ aliases: merged }).eq('id', cur.id)
        if (!error) updated++
      }
    }
  }
  for (let i = 0; i < inserts.length; i += 100) {
    const { error } = await supabase.from('exercises').insert(inserts.slice(i, i + 100))
    if (error) throw error
  }
  return { added, updated }
}

/** Guarda una forma nueva de escribir el ejercicio: la próxima vez es exacta. */
export async function addAlias(ex: Exercise, alias: string): Promise<void> {
  const a = alias.trim()
  if (!a || ex.aliases.some((x) => x.toLowerCase() === a.toLowerCase()) || ex.name.toLowerCase() === a.toLowerCase()) return
  const { error } = await supabase.from('exercises').update({ aliases: [...ex.aliases, a] }).eq('id', ex.id)
  if (error) throw error
}

export async function setExerciseMedia(id: string, source: MediaSource, path: string | null): Promise<void> {
  const { error } = await supabase.from('exercises').update({ media_source: source, media_path: path }).eq('id', id)
  if (error) throw error
}

export async function createExercise(name: string, muscleGroup: string | null, media?: { source: MediaSource; path: string | null }, alias?: string): Promise<Exercise> {
  const { data: u } = await supabase.auth.getUser()
  const { data, error } = await supabase
    .from('exercises')
    .insert({
      name: name.trim(),
      muscle_group: muscleGroup,
      aliases: alias && alias.trim().toLowerCase() !== name.trim().toLowerCase() ? [alias.trim()] : [],
      media_source: media?.source ?? 'none',
      media_path: media?.path ?? null,
      created_by: u.user?.id ?? null,
    })
    .select('*')
    .single()
  if (error) throw error
  return data as Exercise
}

/** Tipo de carga del ejercicio (peso corporal / asistida) y si es unilateral. Necesita las columnas del SQL de 2026-12-24. */
export async function setExercisePerfil(id: string, v: { load_type: 'externa' | 'corporal' | 'asistida' | null; bw_pct: number | null; unilateral: boolean | null }): Promise<void> {
  const { error } = await supabase.from('exercises').update(v).eq('id', id)
  if (error) throw new Error(/column|load_type|bw_pct|unilateral/i.test(error.message) ? 'Falta ejecutar el SQL del peso corporal en Supabase.' : error.message)
}

export async function updateExerciseName(id: string, name: string): Promise<void> {
  const { error } = await supabase.from('exercises').update({ name: name.trim() }).eq('id', id)
  if (error) throw error
}

export async function deleteExercise(id: string): Promise<void> {
  const { error } = await supabase.from('exercises').delete().eq('id', id)
  if (error) throw error
}

/** Grupos musculares tal como se escriben en la pauta → grupo del catálogo. */
const GROUP_ALIASES: Record<string, string> = {
  pecho: 'pecho', pectoral: 'pecho', pectorales: 'pecho',
  espalda: 'espalda', dorsal: 'espalda', dorsales: 'espalda', trapecio: 'trapecio',
  hombro: 'hombro', hombros: 'hombro', deltoides: 'hombro',
  biceps: 'biceps', triceps: 'triceps', antebrazo: 'antebrazo', brazos: 'biceps',
  cuadriceps: 'cuadriceps', pierna: 'cuadriceps', piernas: 'cuadriceps',
  femoral: 'femoral', isquios: 'femoral', isquiotibiales: 'femoral',
  gluteo: 'gluteo', gluteos: 'gluteo', gemelo: 'gemelo', gemelos: 'gemelo',
  abdomen: 'abdomen', abdominales: 'abdomen', core: 'abdomen', cardio: 'cardio',
}

export function normalizeGroup(g: string | null | undefined): string | null {
  if (!g) return null
  const k = g.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
  return GROUP_ALIASES[k] ?? k
}

/** Reconoce un nombre pautado contra el catálogo cargado. */
export function resolveExercise(rawName: string, catalog: Exercise[], muscleGroup?: string | null): MatchResult {
  const g = normalizeGroup(muscleGroup)
  const r = matchExercise(rawName, catalog, g)
  // Si el grupo pautado no da nada decente, probar sin filtrar.
  if (g && r.level !== 'exacto' && r.level !== 'seguro') {
    const all = matchExercise(rawName, catalog, null)
    if (all.score > r.score) return all
  }
  return r
}

export const MUSCLE_GROUPS = ['pecho', 'espalda', 'hombro', 'trapecio', 'biceps', 'triceps', 'antebrazo', 'cuadriceps', 'femoral', 'gluteo', 'gemelo', 'abdomen', 'cardio', 'otro']

// ============================================================
//  Biblioteca completa (1323 ejercicios) a demanda
// ============================================================
// El catálogo de la app son los ~138 ejercicios curados + los que crea el
// entrenador. Cuando pauta algo raro que no está, puede buscar en TODA la base
// de GIFs (API estática en español del repo). No se importan las 1323 filas a
// Supabase: solo se crea en la BD el ejercicio que elige de verdad.

export interface LibraryItem {
  name: string
  slug: string
  muscle_group: string
  media_path: string // "carpeta/archivo" sin .gif → media_source 'repo'
}

const REPO_MUSCLE_MAP: Record<string, string> = {
  pectorals: 'pecho', lats: 'espalda', 'upper-back': 'espalda', spine: 'espalda',
  delts: 'hombro', 'serratus-anterior': 'hombro', traps: 'trapecio', 'levator-scapulae': 'trapecio',
  biceps: 'biceps', triceps: 'triceps', forearms: 'antebrazo',
  quads: 'cuadriceps', hamstrings: 'femoral', glutes: 'gluteo', calves: 'gemelo',
  abs: 'abdomen', cardio: 'cardio', abductors: 'gluteo', adductors: 'cuadriceps',
}

let libraryCache: LibraryItem[] | null = null
let libraryPromise: Promise<LibraryItem[]> | null = null

/** Carga (una vez) y cachea la biblioteca completa de ejercicios del repo. */
export async function fetchFullLibrary(): Promise<LibraryItem[]> {
  if (libraryCache) return libraryCache
  if (!libraryPromise) {
    libraryPromise = (async () => {
      const res = await fetch(GIF_BASE + 'api/es/exercises.json')
      if (!res.ok) throw new Error('No se pudo cargar la biblioteca')
      const data = (await res.json()) as { exercises: { id: string; slug: string; name: string; muscle: string }[] }
      const items: LibraryItem[] = data.exercises.map((e) => ({
        name: e.name, slug: e.slug, muscle_group: REPO_MUSCLE_MAP[e.muscle] ?? 'otro', media_path: e.id,
      }))
      libraryCache = items
      return items
    })().catch((e) => { libraryPromise = null; throw e })
  }
  return libraryPromise
}

export function groupLabel(g: string | null): string {
  const L: Record<string, string> = { pecho: 'Pecho', espalda: 'Espalda', hombro: 'Hombro', trapecio: 'Trapecio', biceps: 'Bíceps', triceps: 'Tríceps', antebrazo: 'Antebrazo', cuadriceps: 'Cuádriceps', femoral: 'Femoral', gluteo: 'Glúteo', gemelo: 'Gemelo', abdomen: 'Abdomen', cardio: 'Cardio', otro: 'Otro' }
  return g ? L[g] ?? g : '—'
}
