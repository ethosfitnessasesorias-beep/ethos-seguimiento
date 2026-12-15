import { useCallback, useEffect, useMemo, useState } from 'react'
import { colors, mut } from '../../theme'
import { listClients, markClientPaid, updateProfile, type Profile } from '../../lib/db'
import { computeAtRisk, getLastWeightDates, getUnreviewedForms, getUpcomingEvents, type RiskClient, type UnreviewedForm, type UpcomingEvent } from '../../lib/dashboard'
import { lastWorkoutDates } from '../../lib/routines'
import { EVENT_TYPES, todayStr, type EventType } from '../../lib/events'
import { listPendingClaims, markGiftDelivered, milestoneLabel, type PendingClaim } from '../../lib/gifts'
import { listUpcomingReminders, type UpcomingReminder } from '../../lib/reminders'
import type { TrainerTab } from './TrainerApp'
import ReportesSemana from './ReportesSemana'
import { RankingEntrenador } from '../logros/Ranking'

const card: React.CSSProperties = { background: colors.surface1, border: '1px solid rgba(255,255,255,0.06)', borderRadius: 16 }
const adhColor = (a: number) => (a >= 80 ? colors.green : a >= 60 ? colors.amber : colors.accent)

interface Props {
  trainerName: string | null
  onOpenClient: (clientId: string, tab: TrainerTab) => void
}

