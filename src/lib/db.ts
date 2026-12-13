import { supabase } from './supabase'

// ---- Tipos de la base de datos ----
export type Role = 'trainer' | 'client'

export interface Profile {
  id: string
  role: Role
  full_name: string | null
  email: string | null
  plan: string | null
  phone: string | null
  city: string | null
  age: number | null
  sex: string | null // 'male' | 'female'
  height_cm: number | null
  current_weight: number | null
  target_weight: number | null
  injuries: string | null
  pathologies: string | null
  main_goal: string | null
  adherence: number | null
  messages_read_until: string | null
  trainer_id: string | null
  contract_signed_at: string | null
  contract_signature_name: string | null
  contract_dni: string | null
  contract_version: string | null
  status: string | null // 'active' | 'inactive'
  deactivated_at: string | null
  start_date: string | null // fecha real de alta (para los regalos)
  birth_date: string | null
  pay_amount: number | null // importe del cobro (€)
  pay_every_months: number | null // cada cuántos meses se cobra
  pay_next_date: string | null // fecha del próximo cobro
  last_physique_review: string | null // última valoración de cambio físico
  beta: boolean | null // cuenta de pruebas: ve las funciones en desarrollo
  created_at: string
}

export type ClientStatus = 'active' | 'inactive'

/** Activa o desactiva el modo pruebas de una cuenta. */
export async function setBeta(id: string, beta: boolean): Promise<void> {
  const { error } = await supabase.from('profiles').update({ beta }).eq('id', id)
  if (error) throw error
}

export interface WeightLog {
  id: string
  client_id: string
  log_date: string
  weight: number
  created_at: string
}

export interface PerimeterLog {
  id: string
  client_id: string
  log_date: string
  cintura: number | null
  cadera: number | null
  pecho: number | null
  brazo: number | null // brazo derecho (columna histórica)
  brazo_izq: number | null
  pierna: number | null // pierna derecha (columna histórica)
  pierna_izq: number | null
  cuello: number | null
  created_at: string
}

export const PERIMETER_FIELDS = [
  { key: 'cuello', label: 'Cuello' },
  { key: 'pecho', label: 'Pecho' },
  { key: 'cintura', label: 'Cintura' },
  { key: 'cadera', label: 'Cadera' },
  { key: 'brazo', label: 'Brazo derecho' },
  { key: 'brazo_izq', label: 'Brazo izquierdo' },
  { key: 'pierna', label: 'Pierna derecha' },
  { key: 'pierna_izq', label: 'Pierna izquierda' },
] as const

// ---- Perfil ----
export async function getProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
  if (error) throw error
  return data
}

export async function upsertProfile(p: Partial<Profile> & { id: string; role: Role }) {
  const { error } = await supabase.from('profiles').upsert(p)
  if (error) throw error
}

export async function updateProfile(id: string, patch: Partial<Profile>) {
  const { error } = await supabase.from('profiles').update(patch).eq('id', id)
  if (error) throw error
}

// ---- Clientes (vista entrenador) ----
// Solo los clientes asignados al entrenador que ha iniciado sesión.
// Por defecto, solo los ACTIVOS (los dashboards no cuentan a los inactivos).
export async function listClients(status: ClientStatus | 'all' = 'active'): Promise<Profile[]> {
  const { data: u } = await supabase.auth.getUser()
  const uid = u.user?.id
  let q = supabase.from('profiles').select('*').eq('role', 'client')
  if (uid) q = q.eq('trainer_id', uid)
  const { data, error } = await q.order('full_name', { ascending: true })
  if (error) throw error
  const rows = data ?? []
  if (status === 'all') return rows
  return rows.filter((c) => (c.status ?? 'active') === status)
}

// Nombre y WhatsApp del entrenador del cliente actual (para el botón de chat).
export async function getMyTrainer(): Promise<{ full_name: string | null; phone: string | null } | null> {
  const { data, error } = await supabase.rpc('get_my_trainer')
  if (error) throw error
  const row = Array.isArray(data) ? data[0] : data
  return row ? { full_name: row.full_name ?? null, phone: row.phone ?? null } : null
}

// Construye un enlace de WhatsApp a partir de un teléfono (España por defecto).
export function whatsappLink(phone: string | null | undefined, text?: string): string | null {
  if (!phone) return null
  let digits = phone.replace(/[^\d]/g, '')
  if (!digits) return null
  // Si son 9 dígitos (móvil español sin prefijo), anteponemos 34.
  if (digits.length === 9) digits = '34' + digits
  const base = `https://wa.me/${digits}`
  return text ? `${base}?text=${encodeURIComponent(text)}` : base
}

// Suma meses a una fecha ISO (para el ciclo de cobros).
export function isoAddMonths(iso: string, months: number): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  dt.setMonth(dt.getMonth() + months)
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
}

