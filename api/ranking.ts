// Clasificación del mes por RAYOS entre los clientes de un mismo entrenador.
// - Entran todos sus clientes activos, con su nombre (los rayos premian
//   cumplir el plan y registrar, no quién levanta más).
// - Activa por defecto; el entrenador puede apagarla (ranking_enabled = false).
import { createClient } from '@supabase/supabase-js'
import { computeProgreso, loadLogrosDataWith, rayosDesde } from '../src/lib/logrosCore.js'

declare const process: { env: Record<string, string | undefined> }
export const config = { maxDuration: 60 }

interface Req { headers: Record<string, string | undefined> }
interface Res { status: (n: number) => Res; json: (b: unknown) => void }

// Mientras "experiencia" esté en pruebas, solo cuentan las cuentas de pruebas.
const SOLO_PRUEBAS = true
const MAX_CLIENTES = 60

/** "Miquel Martínez Galván" → "Miquel M." */
function corto(full: string | null): string {
  const w = (full ?? '').trim().split(/\s+/).filter(Boolean)
  if (!w.length) return 'Cliente'
  return w.length > 1 ? `${w[0]} ${w[1][0].toUpperCase()}.` : w[0]
}
function madridToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
}

export default async function handler(req: Req, res: Res) {
  const supabase = createClient(process.env.SUPABASE_URL as string, process.env.SUPABASE_SERVICE_ROLE_KEY as string, { auth: { persistSession: false } })
  const auth = req.headers['authorization']
  if (!auth?.startsWith('Bearer ')) return res.status(401).json({ error: 'Sesión no encontrada.' })
  const { data: u } = await supabase.auth.getUser(auth.slice(7))
  if (!u.user) return res.status(401).json({ error: 'Sesión no válida.' })
  const { data: me } = await supabase.from('profiles').select('id, role, trainer_id').eq('id', u.user.id).maybeSingle()
  if (!me) return res.status(404).json({ error: 'Sin ficha.' })
  const isTrainer = me.role === 'trainer'
  const trainerId = isTrainer ? me.id : me.trainer_id
  if (!trainerId) return res.status(200).json({ enabled: false })

  const { data: tu } = await supabase.auth.admin.getUserById(trainerId)
  const enabled = (tu?.user?.user_metadata as Record<string, unknown> | undefined)?.ranking_enabled !== false
  if (!enabled && !isTrainer) return res.status(200).json({ enabled: false })

  const today = madridToday()
  const monthStart = today.slice(0, 8) + '01'
  let q = supabase.from('profiles').select('id, full_name, start_date, created_at, target_weight, current_weight, beta').eq('role', 'client').eq('status', 'active').eq('trainer_id', trainerId)
  if (SOLO_PRUEBAS) q = q.eq('beta', true)
  const { data: clients } = await q.limit(MAX_CLIENTES)

  const started = Date.now()
  const rows: { id: string; name: string; rayos: number; rango: string }[] = []
  for (const c of clients ?? []) {
    if (Date.now() - started > 40000) break
    try {
      const data = await loadLogrosDataWith(supabase, c)
      rows.push({ id: c.id, name: corto(c.full_name), rayos: rayosDesde(data, monthStart, today), rango: computeProgreso(data, today).rango.id })
    } catch { /* un cliente con datos raros no rompe la clasificación */ }
  }
  const ranked = rows.sort((a, b) => b.rayos - a.rayos || a.name.localeCompare(b.name))
  const entries = ranked.map((r, i) => ({ pos: i + 1, name: r.name, rayos: r.rayos, rango: r.rango, me: r.id === me.id }))
  if (isTrainer) return res.status(200).json({ enabled, month: monthStart, entries })
  const mine = entries.find((e) => e.me) ?? null
  return res.status(200).json({ enabled, month: monthStart, total: entries.length, me: mine, top: entries.slice(0, 5) })
}
