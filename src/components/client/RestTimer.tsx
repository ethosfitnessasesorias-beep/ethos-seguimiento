import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { colors, mut } from '../../theme'

// Temporizador de descanso.
//  · Panel inferior con la cuenta atrás, −15s / +15s y Saltar.
//  · Tocar FUERA del panel ya no lo cierra: se encoge como una gota de agua
//    hasta quedar como una burbuja en un lateral, con la cuenta atrás. Así se
//    puede ver el siguiente ejercicio, apuntar pesos, etc.
//  · La burbuja se arrastra; al soltarla se pega al borde más cercano.
//  · Tocarla la vuelve a desplegar.

type Mode = 'sheet' | 'toBubble' | 'bubble' | 'toSheet'
type Side = 'left' | 'right'

const SIZE = 66 // diámetro de la burbuja
const EDGE = 12 // separación del borde
// Dónde dejó la burbuja el cliente: se recuerda durante la sesión para el siguiente descanso.
let lastPos: { side: Side; y: number } | null = null

const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
const topLimit = () => 72 // por debajo de la cabecera fija del entreno
const bottomLimit = () => window.innerHeight - SIZE - 16
const clampY = (y: number) => Math.min(Math.max(y, topLimit()), Math.max(topLimit(), bottomLimit()))
const clampX = (x: number) => Math.min(Math.max(x, EDGE), window.innerWidth - SIZE - EDGE)
// Por defecto, a la derecha y por encima de la barra inferior de navegación.
const defaultY = () => clampY(window.innerHeight - SIZE - 150)
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

