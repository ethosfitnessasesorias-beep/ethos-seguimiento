import { useEffect, useMemo, useRef, useState } from 'react'
import { colors, mut } from '../../theme'
import { listWeights, type Profile, type WeightLog } from '../../lib/db'
import { EVENT_TYPES, getAdherenceStats, listEvents, todayStr, type AdherenceStats, type CalEvent, type EventType, type FormLink, type MetricAction } from '../../lib/events'
import { getActiveRoutine, liftSummaries, type LiftSummary } from '../../lib/routines'
import { hasFeature } from '../../lib/features'
import Zeus, { ZeusBubble, ZeusTip, type ZeusExpresion, type ZeusPose } from '../zeus/Zeus'
import { claimGift, listClaims, type GiftClaim } from '../../lib/gifts'
import { tourSeen } from './Tutorial'
import { applyDemo, computeProgreso, demoOn, getSeen, loadLogrosData, resumenSemana, saveSeen, setDemo, RANGOS, type Progreso, type ResumenSemana } from '../../lib/logros'
import { useZeusRango } from '../zeus/useZeusRango'
import LogroUnlock, { type Celebracion } from '../logros/LogroUnlock'
import LogrosScreen from '../logros/LogrosScreen'
import { RankingCliente } from '../logros/Ranking'
import { TOTAL_LOGROS } from '../../lib/logros'
import Hoy from './Hoy'

// ============================================================
//  INICIO (cliente) · panel con el resumen de su progreso
// ============================================================
// Sustituye a la antigua pantalla "Perfil" para las cuentas con la función
// "experiencia". Los datos personales completos pasan a Ajustes → Mi perfil.

const card: React.CSSProperties = { background: colors.surface1, border: '1px solid rgba(var(--line-rgb),0.06)', borderRadius: 16 }
const label: React.CSSProperties = { fontSize: 10.5, letterSpacing: 1.4, fontWeight: 700, color: mut(0.45) }
const appear = (i: number): { className: string; style: React.CSSProperties } => ({ className: 'pn-in', style: { animationDelay: `${i * 70}ms` } })

const firstName = (n: string | null) => (n ?? '').trim().split(/\s+/)[0] || ''

/** Lo que dice Zeus en el Inicio, según el día y cómo va la semana. */
function zeusLine(stats: AdherenceStats | null, name: string): { text: string; expresion: ZeusExpresion; pose: ZeusPose } {
  const wd = (new Date().getDay() + 6) % 7 // 0 = lunes
  const n = name ? `, ${name}` : ''
  if (stats && stats.weekTotal > 0 && stats.weekCompleted >= stats.weekTotal) return { text: `Semana completada${n}. Así se conquista el Olimpo.`, expresion: 'feliz', pose: 'victoria' }
  if (wd === 0) return { text: `Semana nueva${n}. Empieza fuerte y el resto cae solo.`, expresion: 'motivado', pose: 'rayo' }
  if (stats && stats.weekTotal > 0 && stats.weekPct >= 70) return { text: 'Vas como un dios esta semana. No aflojes.', expresion: 'motivado', pose: 'flexion' }
  if (stats && stats.weekTotal > 0 && stats.weekPct < 30 && wd >= 3) return { text: '¿Esta semana tampoco? Aún estás a tiempo. Hoy cuenta.', expresion: 'serio', pose: 'reposo' }
  if (wd === 6) return { text: 'Domingo: descansa, come bien y prepara la semana.', expresion: 'cansado', pose: 'reposo' }
  return { text: `¿Listo para hoy${n}? Sin excusas.`, expresion: 'serio', pose: 'rayo' }
}

const TIPS = [
  'Bebe agua antes de entrenar: el Olimpo no se conquista deshidratado.',
  'Apunta el RIR de cada serie. Sin datos, tu entrenador ajusta a ciegas.',
  'Dormir 7-8 horas también es entrenar. Ahí es donde se crece.',
  'Pésate siempre en las mismas condiciones: en ayunas y después del baño.',
  'La técnica primero, el peso después. Los dioses no se lesionan por ego.',
  'Proteína en cada comida: tus músculos te lo agradecerán.',
  'Un mal día de entreno es mejor que ningún entreno.',
]

