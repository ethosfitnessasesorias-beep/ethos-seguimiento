import { useEffect, useMemo, useRef, useState } from 'react'

// Celebración a pantalla completa al terminar un entreno ("¡ENHORABUENA!").
// Basada en el diseño Animacion_Enhorabuena_ETHOS. Se cierra sola a los 6,7 s
// o con "VER RESUMEN" / Escape, y deja ver el resumen del entreno debajo.

export interface CelebrationData {
  duration: string // "1:04:32" o "45:12"
  volume: number // kg totales
  setsDone: number
  setsTotal: number
  volDelta: number | null // % de volumen frente a la última vez (null = primera vez)
  lastDate: string | null // "06 JUL"
  prs: number // récords nuevos
  subtitle: string // "Sesión A · Semana 2"
}

const COLORS = ['var(--accent)', '#ffffff', '#f5c242', '#ff5a45', '#f5c242']
const WORD = 'ENHORABUENA'
const thou = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')

// Confeti con semilla fija: mismo reparto en cada render (sin saltos).
function useConfetti() {
  return useMemo(() => {
    let sd = 7
    const rnd = () => { sd = (sd * 9301 + 49297) % 233280; return sd / 233280 }
    const fall = Array.from({ length: 56 }, (_, i) => ({
      left: `${Math.round(rnd() * 100)}%`, w: 5 + Math.round(rnd() * 5), h: 9 + Math.round(rnd() * 8), color: COLORS[i % COLORS.length],
      dx: Math.round((rnd() - 0.5) * 160), r: Math.round((rnd() - 0.5) * 1080), dur: (2.6 + rnd() * 1.8).toFixed(2), delay: (0.35 + rnd() * 1.6).toFixed(2),
    }))
    const shots = Array.from({ length: 28 }, (_, i) => {
      const L = i % 2 === 0
      const w = 5 + Math.round(rnd() * 4), h = 8 + Math.round(rnd() * 7)
      const px = Math.round((60 + rnd() * 170) * (L ? 1 : -1)), py = -Math.round(330 + rnd() * 300)
      return { L, w, h, color: COLORS[(i + 1) % COLORS.length], px, py, ex: Math.round(px * 1.35), ey: py + 520, r: Math.round((rnd() - 0.5) * 900), dur: (2.2 + rnd()).toFixed(2), delay: (0.15 + rnd() * 0.25).toFixed(2) }
    })
    return { fall, shots }
  }, [])
}

