import { useEffect, useState } from 'react'
import { colors, mut } from '../../theme'
import { listWeights, type Profile, type WeightLog } from '../../lib/db'
import { EVENT_TYPES, getAdherenceStats, listEvents, todayStr, type AdherenceStats, type CalEvent, type EventType, type FormLink, type MetricAction } from '../../lib/events'
import { getActiveRoutine, liftSummaries, type LiftSummary } from '../../lib/routines'
import { hasFeature } from '../../lib/features'
import Zeus, { ZeusBubble, type ZeusExpresion, type ZeusPose } from '../zeus/Zeus'
import { claimGift, listClaims, type GiftClaim } from '../../lib/gifts'
import { tourSeen } from './Tutorial'
import { applyDemo, computeProgreso, demoOn, getSeen, loadLogrosData, resumenSemana, saveSeen, setDemo, RANGOS, type Progreso, type ResumenSemana } from '../../lib/logros'
import { useZeusRango } from '../zeus/useZeusRango'
import LogroUnlock, { type Celebracion } from '../logros/LogroUnlock'
import LogrosScreen from '../logros/LogrosScreen'
import { CAMINO_EVENT } from '../fx/RankAscenso'
import { RankingCliente } from '../logros/Ranking'
import { TOTAL_LOGROS } from '../../lib/logros'
import Hoy from './Hoy'

// ============================================================
//  INICIO (cliente) · panel con el resumen de su progreso
// ============================================================
// Sustituye a la antigua pantalla "Perfil" para las cuentas con la función
// "experiencia". Los datos personales completos pasan a Ajustes → Mi perfil.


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