/** Número que sube desde 0 al aparecer. */
function CountUp({ value, decimals = 0, duration = 900 }: { value: number; decimals?: number; duration?: number }) {
  const [v, setV] = useState(0)
  useEffect(() => {
    let raf = 0
    const t0 = performance.now()
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / duration)
      setV(value * (1 - Math.pow(1 - k, 3)))
      if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value, duration])
  return <>{v.toFixed(decimals).replace('.', ',')}</>
}

/** Línea de evolución que se dibuja al aparecer. */
function Spark({ values, color = colors.accent, width = 120, height = 34 }: { values: number[]; color?: string; width?: number; height?: number }) {
  const ref = useRef<SVGPathElement>(null)
  const d = useMemo(() => {
    if (values.length < 2) return ''
    const min = Math.min(...values), max = Math.max(...values)
    const span = max - min || 1
    return values.map((v, i) => `${i ? 'L' : 'M'}${((i / (values.length - 1)) * (width - 4) + 2).toFixed(1)} ${(height - 3 - ((v - min) / span) * (height - 6)).toFixed(1)}`).join(' ')
  }, [values, width, height])
  useEffect(() => {
    const p = ref.current
    if (!p || !d) return
    const len = p.getTotalLength()
    p.style.strokeDasharray = `${len}`
    p.style.strokeDashoffset = `${len}`
    p.getBoundingClientRect()
    p.style.transition = 'stroke-dashoffset 1.1s cubic-bezier(.3,.8,.3,1) .2s'
    p.style.strokeDashoffset = '0'
  }, [d])
  if (!d) return <div style={{ height }} />
  return (
    <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" style={{ display: 'block', overflow: 'visible' }}>
      <path ref={ref} d={d} fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

/** Anillo de porcentaje animado. */
function Ring({ pct, size = 74, color }: { pct: number; size?: number; color: string }) {
  const [p, setP] = useState(0)
  useEffect(() => { const t = setTimeout(() => setP(pct), 150); return () => clearTimeout(t) }, [pct])
  const r = size / 2 - 6, c = 2 * Math.PI * r
  return (
    <svg width={size} height={size} style={{ display: 'block', transform: 'rotate(-90deg)' }}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={colors.surface2} strokeWidth={7} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={7} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(100, p) / 100)} style={{ transition: 'stroke-dashoffset 1s cubic-bezier(.3,.8,.3,1)' }} />
    </svg>
  )
}

const adhColor = (a: number) => (a >= 80 ? colors.green : a >= 60 ? colors.amber : colors.accent)
const kg = (v: number) => (Math.round(v * 10) / 10).toString().replace('.', ',')

interface PanelProps {
  profile: Profile
  onOpenForm: (f: FormLink) => void
  onOpenMetric: (m: MetricAction) => void
  onOpenWhatsApp: (msg: string) => void
  onAdherenceChange?: () => void
  onOpenWorkout?: (dayId: string | null) => void
  onOpenSettings: () => void
  onOpenTab: (tab: 'seguimiento' | 'entreno') => void
}

