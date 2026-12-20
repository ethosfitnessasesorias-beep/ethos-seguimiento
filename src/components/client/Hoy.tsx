import { useCallback, useEffect, useState } from 'react'
import { colors, mut } from '../../theme'
import {
  EVENT_TYPES,
  isoAddDays,
  listEvents,
  setEventCompleted,
  todayStr,
  type CalEvent,
  type EventType,
  type FormLink,
  type MetricAction,
} from '../../lib/events'


interface Props {
  clientId: string
  onOpenForm: (f: FormLink) => void
  onOpenMetric: (m: MetricAction) => void
  onOpenWhatsApp: (msg: string) => void
  onDone?: () => void
  onOpenWorkout?: (dayId: string | null) => void
}

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
function prettyToday(): string {
  const [, m, d] = todayStr().split('-')
  return `${Number(d)} de ${MONTHS[Number(m) - 1]}`
}
const isAction = (e: CalEvent) => {
  const c = EVENT_TYPES[e.type as EventType]
  return !!(c?.form || c?.metric || c?.wa)
}

export default function Hoy({ clientId, onOpenForm, onOpenMetric, onOpenWhatsApp, onDone, onOpenWorkout }: Props) {
  const [events, setEvents] = useState<CalEvent[]>([])
  const [loaded, setLoaded] = useState(false)
  const [showPending, setShowPending] = useState(false)
  const today = todayStr()

  const load = useCallback(() => {
    listEvents(clientId, isoAddDays(today, -45), today)
      .then(setEvents)
      .catch(() => setEvents([]))
      .finally(() => setLoaded(true))
  }, [clientId, today])
  useEffect(load, [load])

  const todayEvents = events.filter((e) => e.event_date === today)
  const pending = events.filter((e) => e.event_date < today && !e.completed && isAction(e))

  const markDone = async (e: CalEvent) => {
    setEvents((evs) => evs.map((x) => (x.id === e.id ? { ...x, completed: true } : x)))
    try {
      await setEventCompleted(e.id, clientId, true)
      onDone?.()
    } catch {
      load()
    }
  }
  const act = (e: CalEvent) => {
    if (e.type === 'entreno' && onOpenWorkout) return onOpenWorkout(e.detail)
    const c = EVENT_TYPES[e.type as EventType]
    if (c.form) onOpenForm(c.form)
    else if (c.metric) onOpenMetric(c.metric)
    else if (c.wa) onOpenWhatsApp(c.wa)
  }

  if (!loaded) return null

  const allDone = todayEvents.length > 0 && todayEvents.every((e) => e.completed)

  return (
    <section className="nx-card" aria-label="Hoy" style={{ marginBottom: 18 }}>
      <div className="nx-lbl" style={{ marginBottom: 2 }}><span>Hoy</span><small>{prettyToday()}</small></div>
      {todayEvents.length === 0 && pending.length === 0 ? (
        <div className="nx-sub" style={{ padding: '10px 0 2px' }}>No tienes tareas para hoy. ¡Disfruta! 💪</div>
      ) : (
        <div className="nx-list">
          {todayEvents.length === 0 && <div className="nx-sub" style={{ padding: '10px 0' }}>Nada programado para hoy.</div>}
          {allDone && <div style={{ fontSize: 12.5, color: colors.green, fontWeight: 700, padding: '10px 0 4px' }}>¡Todo lo de hoy completado! 🎉</div>}
          {todayEvents.map((e) => (
            <TaskRow key={e.id} e={e} onAct={() => act(e)} onDone={() => markDone(e)} canWorkout={!!onOpenWorkout} />
          ))}
          {pending.length > 0 && (
            <>
              <button className="nx-row" onClick={() => setShowPending((v) => !v)} aria-expanded={showPending}>
                <span className="nx-tile" style={{ background: 'color-mix(in srgb,var(--amber) 18%,transparent)', color: 'var(--amber)' }}>{pending.length}</span>
                <span className="t"><b style={{ color: 'var(--amber)' }}>Pendiente de días anteriores</b><span>{pending.length === 1 ? 'Una tarea sin hacer' : `${pending.length} tareas sin hacer`}</span></span>
                <span className="nx-chev" style={{ transform: showPending ? 'rotate(90deg)' : undefined, transition: 'transform .2s' }}>›</span>
              </button>
              {showPending && pending.map((e) => (
                <TaskRow key={e.id} e={e} overdue onAct={() => act(e)} onDone={() => markDone(e)} canWorkout={!!onOpenWorkout} />
              ))}
            </>
          )}
        </div>
      )}
    </section>
  )
}

function TaskRow({ e, overdue, onAct, onDone, canWorkout }: { e: CalEvent; overdue?: boolean; onAct: () => void; onDone: () => void; canWorkout?: boolean }) {
  const cfg = EVENT_TYPES[e.type as EventType]
  const action = !!(cfg?.form || cfg?.metric || cfg?.wa || (e.type === 'entreno' && canWorkout))
  const label = e.title || cfg?.label || 'Tarea'
  return (
    <div className="nx-row" style={{ cursor: 'default', background: overdue ? 'rgba(245,166,35,0.05)' : undefined }}>
      <button
        onClick={onDone}
        disabled={e.completed}
        title={e.completed ? 'Hecho' : 'Marcar como hecho'}
        aria-label={e.completed ? `${label}: hecho` : `Marcar «${label}» como hecho`}
        className={`nx-tile${e.completed ? ' ok' : ''}`}
        style={{ border: e.completed ? 'none' : '1.5px solid var(--nx-line-2)', background: e.completed ? undefined : 'none', cursor: e.completed ? 'default' : 'pointer', fontFamily: 'inherit', padding: 0 }}
      >
        {e.completed ? '✓' : ''}
      </button>
      <span className="t">
        <b style={{ textDecoration: e.completed ? 'line-through' : 'none', color: e.completed ? mut(0.5) : undefined }}>{label}</b>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <i style={{ width: 7, height: 7, borderRadius: 2, background: cfg?.color ?? '#888', flex: 'none' }} />
          {cfg?.label}{overdue ? ` · ${e.event_date.slice(5)}` : ''}{e.time ? ` · ${e.time}` : ''}
        </span>
      </span>
      {action && !e.completed && (
        <button className="nx-mini" onClick={onAct}>
          {e.type === 'entreno' ? 'Entrenar ›' : cfg.wa ? 'Enviar ›' : cfg.form ? 'Rellenar ›' : 'Registrar ›'}
        </button>
      )}
    </div>
  )
}