export default function Resumen({ trainerName, onOpenClient }: Props) {
  const [clients, setClients] = useState<Profile[]>([])
  const [forms, setForms] = useState<UnreviewedForm[]>([])
  const [events, setEvents] = useState<UpcomingEvent[]>([])
  const [gifts, setGifts] = useState<PendingClaim[]>([])
  const [risk, setRisk] = useState<RiskClient[]>([])
  const [reminders, setReminders] = useState<UpcomingReminder[]>([])
  const [inactive, setInactive] = useState<{ id: string; name: string; days: number }[]>([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const cs = await listClients()
      setClients(cs)
      const ids = cs.map((c) => c.id)
      const [f, e, g, lw, rem, workoutDates] = await Promise.all([
        getUnreviewedForms(ids),
        getUpcomingEvents(ids),
        listPendingClaims(),
        getLastWeightDates(ids),
        listUpcomingReminders().catch(() => []),
        lastWorkoutDates(ids).catch(() => new Map<string, string>()),
      ])
      setForms(f)
      setEvents(e)
      setGifts(g.filter((x) => ids.includes(x.client_id)))
      setRisk(computeAtRisk(cs, lw))
      setReminders(rem)
      const DAY = 86400000
      const inact = cs
        .map((c) => {
          const last = workoutDates.get(c.id)
          if (!last) return null // nunca ha entrenado: no es "dejó de entrenar"
          const days = Math.floor((Date.now() - new Date(last).getTime()) / DAY)
          return days >= 10 ? { id: c.id, name: c.full_name || 'Cliente', days } : null
        })
        .filter((x): x is { id: string; name: string; days: number } => x !== null)
        .sort((a, b) => b.days - a.days)
      setInactive(inact)
    } finally {
      setLoading(false)
    }
  }, [])
  useEffect(() => {
    load()
  }, [load])

  const nameOf = useMemo(() => {
    const m = new Map(clients.map((c) => [c.id, c.full_name || 'Cliente']))
    return (id: string) => m.get(id) ?? 'Cliente'
  }, [clients])

  const avgAdh = clients.length ? Math.round(clients.reduce((s, c) => s + (c.adherence ?? 0), 0) / clients.length) : 0

  // Próximos cobros: clientes con fecha de cobro apuntada, del más cercano al más lejano.
  const today = todayStr()
  const cobros = clients
    .filter((c) => c.pay_next_date)
    .sort((a, b) => ((a.pay_next_date as string) < (b.pay_next_date as string) ? -1 : 1))

  // Valorar cambio físico: clientes sin valoración en los últimos 30 días.
  const cutoff = (() => {
    const d = new Date()
    d.setDate(d.getDate() - 30)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  })()
  // Solo clientes con al menos 30 días de antigüedad y sin valoración reciente.
  const toReview = clients.filter((c) => {
    const since = (c.start_date ?? c.created_at)?.slice(0, 10)
    if (!since || since > cutoff) return false
    return !c.last_physique_review || c.last_physique_review <= cutoff
  })

  const markPaid = async (c: Profile) => {
    await markClientPaid(c)
    load()
  }
  const markReviewed = async (c: Profile) => {
    await updateProfile(c.id, { last_physique_review: today })
    load()
  }

  return (
    <div>
      <div style={{ fontSize: 26, fontWeight: 700, marginBottom: 4 }}>Resumen</div>
      <div style={{ fontSize: 13.5, color: mut(0.5), marginBottom: 22 }}>
        {trainerName ? `Buen día, ${trainerName.split(' ')[0]}. ` : ''}Esto es lo que pasa con tus clientes.
      </div>

      {/* KPIs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 16, marginBottom: 22 }}>
        <Kpi label="Clientes activos" value={loading ? '…' : String(clients.length)} />
        <Kpi label="Adherencia media" value={loading ? '…' : `${avgAdh}%`} color={adhColor(avgAdh)} />
        <Kpi label="Formularios sin revisar" value={loading ? '…' : String(forms.length)} color={forms.length ? colors.accent : undefined} />
        <Kpi label="Clientes en riesgo" value={loading ? '…' : String(risk.length)} color={risk.length ? colors.accent : colors.green} />
      </div>

      {/* pedir reportes semanales por WhatsApp */}
      {!loading && <div style={{ marginBottom: 16 }}><ReportesSemana clients={clients} onOpenClient={(id) => onOpenClient(id, 'evolucion')} /></div>}
      {!loading && <div style={{ marginBottom: 16 }}><RankingEntrenador /></div>}

      <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: 16, alignItems: 'start' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* clientes en riesgo */}
          <Expandable title="Clientes en riesgo" count={risk.length} defaultOpen>
            {risk.length === 0 ? (
              <Empty>Ningún cliente en riesgo ahora mismo 💪</Empty>
            ) : (
              risk.map((r) => (
                <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: colors.accent, flex: 'none' }} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{r.name}</div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                      {r.reasons.map((reason, i) => (
                        <span key={i} style={{ fontSize: 10.5, fontWeight: 600, color: colors.amber, background: 'rgba(245,166,35,0.12)', padding: '2px 8px', borderRadius: 999 }}>{reason}</span>
                      ))}
                    </div>
                  </div>
                  <button onClick={() => onOpenClient(r.id, 'evolucion')} style={linkBtn}>Ver ›</button>
                </div>
              ))
            )}
          </Expandable>

          {/* sin entrenar */}
          <Expandable title="Sin entrenar" count={inactive.length}>
            {inactive.length === 0 ? (
              <Empty>Todos tus clientes han entrenado hace poco 🏋️</Empty>
            ) : (
              inactive.map((c) => (
                <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: colors.amber, flex: 'none' }} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{c.name}</div>
                    <div style={{ fontSize: 11, color: colors.amber, fontWeight: 600, marginTop: 2 }}>{c.days} días sin registrar entreno</div>
                  </div>
                  <button onClick={() => onOpenClient(c.id, 'entrenos')} style={linkBtn}>Ver ›</button>
                </div>
              ))
            )}
          </Expandable>

          {/* formularios sin revisar */}
          <Expandable title="Formularios sin revisar" count={forms.length} defaultOpen>
            {forms.length === 0 ? (
              <Empty>Todo revisado 🎉</Empty>
            ) : (
              forms.map((f) => (
                <div key={f.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                  <span style={{ width: 8, height: 8, borderRadius: 2, background: colors.accent, flex: 'none' }} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{nameOf(f.client_id)}</div>
                    <div style={{ fontSize: 11, color: mut(0.45), marginTop: 1 }}>{f.form_title} · {f.created_at.slice(0, 10)}</div>
                  </div>
                  <button onClick={() => onOpenClient(f.client_id, 'formularios')} style={linkBtn}>Revisar ›</button>
                </div>
              ))
            )}
          </Expandable>

          {/* resumen de clientes */}
          <div style={{ ...card, padding: 20 }}>
            <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 14 }}>Clientes · cumplimiento</div>
            {loading ? (
              <Empty>Cargando…</Empty>
            ) : clients.length === 0 ? (
              <Empty>Aún no tienes clientes asignados.</Empty>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {clients.map((c) => (
                  <button key={c.id} onClick={() => onOpenClient(c.id, 'evolucion')} style={{ display: 'flex', alignItems: 'center', gap: 12, background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', padding: 0, textAlign: 'left' }}>
                    <span style={{ flex: 1, fontSize: 13, fontWeight: 500, color: colors.text }}>{c.full_name || 'Cliente'}</span>
                    <div style={{ width: 90, height: 6, background: colors.surface2, borderRadius: 999, overflow: 'hidden' }}>
                      <div style={{ width: `${c.adherence ?? 0}%`, height: '100%', background: adhColor(c.adherence ?? 0), borderRadius: 999 }} />
                    </div>
                    <span style={{ fontSize: 12, fontWeight: 700, color: adhColor(c.adherence ?? 0), width: 38, textAlign: 'right' }}>{c.adherence ?? 0}%</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* regalos por entregar */}
          {gifts.length > 0 && (
            <div style={{ ...card, padding: 20, borderColor: 'rgba(245,166,35,0.35)' }}>
              <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 4 }}>🎁 Regalos por entregar</div>
              <div style={{ fontSize: 11.5, color: mut(0.5), marginBottom: 14 }}>Un cliente ha reclamado su regalo de fidelidad.</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {gifts.map((g) => (
                  <div key={g.id} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 13, fontWeight: 600 }}>{g.client_name || nameOf(g.client_id)}</div>
                      <div style={{ fontSize: 11, color: colors.amber, marginTop: 1 }}>{milestoneLabel(g.milestone)}</div>
                    </div>
                    <button onClick={() => markGiftDelivered(g.id).then(load)} style={{ ...linkBtn, color: colors.green }}>Entregado ✓</button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* próximos cobros */}
          <div style={{ ...card, padding: 20 }}>
            <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 4 }}>💶 Próximos cobros</div>
            <div style={{ fontSize: 11.5, color: mut(0.5), marginBottom: 14 }}>Se apuntan en «Editar ficha» de cada cliente.</div>
            {cobros.length === 0 ? (
              <Empty>Ningún cobro apuntado.</Empty>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {cobros.map((c) => {
                  const overdue = (c.pay_next_date as string) <= today
                  return (
                    <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 600 }}>{c.full_name || 'Cliente'}</div>
                        <div style={{ fontSize: 11, color: overdue ? colors.amber : mut(0.45), marginTop: 1 }}>
                          {c.pay_next_date}{overdue ? ' · ¡toca cobrar!' : ''}{c.pay_every_months ? ` · cada ${c.pay_every_months} ${c.pay_every_months === 1 ? 'mes' : 'meses'}` : ''}
                        </div>
                      </div>
                      <span style={{ fontSize: 13.5, fontWeight: 700, color: overdue ? colors.amber : colors.text }}>{c.pay_amount != null ? `${c.pay_amount} €` : '—'}</span>
                      <button onClick={() => markPaid(c)} title="Marcar cobrado (pasa a la siguiente fecha)" style={{ ...linkBtn, color: colors.green }}>Cobrado ✓</button>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* próximos avisos (planis, vacaciones, ofertas…) */}
          <div style={{ ...card, padding: 20 }}>
            <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 4 }}>🗓 Próximos avisos</div>
            <div style={{ fontSize: 11.5, color: mut(0.5), marginBottom: 14 }}>Tus notas privadas de agenda (planis, ofertas…). Te llegan también como notificación si las tienes activadas en Ajustes.</div>
            {reminders.length === 0 ? (
              <Empty>Sin avisos programados.</Empty>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {reminders.map((r) => (
                  <div key={r.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: colors.accent, flex: 'none', width: 44 }}>{r.remind_date.slice(5)}</span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      {r.client_name && <div style={{ fontSize: 12.5, fontWeight: 600 }}>{r.client_name}</div>}
                      <div style={{ fontSize: 11.5, color: mut(0.55), lineHeight: 1.4 }}>{r.body}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* valorar cambio físico (mensual) */}
          <div style={{ ...card, padding: 20 }}>
            <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 4 }}>📸 Valorar cambio físico</div>
            <div style={{ fontSize: 11.5, color: mut(0.5), marginBottom: 14 }}>Clientes sin valorar en los últimos 30 días. Compara sus fotos y plantéate subirlo a redes.</div>
            {loading ? (
              <Empty>Cargando…</Empty>
            ) : toReview.length === 0 ? (
              <Empty>Todos valorados este mes 🎉</Empty>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {toReview.map((c) => (
                  <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600 }}>{c.full_name || 'Cliente'}</div>
                      <div style={{ fontSize: 11, color: mut(0.45), marginTop: 1 }}>
                        {c.last_physique_review ? `última valoración: ${c.last_physique_review}` : 'nunca valorado'}
                      </div>
                    </div>
                    <button onClick={() => onOpenClient(c.id, 'fotos')} style={linkBtn}>Ver fotos ›</button>
                    <button onClick={() => markReviewed(c)} title="Marcar como valorado este mes" style={{ ...linkBtn, color: colors.green }}>Hecho ✓</button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* próximos eventos */}
          <div style={{ ...card, padding: 20 }}>
            <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 14 }}>Próximos eventos</div>
            {loading ? (
              <Empty>Cargando…</Empty>
            ) : events.length === 0 ? (
              <Empty>Sin eventos próximos.</Empty>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
                {events.map((e) => {
                  const cfg = EVENT_TYPES[e.type as EventType]
                  return (
                    <div key={e.id} style={{ display: 'flex', alignItems: 'center', gap: 12, borderLeft: `3px solid ${cfg?.color ?? '#888'}`, paddingLeft: 11 }}>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 13, fontWeight: 600 }}>{nameOf(e.client_id)}</div>
                        <div style={{ fontSize: 11, color: mut(0.45), marginTop: 2 }}>{e.title || cfg?.label}</div>
                      </div>
                      <span style={{ fontSize: 11, fontWeight: 600, color: mut(0.6) }}>{e.event_date.slice(5)}</span>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function Kpi({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div style={{ ...card, padding: '18px 20px' }}>
      <div style={{ fontSize: 12, color: mut(0.5) }}>{label}</div>
      <div style={{ fontSize: 30, fontWeight: 700, marginTop: 6, color }}>{value}</div>
    </div>
  )
}

function Expandable({ title, count, defaultOpen, children }: { title: string; count: number; defaultOpen?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(!!defaultOpen)
  return (
    <div style={{ ...card, padding: '16px 20px' }}>
      <button onClick={() => setOpen((o) => !o)} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', padding: 0 }}>
        <span style={{ color: mut(0.4), fontSize: 12 }}>{open ? '▾' : '▸'}</span>
        <span style={{ fontSize: 15, fontWeight: 700, color: colors.text, flex: 1, textAlign: 'left' }}>{title}</span>
        {count > 0 && <span style={{ fontSize: 11, fontWeight: 700, color: colors.accent, background: 'rgba(219,24,9,0.14)', padding: '2px 9px', borderRadius: 999 }}>{count}</span>}
      </button>
      {open && <div style={{ marginTop: 12 }}>{children}</div>}
    </div>
  )
}

function Empty({ children }: { children: React.ReactNode }) {
  return <div style={{ fontSize: 12.5, color: mut(0.4), padding: '4px 0' }}>{children}</div>
}

const linkBtn: React.CSSProperties = {
  background: 'none',
  border: 'none',
  color: colors.accent,
  fontFamily: 'inherit',
  fontSize: 12,
  fontWeight: 600,
  cursor: 'pointer',
  flex: 'none',
}