export default function Panel({ profile: p, onOpenForm, onOpenMetric, onOpenWhatsApp, onAdherenceChange, onOpenWorkout, onOpenSettings, onOpenTab }: PanelProps) {
  const [stats, setStats] = useState<AdherenceStats | null>(null)
  const [weights, setWeights] = useState<WeightLog[] | null>(null)
  const [lifts, setLifts] = useState<(LiftSummary & { name: string })[] | null>(null)
  const name = firstName(p.full_name)
  const showLifts = hasFeature(p, 'rutinas')
  const [realProg, setProg] = useState<Progreso | null>(null)
  const [demo, setDemoState] = useState(() => demoOn(p.id))
  const prog = realProg && demo ? applyDemo(realProg) : realProg
  const skin = useZeusRango(p.id)
  // Aviso de Zeus al entrar: tareas pendientes de hoy (una vez al día, en este dispositivo).
  const [reminder, setReminder] = useState<CalEvent[] | null>(null)
  const [resumen, setResumen] = useState<ResumenSemana | null>(null)
  useEffect(() => {
    const today = todayStr()
    const key = `ethos.recordatorio.${p.id}`
    let seenToday = false
    try { seenToday = localStorage.getItem(key) === today } catch { /* nada */ }
    if (seenToday) return
    let alive = true
    ;(async () => {
      // Si es su primera vez, va antes el tutorial: el aviso saldrá la próxima vez que entre.
      if (!(await tourSeen(p.id))) return
      const evs = await listEvents(p.id, today, today).catch(() => [] as CalEvent[])
      const pend = evs.filter((e) => !e.completed)
      if (alive && pend.length) {
        setReminder(pend)
        try { localStorage.setItem(key, today) } catch { /* nada */ }
      }
    })()
    return () => { alive = false }
  }, [p.id])
  const [showLogros, setShowLogros] = useState<false | { sel?: string }>(false)
  // Regalos de fidelidad: van dentro de los logros de Fidelidad.
  const [claims, setClaims] = useState<GiftClaim[]>([])
  useEffect(() => { listClaims(p.id).then(setClaims).catch(() => {}) }, [p.id])
  const giftState = (m: string) => { const c = claims.find((x) => x.milestone === m); return c ? (c.delivered ? 'delivered' as const : 'claimed' as const) : 'available' as const }
  const onClaimGift = async (m: string) => {
    // En modo demostración todo sale desbloqueado: solo se pide el regalo si lo está de verdad.
    if (!realProg?.logros.some((l) => l.gift === m && l.done)) { alert('Modo demostración: este regalo todavía no está desbloqueado de verdad.'); throw new Error('demo') }
    await claimGift(p.id, m as GiftClaim['milestone']); setClaims(await listClaims(p.id).catch(() => claims))
  }
  const [queue, setQueue] = useState<Celebracion[]>([])

  // Logros y rango. Lo nuevo desde la última vez se celebra con animación.
  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const data = await loadLogrosData(p)
        const pr = computeProgreso(data)
        // Resumen de la semana: el domingo, o el lunes si no lo vio (de la semana anterior).
        const wd = (new Date().getDay() + 6) % 7
        if (wd === 6 || wd === 0) {
          const ref = wd === 6 ? todayStr() : (() => { const d = new Date(); d.setDate(d.getDate() - 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` })()
          const r = resumenSemana(data, ref)
          const k = `ethos.resumen.${p.id}`
          let shown = false
          try { shown = localStorage.getItem(k) === r.monday } catch { /* nada */ }
          if (!shown && (r.total > 0 || r.pesoCambio != null || r.records > 0)) {
            setResumen(r)
            try { localStorage.setItem(k, r.monday) } catch { /* nada */ }
          }
        }
        if (!alive) return
        setProg(pr)
        const done = pr.logros.filter((l) => l.done)
        const seen = await getSeen(p.id)
        const q: Celebracion[] = []
        if (!seen) {
          // Primera vez: un único resumen, en vez de veinte animaciones seguidas.
          if (done.length) q.push({ kind: 'resumen', n: done.length, rango: pr.rango })
        } else {
          const fresh = done.filter((l) => !seen.logros.includes(l.id))
          // Primero los especiales (dorados) y como mucho 5 seguidos; el resto, en resumen.
          fresh.sort((a, b) => Number(b.cat === 'especial') - Number(a.cat === 'especial'))
          fresh.slice(0, 5).forEach((l) => q.push({ kind: 'logro', logro: l }))
          if (fresh.length > 5) q.push({ kind: 'resumen', n: done.length, rango: pr.rango })
          const before = RANGOS.findIndex((r) => r.id === seen.rango)
          if (RANGOS.findIndex((r) => r.id === pr.rango.id) > before) q.push({ kind: 'rango', rango: pr.rango, from: RANGOS[Math.max(0, before)], xp: pr.xp })
        }
        if (q.length) setQueue(q)
        saveSeen(p.id, { logros: done.map((l) => l.id), rango: pr.rango.id })
      } catch { /* sin logros: el panel sigue funcionando */ }
    })()
    return () => { alive = false }
  }, [p])

  useEffect(() => {
    getAdherenceStats(p.id).then(setStats).catch(() => {})
    listWeights(p.id).then(setWeights).catch(() => setWeights([]))
    if (showLifts) {
      getActiveRoutine(p.id).then(async (r) => {
        if (!r) { setLifts([]); return }
        const names = new Map<string, string>()
        for (const d of r.days) for (const i of d.items) if (i.exercise_id) names.set(i.exercise_id, i.exercise?.name ?? i.raw_name)
        const all = await liftSummaries(p.id, Array.from(names.keys()))
        setLifts(all.filter((l) => l.current > 0 && l.sessions.length > 0)
          .map((l) => ({ ...l, name: names.get(l.exercise_id) ?? '' }))
          .sort((a, b) => b.sessions.length - a.sessions.length || b.current - a.current)
          .slice(0, 4))
      }).catch(() => setLifts([]))
    }
  }, [p.id, showLifts])

  const z = zeusLine(stats, name)
  const topLift = showLifts && lifts && lifts.length ? lifts[0] : null
  const tip = TIPS[Math.floor(Date.now() / 86400000) % TIPS.length]
  const lastW = weights && weights.length ? weights[weights.length - 1].weight : p.current_weight
  const firstW = weights && weights.length ? weights[0].weight : null
  const wDelta = lastW != null && firstW != null ? lastW - firstW : null
  const toGoal = lastW != null && p.target_weight != null ? lastW - p.target_weight : null
  const dateTxt = new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })
  const dateCap = dateTxt.charAt(0).toUpperCase() + dateTxt.slice(1)

  return (
    <div>
      {/* saludo */}
      <div {...appear(0)}>
        <div className="t-h" style={{ fontSize: 24, fontWeight: 800, letterSpacing: -0.3 }}>Hola{name ? `, ${name}` : ''}</div>
        <div style={{ fontSize: 12.5, color: mut(0.5), marginTop: 2 }}>{dateCap}</div>
      </div>

      {/* Zeus: franja compacta */}
      <div className={`${appear(1).className} t-zeus`} style={{ ...appear(1).style, ...card, marginTop: 12, position: 'relative', overflow: 'hidden', border: '1px solid rgba(225,6,0,0.45)', display: 'flex', alignItems: 'flex-end', gap: 6, padding: '10px 12px 0 2px', background: 'radial-gradient(circle at 12% 90%, rgba(225,6,0,0.2), transparent 55%), #111' }}>
        <div className="zeus-pop" style={{ flex: 'none', marginBottom: -6 }}><div className="zeus-float"><Zeus expresion={z.expresion} pose={z.pose} rango={skin} size={skin === 'olimpico' ? 84 : 72} /></div></div>
        <div className="bubble-in" style={{ flex: 1, minWidth: 0, paddingBottom: 12, animationDelay: '.35s' }}><ZeusBubble style={{ fontSize: 12.5, padding: '9px 12px' }}>{z.text}</ZeusBubble></div>
      </div>

      {/* lo de hoy */}
      <div {...appear(2)}>
        <div id="hoy-tareas" style={{ marginTop: 14 }}>
          <Hoy clientId={p.id} onOpenForm={onOpenForm} onOpenMetric={onOpenMetric} onOpenWhatsApp={onOpenWhatsApp} onDone={() => { onAdherenceChange?.(); getAdherenceStats(p.id).then(setStats).catch(() => {}) }} onOpenWorkout={onOpenWorkout} />
        </div>
      </div>

      {/* progreso */}
      <div {...appear(3)}><div style={{ ...label, margin: '6px 4px 9px' }}>TU PROGRESO</div></div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <button onClick={() => onOpenTab('seguimiento')} className={appear(4).className} style={{ ...appear(4).style, ...card, padding: '14px 14px 12px', textAlign: 'left', color: colors.text, fontFamily: 'inherit', cursor: 'pointer' }}>
          <div style={label}>PESO</div>
          <div style={{ fontSize: 26, fontWeight: 800, marginTop: 6, letterSpacing: -0.5 }}>
            {lastW != null ? <><CountUp value={lastW} decimals={1} /><span style={{ fontSize: 13, fontWeight: 600, color: mut(0.5) }}> kg</span></> : '—'}
          </div>
          <div style={{ fontSize: 11, marginTop: 2, fontWeight: 600, color: wDelta == null ? mut(0.4) : mut(0.6) }}>
            {wDelta != null && weights && weights.length > 1 ? `${wDelta > 0 ? '+' : ''}${kg(wDelta)} kg desde el inicio` : 'Registra tu peso'}
          </div>
          <div style={{ marginTop: 8 }}><Spark values={(weights ?? []).slice(-20).map((w) => w.weight)} /></div>
          {toGoal != null && <div style={{ fontSize: 10.5, color: mut(0.45), marginTop: 6 }}>{Math.abs(toGoal) < 0.1 ? '¡Objetivo alcanzado!' : `Faltan ${kg(Math.abs(toGoal))} kg para ${kg(p.target_weight!)} kg`}</div>}
        </button>
        <div className={appear(5).className} style={{ ...appear(5).style, ...card, padding: '14px 14px 12px' }}>
          <div style={label}>CUMPLIMIENTO</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8 }}>
            <div style={{ position: 'relative', flex: 'none' }}>
              <Ring pct={stats?.weekPct ?? 0} color={adhColor(stats?.weekPct ?? 0)} size={70} />
              <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, fontWeight: 800 }}>{stats ? <><CountUp value={stats.weekPct} />%</> : '—'}</div>
            </div>
            <div style={{ fontSize: 11, color: mut(0.5), lineHeight: 1.35 }}>esta<br />semana</div>
          </div>
          <div style={{ marginTop: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: mut(0.5), marginBottom: 4 }}><span>Plan completo</span><b style={{ color: adhColor(stats?.planPct ?? 0) }}>{stats ? `${stats.planPct}%` : '—'}</b></div>
            <Bar pct={stats?.planPct ?? 0} color={adhColor(stats?.planPct ?? 0)} />
          </div>
        </div>
      </div>

      {/* logros y fuerza, en tarjetas como el peso */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 10 }}>
        {prog && (
          <button onClick={() => setShowLogros({})} className={appear(6).className} style={{ ...appear(6).style, ...card, padding: '14px 14px 12px', textAlign: 'left', color: colors.text, fontFamily: 'inherit', cursor: 'pointer', position: 'relative', overflow: 'hidden', border: '1px solid rgba(var(--gold-rgb),0.3)', gridColumn: topLift ? undefined : '1 / -1' }}>
            <div style={{ ...label, color: 'var(--gold)' }}>RANGO</div>
            <div style={{ position: 'absolute', right: 6, top: 6 }}><Zeus rango={skin} expresion="feliz" size={skin === 'olimpico' ? 50 : 42} /></div>
            <div style={{ fontSize: 22, fontWeight: 800, marginTop: 6, letterSpacing: -0.4, paddingRight: 34 }}>{prog.rango.name}</div>
            <div style={{ fontSize: 11, marginTop: 2, fontWeight: 600, color: mut(0.6) }}>{prog.done}/{TOTAL_LOGROS} logros</div>
            <div style={{ marginTop: 12 }}><Bar pct={prog.pct * 100} color="#F5C542" /></div>
            <div style={{ fontSize: 10.5, color: mut(0.45), marginTop: 6 }}>{prog.next ? `${(prog.next.xp - prog.xp).toLocaleString('es-ES')} rayos para ${prog.next.name}` : 'Rango máximo'}</div>
          </button>
        )}
        {topLift && (
          <button onClick={() => onOpenTab('entreno')} className={appear(7).className} style={{ ...appear(7).style, ...card, padding: '14px 14px 12px', textAlign: 'left', color: colors.text, fontFamily: 'inherit', cursor: 'pointer', gridColumn: prog ? undefined : '1 / -1' }}>
            <div style={label}>FUERZA · RM</div>
            <div style={{ fontSize: 22, fontWeight: 800, marginTop: 6, letterSpacing: -0.4 }}><CountUp value={topLift.current} /><span style={{ fontSize: 12, color: mut(0.5), fontWeight: 600 }}> kg</span></div>
            <div style={{ fontSize: 11, marginTop: 2, fontWeight: 600, color: mut(0.6), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{topLift.name}</div>
            <div style={{ marginTop: 8 }}><Spark values={topLift.sessions.slice(-12).map((x) => x.e1rm)} color={topLift.delta >= 0 ? colors.green : '#f5a99f'} /></div>
            <div style={{ fontSize: 10.5, marginTop: 4, fontWeight: 700, color: Math.round(topLift.delta) ? (topLift.delta > 0 ? colors.green : '#f5a99f') : mut(0.45) }}>{Math.round(topLift.delta) ? `${topLift.delta > 0 ? '▲' : '▼'} ${Math.abs(Math.round(topLift.delta))} kg última sesión` : `${lifts!.length > 1 ? `y ${lifts!.length - 1} ejercicios más` : 'Sigue sumando'}`}</div>
          </button>
        )}
      </div>

      {/* clasificación del mes */}
      <RankingCliente className={appear(8).className} style={{ ...appear(8).style, marginTop: 10 }} />

      {/* regalo de fidelidad pendiente de solicitar */}
      {(() => {
        const g = realProg?.logros.find((l) => l.gift && l.done && giftState(l.gift) === 'available')
        if (!g) return null
        return (
          <button onClick={() => setShowLogros({ sel: g.id })} className="pn-in" style={{ width: '100%', marginTop: 10, display: 'flex', alignItems: 'center', gap: 12, background: 'linear-gradient(135deg, rgba(225,6,0,0.22), #111 70%)', border: '1px solid rgba(225,6,0,0.5)', borderRadius: 16, padding: '12px 14px', color: colors.text, fontFamily: 'inherit', cursor: 'pointer', textAlign: 'left' }}>
            <span style={{ fontSize: 26, animation: 'pr-pulse 1.6s ease-in-out infinite' }}>🎁</span>
            <span style={{ flex: 1 }}>
              <span style={{ display: 'block', fontSize: 13.5, fontWeight: 800 }}>¡Tienes un regalo por solicitar!</span>
              <span style={{ display: 'block', fontSize: 11.5, color: mut(0.6), marginTop: 1 }}>{g.title} · tócalo para pedirlo</span>
            </span>
            <span style={{ color: mut(0.5), fontSize: 18 }}>›</span>
          </button>
        )
      })()}

      {/* consejo */}
      <div {...appear(9)}><div style={{ marginTop: 16 }}><ZeusTip text={tip} /></div></div>

      {/* perfil completo */}
      <button onClick={onOpenSettings} className={appear(9).className} style={{ ...appear(9).style, ...card, width: '100%', marginTop: 10, padding: '13px 15px', display: 'flex', alignItems: 'center', gap: 12, color: colors.text, fontFamily: 'inherit', cursor: 'pointer', textAlign: 'left' }}>
        <div style={{ width: 38, height: 38, borderRadius: '50%', flex: 'none', background: 'linear-gradient(135deg,#db1809,#7a0d04)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, fontWeight: 700 }}>
          {(p.full_name ?? '·').trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('')}
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 13.5, fontWeight: 700 }}>Mi perfil</div>
          <div style={{ fontSize: 11.5, color: mut(0.5), marginTop: 1 }}>Tus datos, lesiones y objetivo, en Ajustes</div>
        </div>
        <span style={{ color: mut(0.4), fontSize: 18 }}>›</span>
      </button>

      {showLogros && prog && <LogrosScreen prog={prog} uid={p.id} canDemo={p.beta === true} demo={demo} onDemo={(v) => { setDemo(p.id, v); setDemoState(v) }} onClose={() => setShowLogros(false)} initialSel={showLogros.sel} giftState={giftState} onClaimGift={onClaimGift} />}
      {reminder && (
        <Recordatorio name={name} tasks={reminder} skin={skin} onClose={() => setReminder(null)} onGo={() => { setReminder(null); setTimeout(() => document.getElementById('hoy-tareas')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80) }} />
      )}
      {!reminder && resumen && <Resumen r={resumen} skin={skin} name={name} onClose={() => setResumen(null)} />}
      {!reminder && !resumen && queue.length > 0 && <LogroUnlock item={queue[0]} remaining={queue.length - 1} onNext={() => setQueue((q) => q.slice(1))} giftState={giftState} onClaimGift={onClaimGift} />}
    </div>
  )
}

/** Resumen de la semana con el comentario de Zeus. */
function Resumen({ r, skin, name, onClose }: { r: ResumenSemana; skin: ReturnType<typeof useZeusRango>; name: string; onClose: () => void }) {
  const good = (r.pesoBueno !== false) && (r.total === 0 || r.pct >= 60)
  const n1 = (v: number) => (Math.round(Math.abs(v) * 10) / 10).toString().replace('.', ',')
  const tiles: [string, string, string | undefined][] = [
    ['PESO', r.pesoCambio == null ? '—' : `${r.pesoCambio > 0 ? '+' : r.pesoCambio < 0 ? '−' : ''}${n1(r.pesoCambio)} kg`, r.pesoBueno === true ? colors.green : r.pesoBueno === false ? '#f5a99f' : undefined],
    ['RÉCORDS', String(r.records), r.records ? colors.green : undefined],
    ['PLAN', r.total ? `${r.pct} %` : '—', r.total ? adhColor(r.pct) : undefined],
    ['RAYOS', `+${r.rayos}`, 'var(--gold)'],
  ]
  return (
    <div onClick={onClose} role="dialog" aria-label="Resumen de la semana" style={{ position: 'fixed', inset: 0, zIndex: 450, background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(14px)', WebkitBackdropFilter: 'blur(14px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, animation: 'lu-bg .25s ease-out both' }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: 360, animation: 'modal-pop .35s cubic-bezier(.2,.9,.3,1.15) both' }}>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: -24, position: 'relative', zIndex: 1 }}>
          <div className="zeus-pop"><div className="zeus-float"><Zeus rango={skin} expresion={good ? 'feliz' : 'guino'} pose={good ? 'victoria' : 'reposo'} size={skin === 'olimpico' ? 140 : 120} /></div></div>
        </div>
        <div style={{ background: colors.surface1, border: '1px solid rgba(var(--gold-rgb),0.45)', borderRadius: 22, padding: '32px 16px 16px', boxShadow: '0 20px 60px rgba(0,0,0,0.6), 0 0 40px rgba(var(--gold-rgb),0.12)' }}>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 10.5, letterSpacing: 1.6, fontWeight: 800, color: 'var(--gold)' }}>RESUMEN DE TU SEMANA</div>
            <div style={{ fontSize: 19, fontWeight: 900, marginTop: 4 }}>{good ? '¡Buena semana' : '¡Semana superada'}{name ? `, ${name}` : ''}!</div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 6, marginTop: 14 }}>
            {tiles.map(([l, v, c]) => (
              <div key={l} style={{ background: colors.surface2, borderRadius: 12, padding: '9px 4px', textAlign: 'center' }}>
                <div style={{ fontSize: 15, fontWeight: 900, color: c ?? colors.text }}>{v}</div>
                <div style={{ fontSize: 9, letterSpacing: 0.8, fontWeight: 700, color: mut(0.45), marginTop: 2 }}>{l}</div>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 12 }}><ZeusBubble tail="none" style={{ fontSize: 13 }}>{r.texto}</ZeusBubble></div>
          <button onClick={onClose} style={{ width: '100%', marginTop: 14, background: colors.accent, color: '#fff', border: 'none', borderRadius: 13, padding: 13, fontFamily: 'inherit', fontSize: 14.5, fontWeight: 800, cursor: 'pointer' }}>¡A por la siguiente!</button>
        </div>
      </div>
    </div>
  )
}

/** Aviso central de Zeus con las tareas pendientes del día. */
function Recordatorio({ name, tasks, skin, onClose, onGo }: { name: string; tasks: CalEvent[]; skin: ReturnType<typeof useZeusRango>; onClose: () => void; onGo: () => void }) {
  const n = tasks.length
  const hasWorkout = tasks.some((t) => t.type === 'entreno')
  return (
    <div onClick={onClose} role="dialog" aria-label="Tareas de hoy" style={{ position: 'fixed', inset: 0, zIndex: 450, background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(14px)', WebkitBackdropFilter: 'blur(14px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, animation: 'lu-bg .25s ease-out both' }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: 360, position: 'relative', animation: 'modal-pop .35s cubic-bezier(.2,.9,.3,1.15) both' }}>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: -26, position: 'relative', zIndex: 1 }}>
          <div className="zeus-pop"><div className="zeus-float"><Zeus rango={skin} expresion={hasWorkout ? 'motivado' : 'guino'} pose={hasWorkout ? 'rayo' : 'reposo'} size={skin === 'olimpico' ? 150 : 128} /></div></div>
        </div>
        <div style={{ background: colors.surface1, border: '1px solid rgba(225,6,0,0.45)', borderRadius: 22, padding: '34px 18px 16px', boxShadow: '0 20px 60px rgba(0,0,0,0.6), 0 0 40px rgba(225,6,0,0.15)' }}>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 10.5, letterSpacing: 1.6, fontWeight: 800, color: '#FF5A4E' }}>ZEUS TE RECUERDA</div>
            <div style={{ fontSize: 19, fontWeight: 900, marginTop: 4, lineHeight: 1.2 }}>{name ? `${name}, hoy` : 'Hoy'} tienes {n} {n === 1 ? 'tarea' : 'tareas'}</div>
            <div style={{ fontSize: 12.5, color: mut(0.55), marginTop: 4 }}>{hasWorkout ? 'Y una de ellas es entrenar. Sin excusas.' : 'Pocas cosas, pero cuentan.'}</div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 14 }}>
            {tasks.slice(0, 5).map((t) => {
              const cfg = EVENT_TYPES[t.type as EventType]
              return (
                <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 10, background: colors.surface2, borderRadius: 12, padding: '10px 12px' }}>
                  <span style={{ width: 9, height: 9, borderRadius: 999, background: cfg?.color ?? colors.accent, boxShadow: `0 0 8px ${cfg?.color ?? colors.accent}`, flex: 'none' }} />
                  <span style={{ flex: 1, fontSize: 13.5, fontWeight: 600, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.title || cfg?.label || 'Tarea'}</span>
                  {t.time && <span style={{ fontSize: 11.5, color: mut(0.5) }}>{t.time}</span>}
                </div>
              )
            })}
            {n > 5 && <div style={{ fontSize: 11.5, color: mut(0.45), textAlign: 'center' }}>y {n - 5} más</div>}
          </div>
          <button onClick={onGo} style={{ width: '100%', marginTop: 14, background: colors.accent, color: '#fff', border: 'none', borderRadius: 13, padding: 13, fontFamily: 'inherit', fontSize: 14.5, fontWeight: 800, cursor: 'pointer', boxShadow: '0 10px 24px rgba(var(--accent-rgb),0.35)' }}>¡Vamos a por ello!</button>
          <button onClick={onClose} style={{ width: '100%', marginTop: 6, background: 'none', color: mut(0.55), border: 'none', padding: 8, fontFamily: 'inherit', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>Luego lo miro</button>
        </div>
      </div>
    </div>
  )
}

function Bar({ pct, color }: { pct: number; color: string }) {
  const [w, setW] = useState(0)
  useEffect(() => { const t = setTimeout(() => setW(pct), 200); return () => clearTimeout(t) }, [pct])
  return (
    <div style={{ height: 6, background: colors.surface2, borderRadius: 999, overflow: 'hidden' }}>
      <div style={{ width: `${Math.min(100, w)}%`, height: '100%', background: color, borderRadius: 999, transition: 'width 1s cubic-bezier(.3,.8,.3,1)' }} />
    </div>
  )
}
