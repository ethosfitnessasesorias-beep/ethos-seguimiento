import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { colors, mut } from '../../theme'
import type { Profile } from '../../lib/db'
import { isoAddDays, listEvents, setEventCompleted, todayStr, weekdayOfISO, type CalEvent } from '../../lib/events'
import { GROUP_TECHNIQUES, TECHNIQUE_INFO, type Technique } from '../../lib/routineContract'
import {
  e1rm, exerciseHistory, finishWorkout, getActiveRoutine, lastSetsForDay, liftSummaries, listSetLogs,
  previousBests, previousSessionVolume, reopenWorkout, saveWorkoutNotes, sessionsBetween, startWorkout, getWorkout,
  type ExerciseSession, type SessionInfo, type FullDay, type FullItem, type FullRoutine, type LiftSummary, type SetLog, type WorkoutLog,
} from '../../lib/routines'
import { WorkoutQueue, flushOrphanQueues, newSetLogId, type SyncState } from '../../lib/workoutSync'
import { fullDate } from '../../lib/metrics'
import ExerciseMedia from '../ExerciseMedia'
import Celebration from './Celebration'
import RestTimer from './RestTimer'
import { scrollAppToTop } from '../../lib/scroll'
import YouTubePlayer from '../YouTubePlayer'
import MetricChart from '../MetricChart'
import Modal from '../Modal'
import { hasFeature } from '../../lib/features'
import Zeus, { ZeusBubble } from '../zeus/Zeus'
import { MIN_SESSION_PCT, rangoLocal, sessionComplete } from '../../lib/logros'

// ============================================================
//  ENTRENO (cliente) · home → live → done, e historial por ejercicio
// ============================================================

const DOW = ['L', 'M', 'X', 'J', 'V', 'S', 'D']
// Brasas de la intro: posiciones/retardos fijos (no aleatorios por render).
const INTRO_EMBERS: React.CSSProperties[] = Array.from({ length: 16 }, (_, i) => {
  const ang = (i / 16) * Math.PI * 2
  const dist = 120 + (i % 5) * 34
  const sz = 4 + (i % 3) * 2
  return {
    width: sz, height: sz,
    ['--dx' as string]: `${Math.round(Math.cos(ang) * dist)}px`,
    ['--dy' as string]: `${Math.round(Math.sin(ang) * dist)}px`,
    animationDelay: `${(2.5 + (i % 6) * 0.05).toFixed(2)}s`,
  } as React.CSSProperties
})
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

