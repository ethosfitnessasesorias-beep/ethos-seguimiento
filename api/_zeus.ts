// Avisos de Zeus desde el servidor (los llama dispatch.ts en cada pasada del cron):
//  - Logro nuevo o subida de rango → aviso al móvil aunque la app esté cerrada.
//  - Domingo por la tarde → resumen de la semana (aviso + mensaje en la app).
//  - Deja calculados los rayos del mes de cada cliente (clasificación).
// El cálculo es el mismo que el de la app (src/lib/logrosCore.ts).
//
// Para que aguante con muchos clientes NO se recalcula a todo el mundo cada
// hora: solo a quien ha registrado algo desde la última pasada (más quien
// cumple meses hoy y unos pocos pendientes de primera revisión). El estado
// vive en la tabla client_state (columna `server`, que el cliente no puede tocar).
import { computeProgreso, loadLogrosDataWith, rayosDesde, resumenSemana, RANGOS } from '../src/lib/logrosCore.js'

// "experiencia" está publicada para todos desde el 2026-12-15. (true = solo cuentas de pruebas.)
export const SOLO_PRUEBAS = false
const NUEVOS_POR_PASADA = 10

export interface ServerState {
  logros_notified?: string[]
  rango_notified?: string
  weekly_sent?: string
  mes?: { m: string; r: number } // rayos ganados en el mes `m` (AAAA-MM)
  rango?: string
}

interface Ctx {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any
  today: string
  hhmm: string
  weekday: number // 0 = lunes … 6 = domingo
  withinBudget: () => boolean
  sendPush: (clientId: string, title: string, body: string) => Promise<number>
  errors: string[]
}
interface Cliente { id: string; full_name: string | null; start_date: string | null; created_at: string; target_weight: number | null; current_weight: number | null }

