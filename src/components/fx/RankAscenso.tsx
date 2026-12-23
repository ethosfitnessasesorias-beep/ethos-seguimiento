import { useEffect, useRef } from 'react'
import Zeus, { type ZeusRango } from '../zeus/Zeus'
import { playAscenso, stopFx } from '../../lib/fxEngine'
import { RANGOS, rangoAlcanzado, setUi } from '../../lib/logros'
import { useAuth } from '../../lib/auth'

// Ascenso de rango (escudo, telón, tormenta, lava, templo) y pantalla «Nuevo rango».
// Diseño de Claude Design (asc-*, lv-*). Solo estética: no cambia datos, salvo
// «Estrenar mi interfaz», que guarda la interfaz elegida como el resto de la app.
const INFO: Record<Exclude<ZeusRango, 'mortal'>, { roman: string; zeus: string; ui: string }> = {
  espartano: { roman: 'II', zeus: 'Con casco y lanza de bronce', ui: 'Meandro griego y escudo dorado en toda la app' },
  heroe: { roman: 'III', zeus: 'Capa roja y mirada de campeón', ui: 'Telón rojo y rayos de héroe' },
  semidios: { roman: 'IV', zeus: 'Rodeado de electricidad', ui: 'Vórtice de tormenta, rayos y mar embravecido' },
  titan: { roman: 'V', zeus: 'Forjado en lava', ui: 'Volcán, coladas de lava y lago de magma' },
  olimpico: { roman: 'VI', zeus: 'Corona de rayos, armadura dorada y aura', ui: 'Palacio sobre un mar de nubes y rayos de sol' },
}
export const CAMINO_EVENT = 'ethos:camino'

function Fx({ r }: { r: ZeusRango }) {
  if (r === 'espartano') return <><svg className="sp-frame" viewBox="0 0 370 824" preserveAspectRatio="none"><rect x="2" y="2" width="366" height="820" rx="30" /><rect x="9" y="9" width="352" height="806" rx="24" /></svg><div className="sp-shield"><b>Λ</b></div></>
  if (r === 'heroe') return <><div className="he-spot" /><div className="he-c he-l" /><div className="he-c he-r" /></>
  if (r === 'semidios') return <><div className="sd-flash" /><svg className="sd-ring" viewBox="0 0 132 132"><circle cx="66" cy="66" r="62" /></svg></>
  if (r === 'titan') return <div className="tt-glow" />
  return (
    <>
      <div className="ol-rays" />
      <svg className="ol-temple" viewBox="0 0 390 420" preserveAspectRatio="xMidYMax meet">
        <defs><linearGradient id="ascOlTemple" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#ffe9a8" /><stop offset="1" stopColor="#a87412" /></linearGradient></defs>
        <path d="M30 120 L195 30 L360 120 Z" fill="url(#ascOlTemple)" /><rect x="24" y="122" width="342" height="16" fill="#f2c14e" />
        {[40, 106, 172, 238, 304].map((x) => <rect key={x} x={x} y="142" width="34" height="250" fill="url(#ascOlTemple)" />)}
        <rect x="10" y="392" width="370" height="28" fill="#c8961e" />
      </svg>
      <svg className="ol-crown" viewBox="0 0 120 70"><path d="M8 62 L14 18 L38 42 L60 6 L82 42 L106 18 L112 62 Z" fill="#ffd45c" stroke="#a87412" strokeWidth="4" strokeLinejoin="round" /><circle cx="60" cy="6" r="6" fill="#fff6d6" /><circle cx="14" cy="18" r="5" fill="#fff6d6" /><circle cx="106" cy="18" r="5" fill="#fff6d6" /></svg>
    </>
  )
}

