import { workoutMinutes } from '../../lib/activeTime'
import { useEffect, useRef, useState } from 'react'
import { colors, mut } from '../../theme'
import { fullDate } from '../../lib/metrics'
import { GROUP_TECHNIQUES, TECHNIQUE_INFO, type SetKind, type Technique } from '../../lib/routineContract'
import { addDay, addItem, addSetRow, archiveActiveRoutines, computeGroups, createEmptyRoutine, deleteDay, deleteItem, deleteRoutine, deleteSetRow, getRoutine, listRoutines, listSetLogs, listWorkouts, regenerateAgenda, reorderItems, setRoutineStatus, swapItems, updateDay, updateDayWeekday, updateItem, updateItemExercise, updateRoutine, updateSet, WEEKDAY_LABELS, type FullRoutine, type Routine, type RoutineSet, type SetLog, type WorkoutLog } from '../../lib/routines'
import { addAlias, listExercises, type Exercise } from '../../lib/exercises'
import ExercisePicker from './ExercisePicker'
import MediaPicker from './MediaPicker'
import MapaMuscular from '../MapaMuscular'
import Modal from '../Modal'
import ExerciseMedia from '../ExerciseMedia'
import SetsEditor, { tdaiTechniques, type EditSet } from './SetsEditor'

// Pestaña "Entrenamientos" de la ficha del cliente (entrenador): rutina
// activa con sus días, histórico de rutinas y sesiones registradas.

const card: React.CSSProperties = { background: colors.surface1, border: '1px solid rgba(255,255,255,0.06)', borderRadius: 16 }

