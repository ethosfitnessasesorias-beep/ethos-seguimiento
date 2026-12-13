// Avisos de Zeus desde el servidor (los llama dispatch.ts en cada pasada del cron):
//  - Logro nuevo o subida de rango → aviso al móvil aunque la app esté cerrada.
//  - Domingo por la tarde → resumen de la semana (aviso + mensaje en la app).
// El cálculo es el mismo que el de la app (src/lib/logrosCore.ts).
import { computeProgreso, loadLogrosDataWith, resumenSemana, RANGOS } from '../src/lib/logrosCore.js'

// Mientras "experiencia" esté en pruebas, solo para las cuentas de pruebas.
const SOLO_PRUEBAS = true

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

export async function zeusTick(c: Ctx): Promise<{ logros: number; resumenes: number }> {
  const out = { logros: 0, resumenes: 0 }
  const hourly = Number(c.hhmm.slice(3, 5)) < 15 // el cron pasa cada ~15 min: una vez por hora
  const sundayEvening = c.weekday === 6 && c.hhmm >= '19:00'
  if (!hourly && !sundayEvening) return out

  let q = c.supabase.from('profiles').select('id, full_name, start_date, created_at, target_weight, current_weight, beta').eq('role', 'client').eq('status', 'active')
  if (SOLO_PRUEBAS) q = q.eq('beta', true)
  const { data: clients, error } = await q
  if (error) { c.errors.push(`zeus clientes: ${error.message}`); return out }

  for (const p of clients ?? []) {
    if (!c.withinBudget()) break
    try {
      const { data: u } = await c.supabase.auth.admin.getUserById(p.id)
      const meta = (u?.user?.user_metadata ?? {}) as Record<string, unknown>
      const needWeekly = sundayEvening && meta.weekly_sent !== c.today
      if (!hourly && !needWeekly) continue
      const data = await loadLogrosDataWith(c.supabase, p)
      const patch: Record<string, unknown> = {}
      const name = (p.full_name ?? '').trim().split(/\s+/)[0] || ''

      if (hourly) {
        const prog = computeProgreso(data, c.today)
        const done = prog.logros.filter((l) => l.done)
        const notified = meta.logros_notified as string[] | undefined
        const seen = ((meta.logros_seen as { logros?: string[] } | undefined)?.logros) ?? []
        if (!notified) {
          // Primera vez: se apunta lo que ya tiene, sin avisar.
          patch.logros_notified = done.map((l) => l.id)
          patch.rango_notified = prog.rango.id
        } else {
          const fresh = done.filter((l) => !notified.includes(l.id) && !seen.includes(l.id))
          if (fresh.length) {
            const title = fresh.length === 1 ? `🏆 ¡Nuevo logro${name ? ', ' + name : ''}!` : `🏆 ¡${fresh.length} logros nuevos!`
            const body = fresh.length === 1
              ? `${fresh[0].title}: ${fresh[0].desc}.${fresh[0].gift ? ' 🎁 Incluye un regalo: entra y solicítalo.' : ''}`
              : `${fresh.slice(0, 3).map((l) => l.title).join(', ')}${fresh.length > 3 ? '…' : ''}. Entra para verlos.`
            await c.sendPush(p.id, title, body)
            out.logros++
          }
          const before = RANGOS.findIndex((r) => r.id === (meta.rango_notified as string))
          const now = RANGOS.findIndex((r) => r.id === prog.rango.id)
          if (now > before && before >= 0) {
            await c.sendPush(p.id, prog.rango.id === 'olimpico' ? '⚡ ¡Zeus asciende al Olimpo!' : '⚡ ¡Zeus ha evolucionado!', `Ahora eres ${prog.rango.name}. Entra en la app para ver la evolución.`)
            out.logros++
          }
          patch.logros_notified = Array.from(new Set([...notified, ...done.map((l) => l.id)]))
          patch.rango_notified = prog.rango.id
        }
      }

      if (needWeekly) {
        const r = resumenSemana(data, c.today)
        const peso = r.pesoCambio == null ? 'sin pesaje' : `${r.pesoCambio > 0 ? '+' : r.pesoCambio < 0 ? '−' : ''}${String(Math.abs(r.pesoCambio)).replace('.', ',')} kg`
        const corto = [peso, `${r.records} ${r.records === 1 ? 'récord' : 'récords'}`, r.total ? `${r.pct} % del plan` : null, `+${r.rayos} rayos`].filter(Boolean).join(' · ')
        await c.sendPush(p.id, '📊 Tu semana en Ethos', corto)
        await c.supabase.from('messages').insert({ client_id: p.id, body: `📊 Resumen de tu semana${name ? ', ' + name : ''}: ${corto}.\n\nZeus dice: ${r.texto}`, send_date: c.today, notified_at: new Date().toISOString() })
        patch.weekly_sent = c.today
        out.resumenes++
      }

      if (Object.keys(patch).length) await c.supabase.auth.admin.updateUserById(p.id, { user_metadata: patch })
    } catch (e) {
      c.errors.push(`zeus ${p.id}: ${e instanceof Error ? e.message : e}`)
    }
  }
  return out
}
