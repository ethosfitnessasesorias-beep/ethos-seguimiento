import { mut } from '../../theme'
import { CATS, type LogroState } from '../../lib/logros'

/** Medalla de un logro: aro con el color de su categoría (dorado los especiales). */
export default function Badge({ l, size = 64, locked }: { l: Pick<LogroState, 'cat' | 'icon' | 'secret' | 'id'>; size?: number; locked?: boolean }) {
  const c = CATS[l.cat]
  const gid = `bg-${l.id}-${size}`
  const hidden = locked && l.secret
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" style={{ display: 'block', flex: 'none' }}>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={locked ? '#3a3a3a' : c.color} />
          <stop offset="100%" stopColor={locked ? '#1f1f1f' : c.color2} />
        </linearGradient>
      </defs>
      {/* estrella de 12 puntas detrás (medalla) */}
      <path d={Array.from({ length: 24 }, (_, i) => { const r = i % 2 ? 44 : 49, t = (i / 24) * Math.PI * 2 - Math.PI / 2; return `${i ? 'L' : 'M'}${(50 + Math.cos(t) * r).toFixed(1)} ${(50 + Math.sin(t) * r).toFixed(1)}` }).join(' ') + ' Z'} fill={`url(#${gid})`} opacity={locked ? 0.7 : 1} />
      <circle cx="50" cy="50" r="37" fill="#0e0e0e" stroke={locked ? '#444' : '#fff'} strokeOpacity={locked ? 1 : 0.35} strokeWidth="2" />
      <circle cx="50" cy="50" r="31" fill="none" stroke={`url(#${gid})`} strokeWidth="3" opacity={locked ? 0.5 : 0.9} />
      {!locked && <path d="M22 36 Q50 14 78 36" fill="none" stroke="#fff" strokeOpacity="0.25" strokeWidth="4" strokeLinecap="round" />}
      <text x="50" y="51" textAnchor="middle" dominantBaseline="central" fontSize={hidden ? 30 : 32} fill={hidden ? mut(0.5) : undefined} style={{ filter: locked ? 'grayscale(1) opacity(.45)' : undefined, fontWeight: 800, fontFamily: 'Montserrat, sans-serif' }}>
        {hidden ? '?' : l.icon}
      </text>
    </svg>
  )
}