/** Calcula y guarda rayos del mes y rango de un cliente. Devuelve el estado nuevo. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function refrescarCliente(supabase: any, p: Cliente, today: string, prev: ServerState, extra: (data: Awaited<ReturnType<typeof loadLogrosDataWith>>, prog: ReturnType<typeof computeProgreso>, next: ServerState) => Promise<void> = async () => {}): Promise<ServerState> {
  const data = await loadLogrosDataWith(supabase, p)
  const prog = computeProgreso(data, today)
  const next: ServerState = { ...prev, mes: { m: today.slice(0, 7), r: rayosDesde(data, today.slice(0, 8) + '01', today) }, rango: prog.rango.id }
  await extra(data, prog, next)
  const { error } = await supabase.from('client_state').upsert({ client_id: p.id, server: next }, { onConflict: 'client_id' })
  if (error) throw new Error(error.message)
  return next
}

export async function zeusTick(c: Ctx): Promise<{ logros: number; resumenes: number; revisados: number }> {
  const out = { logros: 0, resumenes: 0, revisados: 0 }
  const hourly = Number(c.hhmm.slice(3, 5)) < 15 // el cron pasa cada ~15 min: una vez por hora
  const sundayEvening = c.weekday === 6 && c.hhmm >= '19:00'
  if (!hourly && !sundayEvening) return out

  let q = c.supabase.from('profiles').select('id, full_name, start_date, created_at, target_weight, current_weight').eq('role', 'client').eq('status', 'active')
  if (SOLO_PRUEBAS) q = q.eq('beta', true)
  const { data: clients, error } = await q
  if (error) { c.errors.push(`zeus clientes: ${error.message}`); return out }
  const all = (clients ?? []) as Cliente[]
  if (!all.length) return out
  const ids = all.map((p) => p.id)

  const { data: states, error: e2 } = await c.supabase.from('client_state').select('client_id, server').in('client_id', ids)
  if (e2) { c.errors.push(`zeus estado (¿falta ejecutar el SQL v42?): ${e2.message}`); return out }
  const state = new Map<string, ServerState>((states ?? []).map((s: { client_id: string; server: ServerState }) => [s.client_id, s.server ?? {}]))

  // ¿Quién ha registrado algo en la última hora y pico?
  const todo = new Set<string>()
  if (hourly) {
    const since = new Date(Date.now() - 80 * 60000).toISOString()
    const recent = async (table: string, col: string) => {
      try {
        const { data } = await c.supabase.from(table).select('client_id').gte(col, since).in('client_id', ids).limit(2000)
        for (const r of data ?? []) todo.add(r.client_id as string)
      } catch { /* una tabla que falle no para el resto */ }
    }
    await Promise.all([
      recent('workout_logs', 'finished_at'), recent('weight_logs', 'created_at'), recent('perimeter_logs', 'created_at'),
      recent('progress_photos', 'created_at'), recent('step_logs', 'created_at'), recent('form_submissions', 'created_at'),
      recent('academy_progress', 'updated_at'),
    ])
    // Logros de fidelidad: quien cumple meses hoy (una vez, por la mañana).
    if (c.hhmm >= '09:00' && c.hhmm < '10:00') {
      for (const p of all) if ((p.start_date ?? p.created_at).slice(8, 10) === c.today.slice(8, 10)) todo.add(p.id)
    }
    // Primera revisión (o mes nuevo): unos pocos por pasada, hasta ponerse al día.
    let n = 0
    for (const p of all) {
      if (n >= NUEVOS_POR_PASADA) break
      const s = state.get(p.id)
      if (!s?.logros_notified || s.mes?.m !== c.today.slice(0, 7)) { if (!todo.has(p.id)) n++; todo.add(p.id) }
    }
  }
  const weekly = new Set<string>()
  if (sundayEvening) for (const p of all) if (state.get(p.id)?.weekly_sent !== c.today) weekly.add(p.id)

  for (const p of all) {
    if (!todo.has(p.id) && !weekly.has(p.id)) continue
    if (!c.withinBudget()) break
    try {
      const prev = state.get(p.id) ?? {}
      const name = (p.full_name ?? '').trim().split(/\s+/)[0] || ''
      await refrescarCliente(c.supabase, p, c.today, prev, async (data, prog, next) => {
        const done = prog.logros.filter((l) => l.done)
        if (!prev.logros_notified) {
          // Primera vez: se apunta lo que ya tiene, sin avisar.
        } else {
          const fresh = done.filter((l) => !prev.logros_notified!.includes(l.id))
          if (fresh.length) {
            const title = fresh.length === 1 ? `🏆 ¡Nuevo logro${name ? ', ' + name : ''}!` : `🏆 ¡${fresh.length} logros nuevos!`
            const body = fresh.length === 1
              ? `${fresh[0].title}: ${fresh[0].desc}.${fresh[0].gift ? ' 🎁 Incluye un regalo: entra y solicítalo.' : ''}`
              : `${fresh.slice(0, 3).map((l) => l.title).join(', ')}${fresh.length > 3 ? '…' : ''}. Entra para verlos.`
            await c.sendPush(p.id, title, body)
            out.logros++
          }
          const before = RANGOS.findIndex((r) => r.id === prev.rango_notified)
          const now = RANGOS.findIndex((r) => r.id === prog.rango.id)
          if (now > before && before >= 0) {
            await c.sendPush(p.id, prog.rango.id === 'olimpico' ? '⚡ ¡Zeus asciende al Olimpo!' : '⚡ ¡Zeus ha evolucionado!', `Ahora eres ${prog.rango.name}. Entra en la app para ver la evolución.`)
            out.logros++
          }
        }
        next.logros_notified = Array.from(new Set([...(prev.logros_notified ?? []), ...done.map((l) => l.id)]))
        next.rango_notified = prog.rango.id

        if (weekly.has(p.id)) {
          const r = resumenSemana(data, c.today)
          const peso = r.pesoCambio == null ? 'sin pesaje' : `${r.pesoCambio > 0 ? '+' : r.pesoCambio < 0 ? '−' : ''}${String(Math.abs(r.pesoCambio)).replace('.', ',')} kg`
          const corto = [peso, `${r.records} ${r.records === 1 ? 'récord' : 'récords'}`, r.total ? `${r.pct} % del plan` : null, `+${r.rayos} rayos`].filter(Boolean).join(' · ')
          await c.sendPush(p.id, '📊 Tu semana en Ethos', corto)
          await c.supabase.from('messages').insert({ client_id: p.id, body: `📊 Resumen de tu semana${name ? ', ' + name : ''}: ${corto}.\n\nZeus dice: ${r.texto}`, send_date: c.today, notified_at: new Date().toISOString() })
          next.weekly_sent = c.today
          out.resumenes++
        }
      })
      out.revisados++
    } catch (e) {
      c.errors.push(`zeus ${p.id}: ${e instanceof Error ? e.message : e}`)
    }
  }
  return out
}
