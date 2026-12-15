import { useEffect, useRef } from 'react'

// Reproductor de YouTube con la IFrame Player API, para saber por dónde va
// el vídeo (progreso) y cuándo termina. Carga la API una sola vez.

declare global {
  interface Window {
    YT?: YTNamespace
    onYouTubeIframeAPIReady?: () => void
  }
}
interface YTPlayer {
  getCurrentTime(): number
  getDuration(): number
  seekTo(s: number, allow: boolean): void
  destroy(): void
}
interface YTNamespace {
  Player: new (el: HTMLElement, opts: {
    videoId: string
    playerVars?: Record<string, string | number>
    events?: { onReady?: (e: { target: YTPlayer }) => void; onStateChange?: (e: { data: number; target: YTPlayer }) => void }
  }) => YTPlayer
  PlayerState: { ENDED: number; PLAYING: number; PAUSED: number }
}

let apiPromise: Promise<YTNamespace> | null = null
function loadApi(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT)
  if (apiPromise) return apiPromise
  apiPromise = new Promise((resolve) => {
    const prev = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => { prev?.(); resolve(window.YT!) }
    const s = document.createElement('script')
    s.src = 'https://www.youtube.com/iframe_api'
    document.head.appendChild(s)
  })
  return apiPromise
}

interface Props {
  videoId: string
  startAt?: number
  autoplay?: boolean
  /** Cada ~4 s mientras reproduce, y al pausar: posición y duración. */
  onProgress?: (positionS: number, durationS: number) => void
  onEnded?: (durationS: number) => void
}

export default function YouTubePlayer({ videoId, startAt = 0, autoplay = false, onProgress, onEnded }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const player = useRef<YTPlayer | null>(null)
  const timer = useRef<number | null>(null)
  const cbs = useRef({ onProgress, onEnded })
  cbs.current = { onProgress, onEnded }

  useEffect(() => {
    let cancelled = false
    const mount = document.createElement('div')
    host.current?.appendChild(mount)
    loadApi().then((YT) => {
      if (cancelled) return
      player.current = new YT.Player(mount, {
        videoId,
        playerVars: { modestbranding: 1, rel: 0, playsinline: 1, autoplay: autoplay ? 1 : 0, start: Math.floor(startAt) },
        events: {
          onStateChange: (e) => {
            const p = e.target
            const stop = () => { if (timer.current) { window.clearInterval(timer.current); timer.current = null } }
            if (e.data === YT.PlayerState.PLAYING) {
              stop()
              timer.current = window.setInterval(() => cbs.current.onProgress?.(p.getCurrentTime(), p.getDuration()), 4000)
            } else if (e.data === YT.PlayerState.PAUSED) {
              stop()
              cbs.current.onProgress?.(p.getCurrentTime(), p.getDuration())
            } else if (e.data === YT.PlayerState.ENDED) {
              stop()
              cbs.current.onEnded?.(p.getDuration())
            }
          },
        },
      })
    })
    return () => {
      cancelled = true
      if (timer.current) window.clearInterval(timer.current)
      try { player.current?.destroy() } catch { /* ya destruido */ }
      player.current = null
      mount.remove()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoId])

  return (
    <div style={{ position: 'relative', aspectRatio: '16/9', background: '#000', borderRadius: 16, overflow: 'hidden', border: '1px solid rgba(var(--line-rgb),0.06)' }}>
      <div ref={host} style={{ position: 'absolute', inset: 0 }} className="yt-host" />
      <style>{`.yt-host iframe{position:absolute;inset:0;width:100%;height:100%;border:0}`}</style>
    </div>
  )
}
