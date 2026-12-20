import { useEffect, useMemo, useState } from 'react'
import { CATS, RANGOS, rangoAlcanzado, setUi, type LogroCat, type LogroState } from '../../lib/logros'
import Zeus, { type ZeusRango } from '../zeus/Zeus'
import { useUiRango } from '../zeus/useZeusRango'
import { useAuth } from '../../lib/auth'
import { rankCard, shareImage } from '../../lib/shareCard'
import Badge from './Badge'

// ============================================================
//  Celebraciones
// ============================================================
// - Logro: cada categoría tiene su propia animación y su color.
//     Constancia → fuego y brasas que suben · Fuerza → impacto y temblor
//     Seguimiento → escáner de datos · Objetivo → diana que se cierra
//     Compromiso → magia y estrellas · Fidelidad → columnas de luz
//     Especiales → lluvia de oro
// - Rango: evolución de Zeus (tiembla, se vuelve blanco, parpadea entre el
//   traje viejo y el nuevo, resplandor y aparece el nuevo).

type Rango = (typeof RANGOS)[number]
export type Celebracion =
  | { kind: 'logro'; logro: LogroState }
  | { kind: 'rango'; rango: Rango; from?: Rango }
  | { kind: 'resumen'; n: number; rango: Rango }

const GOLD = { color: '#F5C542', color2: '#B7791F' }
const colorsGreen = '#4ade80'
const ENTRANCE: Record<LogroCat, string> = {
  constancia: 'fx-rise 1s .2s cubic-bezier(.2,.9,.3,1.1) both',
  fuerza: 'fx-slam .7s .25s cubic-bezier(.3,1.4,.4,1) both',
  seguimiento: 'fx-wipe 1s .4s cubic-bezier(.4,0,.2,1) both',
  objetivo: 'fx-zoom .9s .7s cubic-bezier(.2,.9,.3,1.15) both',
  compromiso: 'fx-spin 1.2s .2s cubic-bezier(.2,.8,.2,1) both',
  fidelidad: 'fx-descend 1s .45s cubic-bezier(.2,.9,.3,1.1) both',
  especial: 'lu-badge .9s .15s cubic-bezier(.2,.9,.3,1.2) both',
}

export type GiftState = 'available' | 'claimed' | 'delivered'
export interface GiftProps { giftState?: (m: string) => GiftState; onClaimGift?: (m: string) => Promise<void> }

export default function LogroUnlock({ item, remaining, onNext, giftState, onClaimGift }: { item: Celebracion; remaining: number; onNext: () => void } & GiftProps) {
  if (item.kind === 'rango' && item.rango.id === 'olimpico') return <AscensoOlimpo key={'oly' + (item.from?.id ?? '')} remaining={remaining} onNext={onNext} />
  if (item.kind === 'rango') return <Evolucion key={item.rango.id + (item.from?.id ?? '')} item={item} remaining={remaining} onNext={onNext} />
  return <LogroFx key={item.kind === 'logro' ? item.logro.id : 'resumen'} item={item} remaining={remaining} onNext={onNext} giftState={giftState} onClaimGift={onClaimGift} />
}

function rand(i: number, s = 1) { const x = Math.sin(i * 12.9898 + s * 78.233) * 43758.5453; return x - Math.floor(x) }

