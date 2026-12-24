// Historial de un cliente en Markdown, pensado para Claude: entrenos serie a
// serie, métricas y un resumen, con una explicación de cómo leer cada dato.
// Sin dependencias del navegador: lo usan el botón «Exportar para Claude» de la
// ficha del cliente (src/lib/exportClaude.ts) y el conector de Claude (api/mcp.ts).
// No incluye datos de contacto (email, teléfono, ciudad) ni fotos.
import type { SupabaseClient } from '@supabase/supabase-js'
import type { PerimeterLog, Profile, StepLog, WeightLog } from './db'
import { compositionSeries } from './composition.js'
import { cargaEfectiva, pesoEnFecha, perfilEjercicio, type PerfilEjercicio } from './perfilEjercicio.js'
import type { FullRoutine, SetLog, WorkoutLog } from './routines'

const PERIMETER_FIELDS = [
  { key: 'cuello', label: 'Cuello' }, { key: 'pecho', label: 'Pecho' }, { key: 'cintura', label: 'Cintura' }, { key: 'cadera', label: 'Cadera' },
  { key: 'brazo', label: 'Brazo derecho' }, { key: 'brazo_izq', label: 'Brazo izquierdo' }, { key: 'pierna', label: 'Pierna derecha' }, { key: 'pierna_izq', label: 'Pierna izquierda' },
]
const e1rm = (w: number, r: number) => (r === 1 ? w : Math.round(w * (1 + r / 30) * 10) / 10)

/** Lee todas las filas de una consulta, de 1000 en 1000. */
async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>, max = 30000): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; from < max; from += 1000) {
    const { data, error } = await page(from, from + 999)
    if (error) throw new Error(error.message)
    out.push(...((data ?? []) as T[]))
    if ((data ?? []).length < 1000) break
  }
  return out
}

/** Rutina activa completa (días, ejercicios y series pautadas). */
async function activeRoutine(sb: SupabaseClient, cid: string): Promise<FullRoutine | null> {
  const { data: r } = await sb.from('routines').select('*').eq('client_id', cid).eq('status', 'active').order('created_at', { ascending: false }).limit(1).maybeSingle()
  if (!r) return null
  const { data: days } = await sb.from('routine_days').select('*').eq('routine_id', r.id).order('position')
  const dayIds = (days ?? []).map((d) => d.id as string)
  const { data: items } = dayIds.length ? await sb.from('routine_items').select('*').in('day_id', dayIds).order('position') : { data: [] as Record<string, unknown>[] }
  const itemIds = (items ?? []).map((i) => i.id as string)
  const exIds = Array.from(new Set((items ?? []).map((i) => i.exercise_id as string | null).filter(Boolean))) as string[]
  const [{ data: sets }, { data: exs }] = await Promise.all([
    itemIds.length ? sb.from('routine_sets').select('*').in('item_id', itemIds).order('position') : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    exIds.length ? sb.from('exercises').select('id, name').in('id', exIds) : Promise.resolve({ data: [] as Record<string, unknown>[] }),
  ])
  const exById = new Map((exs ?? []).map((e) => [e.id as string, e]))
  return {
    ...r,
    days: (days ?? []).map((d) => ({
      ...d,
      items: (items ?? []).filter((it) => it.day_id === d.id).map((it) => ({ ...it, exercise: it.exercise_id ? exById.get(it.exercise_id as string) ?? null : null, sets: (sets ?? []).filter((s) => s.item_id === it.id) })),
    })),
  } as unknown as FullRoutine
}

export interface HistorialOpts {
  /** Solo datos desde esta fecha (AAAA-MM-DD). Sin ella, todo el historial. */
  desde?: string | null
}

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

