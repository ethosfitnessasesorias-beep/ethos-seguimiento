import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { colors, mut } from '../../theme'
import { deletePerimeter, deleteStep, deleteWeight, listPerimeters, listSteps, listWeights, PERIMETER_FIELDS, type PerimeterLog, type Profile, type StepLog, type WeightLog } from '../../lib/db'
import type { MetricAction } from '../../lib/events'
import { supabase } from '../../lib/supabase'
import { fullDate, perimeterRows, perimeterSeries, weightSeries } from '../../lib/metrics'
import { compositionSeries } from '../../lib/composition'
import { COMP_KEYS, compMsg, fatMsg, goalOf, perimFieldMsg, perimMsg, photosMsg, stepsMsg, weightMsg, type CompKey, type Goal, type ZeusMsg } from '../../lib/zeusAnalisis'
import type { CompositionPoint } from '../../lib/composition'
import Zeus, { ZeusBubble } from '../zeus/Zeus'
import { rangoLocal } from '../../lib/logros'
import MetricChart from '../MetricChart'
import { ModalStyle } from '../Modal'
import ProgressPhotos from '../ProgressPhotos'
import Composicion from '../Composicion'
import { EditPerimModal, EditStepModal, EditWeightModal, PerimModal, StepModal, WeightModal } from './Metricas'

// ============================================================
//  SEGUIMIENTO (nuevo) · tarjetas con minigráfica + análisis de Zeus
// ============================================================

type Metric = 'peso' | 'pasos' | 'perimetros' | 'composicion' | 'fotos'
const COLORS: Record<Metric, string> = { peso: '#FF3B30', pasos: '#38BDF8', perimetros: '#F5A623', composicion: '#A78BFA', fotos: '#4ADE80' }
const card: React.CSSProperties = { background: colors.surface1, border: '1px solid rgba(var(--line-rgb),0.06)', borderRadius: 16 }
const lbl: React.CSSProperties = { fontSize: 10.5, letterSpacing: 1.3, fontWeight: 700, color: mut(0.45) }
const n1 = (v: number) => (Math.round(v * 10) / 10).toString().replace('.', ',')
const toneColor = (t: ZeusMsg['tone']) => (t === 'good' ? colors.green : t === 'bad' ? '#f5a99f' : mut(0.55))

