// Clasificación del mes por RAYOS entre los clientes de un mismo entrenador.
// - Opcional: solo entra quien lo activa (ranking_optin en su cuenta).
// - Anónima para los clientes: ven alias mitológicos; el entrenador ve nombres.
// - El entrenador la enciende o apaga (ranking_enabled en su cuenta).
import { createClient } from '@supabase/supabase-js'
import { computeProgreso, loadLogrosDataWith, rayosDesde } from '../src/lib/logrosCore.js'

declare const process: { env: Record<string, string | undefined> }
export const config = { maxDuration: 60 }

interface Req { headers: Record<string, string | undefined> }
interface Res { status: (n: number) => Res; json: (b: unknown) => void }

// Mientras "experiencia" esté en pruebas, solo cuentan las cuentas de pruebas.
const SOLO_PRUEBAS = true
const MAX_CLIENTES = 60

const ALIAS = ['Ares', 'Atenea', 'Apolo', 'Artemisa', 'Hermes', 'Hera', 'Poseidón', 'Hefesto', 'Deméter', 'Dioniso', 'Perseo', 'Aquiles', 'Héctor', 'Ulises', 'Teseo', 'Hércules', 'Jasón', 'Atalanta', 'Orión', 'Pegaso', 'Hipólita', 'Leónidas', 'Áyax', 'Cástor', 'Pólux']
function alias(id: string): string {
  let h = 0
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return `${ALIAS[h % ALIAS.length]} ${10 + (h % 90)}`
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
  const enabled = (tu?.user?.user_metadata as Record<string, unknown> | undefined)?.ranking_enabled === true
  const myOptin = !isTrainer && (u.user.user_metadata as Record<string, unknown> | undefined)?.ranking_optin === true
  if (!enabled && !isTrainer) return res.status(200).json({ enabled: false })

  const today = madridToday()
  const monthStart = today.slice(0, 8) + '01'
  let q = supabase.from('profiles').select('id, full_name, start_date, created_at, target_weight, current_weight, beta').eq('role', 'client').eq('status', 'active').eq('trainer_id', trainerId)
  if (SOLO_PRUEBAS) q = q.eq('beta', true)
  const { data: clients } = await q.limit(MAX_CLIENTES)

  const started = Date.now()
  const rows: { id: string; name: string; rayos: number; rango: string; optin: boolean }[] = []
  for (const c of clients ?? []) {
    if (Date.now() - started > 40000) break
    const { data: cu } = await supabase.auth.admin.getUserById(c.id)
    const optin = (cu?.user?.user_metadata as Record<string, unknown> | undefined)?.ranking_optin === true
    // Para el cliente solo hace falta calcular a los que participan (y a él mismo).
    if (!isTrainer && !optin && c.id !== me.id) continue
    try {
      const data = await loadLogrosDataWith(supabase, c)
      rows.push({ id: c.id, name: c.full_name ?? 'Cliente', rayos: rayosDesde(data, monthStart, today), rango: computeProgreso(data, today).rango.id, optin })
    } catch { /* un cliente con datos raros no rompe la clasificación */ }
  }
  const ranked = rows.filter((r) => r.optin).sort((a, b) => b.rayos - a.rayos)
  const pos = (id: string) => ranked.findIndex((r) => r.id === id) + 1

  if (isTrainer) {
    return res.status(200).json({
      enabled, month: monthStart,
      entries: ranked.map((r, i) => ({ pos: i + 1, name: r.name, rayos: r.rayos, rango: r.rango })),
      fuera: rows.filter((r) => !r.optin).map((r) => ({ name: r.name, rayos: r.rayos, rango: r.rango })),
    })
  }
  const mine = rows.find((r) => r.id === me.id)
  return res.status(200).json({
    enabled, optedIn: myOptin, month: monthStart, total: ranked.length,
    me: mine ? { pos: myOptin ? pos(me.id) : null, rayos: mine.rayos } : null,
    top: ranked.slice(0, 10).map((r, i) => ({ pos: i + 1, alias: r.id === me.id ? 'Tú' : alias(r.id), rango: r.rango, rayos: r.rayos, me: r.id === me.id })),
  })
}