function fmtMin(ms: number): string {
  const m = Math.round(ms / 60000)
  return `${m} min`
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
      introTimer.current = window.setTimeout(() => { introTimer.current = null; setView('live'); setStarting(null) }, 3600)
    } catch (e) {
      setStarting(null)
      setErr(e instanceof Error ? e.message : 'No se pudo empezar el entreno.')
    }
  }

  if (routine === undefined) return <div style={{ fontSize: 12.5, color: mut(0.4), padding: 20 }}>Cargando tu rutina…</div>

  // Intro cinematográfica de arranque (cuenta atrás 3-2-1 y "¡A POR ELLO!").
  const skipIntro = () => { if (day && workout) { clearIntro(); setView('live'); setStarting(null) } }
  const startSplash = starting ? (
    <div className="ix-root" role="dialog" aria-label="Preparando el entreno">
      <div className="ix-stage">
        <div className="ix-red" />
        <div className="ix-black" />
        <div className="ix-rays" />
        <div className="ix-glow" />
        {INTRO_EMBERS.map((e, i) => <div key={i} className="ix-ember" style={e} aria-hidden="true" />)}
        <div className="ix-num" style={{ animationDelay: '0.7s' }} aria-hidden="true">3</div>
        <div className="ix-num" style={{ animationDelay: '1.3s' }} aria-hidden="true">2</div>
        <div className="ix-num" style={{ animationDelay: '1.9s' }} aria-hidden="true">1</div>
        <div className="ix-flash" aria-hidden="true" />
        <div className="ix-slash" aria-hidden="true" />
        <div className="ix-ring" style={{ animationDelay: '2.55s', width: 220, height: 220, margin: '-110px 0 0 -110px' }} aria-hidden="true" />
        <div className="ix-top">
          <img src="/assets/ethos-logo.png" alt="ETHOS GYM" style={{ height: 46, width: 'auto' }} />
        </div>
        <div className="ix-vamos">¡A POR ELLO!</div>
        <div className="ix-bottom">
          <div className="ix-day">{starting.name.toUpperCase()}</div>
          <div style={{ fontSize: 11.5, color: 'rgba(var(--text-rgb),0.6)', marginTop: 7, fontWeight: 600 }}>{starting.items.length} ejercicios · Supera tu última marca</div>
        </div>
      </div>
      <div className="ix-bar"><div /></div>
      <button type="button" className="ix-skip" onClick={skipIntro}>SALTAR</button>
    </div>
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
      />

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
          <div style={{ ...card, marginTop: 10, padding: '12px 14px' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
              <div style={{ fontSize: 10.5, letterSpacing: 1.4, fontWeight: 700, color: mut(0.45) }}>{weekOffset === 0 ? 'CUMPLIMIENTO DE ESTA SEMANA' : 'CUMPLIMIENTO DE ESA SEMANA'}</div>
              <div style={{ fontSize: 15, fontWeight: 800, color: full ? colors.green : colors.text }}>{pct} %{full ? ' ✓' : ''}</div>
            </div>
            <div role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={hechas} style={{ height: 9, borderRadius: 999, background: colors.surface2, marginTop: 9, overflow: 'hidden' }}>
              <div style={{ width: `${pct}%`, height: '100%', borderRadius: 999, background: full ? colors.green : colors.accent, transition: 'width .5s ease' }} />
            </div>
            <div style={{ fontSize: 11, color: mut(0.5), marginTop: 7 }}>
              {hechas} de {total} series · {sesiones} de {plan.length} entrenos terminados{weekN && routine.weeks ? ` · Semana ${weekN} de ${routine.weeks}` : ''}
            </div>
          </div>
        )
      })()}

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

      {/* Zeus apoyado sobre la sesión que toca (dormido si hoy es de descanso) */}
      {nextDay && showZeus && (() => {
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
          <div style={{ position: 'relative', height: 98, marginTop: 10, marginBottom: -4, zIndex: 0 }}>
            <div className="bubble-in" style={{ position: 'absolute', left: 0, right: 128, top: 6 }}><ZeusBubble tail="none" style={{ fontSize: 12.5 }}>{z.t}</ZeusBubble><span style={{ position: 'absolute', right: -7, top: 16, width: 0, height: 0, borderTop: '7px solid transparent', borderBottom: '7px solid transparent', borderLeft: '8px solid #F5F3EF' }} /></div>
            <div className="zeus-pop" style={{ position: 'absolute', right: 6, top: 0 }}>
              <Zeus expresion={z.e} pose="apoyado" rango={rangoLocal(profile.id)} size={116} />
            </div>
          </div>
        )
      })()}
      {nextDay && (
        <div style={{ background: 'linear-gradient(160deg,#1f0603 0%,#111111 62%)', border: '1px solid rgba(var(--accent-rgb),0.35)', borderRadius: 20, padding: 18, marginTop: 18, position: 'relative', zIndex: 1 }}>
          <div style={{ fontSize: 10.5, letterSpacing: 1.8, color: colors.accent, fontWeight: 700 }}>{featuredIsToday ? 'HOY' : featuredWd != null ? ['LUNES', 'MARTES', 'MIÉRCOLES', 'JUEVES', 'VIERNES', 'SÁBADO', 'DOMINGO'][featuredWd] : 'SELECCIONADO'} · {fullDate(featuredWd != null ? isoAddDays(monday, featuredWd + (!selDay && !todayDay && weekOffset === 0 && featuredWd < todayWd ? 7 : 0)) : today).toUpperCase()}</div>
          <div className="t-h" style={{ fontSize: 24, fontWeight: 800, marginTop: 6, letterSpacing: -0.3 }}>{nextDay.name}</div>
          <div style={{ fontSize: 12, color: mut(0.6), marginTop: 4 }}>{nextDay.items.length} ejercicios{ssCount ? ` · ${ssCount} superserie${ssCount > 1 ? 's' : ''}` : ''}</div>
          {groups.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 12 }}>
              {groups.map((g) => <span key={g} style={{ fontSize: 11, fontWeight: 600, background: 'rgba(var(--line-rgb),0.06)', padding: '4px 10px', borderRadius: 999, textTransform: 'capitalize' }}>{g}</span>)}
            </div>
          )}
          {(() => {
            const cs = wk.get(nextDay.id)
            const startBtn = (text: string, onClick: () => void) => (
              <button onClick={onClick} className="tap" style={{ width: '100%', marginTop: 14, background: colors.accent, color: '#fff', border: 'none', borderRadius: 14, padding: 15, fontFamily: 'inherit', fontSize: 14.5, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 9, boxShadow: '0 10px 26px rgba(var(--accent-rgb),0.35)' }}>
                {<svg width="15" height="15" viewBox="0 0 24 24" fill="#fff"><path d="M7 4.5v15l13-7.5z" /></svg>}
                {text}
              </button>
            )
            if (cs?.finished_at && cs.log_date === today) return (
              <>
                <div style={{ marginTop: 14, background: 'rgba(74,222,128,0.12)', border: `1px solid ${colors.green}`, borderRadius: 14, padding: 14, color: colors.green, fontSize: 14, fontWeight: 800, textAlign: 'center' }}>
                  ✓ Entreno de hoy completado
                  <div style={{ fontSize: 11.5, fontWeight: 600, color: mut(0.6), marginTop: 4 }}>Ya está entregado a tu entrenador. ¡Buen trabajo!</div>
                </div>
                <button onClick={() => reopen(nextDay, cs.id)} disabled={reopening} style={{ display: 'block', margin: '10px auto 0', background: 'none', border: 'none', color: mut(0.55), fontFamily: 'inherit', fontSize: 12, fontWeight: 600, textDecoration: 'underline', cursor: 'pointer', opacity: reopening ? 0.5 : 1 }}>{reopening ? 'Reabriendo…' : '¿La terminaste sin querer? Reabrir sesión'}</button>
              </>
            )
            if (cs?.finished_at) return (
              <>
                <div style={{ marginTop: 14, background: 'rgba(74,222,128,0.12)', border: `1px solid ${colors.green}`, borderRadius: 14, padding: 14, color: colors.green, fontSize: 14, fontWeight: 800, textAlign: 'center' }}>
                  ✓ Completado el {fullDate(cs.log_date)}
                  <div style={{ fontSize: 11.5, fontWeight: 600, color: mut(0.6), marginTop: 4 }}>{cs.nsets} series registradas y entregadas a tu entrenador.</div>
                </div>
                <button onClick={() => reopen(nextDay, cs.id)} disabled={reopening} style={{ display: 'block', margin: '10px auto 0', background: 'none', border: 'none', color: mut(0.55), fontFamily: 'inherit', fontSize: 12, fontWeight: 600, textDecoration: 'underline', cursor: 'pointer', opacity: reopening ? 0.5 : 1 }}>{reopening ? 'Reabriendo…' : '¿La terminaste sin querer? Reabrir sesión'}</button>
              </>
            )
            if (nextDay.items.length === 0) return <div style={{ marginTop: 14, background: colors.surface2, borderRadius: 14, padding: 14, color: mut(0.55), fontSize: 13, fontWeight: 600, textAlign: 'center' }}>Este día todavía no tiene ejercicios.</div>
            if (cs) return (
              <>
                <div style={{ marginTop: 14, background: 'rgba(245,166,35,0.1)', border: `1px solid ${colors.amber}`, borderRadius: 14, padding: '11px 14px', textAlign: 'center' }}>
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
          {err && <div style={{ fontSize: 12, color: '#f5a99f', marginTop: 8 }}>{err}</div>}
        </div>
      )}

      <div style={label}>TU RUTINA</div>
      <div style={{ ...card, overflow: 'hidden' }}>
        {routine.days.map((d, i) => { const cs = wk.get(d.id); const dst = cs ? (cs.finished_at ? 'done' : 'open') : undefined; return (
          <button key={d.id} onClick={() => begin(d)} className="tap" style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 13, padding: '12px 15px', borderBottom: i < routine.days.length - 1 ? '1px solid rgba(var(--line-rgb),0.05)' : 'none', background: 'none', border: 'none', color: colors.text, fontFamily: 'inherit', cursor: 'pointer', textAlign: 'left' }}>
            <div style={{ width: 38, height: 38, flex: 'none', borderRadius: 11, background: dst === 'done' ? colors.green : d.id === nextDay?.id ? colors.accent : colors.surface2, color: dst === 'done' ? '#062' : d.id === nextDay?.id ? '#fff' : mut(0.7), display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, fontWeight: 800 }}>{String.fromCharCode(65 + i)}</div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13.5, fontWeight: 600 }}>{d.name}</div>
              <div style={{ fontSize: 11, color: mut(0.45), marginTop: 2 }}>{d.items.length} ejercicios{d.weekday != null ? ` · ${['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'][d.weekday]}` : ''}</div>
            </div>
            <span style={{ fontSize: 11, fontWeight: 700, color: dst === 'done' ? colors.green : dst === 'open' ? colors.amber : d.weekday === todayWd && weekOffset === 0 ? colors.accent : mut(0.4) }}>{dst === 'done' ? (cs?.log_date === today ? '✓ Hecho hoy' : '✓ Hecho') : dst === 'open' ? 'A medias ›' : d.items.length === 0 ? 'Vacío' : d.weekday === todayWd && weekOffset === 0 ? 'Hoy' : '›'}</span>
          </button>
        ) })}
      </div>

      {activeLifts.length > 0 && (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '20px 4px 9px' }}>
            <div style={{ fontSize: 11, letterSpacing: 1.5, color: mut(0.4), fontWeight: 600 }}>PROGRESO DE EJERCICIOS</div>
            <span style={{ fontSize: 10.5, color: mut(0.4) }}>1RM estimado</span>
          </div>
          {activeLifts.length > 6 && (
            <input value={liftSearch} onChange={(e) => setLiftSearch(e.target.value)} placeholder={`Buscar entre ${activeLifts.length} ejercicios…`} style={{ width: '100%', background: colors.surface1, border: '1px solid rgba(var(--line-rgb),0.08)', borderRadius: 11, padding: '10px 13px', color: colors.text, fontFamily: 'inherit', fontSize: 13, outline: 'none', marginBottom: 9 }} />
          )}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {shownLifts.map((l) => {
              const ex = exById.get(l.exercise_id)
              return (
                <button key={l.exercise_id} onClick={() => { setHistEx(ex ?? null); setView('history') }} className="tap" style={{ ...card, display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', cursor: 'pointer', color: colors.text, fontFamily: 'inherit', textAlign: 'left', borderRadius: 14 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{ex?.name ?? 'Ejercicio'}</div>
                    <div style={{ fontSize: 11, color: mut(0.45), marginTop: 2 }}>{l.sessions.length} sesiones</div>
                  </div>
                  <Sparkline values={l.sessions.map((s) => s.e1rm)} />
                  <div style={{ textAlign: 'right', flex: 'none', width: 58 }}>
                    <div style={{ fontSize: 14, fontWeight: 700 }}>{l.current} kg</div>
                    <div style={{ fontSize: 10.5, fontWeight: 700, color: l.delta >= 0 ? colors.green : '#f5a99f' }}>{l.delta >= 0 ? '+' : ''}{Math.round(l.delta * 10) / 10}</div>
                  </div>
                </button>
              )
            })}
            {!liftQ && activeLifts.length > 6 && <div style={{ fontSize: 11, color: mut(0.4), textAlign: 'center', padding: '4px 0' }}>Y {activeLifts.length - 6} más · usa el buscador</div>}
            {liftQ && shownLifts.length === 0 && <div style={{ fontSize: 12, color: mut(0.4), textAlign: 'center', padding: 10 }}>Ningún ejercicio con ese nombre.</div>}
          </div>
        </>
      )}
      {video && <VideoModal id={video} onClose={() => setVideo(null)} />}
    </div>
  )
}

