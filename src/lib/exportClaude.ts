// Exportación del historial de un cliente en un único archivo Markdown,
// pensado para dárselo a un proyecto de Claude: entrenos serie a serie,
// métricas y un resumen, con una explicación de cómo leer cada dato.
// No incluye datos de contacto (email, teléfono, ciudad) ni fotos.
import { supabase } from './supabase'
import { PERIMETER_FIELDS, type PerimeterLog, type Profile, type StepLog, type WeightLog } from './db'
import type { AdherenceStats } from './events'
import { compositionSeries } from './composition'
import { e1rm, fetchAll, getRoutine, listRoutines, type SetLog, type WorkoutLog } from './routines'

const KIND: Record<string, string> = { normal: 'Normal', approach: 'Aproximación', amrap: 'AMRAP', time: 'Tiempo', iso: 'Isométrico' }
const n1 = (v: number | null | undefined) => (v == null || Number.isNaN(Number(v)) ? '' : String(Math.round(Number(v) * 10) / 10).replace('.', ','))
const cell = (v: unknown) => String(v ?? '').replace(/\|/g, '/').replace(/\s*\n\s*/g, ' ').trim()
const row = (cols: unknown[]) => `| ${cols.map(cell).join(' | ')} |`
const table = (head: string[], rows: unknown[][]) => (rows.length ? [row(head), row(head.map(() => '---')), ...rows.map(row)].join('\n') : '_Sin registros._')
const mondayOf = (iso: string) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.toISOString().slice(0, 10) }
const minutes = (a: string | null, b: string | null) => (a && b ? Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 60000)) : null)

/** Detalle de una serie registrada que no cabe en las columnas fijas (drops, mini-series, nota). */
function extra(l: SetLog): string {
  const d = (l.detail ?? {}) as { drops?: { reps: number | null; target_weight: number | null }[]; minis?: number[]; note?: string }
  const out: string[] = []
  if (d.drops?.length) out.push('Drops: ' + d.drops.map((x) => `${n1(x.target_weight) || '?'} kg × ${x.reps ?? '?'}`).join(', '))
  if (d.minis?.length) out.push('Mini-series: ' + d.minis.join('+') + ' reps')
  if (l.duration_s) out.push(`${l.duration_s} s`)
  if (d.note) out.push(`Nota del cliente: «${d.note}»`)
  return out.join(' · ')
}

