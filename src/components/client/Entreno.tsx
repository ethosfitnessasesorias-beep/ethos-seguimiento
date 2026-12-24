import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { colors, mut } from '../../theme'
import type { Profile } from '../../lib/db'
import { isoAddDays, listEvents, setEventCompleted, todayStr, weekdayOfISO, type CalEvent } from '../../lib/events'
import { GROUP_TECHNIQUES, TECHNIQUE_INFO, type Technique } from '../../lib/routineContract'
import {
  compareSessions, contextoCarga, e1rm, exerciseHistory, finishWorkout, getActiveRoutine, lastSetsForDay, liftSummaries, listSetLogs,
  previousBests, previousSessionVolume, reopenWorkout, saveWorkoutNotes, sessionsBetween, startWorkout, getWorkout,
  type ExerciseSession, type SessionInfo, type FullDay, type FullItem, type FullRoutine, type LiftSummary, type SetLog, type WorkoutLog,
} from '../../lib/routines'
import { WorkoutQueue, flushOrphanQueues, newSetLogId, type SyncState } from '../../lib/workoutSync'
import { fullDate } from '../../lib/metrics'
import ExerciseMedia from '../ExerciseMedia'
import Celebration from './Celebration'
import MapaMuscular from '../MapaMuscular'
import RestTimer from './RestTimer'
import { scrollAppToTop } from '../../lib/scroll'
import YouTubePlayer from '../YouTubePlayer'
import MetricChart from '../MetricChart'
import Modal from '../Modal'
import { hasFeature } from '../../lib/features'
import Zeus, { type ZeusRango } from '../zeus/Zeus'
import { consejoCarga, type CargaConsejo } from '../../lib/cargaZeus'
import { cargaEfectiva, columnaKg, perfilEjercicio, serieTxt } from '../../lib/perfilEjercicio'
import { ACTIVE_BEAT_MS, activeMs, beatActive, closeActive, openActive, workoutMinutes } from '../../lib/activeTime'
import { MIN_SESSION_PCT, rangoLocal, sessionComplete, uiLocal } from '../../lib/logros'
import RankIntro, { INTRO_MS } from '../fx/RankIntro'

// ============================================================
//  ENTRENO (cliente) · home → live → done, e historial por ejercicio
// ============================================================

const DOW = ['L', 'M', 'X', 'J', 'V', 'S', 'D']
// Brasas de la intro: posiciones/retardos fijos (no aleatorios por render).
const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']
function monthLabel(iso: string): string { const [y, m] = iso.split('-').map(Number); return `${MONTHS[m - 1]} ${y}` }
const card: React.CSSProperties = { background: colors.surface1, border: '1px solid rgba(var(--line-rgb),0.06)', borderRadius: 16 }
const label: React.CSSProperties = { fontSize: 11, letterSpacing: 1.5, color: mut(0.4), fontWeight: 600, margin: '20px 4px 9px' }
// Lo que se apuntó la última vez además de kg × reps: intensidad (RIR/RPE) y
// las sub-series de la técnica (drops, myo-reps, rest-pause, clusters).
const lastInt = (s: SetLog | undefined) => (!s ? '' : s.rir != null ? `RIR ${s.rir}` : s.rpe != null ? `RPE ${s.rpe}` : '')
const lastDrops = (s: SetLog | undefined) => ((s?.detail?.drops ?? []) as { reps: number | null; target_weight: number | null }[]).filter((d) => d.reps != null || d.target_weight != null).map((d) => `${d.target_weight ?? '—'}×${d.reps ?? '—'}`)
const lastMinis = (s: SetLog | undefined) => (((s?.detail as { minis?: number[] } | undefined)?.minis) ?? []).filter((m) => m != null && m > 0)

const inputStyle = (done: boolean): React.CSSProperties => ({ width: '100%', minWidth: 0, background: done ? 'rgba(74,222,128,0.08)' : colors.surface2, border: `1px solid ${done ? 'rgba(74,222,128,0.3)' : 'rgba(var(--line-rgb),0.08)'}`, borderRadius: 9, padding: '9px 2px', color: colors.text, fontFamily: 'inherit', fontSize: 14, fontWeight: 700, textAlign: 'center', outline: 'none' })

type View = 'home' | 'live' | 'done' | 'history'
type IntMode = 'RIR' | 'RPE'

interface SetRow {
  uid: string // identificador local estable (para no duplicar filas al sincronizar)
  setId: string | null
  logId: string | null
  kind: SetLog['kind']
  counts: boolean
  kg: string
  reps: string
  int: string // RIR o RPE según modo
  secs: string
  done: boolean
  drops: { kg: string; reps: string }[]
  minis: string[] // reps de mini-series (myo-reps / rest-pause / cluster)
}

interface Block { items: FullItem[]; groupId: string | null }

// Número de serie tal como lo ve el cliente (las aproximaciones no cuentan).
function visibleSetNum(sets: { kind: string }[], idx: number): number {
  return idx + 1 - sets.filter((s, j) => j < idx && s.kind === 'approach').length
}

