import { useMemo } from 'react'
import { CATS, RANGOS, type LogroState } from '../../lib/logros'
import Zeus from '../zeus/Zeus'
import Badge from './Badge'

// ============================================================
//  Celebración al conseguir un logro o subir de rango
// ============================================================
// El color de todo (rayos, partículas, brillo) es el de la categoría del
// logro; los especiales y las subidas de rango, dorados.

export type Celebracion =
  | { kind: 'logro'; logro: LogroState }
  | { kind: 'rango'; rango: (typeof RANGOS)[number] }
  | { kind: 'resumen'; n: number; rango: (typeof RANGOS)[number] }

const GOLD = { color: '#F5C542', color2: '#B7791F' }

export default function LogroUnlock({ item, remaining, onNext }: { item: Celebracion; remaining: number; onNext: () => void }) {
  const gold = item.kind !== 'logro' || item.logro.cat === 'especial'
  const c = item.kind === 'logro' && !gold ? CATS[item.logro.cat] : GOLD
  const parts = useMemo(() => Array.from({ length: 34 }, (_, i) => {
    const t = (i / 34) * Math.PI * 2 + (i % 3) * 0.2
    const d = 140 + (i % 5) * 40
    return { dx: Math.cos(t) * d, dy: Math.sin(t) * d - 40, rot: (i * 47) % 360, w: 6 + (i % 3) * 3, delay: 0.25 + (i % 6) * 0.04, shape: i % 3 }
  }), [])

  const kicker = item.kind === 'rango' ? '¡NUEVO RANGO!' : item.kind === 'resumen' ? 'TUS LOGROS' : gold ? 'LOGRO SECRETO' : `LOGRO · ${CATS[item.logro.cat].label.toUpperCase()}`
  const title = item.kind === 'logro' ? item.logro.title : item.kind === 'rango' ? item.rango.name : `¡Ya tienes ${item.n} ${item.n === 1 ? 'logro' : 'logros'}!`
  const desc = item.kind === 'logro' ? item.logro.desc : item.kind === 'rango' ? item.rango.lema : `Eres ${item.rango.name}. Sigue sumando para que Zeus suba de rango contigo.`

  return (
    <div onClick={onNext} role="dialog" aria-label={title} style={{ position: 'fixed', inset: 0, zIndex: 900, background: 'radial-gradient(circle at 50% 38%, rgba(20,20,20,.94), rgba(0,0,0,.97))', animation: 'lu-bg .3s ease-out both', overflow: 'hidden', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 'env(safe-area-inset-top) 24px env(safe-area-inset-bottom)', fontFamily: 'Montserrat, system-ui, sans-serif', color: '#F5F5F5' }}>
      {/* destello */}
      <div style={{ position: 'absolute', inset: 0, background: c.color, animation: 'lu-flash .7s ease-out both', pointerEvents: 'none' }} />
      {/* rayos girando */}
      <div style={{ position: 'absolute', left: '50%', top: '38%', width: 900, height: 900, animation: 'lu-rays 18s linear infinite', pointerEvents: 'none', background: `repeating-conic-gradient(from 0deg, ${c.color}33 0deg 8deg, transparent 8deg 22deg)`, maskImage: 'radial-gradient(circle, #000 0%, #000 30%, transparent 62%)', WebkitMaskImage: 'radial-gradient(circle, #000 0%, #000 30%, transparent 62%)', transform: 'translate(-50%,-50%)' }} />
      {/* ondas */}
      {[0, 0.25, 0.5].map((d) => <div key={d} style={{ position: 'absolute', left: '50%', top: '38%', width: 220, height: 220, borderRadius: '50%', border: `3px solid ${c.color}`, animation: `lu-ring 1.4s ${0.2 + d}s ease-out both`, pointerEvents: 'none' }} />)}
      {/* partículas */}
      <div style={{ position: 'absolute', left: '50%', top: '38%', pointerEvents: 'none' }}>
        {parts.map((p, i) => (
          <span key={i} style={{ position: 'absolute', width: p.w, height: p.shape === 2 ? p.w * 2.2 : p.w, borderRadius: p.shape === 0 ? '50%' : 2, background: i % 2 ? c.color : c.color2, ['--dx' as string]: `${p.dx}px`, ['--dy' as string]: `${p.dy}px`, ['--rot' as string]: `${p.rot}deg`, animation: `lu-part 1.3s ${p.delay}s cubic-bezier(.2,.7,.3,1) both` } as React.CSSProperties} />
        ))}
      </div>

      <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', maxWidth: 360, marginTop: '-6vh' }}>
        <div style={{ ['--c' as string]: c.color, animation: 'lu-badge .9s .15s cubic-bezier(.2,.9,.3,1.2) both, lu-glow 2.4s 1.1s ease-in-out infinite' } as React.CSSProperties}>
          {item.kind === 'logro' ? (
            <Badge l={item.logro} size={170} />
          ) : (
            <Zeus rango={item.rango.id} expresion={item.kind === 'rango' ? 'motivado' : 'feliz'} pose={item.kind === 'rango' ? 'victoria' : 'flexion'} size={190} />
          )}
        </div>
        <div style={{ marginTop: 22, fontSize: 12, fontWeight: 800, letterSpacing: 3, ...(gold ? { animation: 'lu-up .5s .55s ease-out both, lu-shine 2.5s 1s linear infinite', backgroundImage: 'linear-gradient(90deg,#B7791F,#FFF3C4,#F5C542,#B7791F)', backgroundSize: '200% 100%', WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent' } : { animation: 'lu-up .5s .55s ease-out both', color: c.color }) }}>{kicker}</div>
        <div style={{ marginTop: 8, fontSize: 30, fontWeight: 900, letterSpacing: -0.5, lineHeight: 1.1, animation: 'lu-up .5s .7s ease-out both', textShadow: `0 0 24px ${c.color}66` }}>{title}</div>
        <div style={{ marginTop: 10, fontSize: 14.5, lineHeight: 1.45, color: 'rgba(245,245,245,.72)', animation: 'lu-up .5s .85s ease-out both' }}>{desc}</div>
        {item.kind === 'logro' && <div style={{ marginTop: 14, fontSize: 13, fontWeight: 800, color: c.color, animation: 'lu-up .5s 1s ease-out both' }}>+100 XP</div>}
      </div>

      {/* Zeus asomando (en los logros) */}
      {item.kind === 'logro' && (
        <div style={{ position: 'absolute', right: -14, bottom: -40, animation: 'lu-zeus .8s .9s cubic-bezier(.2,.9,.3,1.2) both', pointerEvents: 'none' }}>
          <Zeus expresion={gold ? 'sorprendido' : 'feliz'} pose="flexion" size={150} />
        </div>
      )}
      <div style={{ position: 'absolute', bottom: 'calc(26px + env(safe-area-inset-bottom))', left: 0, right: 0, textAlign: 'center', fontSize: 12, color: 'rgba(245,245,245,.45)', animation: 'lu-up .5s 1.3s ease-out both' }}>
        {remaining > 0 ? `Toca para ver el siguiente (${remaining} más)` : 'Toca para continuar'}
      </div>
    </div>
  )
}