// Marca el cobro como hecho: pasa la fecha al siguiente ciclo (o la limpia si es un cobro único).
export async function markClientPaid(c: Profile): Promise<void> {
  if (!c.pay_next_date) return
  const next = c.pay_every_months ? isoAddMonths(c.pay_next_date, c.pay_every_months) : null
  await updateProfile(c.id, { pay_next_date: next })
}

// Da de baja / reactiva a un cliente sin borrar sus datos.
export async function setClientStatus(clientId: string, status: ClientStatus): Promise<void> {
  const { error } = await supabase
    .from('profiles')
    .update({ status, deactivated_at: status === 'inactive' ? new Date().toISOString() : null })
    .eq('id', clientId)
  if (error) throw error
}

// Elimina DEFINITIVAMENTE al cliente y todos sus datos (irreversible).
export async function deleteClientPermanently(clientId: string): Promise<void> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new Error('Sesión no encontrada. Vuelve a iniciar sesión.')
  const res = await fetch('/api/delete-client', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ client_id: clientId }),
  })
  const out = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string }
  if (!res.ok || !out.ok) throw new Error(out.error || 'No se pudo eliminar el cliente.')
}

// ---- Peso ----
export async function listWeights(clientId: string): Promise<WeightLog[]> {
  const { data, error } = await supabase
    .from('weight_logs')
    .select('*')
    .eq('client_id', clientId)
    .order('log_date', { ascending: true })
  if (error) throw error
  return data ?? []
}

export async function addWeight(clientId: string, weight: number, logDate?: string) {
  const { error } = await supabase.from('weight_logs').insert({
    client_id: clientId,
    weight,
    ...(logDate ? { log_date: logDate } : {}),
  })
  if (error) throw error
  // Mantiene el "peso actual" del perfil sincronizado con el último registro.
  await supabase.from('profiles').update({ current_weight: weight }).eq('id', clientId)
}

// Edita un registro de peso (valor y/o fecha) y resincroniza el peso actual.
export async function updateWeight(id: string, clientId: string, weight: number, logDate?: string) {
  const patch: { weight: number; log_date?: string } = { weight }
  if (logDate) patch.log_date = logDate
  const { error } = await supabase.from('weight_logs').update(patch).eq('id', id)
  if (error) throw error
  const { data } = await supabase
    .from('weight_logs')
    .select('weight')
    .eq('client_id', clientId)
    .order('log_date', { ascending: true })
  const rows = data ?? []
  const latest = rows.length ? Number(rows[rows.length - 1].weight) : null
  await supabase.from('profiles').update({ current_weight: latest }).eq('id', clientId)
}

// Borra un registro de peso y recalcula el "peso actual" del perfil.
export async function deleteWeight(id: string, clientId: string) {
  const { error } = await supabase.from('weight_logs').delete().eq('id', id)
  if (error) throw error
  const { data } = await supabase
    .from('weight_logs')
    .select('weight')
    .eq('client_id', clientId)
    .order('log_date', { ascending: true })
  const rows = data ?? []
  const latest = rows.length ? Number(rows[rows.length - 1].weight) : null
  await supabase.from('profiles').update({ current_weight: latest }).eq('id', clientId)
}

// ---- Pasos (promedio diario) ----
export interface StepLog {
  id: string
  client_id: string
  log_date: string
  steps: number
  created_at: string
}

export async function listSteps(clientId: string): Promise<StepLog[]> {
  const { data, error } = await supabase
    .from('step_logs')
    .select('*')
    .eq('client_id', clientId)
    .order('log_date', { ascending: true })
  if (error) throw error
  return data ?? []
}

export async function addStep(clientId: string, steps: number, logDate?: string) {
  const { error } = await supabase.from('step_logs').insert({
    client_id: clientId,
    steps,
    ...(logDate ? { log_date: logDate } : {}),
  })
  if (error) throw error
}

export async function updateStep(id: string, steps: number, logDate?: string) {
  const patch: { steps: number; log_date?: string } = { steps }
  if (logDate) patch.log_date = logDate
  const { error } = await supabase.from('step_logs').update(patch).eq('id', id)
  if (error) throw error
}

export async function deleteStep(id: string) {
  const { error } = await supabase.from('step_logs').delete().eq('id', id)
  if (error) throw error
}

// ---- Perímetros ----
export async function listPerimeters(clientId: string): Promise<PerimeterLog[]> {
  const { data, error } = await supabase
    .from('perimeter_logs')
    .select('*')
    .eq('client_id', clientId)
    .order('log_date', { ascending: true })
  if (error) throw error
  return data ?? []
}

export async function addPerimeters(
  clientId: string,
  values: Partial<Record<(typeof PERIMETER_FIELDS)[number]['key'], number>>,
  logDate?: string,
) {
  const { error } = await supabase
    .from('perimeter_logs')
    .insert({ client_id: clientId, ...(logDate ? { log_date: logDate } : {}), ...values })
  if (error) throw error
}

export async function deletePerimeter(id: string) {
  const { error } = await supabase.from('perimeter_logs').delete().eq('id', id)
  if (error) throw error
}

