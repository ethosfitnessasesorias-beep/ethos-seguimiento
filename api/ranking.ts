// Clasificación del mes por RAYOS entre los clientes de un mismo entrenador.
// - Entran todos sus clientes activos, con su nombre (los rayos premian
//   cumplir el plan y registrar, no quién levanta más).
// - Activa por defecto; el entrenador puede apagarla (ranking_enabled = false).
import { createClient } from '@supabase/supabase-js'
import { refrescarCliente, SOLO_PRUEBAS, type ServerState } from './_zeus.js'

declare const process: { env: Record<string, string | undefined> }
export const config = { maxDuration: 60 }

interface Req { headers: Record<string, string | undefined> }
interface Res { status: (n: number) => Res; json: (b: unknown) => void }

// No recalcula a nadie más que a quien la pide: los rayos del mes de cada
// cliente los deja calculados el servidor en client_state (una sola consulta).
const MAX_CLIENTES = 500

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
  const month = today.slice(0, 7)
  const monthStart = month + '-01'
  let q = supabase.from('profiles').select('id, full_name, start_date, created_at, target_weight, current_weight').eq('role', 'client').eq('status', 'active').eq('trainer_id', trainerId)
  if (SOLO_PRUEBAS) q = q.eq('beta', true)
  const { data: clients } = await q.limit(MAX_CLIENTES)
  const list = clients ?? []
  const { data: states, error: stErr } = await supabase.from('client_state').select('client_id, server').in('client_id', list.map((c) => c.id))
  if (stErr) return res.status(200).json({ enabled: false }) // tabla sin crear todavía
  const state = new Map<string, ServerState>((states ?? []).map((s) => [s.client_id as string, (s.server ?? {}) as ServerState]))

  // El cliente que la abre ve su dato al día (solo se recalcula el suyo).
  if (!isTrainer) {
    const mine = list.find((c) => c.id === me.id)
    if (mine) {
      try { state.set(mine.id, await refrescarCliente(supabase, mine, today, state.get(mine.id) ?? {})) } catch { /* se queda con el último dato */ }
    }
  }
  const rows = list.map((c) => {
    const st = state.get(c.id)
    return { id: c.id, name: corto(c.full_name), rayos: st?.mes?.m === month ? st.mes.r : 0, rango: st?.rango ?? 'mortal' }
  })
  const ranked = rows.sort((a, b) => b.rayos - a.rayos || a.name.localeCompare(b.name))
  const entries = ranked.map((r, i) => ({ pos: i + 1, name: r.name, rayos: r.rayos, rango: r.rango, me: r.id === me.id }))
  if (isTrainer) return res.status(200).json({ enabled, month: monthStart, entries })
  const mine = entries.find((e) => e.me) ?? null
  return res.status(200).json({ enabled, month: monthStart, total: entries.length, me: mine, top: entries.slice(0, 5) })
}
