import { useEffect, useRef, useState } from 'react'
import { colors, mut } from '../theme'
import { exerciseImageUrl, exerciseVideoId, type Exercise } from '../lib/exercises'

// Imagen del ejercicio (GIF o miniatura de vídeo) con carga perezosa,
// esqueleto mientras llega y aparición en fundido. Si el medio es un vídeo
// de YouTube, al tocar se abre dentro de la app (no sale a YouTube).

interface Props {
  exercise: Pick<Exercise, 'name' | 'media_source' | 'media_path'> | null
  /** Alto en px (el ancho se adapta). */
  height?: number
  radius?: number
  onOpenVideo?: (videoId: string) => void
}

export default function ExerciseMedia({ exercise, height = 190, radius = 16, onOpenVideo }: Props) {
  const url = exercise ? exerciseImageUrl(exercise) : null
  const videoId = exercise ? exerciseVideoId(exercise) : null
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(false)
  const [visible, setVisible] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setLoaded(false)
    setFailed(false)
  }, [url])

  // Solo se descarga cuando entra en pantalla.
  useEffect(() => {
    const el = ref.current
    if (!el || visible) return
    if (!('IntersectionObserver' in window)) return void setVisible(true)
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setVisible(true); io.disconnect() } }, { rootMargin: '200px' })
    io.observe(el)
    return () => io.disconnect()
  }, [visible])

  const box: React.CSSProperties = { position: 'relative', height, borderRadius: radius, overflow: 'hidden', background: colors.surface2, border: '1px solid rgba(var(--line-rgb),0.06)' }

  if (!url || failed) {
    return (
      <div ref={ref} style={{ ...box, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, color: mut(0.35) }}>
        <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M6.5 6.5v11M17.5 6.5v11M3 9.5v5M21 9.5v5M6.5 12h11" /></svg>
        <span style={{ fontSize: 11, fontWeight: 600 }}>{exercise ? 'Sin demostración' : 'Ejercicio sin asignar'}</span>
      </div>
    )
  }

  const clickable = !!videoId && !!onOpenVideo
  return (
    <div
      ref={ref}
      onClick={clickable ? () => onOpenVideo!(videoId!) : undefined}
      className={clickable ? 'tap' : undefined}
      style={{ ...box, cursor: clickable ? 'pointer' : 'default' }}
    >
      {!loaded && <div className="anim-skeleton" style={{ position: 'absolute', inset: 0 }} />}
      {visible && (
        <img
          src={url}
          alt={exercise?.name ?? ''}
          loading="lazy"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          style={{ width: '100%', height: '100%', objectFit: 'contain', background: '#fff', display: 'block', opacity: loaded ? 1 : 0, transition: 'opacity .35s ease' }}
        />
      )}
      {videoId && loaded && (
        <span style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%,-50%)', width: 50, height: 50, borderRadius: '50%', background: 'rgba(var(--accent-rgb),0.92)', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 8px 24px rgba(0,0,0,0.5)' }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="#fff"><path d="M7 4.5v15l13-7.5z" /></svg>
        </span>
      )}
    </div>
  )
}