function LogroFx({ item, remaining, onNext, giftState, onClaimGift }: { item: Exclude<Celebracion, { kind: 'rango' }>; remaining: number; onNext: () => void } & GiftProps) {
  const gift = item.kind === 'logro' ? item.logro.gift : undefined
  const [gState, setGState] = useState<GiftState | 'busy' | null>(gift && giftState ? giftState(gift) : null)
  const cat: LogroCat = item.kind === 'logro' ? item.logro.cat : 'especial'
  const gold = cat === 'especial'
  const c = gold ? GOLD : CATS[cat]

  const kicker = item.kind === 'resumen' ? 'TUS LOGROS' : gold ? 'LOGRO SECRETO' : `LOGRO · ${CATS[cat].label.toUpperCase()}`
  const title = item.kind === 'logro' ? item.logro.title : `¡Ya tienes ${item.n} ${item.n === 1 ? 'logro' : 'logros'}!`
  const desc = item.kind === 'logro' ? item.logro.desc : `Eres ${item.rango.name}. Sigue sumando para que Zeus evolucione contigo.`

  return (
    <div onClick={onNext} role="dialog" aria-label={title} style={{ position: 'fixed', inset: 0, zIndex: 900, background: 'radial-gradient(circle at 50% 38%, rgba(20,20,20,.94), rgba(0,0,0,.97))', animation: 'lu-bg .3s ease-out both', overflow: 'hidden', cursor: 'pointer', fontFamily: 'Montserrat, system-ui, sans-serif', color: '#F5F5F5' }}>
      <div style={{ position: 'absolute', inset: 0, animation: cat === 'fuerza' ? 'fx-shake .55s .48s ease-out both' : undefined }}>
        <Fx cat={cat} c={c} />
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 'env(safe-area-inset-top) 24px env(safe-area-inset-bottom)' }}>
          <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', maxWidth: 360, marginTop: '-6vh' }}>
            <div style={{ ['--c' as string]: c.color, animation: 'lu-glow 2.4s 1.4s ease-in-out infinite' } as React.CSSProperties}>
              <div style={{ animation: ENTRANCE[cat] }}>
                {item.kind === 'logro' ? <Badge l={item.logro} size={176} /> : <Zeus rango={item.rango.id} expresion="feliz" pose="flexion" size={190} />}
              </div>
            </div>
            <div style={{ marginTop: 22, fontSize: 12, fontWeight: 800, letterSpacing: 3, ...(gold ? { animation: 'lu-up .5s .75s ease-out both, lu-shine 2.5s 1.2s linear infinite', backgroundImage: 'linear-gradient(90deg,#B7791F,#FFF3C4,#F5C542,#B7791F)', backgroundSize: '200% 100%', WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent' } : { animation: 'lu-up .5s .75s ease-out both', color: c.color }) }}>{kicker}</div>
            <div style={{ marginTop: 8, fontSize: 30, fontWeight: 900, letterSpacing: -0.5, lineHeight: 1.1, animation: 'lu-up .5s .9s ease-out both', textShadow: `0 0 24px ${c.color}66` }}>{title}</div>
            <div style={{ marginTop: 10, fontSize: 14.5, lineHeight: 1.45, color: 'rgba(245,245,245,.72)', animation: 'lu-up .5s 1.05s ease-out both' }}>{desc}</div>
          </div>
        </div>
        {item.kind === 'logro' && (
          <div style={{ position: 'absolute', right: -14, bottom: -40, animation: 'lu-zeus .8s 1.1s cubic-bezier(.2,.9,.3,1.2) both', pointerEvents: 'none' }}>
            <Zeus expresion={gold ? 'sorprendido' : cat === 'fuerza' ? 'motivado' : 'feliz'} pose="flexion" size={150} />
          </div>
        )}
      </div>
      <div style={{ position: 'absolute', bottom: 'calc(26px + env(safe-area-inset-bottom))', left: 0, right: 0, textAlign: 'center', fontSize: 12, color: 'rgba(245,245,245,.45)', animation: 'lu-up .5s 1.5s ease-out both' }}>
        {remaining > 0 ? `Toca para ver el siguiente (${remaining} más)` : 'Toca para continuar'}
      </div>
      {gift && onClaimGift && gState && (
        <div style={{ position: 'absolute', left: 24, right: 24, bottom: 'calc(64px + env(safe-area-inset-bottom))', display: 'flex', justifyContent: 'center', animation: 'lu-up .5s 1.4s ease-out both' }}>
          {gState === 'available' || gState === 'busy' ? (
            <button onClick={async (e) => { e.stopPropagation(); setGState('busy'); try { await onClaimGift(gift); setGState('claimed') } catch { setGState('available') } }} disabled={gState === 'busy'} style={{ width: '100%', maxWidth: 340, height: 52, borderRadius: 16, border: 'none', background: 'linear-gradient(180deg,#FF3B30,#C40500)', color: '#fff', fontFamily: 'inherit', fontSize: 15.5, fontWeight: 800, cursor: 'pointer', boxShadow: '0 10px 26px rgba(225,6,0,0.45)' }}>
              {gState === 'busy' ? 'Solicitando…' : '🎁 Solicitar mi regalo'}
            </button>
          ) : (
            <div onClick={(e) => e.stopPropagation()} style={{ fontSize: 14, fontWeight: 800, color: colorsGreen, background: 'rgba(74,222,128,0.12)', border: '1px solid rgba(74,222,128,0.4)', borderRadius: 14, padding: '12px 16px' }}>
              {gState === 'delivered' ? '🎁 Regalo entregado ✓' : '🎁 ¡Regalo solicitado! Tu entrenador te lo entregará.'}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/** Fondo animado de cada categoría. */
function Fx({ cat, c }: { cat: LogroCat; c: { color: string; color2: string } }) {
  const N = 36
  const pts = useMemo(() => Array.from({ length: N }, (_, i) => ({ a: rand(i, 1), b: rand(i, 2), d: rand(i, 3) })), [])
  const center: React.CSSProperties = { position: 'absolute', left: '50%', top: '38%' }
  const flash = <div style={{ position: 'absolute', inset: 0, background: c.color, animation: `lu-flash .7s ${cat === 'fuerza' ? '.45s' : '0s'} ease-out both`, pointerEvents: 'none' }} />

  if (cat === 'constancia') return (
    <>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '55%', background: `radial-gradient(ellipse at 50% 100%, ${c.color}aa, ${c.color2}55 35%, transparent 70%)`, animation: 'fx-fireglow 1.6s ease-in-out infinite' }} />
      {pts.map((p, i) => <span key={i} style={{ position: 'absolute', bottom: -10, left: `${p.a * 100}%`, width: 4 + p.b * 7, height: 4 + p.b * 7, borderRadius: '50%', background: i % 3 ? c.color : '#FFD54F', boxShadow: `0 0 10px ${c.color}`, ['--dx' as string]: `${(p.d - 0.5) * 120}px`, animation: `fx-ember ${2.2 + p.d * 2}s ${p.b * 2.5}s ease-out infinite` } as React.CSSProperties} />)}
      {flash}
    </>
  )
  if (cat === 'fuerza') return (
    <>
      {flash}
      <div style={center}>
        {Array.from({ length: 12 }, (_, i) => <span key={i} style={{ position: 'absolute', left: 0, top: -2, width: '70vmax', height: 4, transformOrigin: '0 50%', background: `linear-gradient(90deg, ${c.color}, transparent)`, ['--r' as string]: `${i * 30 + (i % 2) * 11}deg`, animation: `fx-crack .5s .5s cubic-bezier(.2,.8,.2,1) both` } as React.CSSProperties} />)}
      </div>
      {[0, 0.12, 0.26].map((d) => <div key={d} style={{ ...center, width: 220, height: 220, borderRadius: '50%', border: `6px solid ${c.color}`, transform: 'translate(-50%,-50%)', animation: `lu-ring .9s ${0.5 + d}s ease-out both` }} />)}
    </>
  )
  if (cat === 'seguimiento') return (
    <>
      <div style={{ position: 'absolute', inset: 0, backgroundImage: `linear-gradient(${c.color}33 1px, transparent 1px), linear-gradient(90deg, ${c.color}33 1px, transparent 1px)`, backgroundSize: '32px 32px', animation: 'fx-grid .6s ease-out both', maskImage: 'radial-gradient(circle at 50% 38%, #000 0%, transparent 70%)', WebkitMaskImage: 'radial-gradient(circle at 50% 38%, #000 0%, transparent 70%)' }} />
      <div style={{ position: 'absolute', left: 0, right: 0, height: 3, background: c.color, boxShadow: `0 0 24px 6px ${c.color}`, animation: 'fx-scan 1.6s .2s ease-in-out both' }} />
      {[0, 0.4, 0.8].map((d) => <div key={d} style={{ ...center, width: 220, height: 220, borderRadius: '50%', border: `2px solid ${c.color}`, transform: 'translate(-50%,-50%)', animation: `lu-ring 2s ${1 + d}s ease-out infinite` }} />)}
      {pts.slice(0, 14).map((p, i) => <span key={i} style={{ position: 'absolute', left: `${8 + p.a * 84}%`, bottom: 0, width: 6, height: `${10 + p.b * 30}%`, background: `linear-gradient(${c.color}88, transparent)`, opacity: 0.35, transformOrigin: 'bottom', animation: `fx-beam .8s ${0.3 + p.d * 0.8}s ease-out both` }} />)}
    </>
  )
  if (cat === 'objetivo') return (
    <>
      {[0, 0.15, 0.3, 0.45].map((d) => <div key={d} style={{ ...center, width: 260, height: 260, borderRadius: '50%', border: `4px solid ${c.color}`, animation: `fx-converge .9s ${d}s cubic-bezier(.5,0,.8,.5) both` }} />)}
      <div style={{ ...center, width: 0, height: 0 }}>
        <div style={{ position: 'absolute', left: -150, top: -150, width: 300, height: 300, animation: 'fx-cross .5s .8s ease-out both' }}>
          <div style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 2, marginLeft: -1, background: `linear-gradient(${c.color}, transparent 40%, transparent 60%, ${c.color})` }} />
          <div style={{ position: 'absolute', top: '50%', left: 0, right: 0, height: 2, marginTop: -1, background: `linear-gradient(90deg, ${c.color}, transparent 40%, transparent 60%, ${c.color})` }} />
        </div>
      </div>
      {[0, 0.3].map((d) => <div key={d} style={{ ...center, width: 220, height: 220, borderRadius: '50%', border: `3px solid ${c.color}`, transform: 'translate(-50%,-50%)', animation: `lu-ring 1.1s ${1.4 + d}s ease-out both` }} />)}
      <div style={{ position: 'absolute', inset: 0, background: c.color, animation: 'lu-flash .6s 1.2s ease-out both', pointerEvents: 'none' }} />
    </>
  )
  if (cat === 'compromiso') return (
    <>
      <div style={{ ...center, width: 0, height: 0, animation: 'fx-orbit 6s linear infinite' }}>
        {Array.from({ length: 10 }, (_, i) => { const t = (i / 10) * Math.PI * 2; return <span key={i} style={{ position: 'absolute', left: Math.cos(t) * 140 - 6, top: Math.sin(t) * 140 - 6, width: 12, height: 12, background: i % 2 ? c.color : '#fff', clipPath: 'polygon(50% 0,62% 38%,100% 50%,62% 62%,50% 100%,38% 62%,0 50%,38% 38%)', animation: `fx-twinkle 1.4s ${i * 0.14}s ease-in-out infinite` }} /> })}
      </div>
      {pts.map((p, i) => <span key={i} style={{ position: 'absolute', left: `${p.a * 100}%`, top: `${p.b * 100}%`, width: 6 + p.d * 8, height: 6 + p.d * 8, background: i % 3 ? c.color : '#E9D5FF', clipPath: 'polygon(50% 0,62% 38%,100% 50%,62% 62%,50% 100%,38% 62%,0 50%,38% 38%)', animation: `fx-twinkle ${1.2 + p.d * 1.6}s ${p.b * 2}s ease-in-out infinite` }} />)}
      <div style={{ ...center, width: 320, height: 320, transform: 'translate(-50%,-50%)', borderRadius: '50%', background: `radial-gradient(circle, ${c.color}55, transparent 65%)`, animation: 'fx-fireglow 2s ease-in-out infinite' }} />
      {flash}
    </>
  )
  if (cat === 'fidelidad') return (
    <>
      {[-150, -75, 0, 75, 150].map((x, i) => <div key={x} style={{ position: 'absolute', top: 0, left: `calc(50% + ${x}px - ${i === 2 ? 50 : 22}px)`, width: i === 2 ? 100 : 44, height: '75%', background: `linear-gradient(${i === 2 ? '#fff' : c.color}${i === 2 ? 'cc' : '88'}, transparent)`, transformOrigin: 'top', filter: 'blur(6px)', animation: `fx-beam .9s ${0.1 + Math.abs(x) / 600}s ease-out both` }} />)}
      {pts.slice(0, 20).map((p, i) => <span key={i} style={{ position: 'absolute', left: `${30 + p.a * 40}%`, top: `${p.b * 60}%`, width: 3, height: 3, borderRadius: '50%', background: '#fff', boxShadow: `0 0 8px ${c.color}`, animation: `fx-twinkle ${1.5 + p.d}s ${p.d * 2}s ease-in-out infinite` }} />)}
      {flash}
    </>
  )
  // especial: oro
  return (
    <>
      {flash}
      <div style={{ ...center, width: 900, height: 900, animation: 'lu-rays 18s linear infinite', background: `repeating-conic-gradient(from 0deg, ${c.color}40 0deg 8deg, transparent 8deg 22deg)`, maskImage: 'radial-gradient(circle, #000 0%, #000 30%, transparent 62%)', WebkitMaskImage: 'radial-gradient(circle, #000 0%, #000 30%, transparent 62%)', transform: 'translate(-50%,-50%)' }} />
      {[0, 0.25, 0.5].map((d) => <div key={d} style={{ ...center, width: 220, height: 220, borderRadius: '50%', border: `3px solid ${c.color}`, transform: 'translate(-50%,-50%)', animation: `lu-ring 1.4s ${0.2 + d}s ease-out both` }} />)}
      {pts.map((p, i) => <span key={i} style={{ position: 'absolute', top: 0, left: `${p.a * 100}%`, width: 14, height: 14, borderRadius: '50%', background: 'radial-gradient(circle at 35% 35%, #FFF3C4, #F5C542 50%, #B7791F)', border: '1px solid #8a5a00', ['--dx' as string]: `${(p.d - 0.5) * 80}px`, animation: `fx-coin ${2.4 + p.b * 1.6}s ${0.3 + p.d * 1.8}s linear infinite` } as React.CSSProperties} />)}
    </>
  )
}

// ---------- Evolución de Zeus (diseño "Animación de rangos") ----------
const RANK_STYLE: Record<string, { accent: string; glow: string; roman: string; unlock: string }> = {
  mortal: { accent: '#A8A49E', glow: 'rgba(168,164,158,0.2)', roman: 'I', unlock: 'tu primer Zeus.' },
  espartano: { accent: '#D9A24E', glow: 'rgba(217,162,78,0.35)', roman: 'II', unlock: 'casco y lanza espartanos.' },
  heroe: { accent: '#FF5A4F', glow: 'rgba(225,6,0,0.35)', roman: 'III', unlock: 'capa roja y rayos.' },
  semidios: { accent: '#FF2B2B', glow: 'rgba(255,43,43,0.4)', roman: 'IV', unlock: 'rayos y musculatura de mármol.' },
  titan: { accent: '#E8B04A', glow: 'rgba(232,176,74,0.4)', roman: 'V', unlock: 'armadura de obsidiana y oro.' },
  olimpico: { accent: '#FFD45C', glow: 'rgba(255,212,92,0.5)', roman: 'VI', unlock: 'corona de rayos, armadura dorada y aura divina.' },
}
/** Compartir el ascenso como imagen y estrenar la interfaz del rango. */
export function RankActions({ rango, rangoName, xp, light }: { rango: ZeusRango; rangoName: string; xp?: number | null; light?: boolean }) {
  const { profile } = useAuth()
  const uid = profile?.id ?? ''
  const ui = useUiRango(uid)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const reachedIdx = RANGOS.findIndex((r) => r.id === rangoAlcanzado(uid))
  const unlocked = RANGOS.findIndex((r) => r.id === rango) <= reachedIdx
  const share = async (e: React.MouseEvent) => {
    e.stopPropagation(); setBusy(true); setMsg(null)
    try {
      const blob = await rankCard({ rango, rangoName, name: profile?.full_name, xp })
      const r = await shareImage(blob, `ethos-${rango}.png`, `¡He ascendido a ${rangoName} en ETHOS GYM! ⚡`)
      if (r === 'downloaded') setMsg('Imagen guardada en tu móvil ✓')
    } catch { setMsg('No se pudo crear la imagen.') } finally { setBusy(false) }
  }
  const estrenar = async (e: React.MouseEvent) => {
    e.stopPropagation()
    // El rango alcanzado se sigue solo (null); uno anterior se fija a mano.
    await setUi(uid, rango === RANGOS[reachedIdx]?.id ? null : rango).catch(() => {})
    setMsg(`Interfaz ${rangoName} activada ✓`)
  }
  const ghost: React.CSSProperties = { flex: 1, height: 46, borderRadius: 14, border: `1px solid ${light ? 'rgba(255,233,168,0.6)' : 'rgba(255,255,255,0.18)'}`, background: light ? 'rgba(0,0,0,0.35)' : 'rgba(255,255,255,0.06)', color: '#F5F5F5', fontFamily: 'inherit', fontSize: 13.5, fontWeight: 800, cursor: 'pointer' }
  return (
    <div style={{ width: '100%' }} onClick={(e) => e.stopPropagation()}>
      <div style={{ display: 'flex', gap: 8, width: '100%' }}>
        <button onClick={share} disabled={busy} style={{ ...ghost, opacity: busy ? 0.6 : 1 }}>{busy ? 'Creando…' : '📸 Compartir'}</button>
        {uid && unlocked && <button onClick={estrenar} disabled={ui === rango} style={{ ...ghost, opacity: ui === rango ? 0.55 : 1, cursor: ui === rango ? 'default' : 'pointer' }}>{ui === rango ? '✓ Interfaz en uso' : '✨ Estrenar interfaz'}</button>}
      </div>
      {msg && <div style={{ fontSize: 12, color: '#4ade80', marginTop: 6, textAlign: 'center' }}>{msg}</div>}
    </div>
  )
}

const SPARKS: [string, number, number, number][] = [['14%', 30, 6, 0], ['28%', 10, 4, 0.4], ['42%', 40, 7, 0.8], ['56%', 20, 5, 0.2], ['68%', 46, 6, 0.65], ['80%', 56, 5, 0.5], ['22%', 70, 5, 1], ['74%', 14, 4, 0.9]]

function Evolucion({ item, remaining, onNext }: { item: { rango: Rango; from?: Rango }; remaining: number; onNext: () => void }) {
  const to = item.rango
  const from = item.from ?? RANGOS[Math.max(0, RANGOS.findIndex((r) => r.id === to.id) - 1)]
  const st = RANK_STYLE[to.id]
  const [run, setRun] = useState(0) // para "ver otra vez"
  const W = 300, H = 353
  return (
    <div role="dialog" aria-label={`Zeus asciende a ${to.name}`} className="ev2-dim" key={run} style={{ position: 'fixed', inset: 0, zIndex: 900, background: 'rgba(11,11,12,0.95)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 'calc(24px + env(safe-area-inset-top)) 28px calc(24px + env(safe-area-inset-bottom))', boxSizing: 'border-box', textAlign: 'center', overflow: 'hidden', fontFamily: 'Montserrat, system-ui, sans-serif', color: '#F4F2EE' }}>
      <div style={{ display: 'grid', placeItems: 'center', height: 24 }}>
        <span className="ev2-pre" style={{ gridArea: '1 / 1', fontSize: 16, fontWeight: 700 }}>¿Qué? ¡Zeus está ascendiendo!</span>
        <span className="ev2-post" style={{ gridArea: '1 / 1', fontSize: 14, letterSpacing: 4, fontWeight: 700, color: '#FF5A4F', textTransform: 'uppercase' }}>¡Has ascendido!</span>
      </div>
      <div style={{ position: 'relative', width: W, height: H, flex: 'none', maxWidth: '100%' }}>
        <div className="ev2-burst" style={{ position: 'absolute', left: -60, top: -40, width: 420, height: 420 }}>
          <div className="ev2-spin" style={{ width: '100%', height: '100%', borderRadius: '50%', background: `repeating-conic-gradient(${st.accent} 0deg 6deg, transparent 6deg 20deg)`, opacity: 0.35 }} />
        </div>
        <div className="ev2-sparks" style={{ position: 'absolute', inset: 0 }}>
          {SPARKS.map(([l, b, sz, d], i) => <span key={i} className="ev2-spark" style={{ position: 'absolute', left: l, bottom: b, width: sz, height: sz, borderRadius: '50%', background: '#fff', boxShadow: '0 0 10px #fff', animationDelay: `${d}s` }} />)}
        </div>
        <div className="ev2-sil" style={{ position: 'absolute', inset: 0 }}>
          <div className="ev2-old" style={{ position: 'absolute', inset: 0, display: 'flex', justifyContent: 'center' }}><Zeus rango={from.id} expresion="sorprendido" pose="reposo" size={W} /></div>
          <div className="ev2-new" style={{ position: 'absolute', inset: 0, display: 'flex', justifyContent: 'center' }}><Zeus rango={to.id} expresion="sorprendido" pose="reposo" size={W} /></div>
        </div>
        <div className="ev2-final" style={{ position: 'absolute', inset: 0, display: 'flex', justifyContent: 'center' }}><Zeus rango={to.id} expresion="feliz" pose="victoria" brillo size={W} /></div>
      </div>
      <div className="ev2-post" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, width: '100%', maxWidth: 340 }}>
        <span style={{ fontSize: 11, letterSpacing: 3, fontWeight: 700, color: '#A8A49E', textTransform: 'uppercase' }}>Rango {st.roman} de VI</span>
        <span style={{ fontFamily: "'Cinzel', Georgia, serif", fontWeight: 900, fontSize: 42, lineHeight: 1.1, letterSpacing: 2, color: st.accent, textTransform: 'uppercase', textShadow: `0 0 22px ${st.glow}` }}>{to.name}</span>
        <p style={{ margin: 0, fontSize: 15.5, lineHeight: 1.5, color: '#B4B0AA' }}>Zeus ha pasado de {from.name} a {to.name} y estrena {st.unlock}</p>
        <RankActions rango={to.id} rangoName={to.name} />
        <button onClick={onNext} style={{ width: '100%', height: 54, marginTop: 4, borderRadius: 16, border: 'none', background: '#E10600', color: '#fff', fontFamily: 'inherit', fontSize: 16, fontWeight: 800, cursor: 'pointer' }}>{remaining > 0 ? `Continuar (${remaining} más)` : 'Continuar'}</button>
        <button onClick={() => setRun((r) => r + 1)} style={{ height: 40, padding: '0 16px', border: 'none', background: 'transparent', color: '#A8A49E', fontFamily: 'inherit', fontSize: 13, textDecoration: 'underline', cursor: 'pointer' }}>Ver la evolución otra vez</button>
      </div>
      <div className="ev2-flash" style={{ position: 'absolute', inset: 0, background: '#fff' }} />
    </div>
  )
}

// ---------- Ascenso al Olimpo (último rango, diseño "Animación ascenso Olympo") ----------
// Escena de 390×844 que se escala para encajar en la pantalla.
const UPS: [number, number, number, number][] = [[150, 0, 6, 0], [178, 20, 4, 0.3], [205, 6, 7, 0.6], [232, 30, 5, 0.15], [162, 40, 4, 0.9], [218, 50, 6, 1.1], [190, 12, 5, 1.3], [140, 60, 4, 0.45], [246, 8, 5, 0.75], [175, 70, 6, 1.0], [212, 64, 4, 0.2], [196, 90, 5, 0.55], [130, 24, 3, 1.2], [258, 40, 3, 0.85]]
const GOLDS: [number, number, number, string, number][] = [[20, 6, 10, '#FFD45C', 0], [60, 4, 8, '#FFF4DE', 1.1], [105, 7, 11, '#E8B04A', 0.5], [150, 5, 9, '#FFD45C', 2.0], [200, 6, 10, '#FFF4DE', 0.8], [245, 4, 8, '#E8B04A', 1.6], [290, 7, 12, '#FFD45C', 0.3], [330, 5, 9, '#FFF4DE', 2.4], [365, 6, 10, '#E8B04A', 1.3], [80, 5, 8, '#FFD45C', 2.8], [175, 4, 7, '#E8B04A', 2.2], [310, 6, 9, '#FFD45C', 1.9]]
const CLOUD = (y: number) => [[20, 100], [80, 80], [150, 95], [215, 70], [285, 90], [350, 78], [400, 102], [-10, 120], [120, 125], [250, 130], [330, 132]].map(([x, cy], i) => <circle key={i} cx={x} cy={cy + y} r={[50, 62, 58, 70, 60, 64, 50, 45, 55, 60, 55][i]} />)

function useStageScale() {
  const calc = () => Math.min(window.innerWidth / 390, window.innerHeight / 844)
  const [k, setK] = useState(calc)
  useEffect(() => { const f = () => setK(calc()); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return k
}

function AscensoOlimpo({ remaining, onNext }: { remaining: number; onNext: () => void }) {
  const [run, setRun] = useState(0)
  const k = useStageScale()
  return (
    <div role="dialog" aria-label="Zeus asciende al Olimpo" style={{ position: 'fixed', inset: 0, zIndex: 900, background: '#030304', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'Montserrat, system-ui, sans-serif' }}>
      <div key={run} style={{ position: 'relative', width: 390, height: 844, flex: 'none', transform: `scale(${k})`, transformOrigin: 'center', overflow: 'hidden', background: '#030304', textAlign: 'center', color: '#F4F2EE' }}>
        <div className="oly-dawn" style={{ position: 'absolute', inset: 0, background: 'radial-gradient(circle at 50% 42%, #7A4E0E 0%, #3A2406 32%, #140C03 62%, #030304 100%)' }} />
        <div className="oly-shake" style={{ position: 'absolute', inset: 0 }}>
          <svg viewBox="0 0 390 844" width="390" height="844" aria-hidden style={{ position: 'absolute', inset: 0 }}>
            <path className="oly-bolt1" d="M268 0 L230 150 L262 160 L204 350 L240 362 L170 600" fill="none" stroke="#FFFFFF" strokeWidth="5" strokeLinejoin="round" style={{ filter: 'drop-shadow(0 0 10px #FFD45C)' }} />
            <path className="oly-bolt2" d="M104 0 L136 130 L106 140 L158 320 L126 332 L176 520" fill="none" stroke="#FFFFFF" strokeWidth="4" strokeLinejoin="round" style={{ filter: 'drop-shadow(0 0 10px #FF2B2B)' }} />
          </svg>
          <div className="oly-temple" style={{ position: 'absolute', left: 0, top: 150, width: 390, height: 400 }}>
            <svg viewBox="0 0 390 400" width="390" height="400" aria-hidden style={{ display: 'block', overflow: 'visible' }}>
              <g fill="rgba(232,176,74,0.10)" stroke="#E8B04A" strokeWidth="2" strokeLinejoin="round" opacity="0.75">
                <path d="M14 120 L195 40 L376 120 Z" />
                <path d="M60 110 L195 58 L330 110 Z" fill="none" strokeWidth="1.5" />
                <rect x="10" y="120" width="370" height="30" rx="2" />
                {[28, 84, 140, 224, 280, 336].map((x) => <g key={x}><rect x={x} y="160" width="26" height="180" rx="3" /><rect x={x - 5} y="150" width="36" height="12" rx="2" /><rect x={x - 5} y="336" width="36" height="10" rx="2" /></g>)}
                <rect x="6" y="346" width="378" height="14" rx="2" />
                <rect x="-6" y="360" width="402" height="14" rx="2" />
                <rect x="-18" y="374" width="426" height="14" rx="2" />
              </g>
              <path d="M30 135 L360 135" stroke="#FFD45C" strokeWidth="1.5" strokeDasharray="6 8" opacity="0.6" />
            </svg>
          </div>
          <div className="oly-beam" style={{ position: 'absolute', left: 115, top: 0, width: 160, height: 600, background: 'linear-gradient(180deg, rgba(255,244,222,0.95) 0%, rgba(255,212,92,0.55) 55%, rgba(255,212,92,0) 100%)', filter: 'blur(10px)' }} />
          <div className="oly-ups" style={{ position: 'absolute', left: 0, top: 0, width: 390, height: 600 }}>
            {UPS.map(([l, b, sz, d], i) => <span key={i} className="oly-up" style={{ position: 'absolute', left: l, bottom: b, width: sz, height: sz, borderRadius: '50%', background: '#FFE9A8', boxShadow: '0 0 12px #FFD45C', animationDelay: `${d}s` }} />)}
          </div>
          <div className="oly-burst" style={{ position: 'absolute', left: -15, top: 165, width: 420, height: 420 }}>
            <div className="oly-spin" style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: 'repeating-conic-gradient(rgba(255,212,92,0.55) 0deg 5deg, transparent 5deg 15deg)' }} />
            <div className="oly-spin2" style={{ position: 'absolute', inset: 60, borderRadius: '50%', background: 'repeating-conic-gradient(rgba(225,6,0,0.35) 0deg 4deg, transparent 4deg 24deg)' }} />
            <div style={{ position: 'absolute', inset: 120, borderRadius: '50%', background: 'radial-gradient(circle, rgba(255,233,168,0.7), rgba(255,233,168,0) 70%)' }} />
          </div>
          <div className="oly-rise" style={{ position: 'absolute', left: 65, top: 222, width: 260, height: 306 }}>
            <div className="oly-sil" style={{ position: 'absolute', inset: 0 }}>
              <div className="oly-old" style={{ position: 'absolute', inset: 0 }}><Zeus rango="titan" expresion="motivado" pose="rayo" size={260} /></div>
              <div className="oly-new" style={{ position: 'absolute', inset: 0 }}><Zeus rango="olimpico" expresion="motivado" pose="rayo" size={260} /></div>
            </div>
            <div className="oly-final" style={{ position: 'absolute', inset: 0 }}><Zeus rango="olimpico" expresion="feliz" pose="victoria" brillo size={260} /></div>
          </div>
          <div className="oly-clouds" style={{ position: 'absolute', left: 0, top: 470, width: 390, height: 380 }}>
            <div className="oly-drift">
              <svg viewBox="0 0 390 230" width="390" height="230" aria-hidden style={{ display: 'block', overflow: 'visible' }}>
                <g fill="#6E6A64" opacity="0.9">{CLOUD(0)}</g>
                <g fill="#C9C4BC">{CLOUD(30)}</g>
                <g fill="#F4F2EE">{CLOUD(70)}</g>
              </svg>
            </div>
          </div>
          {[['#FFE9A8', 6, 0], ['#FF2B2B', 4, 0.18], ['#FFD45C', 3, 0.36]].map(([c, w, d], i) => (
            <div key={i} className="oly-ring" style={{ position: 'absolute', left: 135, top: 315, width: 120, height: 120, borderRadius: '50%', border: `${w}px solid ${c}`, boxShadow: i === 0 ? '0 0 24px #FFD45C' : undefined, boxSizing: 'border-box', animationDelay: `${d}s` }} />
          ))}
          <div className="oly-golds" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
            {GOLDS.map(([l, w, h, c, d], i) => <span key={i} className="oly-gold" style={{ position: 'absolute', left: l, top: -20, width: w, height: h, borderRadius: 2, background: c, animationDelay: `${d}s` }} />)}
          </div>
        </div>
        <div style={{ position: 'absolute', left: 24, right: 24, top: 64, display: 'grid', placeItems: 'center', height: 60 }}>
          <span className="oly-pre1" style={{ gridArea: '1 / 1', fontFamily: "'Cinzel', Georgia, serif", fontWeight: 700, fontSize: 20 }}>El cielo se abre…</span>
          <span className="oly-pre2" style={{ gridArea: '1 / 1', fontFamily: "'Cinzel', Georgia, serif", fontWeight: 700, fontSize: 20, color: '#FFF4DE' }}>Zeus asciende al Olimpo</span>
          <div className="oly-post" style={{ gridArea: '1 / 1', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
            <span style={{ fontSize: 13, letterSpacing: 4, fontWeight: 700, color: '#FFD45C', textTransform: 'uppercase' }}>Rango máximo</span>
            <span style={{ fontFamily: "'Cinzel', Georgia, serif", fontWeight: 700, fontSize: 20 }}>Has llegado al Olimpo</span>
          </div>
        </div>
        <div className="oly-post2" style={{ position: 'absolute', left: 24, right: 24, bottom: 24, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, paddingTop: 28, background: 'linear-gradient(180deg, rgba(3,3,4,0) 0%, rgba(3,3,4,0.85) 30%)' }}>
          <span className="oly-name" style={{ fontFamily: "'Cinzel', Georgia, serif", fontWeight: 900, fontSize: 46, lineHeight: 1.1, letterSpacing: 3, textTransform: 'uppercase' }}>Olímpico</span>
          <p style={{ margin: 0, fontSize: 16, lineHeight: 1.5, color: '#D6D1C8' }}>Corona de rayos, armadura dorada y aura divina. Pocos llegan hasta aquí.</p>
          <RankActions rango="olimpico" rangoName="Olímpico" light />
          <button onClick={onNext} style={{ width: '100%', height: 54, marginTop: 4, borderRadius: 16, border: '1px solid #FFE9A8', background: 'linear-gradient(180deg, #FFD45C, #E8A400)', color: '#121212', fontFamily: 'inherit', fontSize: 16, fontWeight: 800, cursor: 'pointer', boxShadow: '0 0 24px rgba(255,212,92,0.45)' }}>{remaining > 0 ? `Entrar al Olimpo (${remaining} más)` : 'Entrar al Olimpo'}</button>
          <button onClick={() => setRun((r) => r + 1)} style={{ height: 44, padding: '0 16px', border: 'none', background: 'transparent', color: '#D6D1C8', fontFamily: 'inherit', fontSize: 13, textDecoration: 'underline', cursor: 'pointer' }}>Ver el ascenso otra vez</button>
        </div>
      </div>
    </div>
  )
}
