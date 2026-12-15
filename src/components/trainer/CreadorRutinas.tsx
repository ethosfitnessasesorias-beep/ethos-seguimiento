import { IN_DEVELOPMENT } from '../../lib/features'
import { useEffect, useMemo, useState } from 'react'
import { colors, mut } from '../../theme'
import { listClients, type Profile } from '../../lib/db'
import { todayStr } from '../../lib/events'
import { GROUP_TECHNIQUES, parseRoutineDoc, TECHNIQUE_INFO, type ParsedRoutine, type ParsedSet, type SetKind, type Technique } from '../../lib/routineContract'
import { addAlias, listExercises, resolveExercise, seedCatalog, type Exercise } from '../../lib/exercises'
import { computeGroups, importRoutine, itemKey, WEEKDAY_LABELS, type ImportOptions } from '../../lib/routines'
import ExerciseMedia from '../ExerciseMedia'
import ExercisePicker from './ExercisePicker'
import MediaPicker from './MediaPicker'
import SetsEditor, { tdaiTechniques, type EditSet } from './SetsEditor'

// ============================================================
//  CREADOR DE RUTINAS (entrenador)
//  Pega el documento con el bloque JSON → previsualiza, resuelve los
//  ejercicios y asigna. Determinista: no interpreta texto libre.
// ============================================================

const card: React.CSSProperties = { background: colors.surface1, border: '1px solid rgba(255,255,255,0.06)', borderRadius: 16 }

type Step = 'input' | 'review' | 'done'

interface Resolved {
  key: string // día.item
  dayIdx: number
  itemIdx: number
  rawName: string
  muscleGroup: string | null
  exerciseId: string | null
  level: 'exacto' | 'seguro' | 'sugerencia' | 'ninguno'
  options: { id: string; name: string; score: number }[]
  /** Asignado por parecido (no por identificador ni por nombre exacto), o el
   *  identificador del JSON no existe: hay que confirmarlo a ojo. */
  check?: boolean
}

