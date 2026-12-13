import { useEffect, useMemo, useRef, useState } from 'react'
import { colors, mut } from '../../theme'
import { listWeights, type Profile, type WeightLog } from '../../lib/db'
import { getAdherenceStats, type AdherenceStats, type FormLink, type MetricAction } from '../../lib/events'
import { getActiveRoutine, liftSummaries, type LiftSummary } from '../../lib/routines'
import { hasFeature } from '../../lib/features'
import Zeus, { ZeusBubble, ZeusTip, type ZeusExpresion, type ZeusPose } from '../zeus/Zeus'
import RegalosFidelidad from './RegalosFidelidad'
import { applyDemo, demoOn, getSeen, loadProgreso, saveSeen, setDemo, RANGOS, type Progreso } from '../../lib/logros'
import { useZeusRango } from '../zeus/useZeusRango'
import LogroUnlock, { type Celebracion } from '../logros/LogroUnlock'
import LogrosScreen, { RangoCard } from '../logros/LogrosScreen'
import Hoy from './Hoy'

// ============================================================
//  INICIO (cliente) · panel con el resumen de su progreso
// ============================================================
// Sustituye a la antigua pantalla "Perfil" para las cuentas con la función
// "experiencia". Los datos personales completos pasan a Ajustes → Mi perfil.

const card: React.CSSProperties = { background: colors.surface1, border: '1px solid rgba(255,255,255,0.06)', borderRadius: 16 }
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
  const [showLogros, setShowLogros] = useState(false)
  const [queue, setQueue] = useState<Celebracion[]>([])

  // Logros y rango. Lo nuevo desde la última vez se celebra con animación.
  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const pr = await loadProgreso(p)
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
          if (RANGOS.findIndex((r) => r.id === pr.rango.id) > before) q.push({ kind: 'rango', rango: pr.rango })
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
        <div style={{ fontSize: 24, fontWeight: 800, letterSpacing: -0.3 }}>Hola{name ? `, ${name}` : ''}</div>
        <div style={{ fontSize: 12.5, color: mut(0.5), marginTop: 2 }}>{dateCap}</div>
      </div>

      {/* Zeus */}
      <div className={appear(1).className} style={{ ...appear(1).style, ...card, marginTop: 14, position: 'relative', overflow: 'hidden', border: '1px solid rgba(225,6,0,0.55)', boxShadow: '0 0 28px rgba(225,6,0,0.18)', minHeight: 196 }}>
        <div style={{ position: 'absolute', left: -46, top: 8, width: 230, height: 230, borderRadius: '50%', background: 'radial-gradient(circle, rgba(225,6,0,0.22) 0%, rgba(225,6,0,0.06) 55%, transparent 70%)' }} />
        <div style={{ position: 'absolute', left: 4, bottom: -8 }}>
          <div className="zeus-pop"><div className="zeus-float"><Zeus expresion={z.expresion} pose={z.pose} rango={skin} size={skin === 'olimpico' ? 168 : 150} /></div></div>
        </div>
        <div style={{ marginLeft: 150, padding: '16px 14px 14px 4px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', minHeight: 196, gap: 12 }}>
          <div className="bubble-in" style={{ animationDelay: '.45s' }}><ZeusBubble>{z.text}</ZeusBubble></div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ ...label, fontSize: 10 }}>ESTA SEMANA</div>
            <div style={{ fontSize: 30, fontWeight: 800, color: '#FF5A4E', lineHeight: 1.05, letterSpacing: -0.5 }}>
              {stats ? <><CountUp value={stats.weekCompleted} /><span style={{ fontSize: 17, color: mut(0.45) }}> / {stats.weekTotal}</span></> : '—'}
            </div>
            <div style={{ fontSize: 10.5, color: mut(0.45), marginTop: 1 }}>tareas hechas</div>
          </div>
        </div>
      </div>

      {/* rango y logros */}
      {prog && <RangoCard prog={prog} skin={skin} onOpen={() => setShowLogros(true)} className={appear(2).className} style={{ ...appear(2).style, marginTop: 12 }} />}

      {/* lo de hoy */}
      <div {...appear(2)}>
        <div style={{ marginTop: 16 }}>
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

      {/* fuerza */}
      {showLifts && lifts && lifts.length > 0 && (
        <button onClick={() => onOpenTab('entreno')} className={appear(6).className} style={{ ...appear(6).style, ...card, width: '100%', marginTop: 10, padding: '14px 14px 6px', textAlign: 'left', color: colors.text, fontFamily: 'inherit', cursor: 'pointer', display: 'block' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <div style={label}>FUERZA · RM ESTIMADO</div>
            <span style={{ fontSize: 11, color: colors.accent, fontWeight: 700 }}>Ver entreno ›</span>
          </div>
          {lifts.map((l, i) => (
            <div key={l.exercise_id} style={{ display: 'grid', gridTemplateColumns: '1fr 70px 66px', gap: 10, alignItems: 'center', padding: '10px 0', borderTop: i ? '1px solid rgba(255,255,255,0.05)' : 'none', marginTop: i ? 0 : 6 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{l.name}</div>
                <div style={{ fontSize: 10.5, color: mut(0.4), marginTop: 1 }}>{l.sessions.length} {l.sessions.length === 1 ? 'sesión' : 'sesiones'}</div>
              </div>
              <Spark values={l.sessions.slice(-12).map((s) => s.e1rm)} color={l.delta >= 0 ? colors.green : '#f5a99f'} width={70} height={26} />
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: 15, fontWeight: 800 }}><CountUp value={l.current} decimals={0} /><span style={{ fontSize: 10.5, color: mut(0.45), fontWeight: 600 }}> kg</span></div>
                {Math.round(l.delta) !== 0 && <div style={{ fontSize: 10, fontWeight: 700, color: l.delta > 0 ? colors.green : '#f5a99f' }}>{l.delta > 0 ? '▲' : '▼'} {Math.abs(Math.round(l.delta))} kg</div>}
              </div>
            </div>
          ))}
        </button>
      )}

      {/* regalos */}
      <div {...appear(7)}><RegalosFidelidad clientId={p.id} startISO={p.start_date ?? p.created_at} /></div>

      {/* consejo */}
      <div {...appear(8)}><div style={{ marginTop: 16 }}><ZeusTip text={tip} /></div></div>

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

      {showLogros && prog && <LogrosScreen prog={prog} uid={p.id} canDemo={p.beta === true} demo={demo} onDemo={(v) => { setDemo(p.id, v); setDemoState(v) }} onClose={() => setShowLogros(false)} />}
      {queue.length > 0 && <LogroUnlock item={queue[0]} remaining={queue.length - 1} onNext={() => setQueue((q) => q.slice(1))} />}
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