export async function updatePerimeter(
  id: string,
  values: Partial<Record<(typeof PERIMETER_FIELDS)[number]['key'], number | null>>,
  logDate?: string,
) {
  const { error } = await supabase
    .from('perimeter_logs')
    .update({ ...values, ...(logDate ? { log_date: logDate } : {}) })
    .eq('id', id)
  if (error) throw error
}

// ---- Fotos de progreso ----
export const PHOTO_BUCKET = 'progress-photos'

export interface ProgressPhoto {
  id: string
  client_id: string
  log_date: string
  storage_path: string
  thumb_path: string | null // miniatura comprimida para la cuadrícula
  folder_id: string | null
  created_at: string
}

export interface PhotoWithUrl extends ProgressPhoto {
  url: string | null
  thumbUrl: string | null
}

export interface PhotoFolder {
  id: string
  client_id: string
  name: string
  created_at: string
}

export async function listPhotoFolders(clientId: string): Promise<PhotoFolder[]> {
  const { data, error } = await supabase
    .from('photo_folders')
    .select('*')
    .eq('client_id', clientId)
    .order('name', { ascending: true })
  if (error) throw error
  return (data ?? []) as PhotoFolder[]
}

export async function createPhotoFolder(clientId: string, name: string): Promise<string> {
  const { data, error } = await supabase.from('photo_folders').insert({ client_id: clientId, name: name.trim() }).select('id').single()
  if (error) throw error
  return (data as { id: string }).id
}

export async function deletePhotoFolder(id: string): Promise<void> {
  const { error } = await supabase.from('photo_folders').delete().eq('id', id)
  if (error) throw error
}

export async function movePhoto(photoId: string, folderId: string | null): Promise<void> {
  const { error } = await supabase.from('progress_photos').update({ folder_id: folderId }).eq('id', photoId)
  if (error) throw error
}

export async function listPhotos(clientId: string): Promise<PhotoWithUrl[]> {
  const { data, error } = await supabase
    .from('progress_photos')
    .select('*')
    .eq('client_id', clientId)
    .order('log_date', { ascending: true })
  if (error) throw error
  const rows = (data ?? []) as ProgressPhoto[]
  if (rows.length === 0) return []
  const paths = [
    ...rows.map((r) => r.storage_path),
    ...rows.filter((r) => r.thumb_path).map((r) => r.thumb_path as string),
  ]
  const { data: signed } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrls(paths, 21600)
  const urlByPath = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]))
  return rows.map((r) => ({
    ...r,
    url: urlByPath.get(r.storage_path) ?? null,
    thumbUrl: r.thumb_path ? urlByPath.get(r.thumb_path) ?? null : null,
  }))
}

// Reescala una imagen en el navegador y la devuelve como JPEG comprimido.
// Devuelve null si el formato no se puede decodificar (se sube el original).
async function resizeToJpeg(file: File, maxSide: number, quality: number): Promise<Blob | null> {
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
    const w = Math.max(1, Math.round(bitmap.width * scale))
    const h = Math.max(1, Math.round(bitmap.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.drawImage(bitmap, 0, 0, w, h)
    bitmap.close()
    return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
  } catch {
    return null
  }
}

export async function addPhoto(clientId: string, file: File, folderId?: string | null, logDate?: string): Promise<void> {
  const id = crypto.randomUUID()
  // Comprime la foto (máx. 1920 px) y genera una miniatura para la cuadrícula:
  // pasa de varios MB a unos cientos de KB y la galería carga al instante.
  const full = await resizeToJpeg(file, 1600, 0.78)
  const thumb = await resizeToJpeg(file, 420, 0.7)
  const ext = full ? 'jpg' : (file.name.split('.').pop() || 'jpg').toLowerCase()
  const path = `${clientId}/${id}.${ext}`
  const { error: upErr } = await supabase.storage
    .from(PHOTO_BUCKET)
    .upload(path, full ?? file, { contentType: full ? 'image/jpeg' : file.type || 'image/jpeg', upsert: false })
  if (upErr) throw upErr
  let thumbPath: string | null = null
  if (thumb) {
    thumbPath = `${clientId}/${id}_thumb.jpg`
    const { error: tErr } = await supabase.storage
      .from(PHOTO_BUCKET)
      .upload(thumbPath, thumb, { contentType: 'image/jpeg', upsert: false })
    if (tErr) thumbPath = null
  }
  const { error } = await supabase
    .from('progress_photos')
    .insert({ client_id: clientId, storage_path: path, thumb_path: thumbPath, folder_id: folderId ?? null, ...(logDate ? { log_date: logDate } : {}) })
  if (error) throw error
}

export async function deletePhoto(photo: ProgressPhoto): Promise<void> {
  const toRemove = [photo.storage_path, ...(photo.thumb_path ? [photo.thumb_path] : [])]
  await supabase.storage.from(PHOTO_BUCKET).remove(toRemove)
  const { error } = await supabase.from('progress_photos').delete().eq('id', photo.id)
  if (error) throw error
}