export default function CreadorRutinas({ initialClientId, onAssigned }: { initialClientId?: string | null; onAssigned?: (clientId: string) => void }) {
  const [step, setStep] = useState<Step>('input')
  const [text, setText] = useState('')
  const [clients, setClients] = useState<Profile[]>([])
  const [clientId, setClientId] = useState<string | null>(initialClientId ?? null)
  const [catalog, setCatalog] = useState<Exercise[]>([])
  const [startsOn, setStartsOn] = useState(todayStr())
  const [weeks, setWeeks] = useState('')
  const [addToAgenda, setAddToAgenda] = useState(true)
  const [parsed, setParsed] = useState<ParsedRoutine | null>(null)
  const [errors, setErrors] = useState<string[]>([])
  const [warnings, setWarnings] = useState<string[]>([])
  const [resolved, setResolved] = useState<Resolved[]>([])
  const [dayIdx, setDayIdx] = useState(0)
  const [picker, setPicker] = useState<string | null>(null) // key del item
  const [mediaFor, setMediaFor] = useState<Exercise | null>(null) // ejercicio al que cambiar la demostración
  const [adding, setAdding] = useState(false) // selector para añadir un ejercicio al día
  const [dragIdx, setDragIdx] = useState<number | null>(null)
  const [overIdx, setOverIdx] = useState<number | null>(null)
  const [renamingDay, setRenamingDay] = useState<number | null>(null)
  const [renameVal, setRenameVal] = useState('')
  const [editKey, setEditKey] = useState<string | null>(null) // item expandido para editar series
  const [intMode, setIntMode] = useState<'rir' | 'rpe'>('rir')
  const [seeding, setSeeding] = useState(false)
  const [clientSearch, setClientSearch] = useState('')
  const [assigning, setAssigning] = useState(false)
  const [assignErr, setAssignErr] = useState<string | null>(null)

  useEffect(() => {
    listClients('active').then(setClients).catch(() => {})
    listExercises().then(async (ex) => {
      // Primera vez: sembrar el catálogo curado.
      if (ex.length === 0) {
        setSeeding(true)
        try { await seedCatalog(); setCatalog(await listExercises()) } catch { setCatalog([]) } finally { setSeeding(false) }
      } else setCatalog(ex)
    }).catch(() => {})
  }, [])

  const selClient = clients.find((c) => c.id === clientId) ?? null

  const generate = () => {
    const res = parseRoutineDoc(text)
    setErrors(res.errors)
    setWarnings(res.warnings)
    if (!res.routine) { setParsed(null); return }
    setParsed(res.routine)
    if (res.routine.weeks) setWeeks(String(res.routine.weeks))
    if (res.routine.starts_on) setStartsOn(res.routine.starts_on)
    // Resolver cada ejercicio contra el catálogo.
    const r: Resolved[] = []
    res.routine.days.forEach((d, di) => {
      d.items.forEach((it, ii) => {
        const m = resolveExercise(it.raw_name, catalog, it.muscle_group)
        const preset = it.exercise_slug ? catalog.find((e) => e.slug === it.exercise_slug) : null
        r.push({
          key: itemKey(di, ii), dayIdx: di, itemIdx: ii, rawName: it.raw_name, muscleGroup: it.muscle_group,
          exerciseId: preset?.id ?? (m.level === 'exacto' || m.level === 'seguro' ? m.best?.id ?? null : null),
          level: m.level,
          // Por identificador o por nombre exacto no hay duda. Por parecido, o si
          // el identificador del JSON no existe en el catálogo, se pide confirmar.
          check: !preset && ((m.level === 'seguro') || (!!it.exercise_slug && m.level === 'exacto')),
          options: m.options.map((o) => ({ id: o.candidate.id, name: o.candidate.name, score: o.score })),
        })
      })
    })
    setResolved(r)
    setDayIdx(0)
    setStep('review')
  }

  const exById = useMemo(() => new Map(catalog.map((e) => [e.id, e])), [catalog])

  // --- edición de series de la rutina en memoria (antes de asignar) ---
  const num = (v: string): number | null => (v.trim() === '' ? null : Number(v.replace(',', '.')))
  const toEdit = (ps: ParsedSet): EditSet => ({
    kind: ps.kind, reps: ps.reps != null ? String(ps.reps) : '', repsMin: ps.reps_min != null ? String(ps.reps_min) : '',
    repsMax: ps.reps_max != null ? String(ps.reps_max) : '', weight: ps.target_weight != null ? String(ps.target_weight) : '',
    rir: ps.rir != null ? String(ps.rir) : '', rpe: ps.rpe != null ? String(ps.rpe) : '', tempo: ps.tempo ?? '',
    rest: ps.rest_s != null ? String(ps.rest_s) : '', secs: ps.duration_s != null ? String(ps.duration_s) : '',
    detail: ps.detail ?? {}, notes: ps.notes ?? '',
  })
  const setDayWeekday = (di: number, wd: number | null) => {
    setParsed((prev) => (prev ? { ...prev, days: prev.days.map((d, x) => (x === di ? { ...d, weekday: wd } : d)) } : prev))
  }

  const mutateItem = (di: number, ii: number, fn: (sets: ParsedSet[], it: ParsedRoutine['days'][number]['items'][number]) => void) => {
    setParsed((prev) => {
      if (!prev) return prev
      const days = prev.days.map((d, x) => x !== di ? d : { ...d, items: d.items.map((it, y) => {
        if (y !== ii) return it
        const sets = it.sets.map((z) => ({ ...z, detail: { ...z.detail } }))
        const copy = { ...it, sets }
        fn(sets, copy)
        return copy
      }) })
      return { ...prev, days }
    })
  }
  const editSet = (di: number, ii: number, si: number, patch: Partial<EditSet>) => mutateItem(di, ii, (sets) => {
    const s = sets[si]
    if (patch.kind !== undefined) { s.kind = patch.kind as SetKind; s.counts_for_progress = patch.kind !== 'approach' }
    if (patch.reps !== undefined) { s.reps = num(patch.reps); if (s.reps != null) { s.reps_min = null; s.reps_max = null } }
    if (patch.repsMin !== undefined) { s.reps_min = num(patch.repsMin); if (s.reps_min != null) s.reps = null }
    if (patch.repsMax !== undefined) { s.reps_max = num(patch.repsMax); if (s.reps_max != null) s.reps = null }
    if (patch.weight !== undefined) s.target_weight = num(patch.weight)
    if (patch.rir !== undefined) s.rir = num(patch.rir)
    if (patch.rpe !== undefined) s.rpe = num(patch.rpe)
    if (patch.rest !== undefined) s.rest_s = num(patch.rest)
    if (patch.secs !== undefined) s.duration_s = num(patch.secs)
    if (patch.tempo !== undefined) s.tempo = patch.tempo.trim() || null
    if (patch.detail !== undefined) s.detail = patch.detail
    if (patch.notes !== undefined) s.notes = patch.notes.trim() || null
  })
  const addSetTo = (di: number, ii: number) => mutateItem(di, ii, (sets) => {
    const last = sets[sets.length - 1]
    sets.push({ kind: 'normal', counts_for_progress: true, reps: last?.reps ?? null, reps_min: last?.reps_min ?? null, reps_max: last?.reps_max ?? null, target_weight: last?.target_weight ?? null, rir: last?.rir ?? null, rpe: last?.rpe ?? null, tempo: null, rest_s: last?.rest_s ?? null, duration_s: null, detail: {}, notes: null })
  })
  const delSetFrom = (di: number, ii: number, si: number) => mutateItem(di, ii, (sets) => { if (sets.length > 1) sets.splice(si, 1) })
  const moveItem = (di: number, from: number, dir: -1 | 1) => {
    const to = from + dir
    setParsed((prev) => {
      if (!prev) return prev
      const items = [...prev.days[di].items]
      if (to < 0 || to >= items.length) return prev
      ;[items[from], items[to]] = [items[to], items[from]]
      const days = prev.days.map((d, x) => (x === di ? { ...d, items } : d))
      return { ...prev, days }
    })
    setResolved((rs) => {
      const inDay = rs.filter((r) => r.dayIdx === di).sort((a, b) => a.itemIdx - b.itemIdx)
      const toIdx = from + dir
      if (toIdx < 0 || toIdx >= inDay.length) return rs
      ;[inDay[from], inDay[toIdx]] = [inDay[toIdx], inDay[from]]
      // reasignar itemIdx y key según el nuevo orden
      const reindexed = inDay.map((r, i) => ({ ...r, itemIdx: i, key: itemKey(di, i) }))
      const others = rs.filter((r) => r.dayIdx !== di)
      return [...others, ...reindexed]
    })
    setEditKey(null)
  }
  // Reordena, quita o añade ejercicios de un día. `order` es la lista de
  // índices ANTIGUOS en su nuevo orden (-1 = el ejercicio nuevo). La rutina y la
  // tabla de ejercicios asignados se recolocan con la MISMA lista, así que una
  // asignación nunca puede acabar en otro ejercicio.
  const applyDayOrder = (di: number, order: number[], added?: { item: ParsedRoutine['days'][number]['items'][number]; res: Pick<Resolved, 'rawName' | 'muscleGroup' | 'exerciseId' | 'level' | 'options'> }) => {
    setParsed((prev) => {
      if (!prev) return prev
      const old = prev.days[di].items
      const items = order.map((o, i) => ({ ...(o === -1 ? added!.item : old[o]), position: i + 1 }))
      return { ...prev, days: prev.days.map((dd, x) => (x === di ? { ...dd, items } : dd)) }
    })
    setResolved((rs) => {
      const inDay = rs.filter((r) => r.dayIdx === di).sort((a, b) => a.itemIdx - b.itemIdx)
      const next = order.map((o, i) => ({ ...(o === -1 ? added!.res : inDay[o]), dayIdx: di, itemIdx: i, key: itemKey(di, i) })) as Resolved[]
      return [...rs.filter((r) => r.dayIdx !== di), ...next]
    })
    setEditKey(null)
  }
  const dropItem = (di: number, to: number) => {
    const from = dragIdx
    setDragIdx(null)
    setOverIdx(null)
    if (from == null || !parsed || from === to) return
    const order = parsed.days[di].items.map((_x, i) => i)
    const [m] = order.splice(from, 1)
    order.splice(to, 0, m)
    applyDayOrder(di, order)
  }
  const removeItem = (di: number, ii: number, name: string) => {
    if (!parsed) return
    if (!window.confirm(`¿Quitar "${name}" de este día?`)) return
    applyDayOrder(di, parsed.days[di].items.map((_x, i) => i).filter((i) => i !== ii))
  }
  const addItemToDay = (di: number, ex: Exercise) => {
    if (!parsed) return
    const mkSet = (): ParsedSet => ({ kind: 'normal', counts_for_progress: true, reps: 10, reps_min: null, reps_max: null, target_weight: null, rir: null, rpe: null, tempo: null, rest_s: 90, duration_s: null, detail: {}, notes: null })
    applyDayOrder(di, [...parsed.days[di].items.map((_x, i) => i), -1], {
      item: { raw_name: ex.name, muscle_group: ex.muscle_group, exercise_slug: null, position: 0, technique: 'normal', group_key: null, notes: null, sets: [mkSet(), mkSet(), mkSet()] },
      res: { rawName: ex.name, muscleGroup: ex.muscle_group, exerciseId: ex.id, level: 'exacto', options: [] },
    })
    setAdding(false)
  }
  // ---- días ----
  const addDayToRoutine = () => {
    if (!parsed) return
    const n = parsed.days.length
    setParsed((prev) => (prev ? { ...prev, days: [...prev.days, { name: `Día ${prev.days.length + 1}`, weekday: null, notes: null, items: [] }] } : prev))
    setDayIdx(n)
    setEditKey(null)
  }
  const removeDay = (di: number) => {
    if (!parsed) return
    if (parsed.days.length <= 1) { window.alert('La rutina necesita al menos un día.'); return }
    if (!window.confirm(`¿Borrar el día "${parsed.days[di].name}" con todos sus ejercicios?`)) return
    setParsed((prev) => (prev ? { ...prev, days: prev.days.filter((_x, i) => i !== di) } : prev))
    setResolved((rs) => rs.filter((r) => r.dayIdx !== di).map((r) => (r.dayIdx > di ? { ...r, dayIdx: r.dayIdx - 1, key: itemKey(r.dayIdx - 1, r.itemIdx) } : r)))
    setDayIdx(0)
    setEditKey(null)
  }
  const saveDayName = (di: number) => {
    const nm = renameVal.trim()
    setRenamingDay(null)
    if (nm) setParsed((prev) => (prev ? { ...prev, days: prev.days.map((dd, x) => (x === di ? { ...dd, name: nm } : dd)) } : prev))
  }
  const setTechnique = (di: number, ii: number, t: Technique) => mutateItem(di, ii, (_s, it) => { it.technique = t })
  const toggleLink = (di: number, i: number) => {
    setParsed((prev) => {
      if (!prev) return prev
      const items = prev.days[di].items
      const links = items.slice(0, -1).map((it, k) => !!it.group_key && it.group_key === items[k + 1].group_key)
      links[i] = !links[i]
      let n = 0
      const groups = computeGroups(items, links, () => String.fromCharCode(65 + n++))
      const newItems = items.map((it, k) => ({ ...it, group_key: groups[k].group_id, technique: groups[k].technique }))
      const days = prev.days.map((d, x) => (x === di ? { ...d, items: newItems } : d))
      return { ...prev, days }
    })
  }
  const assign = (key: string, exId: string | null) => {
    setResolved((rs) => rs.map((r) => (r.key === key ? { ...r, exerciseId: exId, level: exId ? 'seguro' : 'ninguno', check: false } : r)))
    // Aprender el alias (la próxima vez será exacto) SÓLO si el ejercicio estaba
    // sin asignar. Si ya tenía uno y se cambia por otro a propósito, aprenderlo
    // enseñaría a la app a confundir esos dos ejercicios en futuras rutinas.
    const r = resolved.find((x) => x.key === key)
    const ex = exId ? exById.get(exId) : null
    if (r && ex && !r.exerciseId) addAlias(ex, r.rawName).catch(() => {})
    setPicker(null)
  }

  const unassignedCount = resolved.filter((r) => !r.exerciseId).length
  const checkCount = resolved.filter((r) => r.exerciseId && r.check).length
  const confirmMatch = (key: string) => setResolved((rs) => rs.map((r) => (r.key === key ? { ...r, check: false } : r)))
  const canAssign = !!clientId && !!parsed && !assigning

  const doAssign = async () => {
    if (!parsed || !clientId) return
    setAssigning(true)
    setAssignErr(null)
    try {
      const exerciseIds = new Map(resolved.map((r) => [r.key, r.exerciseId]))
      const opts: ImportOptions = {
        clientId, exerciseIds, startsOn: addToAgenda ? startsOn : (startsOn || null),
        weeks: weeks ? Number(weeks) : parsed.weeks, addToAgenda, archivePrevious: true,
      }
      await importRoutine(parsed, opts)
      setStep('done')
    } catch (e) {
      setAssignErr(e instanceof Error ? e.message : 'No se pudo asignar la rutina.')
    } finally {
      setAssigning(false)
    }
  }

  const reset = () => { setStep('input'); setText(''); setParsed(null); setErrors([]); setWarnings([]); setResolved([]) }

  // ---------------- PASO 3: asignada ----------------
  if (step === 'done' && parsed) {
    return (
      <div style={{ maxWidth: 640, margin: '30px auto', ...card, borderRadius: 20, padding: 34, textAlign: 'center' }} className="anim-fade">
        <div className="anim-pop" style={{ width: 64, height: 64, margin: '0 auto', borderRadius: '50%', background: colors.accent, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 10px 30px rgba(219,24,9,0.4)' }}>
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
        </div>
        <div style={{ fontSize: 22, fontWeight: 800, marginTop: 16 }}>Rutina asignada a {selClient?.full_name?.split(' ')[0]}</div>
        <div style={{ fontSize: 13, color: mut(0.55), marginTop: 6, lineHeight: 1.5 }}>{parsed.name} · {parsed.days.length} días{addToAgenda ? ` · añadida a su agenda desde ${startsOn}` : ''}. Ya la ve en su app.</div>
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.min(4, parsed.days.length)},1fr)`, gap: 10, marginTop: 22 }}>
          {parsed.days.slice(0, 4).map((d, i) => (
            <div key={i} style={{ background: colors.surface2, borderRadius: 13, padding: '14px 8px' }}><div style={{ fontSize: 20, fontWeight: 800, color: colors.accent }}>{String.fromCharCode(65 + i)}</div><div style={{ fontSize: 12.5, fontWeight: 600, marginTop: 4 }}>{d.name.split('·').pop()?.trim()}</div><div style={{ fontSize: 11, color: mut(0.45), marginTop: 2 }}>{d.items.length} ej.</div></div>
          ))}
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', gap: 10, marginTop: 24, flexWrap: 'wrap' }}>
          {onAssigned && clientId && <button onClick={() => onAssigned(clientId)} style={{ background: colors.accent, color: '#fff', border: 'none', borderRadius: 12, padding: '13px 20px', fontFamily: 'inherit', fontSize: 13.5, fontWeight: 700, cursor: 'pointer' }}>Ver en la ficha del cliente</button>}
          <button onClick={reset} style={{ background: colors.surface2, color: colors.text, border: '1px solid rgba(255,255,255,0.1)', borderRadius: 12, padding: '13px 20px', fontFamily: 'inherit', fontSize: 13.5, fontWeight: 600, cursor: 'pointer' }}>Crear otra rutina</button>
        </div>
      </div>
    )
  }

  // ---------------- PASO 2: revisión ----------------
  if (step === 'review' && parsed) {
    const dayResolved = resolved.filter((r) => r.dayIdx === dayIdx).sort((a, b) => a.itemIdx - b.itemIdx)
    const day = parsed.days[dayIdx]
    const techCount = new Map<string, number>()
    parsed.days.forEach((d) => d.items.forEach((it) => {
      const all = new Set<string>(tdaiTechniques(it.sets))
      if (it.technique !== 'normal') all.add(it.technique)
      all.forEach((k) => techCount.set(k, (techCount.get(k) ?? 0) + 1))
    }))
    return (
      <div className="anim-fade">
        <Header step={2} />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' }}>
          <div style={{ flex: '1 1 640px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
            {warnings.length > 0 && (
              <div style={{ ...card, border: '1px solid rgba(245,166,35,0.3)', padding: '16px 18px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={colors.amber} strokeWidth="2"><path d="M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z" /><path d="M12 9v4M12 17h.01" /></svg>
                  <span style={{ fontSize: 14, fontWeight: 700 }}>Avisos</span>
                  <span style={{ fontSize: 11, fontWeight: 700, color: colors.amber, background: 'rgba(245,166,35,0.14)', padding: '3px 9px', borderRadius: 999 }}>{warnings.length}</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {warnings.map((w, i) => <div key={i} style={{ fontSize: 12, color: mut(0.7), lineHeight: 1.45, paddingLeft: 10, borderLeft: '2px solid rgba(245,166,35,0.4)' }}>{w}</div>)}
                </div>
              </div>
            )}
            {unassignedCount > 0 && (
              <div style={{ ...card, border: '1px solid rgba(219,24,9,0.3)', padding: '13px 16px', fontSize: 12.5, color: mut(0.75), lineHeight: 1.5 }}>
                Hay <b style={{ color: colors.text }}>{unassignedCount} ejercicio{unassignedCount > 1 ? 's' : ''} sin asignar</b>. Tócalos para elegir el correcto o crea uno nuevo. Sin asignar, el cliente no verá su demostración.
              </div>
            )}

            <div style={{ ...card, padding: '6px 16px 18px' }}>
              <div style={{ display: 'flex', gap: 4, borderBottom: '1px solid rgba(255,255,255,0.07)', marginBottom: 10, overflowX: 'auto' }} className="om-scroll">
                {parsed.days.map((d, i) => {
                  const bad = resolved.some((r) => r.dayIdx === i && (!r.exerciseId || r.check))
                  if (renamingDay === i) return <input key={i} autoFocus value={renameVal} onChange={(e) => setRenameVal(e.target.value)} onBlur={() => saveDayName(i)} onKeyDown={(e) => { if (e.key === 'Enter') saveDayName(i); if (e.key === 'Escape') setRenamingDay(null) }} style={{ flex: 'none', width: 190, background: colors.surface2, border: `1px solid ${colors.accent}`, borderRadius: 8, padding: '7px 9px', color: colors.text, fontFamily: 'inherit', fontSize: 13, fontWeight: 600, outline: 'none', margin: '6px 0' }} />
                  return <button key={i} onClick={() => setDayIdx(i)} onDoubleClick={() => { setRenamingDay(i); setRenameVal(d.name) }} title="Doble clic para renombrar" style={{ flex: 'none', whiteSpace: 'nowrap', background: 'none', border: 'none', borderBottom: `2px solid ${i === dayIdx ? colors.accent : 'transparent'}`, color: i === dayIdx ? colors.text : mut(0.5), fontFamily: 'inherit', fontSize: 13.5, fontWeight: 600, padding: '13px 10px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}>{d.name}{bad ? <span style={{ width: 7, height: 7, borderRadius: '50%', background: colors.amber }} /> : null}</button>
                })}
                <button onClick={addDayToRoutine} title="Añadir un día" style={{ flex: 'none', background: 'none', border: '1px dashed rgba(255,255,255,0.18)', borderRadius: 8, color: mut(0.55), fontFamily: 'inherit', fontSize: 12, fontWeight: 700, padding: '6px 11px', margin: '7px 4px', cursor: 'pointer' }}>+ Día</button>
              </div>
              {day.notes && <div style={{ fontSize: 12, color: mut(0.55), fontStyle: 'italic', padding: '0 0 10px' }}>{day.notes}</div>}
              <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 6, paddingBottom: 6, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 11.5, color: mut(0.45) }}>{day.items.length} ejercicios · arrastra una fila para reordenar</span>
                <span style={{ flex: 1 }} />
                <button onClick={() => { setRenamingDay(dayIdx); setRenameVal(day.name) }} style={{ background: 'none', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, color: mut(0.6), fontFamily: 'inherit', fontSize: 11, fontWeight: 600, padding: '5px 10px', cursor: 'pointer' }}>✎ Renombrar día</button>
                <button onClick={() => removeDay(dayIdx)} style={{ background: 'none', border: '1px solid rgba(219,24,9,0.3)', borderRadius: 8, color: '#f5a99f', fontFamily: 'inherit', fontSize: 11, fontWeight: 600, padding: '5px 10px', cursor: 'pointer' }}>Borrar día</button>
                <span style={{ fontSize: 11, color: mut(0.45) }}>Intensidad:</span>
                <div style={{ display: 'flex', gap: 3, background: colors.surface2, borderRadius: 999, padding: 3 }}>
                  {(['rir', 'rpe'] as const).map((m) => <button key={m} onClick={() => setIntMode(m)} style={{ background: intMode === m ? colors.accent : 'transparent', color: intMode === m ? '#fff' : mut(0.55), border: 'none', borderRadius: 999, padding: '4px 10px', fontFamily: 'inherit', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>{m.toUpperCase()}</button>)}
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {dayResolved.map((r) => {
                  const it = day.items[r.itemIdx]
                  const ex = r.exerciseId ? exById.get(r.exerciseId) : null
                  const t = TECHNIQUE_INFO[it.technique as Technique]
                  const ss = !!it.group_key
                  const editing = editKey === r.key
                  return (
                    <div key={r.key}
                      draggable={!editing}
                      onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', r.key); const i = r.itemIdx; setTimeout(() => setDragIdx(i), 0) }}
                      onDragEnd={() => { setDragIdx(null); setOverIdx(null) }}
                      onDragEnter={(e) => { if (dragIdx != null) { e.preventDefault(); setOverIdx(r.itemIdx) } }}
                      onDragOver={(e) => { if (dragIdx != null) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (overIdx !== r.itemIdx) setOverIdx(r.itemIdx) } }}
                      onDragLeave={() => setOverIdx((c) => (c === r.itemIdx ? null : c))}
                      onDrop={(e) => { e.preventDefault(); dropItem(r.dayIdx, r.itemIdx) }}
                      style={{ borderTop: '1px solid rgba(255,255,255,0.05)', borderLeft: ss ? '3px solid #a78bfa' : '3px solid transparent', paddingLeft: 8, cursor: editing ? 'default' : 'grab', opacity: dragIdx === r.itemIdx ? 0.4 : 1, borderRadius: 10, background: overIdx === r.itemIdx && dragIdx != null && dragIdx !== r.itemIdx ? 'rgba(219,24,9,0.14)' : 'transparent', outline: overIdx === r.itemIdx && dragIdx != null && dragIdx !== r.itemIdx ? `1px dashed ${colors.accent}` : 'none' }}>
                      <div style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '11px 0' }}>
                        <span title="Arrastra la fila para reordenar" style={{ flex: 'none', color: mut(0.35), fontSize: 14, lineHeight: 1, userSelect: 'none' }}>⠿</span>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: 'none' }}>
                          <button onClick={() => moveItem(r.dayIdx, r.itemIdx, -1)} disabled={r.itemIdx === 0} title="Subir" style={{ background: 'none', border: 'none', color: r.itemIdx === 0 ? mut(0.2) : mut(0.55), cursor: r.itemIdx === 0 ? 'default' : 'pointer', fontSize: 12, padding: 0, lineHeight: 1 }}>▲</button>
                          <button onClick={() => moveItem(r.dayIdx, r.itemIdx, 1)} disabled={r.itemIdx === day.items.length - 1} title="Bajar" style={{ background: 'none', border: 'none', color: r.itemIdx === day.items.length - 1 ? mut(0.2) : mut(0.55), cursor: r.itemIdx === day.items.length - 1 ? 'default' : 'pointer', fontSize: 12, padding: 0, lineHeight: 1 }}>▼</button>
                        </div>
                        <button onClick={() => ex && setMediaFor(ex)} disabled={!ex} title={ex ? 'Cambiar demostración (GIF o vídeo)' : ''} style={{ width: 56, flex: 'none', position: 'relative', padding: 0, background: 'none', border: 'none', cursor: ex ? 'pointer' : 'default', borderRadius: 8 }}><ExerciseMedia exercise={ex ?? null} height={44} radius={8} />{ex && <span style={{ position: 'absolute', right: 2, bottom: 2, fontSize: 9, fontWeight: 800, background: 'rgba(8,8,8,0.82)', color: '#fff', borderRadius: 5, padding: '1px 4px', pointerEvents: 'none' }}>✎</span>}</button>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <span style={{ fontSize: 13.5, fontWeight: 600 }}>{ex?.name ?? r.rawName}</span>
                            {ss && <span style={{ fontSize: 10, fontWeight: 700, color: '#a78bfa', background: 'rgba(167,139,250,0.14)', padding: '2px 8px', borderRadius: 999 }}>Superserie {it.group_key}</span>}
                            {it.technique !== 'normal' && !GROUP_TECHNIQUES.includes(it.technique as Technique) && <span style={{ fontSize: 10, fontWeight: 700, color: t.color, background: `${t.color}22`, padding: '2px 8px', borderRadius: 999 }}>{t.label}</span>}
                            {tdaiTechniques(it.sets).filter((k) => k !== it.technique).map((k) => { const ti = TECHNIQUE_INFO[k]; return <span key={k} style={{ fontSize: 10, fontWeight: 700, color: ti.color, background: `${ti.color}22`, padding: '2px 8px', borderRadius: 999 }}>{ti.label}</span> })}
                          </div>
                          <div style={{ fontSize: 11.5, color: mut(0.5), marginTop: 3 }}>
                            {it.sets.length} series · {it.sets.map((sx) => sx.kind === 'approach' ? 'ap' : sx.reps_min != null ? `${sx.reps_min}-${sx.reps_max}` : sx.kind === 'amrap' ? 'AMRAP' : sx.duration_s != null ? `${sx.duration_s}s` : String(sx.reps ?? '—')).join('/')}
                            {it.sets[0]?.target_weight != null ? ` · ${it.sets.find((sx) => sx.counts_for_progress)?.target_weight ?? it.sets[0].target_weight} kg` : ''}
                            {!ex && <span style={{ color: colors.amber, fontWeight: 600 }}> · pautado como “{r.rawName}”</span>}
                          </div>
                          {ex && r.check && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 6, fontSize: 11.5, color: '#fbbf24', background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.4)', borderRadius: 9, padding: '6px 9px' }}>
                              <span style={{ flex: 1, minWidth: 160, lineHeight: 1.4 }}>⚠ Reconocido por parecido: pautaste <b>“{r.rawName}”</b>. ¿Es el mismo ejercicio?</span>
                              <button onClick={() => confirmMatch(r.key)} style={{ background: 'rgba(245,158,11,0.18)', border: '1px solid rgba(245,158,11,0.5)', color: '#fde68a', borderRadius: 7, padding: '4px 9px', fontFamily: 'inherit', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>Sí, es este</button>
                              <button onClick={() => setPicker(r.key)} style={{ background: 'none', border: '1px solid rgba(255,255,255,0.15)', color: mut(0.7), borderRadius: 7, padding: '4px 9px', fontFamily: 'inherit', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>No, elegir otro</button>
                            </div>
                          )}
                        </div>
                        <div style={{ flex: 'none', textAlign: 'right', display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-end' }}>
                          {ex ? (
                            <button onClick={() => setPicker(r.key)} style={{ background: 'none', border: '1px solid rgba(255,255,255,0.12)', color: mut(0.7), borderRadius: 9, padding: '6px 11px', fontFamily: 'inherit', fontSize: 11.5, fontWeight: 600, cursor: 'pointer' }}>Cambiar ejercicio</button>
                          ) : r.options.length > 0 ? (
                            <>
                              {r.options.slice(0, 2).map((o) => <button key={o.id} onClick={() => assign(r.key, o.id)} style={{ background: 'rgba(219,24,9,0.14)', border: '1px solid rgba(219,24,9,0.4)', color: colors.text, borderRadius: 9, padding: '5px 10px', fontFamily: 'inherit', fontSize: 11.5, fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap', maxWidth: 190, overflow: 'hidden', textOverflow: 'ellipsis' }}>{o.name}</button>)}
                              <button onClick={() => setPicker(r.key)} style={{ background: 'none', border: 'none', color: mut(0.5), fontFamily: 'inherit', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}>Buscar otro…</button>
                            </>
                          ) : (
                            <button onClick={() => setPicker(r.key)} style={{ background: colors.accent, border: 'none', color: '#fff', borderRadius: 9, padding: '6px 11px', fontFamily: 'inherit', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}>Asignar</button>
                          )}
                          <button onClick={() => setEditKey(editing ? null : r.key)} style={{ background: 'none', border: 'none', color: editing ? colors.accent : mut(0.55), fontFamily: 'inherit', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>{editing ? '▴ Cerrar series' : '✎ Editar series'}</button>
                          <button onClick={() => removeItem(r.dayIdx, r.itemIdx, ex?.name ?? r.rawName)} title="Quitar este ejercicio del día" style={{ background: 'none', border: 'none', color: mut(0.4), fontFamily: 'inherit', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>✕ Quitar</button>
                        </div>
                      </div>
                      {editing && (
                        <div style={{ paddingBottom: 12 }}>
                          <SetsEditor
                            sets={it.sets.map(toEdit)}
                            technique={it.technique}
                            intMode={intMode}
                            onSet={(si, patch) => editSet(r.dayIdx, r.itemIdx, si, patch)}
                            onAddSet={() => addSetTo(r.dayIdx, r.itemIdx)}
                            onDelSet={(si) => delSetFrom(r.dayIdx, r.itemIdx, si)}
                            onTechnique={(tt) => setTechnique(r.dayIdx, r.itemIdx, tt)}
                            notes={it.notes ?? ''}
                            onNotes={(v) => mutateItem(r.dayIdx, r.itemIdx, (_s, x) => { x.notes = v || null })}
                          />
                        </div>
                      )}
                      {r.itemIdx < day.items.length - 1 && (() => {
                        const linked = !!it.group_key && it.group_key === day.items[r.itemIdx + 1].group_key
                        return (
                          <div style={{ display: 'flex', justifyContent: 'center', margin: '-2px 0 4px' }}>
                            <button onClick={() => toggleLink(r.dayIdx, r.itemIdx)} title={linked ? 'Separar de la superserie' : 'Unir en superserie con el siguiente'} style={{ display: 'flex', alignItems: 'center', gap: 5, background: linked ? 'rgba(167,139,250,0.14)' : 'none', border: `1px ${linked ? 'solid' : 'dashed'} ${linked ? 'rgba(167,139,250,0.5)' : 'rgba(255,255,255,0.12)'}`, borderRadius: 999, padding: '3px 10px', color: linked ? '#c4b5fd' : mut(0.45), fontFamily: 'inherit', fontSize: 10.5, fontWeight: 700, cursor: 'pointer' }}>
                              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M10 13a5 5 0 007.5.5l3-3a5 5 0 00-7-7l-1.7 1.7" /><path d="M14 11a5 5 0 00-7.5-.5l-3 3a5 5 0 007 7l1.7-1.7" /></svg>
                              {linked ? 'Superserie — separar' : 'Unir en superserie'}
                            </button>
                          </div>
                        )
                      })()}
                    </div>
                  )
                })}
                {day.items.length === 0 && <div style={{ fontSize: 12.5, color: mut(0.4), padding: '18px 4px', textAlign: 'center' }}>Este día está vacío. Añade su primer ejercicio.</div>}
                <button onClick={() => setAdding(true)} style={{ width: '100%', marginTop: 10, background: 'rgba(219,24,9,0.08)', border: '1px dashed rgba(219,24,9,0.35)', borderRadius: 12, padding: 12, color: colors.accent, fontFamily: 'inherit', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}>+ Añadir ejercicio a este día</button>
              </div>
            </div>
          </div>

          {/* panel lateral */}
          <div style={{ flex: '1 1 300px', display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ ...card, padding: 20 }}>
              <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 12 }}>Asignación</div>
              {[['Cliente', selClient?.full_name ?? '—'], ['Rutina', parsed.name], ['Días', String(parsed.days.length)], ['Ejercicios', String(resolved.length)], ['Sin asignar', unassignedCount ? `${unassignedCount} ⚠` : 'ninguno'], ['Por comprobar', checkCount ? `${checkCount} ⚠` : 'ninguno'], ['Inicio', addToAgenda ? startsOn : '—'], ['Semanas', weeks || '—']].map(([l, v]) => (
                <div key={l} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 12.5, padding: '5px 0' }}><span style={{ color: mut(0.5) }}>{l}</span><span style={{ fontWeight: 600, textAlign: 'right', color: (l === 'Sin asignar' && unassignedCount) || (l === 'Por comprobar' && checkCount) ? colors.amber : colors.text }}>{v}</span></div>
              ))}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 10 }}>
                <label style={{ fontSize: 11, color: mut(0.55) }}>Inicio<input type="date" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} style={{ width: '100%', marginTop: 4, background: colors.surface2, border: '1px solid rgba(255,255,255,0.08)', borderRadius: 8, padding: '7px 8px', color: colors.text, fontFamily: 'inherit', fontSize: 12, outline: 'none' }} /></label>
                <label style={{ fontSize: 11, color: mut(0.55) }}>Semanas<input value={weeks} onChange={(e) => setWeeks(e.target.value.replace(/\D/g, ''))} inputMode="numeric" placeholder="6" style={{ width: '100%', marginTop: 4, background: colors.surface2, border: '1px solid rgba(255,255,255,0.08)', borderRadius: 8, padding: '7px 8px', color: colors.text, fontFamily: 'inherit', fontSize: 12, outline: 'none' }} /></label>
              </div>
              <button onClick={() => setAddToAgenda((v) => !v)} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', background: 'none', border: 'none', padding: '14px 0 0', fontFamily: 'inherit', color: colors.text, cursor: 'pointer' }}>
                <span style={{ fontSize: 12.5 }}>Añadir entrenos a su agenda</span>
                <span style={{ width: 38, height: 22, borderRadius: 999, background: addToAgenda ? colors.accent : 'rgba(255,255,255,0.14)', display: 'flex', alignItems: 'center', padding: 2, justifyContent: addToAgenda ? 'flex-end' : 'flex-start', transition: 'background .2s' }}><span style={{ width: 18, height: 18, borderRadius: '50%', background: '#fff' }} /></span>
              </button>
            </div>
            <div style={{ ...card, padding: 20 }}>
              <div style={{ fontSize: 15, fontWeight: 700 }}>Días de la semana</div>
              <div style={{ fontSize: 11.5, color: mut(0.5), marginTop: 5, lineHeight: 1.45 }}>
                Elige qué día entrena cada sesión. Si lo dejas en «Sin fijar», se reparten de lunes en adelante.
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 13 }}>
                {parsed.days.map((d, i) => (
                  <div key={i}>
                    <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 5 }}>{d.name}</div>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      <button onClick={() => setDayWeekday(i, null)} style={{ background: d.weekday == null ? colors.surface1 : 'none', border: `1px solid ${d.weekday == null ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.08)'}`, color: d.weekday == null ? colors.text : mut(0.45), borderRadius: 7, padding: '5px 8px', fontFamily: 'inherit', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}>Sin fijar</button>
                      {WEEKDAY_LABELS.map((lab, wd) => {
                        const on = d.weekday === wd
                        const taken = parsed.days.some((o, oi) => oi !== i && o.weekday === wd)
                        return (
                          <button key={wd} onClick={() => setDayWeekday(i, wd)} title={taken ? 'Ya hay otra sesión este día' : ''} style={{ background: on ? colors.accent : 'none', border: `1px solid ${on ? colors.accent : taken ? 'rgba(245,158,11,0.4)' : 'rgba(255,255,255,0.08)'}`, color: on ? '#fff' : taken ? '#fbbf24' : mut(0.5), borderRadius: 7, padding: '5px 8px', fontFamily: 'inherit', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>{lab.slice(0, 1)}{lab === 'Miércoles' ? 'i' : lab === 'Martes' ? 'a' : lab === 'Sábado' ? 'á' : ''}</button>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            {techCount.size > 0 && (
              <div style={{ ...card, padding: 20 }}>
                <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 12 }}>Técnicas en la rutina</div>
                {Array.from(techCount.entries()).map(([k, n]) => { const t = TECHNIQUE_INFO[k as Technique]; return <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, padding: '4px 0' }}><span style={{ width: 9, height: 9, borderRadius: 3, background: t.color, flex: 'none' }} /><span style={{ flex: 1 }}>{t.label}</span><span style={{ fontWeight: 700, color: mut(0.7) }}>{n}</span></div> })}
              </div>
            )}
            {IN_DEVELOPMENT.includes('rutinas') && selClient && !selClient.beta && (
              <div style={{ fontSize: 12, color: '#fbbf24', background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.4)', borderRadius: 11, padding: '10px 12px', lineHeight: 1.45 }}>
                ⚠ <b>{selClient.full_name ?? 'Este cliente'}</b> no está en modo pruebas: no verá la pestaña Entreno ni esta rutina. Sí vería los entrenos en su agenda si dejas activada la opción de añadirlos.
              </div>
            )}
            {assignErr && <div style={{ fontSize: 12, color: '#f5a99f' }}>{assignErr}</div>}
            <button onClick={doAssign} disabled={!canAssign} style={{ background: canAssign ? colors.accent : colors.surface2, color: canAssign ? '#fff' : mut(0.4), border: 'none', borderRadius: 13, padding: 16, fontFamily: 'inherit', fontSize: 14, fontWeight: 700, cursor: canAssign ? 'pointer' : 'default' }}>{assigning ? 'Asignando…' : checkCount ? `Asignar igualmente (${checkCount} por comprobar)` : unassignedCount ? `Asignar igualmente (${unassignedCount} sin ejercicio)` : 'Asignar rutina al cliente'}</button>
            <button onClick={() => setStep('input')} style={{ background: 'none', border: 'none', color: mut(0.5), fontFamily: 'inherit', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>‹ Volver a la pauta</button>
          </div>
        </div>
        {mediaFor && (
          <MediaPicker exercise={mediaFor} onClose={() => setMediaFor(null)}
            onSaved={(e2) => { setMediaFor(null); setCatalog((c) => c.map((e) => (e.id === e2.id ? e2 : e))) }} />
        )}
        {adding && (
          <ExercisePicker catalog={catalog} rawName="" muscleGroup={null}
            onPick={(id) => { const e2 = exById.get(id); if (e2) addItemToDay(dayIdx, e2) }}
            onCreated={(e2) => { setCatalog((c) => [...c, e2]); addItemToDay(dayIdx, e2) }}
            onClose={() => setAdding(false)} />
        )}
        {picker && (() => {
          const r = resolved.find((x) => x.key === picker)!
          return <ExercisePicker catalog={catalog} rawName={r.rawName} muscleGroup={r.muscleGroup} onPick={(id) => assign(picker, id)} onCreated={(ex) => { setCatalog((c) => [...c, ex]); assign(picker, ex.id) }} onClose={() => setPicker(null)} />
        })()}
      </div>
    )
  }

  // ---------------- PASO 1: pegar ----------------
  return (
    <div className="anim-fade">
      <Header step={1} />
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1.55fr) minmax(0,1fr)', gap: 16 }} className="creador-grid">
        <div style={{ ...card, padding: 20, display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, flexWrap: 'wrap', gap: 10 }}>
            <div>
              <div style={{ fontSize: 15, fontWeight: 700 }}>Pauta de Claude</div>
              <div style={{ fontSize: 11, color: mut(0.45), marginTop: 1 }}>Pega el documento con el bloque JSON al final</div>
            </div>
            <button onClick={async () => { try { setText(await navigator.clipboard.readText()) } catch { /* sin permiso */ } }} style={{ background: colors.surface2, border: '1px solid rgba(255,255,255,0.1)', color: colors.text, borderRadius: 10, padding: '8px 13px', fontFamily: 'inherit', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>Pegar</button>
          </div>
          <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder='Pega aquí la rutina. Debe incluir el bloque { "contrato": "ethos-rutina/v1", … }.' style={{ width: '100%', height: 420, resize: 'vertical', background: '#0b0b0b', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, padding: '16px 18px', color: mut(0.85), fontFamily: 'ui-monospace, Menlo, monospace', fontSize: 12.5, lineHeight: 1.7, outline: 'none', display: 'block' }} />
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginTop: 10, fontSize: 11, color: mut(0.4), flexWrap: 'wrap' }}><span>{text.length} caracteres</span><span>La app lee solo el bloque JSON</span></div>
          {errors.length > 0 && (
            <div style={{ marginTop: 12, background: 'rgba(219,24,9,0.08)', border: '1px solid rgba(219,24,9,0.3)', borderRadius: 12, padding: '12px 14px' }}>
              <div style={{ fontSize: 12.5, fontWeight: 700, color: '#f5a99f', marginBottom: 6 }}>No se puede importar todavía:</div>
              {errors.map((e, i) => <div key={i} style={{ fontSize: 12, color: mut(0.75), lineHeight: 1.5, padding: '2px 0' }}>· {e}</div>)}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ ...card, padding: 20 }}>
            <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 12 }}>Cliente</div>
            {seeding && <div style={{ fontSize: 11.5, color: mut(0.5), marginBottom: 8 }}>Preparando el catálogo de ejercicios…</div>}
            <input value={clientSearch} onChange={(e) => setClientSearch(e.target.value)} placeholder="Buscar cliente…" style={{ width: '100%', background: colors.surface2, border: '1px solid rgba(255,255,255,0.1)', borderRadius: 10, padding: '9px 12px', color: colors.text, fontFamily: 'inherit', fontSize: 13, outline: 'none', marginBottom: 10 }} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 300, overflowY: 'auto' }} className="om-scroll">
              {clients.filter((c) => !clientSearch.trim() || (c.full_name ?? '').toLowerCase().includes(clientSearch.trim().toLowerCase()) || (c.plan ?? '').toLowerCase().includes(clientSearch.trim().toLowerCase())).map((c) => {
                const on = clientId === c.id
                return (
                  <button key={c.id} onClick={() => setClientId(c.id)} style={{ display: 'flex', alignItems: 'center', gap: 11, background: on ? 'rgba(219,24,9,0.1)' : colors.surface2, border: `1px solid ${on ? 'rgba(219,24,9,0.4)' : 'rgba(255,255,255,0.06)'}`, borderRadius: 11, padding: '8px 11px', cursor: 'pointer', fontFamily: 'inherit', color: colors.text, textAlign: 'left' }}>
                    <span style={{ width: 30, height: 30, flex: 'none', borderRadius: '50%', background: colors.surface1, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700 }}>{(c.full_name ?? '?').split(' ').slice(0, 2).map((w) => w[0]).join('').toUpperCase()}</span>
                    <span style={{ flex: 1, fontSize: 13, fontWeight: 600 }}>{c.full_name ?? 'Sin nombre'}</span>
                    {c.plan && <span style={{ fontSize: 11, color: mut(0.45) }}>{c.plan}</span>}
                    <span style={{ width: 16, height: 16, borderRadius: '50%', border: `${on ? 5 : 1.5}px solid ${on ? colors.accent : 'rgba(255,255,255,0.25)'}`, flex: 'none' }} />
                  </button>
                )
              })}
              {clients.length === 0 && <div style={{ fontSize: 12.5, color: mut(0.4) }}>No tienes clientes activos.</div>}
            </div>
          </div>
          <button onClick={generate} disabled={!text.trim() || !clientId || seeding} style={{ background: text.trim() && clientId && !seeding ? colors.accent : colors.surface2, color: text.trim() && clientId && !seeding ? '#fff' : mut(0.4), border: 'none', borderRadius: 13, padding: 16, fontFamily: 'inherit', fontSize: 14.5, fontWeight: 700, cursor: text.trim() && clientId ? 'pointer' : 'default', boxShadow: text.trim() && clientId ? '0 10px 26px rgba(219,24,9,0.3)' : 'none' }}>Interpretar pauta y revisar →</button>
          {!clientId && <div style={{ fontSize: 11.5, color: mut(0.45), textAlign: 'center' }}>Elige primero el cliente.</div>}
        </div>
      </div>
      <style>{`@media (max-width: 760px){ .creador-grid{ grid-template-columns: 1fr !important; } }`}</style>
    </div>
  )
}

function Header({ step }: { step: number }) {
  const steps = [[1, 'Pegar pauta'], [2, 'Revisar'], [3, 'Asignar']] as const
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 20, marginBottom: 20, flexWrap: 'wrap' }}>
      <div>
        <div style={{ fontSize: 26, fontWeight: 700 }}>Creador de rutinas</div>
        <div style={{ fontSize: 13.5, color: mut(0.5), marginTop: 4, maxWidth: 560, lineHeight: 1.5 }}>Pega la pauta que ha preparado Claude. ETHOS la monta, resuelve los ejercicios y tú revisas y asignas.</div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        {steps.map(([n, l], i) => (
          <div key={n} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ width: 26, height: 26, borderRadius: '50%', background: step >= n ? colors.accent : colors.surface2, color: step >= n ? '#fff' : mut(0.5), display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 800 }}>{n}</span>
            <span style={{ fontSize: 13, fontWeight: 600, color: step >= n ? colors.text : mut(0.45) }}>{l}</span>
            {i < 2 && <span style={{ width: 28, height: 1, background: 'rgba(255,255,255,0.14)' }} />}
          </div>
        ))}
      </div>
    </div>
  )
}