export default function ClienteEntrenos({ clientId, onCreate }: { clientId: string; onCreate: () => void }) {
  const [routines, setRoutines] = useState<Routine[]>([])
  const [full, setFull] = useState<FullRoutine | null>(null)
  const [workouts, setWorkouts] = useState<WorkoutLog[]>([])
  const [openW, setOpenW] = useState<string | null>(null)
  const [logs, setLogs] = useState<Map<string, SetLog[]>>(new Map())
  const [dayIdx, setDayIdx] = useState(0)
  const [loading, setLoading] = useState(true)
  const [editItem, setEditItem] = useState<string | null>(null)
  const [openMonth, setOpenMonth] = useState<string | null>(null)
  const [showOldRoutines, setShowOldRoutines] = useState(false)
  const [intMode, setIntMode] = useState<'rir' | 'rpe'>('rir')
  const [savingSet, setSavingSet] = useState(false)
  const [catalog, setCatalog] = useState<Exercise[]>([])
  const [addTo, setAddTo] = useState<string | null>(null) // dayId al que añadir ejercicio
  const [mediaFor, setMediaFor] = useState<Exercise | null>(null) // ejercicio al que cambiar la demostración
  const [swapFor, setSwapFor] = useState<{ id: string; rawName: string; wasEmpty: boolean } | null>(null) // item al que cambiar/asignar ejercicio
  const [dragIdx, setDragIdx] = useState<number | null>(null)
  const [overIdx, setOverIdx] = useState<number | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [renameVal, setRenameVal] = useState('')
  const [structBusy, setStructBusy] = useState(false)
  const [scratch, setScratch] = useState(false)
  const [scName, setScName] = useState('')
  const [scDays, setScDays] = useState('4')
  const [scWeeks, setScWeeks] = useState('6')
  const [scStart, setScStart] = useState(new Date().toISOString().slice(0, 10))
  // Fallo al guardar un cambio: se avisa (antes se ignoraba y parecía guardado).
  const [saveErr, setSaveErr] = useState<string | null>(null)
  const fail = (e?: unknown) => { setSaveErr(`No se ha guardado el último cambio${e instanceof Error && e.message ? ` (${e.message})` : ''}. Revisa la conexión y pulsa «Recargar» para ver cómo ha quedado.`) }
  // Datos generales de la rutina (nombre, semanas, inicio).
  const [editR, setEditR] = useState<{ name: string; weeks: string; start: string } | null>(null)
  const [editRBusy, setEditRBusy] = useState(false)

  // keepDay: recarga silenciosa tras una edición (no salta al día 1 ni desmonta el editor).
  const load = async (keepDay = false) => {
    if (!keepDay) setLoading(true)
    try {
      const [rs, ws] = await Promise.all([listRoutines(clientId), listWorkouts(clientId)])
      setRoutines(rs)
      setWorkouts(ws)
      const active = rs.find((r) => r.status === 'active')
      const f = active ? await getRoutine(active.id) : null
      setFull(f)
      if (!keepDay) setDayIdx(0)
      else setDayIdx((i) => Math.min(i, Math.max(0, (f?.days.length ?? 1) - 1)))
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => { load() }, [clientId]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { listExercises().then(setCatalog).catch(() => setCatalog([])) }, [])

  const doScratch = async () => {
    const nd = Math.min(7, Math.max(1, Number(scDays) || 1))
    setStructBusy(true)
    try {
      await createEmptyRoutine({
        clientId,
        name: scName.trim() || 'Rutina nueva',
        dayNames: Array.from({ length: nd }, (_, i) => `Día ${i + 1}`),
        weeks: scWeeks ? Number(scWeeks) : null,
        startsOn: scStart || null,
        archivePrevious: true,
      })
      setScratch(false)
      setScName('')
      await load()
    } finally { setStructBusy(false) }
  }

  const noteTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({})
  const onItemNotes = (itemId: string, v: string) => {
    setFull((f) => (f ? { ...f, days: f.days.map((x) => ({ ...x, items: x.items.map((it) => (it.id === itemId ? { ...it, notes: v } : it)) })) } : f))
    clearTimeout(noteTimers.current[itemId])
    noteTimers.current[itemId] = setTimeout(() => { updateItem(itemId, { notes: v.trim() || null }).catch(fail) }, 600)
  }

  // ---- Edición estructural: ejercicios y días ----
  const addExercise = async (dayId: string, ex: Exercise | null, rawName: string) => {
    const dd = full?.days.find((x) => x.id === dayId)
    if (!dd) return
    setStructBusy(true)
    try {
      await addItem(dayId, dd.items.length, { exerciseId: ex?.id ?? null, rawName: rawName || ex?.name || 'Ejercicio' })
      await load(true)
    } finally {
      setStructBusy(false)
      setAddTo(null)
    }
  }

  const assignExercise = async (itemId: string, rawName: string, ex: Exercise, learn: boolean) => {
    setSwapFor(null)
    setStructBusy(true)
    try {
      await updateItemExercise(itemId, ex.id)
      // El nombre pautado se aprende como "otra forma de llamar a este ejercicio"
      // SÓLO si estaba sin asignar. Si se está cambiando un ejercicio por otro a
      // propósito, aprenderlo enseñaría a la app a confundirlos en el futuro.
      if (learn) addAlias(ex, rawName).catch(() => {})
      await load(true)
    } finally { setStructBusy(false) }
  }

  const removeExercise = async (itemId: string, name: string) => {
    if (!window.confirm(`¿Quitar "${name}" de este día? Se borran también sus series pautadas.`)) return
    setStructBusy(true)
    try { await deleteItem(itemId); await load(true) } finally { setStructBusy(false) }
  }

  const newDay = async () => {
    if (!full) return
    setStructBusy(true)
    try {
      await addDay(full.id, full.days.length, `Día ${full.days.length + 1}`)
      const n = full.days.length
      await load(true)
      setDayIdx(n)
    } finally { setStructBusy(false) }
  }

  const removeDay = async (dayId: string, name: string) => {
    if (!full) return
    if (full.days.length <= 1) { window.alert('La rutina necesita al menos un día.'); return }
    if (!window.confirm(`¿Borrar el día "${name}"? Se borran sus ejercicios y sus entrenos de la agenda.`)) return
    setStructBusy(true)
    try { await deleteDay(dayId); await load(true); await regenerateAgenda(full.id).catch(fail) } finally { setStructBusy(false) }
  }

  const saveRename = async (dayId: string) => {
    const nm = renameVal.trim()
    setRenaming(null)
    if (!nm) return
    try { await updateDay(dayId, { name: nm }) } catch (e) { fail(e); return }
    setFull((f) => (f ? { ...f, days: f.days.map((x) => (x.id === dayId ? { ...x, name: nm } : x)) } : f))
  }

  const dropItem = async (to: number) => {
    const dd = full?.days[dayIdx]
    const from = dragIdx
    setDragIdx(null)
    setOverIdx(null)
    if (from == null || !dd || from === to) return
    const ids = dd.items.map((x) => x.id)
    const [moved] = ids.splice(from, 1)
    ids.splice(to, 0, moved)
    const byId = new Map(dd.items.map((x) => [x.id, x]))
    setFull((f) => (f ? { ...f, days: f.days.map((x) => (x.id !== dd.id ? x : { ...x, items: ids.map((id, k) => ({ ...byId.get(id)!, position: k })) })) } : f))
    await reorderItems(ids).catch(() => load(true))
  }

  const [wdBusy, setWdBusy] = useState(false)
  const [wdMsg, setWdMsg] = useState<string | null>(null)
  const changeWeekday = async (dayId: string, wd: number | null) => {
    if (!full) return
    setWdBusy(true)
    setWdMsg(null)
    try {
      await updateDayWeekday(dayId, wd)
      setFull((f) => (f ? { ...f, days: f.days.map((d) => (d.id === dayId ? { ...d, weekday: wd } : d)) } : f))
      const n = await regenerateAgenda(full.id)
      setWdMsg(n > 0 ? `Agenda actualizada: ${n} entrenos reprogramados.` : 'Guardado. (Sin fecha de inicio no hay entrenos en la agenda.)')
    } catch {
      setWdMsg('No se ha podido guardar el día. Revisa la conexión.')
    } finally {
      setWdBusy(false)
    }
  }

  const toggleW = async (w: WorkoutLog) => {
    if (openW === w.id) return setOpenW(null)
    setOpenW(w.id)
    if (!logs.has(w.id)) setLogs((m) => new Map(m).set(w.id, []))
    const ls = await listSetLogs(w.id)
    setLogs((m) => new Map(m).set(w.id, ls))
  }

  const archive = async (r: Routine) => {
    if (!confirm(`¿Archivar "${r.name}"? El cliente dejará de verla; el historial de marcas se conserva.`)) return
    // Archiva y quita de su agenda los entrenos futuros sin hacer de esa rutina.
    await archiveActiveRoutines(clientId)
    load()
  }
  const activate = async (r: Routine) => {
    await archiveActiveRoutines(clientId, r.id)
    await setRoutineStatus(r.id, 'active')
    load()
  }
  const saveRoutineInfo = async () => {
    if (!full || !editR) return
    const name = editR.name.trim()
    const weeks = editR.weeks.trim() ? Math.max(1, Math.min(52, Number(editR.weeks))) : null
    const starts_on = editR.start || null
    if (!name) return
    setEditRBusy(true)
    try {
      await updateRoutine(full.id, { name, weeks, starts_on })
      // Si cambian las fechas, se reprograman los entrenos futuros de su agenda.
      if (weeks !== full.weeks || starts_on !== full.starts_on || name !== full.name) await regenerateAgenda(full.id)
      setEditR(null)
      await load(true)
    } catch (e) { fail(e) } finally { setEditRBusy(false) }
  }
  const remove = async (r: Routine) => {
    if (!confirm(`¿Eliminar "${r.name}" y sus eventos de agenda? Las marcas registradas se conservan.`)) return
    await deleteRoutine(r.id)
    load()
  }

  const num = (v: string): number | null => (v.trim() === '' ? null : Number(v.replace(',', '.')))
  const toEdit = (s2: RoutineSet): EditSet => ({ kind: s2.kind, reps: s2.reps != null ? String(s2.reps) : '', repsMin: s2.reps_min != null ? String(s2.reps_min) : '', repsMax: s2.reps_max != null ? String(s2.reps_max) : '', weight: s2.target_weight != null ? String(s2.target_weight) : '', rir: s2.rir != null ? String(s2.rir) : '', rpe: s2.rpe != null ? String(s2.rpe) : '', tempo: s2.tempo ?? '', rest: s2.rest_s != null ? String(s2.rest_s) : '', secs: s2.duration_s != null ? String(s2.duration_s) : '', detail: s2.detail ?? {}, notes: s2.notes ?? '' })

  // Edición directa de la rutina guardada. Optimista: actualiza el estado y guarda.
  const patchSetLocal = (itemId: string, si: number, patch: Partial<RoutineSet>) => {
    setFull((f) => f ? { ...f, days: f.days.map((d) => ({ ...d, items: d.items.map((it) => it.id !== itemId ? it : { ...it, sets: it.sets.map((s2, i) => i === si ? { ...s2, ...patch } : s2) }) })) } : f)
  }
  const onEditSet = (itemId: string, si: number, setId: string, patch: Partial<EditSet>) => {
    const dbPatch: Partial<RoutineSet> = {}
    if (patch.kind !== undefined) { dbPatch.kind = patch.kind as SetKind; dbPatch.counts_for_progress = patch.kind !== 'approach' }
    if (patch.reps !== undefined) { dbPatch.reps = num(patch.reps); if (dbPatch.reps != null) { dbPatch.reps_min = null; dbPatch.reps_max = null } }
    if (patch.repsMin !== undefined) { dbPatch.reps_min = num(patch.repsMin); if (dbPatch.reps_min != null) dbPatch.reps = null }
    if (patch.repsMax !== undefined) { dbPatch.reps_max = num(patch.repsMax); if (dbPatch.reps_max != null) dbPatch.reps = null }
    if (patch.weight !== undefined) dbPatch.target_weight = num(patch.weight)
    if (patch.rir !== undefined) dbPatch.rir = num(patch.rir)
    if (patch.rpe !== undefined) dbPatch.rpe = num(patch.rpe)
    if (patch.rest !== undefined) dbPatch.rest_s = num(patch.rest)
    if (patch.secs !== undefined) dbPatch.duration_s = num(patch.secs)
    if (patch.tempo !== undefined) dbPatch.tempo = patch.tempo.trim() || null
    if (patch.detail !== undefined) dbPatch.detail = patch.detail
    if (patch.notes !== undefined) dbPatch.notes = patch.notes.trim() || null
    patchSetLocal(itemId, si, dbPatch)
    setSavingSet(true)
    updateSet(setId, dbPatch).catch(fail).finally(() => setSavingSet(false))
  }
  const onAddSet = async (itemId: string) => {
    const it = full?.days.flatMap((d) => d.items).find((x) => x.id === itemId)
    if (!it) return
    const last = it.sets[it.sets.length - 1]
    const row = await addSetRow(itemId, it.sets.length, last).catch((e) => { fail(e); return null })
    if (row) setFull((f) => f ? { ...f, days: f.days.map((d) => ({ ...d, items: d.items.map((x) => x.id !== itemId ? x : { ...x, sets: [...x.sets, row] }) })) } : f)
  }
  const onDelSet = async (itemId: string, si: number, setId: string) => {
    const it = full?.days.flatMap((d) => d.items).find((x) => x.id === itemId)
    if (!it || it.sets.length <= 1) return
    try { await deleteSetRow(setId) } catch (e) { fail(e); return }
    setFull((f) => f ? { ...f, days: f.days.map((d) => ({ ...d, items: d.items.map((x) => x.id !== itemId ? x : { ...x, sets: x.sets.filter((_, i) => i !== si) }) })) } : f)
  }
  const onTechnique = (itemId: string, t: Technique) => {
    setFull((f) => f ? { ...f, days: f.days.map((d) => ({ ...d, items: d.items.map((x) => x.id === itemId ? { ...x, technique: t } : x) })) } : f)
    updateItem(itemId, { technique: t }).catch(fail)
  }
  const toggleLink = (dayId: string, i: number) => {
    setFull((f) => {
      if (!f) return f
      const days = f.days.map((d) => {
        if (d.id !== dayId) return d
        const items = d.items
        const links = items.slice(0, -1).map((it, k) => !!it.group_id && it.group_id === items[k + 1].group_id)
        links[i] = !links[i]
        const groups = computeGroups(items, links, () => crypto.randomUUID())
        const next = items.map((it, k) => ({ ...it, group_id: groups[k].group_id, group_position: groups[k].group_position, technique: groups[k].technique }))
        // persistir solo los que cambian
        next.forEach((it, k) => {
          const o = items[k]
          if (o.group_id !== it.group_id || o.group_position !== it.group_position || o.technique !== it.technique) {
            updateItem(it.id, { group_id: it.group_id, group_position: it.group_position, technique: it.technique }).catch(fail)
          }
        })
        return { ...d, items: next }
      })
      return { ...f, days }
    })
  }
  const moveItem = (dayId: string, idx: number, dir: -1 | 1) => {
    setFull((f) => {
      if (!f) return f
      const days = f.days.map((d) => {
        if (d.id !== dayId) return d
        const items = [...d.items]
        const to = idx + dir
        if (to < 0 || to >= items.length) return d
        ;[items[idx], items[to]] = [items[to], items[idx]]
        const a = items[idx], b = items[to]
        const ap = a.position, bp = b.position
        swapItems(a.id, bp, b.id, ap).catch(fail) // posiciones intercambiadas en BD
        return { ...d, items: items.map((x, i) => ({ ...x, position: i })) }
      })
      return { ...f, days }
    })
  }

  if (loading) return <div style={{ fontSize: 13, color: mut(0.4), padding: 20 }}>Cargando entrenamientos…</div>

  // Sesiones agrupadas por mes (YYYY-MM), más reciente primero.
  const monthGroups: [string, WorkoutLog[]][] = (() => {
    const mm = new Map<string, WorkoutLog[]>()
    for (const w of workouts) { const k = w.log_date.slice(0, 7); if (!mm.has(k)) mm.set(k, []); mm.get(k)!.push(w) }
    return Array.from(mm.entries())
  })()
  const thisMonthKey = new Date().toISOString().slice(0, 7)
  const thisMonthCount = workouts.filter((w) => w.log_date.slice(0, 7) === thisMonthKey).length

  const day = full?.days[dayIdx]
  const exNames = new Map<string, string>()
  full?.days.forEach((d) => d.items.forEach((i) => { if (i.exercise_id) exNames.set(i.exercise_id, i.exercise?.name ?? i.raw_name) }))

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' }}>
      <div style={{ flex: '1 1 560px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* rutina activa */}
        <div style={{ ...card, padding: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <div style={{ fontSize: 15, fontWeight: 700 }}>{full ? full.name : 'Sin rutina activa'}</div>
                {full && <button onClick={() => setEditR({ name: full.name, weeks: full.weeks != null ? String(full.weeks) : '', start: full.starts_on ?? '' })} style={{ background: 'none', border: '1px solid rgba(255,255,255,0.14)', borderRadius: 8, color: mut(0.7), fontFamily: 'inherit', fontSize: 11, fontWeight: 700, padding: '4px 9px', cursor: 'pointer' }}>✎ Nombre y fechas</button>}
              </div>
              <div style={{ fontSize: 12, color: mut(0.5), marginTop: 2 }}>
                {full ? `${full.days.length} días · ${full.days.reduce((s, d) => s + d.items.length, 0)} ejercicios${full.weeks ? ` · ${full.weeks} semanas` : ''}${full.starts_on ? ` · desde ${fullDate(full.starts_on)}` : ''}` : 'Crea una desde el Creador de rutinas.'}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button onClick={() => setScratch(true)} style={{ background: 'none', color: colors.text, border: '1px solid rgba(255,255,255,0.14)', borderRadius: 10, padding: '9px 14px', fontFamily: 'inherit', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}>✎ Desde cero</button>
              <button onClick={onCreate} style={{ background: colors.accent, color: '#fff', border: 'none', borderRadius: 10, padding: '9px 14px', fontFamily: 'inherit', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}>+ Desde JSON</button>
            </div>
          </div>
          {full && (
            <>
              <div style={{ marginTop: 12, fontSize: 12, color: mut(0.6), lineHeight: 1.5, background: 'rgba(74,222,128,0.07)', border: '1px solid rgba(74,222,128,0.22)', borderRadius: 11, padding: '9px 12px' }}>
                <b style={{ color: colors.green }}>Puedes editar esta rutina aquí mismo</b>, sin subir otro JSON: <b>✎ Editar</b> en cada ejercicio para series, repeticiones, kg, RIR/RPE, descanso, tipo de serie y técnicas; <b>⇄ Cambiar</b> para sustituir el ejercicio. Todo se guarda solo y tu cliente lo verá la próxima vez que abra Entreno.
              </div>
              {saveErr && (
                <div role="alert" style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', fontSize: 12, color: '#f5a99f', background: 'rgba(219,24,9,0.1)', border: '1px solid rgba(219,24,9,0.4)', borderRadius: 11, padding: '9px 12px' }}>
                  <span style={{ flex: 1, minWidth: 200 }}>{saveErr}</span>
                  <button onClick={() => { setSaveErr(null); load(true) }} style={{ background: colors.accent, color: '#fff', border: 'none', borderRadius: 8, padding: '6px 12px', fontFamily: 'inherit', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}>Recargar</button>
                  <button onClick={() => setSaveErr(null)} aria-label="Cerrar aviso" style={{ background: 'none', border: 'none', color: mut(0.5), cursor: 'pointer', fontSize: 14 }}>✕</button>
                </div>
              )}
              <div style={{ background: colors.surface2, borderRadius: 13, padding: '13px 14px', marginTop: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>Días de la semana</div>
                  {wdBusy ? <span style={{ fontSize: 11, color: mut(0.45) }}>guardando…</span>
                    : wdMsg ? <span style={{ fontSize: 11, color: wdMsg.startsWith('No') ? '#f5a99f' : colors.green }}>{wdMsg}</span> : null}
                </div>
                <div style={{ fontSize: 11.5, color: mut(0.5), marginTop: 4, lineHeight: 1.45 }}>
                  Al cambiarlos se reprograman los entrenos futuros de su agenda. Los ya pasados no se tocan.
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 9, marginTop: 12 }}>
                  {full.days.map((d) => (
                    <div key={d.id} style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <div style={{ fontSize: 12, fontWeight: 600, minWidth: 128, flex: 'none' }}>{d.name}</div>
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        <button onClick={() => changeWeekday(d.id, null)} disabled={wdBusy} style={{ background: d.weekday == null ? colors.surface1 : 'none', border: `1px solid ${d.weekday == null ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.08)'}`, color: d.weekday == null ? colors.text : mut(0.45), borderRadius: 7, padding: '5px 8px', fontFamily: 'inherit', fontSize: 11, fontWeight: 600, cursor: wdBusy ? 'default' : 'pointer' }}>Sin fijar</button>
                        {WEEKDAY_LABELS.map((lab, wd) => {
                          const on = d.weekday === wd
                          const taken = full.days.some((o) => o.id !== d.id && o.weekday === wd)
                          return (
                            <button key={wd} onClick={() => changeWeekday(d.id, wd)} disabled={wdBusy} title={taken ? 'Ya hay otra sesión este día' : lab} style={{ background: on ? colors.accent : 'none', border: `1px solid ${on ? colors.accent : taken ? 'rgba(245,158,11,0.4)' : 'rgba(255,255,255,0.08)'}`, color: on ? '#fff' : taken ? '#fbbf24' : mut(0.5), borderRadius: 7, padding: '5px 9px', fontFamily: 'inherit', fontSize: 11, fontWeight: 700, cursor: wdBusy ? 'default' : 'pointer' }}>{lab.slice(0, 3)}</button>
                          )
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, borderBottom: '1px solid rgba(255,255,255,0.07)', margin: '14px 0 4px' }}>
                <div style={{ display: 'flex', gap: 4, overflowX: 'auto', flex: 1 }} className="om-scroll">
                  {full.days.map((d, i) => (
                    renaming === d.id ? (
                      <input key={d.id} autoFocus value={renameVal} onChange={(e) => setRenameVal(e.target.value)} onBlur={() => saveRename(d.id)} onKeyDown={(e) => { if (e.key === 'Enter') saveRename(d.id); if (e.key === 'Escape') setRenaming(null) }} style={{ flex: 'none', width: 170, background: colors.surface2, border: `1px solid ${colors.accent}`, borderRadius: 8, padding: '7px 9px', color: colors.text, fontFamily: 'inherit', fontSize: 13, fontWeight: 600, outline: 'none', margin: '4px 0' }} />
                    ) : (
                      <button key={d.id} onClick={() => setDayIdx(i)} onDoubleClick={() => { setRenaming(d.id); setRenameVal(d.name) }} title="Doble clic para renombrar" style={{ flex: 'none', whiteSpace: 'nowrap', background: 'none', border: 'none', borderBottom: `2px solid ${i === dayIdx ? colors.accent : 'transparent'}`, color: i === dayIdx ? colors.text : mut(0.5), fontFamily: 'inherit', fontSize: 13, fontWeight: 600, padding: '11px 10px', cursor: 'pointer' }}>{d.name}{d.weekday != null ? <span style={{ color: mut(0.4), fontWeight: 600 }}> · {WEEKDAY_LABELS[d.weekday].slice(0, 3)}</span> : null}</button>
                    )
                  ))}
                  <button onClick={newDay} disabled={structBusy} title="Añadir un día" style={{ flex: 'none', background: 'none', border: '1px dashed rgba(255,255,255,0.18)', borderRadius: 8, color: mut(0.55), fontFamily: 'inherit', fontSize: 12, fontWeight: 700, padding: '6px 11px', margin: '5px 4px', cursor: structBusy ? 'default' : 'pointer' }}>+ Día</button>
                </div>
                <div style={{ display: 'flex', gap: 3, background: colors.surface2, borderRadius: 999, padding: 3, flex: 'none' }}>
                  {(['rir', 'rpe'] as const).map((m) => <button key={m} onClick={() => setIntMode(m)} style={{ background: intMode === m ? colors.accent : 'transparent', color: intMode === m ? '#fff' : mut(0.55), border: 'none', borderRadius: 999, padding: '4px 10px', fontFamily: 'inherit', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>{m.toUpperCase()}</button>)}
                </div>
                {savingSet && <span style={{ fontSize: 10.5, color: mut(0.4), flex: 'none' }}>guardando…</span>}
              </div>
              {day && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 2px 2px', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 11.5, color: mut(0.45) }}>{day.items.length} ejercicios · arrastra ⠿ para reordenar</span>
                  <span style={{ flex: 1 }} />
                  <button onClick={() => { setRenaming(day.id); setRenameVal(day.name) }} style={{ background: 'none', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, color: mut(0.6), fontFamily: 'inherit', fontSize: 11, fontWeight: 600, padding: '5px 10px', cursor: 'pointer' }}>✎ Renombrar día</button>
                  <button onClick={() => removeDay(day.id, day.name)} disabled={structBusy} style={{ background: 'none', border: '1px solid rgba(219,24,9,0.3)', borderRadius: 8, color: '#f5a99f', fontFamily: 'inherit', fontSize: 11, fontWeight: 600, padding: '5px 10px', cursor: structBusy ? 'default' : 'pointer' }}>Borrar día</button>
                </div>
              )}
              {day && (
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  {day.items.map((it, i) => {
                    const t = TECHNIQUE_INFO[it.technique as Technique]
                    const ss = !!it.group_id
                    return (
                      <div key={it.id}
                        draggable={editItem !== it.id}
                        onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', it.id); setTimeout(() => setDragIdx(i), 0) }}
                        onDragEnd={() => { setDragIdx(null); setOverIdx(null) }}
                        onDragEnter={(e) => { if (dragIdx != null) { e.preventDefault(); setOverIdx(i) } }}
                        onDragOver={(e) => { if (dragIdx != null) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (overIdx !== i) setOverIdx(i) } }}
                        onDragLeave={() => setOverIdx((c) => (c === i ? null : c))}
                        onDrop={(e) => { e.preventDefault(); dropItem(i) }}
                        style={{ borderTop: i ? '1px solid rgba(255,255,255,0.05)' : 'none', borderLeft: ss ? '3px solid #a78bfa' : '3px solid transparent', paddingLeft: 8, background: overIdx === i && dragIdx != null && dragIdx !== i ? 'rgba(219,24,9,0.14)' : 'transparent', opacity: dragIdx === i ? 0.4 : 1, borderRadius: 10, outline: overIdx === i && dragIdx != null && dragIdx !== i ? `1px dashed ${colors.accent}` : 'none', cursor: editItem !== it.id ? 'grab' : 'default' }}>
                        <div style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '10px 0' }}>
                          <span title="Arrastra la fila para reordenar" style={{ flex: 'none', cursor: 'grab', color: mut(0.35), fontSize: 14, lineHeight: 1, padding: '0 2px', userSelect: 'none' }}>⠿</span>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: 'none' }}>
                            <button onClick={() => moveItem(day.id, i, -1)} disabled={i === 0} title="Subir" style={{ background: 'none', border: 'none', color: i === 0 ? mut(0.2) : mut(0.55), cursor: i === 0 ? 'default' : 'pointer', fontSize: 12, padding: 0, lineHeight: 1 }}>▲</button>
                            <button onClick={() => moveItem(day.id, i, 1)} disabled={i === day.items.length - 1} title="Bajar" style={{ background: 'none', border: 'none', color: i === day.items.length - 1 ? mut(0.2) : mut(0.55), cursor: i === day.items.length - 1 ? 'default' : 'pointer', fontSize: 12, padding: 0, lineHeight: 1 }}>▼</button>
                          </div>
                          <button onClick={() => it.exercise && setMediaFor(it.exercise)} disabled={!it.exercise} title={it.exercise ? 'Cambiar demostración (GIF o vídeo)' : ''} style={{ width: 56, flex: 'none', position: 'relative', padding: 0, background: 'none', border: 'none', cursor: it.exercise ? 'pointer' : 'default', borderRadius: 8 }}><ExerciseMedia exercise={it.exercise ?? null} height={44} radius={8} />{it.exercise && <span style={{ position: 'absolute', right: 2, bottom: 2, fontSize: 9, fontWeight: 800, background: 'rgba(8,8,8,0.82)', color: '#fff', borderRadius: 5, padding: '1px 4px', pointerEvents: 'none' }}>✎</span>}</button>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <span style={{ fontSize: 13.5, fontWeight: 600 }}>{it.exercise?.name ?? it.raw_name}</span>
                              {!it.exercise && <button onClick={() => setSwapFor({ id: it.id, rawName: it.raw_name, wasEmpty: !it.exercise })} style={{ fontSize: 10, fontWeight: 700, color: colors.amber, background: 'rgba(245,166,35,0.14)', border: '1px solid rgba(245,166,35,0.4)', padding: '2px 8px', borderRadius: 999, fontFamily: 'inherit', cursor: 'pointer' }}>Sin asignar · asignar ›</button>}
                              {ss && <span style={{ fontSize: 10, fontWeight: 700, color: '#a78bfa', background: 'rgba(167,139,250,0.14)', padding: '2px 8px', borderRadius: 999 }}>{GROUP_TECHNIQUES.includes(it.technique as Technique) ? TECHNIQUE_INFO[it.technique as Technique].label : 'Superserie'}</span>}
                              {it.technique !== 'normal' && !GROUP_TECHNIQUES.includes(it.technique as Technique) && <span style={{ fontSize: 10, fontWeight: 700, color: t.color, background: `${t.color}22`, padding: '2px 8px', borderRadius: 999 }}>{t.label}</span>}
                              {tdaiTechniques(it.sets).filter((k) => k !== it.technique).map((k) => { const ti = TECHNIQUE_INFO[k]; return <span key={k} style={{ fontSize: 10, fontWeight: 700, color: ti.color, background: `${ti.color}22`, padding: '2px 8px', borderRadius: 999 }}>{ti.label}</span> })}
                            </div>
                            <div style={{ fontSize: 11.5, color: mut(0.5), marginTop: 3 }}>
                              {it.sets.map((s) => s.kind === 'approach' ? 'AP' : s.kind === 'amrap' ? 'AMRAP' : s.kind === 'time' || s.kind === 'iso' ? `${s.duration_s}s` : s.reps_min != null ? `${s.reps_min}-${s.reps_max}` : String(s.reps ?? '—')).join(' / ')}
                              {it.sets[0]?.target_weight != null ? ` · ${it.sets.filter((s) => s.counts_for_progress)[0]?.target_weight ?? it.sets[0].target_weight} kg` : ''}
                              {it.sets.find((s) => s.rir != null) ? ` · RIR ${it.sets.find((s) => s.rir != null)!.rir}` : it.sets.find((s) => s.rpe != null) ? ` · RPE ${it.sets.find((s) => s.rpe != null)!.rpe}` : ''}
                              {it.sets[0]?.rest_s ? ` · ${it.sets[0].rest_s}s` : ''}
                              {it.notes ? ` · “${it.notes}”` : ''}
                            </div>
                          </div>
                          <button onClick={() => setEditItem(editItem === it.id ? null : it.id)} style={{ flex: 'none', background: 'none', border: 'none', color: editItem === it.id ? colors.accent : mut(0.55), fontFamily: 'inherit', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}>{editItem === it.id ? '▴ Cerrar' : '✎ Editar'}</button>
                          <button onClick={() => setSwapFor({ id: it.id, rawName: it.raw_name, wasEmpty: !it.exercise })} title="Cambiar este ejercicio por otro" style={{ flex: 'none', background: 'none', border: 'none', color: mut(0.55), fontFamily: 'inherit', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}>⇄ Cambiar</button>
                          <button onClick={() => removeExercise(it.id, it.exercise?.name ?? it.raw_name)} disabled={structBusy} title="Quitar este ejercicio del día" style={{ flex: 'none', background: 'none', border: 'none', color: mut(0.35), fontFamily: 'inherit', fontSize: 13, fontWeight: 700, cursor: structBusy ? 'default' : 'pointer', padding: '0 2px' }}>✕</button>
                        </div>
                        {editItem === it.id && (
                          <div style={{ paddingBottom: 10 }}>
                            <SetsEditor sets={it.sets.map(toEdit)} technique={it.technique} intMode={intMode} onSet={(si, patch) => onEditSet(it.id, si, it.sets[si].id, patch)} onAddSet={() => onAddSet(it.id)} onDelSet={(si) => onDelSet(it.id, si, it.sets[si].id)} onTechnique={(tt) => onTechnique(it.id, tt)} notes={it.notes ?? ''} onNotes={(v) => onItemNotes(it.id, v)} />
                          </div>
                        )}
                        {i < day.items.length - 1 && (() => {
                          const linked = !!it.group_id && it.group_id === day.items[i + 1].group_id
                          return (
                            <div style={{ display: 'flex', justifyContent: 'center', margin: '-4px 0 2px' }}>
                              <button onClick={() => toggleLink(day.id, i)} title={linked ? 'Separar de la superserie' : 'Unir en superserie con el siguiente'} style={{ display: 'flex', alignItems: 'center', gap: 5, background: linked ? 'rgba(167,139,250,0.14)' : 'none', border: `1px ${linked ? 'solid' : 'dashed'} ${linked ? 'rgba(167,139,250,0.5)' : 'rgba(255,255,255,0.12)'}`, borderRadius: 999, padding: '3px 10px', color: linked ? '#c4b5fd' : mut(0.45), fontFamily: 'inherit', fontSize: 10.5, fontWeight: 700, cursor: 'pointer' }}>
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M10 13a5 5 0 007.5.5l3-3a5 5 0 00-7-7l-1.7 1.7" /><path d="M14 11a5 5 0 00-7.5-.5l-3 3a5 5 0 007 7l1.7-1.7" /></svg>
                                {linked ? 'Superserie — separar' : 'Unir en superserie'}
                              </button>
                            </div>
                          )
                        })()}
                      </div>
                    )
                  })}
                  {day.items.length === 0 && (
                    <div style={{ fontSize: 12.5, color: mut(0.4), padding: '18px 4px', textAlign: 'center' }}>Este día está vacío. Añade su primer ejercicio.</div>
                  )}
                  <button onClick={() => setAddTo(day.id)} disabled={structBusy} style={{ width: '100%', marginTop: 10, background: 'rgba(219,24,9,0.08)', border: '1px dashed rgba(219,24,9,0.35)', borderRadius: 12, padding: 12, color: colors.accent, fontFamily: 'inherit', fontSize: 12.5, fontWeight: 700, cursor: structBusy ? 'default' : 'pointer' }}>{structBusy ? 'Guardando…' : '+ Añadir ejercicio a este día'}</button>
                </div>
              )}
            </>
          )}
        </div>
        {editR && (
          <Modal title="Nombre y fechas de la rutina" onClose={() => setEditR(null)}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <label style={{ fontSize: 11.5, color: mut(0.55) }}>Nombre de la rutina
                <input autoFocus value={editR.name} onChange={(e) => setEditR({ ...editR, name: e.target.value })} style={{ width: '100%', marginTop: 5, background: colors.surface2, border: '1px solid rgba(255,255,255,0.1)', borderRadius: 10, padding: '11px 12px', color: colors.text, fontFamily: 'inherit', fontSize: 14, outline: 'none' }} />
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <label style={{ fontSize: 11.5, color: mut(0.55) }}>Semanas
                  <input value={editR.weeks} onChange={(e) => setEditR({ ...editR, weeks: e.target.value.replace(/\D/g, '') })} inputMode="numeric" style={{ width: '100%', marginTop: 5, background: colors.surface2, border: '1px solid rgba(255,255,255,0.1)', borderRadius: 10, padding: '11px 12px', color: colors.text, fontFamily: 'inherit', fontSize: 14, outline: 'none' }} />
                </label>
                <label style={{ fontSize: 11.5, color: mut(0.55) }}>Inicio
                  <input type="date" value={editR.start} onChange={(e) => setEditR({ ...editR, start: e.target.value })} style={{ width: '100%', marginTop: 5, background: colors.surface2, border: '1px solid rgba(255,255,255,0.1)', borderRadius: 10, padding: '11px 12px', color: colors.text, fontFamily: 'inherit', fontSize: 14, outline: 'none' }} />
                </label>
              </div>
              <div style={{ fontSize: 11.5, color: mut(0.5), lineHeight: 1.5 }}>Al guardar se reprograman los entrenos de hoy en adelante en su agenda. Los pasados y los ya hechos no se tocan.</div>
              <button onClick={saveRoutineInfo} disabled={editRBusy || !editR.name.trim()} style={{ background: colors.accent, color: '#fff', border: 'none', borderRadius: 11, padding: 13, fontFamily: 'inherit', fontSize: 13.5, fontWeight: 700, cursor: editRBusy ? 'default' : 'pointer', opacity: editRBusy || !editR.name.trim() ? 0.6 : 1 }}>{editRBusy ? 'Guardando…' : 'Guardar'}</button>
            </div>
          </Modal>
        )}
        {scratch && (
          <Modal title="Empezar una rutina desde cero" onClose={() => setScratch(false)}>
            <div style={{ fontSize: 12.5, color: mut(0.55), marginBottom: 14, lineHeight: 1.5 }}>
              Se crea la rutina con los días vacíos y la rutina activa anterior se archiva. Después añades los ejercicios de cada día con el buscador.
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <label style={{ fontSize: 11.5, color: mut(0.55) }}>Nombre de la rutina
                <input autoFocus value={scName} onChange={(e) => setScName(e.target.value)} placeholder="Hipertrofia 4 días · P4" style={{ width: '100%', marginTop: 5, background: colors.surface2, border: '1px solid rgba(255,255,255,0.1)', borderRadius: 10, padding: '11px 12px', color: colors.text, fontFamily: 'inherit', fontSize: 13.5, outline: 'none' }} />
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
                <label style={{ fontSize: 11.5, color: mut(0.55) }}>Días
                  <input value={scDays} onChange={(e) => setScDays(e.target.value.replace(/\D/g, ''))} inputMode="numeric" style={{ width: '100%', marginTop: 5, background: colors.surface2, border: '1px solid rgba(255,255,255,0.1)', borderRadius: 10, padding: '11px 12px', color: colors.text, fontFamily: 'inherit', fontSize: 13.5, outline: 'none' }} />
                </label>
                <label style={{ fontSize: 11.5, color: mut(0.55) }}>Semanas
                  <input value={scWeeks} onChange={(e) => setScWeeks(e.target.value.replace(/\D/g, ''))} inputMode="numeric" style={{ width: '100%', marginTop: 5, background: colors.surface2, border: '1px solid rgba(255,255,255,0.1)', borderRadius: 10, padding: '11px 12px', color: colors.text, fontFamily: 'inherit', fontSize: 13.5, outline: 'none' }} />
                </label>
                <label style={{ fontSize: 11.5, color: mut(0.55) }}>Inicio
                  <input type="date" value={scStart} onChange={(e) => setScStart(e.target.value)} style={{ width: '100%', marginTop: 5, background: colors.surface2, border: '1px solid rgba(255,255,255,0.1)', borderRadius: 10, padding: '11px 12px', color: colors.text, fontFamily: 'inherit', fontSize: 12.5, outline: 'none', colorScheme: 'dark' }} />
                </label>
              </div>
              <button onClick={doScratch} disabled={structBusy} style={{ background: colors.accent, color: '#fff', border: 'none', borderRadius: 11, padding: 13, fontFamily: 'inherit', fontSize: 13.5, fontWeight: 700, cursor: structBusy ? 'default' : 'pointer', opacity: structBusy ? 0.6 : 1 }}>{structBusy ? 'Creando…' : 'Crear rutina vacía'}</button>
            </div>
          </Modal>
        )}
        {mediaFor && (
          <MediaPicker exercise={mediaFor} onClose={() => setMediaFor(null)}
            onSaved={(ex) => { setMediaFor(null); setCatalog((c) => c.map((e) => (e.id === ex.id ? ex : e))); load(true) }} />
        )}
        {swapFor && (
          <ExercisePicker
            catalog={catalog}
            rawName={swapFor.rawName}
            muscleGroup={null}
            onPick={(id) => { const ex = catalog.find((e) => e.id === id); if (ex) assignExercise(swapFor.id, swapFor.rawName, ex, swapFor.wasEmpty) }}
            onCreated={(ex) => { setCatalog((c) => [...c, ex]); assignExercise(swapFor.id, swapFor.rawName, ex, swapFor.wasEmpty) }}
            onClose={() => setSwapFor(null)}
          />
        )}
        {addTo && (
          <ExercisePicker
            catalog={catalog}
            rawName=""
            muscleGroup={null}
            onPick={(id) => addExercise(addTo, catalog.find((e) => e.id === id) ?? null, catalog.find((e) => e.id === id)?.name ?? 'Ejercicio')}
            onCreated={(ex) => { setCatalog((c) => [...c, ex]); addExercise(addTo, ex, ex.name) }}
            onClose={() => setAddTo(null)}
          />
        )}

        {/* músculos trabajados por semana */}
        <div style={{ maxWidth: 520 }}><MapaMuscular clientId={clientId} /></div>

        {/* sesiones (agrupadas por mes, plegables) */}
        <div style={{ ...card, padding: 20 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ fontSize: 15, fontWeight: 700 }}>Sesiones registradas</div>
            <div style={{ fontSize: 11.5, color: mut(0.5) }}>{thisMonthCount} este mes · {workouts.length} en total</div>
          </div>
          <div style={{ fontSize: 12, color: mut(0.5), margin: '4px 0 12px' }}>Agrupadas por mes. Toca un mes y luego una sesión para ver las series.</div>
          {workouts.length === 0 && <div style={{ fontSize: 12.5, color: mut(0.4), padding: '14px 0' }}>Todavía no ha registrado ningún entreno.</div>}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {monthGroups.map(([mk, mWorkouts], gi) => {
              const monthOpen = openMonth === mk || (openMonth === null && gi === 0)
              return (
                <div key={mk}>
                  <button onClick={() => setOpenMonth(monthOpen ? '__none__' : mk)} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 8, background: 'none', border: 'none', color: mut(0.7), fontFamily: 'inherit', cursor: 'pointer', padding: '4px 2px', textAlign: 'left' }}>
                    <span style={{ fontSize: 11, color: mut(0.4) }}>{monthOpen ? '▾' : '▸'}</span>
                    <span style={{ fontSize: 12, fontWeight: 700, textTransform: 'capitalize', flex: 1 }}>{monthName(mk)}</span>
                    <span style={{ fontSize: 11, fontWeight: 700, color: '#fff', background: colors.surface2, borderRadius: 999, padding: '2px 9px' }}>{mWorkouts.length}</span>
                  </button>
                  {monthOpen && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 6 }}>
                      {mWorkouts.map((w) => {
                        const dayName = full?.days.find((d) => d.id === w.day_id)?.name ?? 'Entreno'
                        const open = openW === w.id
                        const ls = logs.get(w.id) ?? []
                        const done = ls.filter((l) => l.done)
                        const vol = done.reduce((s2, l) => s2 + Number(l.weight ?? 0) * Number(l.reps ?? 0), 0)
                        const byEx = new Map<string, SetLog[]>()
                        for (const l of done) { const k = l.exercise_id ?? l.item_id ?? '?'; if (!byEx.has(k)) byEx.set(k, []); byEx.get(k)!.push(l) }
                        const dur = workoutMinutes(w)
                        return (
                          <div key={w.id} style={{ background: colors.surface2, borderRadius: 12, overflow: 'hidden' }}>
                            <button onClick={() => toggleW(w)} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '11px 14px', background: 'none', border: 'none', color: colors.text, fontFamily: 'inherit', cursor: 'pointer', textAlign: 'left' }}>
                              <span style={{ width: 9, height: 9, borderRadius: '50%', background: w.finished_at ? colors.green : colors.amber, flex: 'none' }} />
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ fontSize: 13, fontWeight: 700 }}>{dayName} <span style={{ color: mut(0.45), fontWeight: 500 }}>· {fullDate(w.log_date)}</span></div>
                                <div style={{ fontSize: 11, color: mut(0.45), marginTop: 2 }}>{w.finished_at ? `Completado${dur ? ` · ${dur} min` : ''}` : 'Sin terminar'}{w.notes ? ` · “${w.notes.split('\n')[0]}”` : ''}</div>
                              </div>
                              <span style={{ color: mut(0.4), fontSize: 12 }}>{open ? '▴' : '▾'}</span>
                            </button>
                            {open && (
                              <div style={{ padding: '0 14px 12px' }}>
                                {ls.length === 0 ? <div style={{ fontSize: 12, color: mut(0.4) }}>Cargando…</div> : (
                                  <>
                                    <div style={{ fontSize: 11.5, color: mut(0.55), marginBottom: 8 }}>{done.length} series · {vol >= 1000 ? `${(vol / 1000).toFixed(1)} t` : `${Math.round(vol)} kg`} de volumen</div>
                                    {Array.from(byEx.entries()).map(([k, sets]) => (
                                      <div key={k} style={{ fontSize: 12, padding: '6px 0', borderTop: '1px solid rgba(255,255,255,0.05)' }}>
                                        <span style={{ fontWeight: 600 }}>{exNames.get(k) ?? 'Ejercicio'}</span>
                                        <span style={{ color: mut(0.6) }}> · {sets.sort((a, b) => a.position - b.position).map((s2) => `${s2.weight ?? '—'}×${s2.reps ?? (s2.duration_s ? `${s2.duration_s}s` : '—')}${s2.rir != null ? ` @${s2.rir}` : s2.rpe != null ? ` RPE${s2.rpe}` : ''}`).join(' · ')}</span>
                                        {sets.find((s2) => s2.detail?.note) && <div style={{ fontSize: 11, color: mut(0.5), fontStyle: 'italic', marginTop: 2 }}>“{sets.find((s2) => s2.detail?.note)!.detail.note}”</div>}
                                      </div>
                                    ))}
                                    {w.notes && <div style={{ fontSize: 12, color: mut(0.6), marginTop: 8, whiteSpace: 'pre-wrap' }}>{w.notes}</div>}
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {/* rutinas: activa destacada + historial plegado */}
      <div style={{ flex: '1 1 280px', ...card, padding: 20 }}>
        <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 12 }}>Rutinas</div>
        {routines.length === 0 && <div style={{ fontSize: 12.5, color: mut(0.4) }}>Ninguna todavía.</div>}
        {(() => {
          const active = routines.filter((r) => r.status === 'active')
          const old = routines.filter((r) => r.status !== 'active')
          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {active.map((r) => <RoutineRow key={r.id} r={r} highlight onActivate={activate} onArchive={archive} onRemove={remove} />)}
              {active.length === 0 && <div style={{ fontSize: 12, color: mut(0.45), padding: '2px 0 6px' }}>No hay rutina activa.</div>}
              {old.length > 0 && (
                <>
                  <button onClick={() => setShowOldRoutines((v) => !v)} style={{ display: 'flex', alignItems: 'center', gap: 7, background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', padding: '6px 2px', marginTop: 2 }}>
                    <span style={{ color: mut(0.4), fontSize: 11 }}>{showOldRoutines ? '▾' : '▸'}</span>
                    <span style={{ fontSize: 11.5, fontWeight: 700, color: mut(0.6) }}>Historial</span>
                    <span style={{ fontSize: 10.5, fontWeight: 700, color: mut(0.5), background: colors.surface2, borderRadius: 999, padding: '2px 8px' }}>{old.length}</span>
                  </button>
                  {showOldRoutines && old.map((r) => <RoutineRow key={r.id} r={r} onActivate={activate} onArchive={archive} onRemove={remove} />)}
                </>
              )}
            </div>
          )
        })()}
      </div>
    </div>
  )
}

function RoutineRow({ r, highlight, onActivate, onArchive, onRemove }: { r: Routine; highlight?: boolean; onActivate: (r: Routine) => void; onArchive: (r: Routine) => void; onRemove: (r: Routine) => void }) {
  return (
    <div style={{ background: highlight ? 'rgba(74,222,128,0.06)' : colors.surface2, border: highlight ? '1px solid rgba(74,222,128,0.3)' : '1px solid transparent', borderRadius: 12, padding: '11px 13px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 999, color: r.status === 'active' ? colors.green : mut(0.5), background: r.status === 'active' ? 'rgba(74,222,128,0.14)' : 'rgba(255,255,255,0.06)' }}>{r.status === 'active' ? 'Activa' : r.status === 'archived' ? 'Archivada' : 'Borrador'}</span>
        <span style={{ fontSize: 13, fontWeight: 600, flex: 1 }}>{r.name}</span>
      </div>
      <div style={{ fontSize: 11, color: mut(0.45), marginTop: 4 }}>{fullDate(r.created_at.slice(0, 10))}{r.weeks ? ` · ${r.weeks} sem.` : ''}</div>
      <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
        {r.status !== 'active' && <button onClick={() => onActivate(r)} style={{ background: 'none', border: '1px solid rgba(255,255,255,0.14)', color: colors.text, borderRadius: 8, padding: '5px 10px', fontFamily: 'inherit', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}>Activar</button>}
        {r.status === 'active' && <button onClick={() => onArchive(r)} style={{ background: 'none', border: '1px solid rgba(255,255,255,0.14)', color: colors.text, borderRadius: 8, padding: '5px 10px', fontFamily: 'inherit', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}>Archivar</button>}
        <button onClick={() => onRemove(r)} style={{ background: 'none', border: 'none', color: mut(0.4), fontFamily: 'inherit', fontSize: 11, fontWeight: 600, cursor: 'pointer', marginLeft: 'auto' }}>Eliminar</button>
      </div>
    </div>
  )
}

function monthName(key: string): string {
  const M = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']
  const [y, m] = key.split('-').map(Number)
  return `${M[m - 1]} ${y}`
}