function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return <div style={{ width: 66 }} />
  const min = Math.min(...values)
  const max = Math.max(...values)
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 86 + 2},${30 - ((v - min) / (max - min || 1)) * 26 - 2}`)
  return (
    <svg viewBox="0 0 90 32" style={{ width: 66, height: 26, flex: 'none' }}>
      <polyline points={pts.join(' ')} fill="none" stroke={colors.accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function WeekStrip({ monday, today, weekLabel, days, canPrev, canNext, selectedWd, onPrev, onNext, onPickDay }: {
  monday: string; today: string; weekLabel: string
  days: { day: FullDay; wd: number }[]; canPrev: boolean; canNext: boolean; selectedWd: number | null; onPrev: () => void; onNext: () => void; onPickDay: (d: FullDay) => void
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
  return (
    <div style={{ background: colors.surface1, border: '1px solid rgba(var(--line-rgb),0.06)', borderRadius: 16, padding: '12px 12px 14px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10, padding: '0 2px' }}>
        <button onClick={onPrev} disabled={!canPrev} aria-label="Semana anterior" style={{ background: colors.surface2, border: '1px solid rgba(var(--line-rgb),0.1)', color: canPrev ? mut(0.7) : mut(0.2), cursor: canPrev ? 'pointer' : 'default', fontSize: 16, fontWeight: 700, width: 30, height: 30, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0, flex: 'none' }}>‹</button>
        <div style={{ textAlign: 'center', flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13.5, fontWeight: 700, textTransform: 'capitalize' }}>{label}</div>
          <div style={{ fontSize: 10.5, fontWeight: 600, color: colors.accent, marginTop: 1 }}>{weekLabel}</div>
        </div>
        <button onClick={onNext} disabled={!canNext} aria-label="Semana siguiente" style={{ background: colors.surface2, border: '1px solid rgba(var(--line-rgb),0.1)', color: canNext ? mut(0.7) : mut(0.2), cursor: canNext ? 'pointer' : 'default', fontSize: 16, fontWeight: 700, width: 30, height: 30, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0, flex: 'none' }}>›</button>
      </div>
      <div onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 5, touchAction: 'pan-y' }}>
        {DOW.map((dw, i) => {
          const date = isoAddDays(monday, i)
          const d = days.find((x) => x.wd === i)?.day
          const isToday = date === today
          const content = (
            <>
              <div style={{ fontSize: 9.5, fontWeight: 600, color: isToday ? '#fff' : mut(0.45) }}>{dw}</div>
              <div style={{ fontSize: 15, fontWeight: 700, marginTop: 2, color: isToday ? '#fff' : colors.text }}>{Number(date.slice(8))}</div>
              <div style={{ height: 5, marginTop: 5, display: 'flex', justifyContent: 'center' }}>{d ? <span style={{ width: 5, height: 5, borderRadius: '50%', background: isToday ? '#fff' : colors.accent }} /> : null}</div>
            </>
          )
          const isSel = selectedWd === i && !isToday
          const st: React.CSSProperties = { background: isToday ? colors.accent : d ? 'rgba(var(--accent-rgb),0.1)' : colors.surface2, border: `1px solid ${isToday ? colors.accent : isSel ? 'rgba(var(--accent-rgb),0.7)' : d ? 'rgba(var(--accent-rgb),0.25)' : 'rgba(var(--line-rgb),0.05)'}`, borderRadius: 12, padding: '8px 0 6px', textAlign: 'center' }
          return d
            ? <button key={i} onClick={() => onPickDay(d)} className="tap" style={{ ...st, cursor: 'pointer', fontFamily: 'inherit' }} title={d.name}>{content}</button>
            : <div key={i} style={st}>{content}</div>
        })}
      </div>
      <div style={{ fontSize: 10, color: mut(0.35), textAlign: 'center', marginTop: 9 }}>Desliza para cambiar de semana · toca un día con entreno para seleccionarlo</div>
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
      <div style={{ position: 'sticky', top: 0, zIndex: 20, margin: '0 -18px', padding: 'max(10px, env(safe-area-inset-top)) 18px 8px', background: 'rgba(8,8,8,0.9)', backdropFilter: 'blur(10px)', borderBottom: '1px solid rgba(var(--line-rgb),0.06)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <button onClick={tryExit} style={{ background: colors.surface2, border: '1px solid rgba(var(--line-rgb),0.1)', color: colors.text, fontFamily: 'inherit', fontSize: 12.5, fontWeight: 600, cursor: 'pointer', padding: '7px 13px', borderRadius: 999 }}>‹ Salir</button>
          <div style={{ fontSize: 10.5, letterSpacing: 1.8, color: colors.accent, fontWeight: 700, whiteSpace: 'nowrap' }}>BLOQUE {safeBi + 1} DE {blocks.length}</div>
          <div style={{ display: 'flex', gap: 3, background: colors.surface1, border: '1px solid rgba(var(--line-rgb),0.07)', borderRadius: 999, padding: 3 }}>
            {(['RIR', 'RPE'] as IntMode[]).map((m) => (
              <button key={m} onClick={() => setMode(m)} style={{ background: mode === m ? colors.accent : 'transparent', color: mode === m ? '#fff' : mut(0.55), border: 'none', borderRadius: 999, padding: '5px 11px', fontFamily: 'inherit', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>{m}</button>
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
      <ProgressRing pct={pct} done={doneSets} total={totalSets} name={day.name} />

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
                  <div style={{ fontSize: 21, fontWeight: 800, lineHeight: 1.2, letterSpacing: -0.2 }}>{it.exercise?.name ?? it.raw_name}</div>
                  <div style={{ fontSize: 11.5, color: mut(0.45), marginTop: 3, textTransform: 'capitalize' }}>{it.exercise?.muscle_group ?? ''}{it.exercise?.equipment ? ` · ${it.exercise.equipment}` : ''}</div>
                </div>
              </div>

              <div style={{ marginTop: 12 }}>
                <ExerciseMedia exercise={it.exercise} height={200} onOpenVideo={onVideo} />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 6, marginTop: 12 }}>
                {[['SERIES', String(workSets.length || it.sets.length)], ['REPS', repsLabel(it)], [mode, target?.rir != null && mode === 'RIR' ? String(target.rir) : target?.rpe != null && mode === 'RPE' ? String(target.rpe) : '—'], ['DESCANSO', restLabel(planned?.rest_s ?? null)]].map(([l, v]) => (
                  <div key={l} style={{ ...card, borderRadius: 11, padding: '8px 4px', textAlign: 'center' }}><div style={{ fontSize: 9.5, color: mut(0.45), fontWeight: 600 }}>{l}</div><div style={{ fontSize: 15, fontWeight: 700, marginTop: 2 }}>{v}</div></div>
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
                <div style={{ marginTop: 10, ...card, borderRadius: 12, padding: '11px 12px' }}>
                  {note && (
                    <div style={{ display: 'flex', gap: 10 }}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={colors.accent} strokeWidth="2" style={{ flex: 'none', marginTop: 1 }}><circle cx="12" cy="12" r="10" /><path d="M12 16v-4M12 8h.01" /></svg>
                      <div style={{ fontSize: 12, lineHeight: 1.45, color: mut(0.75) }}><span style={{ fontWeight: 700, color: colors.text }}>Tu entrenador: </span>{note}</div>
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

              <div style={{ marginTop: 12, background: colors.surface2, borderRadius: 14, padding: '12px 13px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 10.5, letterSpacing: 1.3, fontWeight: 700, color: mut(0.5) }}>ÚLTIMA VEZ{lst ? ` · ${fullDate(lst.date)}` : ''}</span>
                  {it.exercise && <button onClick={() => onHistory(it.exercise)} style={{ background: 'none', border: 'none', color: colors.accent, fontFamily: 'inherit', fontSize: 11, fontWeight: 700, cursor: 'pointer', padding: 0 }}>Ver evolución ›</button>}
                </div>
                {lst ? (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 9 }}>
                    {lst.sets.map((s) => {
                      const ds = lastDrops(s), ms = lastMinis(s), li = lastInt(s)
                      return (
                        <span key={s.id} style={{ fontSize: 12, fontWeight: 600, background: colors.surface1, border: '1px solid rgba(var(--line-rgb),0.07)', padding: '5px 9px', borderRadius: 8 }}>
                          {s.weight ?? '—'}×{s.reps ?? (s.duration_s ? `${s.duration_s}s` : '—')}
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
              <div style={{ marginTop: 12, ...card, padding: '12px 8px 10px' }}>
                <div style={{ padding: '0 6px 10px', fontSize: 14, fontWeight: 700 }}>Series <span style={{ color: mut(0.45), fontWeight: 600, fontSize: 12 }}>{list.filter((r) => r.done).length}/{list.length}</span></div>
                <div style={{ display: 'grid', gridTemplateColumns: '26px 56px 1fr 1fr 1fr 38px', gap: 6, padding: '0 6px 6px 8px', fontSize: 9.5, fontWeight: 700, letterSpacing: 0.6, color: mut(0.38) }}>
                  <span style={{ textAlign: 'center' }}>#</span><span>ANTERIOR</span><span style={{ textAlign: 'center' }}>KG</span><span style={{ textAlign: 'center' }}>{target?.kind === 'time' || target?.kind === 'iso' ? 'SEG' : 'REPS'}</span><span style={{ textAlign: 'center' }}>{mode}</span><span />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {list.map((r, idx) => {
                    const prev = lst?.sets[idx]
                    const isTime = r.kind === 'time' || r.kind === 'iso'
                    const prevVal = prev ? (prev.weight ?? 0) * (prev.reps ?? 0) : null
                    const curVal = r.kg && r.reps ? Number(r.kg) * Number(r.reps) : null
                    const cmp = prevVal != null && curVal != null && r.done ? (curVal > prevVal ? '▲ mejor' : curVal < prevVal ? '▼ menos' : '= igual') : ''
                    return (
                      <div key={idx} style={{ borderRadius: 11, background: r.done ? 'rgba(74,222,128,0.05)' : 'transparent', borderLeft: r.kind === 'approach' ? `3px solid ${mut(0.2)}` : '3px solid transparent' }}>
                        <div style={{ display: 'grid', gridTemplateColumns: '26px 56px 1fr 1fr 1fr 38px', gap: 6, alignItems: 'center', padding: 6 }}>
                          <span style={{ fontSize: r.kind === 'approach' ? 10 : 13, fontWeight: 800, textAlign: 'center', color: r.kind === 'approach' ? mut(0.4) : r.done ? colors.green : mut(0.6) }}>{r.kind === 'approach' ? 'AP' : r.kind === 'amrap' ? 'AM' : idx + 1 - it.sets.filter((s, j) => j < idx && s.kind === 'approach').length}</span>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 11.5, fontWeight: 600, color: mut(0.5), whiteSpace: 'nowrap' }}>{prev ? `${prev.weight ?? '—'}×${prev.reps ?? (prev.duration_s ? `${prev.duration_s}s` : '—')}` : '—'}</div>
                            {lastInt(prev) && <div style={{ fontSize: 9.5, fontWeight: 600, color: mut(0.42), whiteSpace: 'nowrap', marginTop: 1 }}>{lastInt(prev)}</div>}
                            {cmp && <div style={{ fontSize: 9.5, fontWeight: 700, color: cmp.startsWith('▲') ? colors.green : cmp.startsWith('▼') ? '#f5a99f' : mut(0.45), marginTop: 1 }}>{cmp}</div>}
                          </div>
                          <input value={r.kg} onChange={(e) => update(it.id, idx, { kg: e.target.value })} onBlur={() => blur(it, idx)} inputMode="decimal" placeholder="kg" style={inputStyle(r.done)} />
                          <input value={isTime ? r.secs : r.reps} onChange={(e) => update(it.id, idx, isTime ? { secs: e.target.value } : { reps: e.target.value })} onBlur={() => blur(it, idx)} inputMode="numeric" placeholder={isTime ? 's' : r.kind === 'amrap' ? 'máx' : 'reps'} style={inputStyle(r.done)} />
                          <input value={r.int} onChange={(e) => update(it.id, idx, { int: e.target.value })} onBlur={() => blur(it, idx)} inputMode="decimal" placeholder={mode} style={inputStyle(r.done)} />
                          <button onClick={() => toggle(it, idx)} className="tap" style={{ width: 38, height: 38, borderRadius: 10, border: `1.5px solid ${r.done ? colors.green : 'rgba(var(--line-rgb),0.15)'}`, background: r.done ? colors.green : 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}>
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
                  <button onClick={() => addSet(it)} style={{ flex: 1, background: 'none', border: '1px dashed rgba(var(--line-rgb),0.14)', borderRadius: 11, padding: 10, color: mut(0.6), fontFamily: 'inherit', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>+ Añadir serie</button>
                  {!hasDrops && it.technique === 'dropset' && <button onClick={() => { const l = list.length - 1; if (l >= 0) update(it.id, l, { drops: [{ kg: '', reps: '' }] }) }} style={{ background: 'none', border: '1px dashed rgba(245,166,35,0.4)', borderRadius: 11, padding: '10px 12px', color: '#f5a623', fontFamily: 'inherit', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>+ Drop</button>}
                  {!hasMinis && ['myoreps', 'rest_pause', 'cluster'].includes(it.technique) && <button onClick={() => { const l = list.length - 1; if (l >= 0) update(it.id, l, { minis: [''] }) }} style={{ background: 'none', border: '1px dashed rgba(245,166,35,0.4)', borderRadius: 11, padding: '10px 12px', color: '#f5a623', fontFamily: 'inherit', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>+ Mini</button>}
                </div>
              </div>

              <div style={{ ...label, margin: '16px 4px 7px' }}>NOTAS DEL EJERCICIO</div>
              <textarea
                value={notes.get(it.id) ?? ''}
                onChange={(e) => setNotes((m) => new Map(m).set(it.id, e.target.value))}
                onBlur={() => { const l = list.findIndex((r) => r.logId || r.done); if (l >= 0) persist(it, l, list[l]) }}
                placeholder="Sensaciones, molestias, ajustes de máquina…"
                style={{ width: '100%', minHeight: 64, resize: 'none', ...card, borderRadius: 13, padding: '11px 13px', color: colors.text, fontFamily: 'inherit', fontSize: 13, lineHeight: 1.45, outline: 'none', display: 'block' }}
              />
            </div>
          )
        })}
      </div>

      {/* navegación fija abajo: siempre visible */}
      <div style={{ position: 'sticky', bottom: 0, zIndex: 20, margin: '16px -18px 0', padding: '8px 18px calc(6px + env(safe-area-inset-bottom))', background: 'rgba(8,8,8,0.92)', backdropFilter: 'blur(10px)', borderTop: '1px solid rgba(var(--line-rgb),0.06)' }}>
        <div style={{ display: 'flex', justifyContent: 'center', gap: 5, marginBottom: 8 }}>
          {blocks.map((_, i) => <span key={i} onClick={() => setBi(() => i)} style={{ width: i === safeBi ? 18 : 6, height: 6, borderRadius: 999, background: i === safeBi ? colors.accent : mut(0.2), cursor: 'pointer', transition: 'width .2s' }} />)}
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={() => { setBi((b) => Math.max(0, b - 1)); scrollAppToTop(true) }} disabled={safeBi === 0} style={{ flex: 1, background: colors.surface2, border: '1px solid rgba(var(--line-rgb),0.1)', borderRadius: 13, padding: 12, color: safeBi === 0 ? mut(0.3) : colors.text, fontFamily: 'inherit', fontSize: 13, fontWeight: 700, cursor: safeBi === 0 ? 'default' : 'pointer' }}>‹</button>
          {safeBi < blocks.length - 1 ? (
            <button onClick={() => { setBi((b) => b + 1); scrollAppToTop(true) }} className="tap" style={{ flex: 3, background: colors.accent, border: 'none', borderRadius: 13, padding: 12, color: '#fff', fontFamily: 'inherit', fontSize: 13.5, fontWeight: 700, cursor: 'pointer' }}>Siguiente ejercicio ›</button>
          ) : (
            <button onClick={() => finishClick()} disabled={finishing} className="tap" style={{ flex: 3, background: colors.green, border: 'none', borderRadius: 13, padding: 12, color: '#062', fontFamily: 'inherit', fontSize: 13.5, fontWeight: 800, cursor: finishing ? 'default' : 'pointer', opacity: finishing ? 0.7 : 1 }}>{finishing ? 'Guardando…' : 'Terminar entreno ✓'}</button>
          )}
        </div>
      </div>

      {finishErr && (
        <div style={{ position: 'sticky', bottom: 96, zIndex: 21, margin: '8px 0 0', fontSize: 12, color: '#fbbf24', background: 'rgba(40,28,6,0.97)', border: '1px solid rgba(245,158,11,0.45)', borderRadius: 11, padding: '10px 12px', lineHeight: 1.45 }}>{finishErr}</div>
      )}
      {exitDialog}
      {rest && <RestTimer total={rest.total} left={rest.left} onSkip={() => setRest(null)} onAdd={() => setRest((r) => (r ? { ...r, left: r.left + 15, total: r.total + 15, end: r.end + 15000 } : r))} onReduce={() => setRest((r) => (r ? { ...r, left: Math.max(0, r.left - 15), end: r.end - 15000 } : r))} />}
    </div>
  )
}

function ProgressRing({ pct, done, total, name }: { pct: number; done: number; total: number; name: string }) {
  const R = 20
  const C = 2 * Math.PI * R
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 12 }}>
      <svg width="50" height="50" viewBox="0 0 50 50" style={{ flex: 'none', transform: 'rotate(-90deg)' }}>
        <circle cx="25" cy="25" r={R} fill="none" stroke="rgba(var(--line-rgb),0.08)" strokeWidth="5" />
        <circle className="ring-fill" cx="25" cy="25" r={R} fill="none" stroke={pct >= 1 ? colors.green : colors.accent} strokeWidth="5" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - pct)} />
      </svg>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 15, fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{name}</div>
        <div style={{ fontSize: 11.5, color: mut(0.5), marginTop: 2 }}>{done} de {total} series · {Math.round(pct * 100)} %</div>
      </div>
    </div>
  )
}


// ============================================================
//  DONE
// ============================================================
function DoneScreen({ clientId, day, workout, celebrate, weekN, onClose, onReopen }: { clientId: string; day: FullDay; workout: WorkoutLog; celebrate: boolean; weekN: number | null; onClose: () => void; onReopen: () => void }) {
  const [logs, setLogs] = useState<SetLog[]>([])
  const [prs, setPrs] = useState<{ name: string; val: string; delta: string }[]>([])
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
      const prev = await previousBests(clientId, exIds, workout.id)
      const found: { name: string; val: string; delta: string }[] = []
      for (const exId of exIds) {
        const mine = ls.filter((l) => l.exercise_id === exId && l.done && l.counts_for_progress)
        const best = Math.max(0, ...mine.map((l) => e1rm(Number(l.weight ?? 0), Number(l.reps ?? 0))))
        const topW = Math.max(0, ...mine.map((l) => Number(l.weight ?? 0)))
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
  const volume = done.reduce((s, l) => s + Number(l.weight ?? 0) * Number(l.reps ?? 0), 0)
  const dur = workout.started_at ? Date.now() - new Date(workout.started_at).getTime() : 0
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
      <div style={{ textAlign: 'center', padding: '8px 0 18px' }}>
        <div className={`anim-pop${prs.length ? ' anim-pr' : ''}`} style={{ width: 64, height: 64, margin: '0 auto', borderRadius: '50%', background: colors.green, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 10px 30px rgba(74,222,128,0.35), 0 0 0 rgba(var(--accent-rgb),0.4)' }}>
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
        </div>
        <div style={{ fontSize: 21, fontWeight: 800, marginTop: 14, color: colors.green }}>Entreno completado</div>
        <div style={{ fontSize: 12, color: mut(0.5), marginTop: 4 }}>{day.name} · {fullDate(workout.log_date)}</div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 8 }}>
        {[[String(done.length), 'series hechas'], [volume >= 1000 ? `${(volume / 1000).toFixed(1)} t` : `${Math.round(volume)} kg`, 'volumen'], [dur ? fmtMin(dur) : '—', 'duración']].map(([v, l]) => (
          <div key={l} style={{ ...card, borderRadius: 14, padding: '12px 6px', textAlign: 'center' }}><CountUp text={v} /><div style={{ fontSize: 10, color: mut(0.45), marginTop: 3 }}>{l}</div></div>
        ))}
      </div>

      <div style={label}>RÉCORDS DE HOY</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {prs.map((p) => (
          <div key={p.name} className="anim-up" style={{ display: 'flex', alignItems: 'center', gap: 12, background: 'rgba(var(--accent-rgb),0.08)', border: '1px solid rgba(var(--accent-rgb),0.3)', borderRadius: 13, padding: '12px 14px' }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={colors.accent} strokeWidth="2" style={{ flex: 'none' }}><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 01-10 0V4z" /><path d="M17 5h3v2a3 3 0 01-3 3M7 5H4v2a3 3 0 003 3" /></svg>
            <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 13, fontWeight: 700 }}>{p.name}</div><div style={{ fontSize: 11, color: mut(0.55), marginTop: 2 }}>{p.val}</div></div>
            <span style={{ fontSize: 12, fontWeight: 700, color: colors.green }}>{p.delta}</span>
          </div>
        ))}
        {prs.length === 0 && <div style={{ fontSize: 12, color: mut(0.45), background: colors.surface1, borderRadius: 13, padding: 14, textAlign: 'center' }}>Sin récords hoy. Sube carga en las series que completes con margen.</div>}
      </div>

      <div style={label}>ESFUERZO DE LA SESIÓN (RPE)</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(10,1fr)', gap: 4 }}>
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
          <button key={n} onClick={() => setRpe(n)} style={{ height: 32, background: rpe === n ? colors.accent : colors.surface1, color: rpe === n ? '#fff' : mut(0.7), border: `1px solid ${rpe === n ? colors.accent : 'rgba(var(--line-rgb),0.08)'}`, borderRadius: 8, fontFamily: 'inherit', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', padding: 0 }}>{n}</button>
        ))}
      </div>
      <textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Mensaje para tu entrenador (opcional)" style={{ width: '100%', minHeight: 64, resize: 'none', marginTop: 12, ...card, borderRadius: 13, padding: '11px 13px', color: colors.text, fontFamily: 'inherit', fontSize: 13, lineHeight: 1.45, outline: 'none', display: 'block' }} />
      <button onClick={save} disabled={busy || saved} className="tap" style={{ width: '100%', marginTop: 14, background: saved ? colors.green : colors.accent, color: saved ? '#062' : '#fff', border: 'none', borderRadius: 14, padding: 15, fontFamily: 'inherit', fontSize: 14, fontWeight: 700, cursor: 'pointer', opacity: busy ? 0.6 : 1 }}>
        {saved ? '✓ Guardado' : note.trim() || rpe != null ? 'Guardar nota y cerrar' : 'Cerrar'}
      </button>
      <button onClick={onReopen} disabled={busy} style={{ display: 'block', margin: '12px auto 0', background: 'none', border: 'none', color: mut(0.5), fontFamily: 'inherit', fontSize: 12, fontWeight: 600, textDecoration: 'underline', cursor: 'pointer' }}>¿La terminaste sin querer? Volver al entreno</button>
    </div>
  )
}

function CountUp({ text }: { text: string }) {
  const m = text.match(/^([\d.,]+)(.*)$/)
  const target = m ? Number(m[1].replace(',', '.')) : null
  const [v, setV] = useState(0)
  useEffect(() => {
    if (target == null) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return void setV(target)
    const t0 = performance.now()
    let raf = 0
    const step = (t: number) => { const p = Math.min(1, (t - t0) / 800); setV(target * (1 - Math.pow(1 - p, 3))); if (p < 1) raf = requestAnimationFrame(step) }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [target])
  const dec = m && m[1].includes('.') ? 1 : 0
  return <div style={{ fontSize: 16, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{target == null ? text : `${v.toFixed(dec)}${m![2]}`}</div>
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

  return (
    <div className="anim-fade">
      <div style={{ position: 'sticky', top: 0, zIndex: 20, margin: '0 -18px 4px', padding: 'max(10px, env(safe-area-inset-top)) 18px 8px', background: 'rgba(8,8,8,0.9)', backdropFilter: 'blur(10px)', borderBottom: '1px solid rgba(var(--line-rgb),0.06)' }}>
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