export default function Celebration({ data, onClose }: { data: CelebrationData; onClose: () => void }) {
  const { fall, shots } = useConfetti()
  const [k, setK] = useState(0) // progreso del contador (0 → 1)
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    try { navigator.vibrate?.([90, 70, 90, 70, 260]) } catch { /* sin vibración */ }
    let raf = 0
    // El contador de volumen y series empieza a los 2,15 s y dura 1,2 s.
    const startT = window.setTimeout(() => {
      const t0 = performance.now()
      const step = () => {
        const x = Math.min(1, (performance.now() - t0) / 1200)
        setK(1 - Math.pow(1 - x, 3))
        if (x < 1) raf = requestAnimationFrame(step)
      }
      raf = requestAnimationFrame(step)
    }, 2150)
    const closeT = window.setTimeout(() => closeRef.current(), 6700) // se cierra sola tras el fundido
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeRef.current() }
    window.addEventListener('keydown', onKey)
    return () => { clearTimeout(startT); clearTimeout(closeT); cancelAnimationFrame(raf); window.removeEventListener('keydown', onKey) }
  }, [])

  const delta = data.volDelta
  return (
    <div className="cb-root" role="dialog" aria-modal="true" aria-label="Enhorabuena, entreno completado">
      <div className="cb-stage">
        <div className="cb-bg" />
        {fall.map((c, i) => (
          <div key={`f${i}`} className="cb-conf" aria-hidden="true" style={{ left: c.left, width: c.w, height: c.h, background: c.color, ['--dx' as string]: `${c.dx}px`, ['--r' as string]: `${c.r}deg`, animationDuration: `${c.dur}s`, animationDelay: `${c.delay}s` }} />
        ))}
        {shots.map((c, i) => (
          <div key={`s${i}`} className="cb-shot" aria-hidden="true" style={{ ...(c.L ? { left: 14 } : { right: 14 }), width: c.w, height: c.h, background: c.color, ['--px' as string]: `${c.px}px`, ['--py' as string]: `${c.py}px`, ['--ex' as string]: `${c.ex}px`, ['--ey' as string]: `${c.ey}px`, ['--r' as string]: `${c.r}deg`, animationDuration: `${c.dur}s`, animationDelay: `${c.delay}s` }} />
        ))}
        <div className="cb-content">
          <div className="cb-col">
            <div className="cb-hero">
              <div className="cb-glow" aria-hidden="true" />
              <div className="cb-beams" aria-hidden="true" />
              <div className="cb-ring" style={{ animationDelay: '.5s' }} aria-hidden="true" />
              <div className="cb-ring red" style={{ animationDelay: '.72s' }} aria-hidden="true" />
              <div className="cb-medal">
                <svg className="cb-cup" viewBox="0 0 24 24" aria-hidden="true">
                  <path className="cb-cup-fill" d="M7.6 4.6h8.8v4.3a4.4 4.4 0 01-8.8 0V4.6z" />
                  <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 01-10 0V4z" />
                  <path d="M17 5h3v2a3 3 0 01-3 3M7 5H4v2a3 3 0 003 3" />
                </svg>
              </div>
            </div>
            <div className="cb-word" aria-label={WORD}>
              {WORD.split('').map((ch, i) => <span key={i} className="cb-l" aria-hidden="true" style={{ animationDelay: `${(0.95 + i * 0.06).toFixed(2)}s` }}>{ch}</span>)}
            </div>
            <div className="cb-sub">RUTINA COMPLETADA</div>
            <div className="cb-sub2">{data.subtitle}</div>
            <div className="cb-stats">
              <div className="cb-stat" style={{ animationDelay: '2.1s' }}><div className="cb-stat-v">{data.duration}</div><div className="cb-stat-l">Duración</div></div>
              <div className="cb-stat" style={{ animationDelay: '2.22s' }}><div className="cb-stat-v">{thou(data.volume * k)} kg</div><div className="cb-stat-l">Volumen</div></div>
              <div className="cb-stat" style={{ animationDelay: '2.34s' }}><div className="cb-stat-v">{Math.round(data.setsDone * k)}/{data.setsTotal}</div><div className="cb-stat-l">Series</div></div>
            </div>
            {(data.prs > 0 || delta != null) && (
              <div className="cb-badges">
                {data.prs > 0 && (
                  <div className="cb-badge cb-pr" style={{ animationDelay: '2.85s' }}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 01-10 0V4z" /><path d="M17 5h3v2a3 3 0 01-3 3M7 5H4v2a3 3 0 003 3" /></svg>
                    <span>{data.prs === 1 ? 'NUEVO RÉCORD' : `${data.prs} RÉCORDS NUEVOS`}</span>
                  </div>
                )}
                {delta != null && (
                  <div className="cb-badge cb-vol" style={{ animationDelay: '3s', ...(delta < 0 ? { color: 'rgba(var(--text-rgb),.75)', borderColor: 'rgba(var(--line-rgb),.2)', background: 'rgba(var(--line-rgb),.06)' } : {}) }}>
                    {delta >= 0 ? '+' : ''}{(delta * k).toFixed(1)}% VOLUMEN{data.lastDate ? ` vs. ${data.lastDate}` : ''}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
      <button type="button" className="cb-btn" onClick={() => closeRef.current()}>VER RESUMEN ›</button>
    </div>
  )
}