export default function RestTimer({ total, left, onSkip, onAdd, onReduce }: { total: number; left: number; onSkip: () => void; onAdd: () => void; onReduce: () => void }) {
  const [mode, setMode] = useState<Mode>('sheet')
  const [pos, setPos] = useState<{ side: Side; y: number }>(() => lastPos ? { ...lastPos, y: clampY(lastPos.y) } : { side: 'right', y: defaultY() })
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null) // posición libre mientras se arrastra
  const [settle, setSettle] = useState(0) // cada vez que cambia, la burbuja hace el efecto "gota" al posarse
  const sheetRef = useRef<HTMLDivElement>(null)
  const blobRef = useRef<HTMLDivElement>(null)
  const fromRect = useRef<{ left: number; top: number; width: number; height: number } | null>(null)
  const dragInfo = useRef<{ sx: number; sy: number; ox: number; oy: number; moved: boolean } | null>(null)
  const finished = left === 0
  const pct = total ? left / total : 0
  const accent = finished ? colors.green : colors.accent

  const bubbleXY = (p = pos) => ({ x: p.side === 'right' ? window.innerWidth - SIZE - EDGE : EDGE, y: clampY(p.y) })

  // Si cambia el tamaño de la pantalla (giro), la burbuja se recoloca dentro.
  useEffect(() => {
    const onResize = () => setPos((p) => ({ ...p, y: clampY(p.y) }))
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const minimize = () => {
    if (mode !== 'sheet') return
    if (reducedMotion() || !sheetRef.current) { setMode('bubble'); return }
    const r = sheetRef.current.getBoundingClientRect()
    fromRect.current = { left: r.left, top: r.top, width: r.width, height: r.height }
    setMode('toBubble')
  }
  const expand = () => {
    if (mode !== 'bubble') return
    if (reducedMotion()) { setMode('sheet'); return }
    const b = bubbleXY()
    fromRect.current = { left: b.x, top: b.y, width: SIZE, height: SIZE }
    setMode('toSheet')
  }

  // Animación "gota de agua" entre el panel y la burbuja (en los dos sentidos).
  useLayoutEffect(() => {
    if (mode !== 'toBubble' && mode !== 'toSheet') return
    const blob = blobRef.current
    const from = fromRect.current
    if (!blob || !from) { setMode(mode === 'toBubble' ? 'bubble' : 'sheet'); return }
    const b = bubbleXY()
    const bubble = { left: b.x, top: b.y, width: SIZE, height: SIZE }
    let sheet = from
    if (mode === 'toSheet') {
      const r = sheetRef.current?.getBoundingClientRect()
      sheet = r ? { left: r.left, top: r.top, width: r.width, height: r.height } : from
    } else {
      sheet = from
    }
    const c = (x: { left: number; top: number; width: number; height: number }) => ({ cx: x.left + x.width / 2, cy: x.top + x.height / 2 })
    const box = (cx: number, cy: number, w: number, h: number, radius: string) => ({ left: `${cx - w / 2}px`, top: `${cy - h / 2}px`, width: `${w}px`, height: `${h}px`, borderRadius: radius })
    const sc = c(sheet), bc = c(bubble)
    const mid = { cx: sc.cx + (bc.cx - sc.cx) * 0.55, cy: sc.cy + (bc.cy - sc.cy) * 0.55 }
    const midSize = Math.max(SIZE * 1.6, Math.min(sheet.width, sheet.height) * 0.55)
    const sheetFrame = box(sc.cx, sc.cy, sheet.width, sheet.height, '22px 22px 0 0')
    let frames: Keyframe[]
    if (mode === 'toBubble') {
      frames = [
        { ...sheetFrame, offset: 0 },
        { ...box(mid.cx, mid.cy, midSize * 1.1, midSize * 0.9, '50%'), offset: 0.45 },
        { ...box(bc.cx, bc.cy, SIZE * 1.24, SIZE * 0.8, '50%'), offset: 0.78 },
        { ...box(bc.cx, bc.cy, SIZE * 0.9, SIZE * 1.1, '50%'), offset: 0.9 },
        { ...box(bc.cx, bc.cy, SIZE, SIZE, '50%'), offset: 1 },
      ]
    } else {
      frames = [
        { ...box(bc.cx, bc.cy, SIZE, SIZE, '50%'), offset: 0 },
        { ...box(bc.cx, bc.cy, SIZE * 0.82, SIZE * 1.18, '50%'), offset: 0.15 },
        { ...box(mid.cx, mid.cy, midSize * 0.95, midSize * 1.05, '50%'), offset: 0.5 },
        { ...box(sc.cx, sc.cy - 6, sheet.width, sheet.height + 12, '26px 26px 0 0'), offset: 0.82 },
        { ...sheetFrame, offset: 1 },
      ]
    }
    const anim = blob.animate(frames, { duration: mode === 'toBubble' ? 560 : 480, easing: 'cubic-bezier(.45,0,.2,1)', fill: 'forwards' })
    let done = false
    const finish = () => {
      if (done) return
      done = true
      if (mode === 'toBubble') { setMode('bubble'); setSettle((s) => s + 1) } else setMode('sheet')
    }
    anim.onfinish = finish
    const safety = window.setTimeout(finish, 900) // por si el navegador no avisa del final
    return () => { clearTimeout(safety); anim.cancel() }
  }, [mode]) // eslint-disable-line react-hooks/exhaustive-deps

  // ---- arrastre de la burbuja ----
  const onPointerDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture?.(e.pointerId)
    const b = bubbleXY()
    dragInfo.current = { sx: e.clientX, sy: e.clientY, ox: b.x, oy: b.y, moved: false }
  }
  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragInfo.current
    if (!d) return
    const dx = e.clientX - d.sx, dy = e.clientY - d.sy
    if (!d.moved && Math.hypot(dx, dy) > 6) d.moved = true
    if (d.moved) setDrag({ x: clampX(d.ox + dx), y: clampY(d.oy + dy) })
  }
  const onPointerUp = (e: React.PointerEvent) => {
    const d = dragInfo.current
    dragInfo.current = null
    if (!d) return
    if (!d.moved) { expand(); return }
    const x = clampX(d.ox + e.clientX - d.sx)
    const np = { side: (x + SIZE / 2 < window.innerWidth / 2 ? 'left' : 'right') as Side, y: clampY(d.oy + e.clientY - d.sy) }
    lastPos = np
    setPos(np)
    setDrag(null)
    setSettle((s) => s + 1)
  }
  const onPointerCancel = () => { dragInfo.current = null; setDrag(null) }

  const stepBtn: React.CSSProperties = { width: 54, height: 54, flex: 'none', borderRadius: '50%', background: colors.surface2, border: '1px solid rgba(var(--line-rgb),0.12)', color: colors.text, fontFamily: 'inherit', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }
  const R = 46
  const C = 2 * Math.PI * R
  const showSheet = mode === 'sheet' || mode === 'toSheet'
  const b = drag ?? bubbleXY()
  const r2 = 27
  const C2 = 2 * Math.PI * r2

  return (
    <>
      {/* fondo oscuro: sólo con el panel abierto. Tocarlo minimiza (ya no salta el descanso). */}
      {mode !== 'bubble' && (
        <div onClick={minimize} className={mode === 'toBubble' ? 'rt-backdrop-out' : 'rt-backdrop-in'}
          style={{ position: 'fixed', inset: 0, zIndex: 119, background: 'rgba(0,0,0,0.55)' }} />
      )}

      {/* panel */}
      {showSheet && (
        <div style={{ position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 120, display: 'flex', justifyContent: 'center', pointerEvents: 'none' }}>
          <div ref={sheetRef} onClick={(e) => e.stopPropagation()} className={mode === 'sheet' ? 'anim-up' : undefined}
            style={{ pointerEvents: 'auto', visibility: mode === 'toSheet' ? 'hidden' : 'visible', width: '100%', maxWidth: 480, background: '#0e0e0e', borderTop: `2px solid ${accent}`, borderRadius: '22px 22px 0 0', padding: '22px 20px calc(18px + env(safe-area-inset-bottom))', boxShadow: '0 -10px 40px rgba(0,0,0,0.6)' }}>
            <div style={{ fontSize: 11, letterSpacing: 1.5, fontWeight: 700, color: finished ? colors.green : mut(0.5), textAlign: 'center' }}>{finished ? '¡DESCANSO TERMINADO!' : 'DESCANSO'}</div>
            <div style={{ position: 'relative', width: 120, height: 120, margin: '14px auto 4px' }}>
              <svg width="120" height="120" viewBox="0 0 120 120" style={{ transform: 'rotate(-90deg)' }}>
                <circle cx="60" cy="60" r={R} fill="none" stroke="rgba(var(--line-rgb),0.08)" strokeWidth="8" />
                <circle cx="60" cy="60" r={R} fill="none" stroke={accent} strokeWidth="8" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - pct)} style={{ transition: 'stroke-dashoffset 1s linear' }} />
              </svg>
              <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 32, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>{fmt(left)}</div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14, marginTop: 10 }}>
              <button onClick={onReduce} style={stepBtn}>−15s</button>
              <button onClick={onSkip} className="tap" style={{ flex: 1, maxWidth: 180, background: finished ? colors.green : colors.accent, border: 'none', color: finished ? '#062' : '#fff', borderRadius: 14, padding: '16px', fontFamily: 'inherit', fontSize: 14.5, fontWeight: 800, cursor: 'pointer' }}>{finished ? 'Seguir ›' : 'Saltar descanso'}</button>
              <button onClick={onAdd} style={stepBtn}>+15s</button>
            </div>
            <button onClick={minimize} style={{ display: 'block', margin: '12px auto 0', background: 'none', border: 'none', color: mut(0.45), fontFamily: 'inherit', fontSize: 11.5, fontWeight: 600, cursor: 'pointer', padding: 4 }}>
              Minimizar · o toca fuera para seguir viendo el entreno
            </button>
          </div>
        </div>
      )}

      {/* gota que viaja entre el panel y la burbuja */}
      {(mode === 'toBubble' || mode === 'toSheet') && (
        <div ref={blobRef} aria-hidden="true" style={{ position: 'fixed', zIndex: 121, pointerEvents: 'none', background: 'radial-gradient(circle at 35% 30%, #1d1d1d 0%, #0e0e0e 70%)', boxShadow: `0 0 0 2px ${accent}, 0 12px 34px rgba(0,0,0,0.55)`, ...(fromRect.current ? { left: fromRect.current.left, top: fromRect.current.top, width: fromRect.current.width, height: fromRect.current.height } : {}) }} />
      )}

      {/* burbuja */}
      {mode === 'bubble' && (
        <button type="button" aria-label={finished ? 'Descanso terminado. Toca para abrir' : `Descanso: ${fmt(left)}. Toca para abrir; arrastra para moverlo`}
          onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerCancel}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); expand() } }}
          style={{ position: 'fixed', zIndex: 120, left: b.x, top: b.y, width: SIZE, height: SIZE, padding: 0, border: 'none', background: 'none', touchAction: 'none', cursor: drag ? 'grabbing' : 'grab', userSelect: 'none', WebkitUserSelect: 'none',
            transition: drag ? 'none' : 'left .42s cubic-bezier(.34,1.56,.64,1), top .42s cubic-bezier(.34,1.56,.64,1)' }}>
          <div key={settle} className={`rt-drop${finished ? ' rt-pulse' : ''}`}
            style={{ position: 'relative', width: '100%', height: '100%', borderRadius: '50%', background: 'radial-gradient(circle at 35% 30%, #1d1d1d 0%, #0e0e0e 70%)', boxShadow: `0 0 0 2px ${accent}, 0 10px 26px rgba(0,0,0,0.55)`, display: 'flex', alignItems: 'center', justifyContent: 'center',
              transform: drag ? 'scale(1.08)' : undefined, transition: 'transform .15s ease-out' }}>
            {settle > 0 && <span key={`r${settle}`} className="rt-ripple" style={{ ['--rt-c' as string]: accent }} aria-hidden="true" />}
            <svg width={SIZE} height={SIZE} viewBox="0 0 66 66" style={{ position: 'absolute', inset: 0, transform: 'rotate(-90deg)' }} aria-hidden="true">
              <circle cx="33" cy="33" r={r2} fill="none" stroke="rgba(var(--line-rgb),0.08)" strokeWidth="4" />
              <circle cx="33" cy="33" r={r2} fill="none" stroke={accent} strokeWidth="4" strokeLinecap="round" strokeDasharray={C2} strokeDashoffset={C2 * (1 - pct)} style={{ transition: 'stroke-dashoffset 1s linear' }} />
            </svg>
            <span style={{ position: 'relative', fontSize: finished ? 13 : 14.5, fontWeight: 800, color: finished ? colors.green : colors.text, fontVariantNumeric: 'tabular-nums', letterSpacing: finished ? 0.5 : 0 }}>{finished ? '¡YA!' : fmt(left)}</span>
          </div>
        </button>
      )}
    </>
  )
}