// Las notas las lee el cliente. Por si una rutina trae avisos internos de
// traspaso ("SIN SLUG — crear/verificar en la app"), no se muestran.
function clientNote(s: string | null | undefined): string {
  if (!s) return ''
  return s
    .replace(/SIN SLUG[^.]*\.?/gi, '')
    .replace(/[^.]*crear\s*\/\s*verificar en la app[^.]*\.?/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

// Técnicas de alta intensidad: viven en una SERIE concreta, no en el ejercicio.
type Tdai = 'drops' | 'myoreps' | 'rest_pause' | 'cluster'
const TDAI_INFO: Record<Tdai, { technique: Technique; tag: string }> = {
  drops: { technique: 'dropset', tag: 'DROPS' },
  myoreps: { technique: 'myoreps', tag: 'MYO-REPS' },
  rest_pause: { technique: 'rest_pause', tag: 'REST-PAUSE' },
  cluster: { technique: 'cluster', tag: 'BLOQUES' },
}
const PER_SET_TECHNIQUES = ['dropset', 'myoreps', 'rest_pause', 'cluster']

function tdaiOfSet(detail: unknown): Tdai | null {
  const d = (detail ?? {}) as Record<string, unknown>
  if (d.drops) return 'drops'
  if (d.myoreps) return 'myoreps'
  if (d.rest_pause) return 'rest_pause'
  if (d.cluster) return 'cluster'
  return null
}

/**
 * Técnicas de intensidad que lleva un ejercicio, leídas de sus series, con el
 * texto de en cuáles se aplican ("solo en la última serie"). null = en todas.
 */
function intensityOf(it: FullItem): { technique: Technique; text: string | null }[] {
  const out: { technique: Technique; text: string | null }[] = []
  for (const key of Object.keys(TDAI_INFO) as Tdai[]) {
    const idxs = it.sets.map((s, i) => (tdaiOfSet(s.detail) === key ? i : -1)).filter((i) => i >= 0)
    if (idxs.length === 0) continue
    let text: string | null = null
    if (idxs.length < it.sets.length) {
      if (idxs.length === 1 && idxs[0] === it.sets.length - 1) text = 'solo en la última serie'
      else {
        const nums = idxs.map((i) => visibleSetNum(it.sets, i))
        text = `solo en ${nums.length === 1 ? 'la serie' : 'las series'} ${nums.join(' y ')}`
      }
    }
    out.push({ technique: TDAI_INFO[key].technique, text })
  }
  return out
}

function blocksOf(day: FullDay): Block[] {
  const out: Block[] = []
  for (const it of day.items) {
    const last = out[out.length - 1]
    if (it.group_id && last && last.groupId === it.group_id) last.items.push(it)
    else out.push({ items: [it], groupId: it.group_id })
  }
  return out
}

function repsLabel(it: FullItem): string {
  const work = it.sets.filter((s) => s.counts_for_progress)
  const s = work[0] ?? it.sets[0]
  if (!s) return '—'
  if (s.kind === 'amrap') return 'AMRAP'
  if (s.kind === 'time' || s.kind === 'iso') return `${s.duration_s ?? '—'}s`
  if (s.reps_min != null && s.reps_max != null) return `${s.reps_min}-${s.reps_max}`
  return s.reps != null ? String(s.reps) : '—'
}

function restLabel(s: number | null): string {
  if (!s) return '—'
  return s >= 60 ? `${Math.floor(s / 60)}'${s % 60 ? String(s % 60).padStart(2, '0') : ''}` : `${s}s`
}


export default function Entreno({ profile, openDayId, onConsumed, onImmersiveChange }: { profile: Profile; openDayId: string | null; onConsumed: () => void; onImmersiveChange?: (v: boolean) => void }) {
  const clientId = profile.id
  const [routine, setRoutine] = useState<FullRoutine | null | undefined>(undefined)
  const [view, setView] = useState<View>('home')
  const [day, setDay] = useState<FullDay | null>(null)
  const [workout, setWorkout] = useState<WorkoutLog | null>(null)
  const [event, setEvent] = useState<CalEvent | null>(null)
  const [lifts, setLifts] = useState<LiftSummary[]>([])
  const [histEx, setHistEx] = useState<FullItem['exercise'] | null>(null)
  const [weekOffset, setWeekOffset] = useState(0)
  const [bi, setBi] = useState(0) // bloque actual en la sesión (vive aquí para no perderse al abrir el historial)
  const [starting, setStarting] = useState<FullDay | null>(null)
  const [selDayId, setSelDayId] = useState<string | null>(null)
  const [liftSearch, setLiftSearch] = useState('')
  const [video, setVideo] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  // Sesión de cada día de rutina en la SEMANA que se está viendo (terminada o a medias),
  // y las que se quedaron a medias en las últimas semanas: nada apuntado se pierde.
  const [wk, setWk] = useState<Map<string, SessionInfo>>(new Map())
  const [pending, setPending] = useState<SessionInfo[]>([])
  const [closing, setClosing] = useState<string | null>(null)
  const [reopening, setReopening] = useState(false)
  // Reabrir una sesión terminada sin querer: vuelve a «a medias» y se entra a continuarla.
  const reopen = async (d: FullDay, sessionId: string) => {
    if (!window.confirm(`¿Reabrir «${d.name}»? Volverá a quedar a medias con todo lo que apuntaste, para que la sigas o la corrijas. Tu entrenador la verá como terminada cuando la vuelvas a cerrar.`)) return
    setReopening(true); setErr(null)
    try {
      await reopenWorkout(sessionId)
      await loadWeek()
      await begin(d, { resumeId: sessionId })
    } catch (e) { setErr(e instanceof Error ? e.message : 'No se pudo reabrir la sesión.') } finally { setReopening(false) }
  }
  const [justDone, setJustDone] = useState(false) // acaba de terminar: muestra la enhorabuena
  const introTimer = useRef<number | null>(null) // paso de la intro al entreno: se cancela al saltarla
  const clearIntro = () => { if (introTimer.current) { clearTimeout(introTimer.current); introTimer.current = null } }
  useEffect(() => clearIntro, [])

  const wkFor = useRef<string | null>(null) // semana para la que `wk` ya está cargado
  const loadWeek = async (): Promise<Map<string, SessionInfo>> => {
    const t = todayStr()
    const mon = isoAddDays(t, -weekdayOfISO(t) + weekOffset * 7)
    const from = isoAddDays(t, -28) < mon ? isoAddDays(t, -28) : mon
    const to = isoAddDays(mon, 6) > t ? isoAddDays(mon, 6) : t
    const ws = await sessionsBetween(clientId, from, to).catch(() => [] as SessionInfo[])
    // De cada (semana, día de rutina) cuenta la última sesión con algo apuntado o ya terminada.
    const last = new Map<string, SessionInfo>()
    for (const w of ws) {
      if (!w.day_id || (!w.finished_at && w.nsets === 0)) continue
      last.set(`${isoAddDays(w.log_date, -weekdayOfISO(w.log_date))}|${w.day_id}`, w)
    }
    const m = new Map<string, SessionInfo>()
    const pend: SessionInfo[] = []
    for (const [k, w] of last) if (k.startsWith(`${mon}|`)) m.set(w.day_id as string, w)
    // A medias: TODAS las que tengan algo apuntado, aunque después se hiciera otra de ese día.
    for (const w of ws) if (w.day_id && !w.finished_at && w.nsets > 0 && w.log_date >= isoAddDays(t, -28)) pend.push(w)
    wkFor.current = `${clientId}|${mon}`
    setWk(m)
    setPending(pend.sort((a, b) => (a.log_date < b.log_date ? 1 : -1)))
    return m
  }
  useEffect(() => { loadWeek() }, [clientId, weekOffset]) // eslint-disable-line react-hooks/exhaustive-deps

  const load = async () => {
    // Series que se quedaron en el móvil de una sesión anterior: se envían ahora.
    flushOrphanQueues(workout?.id).catch(() => {})
    loadWeek()
    try {
      const r = await getActiveRoutine(clientId)
      setRoutine(r)
      if (r) {
        const exIds = Array.from(new Set(r.days.flatMap((d) => d.items.map((i) => i.exercise_id)).filter(Boolean))) as string[]
        setLifts(await liftSummaries(clientId, exIds))
      }
    } catch {
      setRoutine(null)
    }
  }
  useEffect(() => { load() }, [clientId]) // eslint-disable-line react-hooks/exhaustive-deps

  // Abierto desde "Hoy": arranca directamente ese día.
  useEffect(() => {
    if (!openDayId || !routine) return
    const d = routine.days.find((x) => x.id === openDayId)
    onConsumed()
    if (d) begin(d)
  }, [openDayId, routine]) // eslint-disable-line react-hooks/exhaustive-deps

  const today = todayStr()
  const todayWd = weekdayOfISO(today)
  const exById = useMemo(() => {
    const m = new Map<string, FullItem['exercise']>()
    routine?.days.forEach((d) => d.items.forEach((i) => { if (i.exercise_id) m.set(i.exercise_id, i.exercise) }))
    return m
  }, [routine])

  // Modo inmersivo: en la sesión y pantallas asociadas se oculta la barra de la app.
  useEffect(() => { onImmersiveChange?.(view === 'live' || view === 'done' || view === 'history' || !!starting) }, [view, starting, onImmersiveChange])

  // resumeId: continuar una sesión a medias (de hoy o de otro día).
  const begin = async (d: FullDay, opts?: { resumeId?: string }) => {
    setErr(null)
    if (d.items.length === 0) { setErr('Ese día todavía no tiene ejercicios.'); return }
    // Al llegar desde «Hoy» la semana puede no estar cargada todavía: se espera a tenerla.
    const cur = (wkFor.current === `${clientId}|${isoAddDays(today, -todayWd + weekOffset * 7)}` ? wk : await loadWeek()).get(d.id)
    const resumeId = opts?.resumeId ?? (cur && !cur.finished_at ? cur.id : null)
    if (!resumeId && cur?.finished_at) {
      // Una sesión ya entregada no se repite esa semana: se enseña como completada.
      setSelDayId(d.id); scrollAppToTop(true); return
    }
    setStarting(d) // animación de arranque
    try {
      // Una sesión a medias se retoma tal cual, con su fecha; una nueva se registra hoy.
      const prev = resumeId ? await getWorkout(resumeId) : null
      const date = prev?.log_date ?? today
      const evs = await listEvents(clientId, date, date)
      const ev = (prev?.event_id ? evs.find((e) => e.id === prev.event_id) : null) ?? evs.find((e) => e.type === 'entreno' && e.detail === d.id) ?? evs.find((e) => e.type === 'entreno' && e.program_id === routine?.id) ?? null
      const w = prev ?? await startWorkout(clientId, routine?.id ?? null, d.id, ev?.id ?? null)
      setWeekOffset(0)
      setDay(d)
      setEvent(ev)
      setWorkout(w)
      setBi(0)
      // Deja que la animación de "¡Vamos!" se vea un momento antes de entrar.
      clearIntro()
      introTimer.current = window.setTimeout(() => { introTimer.current = null; setView('live'); setStarting(null) }, INTRO_MS)
    } catch (e) {
      setStarting(null)
      setErr(e instanceof Error ? e.message : 'No se pudo empezar el entreno.')
    }
  }

  if (routine === undefined) return <div style={{ fontSize: 12.5, color: mut(0.4), padding: 20 }}>Cargando tu rutina…</div>

  // Intro cinematográfica de arranque (cuenta atrás 3-2-1 y "¡A POR ELLO!").
  const skipIntro = () => { if (day && workout) { clearIntro(); setView('live'); setStarting(null) } }
  // Intro 3·2·1 según la interfaz (rango) elegida — diseño de Claude Design.
  const startSplash = starting ? (
    <RankIntro rango={uiLocal(profile.id)} day={starting.name} meta={`${starting.items.length} ejercicios · Supera tu última marca`} onSkip={skipIntro} />
  ) : null


  if (routine === null) {
    return (
      <div style={{ ...card, border: '1px dashed rgba(var(--line-rgb),0.12)', padding: '36px 20px', textAlign: 'center' }}>
        <div style={{ fontSize: 30, marginBottom: 8 }}>🏋️</div>
        <div style={{ fontSize: 15, fontWeight: 700 }}>Aún no tienes rutina asignada</div>
        <div style={{ fontSize: 12.5, color: mut(0.5), marginTop: 6, lineHeight: 1.5 }}>Cuando tu entrenador te la asigne, aparecerá aquí con todos los ejercicios.</div>
      </div>
    )
  }

  // El historial se abre ENCIMA del entreno, que sigue montado por debajo: así
  // no se pierde lo que se lleva apuntado ni se duplican series al volver.
  if ((view === 'live' || view === 'history') && day && workout) {
    return (
      <>
        <div style={{ display: view === 'live' ? 'block' : 'none' }}>
          <LiveWorkout
            clientId={clientId}
            routine={routine}
            day={day}
            workout={workout}
            bi={bi}
            setBi={setBi}
            onHistory={(ex) => { setHistEx(ex); setView('history'); scrollAppToTop() }}
            onVideo={setVideo}
            onFinish={async (complete: boolean) => {
              // Se da por terminado AQUÍ (no al guardar la nota del resumen): lo
              // registrado cuenta aunque después se cierre la app.
              await finishWorkout(workout.id, null, null, null)
              clearIntro()
              // Solo cuenta como entreno cumplido (agenda y rayos) con el 80 % de las series pautadas.
              if (event && complete) await setEventCompleted(event.id, clientId, true).catch(() => {})
              setJustDone(true)
              setView('done')
              scrollAppToTop()
            }}
            onExit={() => { clearIntro(); setView('home'); setBi(0); load() }}
          />
        </div>
        {view === 'history' && histEx && <ExerciseHistory clientId={clientId} exercise={histEx} onBack={() => setView('live')} />}
        {video && <VideoModal id={video} onClose={() => setVideo(null)} />}
      </>
    )
  }

  if (view === 'history' && histEx) {
    return <ExerciseHistory clientId={clientId} exercise={histEx} onBack={() => setView('home')} />
  }

  if (view === 'done' && day && workout) {
    const weekN = routine.starts_on ? Math.floor((Date.parse(todayStr()) - Date.parse(isoAddDays(routine.starts_on, -weekdayOfISO(routine.starts_on)))) / (7 * 86400000)) + 1 : null
    return <DoneScreen clientId={clientId} day={day} workout={workout} celebrate={justDone} weekN={weekN && weekN > 0 && (!routine.weeks || weekN <= routine.weeks) ? weekN : null} onClose={() => { setJustDone(false); setView('home'); setWorkout(null); setDay(null); setBi(0); load() }} onReopen={async () => {
      if (!window.confirm(`¿Volver a «${day.name}»? La sesión quedará a medias con todo lo que apuntaste, para que la sigas.`)) return
      try {
        await reopenWorkout(workout.id)
        setJustDone(false); setWorkout({ ...workout, finished_at: null }); setView('live'); loadWeek(); scrollAppToTop()
      } catch (e) { setErr(e instanceof Error ? e.message : 'No se pudo reabrir la sesión.'); setView('home') }
    }} />
  }

  // ---------------- HOME ----------------
  // Día de la semana efectivo de cada día de rutina: si la pauta no lo fijó,
  // se reparten de lunes en adelante, para que siempre sean seleccionables.
  const dayWeekday = (d: FullDay, idx: number) => (d.weekday != null ? d.weekday : Math.min(6, idx))
  const daysByWeekday = routine.days.map((d, i) => ({ day: d, wd: dayWeekday(d, i) }))
  const todayDay = daysByWeekday.find((x) => x.wd === todayWd)?.day ?? null
  const selDay = selDayId ? routine.days.find((d) => d.id === selDayId) ?? null : null
  // Si hoy no toca nada, se destaca la PRÓXIMA sesión de la semana (no la primera de la rutina).
  const upcoming = [...daysByWeekday].sort((a, b) => ((a.wd - todayWd + 7) % 7) - ((b.wd - todayWd + 7) % 7))[0]?.day ?? null
  const nextDay = selDay ?? todayDay ?? upcoming ?? routine.days[0]
  const showZeus = hasFeature(profile, 'experiencia')
  const restDay = !todayDay && !selDay && weekOffset === 0
  const featuredWd = nextDay ? daysByWeekday.find((x) => x.day.id === nextDay.id)?.wd ?? null : null
  const featuredIsToday = featuredWd === todayWd && weekOffset === 0
  // Rango de semanas navegable: dentro del bloque (si hay fechas), si no ±8.
  const planMonday0 = routine.starts_on ? isoAddDays(routine.starts_on, -weekdayOfISO(routine.starts_on)) : null
  const thisMonday = isoAddDays(today, -todayWd)
  const curPlanIdx = planMonday0 ? Math.round((new Date(thisMonday).getTime() - new Date(planMonday0).getTime()) / (7 * 86400000)) : 0
  const minOffset = planMonday0 && routine.weeks ? -curPlanIdx : -8
  const maxOffset = planMonday0 && routine.weeks ? (routine.weeks - 1) - curPlanIdx : 8
  const goWeek = (delta: number) => setWeekOffset((w) => Math.max(minOffset, Math.min(maxOffset, w + delta)))
  // Lunes de la semana que se está viendo (0 = esta semana, se puede navegar).
  const viewMonday = isoAddDays(today, -todayWd + weekOffset * 7)
  const monday = viewMonday
  // Nº de semana del bloque para la semana visible.
  const weekN = routine.starts_on ? Math.max(1, Math.floor((new Date(viewMonday).getTime() - new Date(isoAddDays(routine.starts_on, -weekdayOfISO(routine.starts_on))).getTime()) / (7 * 86400000)) + 1) : null
  const groups = Array.from(new Set(nextDay?.items.map((i) => i.exercise?.muscle_group).filter(Boolean))) as string[]
  const ssCount = nextDay ? new Set(nextDay.items.filter((i) => i.group_id).map((i) => i.group_id)).size : 0
  const activeLifts = lifts.filter((l) => l.sessions.length > 0).sort((a, b) => b.sessions.length - a.sessions.length)
  const liftQ = liftSearch.trim().toLowerCase()
  const shownLifts = liftQ
    ? activeLifts.filter((l) => (exById.get(l.exercise_id)?.name ?? '').toLowerCase().includes(liftQ))
    : activeLifts.slice(0, 6)

  return (
    <div className="anim-fade">
      {startSplash}
      <div style={{ fontSize: 11, letterSpacing: 1.5, color: mut(0.4), fontWeight: 600, textTransform: 'uppercase', marginBottom: 10, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{routine.name}</div>
      <WeekStrip
        monday={monday}
        today={today}
        weekLabel={weekOffset === 0 ? 'Esta semana' : weekN && routine.weeks ? `Semana ${weekN} del plan` : weekOffset > 0 ? `En ${weekOffset} semana${weekOffset > 1 ? 's' : ''}` : `Hace ${-weekOffset} semana${-weekOffset > 1 ? 's' : ''}`}
        days={daysByWeekday}
        canPrev={weekOffset > minOffset}
        canNext={weekOffset < maxOffset}
        selectedWd={featuredWd}
        onPrev={() => goWeek(-1)}
        onNext={() => goWeek(1)}
        onPickDay={(d) => { setSelDayId(d.id); scrollAppToTop(true) }}
        status={(id) => { const c = wk.get(id); return c ? (c.finished_at ? 'done' : 'open') : undefined }}
        nextId={nextDay?.id ?? null}
      >
      {/* Cumplimiento de la semana que se está viendo, por series: lo apuntado de lo pautado */}
      {(() => {
        const plan = routine.days.filter((d) => d.items.length > 0).map((d) => ({ d, total: d.items.reduce((n, it) => n + it.sets.length, 0) })).filter((x) => x.total > 0)
        const total = plan.reduce((n, x) => n + x.total, 0)
        if (!total) return null
        // De cada sesión cuentan sus series apuntadas (terminada o a medias), sin pasar de las pautadas.
        const hechas = plan.reduce((n, x) => n + Math.min(x.total, wk.get(x.d.id)?.nsets ?? 0), 0)
        const sesiones = plan.filter((x) => wk.get(x.d.id)?.finished_at).length
        const pct = Math.round((hechas / total) * 100)
        const full = hechas >= total
        return (
          <div style={{ marginTop: 14 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
              <span className="nx-lbl">{weekOffset === 0 ? 'Cumplimiento' : 'Cumplimiento de esa semana'}</span>
              <b className="nx-num" style={{ fontSize: 15, color: full ? colors.green : colors.text }}>{pct} %{full ? ' ✓' : ''}</b>
            </div>
            <div className={`nx-bar${full ? ' green' : ''}`} role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={hechas} style={{ marginTop: 7 }}>
              <i key={`${weekOffset}-${pct}`} style={{ width: `${pct}%` }} />
            </div>
            <div className="nx-sub" style={{ fontSize: 11.5, marginTop: 6 }}>
              {hechas} de {total} series · {sesiones} de {plan.length} entrenos terminados{weekN && routine.weeks ? ` · Semana ${weekN} de ${routine.weeks}` : ''}
            </div>
          </div>
        )
      })()}
      </WeekStrip>

      {/* Sesiones que se quedaron a medias otro día (y no son la que se ve abajo) */}
      {pending.filter((w) => !(w.day_id === nextDay?.id && wk.get(w.day_id as string)?.id === w.id)).slice(0, 3).map((w) => {
        const d = routine.days.find((x) => x.id === w.day_id)
        if (!d) return null
        const mini: React.CSSProperties = { flex: 1, borderRadius: 10, padding: '9px 6px', fontFamily: 'inherit', fontSize: 12, fontWeight: 800, cursor: 'pointer' }
        return (
          <div key={w.id} style={{ marginTop: 10, background: 'rgba(245,166,35,0.1)', border: `1px solid ${colors.amber}`, borderRadius: 14, padding: '11px 13px' }}>
            <div style={{ fontSize: 10.5, letterSpacing: 1.2, fontWeight: 700, color: colors.amber }}>ENTRENO A MEDIAS</div>
            <div style={{ fontSize: 13, fontWeight: 700, marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{d.name}</div>
            <div style={{ fontSize: 11, color: mut(0.55), marginTop: 1 }}>{w.log_date === today ? 'Hoy' : fullDate(w.log_date)} · {w.nsets} {w.nsets === 1 ? 'serie apuntada' : 'series apuntadas'} · guardado</div>
            <div style={{ display: 'flex', gap: 8, marginTop: 9 }}>
              <button onClick={() => begin(d, { resumeId: w.id })} className="tap" style={{ ...mini, background: colors.amber, color: '#1a1205', border: 'none' }}>Continuar</button>
              <button disabled={closing === w.id} onClick={async () => {
                const pl = d.items.reduce((n, it) => n + it.sets.length, 0)
                const ok = sessionComplete(w.nsets, pl)
                if (!window.confirm(`¿Dar por terminado «${d.name}» del ${fullDate(w.log_date)} con las ${w.nsets} series que apuntaste? Se entregará así a tu entrenador.${ok ? '' : `\n\nNo llega al 80 % de las series (${pl} pautadas), así que no sumará rayos ni contará como entreno cumplido.`}`)) return
                setClosing(w.id)
                try { const ev = ok ? (await getWorkout(w.id)).event_id : null; await finishWorkout(w.id, null, null, ev); await load() } catch (e) { setErr(e instanceof Error ? e.message : 'No se pudo guardar.') } finally { setClosing(null) }
              }} className="tap" style={{ ...mini, background: 'transparent', color: mut(0.8), border: '1px solid rgba(var(--line-rgb),0.18)', opacity: closing === w.id ? 0.5 : 1 }}>{closing === w.id ? 'Guardando…' : 'Guardar como está'}</button>
            </div>
          </div>
        )
      })}

      {nextDay && (() => {
        const planDays = routine.days.filter((d) => d.items.length > 0)
        const doneN = planDays.filter((d) => wk.get(d.id)?.finished_at).length
        const cs = wk.get(nextDay.id)
        const st = cs ? (cs.finished_at ? 'done' : 'open') : undefined
        const z = restDay
          ? { e: 'cansado' as const, t: featuredWd === (todayWd + 1) % 7 ? `Hoy toca descansar. Mañana, a por todas con ${nextDay.name}.` : `Hoy toca descansar. La próxima: ${nextDay.name}, el ${featuredWd != null ? ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'][featuredWd] : 'próximo día'}.` }
          : st === 'done' && cs?.log_date === today ? { e: 'feliz' as const, t: 'Entreno hecho. Así me gusta. Ahora come y descansa.' }
          : st === 'done' ? { e: 'feliz' as const, t: 'Esta sesión ya está hecha. Buen trabajo.' }
          : st === 'open' ? { e: 'serio' as const, t: 'Lo has dejado a medias. Tranquilo: lo que apuntaste sigue guardado.' }
          : featuredIsToday ? { e: 'motivado' as const, t: `Hoy toca ${nextDay.name}. Sin excusas.` }
          : { e: 'guino' as const, t: 'Échale un ojo a esta sesión y llega preparado.' }
        return (
        <section className="nx-card hero" aria-label="Sesión seleccionada" style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 18 }}>
          <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
            <div className="nx-ring" style={{ ['--p' as string]: planDays.length ? Math.round((doneN / planDays.length) * 100) : 0, ['--sz' as string]: '70px' }}><div><b>{doneN}/{planDays.length}</b><span>hechos</span></div></div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="nx-acc" style={{ fontSize: 11, fontWeight: 800, letterSpacing: '.14em' }}>{featuredIsToday ? 'HOY' : featuredWd != null ? ['LUNES', 'MARTES', 'MIÉRCOLES', 'JUEVES', 'VIERNES', 'SÁBADO', 'DOMINGO'][featuredWd] : 'SELECCIONADO'} · {fullDate(featuredWd != null ? isoAddDays(monday, featuredWd + (!selDay && !todayDay && weekOffset === 0 && featuredWd < todayWd ? 7 : 0)) : today).toUpperCase()}</div>
              <div className="t-h" style={{ fontSize: 26, fontWeight: 900, letterSpacing: -0.3, textTransform: 'uppercase', lineHeight: 1.05, overflowWrap: 'anywhere' }}>{nextDay.name}</div>
              <div className="nx-sub">{nextDay.items.length} ejercicios{ssCount ? ` · ${ssCount} superserie${ssCount > 1 ? 's' : ''}` : ''}{groups.length ? ` · ${groups.slice(0, 3).join(' · ')}` : ''}</div>
            </div>
          </div>
          {showZeus && (
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', paddingTop: 12, borderTop: '1px solid var(--nx-line)' }}>
              <div className="nx-zc" style={{ ['--s' as string]: '38px' }}><Zeus expresion={z.e} rango={rangoLocal(profile.id)} size={38} /></div>
              <p style={{ margin: 0, fontSize: 13, lineHeight: 1.4 }}>{z.t}</p>
            </div>
          )}
          {(() => {
            const cs = wk.get(nextDay.id)
            const startBtn = (text: string, onClick: () => void) => (
              <button onClick={onClick} className="nx-btn tap">
                {<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l13-7.5z" /></svg>}
                {text}
              </button>
            )
            if (cs?.finished_at && cs.log_date === today) return (
              <>
                <div style={{ background: 'rgba(74,222,128,0.12)', border: `1px solid ${colors.green}`, borderRadius: 14, padding: 14, color: colors.green, fontSize: 14, fontWeight: 800, textAlign: 'center' }}>
                  ✓ Entreno de hoy completado
                  <div style={{ fontSize: 11.5, fontWeight: 600, color: mut(0.6), marginTop: 4 }}>Ya está entregado a tu entrenador. ¡Buen trabajo!</div>
                </div>
                <button onClick={() => reopen(nextDay, cs.id)} disabled={reopening} style={{ display: 'block', margin: '10px auto 0', background: 'none', border: 'none', color: mut(0.55), fontFamily: 'inherit', fontSize: 12, fontWeight: 600, textDecoration: 'underline', cursor: 'pointer', opacity: reopening ? 0.5 : 1 }}>{reopening ? 'Reabriendo…' : '¿La terminaste sin querer? Reabrir sesión'}</button>
              </>
            )
            if (cs?.finished_at) return (
              <>
                <div style={{ background: 'rgba(74,222,128,0.12)', border: `1px solid ${colors.green}`, borderRadius: 14, padding: 14, color: colors.green, fontSize: 14, fontWeight: 800, textAlign: 'center' }}>
                  ✓ Completado el {fullDate(cs.log_date)}
                  <div style={{ fontSize: 11.5, fontWeight: 600, color: mut(0.6), marginTop: 4 }}>{cs.nsets} series registradas y entregadas a tu entrenador.</div>
                </div>
                <button onClick={() => reopen(nextDay, cs.id)} disabled={reopening} style={{ display: 'block', margin: '10px auto 0', background: 'none', border: 'none', color: mut(0.55), fontFamily: 'inherit', fontSize: 12, fontWeight: 600, textDecoration: 'underline', cursor: 'pointer', opacity: reopening ? 0.5 : 1 }}>{reopening ? 'Reabriendo…' : '¿La terminaste sin querer? Reabrir sesión'}</button>
              </>
            )
            if (nextDay.items.length === 0) return <div style={{ background: colors.surface2, borderRadius: 14, padding: 14, color: mut(0.55), fontSize: 13, fontWeight: 600, textAlign: 'center' }}>Este día todavía no tiene ejercicios.</div>
            if (cs) return (
              <>
                <div style={{ background: 'rgba(245,166,35,0.1)', border: `1px solid ${colors.amber}`, borderRadius: 14, padding: '11px 14px', textAlign: 'center' }}>
                  <div style={{ fontSize: 13.5, fontWeight: 800, color: colors.amber }}>A medias · {cs.nsets} {cs.nsets === 1 ? 'serie apuntada' : 'series apuntadas'}</div>
                  <div style={{ fontSize: 11.5, color: mut(0.6), marginTop: 3, lineHeight: 1.45 }}>{cs.log_date === today ? 'Lo que llevas apuntado está guardado.' : `La empezaste el ${fullDate(cs.log_date)} y no la terminaste. Lo que apuntaste está guardado.`}</div>
                </div>
                {startBtn('Continuar entreno', () => begin(nextDay))}
              </>
            )
            return (
              <>
                {startBtn(weekOffset === 0 ? 'Empezar entreno' : 'Hacer esta sesión hoy', () => begin(nextDay))}
                {weekOffset !== 0 && <div style={{ fontSize: 11, color: mut(0.45), marginTop: 7, textAlign: 'center' }}>{weekOffset < 0 ? 'Esa semana no hay nada registrado de esta sesión.' : 'Semana sin empezar.'} Si la haces ahora, se guarda con la fecha de hoy.</div>}
              </>
            )
          })()}
          {err && <div style={{ fontSize: 12, color: '#f5a99f' }}>{err}</div>}
        </section>
        )
      })()}

      <section style={{ marginTop: 22 }}>
        <div className="nx-lbl" style={{ marginBottom: 2 }}>Tu rutina</div>
        <div className="nx-list">
          {routine.days.map((d, i) => { const cs = wk.get(d.id); const dst = cs ? (cs.finished_at ? 'done' : 'open') : undefined; const isNext = d.id === nextDay?.id; return (
            <button key={d.id} className="nx-row tap" onClick={() => begin(d)}>
              <span className={`nx-tile${dst === 'done' ? ' ok' : isNext ? ' on' : ''}`}>{String.fromCharCode(65 + i)}</span>
              <span className="t">
                <b>{d.name}</b>
                <span>{d.items.length} ejercicios{d.weekday != null ? ` · ${['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'][d.weekday]}` : ''}</span>
              </span>
              {dst === 'done' ? <span className="nx-green" style={{ fontSize: 12, fontWeight: 800 }}>{cs?.log_date === today ? '✓ Hecho hoy' : '✓ Hecho'}</span>
                : dst === 'open' ? <span style={{ fontSize: 12, fontWeight: 800, color: colors.amber }}>A medias ›</span>
                : d.items.length === 0 ? <span className="nx-sub" style={{ fontSize: 12 }}>Vacío</span>
                : d.weekday === todayWd && weekOffset === 0 ? <span className="nx-acc" style={{ fontSize: 12, fontWeight: 800 }}>Hoy ›</span>
                : <span className="nx-chev">›</span>}
            </button>
          ) })}
        </div>
      </section>

      {/* músculos trabajados en la semana */}
      <div style={{ marginTop: 22 }}><MapaMuscular clientId={clientId} /></div>

      {activeLifts.length > 0 && (
        <section style={{ marginTop: 22 }}>
          <div className="nx-lbl" style={{ marginBottom: 10 }}><span>Progreso de ejercicios</span><small>1RM estimado</small></div>
          {activeLifts.length > 6 && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, height: 44, borderRadius: 12, border: '1px solid var(--nx-line-2)', background: colors.surface1, padding: '0 14px', color: 'var(--nx-faint)' }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
              <input value={liftSearch} onChange={(e) => setLiftSearch(e.target.value)} placeholder={`Buscar entre ${activeLifts.length} ejercicios…`} aria-label="Buscar ejercicio" style={{ flex: 1, minWidth: 0, background: 'none', border: 'none', color: colors.text, fontFamily: 'inherit', fontSize: 13.5, outline: 'none' }} />
            </label>
          )}
          <div className="nx-list" style={{ marginTop: 4 }}>
            {shownLifts.map((l) => {
              const ex = exById.get(l.exercise_id)
              const best = Math.max(...l.sessions.map((x) => x.e1rm))
              const record = l.sessions.length > 1 && l.delta > 0 && l.current >= best - 0.05
              const dl = Math.round(l.delta * 10) / 10
              return (
                <button key={l.exercise_id} className="nx-row tap" onClick={() => { setHistEx(ex ?? null); setView('history') }}>
                  <span className="t">
                    <b style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{ex?.name ?? 'Ejercicio'}{record && <> <span className="nx-tag">★ Récord</span></>}</b>
                    <span>{l.sessions.length} sesiones</span>
                  </span>
                  <Sparkline values={l.sessions.map((x) => x.e1rm)} down={(l.trend?.dir ?? (l.delta < 0 ? 'down' : 'up')) === 'down'} />
                  <span className="v">
                    <b className="nx-num">{String(l.current).replace('.', ',')}</b>
                    <span>1RM kg · {l.trend
                      ? <span style={{ fontWeight: 800, color: l.trend.dir === 'up' ? colors.green : l.trend.dir === 'down' ? '#f5a99f' : 'var(--nx-mute)' }}>{l.trend.dir === 'up' ? '▲ ' : l.trend.dir === 'down' ? '▼ ' : '= '}{l.trend.label}</span>
                      : <span style={{ fontWeight: 800, color: l.delta >= 0 ? colors.green : '#f5a99f' }}>{dl >= 0 ? '+' : ''}{String(dl).replace('.', ',')}</span>}</span>
                  </span>
                  <span className="nx-chev">›</span>
                </button>
              )
            })}
          </div>
          {!liftQ && activeLifts.length > 6 && <div className="nx-sub" style={{ textAlign: 'center', fontSize: 11.5, marginTop: 8 }}>Y {activeLifts.length - 6} más · usa el buscador</div>}
          {liftQ && shownLifts.length === 0 && <div className="nx-sub" style={{ textAlign: 'center', padding: 10 }}>Ningún ejercicio con ese nombre.</div>}
        </section>
      )}
      {video && <VideoModal id={video} onClose={() => setVideo(null)} />}
    </div>
  )
}

function Sparkline({ values, down }: { values: number[]; down?: boolean }) {
  if (values.length < 2) return <div style={{ width: 72 }} />
  const min = Math.min(...values), max = Math.max(...values), span = max - min || 1
  const pts = values.map((v, i) => [2 + (i / (values.length - 1)) * 68, 23 - ((v - min) / span) * 20] as const)
  const [lx, ly] = pts[pts.length - 1]
  const c = down ? '#f5a99f' : undefined
  return (
    <svg className="nx-spark" viewBox="0 0 72 26" aria-hidden="true">
      <path d={pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')} pathLength={140} style={c ? { stroke: c } : undefined} />
      <circle cx={lx} cy={ly} r={2.6} style={c ? { fill: c } : undefined} />
    </svg>
  )
}

function WeekStrip({ monday, today, weekLabel, days, canPrev, canNext, selectedWd, onPrev, onNext, onPickDay, status, nextId, children }: {
  monday: string; today: string; weekLabel: string
  days: { day: FullDay; wd: number }[]; canPrev: boolean; canNext: boolean; selectedWd: number | null; onPrev: () => void; onNext: () => void; onPickDay: (d: FullDay) => void
  status: (dayId: string) => 'done' | 'open' | undefined; nextId: string | null; children?: React.ReactNode
}) {
  const start = useRef<{ x: number; y: number } | null>(null)
  const onTouchStart = (e: React.TouchEvent) => { const t = e.touches[0]; start.current = { x: t.clientX, y: t.clientY } }
  const onTouchEnd = (e: React.TouchEvent) => {
    if (!start.current) return
    const t = e.changedTouches[0]
    const dx = t.clientX - start.current.x
    const dy = t.clientY - start.current.y
    start.current = null
    // Deslizar en horizontal (y poco en vertical): izquierda = siguiente, derecha = anterior.
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) { if (dx < 0 && canNext) onNext(); else if (dx > 0 && canPrev) onPrev() }
  }
  // Mes(es) que cubre la semana visible.
  const sunday = isoAddDays(monday, 6)
  const label = monthLabel(monday) === monthLabel(sunday) ? monthLabel(monday) : `${MONTHS[Number(monday.slice(5, 7)) - 1]} – ${monthLabel(sunday)}`
  const nav = (dir: 'prev' | 'next') => {
    const ok = dir === 'prev' ? canPrev : canNext
    return <button className="nx-btn2" onClick={dir === 'prev' ? onPrev : onNext} disabled={!ok} aria-label={dir === 'prev' ? 'Semana anterior' : 'Semana siguiente'} style={{ minHeight: 36, width: 36, padding: 0, borderRadius: '50%', flex: 'none', opacity: ok ? 1 : 0.3, cursor: ok ? 'pointer' : 'default' }}>{dir === 'prev' ? '‹' : '›'}</button>
  }
  return (
    <div className="nx-card">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
        {nav('prev')}
        <div style={{ textAlign: 'center', flex: 1, minWidth: 0 }}>
          <b style={{ fontSize: 15, textTransform: 'capitalize' }}>{label}</b>
          <div className="nx-acc" style={{ fontSize: 11, fontWeight: 700 }}>{weekLabel}</div>
        </div>
        {nav('next')}
      </div>
      <div className="nx-week" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} style={{ touchAction: 'pan-y' }}>
        {DOW.map((dw, i) => {
          const date = isoAddDays(monday, i)
          const d = days.find((x) => x.wd === i)?.day
          const isToday = date === today
          const st = d ? status(d.id) : undefined
          const cls = ['nx-day', st === 'done' ? 'ok' : '', !st && d && d.id === nextId ? 'next' : '', isToday ? 'today' : '', !d ? 'rest' : ''].filter(Boolean).join(' ')
          const sel = selectedWd === i && !isToday
          const content = (
            <>
              <span className="d">{dw}</span>
              <span className="n nx-num">{Number(date.slice(8))}</span>
              <span className="w">{d ? (d.name.length > 14 ? d.name.slice(0, 13) + '…' : d.name) : isToday ? 'Descanso' : '—'}</span>
              <span className="s" style={st === 'open' ? { background: 'var(--amber)', color: '#1a1205' } : undefined}>{st === 'done' ? '✓' : st === 'open' ? '½' : ''}</span>
            </>
          )
          return d
            ? <button key={i} className={cls} onClick={() => onPickDay(d)} aria-label={`${dw} ${Number(date.slice(8))}: ${d.name}${st === 'done' ? ', hecho' : st === 'open' ? ', a medias' : ''}`} aria-pressed={sel} style={sel ? { borderColor: 'var(--rk)' } : undefined}>{content}</button>
            : <div key={i} className={cls} style={{ cursor: 'default' }}>{content}</div>
        })}
      </div>
      {children}
      <div className="nx-sub" style={{ fontSize: 10, textAlign: 'center', marginTop: 10, opacity: 0.8 }}>Desliza para cambiar de semana · toca un día con entreno para verlo</div>
    </div>
  )
}

function VideoModal({ id, onClose }: { id: string; onClose: () => void }) {
  return (
    <Modal title="Técnica del ejercicio" onClose={onClose}>
      <YouTubePlayer videoId={id} autoplay />
    </Modal>
  )
}

// ============================================================
//  LIVE
// ============================================================
function LiveWorkout({ clientId, routine, day, workout, bi, setBi, onHistory, onVideo, onFinish, onExit }: {
  clientId: string; routine: FullRoutine; day: FullDay; workout: WorkoutLog; bi: number; setBi: (f: (b: number) => number) => void
  onHistory: (ex: FullItem['exercise']) => void; onVideo: (id: string) => void; onFinish: (complete: boolean) => Promise<void>; onExit: () => void
}) {
  const blocks = useMemo(() => blocksOf(day), [day])
  const [mode, setMode] = useState<IntMode>('RIR')
  const [rows, setRows] = useState<Map<string, SetRow[]>>(new Map())
  const [notes, setNotes] = useState<Map<string, string>>(new Map())
  const [last, setLast] = useState<Map<string, { date: string; sets: SetLog[]; note: string | null } | null>>(new Map())
  // Tiempo activo: solo cuenta con la sesión abierta y en primer plano.
  useEffect(() => {
    const id = workout.id
    openActive(id, workout.started_at)
    const onVis = () => { if (document.visibilityState === 'hidden') closeActive(id); else openActive(id, workout.started_at) }
    const onHide = () => closeActive(id)
    const beat = window.setInterval(() => beatActive(id), ACTIVE_BEAT_MS)
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('pagehide', onHide)
    return () => { clearInterval(beat); document.removeEventListener('visibilitychange', onVis); window.removeEventListener('pagehide', onHide); closeActive(id) }
  }, [workout.id, workout.started_at])
  // `end` es la hora real a la que acaba el descanso: el contador se calcula
  // contra el reloj, así no se queda parado con la pantalla bloqueada.
  const [rest, setRest] = useState<{ total: number; left: number; end: number } | null>(null)
  const [ready, setReady] = useState(false)
  const [finishErr, setFinishErr] = useState<string | null>(null)
  void routine

  // Cola de guardado a prueba de cortes de conexión.
  const queueRef = useRef<WorkoutQueue | null>(null)
  if (!queueRef.current) queueRef.current = new WorkoutQueue(workout.id)
  const queue = queueRef.current
  const logIds = useRef<Record<string, string>>({}) // uid de fila -> id de set_log
  const [sync, setSync] = useState<SyncState>({ pending: 0, online: true, error: false, dropped: 0 })
  const [finishing, setFinishing] = useState(false)
  // Al salir con series apuntadas se pregunta: ¿a medias o terminado?
  const [askExit, setAskExit] = useState(false)
  useEffect(() => {
    const q = queueRef.current!
    const unsub = q.subscribe(setSync)
    return () => { unsub(); q.dispose() }
  }, [])

  // Filas iniciales: lo pautado + lo que ya estuviera registrado (si se retoma).
  useEffect(() => {
    (async () => {
      // Lo guardado en el servidor + lo que aún está en la cola del móvil. Sin
      // esto, al volver a entrar las series pendientes parecían no existir y al
      // marcarlas otra vez se duplicaban. Si no hay conexión se sigue con lo local.
      const server = await listSetLogs(workout.id).catch(() => [] as SetLog[])
      const pend = queue.snapshot()
      const byId = new Map(server.map((l) => [l.id, l]))
      for (const u of pend.upserts) byId.set(u.id, { ...(byId.get(u.id) ?? {}), ...u, created_at: byId.get(u.id)?.created_at ?? new Date().toISOString() } as unknown as SetLog)
      for (const id of pend.deletes) byId.delete(id)
      const logs = Array.from(byId.values())
      const count = (v: unknown) => Math.max(0, Math.min(20, Math.round(Number(v) || 0)))
      const m = new Map<string, SetRow[]>()
      const n = new Map<string, string>()
      for (const it of day.items) {
        const planned: SetRow[] = it.sets.map((s) => ({
          uid: s.id, setId: s.id, logId: null, kind: s.kind, counts: s.counts_for_progress,
          kg: s.target_weight != null ? String(s.target_weight) : '', reps: s.reps != null ? String(s.reps) : s.reps_max != null ? String(s.reps_max) : '',
          int: s.rir != null ? String(s.rir) : s.rpe != null ? String(s.rpe) : '', secs: s.duration_s != null ? String(s.duration_s) : '',
          done: false, drops: (s.detail.drops ?? []).map((d) => ({ kg: d.target_weight != null ? String(d.target_weight) : '', reps: d.reps != null ? String(d.reps) : '' })),
          minis: s.detail.myoreps ? Array(count(s.detail.myoreps.mini_sets)).fill('') : s.detail.rest_pause ? Array(count(s.detail.rest_pause.pauses)).fill('') : s.detail.cluster ? Array(count(s.detail.cluster.blocks)).fill('') : [],
        }))
        const mine = logs.filter((l) => l.item_id === it.id).sort((a, b) => a.position - b.position)
        for (const l of mine) {
          const row: SetRow = {
            uid: l.set_id ?? l.id, setId: l.set_id, logId: l.id, kind: l.kind, counts: l.counts_for_progress,
            kg: l.weight != null ? String(l.weight) : '', reps: l.reps != null ? String(l.reps) : '', int: l.rir != null ? String(l.rir) : l.rpe != null ? String(l.rpe) : '',
            secs: l.duration_s != null ? String(l.duration_s) : '', done: l.done,
            drops: (l.detail.drops ?? []).map((d) => ({ kg: d.target_weight != null ? String(d.target_weight) : '', reps: d.reps != null ? String(d.reps) : '' })),
            minis: ((l.detail as { minis?: number[] }).minis ?? []).map(String),
          }
          if (l.position < planned.length) planned[l.position] = row
          else planned.push(row)
          if (l.detail.note) n.set(it.id, l.detail.note)
          if (l.rpe != null && l.rir == null) setMode('RPE')
        }
        m.set(it.id, planned)
      }
      setRows(m)
      setNotes(n)
      // Última vez, por ejercicio (una sola consulta para todo el día).
      const exIds = day.items.filter((i) => i.exercise_id).map((i) => i.exercise_id!)
      const byEx = await lastSetsForDay(clientId, exIds, workout.id).catch(() => new Map())
      const lm = new Map<string, { date: string; sets: SetLog[]; note: string | null } | null>()
      for (const i of day.items) {
        if (i.exercise_id) lm.set(i.id, byEx.get(i.exercise_id) ?? null)
      }
      setLast(lm)
      setReady(true)
    })()
  }, [day, workout.id, clientId])

  // Temporizador de descanso: se recalcula contra la hora de fin (y al volver a
  // la app), en vez de ir restando segundos, que se paraba con el móvil bloqueado.
  const [coach, setCoach] = useState<{ itemId: string; key: number; rec?: boolean } | null>(null)
  // Peso corporal de hoy (para los ejercicios de peso corporal) y mejores marcas, para cantar el récord al momento.
  const [pesoHoy, setPesoHoy] = useState<number | null>(null)
  const bests = useRef(new Map<string, number>())
  const [record, setRecord] = useState<{ itemId: string; idx: number } | null>(null)
  useEffect(() => {
    const exIds = Array.from(new Set(day.items.map((i) => i.exercise_id).filter(Boolean))) as string[]
    contextoCarga(clientId, exIds).then((cx) => setPesoHoy(cx.pesoHoy())).catch(() => {})
    previousBests(clientId, exIds, workout.id).then((m) => m.forEach((v, k) => bests.current.set(k, v.e1rm))).catch(() => {})
  }, [clientId, day, workout.id])
  const startRest = (secs: number) => setRest({ total: secs, left: secs, end: Date.now() + secs * 1000 })
  const resting = !!rest
  useEffect(() => {
    if (!resting) return
    const tick = () => setRest((r) => {
      if (!r) return r
      const left = Math.max(0, Math.ceil((r.end - Date.now()) / 1000))
      return left === r.left ? r : { ...r, left }
    })
    const iv = window.setInterval(tick, 400)
    document.addEventListener('visibilitychange', tick)
    return () => { window.clearInterval(iv); document.removeEventListener('visibilitychange', tick) }
  }, [resting])
  useEffect(() => { if (rest && rest.left === 0) { try { navigator.vibrate?.(200) } catch { /* sin vibración */ } } }, [rest?.left]) // eslint-disable-line react-hooks/exhaustive-deps

  const totalSets = day.items.reduce((s, it) => s + (rows.get(it.id)?.length ?? it.sets.length), 0)
  const doneSets = Array.from(rows.values()).reduce((s, rs) => s + rs.filter((r) => r.done).length, 0)
  const pct = totalSets ? doneSets / totalSets : 0
  // Entreno cumplido: al menos el 80 % de las series PAUTADAS hechas (las extra también suman).
  const plannedSets = day.items.reduce((s, it) => s + it.sets.length, 0)
  const complete = sessionComplete(doneSets, plannedSets)
  const missing = Math.max(0, Math.ceil(plannedSets * MIN_SESSION_PCT) - doneSets)

  const update = (itemId: string, idx: number, patch: Partial<SetRow>) => {
    setRows((m) => {
      const n = new Map(m)
      const list = [...(n.get(itemId) ?? [])]
      list[idx] = { ...list[idx], ...patch }
      n.set(itemId, list)
      return n
    })
  }

  // Guardado optimista: se escribe en la cola (que reintenta sola) y la interfaz
  // no se revierte aunque falle la red; se sincroniza al volver la conexión.
  const persist = (it: FullItem, idx: number, row: SetRow) => {
    const num = (v: string) => { const x = v.trim() === '' ? null : Number(v.replace(',', '.')); return x != null && Number.isFinite(x) ? x : null }
    // Repeticiones y segundos son enteros en la base de datos: se redondean aquí
    // para que un "8,5" no haga que el servidor rechace la serie.
    const int = (v: string) => { const x = num(v); return x == null ? null : Math.round(x) }
    const detail: SetRow extends never ? never : Record<string, unknown> = {}
    if (row.drops.length) detail.drops = row.drops.map((d) => ({ reps: int(d.reps), target_weight: num(d.kg) }))
    if (row.minis.length) detail.minis = row.minis.map((m) => int(m) ?? 0)
    const note = notes.get(it.id)
    if (note) detail.note = note
    // Id estable por fila: no se regenera aunque el estado de React aún no haya cuajado.
    let id = row.logId ?? logIds.current[row.uid]
    if (!id) { id = newSetLogId(); logIds.current[row.uid] = id; update(it.id, idx, { logId: id }) }
    queue.upsert({
      id, workout_log_id: workout.id, client_id: clientId, exercise_id: it.exercise_id, item_id: it.id, set_id: row.setId,
      position: idx, kind: row.kind, counts_for_progress: row.counts,
      weight: num(row.kg), reps: int(row.reps), rir: mode === 'RIR' ? num(row.int) : null, rpe: mode === 'RPE' ? num(row.int) : null,
      duration_s: int(row.secs), done: row.done, detail,
    })
  }

  const toggle = (it: FullItem, idx: number) => {
    const row = rows.get(it.id)![idx]
    const next = { ...row, done: !row.done }
    update(it.id, idx, next)
    persist(it, idx, next)
    // El descanso arranca sólo al MARCAR la serie, no al editarla después.
    const restS = it.sets[idx]?.rest_s
    if (next.done && restS) startRest(restS)
    // ¿Récord? Se compara con la mejor marca de todo su historial (y de hoy).
    let rec = false
    if (next.done && next.counts && it.exercise_id && Number(next.reps) > 0) {
      const p = perfilEjercicio(it.exercise, it.notes)
      const kg = Number(String(next.kg || '0').replace(',', '.'))
      if (p.tipo !== 'externa' || kg > 0) {
        const e = e1rm(cargaEfectiva(p, kg, pesoHoy), Number(next.reps))
        const best = bests.current.get(it.exercise_id)
        if (best != null && best > 0 && e > best + 0.05) { rec = true; setRecord({ itemId: it.id, idx }); try { navigator.vibrate?.([40, 60, 40]) } catch { /* sin vibración */ } }
        if (e > (best ?? 0)) bests.current.set(it.exercise_id, e)
      }
    }
    if (!next.done && record?.itemId === it.id && record.idx === idx) setRecord(null)
    // Zeus comenta cada serie: subir, mantener o bajar para la siguiente.
    if (next.done) setCoach({ itemId: it.id, key: Date.now(), rec })
    else setCoach(null)
  }

  const blur = (it: FullItem, idx: number) => {
    const row = rows.get(it.id)![idx]
    if (row.logId || row.done || logIds.current[row.uid]) persist(it, idx, row)
  }

  const finishClick = async (asked = false) => {
    if (!asked && !complete && !window.confirm(`Llevas ${doneSets} de ${plannedSets} series. Para que cuente como entreno cumplido y sume rayos hace falta el 80 % (te faltan ${missing}).\n\nSi lo terminas ahora, se entrega a tu entrenador igualmente, pero no sumará rayos ni contará en tu agenda. ¿Terminar de todas formas?`)) return
    setFinishing(true)
    setFinishErr(null)
    try {
      // Primero sube todo lo pendiente. Si no se puede, NO se da por terminado:
      // las series siguen guardadas en el móvil y se puede reintentar.
      const clean = await queue.flush().catch(() => false)
      if (!clean) { setFinishErr('Sin conexión: tus series están guardadas en el móvil, pero aún no se han podido enviar. Vuelve a pulsar cuando tengas cobertura.'); return }
      await onFinish(complete)
    } catch {
      setFinishErr('No se ha podido cerrar el entreno. Comprueba la conexión y vuelve a pulsar.')
    } finally {
      setFinishing(false)
    }
  }

  const addSet = (it: FullItem) => {
    const list = rows.get(it.id) ?? []
    const prev = list[list.length - 1]
    update(it.id, list.length, { uid: newSetLogId(), setId: null, logId: null, kind: 'normal', counts: true, kg: prev?.kg ?? '', reps: prev?.reps ?? '', int: prev?.int ?? '', secs: '', done: false, drops: [], minis: [] })
  }

  // Quitar la última sub-serie (drop o mini) añadida sin querer. Las pautadas
  // por el entrenador se quedan: sólo se pueden quitar las que sobran.
  const plannedSubs = (it: FullItem, idx: number, k: 'drops' | 'minis') => {
    const d = it.sets[idx]?.detail
    if (!d) return 0
    if (k === 'drops') return (d.drops ?? []).length
    const c = (v: unknown) => Math.max(0, Math.min(20, Math.round(Number(v) || 0)))
    return d.myoreps ? c(d.myoreps.mini_sets) : d.rest_pause ? c(d.rest_pause.pauses) : d.cluster ? c(d.cluster.blocks) : 0
  }
  const canRemoveSub = (it: FullItem, idx: number, k: 'drops' | 'minis') => {
    const row = rows.get(it.id)?.[idx]
    if (!row) return false
    const n = row[k].length
    return n > plannedSubs(it, idx, k)
  }
  const removeSub = (it: FullItem, idx: number, k: 'drops' | 'minis') => {
    const row = rows.get(it.id)![idx]
    const next = k === 'drops' ? { ...row, drops: row.drops.slice(0, -1) } : { ...row, minis: row.minis.slice(0, -1) }
    update(it.id, idx, next)
    if (row.logId || row.done || logIds.current[row.uid]) persist(it, idx, next)
  }

  const removeSet = (it: FullItem, idx: number) => {
    const row = rows.get(it.id)![idx]
    if (row.setId) return // las pautadas no se quitan
    const id = row.logId ?? logIds.current[row.uid]
    if (id) queue.remove(id)
    setRows((m) => { const n = new Map(m); n.set(it.id, (n.get(it.id) ?? []).filter((_, i) => i !== idx)); return n })
  }

  if (blocks.length === 0) {
    return (
      <div style={{ ...card, padding: '30px 20px', textAlign: 'center', marginTop: 'calc(20px + env(safe-area-inset-top))' }}>
        <div style={{ fontSize: 15, fontWeight: 700 }}>Este día no tiene ejercicios</div>
        <div style={{ fontSize: 12.5, color: mut(0.5), marginTop: 6 }}>Tu entrenador aún no lo ha completado.</div>
        <button onClick={onExit} style={{ marginTop: 16, background: colors.surface2, border: '1px solid rgba(var(--line-rgb),0.1)', color: colors.text, fontFamily: 'inherit', fontSize: 13, fontWeight: 600, cursor: 'pointer', padding: '9px 16px', borderRadius: 999 }}>‹ Volver</button>
      </div>
    )
  }
  const safeBi = Math.max(0, Math.min(bi, blocks.length - 1))
  const block = blocks[safeBi]
  const isSS = block.items.length > 1
  // La etiqueta del bloque la da la técnica de AGRUPACIÓN, no la de intensidad
  // que pueda llevar un ejercicio suelto (p. ej. superserie + myo-reps).
  const ssTech = TECHNIQUE_INFO[(block.items.find((i) => GROUP_TECHNIQUES.includes(i.technique as Technique))?.technique ?? 'superserie') as Technique]
  const ssRest = block.items[0].sets.find((s) => s.rest_s)?.rest_s ?? null

  if (!ready) return <div style={{ fontSize: 12.5, color: mut(0.4), padding: 20 }}>Preparando la sesión…</div>

  const tryExit = () => setAskExit(true)
  const leaveHalf = async () => { setAskExit(false); await queue.flush().catch(() => false); onExit() }
  // Se pinta en <body> (portal) para que quede fijo sobre toda la pantalla, con el entreno difuminado detrás.
  const exitDialog = askExit && createPortal(
    <div onClick={() => setAskExit(false)} role="dialog" aria-modal="true" aria-label="Salir del entreno" style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 'max(20px, env(safe-area-inset-top)) 20px max(20px, env(safe-area-inset-bottom))', animation: 'lu-bg .2s ease-out both' }}>
      <div onClick={(e) => e.stopPropagation()} className="modal-pop" style={{ width: '100%', maxWidth: 360, background: colors.surface1, border: '1px solid rgba(var(--line-rgb),0.12)', borderRadius: 20, padding: '20px 18px 14px', boxShadow: '0 24px 60px rgba(0,0,0,0.55)' }}>
        {doneSets === 0 ? (
          <>
            <div style={{ fontSize: 17, fontWeight: 800, lineHeight: 1.3 }}>¿Salir del entreno?</div>
            <div style={{ fontSize: 12.5, color: mut(0.6), marginTop: 6, lineHeight: 1.5 }}>Aún no has marcado ninguna serie como hecha, así que no se guardará nada. Podrás empezarlo cuando quieras.</div>
            <button onClick={() => { setAskExit(false); onExit() }} className="tap" style={{ width: '100%', marginTop: 16, background: colors.surface2, color: colors.text, border: '1px solid rgba(var(--line-rgb),0.14)', borderRadius: 13, padding: 13, fontFamily: 'inherit', fontSize: 14.5, fontWeight: 800, cursor: 'pointer' }}>Salir sin guardar</button>
          </>
        ) : (
          <>
            <div style={{ fontSize: 17, fontWeight: 800, lineHeight: 1.3 }}>¿Terminas aquí o lo acabas otro día?</div>
            <div style={{ fontSize: 12.5, color: mut(0.6), marginTop: 6 }}>Llevas <b style={{ color: colors.text }}>{doneSets} de {plannedSets} series</b> ({Math.round(Math.min(1, plannedSets ? doneSets / plannedSets : 1) * 100)} %).</div>
            {!complete && <div style={{ fontSize: 12, color: colors.amber, marginTop: 8, lineHeight: 1.45, background: 'rgba(var(--amber-rgb),0.08)', border: '1px solid rgba(var(--amber-rgb),0.3)', borderRadius: 10, padding: '8px 10px' }}>Para que cuente como entreno cumplido y sume rayos hace falta el 80 % de las series (te faltan {missing}). Si lo terminas ahora, se entrega igualmente a tu entrenador, pero no suma.</div>}
            <button onClick={() => { setAskExit(false); finishClick(true) }} disabled={finishing} className="tap" style={{ width: '100%', marginTop: 16, background: colors.green, color: '#062', border: 'none', borderRadius: 13, padding: '12px 14px', fontFamily: 'inherit', textAlign: 'left', cursor: 'pointer' }}>
              <div style={{ fontSize: 14.5, fontWeight: 800 }}>Darlo por terminado</div>
              <div style={{ fontSize: 11.5, fontWeight: 600, opacity: 0.8, marginTop: 2, lineHeight: 1.4 }}>Se entrega a tu entrenador y estas marcas te saldrán como referencia la próxima vez.{complete ? ' Suma como entreno cumplido.' : ''}</div>
            </button>
            <button onClick={leaveHalf} className="tap" style={{ width: '100%', marginTop: 9, background: colors.surface2, color: colors.text, border: '1px solid rgba(var(--amber-rgb),0.45)', borderRadius: 13, padding: '12px 14px', fontFamily: 'inherit', textAlign: 'left', cursor: 'pointer' }}>
              <div style={{ fontSize: 14.5, fontWeight: 800, color: colors.amber }}>Dejarlo a medias</div>
              <div style={{ fontSize: 11.5, fontWeight: 600, color: mut(0.65), marginTop: 2, lineHeight: 1.4 }}>Lo guardas y lo acabas otro día desde «Entreno a medias». Mientras no lo termines, no sale como referencia ni suma rayos.</div>
            </button>
          </>
        )}
        <button onClick={() => setAskExit(false)} style={{ display: 'block', width: '100%', marginTop: 8, background: 'none', border: 'none', color: mut(0.55), fontFamily: 'inherit', fontSize: 13, fontWeight: 700, padding: 8, cursor: 'pointer' }}>Seguir entrenando</button>
      </div>
    </div>,
    document.body,
  )

  return (
    <div className="anim-fade" style={{ paddingBottom: 4 }}>
      {/* cabecera fija: salir, bloque, RIR/RPE */}
      <div style={{ position: 'sticky', top: 0, zIndex: 20, margin: '0 -18px', padding: 'max(10px, env(safe-area-inset-top)) 18px 8px', background: 'color-mix(in srgb, var(--bg) 90%, transparent)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)', borderBottom: '1px solid var(--nx-line)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <button className="nx-btn2" onClick={tryExit} style={{ minHeight: 38 }}>‹ Salir</button>
          <div style={{ textAlign: 'center', minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: 10, letterSpacing: 2, color: 'var(--nx-faint)', fontWeight: 700, textTransform: 'uppercase', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{day.name}</div>
            <Elapsed id={workout.id} />
          </div>
          <div style={{ display: 'flex', gap: 3, background: colors.surface1, border: '1px solid var(--nx-line)', borderRadius: 999, padding: 3 }}>
            {(['RIR', 'RPE'] as IntMode[]).map((m) => (
              <button key={m} className="nx-chip" aria-pressed={mode === m} onClick={() => setMode(m)} style={{ height: 28, padding: '0 10px', ...(mode === m ? {} : { border: 0, background: 'none' }) }}>{m}</button>
            ))}
          </div>
        </div>
      </div>
      {sync.pending > 0 && (
        <div style={{ display: 'flex', justifyContent: 'center', marginTop: 8 }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 11, fontWeight: 600, padding: '5px 12px', borderRadius: 999,
            background: sync.error ? 'rgba(245,158,11,0.12)' : 'rgba(var(--line-rgb),0.05)',
            border: `1px solid ${sync.error ? 'rgba(245,158,11,0.4)' : 'rgba(var(--line-rgb),0.08)'}`,
            color: sync.error ? '#fbbf24' : mut(0.6) }}>
            <span style={{ width: 7, height: 7, borderRadius: '50%', background: sync.error ? '#f59e0b' : colors.accent, animation: 'ethosPulse 1.2s ease-in-out infinite' }} />
            {sync.error ? 'Sin conexión · se guardará solo' : 'Guardando…'}
          </div>
        </div>
      )}
      {sync.dropped > 0 && (
        <div style={{ marginTop: 8, fontSize: 11.5, color: '#fbbf24', background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.4)', borderRadius: 10, padding: '8px 11px', lineHeight: 1.4 }}>
          {sync.dropped === 1 ? 'Una serie no se ha podido guardar' : `${sync.dropped} series no se han podido guardar`}. Revisa que los números sean correctos y vuelve a marcarla.
        </div>
      )}
      <div style={{ marginTop: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 8 }}>
          <b className="nx-acc" style={{ letterSpacing: '.12em' }}>BLOQUE {safeBi + 1} DE {blocks.length}</b>
          <span className="nx-sub" style={{ fontSize: 12 }}>{doneSets} de {totalSets} series · {Math.round(pct * 100)} %</span>
        </div>
        <div className="nx-segs" role="progressbar" aria-label="Progreso del entreno" aria-valuemin={0} aria-valuemax={totalSets} aria-valuenow={doneSets} style={{ gridTemplateColumns: `repeat(${blocks.length}, minmax(0,1fr))` }}>
          {blocks.map((_, i) => <i key={i} className={i <= safeBi ? 'on' : ''} />)}
        </div>
      </div>

      {isSS && (
        <div className="anim-up" style={{ display: 'flex', gap: 11, alignItems: 'flex-start', marginTop: 12, background: 'rgba(167,139,250,0.08)', border: '1px solid rgba(167,139,250,0.35)', borderRadius: 14, padding: '12px 13px' }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#a78bfa" strokeWidth="2" strokeLinecap="round" style={{ flex: 'none', marginTop: 1 }}><path d="M10 13a5 5 0 007.5.5l3-3a5 5 0 00-7-7l-1.7 1.7" /><path d="M14 11a5 5 0 00-7.5-.5l-3 3a5 5 0 007 7l1.7-1.7" /></svg>
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#c4b5fd' }}>{ssTech.label} · {block.items.map((i) => (i.exercise?.name ?? i.raw_name).split(' ').slice(0, 2).join(' ')).join(' + ')}</div>
            <div style={{ fontSize: 11.5, color: mut(0.72), marginTop: 3, lineHeight: 1.45 }}>{ssTech.desc}{ssRest ? ` Descansa ${restLabel(ssRest)} al terminar cada ronda.` : ''}</div>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 26, marginTop: 14 }}>
        {block.items.map((it, k) => {
          const tech = TECHNIQUE_INFO[it.technique as Technique]
          const intens = intensityOf(it)
          const note = clientNote(it.notes)
          // La técnica del ejercicio se muestra salvo que sea de agrupación o que
          // ya esté representada por las series (las de intensidad van por serie).
          const showTech = it.technique !== 'normal'
            && !['superserie', 'biserie', 'triserie', 'circuito'].includes(it.technique)
            && !(PER_SET_TECHNIQUES.includes(it.technique) && intens.some((x) => x.technique === it.technique))
          const list = rows.get(it.id) ?? []
          const lst = last.get(it.id)
          const perfil = perfilEjercicio(it.exercise, it.notes)
          const workSets = it.sets.filter((s) => s.counts_for_progress)
          const target = workSets[0]
          const planned = it.sets[0]
          const hasDrops = list.some((r) => r.drops.length)
          const hasMinis = list.some((r) => r.minis.length)
          const videoId = it.exercise?.media_source === 'youtube' && it.exercise.media_path ? it.exercise.media_path : null
          return (
            <div key={it.id} className="anim-up">
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                {isSS && <span style={{ flex: 'none', marginTop: 2, fontSize: 12, fontWeight: 800, color: '#080808', background: '#a78bfa', borderRadius: 8, padding: '4px 8px' }}>{String.fromCharCode(65 + k)}</span>}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <h1 className="nx-h1 t-h" style={{ fontSize: 26 }}>{it.exercise?.name ?? it.raw_name}</h1>
                  <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                    {it.exercise?.muscle_group && <span className="nx-chip" style={{ height: 26, fontSize: 11, display: 'inline-flex', alignItems: 'center', textTransform: 'capitalize', cursor: 'default' }}>{it.exercise.muscle_group}</span>}
                    {it.exercise?.equipment && <span className="nx-chip" style={{ height: 26, fontSize: 11, display: 'inline-flex', alignItems: 'center', textTransform: 'capitalize', cursor: 'default' }}>{it.exercise.equipment}</span>}
                    {it.exercise && <button className="nx-chip" onClick={() => onHistory(it.exercise)} style={{ height: 26, fontSize: 11 }}>Ver evolución ›</button>}
                  </div>
                </div>
              </div>

              <div style={{ marginTop: 12 }}>
                <ExerciseMedia exercise={it.exercise} height={200} onOpenVideo={onVideo} />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 6, marginTop: 12 }}>
                {[['SERIES', String(workSets.length || it.sets.length)], [perfil.unilateral ? 'REPS/LADO' : 'REPS', repsLabel(it)], [mode, target?.rir != null && mode === 'RIR' ? String(target.rir) : target?.rpe != null && mode === 'RPE' ? String(target.rpe) : '—'], ['DESCANSO', restLabel(planned?.rest_s ?? null)]].map(([l, v]) => (
                  <div key={l} style={{ border: '1px solid var(--nx-line)', background: colors.surface1, borderRadius: 12, padding: '8px 4px', textAlign: 'center' }}><div style={{ fontSize: 9.5, color: 'var(--nx-faint)', fontWeight: 700, letterSpacing: '.08em' }}>{l}</div><div className="nx-num" style={{ fontSize: 15, fontWeight: 800, marginTop: 2 }}>{v}</div></div>
                ))}
              </div>

              {showTech && (
                <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginTop: 10, background: `${tech.color}14`, border: `1px solid ${tech.color}55`, borderRadius: 12, padding: '11px 12px' }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill={tech.color} style={{ flex: 'none', marginTop: 1 }}><path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" /></svg>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: tech.color }}>{tech.label}{planned?.tempo ? <span style={{ color: mut(0.55), fontWeight: 600 }}> · {planned.tempo}</span> : null}</div>
                    <div style={{ fontSize: 11.5, color: mut(0.72), marginTop: 3, lineHeight: 1.45 }}>{tech.desc}</div>
                  </div>
                </div>
              )}
              {intens.map((x) => {
                const ti = TECHNIQUE_INFO[x.technique]
                return (
                  <div key={x.technique} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginTop: 10, background: `${ti.color}14`, border: `1px solid ${ti.color}55`, borderRadius: 12, padding: '11px 12px' }}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill={ti.color} style={{ flex: 'none', marginTop: 1 }}><path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" /></svg>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 700, color: ti.color }}>{ti.label}{x.text ? <span style={{ color: mut(0.6), fontWeight: 600 }}> · {x.text}</span> : null}</div>
                      <div style={{ fontSize: 11.5, color: mut(0.72), marginTop: 3, lineHeight: 1.45 }}>{ti.desc}</div>
                    </div>
                  </div>
                )
              })}

              {(note || videoId) && (
                <div className="nx-zeusrow" style={{ marginTop: 10, padding: '10px 14px', flexDirection: 'column', gap: 10 }}>
                  {note && (
                    <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                      <span className="nx-tile" style={{ width: 32, height: 32, fontSize: 14 }}>📋</span>
                      <div><div className="k" style={{ color: 'var(--nx-mute)' }}>Tu entrenador</div><p style={{ marginTop: 1 }}>{note}</p></div>
                    </div>
                  )}
                  {videoId && (
                    <button onClick={() => onVideo(videoId)} style={{ display: 'flex', alignItems: 'center', gap: 9, marginTop: note ? 10 : 0, width: '100%', background: colors.surface2, border: '1px solid rgba(var(--line-rgb),0.08)', borderRadius: 10, padding: '8px 10px', color: colors.text, fontFamily: 'inherit', fontSize: 12, fontWeight: 600, cursor: 'pointer', textAlign: 'left' }}>
                      <span style={{ width: 24, height: 24, flex: 'none', borderRadius: '50%', background: colors.accent, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><svg width="10" height="10" viewBox="0 0 24 24" fill="#fff"><path d="M7 4.5v15l13-7.5z" /></svg></span>
                      <span style={{ flex: 1 }}>Ver técnica en vídeo</span>
                    </button>
                  )}
                </div>
              )}

              {(() => {
                const adv = adviceFor(it, lst, list, mode)
                if (!adv) return null
                // Rellena los kg solo de las series que faltan (lo hecho no se toca).
                const fill = (kg: number) => list.forEach((r, j) => { if (!r.done && r.kind !== 'approach') update(it.id, j, { kg: String(kg) }) })
                return (
                  <details className="nx-zeus-ad" aria-label="Consejo de Zeus" style={{ marginTop: 12, padding: '10px 12px', gap: 0 }}>
                    <summary style={{ listStyle: 'none', display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}>
                      <div className="nx-zc" style={{ ['--s' as string]: '32px' }}><Zeus rango={rangoLocal(clientId)} expresion={adv.dir === 'up' ? 'motivado' : adv.dir === 'down' ? 'serio' : 'guino'} size={32} /></div>
                      <b style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 800, lineHeight: 1.25 }}>{adv.title}</b>
                      <span className="nx-chip zq" style={{ height: 28, padding: '0 10px', fontSize: 11.5, display: 'inline-flex', alignItems: 'center', flex: 'none' }}>¿Por qué?</span>
                    </summary>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10 }}>
                      <p>{adv.text}</p>
                      <div className="bt">
                        {adv.main && <button className="nx-btn2 light" style={{ flex: 1, minHeight: 40 }} onClick={() => fill(adv.main!.kg)}>{adv.main.label}</button>}
                        {adv.alt && <button className="nx-btn2" style={{ flex: 1, minHeight: 40 }} onClick={() => fill(adv.alt!.kg)}>{adv.alt.label}</button>}
                      </div>
                    </div>
                  </details>
                )
              })()}

              <div className="nx-card" style={{ marginTop: 12, padding: '12px 14px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="nx-lbl">Última vez{lst ? ` · ${fullDate(lst.date)}` : ''}</span>
                </div>
                {lst ? (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 9 }}>
                    {lst.sets.map((s) => {
                      const ds = lastDrops(s), ms = lastMinis(s), li = lastInt(s)
                      return (
                        <span key={s.id} style={{ fontSize: 12, fontWeight: 600, background: colors.surface1, border: '1px solid rgba(var(--line-rgb),0.07)', padding: '5px 9px', borderRadius: 8 }}>
                          {s.duration_s && !s.reps ? `${s.weight ?? '—'}×${s.duration_s}s` : serieTxt(perfil, s.weight, s.reps ?? '—')}
                          {li && <span style={{ color: mut(0.5), fontWeight: 600 }}> · {li}</span>}
                          {ds.length > 0 && <span style={{ color: '#f5a623', fontWeight: 600 }}> + drop {ds.join(', ')}</span>}
                          {ms.length > 0 && <span style={{ color: '#f5a623', fontWeight: 600 }}> + {ms.join('·')}</span>}
                        </span>
                      )
                    })}
                  </div>
                ) : (
                  <div style={{ fontSize: 12, color: mut(0.4), marginTop: 8 }}>Primera vez con este ejercicio. Hoy marcas la referencia.</div>
                )}
                {lst?.note && (
                  <div style={{ display: 'flex', gap: 7, marginTop: 9, alignItems: 'flex-start' }}>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={mut(0.55)} strokeWidth="2.2" style={{ flex: 'none', marginTop: 2 }}><path d="M4 20h4L19 9l-4-4L4 16z" /></svg>
                    <div style={{ fontSize: 12, lineHeight: 1.4, color: mut(0.7) }}>Tu nota: <span style={{ fontStyle: 'italic' }}>“{lst.note}”</span></div>
                  </div>
                )}
                {target && (target.target_weight != null || target.reps != null || target.reps_min != null) && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, fontSize: 12 }}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={colors.accent} strokeWidth="2.2" style={{ flex: 'none' }}><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="4.5" /></svg>
                    <span style={{ color: mut(0.55), flex: 'none' }}>Objetivo hoy:</span>
                    <span style={{ fontWeight: 700 }}>{target.target_weight != null ? `${target.target_weight} kg × ` : ''}{repsLabel(it)}{target.rir != null ? ` · RIR ${target.rir}` : target.rpe != null ? ` · RPE ${target.rpe}` : ''}</span>
                  </div>
                )}
              </div>

              {/* series */}
              <div style={{ marginTop: 14 }}>
                <div className="nx-lbl" style={{ padding: '0 2px 8px', borderBottom: '1px solid var(--nx-line)', marginBottom: 6 }}>
                  <span style={{ color: colors.text, fontSize: 14, letterSpacing: 0, textTransform: 'none' }}>Series <span className="nx-sub">{list.filter((r) => r.done).length}/{list.length}</span></span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '26px 56px 1fr 1fr 1fr 38px', gap: 6, padding: '0 6px 6px 8px', fontSize: 9.5, fontWeight: 700, letterSpacing: 0.6, color: mut(0.38) }}>
                  <span style={{ textAlign: 'center' }}>#</span><span>ANTERIOR</span><span style={{ textAlign: 'center' }}>{columnaKg(perfil)}</span><span style={{ textAlign: 'center' }}>{target?.kind === 'time' || target?.kind === 'iso' ? 'SEG' : perfil.unilateral ? 'REPS/LADO' : 'REPS'}</span><span style={{ textAlign: 'center' }}>{mode}</span><span />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {list.map((r, idx) => {
                    const prev = lst?.sets[idx]
                    const isTime = r.kind === 'time' || r.kind === 'iso'
                    // Se compara con la carga real (en peso corporal, su peso ± lastre/asistencia).
                    const bw = pesoHoy
                    const val = (kg: number, reps: number) => e1rm(cargaEfectiva(perfil, kg, bw), reps)
                    const prevVal = prev && Number(prev.reps) > 0 && (perfil.tipo !== 'externa' || Number(prev.weight) > 0) ? val(Number(prev.weight ?? 0), Number(prev.reps)) : null
                    const curVal = r.reps && (perfil.tipo !== 'externa' || Number(r.kg) > 0) ? val(Number(String(r.kg || '0').replace(',', '.')), Number(r.reps)) : null
                    const isRec = record?.itemId === it.id && record.idx === idx
                    const cmp = isRec ? '🏆 récord' : prevVal != null && curVal != null && r.done ? (curVal > prevVal + 0.01 ? '▲ mejor' : curVal < prevVal - 0.01 ? '▼ menos' : '= igual') : ''
                    return (
                      <div key={idx} style={{ borderRadius: 12, background: r.done ? 'color-mix(in srgb, var(--green) 7%, transparent)' : 'transparent', borderLeft: r.kind === 'approach' ? `3px solid ${mut(0.2)}` : '3px solid transparent', borderBottom: '1px solid var(--nx-line)' }}>
                        <div style={{ display: 'grid', gridTemplateColumns: '26px 56px 1fr 1fr 1fr 38px', gap: 6, alignItems: 'center', padding: 6 }}>
                          <span style={{ fontSize: r.kind === 'approach' ? 10 : 13, fontWeight: 800, textAlign: 'center', color: r.kind === 'approach' ? mut(0.4) : r.done ? colors.green : mut(0.6) }}>{r.kind === 'approach' ? 'AP' : r.kind === 'amrap' ? 'AM' : idx + 1 - it.sets.filter((s, j) => j < idx && s.kind === 'approach').length}</span>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 11.5, fontWeight: 600, color: mut(0.5), whiteSpace: 'nowrap' }}>{prev ? (prev.duration_s && !prev.reps ? `${prev.weight ?? '—'}×${prev.duration_s}s` : serieTxt(perfil, prev.weight, prev.reps ?? '—')) : '—'}</div>
                            {lastInt(prev) && <div style={{ fontSize: 9.5, fontWeight: 600, color: mut(0.42), whiteSpace: 'nowrap', marginTop: 1 }}>{lastInt(prev)}</div>}
                            {cmp && <div className={cmp.startsWith('🏆') ? 'rec-pop' : undefined} style={{ fontSize: 9.5, fontWeight: 800, color: cmp.startsWith('🏆') ? 'var(--gold)' : cmp.startsWith('▲') ? colors.green : cmp.startsWith('▼') ? '#f5a99f' : mut(0.45), marginTop: 1 }}>{cmp}</div>}
                          </div>
                          <input value={r.kg} onChange={(e) => update(it.id, idx, { kg: e.target.value })} onBlur={() => blur(it, idx)} inputMode="decimal" placeholder={perfil.tipo === 'externa' ? 'kg' : '0'} aria-label={perfil.tipo === 'corporal' ? 'Lastre (kg)' : perfil.tipo === 'asistida' ? 'Asistencia (kg)' : 'Kg'} style={inputStyle(r.done)} />
                          <input value={isTime ? r.secs : r.reps} onChange={(e) => update(it.id, idx, isTime ? { secs: e.target.value } : { reps: e.target.value })} onBlur={() => blur(it, idx)} inputMode="numeric" placeholder={isTime ? 's' : r.kind === 'amrap' ? 'máx' : 'reps'} style={inputStyle(r.done)} />
                          <input value={r.int} onChange={(e) => update(it.id, idx, { int: e.target.value })} onBlur={() => blur(it, idx)} inputMode="decimal" placeholder={mode} style={inputStyle(r.done)} />
                          <button onClick={() => toggle(it, idx)} className="tap" aria-label={r.done ? 'Serie hecha (tocar para desmarcar)' : 'Marcar serie hecha'} style={{ width: 38, height: 38, borderRadius: 12, border: `1.5px solid ${r.done ? colors.green : 'rgba(var(--line-rgb),0.15)'}`, background: r.done ? colors.green : 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}>
                            {r.done && <svg key={String(r.done)} className="anim-pop" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#062" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}
                          </button>
                        </div>
                        {/* lo que hizo la última vez en las sub-series de esta serie */}
                        {(lastDrops(prev).length > 0 || lastMinis(prev).length > 0) && (
                          <div style={{ padding: '0 8px 6px 40px', fontSize: 11, color: mut(0.5) }}>
                            Anterior: {lastDrops(prev).length > 0 && <span style={{ color: '#f5a623', fontWeight: 600 }}>drops {lastDrops(prev).join(' · ')}</span>}
                            {lastDrops(prev).length > 0 && lastMinis(prev).length > 0 && ' · '}
                            {lastMinis(prev).length > 0 && <span style={{ color: '#f5a623', fontWeight: 600 }}>{(() => { const k = tdaiOfSet(it.sets[idx]?.detail ?? prev?.detail); return k ? TDAI_INFO[k].tag.toLowerCase() : 'mini-series' })()} {lastMinis(prev).join(' · ')}</span>}
                          </div>
                        )}
                        {/* sub-series de la técnica */}
                        {r.drops.length > 0 && (
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', padding: '0 6px 8px 40px', alignItems: 'center' }}>
                            <span style={{ fontSize: 10, fontWeight: 700, color: '#f5a623' }}>DROPS</span>
                            {r.drops.map((d, di) => (
                              <span key={di} style={{ display: 'flex', gap: 3, alignItems: 'center' }}>
                                <input value={d.kg} onChange={(e) => update(it.id, idx, { drops: r.drops.map((x, j) => (j === di ? { ...x, kg: e.target.value } : x)) })} onBlur={() => blur(it, idx)} inputMode="decimal" placeholder="kg" style={{ ...inputStyle(r.done), width: 52, padding: '6px 2px', fontSize: 12 }} />
                                <span style={{ fontSize: 11, color: mut(0.4) }}>×</span>
                                <input value={d.reps} onChange={(e) => update(it.id, idx, { drops: r.drops.map((x, j) => (j === di ? { ...x, reps: e.target.value } : x)) })} onBlur={() => blur(it, idx)} inputMode="numeric" placeholder="reps" style={{ ...inputStyle(r.done), width: 48, padding: '6px 2px', fontSize: 12 }} />
                              </span>
                            ))}
                            <button onClick={() => update(it.id, idx, { drops: [...r.drops, { kg: '', reps: '' }] })} style={{ background: 'none', border: '1px dashed rgba(var(--line-rgb),0.2)', color: mut(0.5), borderRadius: 7, padding: '4px 8px', fontFamily: 'inherit', fontSize: 11, cursor: 'pointer' }}>+</button>
                            {canRemoveSub(it, idx, 'drops') && <button onClick={() => removeSub(it, idx, 'drops')} title="Quitar la última" style={{ background: 'none', border: '1px dashed rgba(var(--line-rgb),0.2)', color: mut(0.5), borderRadius: 7, padding: '4px 9px', fontFamily: 'inherit', fontSize: 11, cursor: 'pointer' }}>−</button>}
                          </div>
                        )}
                        {r.minis.length > 0 && (
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', padding: '0 6px 8px 40px', alignItems: 'center' }}>
                            <span style={{ fontSize: 10, fontWeight: 700, color: '#f5a623' }}>{(() => { const k = tdaiOfSet(it.sets[idx]?.detail); return k ? TDAI_INFO[k].tag : it.technique === 'cluster' ? 'BLOQUES' : 'MINI-SERIES' })()}</span>
                            {r.minis.map((m, mi) => (
                              <input key={mi} value={m} onChange={(e) => update(it.id, idx, { minis: r.minis.map((x, j) => (j === mi ? e.target.value : x)) })} onBlur={() => blur(it, idx)} inputMode="numeric" placeholder="reps" style={{ ...inputStyle(r.done), width: 48, padding: '6px 2px', fontSize: 12 }} />
                            ))}
                            <button onClick={() => update(it.id, idx, { minis: [...r.minis, ''] })} style={{ background: 'none', border: '1px dashed rgba(var(--line-rgb),0.2)', color: mut(0.5), borderRadius: 7, padding: '4px 8px', fontFamily: 'inherit', fontSize: 11, cursor: 'pointer' }}>+</button>
                            {canRemoveSub(it, idx, 'minis') && <button onClick={() => removeSub(it, idx, 'minis')} title="Quitar la última" style={{ background: 'none', border: '1px dashed rgba(var(--line-rgb),0.2)', color: mut(0.5), borderRadius: 7, padding: '4px 9px', fontFamily: 'inherit', fontSize: 11, cursor: 'pointer' }}>−</button>}
                          </div>
                        )}
                        {it.sets[idx]?.notes && (
                          <div style={{ display: 'flex', gap: 7, padding: '0 8px 9px 40px', alignItems: 'flex-start' }}>
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={colors.accent} strokeWidth="2.4" style={{ flex: 'none', marginTop: 2 }}><circle cx="12" cy="12" r="10" /><path d="M12 16v-4M12 8h.01" /></svg>
                            <div style={{ fontSize: 11.5, lineHeight: 1.4, color: mut(0.7) }}>{it.sets[idx].notes}</div>
                          </div>
                        )}
                        {!r.setId && (
                          <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '0 6px 6px' }}>
                            <button onClick={() => { if (!r.done || window.confirm('¿Quitar esta serie? Se borrará lo que has apuntado en ella.')) removeSet(it, idx) }} style={{ background: 'none', border: 'none', color: '#f5a99f', fontFamily: 'inherit', fontSize: 11.5, fontWeight: 600, cursor: 'pointer', padding: '2px 4px' }}>✕ Quitar serie</button>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
                <div style={{ display: 'flex', gap: 6, margin: '8px 6px 0' }}>
                  <button onClick={() => addSet(it)} style={{ flex: 1, minHeight: 46, background: 'none', border: '1px dashed var(--nx-line-2)', borderRadius: 14, padding: 10, color: 'var(--nx-mute)', fontFamily: 'inherit', fontSize: 13.5, fontWeight: 700, cursor: 'pointer' }}>+ Añadir serie</button>
                  {!hasDrops && it.technique === 'dropset' && <button onClick={() => { const l = list.length - 1; if (l >= 0) update(it.id, l, { drops: [{ kg: '', reps: '' }] }) }} style={{ background: 'none', border: '1px dashed rgba(245,166,35,0.4)', borderRadius: 11, padding: '10px 12px', color: '#f5a623', fontFamily: 'inherit', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>+ Drop</button>}
                  {!hasMinis && ['myoreps', 'rest_pause', 'cluster'].includes(it.technique) && <button onClick={() => { const l = list.length - 1; if (l >= 0) update(it.id, l, { minis: [''] }) }} style={{ background: 'none', border: '1px dashed rgba(245,166,35,0.4)', borderRadius: 11, padding: '10px 12px', color: '#f5a623', fontFamily: 'inherit', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>+ Mini</button>}
                </div>
              </div>

              <div className="nx-lbl" style={{ margin: '18px 2px 8px' }}>Notas del ejercicio</div>
              <textarea
                value={notes.get(it.id) ?? ''}
                onChange={(e) => setNotes((m) => new Map(m).set(it.id, e.target.value))}
                onBlur={() => { const l = list.findIndex((r) => r.logId || r.done); if (l >= 0) persist(it, l, list[l]) }}
                placeholder="Sensaciones, molestias, ajustes de máquina…"
                style={{ width: '100%', minHeight: 64, resize: 'none', background: colors.surface1, border: '1px solid var(--nx-line-2)', borderRadius: 14, padding: '12px 14px', color: colors.text, fontFamily: 'inherit', fontSize: 13, lineHeight: 1.45, outline: 'none', display: 'block' }}
              />
            </div>
          )
        })}
      </div>

      {/* navegación fija abajo: siempre visible */}
      <div style={{ position: 'sticky', bottom: 0, zIndex: 20, margin: '16px -18px 0', padding: '8px 18px calc(6px + env(safe-area-inset-bottom))', background: 'color-mix(in srgb, var(--bg) 92%, transparent)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)', borderTop: '1px solid var(--nx-line)' }}>
        <div style={{ display: 'flex', justifyContent: 'center', gap: 5, marginBottom: 8 }}>
          {blocks.map((_, i) => <span key={i} onClick={() => setBi(() => i)} style={{ width: i === safeBi ? 18 : 6, height: 6, borderRadius: 999, background: i === safeBi ? 'var(--rk)' : mut(0.2), cursor: 'pointer', transition: 'width .2s' }} />)}
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="nx-btn2" aria-label="Ejercicio anterior" onClick={() => { setBi((b) => Math.max(0, b - 1)); scrollAppToTop(true) }} disabled={safeBi === 0} style={{ width: 56, flex: 'none', minHeight: 52, opacity: safeBi === 0 ? 0.35 : 1, cursor: safeBi === 0 ? 'default' : 'pointer' }}>‹</button>
          {safeBi < blocks.length - 1 ? (
            <button onClick={() => { setBi((b) => b + 1); scrollAppToTop(true) }} className="nx-btn tap" style={{ flex: 1 }}>Siguiente ejercicio ›</button>
          ) : (
            <button onClick={() => finishClick()} disabled={finishing} className="tap" style={{ flex: 1, minHeight: 52, background: colors.green, border: 'none', borderRadius: 16, padding: 12, color: '#062', fontFamily: 'inherit', fontSize: 15, fontWeight: 800, cursor: finishing ? 'default' : 'pointer', opacity: finishing ? 0.7 : 1 }}>{finishing ? 'Guardando…' : 'Terminar entreno ✓'}</button>
          )}
        </div>
      </div>

      {finishErr && (
        <div style={{ position: 'sticky', bottom: 96, zIndex: 21, margin: '8px 0 0', fontSize: 12, color: '#fbbf24', background: 'rgba(40,28,6,0.97)', border: '1px solid rgba(245,158,11,0.45)', borderRadius: 11, padding: '10px 12px', lineHeight: 1.45 }}>{finishErr}</div>
      )}
      {exitDialog}
      {coach && (() => {
        const it = block.items.find((x) => x.id === coach.itemId) ?? day.items.find((x) => x.id === coach.itemId)
        if (!it) return null
        const list = rows.get(it.id) ?? []
        const adv = adviceFor(it, last.get(it.id), list, mode)
        if (!adv) return null
        const fill = (kg: number) => { list.forEach((r, j) => { if (!r.done && r.kind !== 'approach') update(it.id, j, { kg: String(kg) }) }); setCoach(null) }
        return <ZeusCoach key={coach.key} adv={adv} record={!!coach.rec} name={it.exercise?.name ?? it.raw_name} rango={rangoLocal(clientId)} onFill={fill} onClose={() => setCoach(null)} />
      })()}
      {rest && <RestTimer skin={uiLocal(clientId)} total={rest.total} left={rest.left} onSkip={() => setRest(null)} onAdd={() => setRest((r) => (r ? { ...r, left: r.left + 15, total: r.total + 15, end: r.end + 15000 } : r))} onReduce={() => setRest((r) => (r ? { ...r, left: Math.max(0, r.left - 15), end: r.end - 15000 } : r))} />}
    </div>
  )
}

/** Zeus abajo, después de cada serie: qué hacer en la siguiente y por qué. */
function ZeusCoach({ adv, name, rango, record, onFill, onClose }: { adv: CargaConsejo; name: string; rango: ZeusRango; record?: boolean; onFill: (kg: number) => void; onClose: () => void }) {
  const [why, setWhy] = useState(false)
  const tone = adv.dir === 'up' ? colors.green : adv.dir === 'down' ? colors.amber : 'var(--rk-soft)'
  return (
    <div role="status" aria-live="polite" className="zc-in" style={{ position: 'fixed', left: 0, right: 0, bottom: 'calc(118px + env(safe-area-inset-bottom))', zIndex: 118, display: 'flex', justifyContent: 'center', padding: '0 86px 0 10px', pointerEvents: 'none' }}>
      <div style={{ pointerEvents: 'auto', width: '100%', maxWidth: 400, display: 'flex', alignItems: 'flex-end', gap: 2 }}>
        <div className="zeus-pop" style={{ flex: 'none', marginBottom: -4 }}><Zeus rango={rango} expresion={adv.dir === 'up' ? 'motivado' : adv.dir === 'down' ? 'serio' : 'guino'} pose={adv.dir === 'up' ? 'rayo' : 'reposo'} size={54} /></div>
        <div style={{ flex: 1, minWidth: 0, background: 'color-mix(in srgb, var(--surface1) 94%, transparent)', backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)', border: `1px solid color-mix(in srgb, ${tone} 45%, var(--nx-line))`, borderRadius: '18px 18px 18px 6px', padding: '10px 12px', boxShadow: '0 14px 34px rgba(0,0,0,.55)' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              {record && <div className="rec-pop" style={{ fontSize: 12.5, fontWeight: 900, color: 'var(--gold)', marginBottom: 2 }}>🏆 ¡Nuevo récord en {name}!</div>}
              <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '.12em', color: tone, textTransform: 'uppercase', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Zeus · {adv.fase === 'proxima' ? `${name} terminado` : 'siguiente serie'}</div>
              <div style={{ fontSize: 14, fontWeight: 800, lineHeight: 1.25, marginTop: 2 }}>{adv.title}</div>
            </div>
            <button onClick={onClose} aria-label="Cerrar consejo" style={{ flex: 'none', width: 28, height: 28, borderRadius: '50%', border: '1px solid var(--nx-line-2)', background: 'none', color: 'var(--nx-mute)', fontSize: 14, cursor: 'pointer', padding: 0 }}>×</button>
          </div>
          {why && <p style={{ margin: '8px 0 0', fontSize: 12.5, lineHeight: 1.45, color: 'rgba(var(--text-rgb),.8)' }}>{adv.text}</p>}
          <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
            <button className="nx-chip" aria-pressed={why} onClick={() => setWhy((v) => !v)} style={{ height: 30, fontSize: 11.5 }}>¿Por qué?</button>
            {adv.main && <button className="nx-chip" onClick={() => onFill(adv.main!.kg)} style={{ height: 30, fontSize: 11.5, background: 'var(--text)', color: 'var(--bg)', borderColor: 'var(--text)' }}>{adv.main.label}</button>}
            {adv.alt && <button className="nx-chip" onClick={() => onFill(adv.alt!.kg)} style={{ height: 30, fontSize: 11.5 }}>{adv.alt.label}</button>}
          </div>
        </div>
      </div>
    </div>
  )
}

/** Cronómetro de la sesión (desde que empezó). */
function Elapsed({ id }: { id: string }) {
  const [, tick] = useState(0)
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t) }, [])
  const s = Math.floor((activeMs(id) ?? 0) / 1000)
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60
  const txt = h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`
  return <div className="nx-num" style={{ fontSize: 19, fontWeight: 800 }} aria-label="Tiempo de entreno">{txt}</div>
}


/** Datos para el consejo de carga de Zeus (la regla está en lib/cargaZeus.ts). */
function adviceFor(it: FullItem, lst: { date: string; sets: SetLog[] } | null | undefined, rows: SetRow[], mode: IntMode): CargaConsejo | null {
  const tipo = perfilEjercicio(it.exercise, it.notes).tipo
  const okW = (w: number) => (tipo === 'externa' ? w > 0 : w >= 0)
  const work = it.sets.filter((x) => x.counts_for_progress)
  const t = work[0] ?? it.sets[0]
  if (!t || t.kind === 'time' || t.kind === 'iso' || t.kind === 'amrap') return null
  const toRir = (rir: number | null | undefined, rpe: number | null | undefined) => (rir != null ? rir : rpe != null ? Math.max(0, 10 - rpe) : null)
  const plan = { lo: t.reps_min ?? t.reps, hi: t.reps_max ?? t.reps, rir: toRir(t.rir, t.rpe) }
  const prev = (lst?.sets ?? []).filter((x) => x.kind !== 'approach' && okW(Number(x.weight ?? 0)) && Number(x.reps) > 0)
    .sort((p, q) => p.position - q.position).map((x) => ({ w: Number(x.weight ?? 0), r: Number(x.reps), rir: toRir(x.rir, x.rpe) }))
  const num = (v: string) => Number(String(v || '0').replace(',', '.'))
  const hoy = rows.filter((r) => r.done && r.kind !== 'approach' && okW(num(r.kg)) && num(r.reps) > 0)
    .map((r) => { const i = r.int === '' ? null : num(r.int); return { w: num(r.kg), r: num(r.reps), rir: i == null || Number.isNaN(i) ? null : mode === 'RIR' ? i : Math.max(0, 10 - i) } })
  if (!prev.length && !hoy.length) return null
  const quedan = rows.filter((r) => !r.done && r.kind !== 'approach').length
  return consejoCarga(plan, prev, hoy, lst ? fullDate(lst.date) : null, quedan, tipo)
}


// ============================================================
//  DONE
// ============================================================
function DoneScreen({ clientId, day, workout, celebrate, weekN, onClose, onReopen }: { clientId: string; day: FullDay; workout: WorkoutLog; celebrate: boolean; weekN: number | null; onClose: () => void; onReopen: () => void }) {
  const [logs, setLogs] = useState<SetLog[]>([])
  const [prs, setPrs] = useState<{ name: string; val: string; delta: string }[]>([])
  const [carga, setCarga] = useState<Awaited<ReturnType<typeof contextoCarga>> | null>(null)
  const [rpe, setRpe] = useState<number | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  // Celebración: se muestra en cuanto llegan los datos (o como mucho a los 1,5 s).
  const [prevVol, setPrevVol] = useState<{ date: string; volume: number } | null>(null)
  const [statsReady, setStatsReady] = useState(false)
  const [showCeleb, setShowCeleb] = useState(false)
  const [celebDone, setCelebDone] = useState(!celebrate)
  useEffect(() => {
    if (!celebrate) return
    const t = window.setTimeout(() => setShowCeleb(true), 1500)
    return () => clearTimeout(t)
  }, [celebrate])
  useEffect(() => { if (celebrate && statsReady) setShowCeleb(true) }, [celebrate, statsReady])

  useEffect(() => {
    (async () => {
      const [ls, pv] = await Promise.all([
        listSetLogs(workout.id).catch(() => [] as SetLog[]),
        previousSessionVolume(clientId, day.id, workout.id).catch(() => null),
      ])
      setLogs(ls)
      setPrevVol(pv)
      const exIds = Array.from(new Set(ls.map((l) => l.exercise_id).filter(Boolean))) as string[]
      const [prev, cx] = await Promise.all([previousBests(clientId, exIds, workout.id), contextoCarga(clientId, exIds)])
      setCarga(() => cx)
      const found: { name: string; val: string; delta: string }[] = []
      for (const exId of exIds) {
        const mine = ls.filter((l) => l.exercise_id === exId && l.done && l.counts_for_progress)
        // Carga real (en peso corporal: su peso ± lastre/asistencia).
        const w = (l: SetLog) => cx.carga(exId, Number(l.weight ?? 0), workout.log_date)
        const best = Math.max(0, ...mine.map((l) => e1rm(w(l), Number(l.reps ?? 0))))
        const topW = Math.max(0, ...mine.map(w))
        const p = prev.get(exId)
        const name = day.items.find((i) => i.exercise_id === exId)?.exercise?.name ?? 'Ejercicio'
        if (p && best > p.e1rm && p.e1rm > 0) found.push({ name, val: `1RM est. ${best} kg`, delta: `+${Math.round((best - p.e1rm) * 10) / 10} kg` })
        else if (p && topW > p.weight && p.weight > 0) found.push({ name, val: `Peso máximo ${topW} kg`, delta: `+${Math.round((topW - p.weight) * 10) / 10} kg` })
      }
      setPrs(found)
      setStatsReady(true)
    })().catch(() => setStatsReady(true))
  }, [workout.id, clientId, day])

  const done = logs.filter((l) => l.done)
  // Volumen con la carga real; en unilaterales cuentan los dos lados.
  const volume = done.reduce((s, l) => { const id = l.exercise_id ?? ''; const kg = carga ? carga.carga(id, Number(l.weight ?? 0), workout.log_date) : Number(l.weight ?? 0); return s + kg * Number(l.reps ?? 0) * (carga?.perfil(id).unilateral ? 2 : 1) }, 0)
  // Duración = tiempo con la sesión abierta (no cuenta si saliste y volviste otro día).
  const dur = activeMs(workout.id) ?? ((workoutMinutes({ ...workout, finished_at: workout.finished_at ?? new Date().toISOString() }) ?? 0) * 60000)
  const celebData = (() => {
    const s = Math.max(0, Math.round(dur / 1000))
    const hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60
    const duration = hh > 0 ? `${hh}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${mm}:${String(ss).padStart(2, '0')}`
    const planned = day.items.reduce((n, it) => n + it.sets.length, 0)
    const MES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC']
    const lastDate = prevVol ? `${prevVol.date.slice(8, 10)} ${MES[Number(prevVol.date.slice(5, 7)) - 1]}` : null
    return {
      duration, volume, setsDone: done.length, setsTotal: Math.max(planned, logs.length, done.length),
      volDelta: prevVol && prevVol.volume > 0 ? ((volume - prevVol.volume) / prevVol.volume) * 100 : null,
      lastDate, prs: prs.length,
      subtitle: [day.name, weekN ? `Semana ${weekN}` : null].filter(Boolean).join(' · '),
    }
  })()

  const save = async () => {
    setBusy(true)
    try {
      // El entreno ya está terminado y contado; aquí sólo se añaden nota y esfuerzo.
      if (note.trim() || rpe != null) await saveWorkoutNotes(workout.id, note.trim() || null, rpe)
      setSaved(true)
      setTimeout(onClose, 900)
    } finally {
      setBusy(false)
    }
  }

  return (
    // Hueco de la barra de estado del móvil: en el resumen no hay cabecera que lo deje.
    <div className="anim-fade" style={{ position: 'relative', paddingTop: 'env(safe-area-inset-top)' }}>
      {showCeleb && !celebDone && <Celebration data={celebData} onClose={() => { setCelebDone(true); scrollAppToTop() }} />}
      {prs.length > 0 && !celebrate && <Confetti />}
      <div className="nx-in" style={{ display: 'flex', flexDirection: 'column', gap: 18, paddingTop: 18 }}>
        <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
          <div className={prs.length ? 'anim-pr' : ''} style={{ width: 68, height: 68, borderRadius: '50%', background: 'var(--rk)', color: 'var(--rk-ink)', display: 'grid', placeItems: 'center', boxShadow: '0 0 0 8px color-mix(in srgb,var(--rk) 18%,transparent),0 12px 30px var(--rk-glow)', animation: 'spring-pop .6s var(--nx-ease) both' }}>
            <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
          </div>
          <h1 className="nx-h1 t-h" style={{ marginTop: 6 }}>Entreno completado</h1>
          <div className="nx-sub">{[day.name, weekN ? `Semana ${weekN}` : null, fullDate(workout.log_date)].filter(Boolean).join(' · ')}</div>
        </div>
        <div className="nx-card" style={{ padding: 0, display: 'grid', gridTemplateColumns: 'repeat(3,minmax(0,1fr))' }}>
          {[[`${done.length}/${celebData.setsTotal}`, 'series hechas'], [volume >= 1000 ? Math.round(volume).toLocaleString('es-ES') : `${Math.round(volume)}`, 'kg de volumen'], [dur ? celebData.duration : '—', 'duración']].map(([v, l], i) => (
            <div key={l} style={{ padding: '14px 6px', textAlign: 'center', borderRight: i < 2 ? '1px solid var(--nx-line)' : undefined }}>
              <b className="nx-num" style={{ fontSize: 20 }}>{v}</b>
              <div className="nx-sub" style={{ fontSize: 11 }}>{l}</div>
            </div>
          ))}
        </div>
        {celebData.volDelta != null && (
          <div className="nx-row" style={{ borderTop: '1px solid var(--nx-line)', minHeight: 50, cursor: 'default' }}>
            <span className="t"><b style={{ fontSize: 13.5 }}>vs. última vez{prevVol ? ` (${fullDate(prevVol.date)})` : ''}</b><span>Volumen de la sesión</span></span>
            <b style={{ fontSize: 17, color: celebData.volDelta >= 0 ? colors.green : '#f5a99f' }}>{celebData.volDelta >= 0 ? '+' : '−'}{Math.abs(Math.round(celebData.volDelta * 10) / 10).toString().replace('.', ',')} %</b>
          </div>
        )}
        <div className="nx-zeusrow">
          <div className="nx-zc"><Zeus rango={rangoLocal(clientId)} expresion={prs.length ? 'feliz' : 'motivado'} size={46} /></div>
          <div>
            <div className="k">Zeus</div>
            <p>{prs.length ? `${prs[0].name}: ${prs[0].val.toLowerCase()}. Eso es un récord. ${prs.length > 1 ? `Y ${prs.length - 1} más hoy.` : 'La semana que viene, a por más.'}` : celebData.volDelta != null && celebData.volDelta > 0 ? 'Más volumen que la última vez. Así se progresa.' : 'Sesión hecha. Lo importante es sumar semana a semana.'}</p>
          </div>
        </div>
        <section>
          <div className="nx-lbl" style={{ marginBottom: 2 }}>Récords de hoy</div>
          {prs.length > 0 ? (
            <div className="nx-list">
              {prs.map((p) => (
                <div key={p.name} className="nx-row" style={{ cursor: 'default' }}>
                  <span className="nx-tile" style={{ background: 'color-mix(in srgb,var(--gold) 16%,transparent)', color: 'var(--gold)' }}>★</span>
                  <span className="t"><b>{p.name}</b><span>{p.val}</span></span>
                  <b className="nx-green">{p.delta.replace('.', ',')}</b>
                </div>
              ))}
            </div>
          ) : <div className="nx-sub" style={{ padding: '12px 0' }}>Sin récords hoy. Sube carga en las series que completes con margen.</div>}
        </section>
        <section>
          <div className="nx-lbl" style={{ marginBottom: 10 }}>Esfuerzo de la sesión (RPE)</div>
          <div className="nx-pills" style={{ gridTemplateColumns: 'repeat(10,minmax(0,1fr))', gap: 4 }}>
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
              <button key={n} aria-pressed={rpe === n} onClick={() => setRpe(n)}>{n}</button>
            ))}
          </div>
        </section>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Mensaje para tu entrenador (opcional)" style={{ width: '100%', minHeight: 60, resize: 'none', background: colors.surface1, border: '1px solid var(--nx-line-2)', borderRadius: 14, padding: '12px 14px', color: colors.text, fontFamily: 'inherit', fontSize: 13, lineHeight: 1.45, outline: 'none', display: 'block' }} />
        <div>
          <button onClick={save} disabled={busy || saved} className="nx-btn tap" style={{ opacity: busy ? 0.6 : 1, ...(saved ? { background: colors.green, color: '#062' } : {}) }}>
            {saved ? '✓ Guardado' : note.trim() || rpe != null ? 'Guardar nota y cerrar' : 'Cerrar'}
          </button>
          <button onClick={onReopen} disabled={busy} className="nx-btn2" style={{ border: 0, color: 'var(--nx-mute)', fontWeight: 600, fontSize: 12.5, width: '100%', marginTop: 6 }}>¿La terminaste sin querer? <u style={{ marginLeft: 4 }}>Volver al entreno</u></button>
        </div>
      </div>
    </div>
  )
}


function Confetti() {
  const pieces = useMemo(() => Array.from({ length: 22 }, (_, i) => ({ left: `${(i * 37) % 100}%`, delay: `${(i % 7) * 0.08}s`, color: [colors.accent, colors.green, '#f5a623', '#a78bfa', '#fff'][i % 5] })), [])
  return <div style={{ position: 'absolute', inset: '0 0 auto 0', height: 120, overflow: 'hidden', pointerEvents: 'none' }}>{pieces.map((p, i) => <span key={i} className="confetti" style={{ left: p.left, animationDelay: p.delay, background: p.color }} />)}</div>
}

// ============================================================
//  HISTORIAL POR EJERCICIO
// ============================================================
function ExerciseHistory({ clientId, exercise, onBack }: { clientId: string; exercise: NonNullable<FullItem['exercise']>; onBack: () => void }) {
  const [sessions, setSessions] = useState<ExerciseSession[] | null>(null)
  const [metric, setMetric] = useState<'e1rm' | 'weight' | 'volume'>('e1rm')
  useEffect(() => { exerciseHistory(clientId, exercise.id).then(setSessions).catch(() => setSessions([])) }, [clientId, exercise.id])

  const asc = [...(sessions ?? [])].sort((a, b) => a.date.localeCompare(b.date))
  const pick = (s: ExerciseSession) => (metric === 'e1rm' ? s.bestE1rm : metric === 'weight' ? s.topWeight : s.volume)
  const points = asc.map((s) => ({ date: s.date, value: Math.round(pick(s) * 10) / 10 }))
  const cur = points[points.length - 1]?.value ?? 0
  const prev = points[points.length - 2]?.value ?? cur
  const best = Math.max(0, ...points.map((p) => p.value))
  const unit = metric === 'volume' ? 'kg' : 'kg'
  const labelOf = { e1rm: '1RM estimado', weight: 'Peso máximo', volume: 'Volumen' }[metric]
  // Serie a serie con la sesión anterior (aunque el 1RM sea el mismo).
  const work = (x: ExerciseSession) => x.sets.filter((z) => z.done && z.counts_for_progress && Number(z.weight) > 0 && Number(z.reps) > 0).sort((p, q) => p.position - q.position).map((z) => ({ w: Number(z.weight), r: Number(z.reps) }))
  const trend = asc.length > 1 ? compareSessions(work(asc[asc.length - 2]), work(asc[asc.length - 1])) : null

  return (
    <div className="anim-fade">
      <div style={{ position: 'sticky', top: 0, zIndex: 20, margin: '0 -18px 4px', padding: 'max(10px, env(safe-area-inset-top)) 18px 8px', background: 'color-mix(in srgb, var(--bg) 90%, transparent)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)', borderBottom: '1px solid var(--nx-line)' }}>
        <button onClick={onBack} style={{ display: 'flex', alignItems: 'center', gap: 5, background: colors.surface2, border: '1px solid rgba(var(--line-rgb),0.1)', color: colors.text, fontFamily: 'inherit', fontSize: 12.5, fontWeight: 600, cursor: 'pointer', padding: '7px 13px', borderRadius: 999 }}>‹ Volver al entreno</button>
      </div>
      <div style={{ fontSize: 21, fontWeight: 800, lineHeight: 1.2 }}>{exercise.name}</div>
      <div style={{ fontSize: 11.5, color: mut(0.45), marginTop: 3, textTransform: 'capitalize' }}>{exercise.muscle_group ?? ''}</div>
      <div style={{ marginTop: 12 }}><ExerciseMedia exercise={exercise} height={150} /></div>
      <div style={{ display: 'flex', gap: 6, marginTop: 14 }}>
        {(['e1rm', 'weight', 'volume'] as const).map((k) => (
          <button key={k} onClick={() => setMetric(k)} style={{ flex: 1, background: metric === k ? colors.accent : colors.surface1, color: metric === k ? '#fff' : mut(0.6), border: `1px solid ${metric === k ? colors.accent : 'rgba(var(--line-rgb),0.08)'}`, borderRadius: 999, padding: '8px 0', fontFamily: 'inherit', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}>{{ e1rm: '1RM est.', weight: 'Peso máx.', volume: 'Volumen' }[k]}</button>
        ))}
      </div>
      <div style={{ ...card, borderRadius: 18, padding: 16, marginTop: 12 }}>
        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between' }}>
          <div><div style={{ fontSize: 11.5, color: mut(0.5) }}>{labelOf}</div><div style={{ fontSize: 28, fontWeight: 800, marginTop: 2 }}>{cur}<span style={{ fontSize: 13, fontWeight: 500, color: mut(0.5) }}> {unit}</span></div></div>
          {points.length > 1 && <span style={{ fontSize: 12, fontWeight: 700, color: cur >= prev ? colors.green : '#f5a99f', background: cur >= prev ? 'rgba(74,222,128,0.12)' : 'rgba(var(--accent-rgb),0.12)', padding: '4px 9px', borderRadius: 999, marginBottom: 6 }}>{cur >= prev ? '+' : ''}{Math.round((cur - prev) * 10) / 10} vs anterior</span>}
        </div>
        {trend && <div style={{ fontSize: 12, fontWeight: 700, marginTop: 2, color: trend.dir === 'up' ? colors.green : trend.dir === 'down' ? '#f5a99f' : mut(0.55) }}>Series vs la última sesión: {trend.dir === 'up' ? '▲ ' : trend.dir === 'down' ? '▼ ' : '= '}{trend.label}</div>}
        {sessions === null ? <div style={{ fontSize: 12, color: mut(0.4), padding: 20 }}>Cargando…</div> : points.length === 0 ? <div style={{ fontSize: 12, color: mut(0.4), padding: 20, textAlign: 'center' }}>Todavía no hay sesiones registradas con este ejercicio.</div> : <MetricChart points={points} unit={unit} height={180} />}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 10 }}>
        {[['Mejor marca', `${best} ${unit}`], ['Sesiones', String(points.length)], ['Primera', asc[0] ? fullDate(asc[0].date) : '—'], ['Última', asc[asc.length - 1] ? fullDate(asc[asc.length - 1].date) : '—']].map(([l, v]) => (
          <div key={l} style={{ ...card, borderRadius: 14, padding: '12px 13px' }}><div style={{ fontSize: 10.5, color: mut(0.45) }}>{l}</div><div style={{ fontSize: 16, fontWeight: 700, marginTop: 3 }}>{v}</div></div>
        ))}
      </div>
      <div style={label}>HISTORIAL</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {(sessions ?? []).map((s) => (
          <div key={s.workout_id} style={{ ...card, borderRadius: 13, padding: '12px 14px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ fontSize: 12.5, fontWeight: 700 }}>{fullDate(s.date)}</span><span style={{ fontSize: 11, color: mut(0.45) }}>1RM est. {s.bestE1rm} kg</span></div>
            <div style={{ fontSize: 12, color: mut(0.7), marginTop: 5 }}>{s.sets.map((x) => `${x.weight ?? '—'}×${x.reps ?? (x.duration_s ? `${x.duration_s}s` : '—')}`).join(' · ')}</div>
          </div>
        ))}
      </div>
    </div>
  )
}