export default function RankAscenso({ rango, xp, remaining, onNext }: { rango: Exclude<ZeusRango, 'mortal'>; xp?: number; remaining: number; onNext: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const { profile } = useAuth()
  const uid = profile?.id ?? ''
  const info = INFO[rango]
  const idx = RANGOS.findIndex((r) => r.id === rango)
  const me = RANGOS[idx]
  // «Siguiente» se calcula con los rayos reales (al repetir un ascenso antiguo
  // el siguiente rango no es el de después de ese, sino el que toca ahora).
  const next = xp != null ? RANGOS.find((r) => r.xp > xp) ?? null : RANGOS[idx + 1] ?? null
  const base = next ? (RANGOS[RANGOS.indexOf(next) - 1]?.xp ?? 0) : 0
  const unlocked = idx <= RANGOS.findIndex((r) => r.id === rangoAlcanzado(uid))
  useEffect(() => {
    const el = ref.current
    if (!el) return
    playAscenso(el)
    return () => stopFx(el)
  }, [rango])
  const replay = () => { if (ref.current) playAscenso(ref.current) }
  const estrenar = async () => {
    // El rango alcanzado se sigue solo (null); uno anterior se fija a mano.
    if (uid && unlocked) await setUi(uid, rango === rangoAlcanzado(uid) ? null : rango).catch(() => {})
    onNext()
  }
  const camino = () => { onNext(); window.dispatchEvent(new Event(CAMINO_EVENT)) }
  const pts = (n: number) => n.toLocaleString('es-ES')
  const pct = next && xp != null ? Math.max(0, Math.min(100, ((xp - base) / (next.xp - base)) * 100)) : 100
  return (
    <div data-rango={rango} style={{ position: 'fixed', inset: 0, zIndex: 900 }}>
      <div ref={ref} className="asc" data-r={rango} role="dialog" aria-label={`Has ascendido a ${me.name}`}>
        <canvas className="asc-cv" aria-hidden="true" />
        <div className="asc-fx" aria-hidden="true"><div className="asc-dark" /><Fx r={rango} /></div>
        <div className="lv" style={{ paddingTop: 'max(24px, env(safe-area-inset-top))', paddingBottom: 'max(30px, env(safe-area-inset-bottom))', overflowY: 'auto' }}>
          <div className="lv-top">
            <span className="rv" style={{ ['--i' as string]: 0 }}>Nuevo rango{remaining > 0 ? ` · ${remaining} más` : ''}</span>
            <span style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="asc-replay" aria-label="Repetir animación" onClick={replay}>↻</button>
              <button type="button" className="lv-x" aria-label="Cerrar" onClick={onNext} style={{ cursor: 'pointer' }}>×</button>
            </span>
          </div>
          <div className="lv-crest rv" style={{ ['--i' as string]: 0 }}>{info.roman}</div>
          <p className="lv-k rv" style={{ ['--i' as string]: 1 }}>Rango {info.roman} de VI · has ascendido a</p>
          <h1 className="lv-n t-h rv" style={{ ['--i' as string]: 1 }}>{me.name}</h1>
          <div className="lv-z"><Zeus rango={rango} expresion="feliz" pose="victoria" brillo={rango === 'olimpico'} size={150} /></div>
          <div className="lv-list rv" style={{ ['--i' as string]: 4 }}>
            <div className="lv-row"><span className="lv-ic">⚡</span><div><b>Zeus {me.name}</b><span>{info.zeus}</span></div></div>
            <div className="lv-row"><span className="lv-ic">◈</span><div><b>Interfaz {me.name}</b><span>{info.ui}</span></div></div>
          </div>
          {unlocked && <button type="button" className="lv-btn rv" style={{ ['--i' as string]: 5 }} onClick={estrenar}>Estrenar mi interfaz</button>}
          <button type="button" className="lv-btn2 rv" style={{ ['--i' as string]: 6, cursor: 'pointer' }} onClick={camino}>Ver el camino al Olimpo</button>
          {xp != null && (
            <div className="lv-next rv" style={{ ['--i' as string]: 7 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                {next ? <><span>Siguiente: <b style={{ color: '#f5f5f5' }}>{next.name}</b></span><span>{pts(xp)} / {pts(next.xp)} ⚡</span></> : <><span>Rango máximo</span><span>{pts(xp)} ⚡</span></>}
              </div>
              <div className="lv-bar"><i style={{ width: `${pct}%` }} /></div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