export async function buildClientExport(p: Profile, weights: WeightLog[], perims: PerimeterLog[], steps: StepLog[], stats: AdherenceStats | null): Promise<{ filename: string; text: string }> {
  const cid = p.id
  const today = new Date().toISOString().slice(0, 10)

  // --- Entrenos: sesiones, series, nombres de ejercicios y de días
  const [workouts, logs, routines] = await Promise.all([
    fetchAll<WorkoutLog>((f, t) => supabase.from('workout_logs').select('*').eq('client_id', cid).order('log_date', { ascending: true }).order('created_at', { ascending: true }).range(f, t)),
    fetchAll<SetLog>((f, t) => supabase.from('set_logs').select('*').eq('client_id', cid).order('created_at', { ascending: true }).range(f, t)),
    listRoutines(cid),
  ])
  const active = routines.find((r) => r.status === 'active')
  const full = active ? await getRoutine(active.id) : null
  const exIds = Array.from(new Set(logs.map((l) => l.exercise_id).filter(Boolean))) as string[]
  const dayIds = Array.from(new Set(workouts.map((w) => w.day_id).filter(Boolean))) as string[]
  const exName = new Map<string, string>()
  const dayName = new Map<string, string>()
  for (let i = 0; i < exIds.length; i += 200) {
    const { data } = await supabase.from('exercises').select('id, name').in('id', exIds.slice(i, i + 200))
    for (const e of data ?? []) exName.set(e.id as string, e.name as string)
  }
  for (let i = 0; i < dayIds.length; i += 200) {
    const { data } = await supabase.from('routine_days').select('id, name').in('id', dayIds.slice(i, i + 200))
    for (const d of data ?? []) dayName.set(d.id as string, d.name as string)
  }
  const itemName = new Map<string, string>()
  full?.days.forEach((d) => d.items.forEach((it) => itemName.set(it.id, it.exercise?.name ?? it.raw_name)))
  const nameOf = (l: SetLog) => (l.exercise_id && exName.get(l.exercise_id)) || (l.item_id && itemName.get(l.item_id)) || 'Ejercicio sin nombre'

  const done = logs.filter((l) => l.done)
  const byW = new Map<string, SetLog[]>()
  for (const l of done) { if (!byW.has(l.workout_log_id)) byW.set(l.workout_log_id, []); byW.get(l.workout_log_id)!.push(l) }
  const sessions = workouts.filter((w) => w.finished_at || (byW.get(w.id)?.length ?? 0) > 0)

  // --- Progreso por ejercicio (1RM estimado, solo series que cuentan)
  const prog = new Map<string, { name: string; pts: { date: string; e: number; top: string }[] }>()
  for (const w of sessions) {
    const best = new Map<string, { e: number; top: string }>()
    for (const l of byW.get(w.id) ?? []) {
      if (!l.counts_for_progress || l.weight == null || !l.reps) continue
      const e = e1rm(Number(l.weight), Number(l.reps))
      const k = l.exercise_id ?? nameOf(l)
      if (e > (best.get(k)?.e ?? 0)) best.set(k, { e, top: `${n1(l.weight)} kg × ${l.reps}` })
    }
    for (const [k, b] of best) {
      const name = done.find((l) => (l.exercise_id ?? nameOf(l)) === k) ? nameOf(done.find((l) => (l.exercise_id ?? nameOf(l)) === k)!) : k
      if (!prog.has(k)) prog.set(k, { name, pts: [] })
      prog.get(k)!.pts.push({ date: w.log_date, ...b })
    }
  }

  const L: string[] = []
  const name = p.full_name || 'Cliente'
  L.push(`# Historial de entrenamiento y métricas — ${name}`)
  L.push('')
  L.push(`Exportado desde la app de ETHOS GYM el ${today}. Contiene todos los datos registrados hasta esa fecha.`)
  L.push('')
  L.push('## Cómo leer este archivo')
  L.push('- Pesos en kg, perímetros en cm, fechas en formato AAAA-MM-DD.')
  L.push('- **RIR** = repeticiones en reserva al acabar la serie (0 = al fallo). **RPE** = esfuerzo percibido de 1 a 10. Cada serie usa uno de los dos.')
  L.push('- Tipo de serie: **Aproximación** = calentamiento, no cuenta para el progreso. AMRAP = máximas repeticiones posibles.')
  L.push('- **1RM estimado** = fórmula de Epley (kg × (1 + reps/30)), calculado con la mejor serie efectiva de cada sesión.')
  L.push('- En «Sesiones» solo aparecen las series que el cliente marcó como hechas. «A medias» = sesión empezada y no terminada.')
  L.push('- La composición corporal es una **estimación** (método US Navy a partir de cintura, cuello, cadera, altura y peso), no una medición.')
  L.push('')

  // --- Perfil
  L.push('## Perfil')
  const age = p.birth_date ? Math.floor((Date.parse(today) - Date.parse(p.birth_date)) / (365.25 * 86400000)) : p.age
  L.push(table(['Dato', 'Valor'], [
    ['Sexo', p.sex === 'male' ? 'Hombre' : p.sex === 'female' ? 'Mujer' : ''],
    ['Edad', age ?? ''],
    ['Altura (cm)', n1(p.height_cm)],
    ['Peso objetivo (kg)', n1(p.target_weight)],
    ['Objetivo principal', p.main_goal ?? ''],
    ['Lesiones', p.injuries ?? ''],
    ['Patologías', p.pathologies ?? ''],
    ['Plan', p.plan ?? ''],
    ['Cliente desde', p.start_date ?? p.created_at.slice(0, 10)],
    ['Cumplimiento del plan (agenda)', stats ? `${stats.planPct} % (${stats.planCompleted} de ${stats.planTotal} tareas)` : ''],
  ].filter((r) => r[1] !== '' && r[1] != null)))
  L.push('')

  // --- Resumen
  L.push('## Resumen')
  const ws = [...weights].sort((a, b) => (a.log_date < b.log_date ? -1 : 1))
  const sum: string[] = []
  sum.push(`- Sesiones de entrenamiento registradas: **${sessions.length}** (${sessions.filter((w) => w.finished_at).length} terminadas, ${sessions.filter((w) => !w.finished_at).length} a medias)${sessions.length ? `, del ${sessions[0].log_date} al ${sessions[sessions.length - 1].log_date}` : ''}.`)
  sum.push(`- Series efectivas registradas: **${done.filter((l) => l.counts_for_progress).length}**.`)
  if (ws.length) sum.push(`- Peso: ${n1(ws[0].weight)} kg el ${ws[0].log_date} → ${n1(ws[ws.length - 1].weight)} kg el ${ws[ws.length - 1].log_date} (${Number(ws[ws.length - 1].weight) - Number(ws[0].weight) >= 0 ? '+' : ''}${n1(Number(ws[ws.length - 1].weight) - Number(ws[0].weight))} kg, ${ws.length} pesajes).`)
  const pc = [...perims].sort((a, b) => (a.log_date < b.log_date ? -1 : 1)).filter((x) => x.cintura != null)
  if (pc.length > 1) sum.push(`- Cintura: ${n1(pc[0].cintura)} cm → ${n1(pc[pc.length - 1].cintura)} cm (${n1(Number(pc[pc.length - 1].cintura) - Number(pc[0].cintura))} cm).`)
  L.push(sum.join('\n'))
  L.push('')
  if (prog.size) {
    L.push('### Progreso por ejercicio (1RM estimado)')
    const rows = Array.from(prog.values()).sort((a, b) => b.pts.length - a.pts.length).map((x) => {
      const first = x.pts[0], last = x.pts[x.pts.length - 1], best = x.pts.reduce((m, q) => (q.e > m.e ? q : m), first)
      return [x.name, x.pts.length, `${n1(first.e)} (${first.date})`, `${n1(best.e)} (${best.date}, ${best.top})`, `${n1(last.e)} (${last.date})`, `${last.e - first.e >= 0 ? '+' : ''}${n1(last.e - first.e)}`]
    })
    L.push(table(['Ejercicio', 'Sesiones', 'Primera', 'Mejor', 'Última', 'Cambio'], rows))
    L.push('')
  }

  // --- Rutina activa (lo que tiene pautado ahora)
  if (full) {
    L.push(`## Rutina activa: ${full.name}`)
    L.push(`${full.weeks ? `${full.weeks} semanas` : ''}${full.starts_on ? ` · desde ${full.starts_on}` : ''}`.replace(/^ · /, ''))
    L.push('')
    for (const d of full.days) {
      L.push(`### ${d.name}`)
      L.push(table(['#', 'Ejercicio', 'Series pautadas', 'Técnica', 'Nota del entrenador'], d.items.map((it, i) => [
        i + 1,
        it.exercise?.name ?? it.raw_name,
        it.sets.map((s) => `${s.kind === 'approach' ? 'AP ' : s.kind === 'amrap' ? 'AMRAP ' : ''}${s.duration_s ? `${s.duration_s}s` : s.reps_min != null ? `${s.reps_min}-${s.reps_max}` : (s.reps ?? '?')}${s.target_weight != null ? ` @${n1(s.target_weight)}kg` : ''}${s.rir != null ? ` RIR${s.rir}` : s.rpe != null ? ` RPE${s.rpe}` : ''}`).join(' / '),
        it.technique !== 'normal' ? it.technique : '',
        it.notes ?? '',
      ])))
      L.push('')
    }
  }

  // --- Sesiones
  L.push('## Sesiones (de la más antigua a la más reciente)')
  L.push('')
  if (!sessions.length) L.push('_Sin sesiones registradas._')
  for (const w of sessions) {
    const sets = (byW.get(w.id) ?? []).sort((a, b) => (a.created_at < b.created_at ? -1 : 1))
    const mins = minutes(w.started_at, w.finished_at)
    L.push(`### ${w.log_date} · ${(w.day_id && dayName.get(w.day_id)) || 'Sesión'} · ${w.finished_at ? 'terminada' : 'a medias'}${mins != null && mins < 600 ? ` · ${mins} min` : ''}`)
    if (w.notes) L.push(`Notas de la sesión: ${cell(w.notes)}`)
    // Series agrupadas por ejercicio, en el orden en que se hicieron.
    const order: string[] = []
    const byEx = new Map<string, SetLog[]>()
    for (const l of sets) { const k = l.item_id ?? l.exercise_id ?? nameOf(l); if (!byEx.has(k)) { byEx.set(k, []); order.push(k) } byEx.get(k)!.push(l) }
    const rows: unknown[][] = []
    for (const k of order) {
      byEx.get(k)!.sort((a, b) => a.position - b.position).forEach((l, i) => rows.push([i === 0 ? nameOf(l) : '', i + 1, KIND[l.kind] ?? l.kind, n1(l.weight), l.reps ?? '', l.rir ?? '', l.rpe ?? '', extra(l)]))
    }
    L.push(table(['Ejercicio', 'Serie', 'Tipo', 'Kg', 'Reps', 'RIR', 'RPE', 'Detalle'], rows))
    L.push('')
  }

  // --- Métricas
  L.push('## Peso')
  if (ws.length > 7) {
    const wk = new Map<string, number[]>()
    for (const x of ws) { const k = mondayOf(x.log_date); if (!wk.has(k)) wk.set(k, []); wk.get(k)!.push(Number(x.weight)) }
    L.push('### Media semanal')
    L.push(table(['Semana (lunes)', 'Media (kg)', 'Pesajes'], Array.from(wk.entries()).map(([k, v]) => [k, n1(v.reduce((a, b) => a + b, 0) / v.length), v.length])))
    L.push('')
    L.push('### Todos los pesajes')
  }
  L.push(table(['Fecha', 'Peso (kg)'], ws.map((x) => [x.log_date, n1(x.weight)])))
  L.push('')
  L.push('## Perímetros (cm)')
  const ps = [...perims].sort((a, b) => (a.log_date < b.log_date ? -1 : 1))
  const usedF = PERIMETER_FIELDS.filter((f) => ps.some((x) => (x as unknown as Record<string, number | null>)[f.key] != null))
  L.push(table(['Fecha', ...usedF.map((f) => f.label)], ps.map((x) => [x.log_date, ...usedF.map((f) => n1((x as unknown as Record<string, number | null>)[f.key]))])))
  L.push('')
  const comp = compositionSeries(p.sex, p.height_cm, ws, ps)
  if (comp.length) {
    L.push('## Composición corporal estimada')
    L.push(table(['Fecha', 'Grasa %', 'Grasa kg', 'Masa magra kg', 'Fiable'], comp.map((c) => [c.date, n1(c.fatPct), n1(c.fatKg), n1(c.leanKg), c.reliable ? 'sí' : 'dudosa (revisar medidas)'])))
    L.push('')
  }
  L.push('## Pasos (media diaria registrada)')
  L.push(table(['Fecha', 'Pasos'], [...steps].sort((a, b) => (a.log_date < b.log_date ? -1 : 1)).map((x) => [x.log_date, x.steps])))
  L.push('')

  const slug = name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'cliente'
  return { filename: `ethos-${slug}-${today}.md`, text: L.join('\n') }
}

/** Descarga el archivo en el dispositivo. */
export function downloadText(filename: string, text: string) {
  const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