function Spark({ values, color, height = 34 }: { values: number[]; color: string; height?: number }) {
  const ref = useRef<SVGPathElement>(null)
  const W = 120
  const { line, area } = useMemo(() => {
    if (values.length < 2) return { line: '', area: '' }
    const min = Math.min(...values), max = Math.max(...values), span = max - min || 1
    const pts = values.map((v, i) => [(i / (values.length - 1)) * (W - 4) + 2, height - 3 - ((v - min) / span) * (height - 8)])
    const l = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')
    return { line: l, area: `${l} L${W - 2} ${height} L2 ${height} Z` }
  }, [values, height])
  useEffect(() => {
    const p = ref.current
    if (!p || !line) return
    const len = p.getTotalLength()
    p.style.strokeDasharray = `${len}`; p.style.strokeDashoffset = `${len}`
    p.getBoundingClientRect()
    p.style.transition = 'stroke-dashoffset 1s cubic-bezier(.3,.8,.3,1) .15s'; p.style.strokeDashoffset = '0'
  }, [line])
  if (!line) return <div style={{ height, display: 'flex', alignItems: 'center', fontSize: 10.5, color: mut(0.35) }}>Sin evolución aún</div>
  return (
    <svg width="100%" height={height} viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" style={{ display: 'block' }}>
      <path d={area} fill={color} opacity={0.12} />
      <path ref={ref} d={line} fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

export default function Seguimiento2({ profile, initialAction, onConsumed }: { profile: Profile; initialAction: MetricAction | null; onConsumed: () => void }) {
  const clientId = profile.id
  const [weights, setWeights] = useState<WeightLog[]>([])
  const [perims, setPerims] = useState<PerimeterLog[]>([])
  const [steps, setSteps] = useState<StepLog[]>([])
  const [photos, setPhotos] = useState<{ count: number; last: string | null }>({ count: 0, last: null })
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState<Metric | null>(null)
  const [modal, setModal] = useState<null | 'weight' | 'perim' | 'steps'>(null)
  const [editW, setEditW] = useState<WeightLog | null>(null)
  const [editS, setEditS] = useState<StepLog | null>(null)
  const [editP, setEditP] = useState<PerimeterLog | null>(null)
  const [photoPick, setPhotoPick] = useState(0)

  const refresh = useCallback(async () => {
    const [w, p, s, ph] = await Promise.all([
      listWeights(clientId).catch(() => []), listPerimeters(clientId).catch(() => []), listSteps(clientId).catch(() => []),
      Promise.resolve(supabase.from('progress_photos').select('log_date').eq('client_id', clientId).order('log_date', { ascending: false })).then((r) => (r.data ?? []) as { log_date: string }[]).catch(() => []),
    ])
    setWeights(w); setPerims(p); setSteps(s); setPhotos({ count: ph.length, last: ph[0]?.log_date ?? null })
    setLoading(false)
  }, [clientId])
  useEffect(() => { refresh() }, [refresh])

  // Desde la agenda: abre directamente el registro.
  useEffect(() => {
    if (!initialAction) return
    if (initialAction === 'weight') setModal('weight')
    else if (initialAction === 'perim') setModal('perim')
    else if (initialAction === 'steps') setModal('steps')
    else if (initialAction === 'photo') { setOpen('fotos'); setPhotoPick((n) => n + 1) }
    onConsumed()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialAction])

  const target = profile.target_weight
  const goal = goalOf(weights, target)
  const wMsg = weightMsg(weights, target)
  const sMsg = stepsMsg(steps)
  const pMsg = perimMsg(perims, goal)
  const comp = useMemo(() => compositionSeries(profile.sex, profile.height_cm, weights, perims), [profile.sex, profile.height_cm, weights, perims])
  const fat = comp.map((c) => ({ date: c.date, value: c.fatPct }))
  const cMsg = fatMsg(fat)
  const phMsg = photosMsg(photos.count, photos.last)
  const lastW = weights.length ? Number(weights[weights.length - 1].weight) : null
  const lastS = steps.length ? Number(steps[steps.length - 1].steps) : null
  const cintura = perims.filter((p) => p.cintura != null)
  const lastCin = cintura.length ? Number(cintura[cintura.length - 1].cintura) : null
  const cinD = cintura.length > 1 ? Number(cintura[cintura.length - 1].cintura) - Number(cintura[cintura.length - 2].cintura) : null

  // Mensaje principal: el del peso, salvo que no haya datos y sí de pasos.
  const head = weights.length || !steps.length ? wMsg : sMsg

  const tiles: { k: Metric; title: string; value: string; unit: string; sub: string; subColor?: string; spark: number[]; add?: () => void; addLabel: string }[] = [
    { k: 'peso', title: 'PESO', value: lastW != null ? n1(lastW) : '—', unit: 'kg', sub: wMsg.weekDelta != null ? `${wMsg.weekDelta > 0 ? '+' : wMsg.weekDelta < 0 ? '−' : ''}${n1(Math.abs(wMsg.weekDelta))} kg esta semana` : weights.length ? 'Pésate otra vez' : 'Sin registros', subColor: toneColor(wMsg.tone), spark: weights.slice(-20).map((w) => Number(w.weight)), add: () => setModal('weight'), addLabel: 'Peso' },
    { k: 'pasos', title: 'PASOS / DÍA', value: lastS != null ? lastS.toLocaleString('es-ES') : '—', unit: '', sub: lastS == null ? 'Sin registros' : lastS >= 8000 ? 'Buen ritmo' : 'Puedes moverte más', subColor: toneColor(sMsg.tone), spark: steps.slice(-12).map((s) => Number(s.steps)), add: () => setModal('steps'), addLabel: 'Pasos' },
    { k: 'perimetros', title: 'CINTURA', value: lastCin != null ? n1(lastCin) : '—', unit: 'cm', sub: cinD != null ? `${cinD > 0 ? '+' : cinD < 0 ? '−' : ''}${n1(Math.abs(cinD))} cm vs anterior` : perims.length ? 'Ver perímetros' : 'Sin registros', subColor: toneColor(pMsg.tone), spark: cintura.slice(-12).map((p) => Number(p.cintura)), add: () => setModal('perim'), addLabel: 'Medidas' },
    { k: 'composicion', title: 'GRASA ESTIMADA', value: fat.length ? n1(fat[fat.length - 1].value) : '—', unit: '%', sub: fat.length > 1 ? `${n1(fat[fat.length - 1].value - fat[0].value)} pts desde el inicio` : 'Estimada con tus medidas', subColor: toneColor(cMsg.tone), spark: fat.slice(-12).map((f) => f.value), addLabel: '' },
  ]

  return (
    <ModalStyle.Provider value="center">
      <div>
        {/* Zeus */}
        <div className="pn-in t-zeus" style={{ ...card, position: 'relative', display: 'flex', alignItems: 'flex-end', gap: 4, padding: '12px 12px 0 4px', overflow: 'hidden', border: '1px solid rgba(225,6,0,0.4)', background: 'radial-gradient(circle at 15% 80%, rgba(225,6,0,0.16), transparent 55%), #111' }}>
          <div className="zeus-pop" style={{ flex: 'none', marginBottom: -10 }}><div className="zeus-float"><Zeus expresion={head.expresion} pose={head.pose} rango={rangoLocal(clientId)} size={108} /></div></div>
          <div style={{ flex: 1, minWidth: 0, paddingBottom: 14 }}>
            <div style={{ ...lbl, fontSize: 10, margin: '0 0 6px 4px', color: '#FF5A4E' }}>ZEUS TE DICE</div>
            <div className="bubble-in" style={{ animationDelay: '.35s' }}><ZeusBubble style={{ fontSize: 13 }}>{loading ? 'Revisando tus datos…' : head.text}</ZeusBubble></div>
          </div>
        </div>

        {/* tarjetas */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 12 }}>
          {tiles.map((t, i) => (
            <div key={t.k} className="pn-in" style={{ animationDelay: `${80 + i * 60}ms`, ...card, padding: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
              <button onClick={() => setOpen(t.k)} style={{ flex: 1, background: 'none', border: 'none', textAlign: 'left', color: colors.text, fontFamily: 'inherit', cursor: 'pointer', padding: '13px 13px 8px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={lbl}>{t.title}</span>
                  <span style={{ width: 7, height: 7, borderRadius: 999, background: COLORS[t.k], boxShadow: `0 0 8px ${COLORS[t.k]}` }} />
                </div>
                <div style={{ fontSize: 24, fontWeight: 800, marginTop: 5, letterSpacing: -0.4 }}>{t.value}<span style={{ fontSize: 12, color: mut(0.5), fontWeight: 600 }}>{t.unit ? ` ${t.unit}` : ''}</span></div>
                <div style={{ fontSize: 10.5, fontWeight: 600, color: t.subColor ?? mut(0.5), marginTop: 1, minHeight: 14 }}>{t.sub}</div>
                <div style={{ marginTop: 8 }}><Spark values={t.spark} color={COLORS[t.k]} /></div>
              </button>
              {t.add ? (
                <button onClick={t.add} style={{ background: 'rgba(var(--line-rgb),0.03)', border: 'none', borderTop: '1px solid rgba(var(--line-rgb),0.06)', color: COLORS[t.k], fontFamily: 'inherit', fontSize: 12, fontWeight: 700, padding: '9px 0', cursor: 'pointer' }}>+ {t.addLabel}</button>
              ) : (
                <button onClick={() => setOpen(t.k)} style={{ background: 'rgba(var(--line-rgb),0.03)', border: 'none', borderTop: '1px solid rgba(var(--line-rgb),0.06)', color: mut(0.55), fontFamily: 'inherit', fontSize: 12, fontWeight: 700, padding: '9px 0', cursor: 'pointer' }}>Ver análisis</button>
              )}
            </div>
          ))}
        </div>

        {/* fotos */}
        <button onClick={() => setOpen('fotos')} className="pn-in" style={{ animationDelay: '340ms', ...card, width: '100%', marginTop: 10, padding: '13px 14px', display: 'flex', alignItems: 'center', gap: 12, color: colors.text, fontFamily: 'inherit', cursor: 'pointer', textAlign: 'left' }}>
          <span style={{ width: 40, height: 40, borderRadius: 12, background: 'rgba(74,222,128,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 19, flex: 'none' }}>📸</span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 13.5, fontWeight: 700 }}>Fotos de progreso</span>
            <span style={{ display: 'block', fontSize: 11.5, color: toneColor(phMsg.tone), marginTop: 1 }}>{photos.count ? `${photos.count} fotos · última ${photos.last ? fullDate(photos.last) : ''}` : 'Aún no tienes fotos'}</span>
          </span>
          <span style={{ color: mut(0.4), fontSize: 18 }}>›</span>
        </button>
        <div style={{ fontSize: 11, color: mut(0.35), textAlign: 'center', marginTop: 12 }}>Toca una tarjeta para ver el análisis completo de Zeus.</div>

        {open && (
          <Detalle
            metric={open} onClose={() => setOpen(null)}
            msg={open === 'peso' ? wMsg : open === 'pasos' ? sMsg : open === 'perimetros' ? pMsg : open === 'composicion' ? cMsg : phMsg}
            weights={weights} steps={steps} perims={perims} fat={fat} comp={comp} goal={goal} profile={profile} lastW={lastW} photoPick={photoPick}
            onAdd={() => setModal(open === 'peso' ? 'weight' : open === 'pasos' ? 'steps' : 'perim')}
            onEditW={setEditW} onEditS={setEditS} onEditP={setEditP}
            onDeleted={refresh}
          />
        )}

        {modal === 'weight' && <WeightModal onClose={() => setModal(null)} onSaved={refresh} clientId={clientId} last={lastW} />}
        {modal === 'perim' && <PerimModal onClose={() => setModal(null)} onSaved={refresh} clientId={clientId} last={perims[perims.length - 1] ?? null} />}
        {modal === 'steps' && <StepModal onClose={() => setModal(null)} onSaved={refresh} clientId={clientId} last={lastS} />}
        {editW && <EditWeightModal clientId={clientId} log={editW} onClose={() => setEditW(null)} onSaved={async () => { setEditW(null); await refresh() }} />}
        {editP && <EditPerimModal log={editP} onClose={() => setEditP(null)} onSaved={async () => { setEditP(null); await refresh() }} />}
        {editS && <EditStepModal log={editS} onClose={() => setEditS(null)} onSaved={async () => { setEditS(null); await refresh() }} />}
      </div>
    </ModalStyle.Provider>
  )
}

// ---------- Análisis de una métrica ----------
function Detalle({ metric, msg: baseMsg, onClose, weights, steps, perims, comp, goal, profile, lastW, photoPick, onAdd, onEditW, onEditS, onEditP, onDeleted }: {
  metric: Metric; msg: ZeusMsg; onClose: () => void
  weights: WeightLog[]; steps: StepLog[]; perims: PerimeterLog[]; fat: { date: string; value: number }[]; comp: CompositionPoint[]; goal: Goal; profile: Profile; lastW: number | null; photoPick: number
  onAdd: () => void; onEditW: (w: WeightLog) => void; onEditS: (s: StepLog) => void; onEditP: (p: PerimeterLog) => void; onDeleted: () => Promise<void>
}) {
  const [field, setField] = useState('cintura')
  const [compKey, setCompKey] = useState<CompKey>('fatPct')
  const h = profile.height_cm ? Number(profile.height_cm) / 100 : null
  const compSeries: { date: string; value: number }[] =
    compKey === 'imc' ? (h ? weights.map((w) => ({ date: w.log_date, value: Math.round((Number(w.weight) / (h * h)) * 10) / 10 })) : [])
    : compKey === 'whtr' ? (h ? perims.filter((x) => x.cintura != null).map((x) => ({ date: x.log_date, value: Math.round((Number(x.cintura) / (h * 100)) * 100) / 100 })) : [])
    : comp.map((c) => ({ date: c.date, value: Math.round(c[compKey] * 10) / 10 }))
  const compOpt = COMP_KEYS.find((k) => k.key === compKey)!
  // Zeus comenta la zona o el análisis que tengas seleccionado.
  const msg = metric === 'perimetros' ? perimFieldMsg(perims, field, goal) : metric === 'composicion' ? compMsg(compKey, compSeries, goal) : baseMsg
  const color = COLORS[metric]
  const title = { peso: 'Peso corporal', pasos: 'Pasos diarios', perimetros: 'Perímetros', composicion: 'Composición corporal', fotos: 'Fotos de progreso' }[metric]
  const del = async (f: () => Promise<void>, q: string) => { if (!confirm(q)) return; try { await f(); await onDeleted() } catch { alert('No se pudo eliminar.') } }

  const stats: [string, string][] = []
  if (metric === 'peso' && weights.length) {
    const f = Number(weights[0].weight), l = Number(weights[weights.length - 1].weight)
    const weeks = Math.max(1, (Date.parse(weights[weights.length - 1].log_date) - Date.parse(weights[0].log_date)) / (7 * 86400000))
    stats.push(['Inicio', `${n1(f)} kg`], ['Actual', `${n1(l)} kg`], ['Cambio', `${l - f > 0 ? '+' : ''}${n1(l - f)} kg`], ['Ritmo', weights.length > 1 ? `${(l - f) / weeks > 0 ? '+' : ''}${n1((l - f) / weeks)} kg/sem` : '—'], ['Objetivo', profile.target_weight != null ? `${n1(profile.target_weight)} kg` : '—'], ['Registros', String(weights.length)])
  }
  if (metric === 'pasos' && steps.length) {
    const vals = steps.map((s) => Number(s.steps))
    stats.push(['Actual', vals[vals.length - 1].toLocaleString('es-ES')], ['Media', Math.round(vals.reduce((a, b) => a + b, 0) / vals.length).toLocaleString('es-ES')], ['Mejor', Math.max(...vals).toLocaleString('es-ES')])
  }

  return (
    <div className="om-scroll" style={{ position: 'fixed', inset: 0, zIndex: 150, background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)', overflowY: 'auto', display: 'flex', justifyContent: 'center', animation: 'lu-bg .2s ease-out both' }}>
      <div style={{ width: '100%', maxWidth: 480, minHeight: '100%', background: colors.bg, padding: '0 18px 40px', animation: 'sheet-up .25s ease-out' }}>
        <div style={{ position: 'sticky', top: 0, zIndex: 2, background: colors.bg, display: 'flex', alignItems: 'center', gap: 12, padding: 'calc(14px + env(safe-area-inset-top)) 0 12px' }}>
          <button onClick={onClose} aria-label="Volver" style={{ background: colors.surface2, border: '1px solid rgba(var(--line-rgb),0.1)', borderRadius: 999, width: 34, height: 34, color: mut(0.8), cursor: 'pointer', fontSize: 17 }}>‹</button>
          <div style={{ flex: 1 }}>
            <div style={{ ...lbl, color }}>ANÁLISIS</div>
            <div style={{ fontSize: 18, fontWeight: 800 }}>{title}</div>
          </div>
        </div>

        {/* Zeus analiza */}
        <div key={metric + field + compKey} className="pn-in" style={{ display: 'flex', alignItems: 'flex-end', gap: 6, marginTop: 2 }}>
          <div className="zeus-pop" style={{ flex: 'none' }}><div className="zeus-float"><Zeus expresion={msg.expresion} pose={msg.pose} rango={rangoLocal(profile.id)} size={112} /></div></div>
          <div className="bubble-in" style={{ flex: 1, marginBottom: 22, animationDelay: '.3s' }}><ZeusBubble>{msg.text}</ZeusBubble></div>
        </div>

        {metric === 'peso' && (
          <>
            <div className="pn-in" style={{ animationDelay: '80ms', ...card, padding: 14, marginTop: 6 }}>
              {weights.length > 1 ? <MetricChart points={weightSeries(weights)} color={color} unit="kg" height={190} /> : <Empty text="Necesitas al menos dos pesajes para ver la gráfica." />}
            </div>
            <Stats list={stats} />
            <AddBtn color={color} label="+ Registrar peso" onClick={onAdd} />
            <History rows={[...weights].reverse().map((w) => ({ id: w.id, date: w.log_date, value: `${n1(Number(w.weight))} kg`, onEdit: () => onEditW(w), onDel: () => del(() => deleteWeight(w.id, profile.id), '¿Eliminar este registro de peso?') }))} />
          </>
        )}
        {metric === 'pasos' && (
          <>
            <div className="pn-in" style={{ animationDelay: '80ms', ...card, padding: 14, marginTop: 6 }}>
              {steps.length > 1 ? <MetricChart points={steps.map((s) => ({ date: s.log_date, value: Number(s.steps) }))} color={color} unit="pasos" height={190} /> : <Empty text="Apunta tu media de pasos cada semana para ver la evolución." />}
            </div>
            <Stats list={stats} />
            <AddBtn color={color} label="+ Registrar media de pasos" onClick={onAdd} />
            <History rows={[...steps].reverse().map((s) => ({ id: s.id, date: s.log_date, value: Number(s.steps).toLocaleString('es-ES'), onEdit: () => onEditS(s), onDel: () => del(() => deleteStep(s.id), '¿Eliminar este registro de pasos?') }))} />
          </>
        )}
        {metric === 'perimetros' && (
          <>
            <div className="pn-in" style={{ animationDelay: '80ms', display: 'flex', gap: 6, overflowX: 'auto', margin: '6px 0 10px', paddingBottom: 2 }}>
              {PERIMETER_FIELDS.map((f) => (
                <button key={f.key} onClick={() => setField(f.key)} style={{ flex: 'none', background: field === f.key ? color : colors.surface2, color: field === f.key ? '#1a1205' : mut(0.65), border: 'none', borderRadius: 999, padding: '7px 12px', fontFamily: 'inherit', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>{f.label}</button>
              ))}
            </div>
            <div className="pn-in" style={{ animationDelay: '120ms', ...card, padding: 14 }}>
              {perimeterSeries(perims, field).length > 1 ? <MetricChart points={perimeterSeries(perims, field)} color={color} unit="cm" height={170} /> : <Empty text="Necesitas dos mediciones de esta zona para ver la gráfica." />}
            </div>
            <div className="pn-in" style={{ animationDelay: '160ms', ...card, padding: '4px 14px', marginTop: 10 }}>
              {perimeterRows(perims).map((r) => (
                <div key={r.key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', padding: '10px 0', borderBottom: '1px solid rgba(var(--line-rgb),0.05)' }}>
                  <span style={{ fontSize: 13, color: mut(0.8) }}>{r.name}</span>
                  <span style={{ fontSize: 14.5, fontWeight: 700 }}>{r.v}<span style={{ fontSize: 10, color: mut(0.4) }}> cm</span> <span style={{ fontSize: 11, fontWeight: 700, color: r.dColor, marginLeft: 6 }}>{r.delta ?? ''}</span></span>
                </div>
              ))}
              {!perims.length && <Empty text="Aún no has registrado tus perímetros." />}
            </div>
            <AddBtn color={color} label="+ Registrar perímetros" onClick={onAdd} />
            <History rows={[...perims].reverse().map((p) => ({ id: p.id, date: p.log_date, value: PERIMETER_FIELDS.filter((f) => p[f.key] != null).map((f) => `${f.label.split(' ')[0]} ${p[f.key]}`).slice(0, 3).join(' · '), onEdit: () => onEditP(p), onDel: () => del(() => deletePerimeter(p.id), '¿Eliminar este registro de perímetros?') }))} />
          </>
        )}
        {metric === 'composicion' && (
          <>
            <div className="pn-in" style={{ animationDelay: '80ms', display: 'flex', gap: 6, overflowX: 'auto', margin: '6px 0 10px', paddingBottom: 2 }}>
              {COMP_KEYS.map((k) => (
                <button key={k.key} onClick={() => setCompKey(k.key)} style={{ flex: 'none', background: compKey === k.key ? color : colors.surface2, color: compKey === k.key ? '#160a2a' : mut(0.65), border: 'none', borderRadius: 999, padding: '7px 12px', fontFamily: 'inherit', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>{k.label}</button>
              ))}
            </div>
            {compSeries.length > 0 && (
              <Stats list={[
                ['Actual', `${n1(compSeries[compSeries.length - 1].value)}${compOpt.unit ? ` ${compOpt.unit}` : ''}`],
                ['Inicio', `${n1(compSeries[0].value)}${compOpt.unit ? ` ${compOpt.unit}` : ''}`],
                ['Cambio', compSeries.length > 1 ? `${compSeries[compSeries.length - 1].value - compSeries[0].value > 0 ? '+' : ''}${n1(compSeries[compSeries.length - 1].value - compSeries[0].value)}` : '—'],
              ]} />
            )}
            <div className="pn-in" style={{ animationDelay: '120ms', ...card, padding: 14, marginTop: 10 }}>
              {compSeries.length > 1 ? <MetricChart points={compSeries} color={color} unit={compOpt.unit} height={170} /> : <Empty text={compSeries.length ? 'La gráfica aparece con dos mediciones.' : 'Faltan datos para este análisis.'} />}
            </div>
            <div className="pn-in" style={{ animationDelay: '160ms', ...card, padding: 14, marginTop: 10 }}>
              <Composicion sex={profile.sex} heightCm={profile.height_cm} weight={lastW} perim={perims[perims.length - 1] ?? null} />
            </div>
          </>
        )}
        {metric === 'fotos' && (
          <div className="pn-in" style={{ animationDelay: '80ms', ...card, padding: 14, marginTop: 6 }}>
            <div style={{ fontSize: 11.5, color: mut(0.45), marginBottom: 12 }}>Organiza en carpetas. Toca 2 fotos para ver tu antes / después.</div>
            <ProgressPhotos clientId={profile.id} canUpload columns={3} selectable autoPick={photoPick} />
          </div>
        )}
      </div>
    </div>
  )
}

function Stats({ list }: { list: [string, string][] }) {
  if (!list.length) return null
  return (
    <div className="pn-in" style={{ animationDelay: '140ms', display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 8, marginTop: 10 }}>
      {list.map(([l, v]) => (
        <div key={l} style={{ ...card, borderRadius: 13, padding: '10px 8px', textAlign: 'center' }}>
          <div style={{ fontSize: 14.5, fontWeight: 800 }}>{v}</div>
          <div style={{ fontSize: 10, color: mut(0.45), marginTop: 2 }}>{l}</div>
        </div>
      ))}
    </div>
  )
}

function AddBtn({ color, label, onClick }: { color: string; label: string; onClick: () => void }) {
  return <button onClick={onClick} className="pn-in" style={{ animationDelay: '180ms', width: '100%', marginTop: 12, background: color, color: '#0b0b0b', border: 'none', borderRadius: 13, padding: 13, fontFamily: 'inherit', fontSize: 14, fontWeight: 800, cursor: 'pointer' }}>{label}</button>
}

function History({ rows }: { rows: { id: string; date: string; value: string; onEdit?: () => void; onDel: () => void }[] }) {
  const [all, setAll] = useState(false)
  if (!rows.length) return null
  const shown = all ? rows : rows.slice(0, 6)
  return (
    <div className="pn-in" style={{ animationDelay: '220ms', marginTop: 18 }}>
      <div style={{ ...lbl, margin: '0 2px 8px' }}>REGISTROS</div>
      <div style={{ ...card, padding: '2px 14px' }}>
        {shown.map((r) => (
          <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', borderBottom: '1px solid rgba(var(--line-rgb),0.05)' }}>
            <span style={{ fontSize: 12, color: mut(0.5), width: 92, flex: 'none' }}>{fullDate(r.date)}</span>
            <span style={{ flex: 1, fontSize: 13.5, fontWeight: 700, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.value}</span>
            {r.onEdit && <button onClick={r.onEdit} aria-label="Editar" style={{ background: colors.surface2, border: '1px solid rgba(var(--line-rgb),0.08)', borderRadius: 8, color: mut(0.7), cursor: 'pointer', padding: '4px 9px', fontSize: 12 }}>✎</button>}
            <button onClick={r.onDel} aria-label="Eliminar" style={{ background: 'none', border: 'none', color: mut(0.4), cursor: 'pointer', padding: '4px 6px', fontSize: 13 }}>✕</button>
          </div>
        ))}
      </div>
      {rows.length > 6 && <button onClick={() => setAll((v) => !v)} style={{ background: 'none', border: 'none', color: mut(0.55), fontFamily: 'inherit', fontSize: 12, fontWeight: 600, cursor: 'pointer', padding: '10px 2px' }}>{all ? 'Ver menos' : `Ver todos (${rows.length})`}</button>}
    </div>
  )
}

function Empty({ text }: { text: string }) {
  return <div style={{ fontSize: 12, color: mut(0.4), padding: '16px 0', textAlign: 'center' }}>{text}</div>
}
