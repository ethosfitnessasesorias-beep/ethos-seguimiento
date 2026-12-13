// Copia de seguridad de la base de datos (el plan gratuito de Supabase no hace copias).
//  - Exporta TODAS las tablas (y la lista de cuentas) a un archivo .json.gz.
//  - Lo guarda en un almacén privado ("backups") y conserva las últimas 14.
//  - Los lunes lo envía por correo al entrenador principal, para que haya
//    una copia fuera de Supabase.
// La llama el cron (a través de dispatch, de madrugada) o un entrenador desde
// Ajustes → Copia de seguridad ("?manual=1", devuelve un enlace de descarga).
// No incluye los archivos (fotos, documentos, vídeos): solo los datos.
import { createClient } from '@supabase/supabase-js'

declare const process: { env: Record<string, string | undefined> }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
declare const Buffer: any
export const config = { maxDuration: 60 }

interface Req { headers: Record<string, string | undefined>; url?: string }
interface Res { status: (n: number) => Res; json: (b: unknown) => void }

const BUCKET = 'backups'
const KEEP = 14
const MAX_EMAIL_BYTES = 15 * 1024 * 1024
// Por si no se pudiera leer la lista de tablas del servidor.
const TABLES = ['profiles', 'weight_logs', 'perimeter_logs', 'progress_photos', 'form_submissions', 'events', 'program_templates', 'documents', 'messages', 'message_schedules', 'gift_claims', 'invites', 'schedule_sends', 'push_subscriptions', 'client_notes', 'document_folders', 'client_checklists', 'custom_forms', 'photo_folders', 'agenda_reminders', 'step_logs', 'client_offers', 'client_logs', 'exercises', 'routines', 'routine_days', 'routine_items', 'routine_sets', 'workout_logs', 'set_logs', 'academy_modules', 'academy_lessons', 'academy_module_clients', 'academy_progress', 'client_state']

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}
function madrid(): { date: string; weekday: number } {
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  const [y, m, d] = date.split('-').map(Number)
  return { date, weekday: (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7 }
}

export default async function handler(req: Req, res: Res) {
  const url = process.env.SUPABASE_URL as string
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY as string
  const supabase = createClient(url, key, { auth: { persistSession: false } })

  // Autorización: cron (CRON_SECRET) o un entrenador con sesión válida.
  const auth = req.headers['authorization']
  const secret = process.env.CRON_SECRET
  let byCron = false, byTrainer = false
  if (secret && auth && safeEqual(auth, `Bearer ${secret}`)) byCron = true
  else if (auth?.startsWith('Bearer ')) {
    const { data } = await supabase.auth.getUser(auth.slice(7))
    if (data.user) {
      const { data: prof } = await supabase.from('profiles').select('role').eq('id', data.user.id).maybeSingle()
      if (prof?.role === 'trainer') byTrainer = true
    }
  }
  if (!byCron && !byTrainer) return res.status(401).json({ error: 'no autorizado' })
  const manual = byTrainer && (req.url ?? '').includes('manual=1')
  const listOnly = byTrainer && (req.url ?? '').includes('list=1')

  try {
    // Almacén privado (se crea la primera vez).
    const { data: buckets } = await supabase.storage.listBuckets()
    if (!buckets?.some((b) => b.name === BUCKET)) await supabase.storage.createBucket(BUCKET, { public: false })
    const { data: files } = await supabase.storage.from(BUCKET).list('', { limit: 100, sortBy: { column: 'name', order: 'desc' } })
    const existing = (files ?? []).filter((f) => f.name.endsWith('.json.gz'))
    if (listOnly) return res.status(200).json({ ok: true, copias: existing.slice(0, KEEP).map((f) => ({ name: f.name, size: (f.metadata as { size?: number } | null)?.size ?? null })) })

    const { date, weekday } = madrid()
    const name = `ethos-${date}.json.gz`
    const already = existing.some((f) => f.name === name)
    // El cron llama varias veces de madrugada: una copia al día basta.
    if (already && !manual) return res.status(200).json({ ok: true, skipped: true, name })

    // Lista de tablas: la que publica el servidor (así entran también las nuevas).
    let tables = TABLES
    try {
      const r = await fetch(`${url}/rest/v1/`, { headers: { apikey: key, Authorization: `Bearer ${key}` } })
      const spec = (await r.json()) as { paths?: Record<string, unknown> }
      const found = Object.keys(spec.paths ?? {}).map((p) => p.slice(1)).filter((p) => p && !p.startsWith('rpc/'))
      if (found.length) tables = Array.from(new Set([...found, ...TABLES]))
    } catch { /* se usa la lista fija */ }

    const started = Date.now()
    const dump: Record<string, unknown[]> = {}
    const counts: Record<string, number> = {}
    const errors: string[] = []
    for (const t of tables) {
      const rows: unknown[] = []
      let ordered = true
      for (let from = 0; ; from += 1000) {
        if (Date.now() - started > 45000) { errors.push(`${t}: sin tiempo (copia incompleta)`); break }
        let q = supabase.from(t).select('*').range(from, from + 999)
        if (ordered) q = q.order('id')
        const { data, error } = await q
        if (error) {
          if (ordered && from === 0) { ordered = false; from -= 1000; continue } // tabla sin columna id
          errors.push(`${t}: ${error.message}`); break
        }
        rows.push(...(data ?? []))
        if ((data ?? []).length < 1000) break
      }
      dump[t] = rows
      counts[t] = rows.length
    }
    // Cuentas (sin contraseñas: Supabase no las entrega; al restaurar se restablecen).
    const users: unknown[] = []
    for (let page = 1; page <= 20; page++) {
      const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 })
      if (error) { errors.push(`cuentas: ${error.message}`); break }
      users.push(...data.users.map((u) => ({ id: u.id, email: u.email, created_at: u.created_at, last_sign_in_at: u.last_sign_in_at, user_metadata: u.user_metadata })))
      if (data.users.length < 1000) break
    }
    counts['(cuentas)'] = users.length

    const { gzipSync } = (await import('node:zlib' as string)) as { gzipSync: (b: string) => Uint8Array }
    const gz = gzipSync(JSON.stringify({ app: 'ethos-seguimiento', created_at: new Date().toISOString(), counts, errors, auth_users: users, tables: dump }))
    const { error: upErr } = await supabase.storage.from(BUCKET).upload(name, gz, { contentType: 'application/gzip', upsert: true })
    if (upErr) throw new Error(`guardar: ${upErr.message}`)

    // Se conservan las últimas KEEP copias.
    const old = existing.map((f) => f.name).filter((n) => n !== name).sort().reverse().slice(KEEP - 1)
    if (old.length) await supabase.storage.from(BUCKET).remove(old)

    // Correo semanal (lunes) o la primera copia: una copia fuera de Supabase.
    let emailed: string | null = null
    if (!manual && (weekday === 0 || existing.length === 0) && process.env.RESEND_API_KEY) {
      try {
        let to = process.env.BACKUP_EMAIL ?? null
        if (!to) {
          const { data: owner } = await supabase.from('profiles').select('id').eq('role', 'trainer').order('created_at', { ascending: true }).limit(1).maybeSingle()
          if (owner) to = (await supabase.auth.admin.getUserById(owner.id)).data.user?.email ?? null
        }
        if (to) {
          const total = Object.entries(counts).map(([k, v]) => `${k}: ${v}`).join('\n')
          const fits = gz.length <= MAX_EMAIL_BYTES
          const text = `Copia de seguridad de ETHOS Seguimiento del ${date}.\n\n${fits ? 'Va adjunta a este correo. Guárdala en tu Drive o en tu ordenador.' : 'Pesa demasiado para adjuntarla: descárgala desde la app (Ajustes → Copia de seguridad).'}\n\nContiene los datos de la app (no las fotos ni los documentos).${errors.length ? `\n\nAVISOS:\n${errors.join('\n')}` : ''}\n\nRegistros por tabla:\n${total}`
          const r = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ from: process.env.RESEND_FROM || 'ETHOS GYM <onboarding@resend.dev>', to, subject: `ETHOS · Copia de seguridad ${date}`, text, attachments: fits ? [{ filename: name, content: Buffer.from(gz).toString('base64') }] : undefined }),
          })
          if (!r.ok) errors.push(`correo: ${r.status} ${(await r.text()).slice(0, 200)}`)
          else emailed = to.replace(/^(.).*(@.*)$/, '$1***$2')
        }
      } catch (e) { errors.push(`correo: ${e instanceof Error ? e.message : e}`) }
    }

    let link: string | null = null
    if (manual) link = (await supabase.storage.from(BUCKET).createSignedUrl(name, 600, { download: name })).data?.signedUrl ?? null
    const rows = Object.values(counts).reduce((a, b) => a + b, 0)
    return res.status(200).json({ ok: true, name, bytes: gz.length, rows, tables: tables.length, emailed, link, errors, ms: Date.now() - started })
  } catch (e) {
    return res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) })
  }
}