export async function buildHistorial(sb: SupabaseClient, cid: string, opts: HistorialOpts = {}): Promise<{ filename: string; text: string }> {
  const today = new Date().toISOString().slice(0, 10)
  const desde = opts.desde && /^\d{4}-\d{2}-\d{2}$/.test(opts.desde) ? opts.desde : null
  const { data: prof, error: pe } = await sb.from('profiles').select('*').eq('id', cid).maybeSingle()
  if (pe) throw new Error(pe.message)
  if (!prof) throw new Error('Cliente no encontrado.')
  const p = prof as Profile
  const since = <T extends { log_date: string }>(xs: T[]) => (desde ? xs.filter((x) => x.log_date >= desde) : xs)
  const [weightsAll, perimsAll, stepsAll, evs] = await Promise.all([
    fetchAll<WeightLog>((f, t) => sb.from('weight_logs').select('*').eq('client_id', cid).order('log_date', { ascending: true }).range(f, t)),
    fetchAll<PerimeterLog>((f, t) => sb.from('perimeter_logs').select('*').eq('client_id', cid).order('log_date', { ascending: true }).range(f, t)),
    fetchAll<StepLog>((f, t) => sb.from('step_logs').select('*').eq('client_id', cid).order('log_date', { ascending: true }).range(f, t)),
    fetchAll<{ completed: boolean; event_date: string }>((f, t) => sb.from('events').select('completed, event_date').eq('client_id', cid).lte('event_date', today).range(f, t)),
  ])
  const weights = since(weightsAll), perims = since(perimsAll), steps = since(stepsAll)
  const evIn = desde ? evs.filter((e) => e.event_date >= desde) : evs
  const stats = evIn.length ? { planCompleted: evIn.filter((e) => e.completed).length, planTotal: evIn.length, planPct: Math.round((evIn.filter((e) => e.completed).length / evIn.length) * 100) } : null

  // --- Entrenos: sesiones, series, nombres de ejercicios y de días
  const [workoutsAll, logs, full] = await Promise.all([
    fetchAll<WorkoutLog>((f, t) => sb.from('workout_logs').select('*').eq('client_id', cid).order('log_date', { ascending: true }).order('created_at', { ascending: true }).range(f, t)),
    fetchAll<SetLog>((f, t) => sb.from('set_logs').select('*').eq('client_id', cid).order('created_at', { ascending: true }).range(f, t)),
    activeRoutine(sb, cid),
  ])
  const workouts = since(workoutsAll)
  const exIds = Array.from(new Set(logs.map((l) => l.exercise_id).filter(Boolean))) as string[]
  const dayIds = Array.from(new Set(workouts.map((w) => w.day_id).filter(Boolean))) as string[]
  const exName = new Map<string, string>()
  const exPerfil = new Map<string, PerfilEjercicio>()
  const dayName = new Map<string, string>()
  for (let i = 0; i < exIds.length; i += 200) {
    const { data } = await sb.from('exercises').select('*').in('id', exIds.slice(i, i + 200))
    for (const e of data ?? []) { exName.set(e.id as string, e.name as string); exPerfil.set(e.id as string, perfilEjercicio(e as never)) }
  }
  for (let i = 0; i < dayIds.length; i += 200) {
    const { data } = await sb.from('routine_days').select('id, name').in('id', dayIds.slice(i, i + 200))
    for (const d of data ?? []) dayName.set(d.id as string, d.name as string)
  }
  const itemName = new Map<string, string>()
  full?.days.forEach((d) => d.items.forEach((it) => itemName.set(it.id, it.exercise?.name ?? it.raw_name)))
  const nameOf = (l: SetLog) => (l.exercise_id && exName.get(l.exercise_id)) || (l.item_id && itemName.get(l.item_id)) || 'Ejercicio sin nombre'

  const inRange = new Set(workouts.map((w) => w.id))
  const done = logs.filter((l) => l.done && inRange.has(l.workout_log_id))
  const byW = new Map<string, SetLog[]>()
  for (const l of done) { if (!byW.has(l.workout_log_id)) byW.set(l.workout_log_id, []); byW.get(l.workout_log_id)!.push(l) }
  const sessions = workouts.filter((w) => w.finished_at || (byW.get(w.id)?.length ?? 0) > 0)

  // --- Progreso por ejercicio (1RM estimado, solo series que cuentan)
  const prog = new Map<string, { name: string; pts: { date: string; e: number; top: string }[] }>()
  for (const w of sessions) {
    const best = new Map<string, { e: number; top: string }>()
    for (const l of byW.get(w.id) ?? []) {
      const pf = l.exercise_id ? exPerfil.get(l.exercise_id) : undefined
      const corporal = pf && pf.tipo !== 'externa'
      if (!l.counts_for_progress || (l.weight == null && !corporal) || !l.reps) continue
      // Peso corporal: la carga es el peso del cliente ese día (± lastre/asistencia).
      const carga = corporal ? cargaEfectiva(pf, Number(l.weight ?? 0), pesoEnFecha(weightsAll.map((x) => ({ log_date: x.log_date, weight: Number(x.weight) })).sort((a, b) => (a.log_date < b.log_date ? -1 : 1)), w.log_date, null)) : Number(l.weight)
      const e = e1rm(carga, Number(l.reps))
      const k = l.exercise_id ?? nameOf(l)
      const top = corporal ? `peso corporal${Number(l.weight) > 0 ? (pf.tipo === 'asistida' ? ` − ${n1(l.weight)} kg asistencia` : ` + ${n1(l.weight)} kg`) : ''} × ${l.reps}` : `${n1(l.weight)} kg × ${l.reps}`
      if (e > (best.get(k)?.e ?? 0)) best.set(k, { e, top })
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
  L.push(desde ? `Datos de la app de ETHOS GYM desde el ${desde} hasta el ${today}.` : `Exportado desde la app de ETHOS GYM el ${today}. Contiene todos los datos registrados hasta esa fecha.`)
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
    ['Cumplimiento de la agenda' + (desde ? ' (en este periodo)' : ''), stats ? `${stats.planPct} % (${stats.planCompleted} de ${stats.planTotal} tareas hasta hoy)` : ''],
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
    // Tiempo con la sesión abierta si se guardó; si no, inicio→fin solo si es creíble (≤ 4 h).
    const raw = minutes(w.started_at, w.finished_at)
    const mins = w.active_s != null && w.active_s > 0 ? Math.max(1, Math.round(w.active_s / 60)) : raw != null && raw <= 240 ? raw : null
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
