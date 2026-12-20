import { useEffect, useRef } from 'react'
import Zeus, { type ZeusRango } from '../zeus/Zeus'
import { playIntro, stopFx } from '../../lib/fxEngine'

// Intro 3·2·1 al empezar un entreno, distinta según la interfaz (rango) elegida.
// Diseño de Claude Design (ri-*). Dura ≈ 4,6 s; se puede saltar.
const TXT: Record<ZeusRango, { pre: string; word: string; roman: string; name: string }> = {
  mortal: { pre: 'Vamos', word: '¡A por ello!', roman: 'I', name: 'Mortal' },
  espartano: { pre: 'Esto es', word: '¡Esparta!', roman: 'II', name: 'Espartano' },
  heroe: { pre: 'Es tu momento', word: '¡Brilla!', roman: 'III', name: 'Héroe' },
  semidios: { pre: 'Desata', word: '¡La tormenta!', roman: 'IV', name: 'Semidiós' },
  titan: { pre: 'Que tiemble', word: '¡El suelo!', roman: 'V', name: 'Titán' },
  olimpico: { pre: 'Que tiemble', word: '¡El Olimpo!', roman: 'VI', name: 'Olímpico' },
}
export const INTRO_MS = 4600

function Fx({ r }: { r: ZeusRango }) {
  if (r === 'mortal') return <><div className="rays" /><div className="beat" /><div className="slash" /></>
  if (r === 'espartano') return <><svg className="sp-frame" viewBox="0 0 370 824" preserveAspectRatio="none" style={{ zIndex: 3 }}><rect x="2" y="2" width="366" height="820" rx="30" /><rect x="9" y="9" width="352" height="806" rx="24" /></svg><div className="shield" /><div className="spear a" /><div className="spear b" /></>
  if (r === 'heroe') return <><div className="he-spot" /><div className="stars" /><div className="he-c he-l" /><div className="he-c he-r" /></>
  if (r === 'semidios') return <><div className="storm" /><svg className="ering" viewBox="0 0 300 300"><circle cx="150" cy="150" r="140" /></svg></>
  if (r === 'titan') return <div className="lava" />
  return (
    <>
      <div className="ol-rays" />
      <svg className="ol-temple" viewBox="0 0 390 420" preserveAspectRatio="xMidYMax meet">
        <defs><linearGradient id="riOlTemple" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#ffe9a8" /><stop offset="1" stopColor="#a87412" /></linearGradient></defs>
        <path d="M30 120 L195 30 L360 120 Z" fill="url(#riOlTemple)" /><rect x="24" y="122" width="342" height="16" fill="#f2c14e" />
        {[40, 106, 172, 238, 304].map((x) => <rect key={x} x={x} y="142" width="34" height="250" fill="url(#riOlTemple)" />)}
        <rect x="10" y="392" width="370" height="28" fill="#c8961e" />
      </svg>
      <svg className="ol-crown" viewBox="0 0 120 70"><path d="M8 62 L14 18 L38 42 L60 6 L82 42 L106 18 L112 62 Z" fill="#ffd45c" stroke="#a87412" strokeWidth="4" strokeLinejoin="round" /><circle cx="60" cy="6" r="6" fill="#fff6d6" /><circle cx="14" cy="18" r="5" fill="#fff6d6" /><circle cx="106" cy="18" r="5" fill="#fff6d6" /></svg>
    </>
  )
}

export default function RankIntro({ rango, day, meta, onSkip }: { rango: ZeusRango; day: string; meta: string; onSkip: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const t = TXT[rango]
  useEffect(() => {
    const el = ref.current
    if (!el) return
    playIntro(el)
    return () => stopFx(el)
  }, [rango])
  return (
    <div data-rango={rango} style={{ position: 'fixed', inset: 0, zIndex: 300 }}>
      <div ref={ref} className="ri" data-r={rango} role="dialog" aria-label="Empezando entrenamiento">
        <div className="ri-stage">
          <div className="ri-bg" />
          <div className="ri-fx" aria-hidden="true"><Fx r={rango} /></div>
          {(['n3', 'n2', 'n1'] as const).map((n) => [<div key={n + 'r'} className={`ri-ring ${n}`} aria-hidden="true" />, <div key={n} className={`ri-num ${n}`} aria-hidden="true">{n.slice(1)}</div>])}
          <canvas className="ri-cv" aria-hidden="true" />
          <div className="ri-flash" />
          <div className="ri-final">
            <div className="ri-word"><small>{t.pre}</small>{t.word}</div>
            <div className="ri-zeus"><Zeus rango={rango} expresion="feliz" pose="victoria" brillo={rango === 'olimpico'} size={140} /></div>
            <div className="ri-badge">Rango {t.roman} · {t.name}</div>
            <div className="ri-day">{day.toUpperCase()}</div>
            <div className="ri-meta">{meta}</div>
          </div>
        </div>
        <button type="button" className="ri-skip" onClick={onSkip}>SALTAR ›</button>
        <div className="ri-prog" aria-hidden="true"><i /></div>
      </div>
    </div>
  )
}