/** Mini-gráfica del rediseño (se dibuja al entrar). */
function NxSpark({ values, acc }: { values: number[]; acc?: boolean }) {
  if (values.length < 2) return <div style={{ height: 26 }} />
  const min = Math.min(...values), max = Math.max(...values), span = max - min || 1
  const pts = values.map((v, i) => [2 + (i / (values.length - 1)) * 68, 23 - ((v - min) / span) * 20] as const)
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')
  const [lx, ly] = pts[pts.length - 1]
  return <svg className={`nx-spark${acc ? ' acc' : ''}`} viewBox="0 0 72 26" aria-hidden="true"><path d={d} pathLength={140} /><circle cx={lx} cy={ly} r={2.6} /></svg>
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
  const [showLogros, setShowLogros] = useState<false | { sel?: string; camino?: boolean }>(false)
  // «Ver el camino al Olimpo» desde la animación de ascenso (si los logros no están abiertos).
  useEffect(() => { const f = () => setShowLogros((v) => v || { camino: true }); window.addEventListener(CAMINO_EVENT, f); return () => window.removeEventListener(CAMINO_EVENT, f) }, [])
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

  const initials = (p.full_name ?? '·').trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('')
  const ROM = ['I', 'II', 'III', 'IV', 'V', 'VI']
  const rIdx = prog ? RANGOS.findIndex((r) => r.id === prog.rango.id) : 0
  const cell: React.CSSProperties = { padding: '14px 16px', textAlign: 'left', color: colors.text, fontFamily: 'inherit', background: 'none', border: 0, cursor: 'pointer', minWidth: 0 }
  const line = '1px solid var(--nx-line)'
  const gift = realProg?.logros.find((l) => l.gift && l.done && giftState(l.gift) === 'available')

  // Rediseño 2026-12: menos tarjetas, listas finas y rango en tarjeta griega.
  return (
    <>
    <div className="nx-in" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* saludo */}
      <div>
        <div className="nx-sub">{dateCap}</div>
        <h1 className="nx-h1 t-h">Hola{name ? `, ${name}` : ''}</h1>
      </div>

      {/* Zeus habla y asoma a la derecha */}
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10 }}>
        <div className="nx-bubble" style={{ flex: 1 }}><b>Zeus:</b> {z.text}</div>
        <div className="zeus-pop" style={{ flex: 'none' }}><div className="zeus-float"><Zeus expresion={z.expresion} pose={z.pose} rango={skin} size={skin === 'olimpico' ? 84 : 74} /></div></div>
      </div>

      {/* lo de hoy */}
      <div id="hoy-tareas" style={{ marginBottom: -18 }}>
        <Hoy clientId={p.id} onOpenForm={onOpenForm} onOpenMetric={onOpenMetric} onOpenWhatsApp={onOpenWhatsApp} onDone={() => { onAdherenceChange?.(); getAdherenceStats(p.id).then(setStats).catch(() => {}) }} onOpenWorkout={onOpenWorkout} />
      </div>

      {/* rango en tarjeta griega */}
      {prog && (
        <button className="nx-rank" aria-label={`Tu rango: ${prog.rango.name}. Ver logros`} onClick={() => setShowLogros({})} style={{ width: '100%', textAlign: 'left', color: colors.text, fontFamily: 'inherit', cursor: 'pointer' }}>
          <div className="z zeus-float"><Zeus rango={skin} expresion="feliz" size={78} /></div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="k">Rango {ROM[rIdx]} de VI</div>
            <div className="n t-h">{prog.rango.name}</div>
            <div className="nx-bar" role="progressbar" aria-valuenow={Math.round(prog.pct * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Progreso de rango"><i style={{ width: `${Math.min(100, prog.pct * 100)}%` }} /></div>
            <div className="m"><b>{prog.done}/{TOTAL_LOGROS} logros</b> · {prog.xp.toLocaleString('es-ES')} ⚡ · {prog.next ? `${(prog.next.xp - prog.xp).toLocaleString('es-ES')} para ${prog.next.name}` : 'Rango máximo'}</div>
          </div>
        </button>
      )}

      {/* progreso: una tarjeta dividida */}
      <div>
        <div className="nx-lbl" style={{ marginBottom: 10 }}>Tu progreso</div>
        <div className="nx-card" style={{ padding: 0, display: 'grid', gridTemplateColumns: '1fr 1fr', overflow: 'hidden' }}>
          <button onClick={() => onOpenTab('seguimiento')} style={{ ...cell, borderRight: line, borderBottom: line }}>
            <div className="nx-lbl">Peso</div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 4, marginTop: 6 }}>
              <b className="nx-num" style={{ fontSize: 26, fontWeight: 800 }}>{lastW != null ? <CountUp value={lastW} decimals={1} /> : '—'}</b>{lastW != null && <span className="nx-sub">kg</span>}
            </div>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: wDelta != null && weights && weights.length > 1 ? (toGoal == null ? mut(0.6) : Math.abs(lastW! - p.target_weight!) <= Math.abs(firstW! - p.target_weight!) ? colors.green : '#f5a99f') : mut(0.45) }}>
              {wDelta != null && weights && weights.length > 1 ? `${wDelta > 0 ? '+' : wDelta < 0 ? '−' : ''}${kg(Math.abs(wDelta))} kg desde el inicio` : 'Registra tu peso'}
            </div>
            <div style={{ marginTop: 8 }}><NxSpark values={(weights ?? []).slice(-20).map((w) => w.weight)} acc /></div>
            {toGoal != null && <div className="nx-sub" style={{ fontSize: 11 }}>{Math.abs(toGoal) < 0.1 ? '¡Objetivo alcanzado!' : `Faltan ${kg(Math.abs(toGoal))} kg para ${kg(p.target_weight!)} kg`}</div>}
          </button>
          <div style={{ ...cell, cursor: 'default', borderBottom: line }}>
            <div className="nx-lbl">Cumplimiento</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 8 }}>
              <div className="nx-ring" style={{ ['--p' as string]: stats?.weekPct ?? 0, ['--sz' as string]: '62px' }}><div><b>{stats ? `${stats.weekPct}%` : '—'}</b></div></div>
              <span className="nx-sub" style={{ fontSize: 11.5 }}>esta<br />semana</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginTop: 10 }}><span className="nx-sub" style={{ fontSize: 11 }}>Plan completo</span><b style={{ color: adhColor(stats?.planPct ?? 0) }}>{stats ? `${stats.planPct}%` : '—'}</b></div>
            <div className="nx-bar green" style={{ height: 4, marginTop: 5 }}><i style={{ width: `${Math.min(100, stats?.planPct ?? 0)}%`, background: adhColor(stats?.planPct ?? 0) }} /></div>
          </div>
          {topLift ? (
            <button onClick={() => onOpenTab('entreno')} style={{ ...cell, borderRight: line }}>
              <div className="nx-lbl">Fuerza · RM</div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 4, marginTop: 6 }}><b className="nx-num" style={{ fontSize: 26, fontWeight: 800 }}><CountUp value={topLift.current} /></b><span className="nx-sub">kg</span></div>
              <div className="nx-sub" style={{ fontSize: 11.5, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{topLift.name}</div>
              <div style={{ marginTop: 6 }}><NxSpark values={topLift.sessions.slice(-12).map((x) => x.e1rm)} /></div>
              <div style={{ fontSize: 11, fontWeight: 800, color: topLift.trend?.dir === 'up' ? colors.green : topLift.trend?.dir === 'down' ? '#f5a99f' : mut(0.45) }}>{topLift.trend && topLift.trend.dir !== 'same' ? `${topLift.trend.dir === 'up' ? '▲' : '▼'} ${topLift.trend.label} vs anterior` : `${lifts!.length > 1 ? `y ${lifts!.length - 1} ejercicios más` : 'Sigue sumando'}`}</div>
            </button>
          ) : (
            <button onClick={() => onOpenTab('seguimiento')} style={{ ...cell, borderRight: line }}>
              <div className="nx-lbl">Seguimiento</div>
              <div style={{ fontSize: 14, fontWeight: 700, marginTop: 8 }}>Tu evolución</div>
              <div className="nx-sub" style={{ fontSize: 11.5, marginTop: 2 }}>Peso, medidas y fotos</div>
            </button>
          )}
          <button onClick={() => setShowLogros({})} disabled={!prog} style={{ ...cell, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
            <div className="nx-lbl" style={{ width: '100%' }}>Logros <span className="nx-chev">›</span></div>
            <b className="nx-num" style={{ fontSize: 26, fontWeight: 800 }}>{prog ? prog.done : '—'}<span className="nx-sub" style={{ fontSize: 14 }}>/{TOTAL_LOGROS}</span></b>
            {prog && prog.done >= TOTAL_LOGROS ? <span className="nx-tag">★ Colección completa</span> : <span className="nx-tag">★ {prog ? TOTAL_LOGROS - prog.done : '·'} por ganar</span>}
            <span className="nx-sub" style={{ fontSize: 11 }}>{prog ? prog.xp.toLocaleString('es-ES') : '—'} ⚡ rayos</span>
          </button>
        </div>
      </div>

      {/* clasificación del mes */}
      <RankingCliente />

      {/* regalo de fidelidad pendiente de solicitar */}
      {gift && (
        <button className="nx-row" onClick={() => setShowLogros({ sel: gift.id })} style={{ borderRadius: 20, padding: '14px 16px', border: 0, background: 'linear-gradient(110deg,var(--rk),color-mix(in srgb,var(--rk) 55%,#000))', color: 'var(--rk-ink)' }}>
          <span className="nx-tile" style={{ background: 'rgba(0,0,0,.22)', fontSize: 20, animation: 'pr-pulse 1.6s ease-in-out infinite' }}>🎁</span>
          <span className="t"><b>¡Tienes un regalo por solicitar!</b><span style={{ color: 'inherit', opacity: 0.8 }}>{gift.title} · tócalo para pedirlo</span></span>
          <span style={{ fontWeight: 800 }}>›</span>
        </button>
      )}

      {/* consejo de Zeus */}
      <div className="nx-zeusrow">
        <div className="nx-zc"><Zeus rango={skin} expresion="guino" size={46} /></div>
        <div><div className="k">Consejo de Zeus</div><p>{tip}</p></div>
      </div>

      {/* perfil completo */}
      <button className="nx-row" onClick={onOpenSettings} style={{ borderTop: line }}>
        <span className="nx-tile on" style={{ borderRadius: '50%' }}>{initials}</span>
        <span className="t"><b>Mi perfil</b><span>Tus datos, lesiones y objetivo, en Ajustes</span></span>
        <span className="nx-chev">›</span>
      </button>

    </div>
      {showLogros && prog && <LogrosScreen prog={prog} uid={p.id} canDemo={p.beta === true} demo={demo} onDemo={(v) => { setDemo(p.id, v); setDemoState(v) }} onClose={() => setShowLogros(false)} initialSel={showLogros.sel} initialCamino={showLogros.camino} giftState={giftState} onClaimGift={onClaimGift} />}
      {reminder && (
        <Recordatorio name={name} tasks={reminder} skin={skin} onClose={() => setReminder(null)} onGo={() => { setReminder(null); setTimeout(() => document.getElementById('hoy-tareas')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80) }} />
      )}
      {!reminder && resumen && <Resumen r={resumen} skin={skin} name={name} onClose={() => setResumen(null)} />}
      {!reminder && !resumen && queue.length > 0 && <LogroUnlock item={queue[0]} remaining={queue.length - 1} onNext={() => setQueue((q) => q.slice(1))} giftState={giftState} onClaimGift={onClaimGift} />}
    </>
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

