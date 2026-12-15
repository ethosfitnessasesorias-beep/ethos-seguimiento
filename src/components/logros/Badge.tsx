import { badgeOf, CATS, type Glyph, type LogroState } from '../../lib/logros'

// ============================================================
//  Medalla de logro (SVG): metal según la dificultad (bronce, plata, oro,
//  platino), color de la categoría en el centro y las cintas, laurel en los
//  de oro y platino, y rayos dorados en los especiales.
// ============================================================

const METALS = [
  { hi: '#FFD2A1', mid: '#C9803F', lo: '#6E3A12', name: 'Bronce' },
  { hi: '#FFFFFF', mid: '#BFC6CF', lo: '#5F6872', name: 'Plata' },
  { hi: '#FFF4BF', mid: '#E8B53A', lo: '#8A5A00', name: 'Oro' },
  { hi: '#F2FFFF', mid: '#9FE3F0', lo: '#2E7F95', name: 'Platino' },
]
const LOCKED = { hi: '#6a6a6a', mid: '#3a3a3a', lo: '#1c1c1c', name: '' }
const INK = '#141414'

/** Símbolos dibujados a mano (centrados en 50,50; caben en un círculo de r≈22). */
function GlyphShape({ g, fill, dark }: { g: Glyph; fill: string; dark: string }) {
  const p = { fill, stroke: INK, strokeWidth: 2.4, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const }
  const d = { fill: dark }
  switch (g) {
    case 'flame': return <g><path {...p} d="M50 27 C57 36 66 42 65 55 C64 66 57 73 50 73 C42 73 35 66 35 56 C35 48 41 45 43 38 C46 44 47 47 50 49 C53 42 51 35 50 27 Z" /><path {...d} d="M50 52 C54 57 58 60 57 65 C56 69 53 71 50 71 C46 71 43 68 43 65 C43 61 47 59 50 52 Z" opacity="0.55" /></g>
    case 'dumbbell': return <g><rect {...p} x="33" y="47" width="34" height="6" rx="2" /><rect {...p} x="26" y="36" width="9" height="28" rx="2.5" /><rect {...p} x="65" y="36" width="9" height="28" rx="2.5" /><rect {...p} x="20" y="42" width="7" height="16" rx="2" /><rect {...p} x="73" y="42" width="7" height="16" rx="2" /></g>
    case 'calendar': return <g><rect {...p} x="29" y="33" width="42" height="37" rx="6" /><path {...d} d="M29 39 a6 6 0 0 1 6 -6 h30 a6 6 0 0 1 6 6 v5 h-42 Z" opacity="0.55" /><rect {...p} x="37" y="27" width="5" height="11" rx="2" /><rect {...p} x="58" y="27" width="5" height="11" rx="2" /><path d="M39 56 l7 7 l15 -15" fill="none" stroke={INK} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" /></g>
    case 'trophy': return <g><path {...p} d="M37 30 H63 V43 C63 52 57 58 50 58 C43 58 37 52 37 43 Z" /><path d="M37 35 H30 C30 46 34 49 38 49 M63 35 H70 C70 46 66 49 62 49" fill="none" stroke={INK} strokeWidth="3.4" /><path d="M37 35 H30 C30 46 34 49 38 49 M63 35 H70 C70 46 66 49 62 49" fill="none" stroke={fill} strokeWidth="1.6" /><rect {...p} x="46" y="57" width="8" height="8" /><rect {...p} x="38" y="64" width="24" height="7" rx="2" /><path d="M45 36 l2 7" stroke="#fff" strokeOpacity=".6" strokeWidth="2.5" strokeLinecap="round" /></g>
    case 'chart': return <g><rect {...p} x="30" y="56" width="9" height="14" rx="1.5" /><rect {...p} x="43" y="48" width="9" height="22" rx="1.5" /><rect {...p} x="56" y="40" width="9" height="30" rx="1.5" /><path d="M28 47 L42 35 L50 41 L66 27" fill="none" stroke={INK} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" /><path d="M28 47 L42 35 L50 41 L66 27" fill="none" stroke={fill} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /><path {...p} d="M60 25 L71 23 L69 34 Z" /></g>
    case 'balance': return <g><rect {...p} x="47.5" y="30" width="5" height="36" rx="1.5" /><rect {...p} x="37" y="65" width="26" height="6" rx="2" /><rect {...p} x="27" y="33" width="46" height="5" rx="2" /><path d="M31 38 L25 52 M31 38 L37 52 M69 38 L63 52 M69 38 L75 52" stroke={INK} strokeWidth="1.8" /><path {...p} d="M23 52 A8 5 0 0 0 39 52 Z" /><path {...p} d="M61 52 A8 5 0 0 0 77 52 Z" /><circle {...p} cx="50" cy="29" r="4" /></g>
    case 'kettlebell': return <g><path d="M41 44 C39 30 61 30 59 44" fill="none" stroke={INK} strokeWidth="8" strokeLinecap="round" /><path d="M41 44 C39 30 61 30 59 44" fill="none" stroke={fill} strokeWidth="4" strokeLinecap="round" /><path {...p} d="M35 58 C35 47 42 43 50 43 C58 43 65 47 65 58 C65 66 60 71 50 71 C40 71 35 66 35 58 Z" /><text x="50" y="65" textAnchor="middle" fontSize="13" fontWeight="900" fill={INK} fontFamily="Montserrat, sans-serif">T</text></g>
    case 'scale': return <g><rect {...p} x="29" y="31" width="42" height="40" rx="9" /><path {...d} d="M37 44 a13 13 0 0 1 26 0 Z" opacity="0.6" /><path d="M50 44 L57 37" stroke={fill} strokeWidth="2.6" strokeLinecap="round" /><rect x="40" y="56" width="20" height="5" rx="2.5" fill={INK} opacity=".35" /></g>
    case 'video': return <g><rect {...p} x="24" y="38" width="36" height="28" rx="6" /><path {...p} d="M60 48 L76 40 V64 L60 56 Z" /><path d="M38 45 L49 52 L38 59 Z" fill={INK} /></g>
    case 'camera': return <g><rect {...p} x="26" y="39" width="48" height="30" rx="6" /><path {...p} d="M39 39 L42 32 H56 L59 39 Z" /><circle cx="50" cy="54" r="11" fill={INK} /><circle cx="50" cy="54" r="7" fill={fill} /><circle cx="47.5" cy="51.5" r="2.2" fill="#fff" opacity=".8" /><circle cx="67" cy="45" r="2" fill={INK} /></g>
    case 'tape': return <g><rect {...p} x="45" y="58" width="31" height="8" rx="2" /><path d="M52 58 v4 M58 58 v6 M64 58 v4 M70 58 v6" stroke={INK} strokeWidth="1.6" /><circle {...p} cx="45" cy="48" r="17" /><circle cx="45" cy="48" r="7" fill={INK} /><circle cx="45" cy="48" r="3" fill={fill} /></g>
    case 'steps': return <g><ellipse {...p} cx="40" cy="56" rx="7" ry="11" transform="rotate(-12 40 56)" /><ellipse {...p} cx="60" cy="44" rx="7" ry="11" transform="rotate(12 60 44)" />{[[34, 41], [38, 39], [42, 39], [46, 41]].map(([x, y], i) => <circle key={'a' + i} {...p} strokeWidth="1.6" cx={x} cy={y} r="2.6" />)}{[[54, 29], [58, 27], [62, 27], [66, 29]].map(([x, y], i) => <circle key={'b' + i} {...p} strokeWidth="1.6" cx={x} cy={y} r="2.6" />)}</g>
    case 'target': return <g><circle {...p} cx="47" cy="53" r="20" /><circle cx="47" cy="53" r="13.5" fill={INK} /><circle cx="47" cy="53" r="9" fill={fill} /><circle cx="47" cy="53" r="3.5" fill={INK} /><path d="M48 52 L70 30" stroke={INK} strokeWidth="5" strokeLinecap="round" /><path d="M48 52 L70 30" stroke={fill} strokeWidth="2" strokeLinecap="round" /><path {...p} d="M66 26 L74 25 L73 33 L69 31 Z" /></g>
    case 'summit': return <g><path {...p} d="M24 70 L43 38 L51 50 L58 41 L76 70 Z" /><path {...d} d="M43 38 L48 46 L44 44 L40 47 Z M58 41 L62 47 L58 46 L55 48 Z" opacity=".5" /><path d="M58 41 V24" stroke={INK} strokeWidth="2.6" strokeLinecap="round" /><path {...p} d="M58 24 L71 28 L58 32 Z" /></g>
    case 'shield': return <g><path {...p} d="M50 26 L69 33 V47 C69 59 61 68 50 73 C39 68 31 59 31 47 V33 Z" /><path {...d} d="M50 26 L69 33 V47 C69 59 61 68 50 73 Z" opacity=".25" /><path d="M41 49 l6 6 l12 -12" fill="none" stroke={INK} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" /></g>
    case 'scroll': return <g><rect {...p} x="33" y="31" width="34" height="40" rx="3" /><path {...p} d="M30 31 a5 5 0 0 1 10 0 v4 h-10 Z" /><path {...p} d="M60 71 a5 5 0 0 0 10 0 v-4 h-10 Z" /><path d="M39 42 h22 M39 49 h22 M39 56 h15" stroke={INK} strokeWidth="2.6" strokeLinecap="round" /></g>
    case 'hourglass': return <g><rect {...p} x="33" y="27" width="34" height="6" rx="2" /><rect {...p} x="33" y="67" width="34" height="6" rx="2" /><path {...p} d="M37 33 H63 C63 44 54 46 54 50 C54 54 63 56 63 67 H37 C37 56 46 54 46 50 C46 46 37 44 37 33 Z" /><path {...d} d="M42 39 H58 C57 44 52 46 50 48 C48 46 43 44 42 39 Z M41 65 C42 59 48 57 50 56 C52 57 58 59 59 65 Z" opacity=".55" /></g>
    case 'cap': return <g><path {...p} d="M36 47 V58 C36 64 64 64 64 58 V47 L50 53 Z" /><path {...p} d="M50 31 L76 42 L50 53 L24 42 Z" /><path d="M71 44 V58" stroke={INK} strokeWidth="2.4" /><circle {...p} cx="71" cy="60" r="3.4" /></g>
    case 'book': return <g><path {...p} d="M50 35 C42 30 32 30 25 33 V66 C32 63 42 63 50 68 Z" /><path {...p} d="M50 35 C58 30 68 30 75 33 V66 C68 63 58 63 50 68 Z" /><path d="M30 41 C36 39 41 40 45 42 M30 48 C36 46 41 47 45 49 M55 42 C59 40 64 39 70 41 M55 49 C59 47 64 46 70 48" stroke={INK} strokeWidth="1.8" fill="none" strokeLinecap="round" /></g>
    case 'temple': return <g><path {...p} d="M24 40 L50 26 L76 40 Z" /><rect {...p} x="26" y="40" width="48" height="5" /><rect {...p} x="30" y="45" width="7" height="20" /><rect {...p} x="41" y="45" width="7" height="20" /><rect {...p} x="52" y="45" width="7" height="20" /><rect {...p} x="63" y="45" width="7" height="20" /><rect {...p} x="24" y="65" width="52" height="7" rx="1.5" /></g>
    case 'sunrise': return <g><path d="M50 26 V33 M33 33 l5 5 M67 33 l-5 5 M25 50 h7 M68 50 h7" stroke={INK} strokeWidth="5" strokeLinecap="round" /><path d="M50 26 V33 M33 33 l5 5 M67 33 l-5 5 M25 50 h7 M68 50 h7" stroke={fill} strokeWidth="2.2" strokeLinecap="round" /><path {...p} d="M34 58 A16 16 0 0 1 66 58 Z" /><rect {...p} x="24" y="58" width="52" height="5" rx="2.5" /><rect x="32" y="66" width="36" height="4" rx="2" fill={fill} stroke={INK} strokeWidth="1.8" /></g>
    case 'moon': return <g><path {...p} d="M56 27 A23 23 0 1 0 73 60 A18 18 0 1 1 56 27 Z" /><path {...p} strokeWidth="1.8" d="M68 31 l1.8 4 l4 1.8 l-4 1.8 l-1.8 4 l-1.8 -4 l-4 -1.8 l4 -1.8 Z" /><circle {...p} strokeWidth="1.5" cx="74" cy="47" r="2" /></g>
    case 'gift': return <g><rect {...p} x="30" y="46" width="40" height="25" rx="2" /><rect {...p} x="27" y="38" width="46" height="9" rx="2" /><rect x="46" y="38" width="8" height="33" fill={INK} opacity=".45" /><path {...p} d="M50 38 C44 28 34 30 38 37 Z" /><path {...p} d="M50 38 C56 28 66 30 62 37 Z" /></g>
    case 'cycle': return <g><path d="M33 47 A18 18 0 0 1 64 37" fill="none" stroke={INK} strokeWidth="8" strokeLinecap="round" /><path d="M33 47 A18 18 0 0 1 64 37" fill="none" stroke={fill} strokeWidth="4" strokeLinecap="round" /><path {...p} d="M60 28 L71 36 L59 42 Z" /><path d="M67 53 A18 18 0 0 1 36 63" fill="none" stroke={INK} strokeWidth="8" strokeLinecap="round" /><path d="M67 53 A18 18 0 0 1 36 63" fill="none" stroke={fill} strokeWidth="4" strokeLinecap="round" /><path {...p} d="M40 72 L29 64 L41 58 Z" /></g>
    case 'crown': return <g><path {...p} d="M27 62 L31 35 L42 48 L50 29 L58 48 L69 35 L73 62 Z" /><rect {...p} x="27" y="62" width="46" height="8" rx="2" /><circle cx="50" cy="66" r="2.6" fill="#E10600" stroke={INK} strokeWidth="1.2" /><circle cx="38" cy="66" r="2.2" fill="#2DD4BF" stroke={INK} strokeWidth="1.2" /><circle cx="62" cy="66" r="2.2" fill="#2DD4BF" stroke={INK} strokeWidth="1.2" /><circle {...p} strokeWidth="1.6" cx="31" cy="34" r="3" /><circle {...p} strokeWidth="1.6" cx="50" cy="28" r="3" /><circle {...p} strokeWidth="1.6" cx="69" cy="34" r="3" /></g>
    default: return <path {...p} d="M50 25 L57 42 L75 43 L61 55 L66 73 L50 63 L34 73 L39 55 L25 43 L43 42 Z" />
  }
}

export default function Badge({ l, size = 64, locked }: { l: Pick<LogroState, 'cat' | 'icon' | 'secret' | 'id'>; size?: number; locked?: boolean }) {
  const c = CATS[l.cat]
  const { glyph, metal } = badgeOf(l.id)
  const special = l.cat === 'especial'
  const m = locked ? LOCKED : METALS[metal]
  const id = `bd-${l.id}-${size}-${locked ? 'l' : 'u'}`.replace(/[^a-z0-9-]/gi, '')
  const hidden = locked && l.secret
  const accent = locked ? '#444' : c.color
  const accent2 = locked ? '#222' : c.color2
  // Laurel: hojas a lo largo de dos arcos.
  const leaves = Array.from({ length: 7 }, (_, i) => {
    const t = (200 + i * 16) * (Math.PI / 180)
    return { x: 50 + Math.cos(t) * 41, y: 52 + Math.sin(t) * 41, r: (200 + i * 16) + 90 }
  })
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" style={{ display: 'block', flex: 'none', overflow: 'visible' }} aria-hidden>
      <defs>
        <linearGradient id={`${id}-m`} x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0%" stopColor={m.hi} />
          <stop offset="45%" stopColor={m.mid} />
          <stop offset="100%" stopColor={m.lo} />
        </linearGradient>
        <linearGradient id={`${id}-g`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={locked ? '#777' : '#FFFFFF'} />
          <stop offset="60%" stopColor={m.hi} />
          <stop offset="100%" stopColor={m.mid} />
        </linearGradient>
        <radialGradient id={`${id}-d`} cx="50%" cy="35%" r="70%">
          <stop offset="0%" stopColor={accent} stopOpacity={locked ? 0.5 : 0.95} />
          <stop offset="60%" stopColor={accent2} stopOpacity="0.9" />
          <stop offset="100%" stopColor="#0a0a0a" />
        </radialGradient>
      </defs>

      {/* rayos dorados (especiales) */}
      {special && !locked && (
        <path d={Array.from({ length: 32 }, (_, i) => { const r = i % 2 ? 40 : 50, t = (i / 32) * Math.PI * 2; return `${i ? 'L' : 'M'}${(50 + Math.cos(t) * r).toFixed(1)} ${(50 + Math.sin(t) * r).toFixed(1)}` }).join(' ') + ' Z'} fill="#F5C542" opacity="0.55" />
      )}

      {/* cintas */}
      {metal >= 1 && (
        <g stroke={INK} strokeWidth="2" strokeLinejoin="round">
          <path d="M36 70 L28 94 L36 89 L42 96 L48 74 Z" fill={accent2} />
          <path d="M64 70 L72 94 L64 89 L58 96 L52 74 Z" fill={accent} />
        </g>
      )}

      {/* laurel (oro y platino) */}
      {metal >= 2 && (
        <g fill={`url(#${id}-m)`} stroke={INK} strokeWidth="1.4">
          {leaves.map((f, i) => <ellipse key={'l' + i} cx={f.x} cy={f.y} rx="3.4" ry="7" transform={`rotate(${f.r} ${f.x} ${f.y})`} />)}
          {leaves.map((f, i) => <ellipse key={'r' + i} cx={100 - f.x} cy={f.y} rx="3.4" ry="7" transform={`rotate(${-f.r} ${100 - f.x} ${f.y})`} />)}
        </g>
      )}

      {/* aro metálico con borde dentado */}
      <path d={Array.from({ length: 40 }, (_, i) => { const r = i % 2 ? 34.5 : 37, t = (i / 40) * Math.PI * 2; return `${i ? 'L' : 'M'}${(50 + Math.cos(t) * r).toFixed(2)} ${(50 + Math.sin(t) * r).toFixed(2)}` }).join(' ') + ' Z'} fill={`url(#${id}-m)`} stroke={INK} strokeWidth="2.2" strokeLinejoin="round" />
      <circle cx="50" cy="50" r="30" fill="none" stroke={m.lo} strokeWidth="1.5" />
      {/* disco central con el color de la categoría */}
      <circle cx="50" cy="50" r="28" fill={`url(#${id}-d)`} stroke={INK} strokeWidth="2" />
      <circle cx="50" cy="50" r="25" fill="none" stroke={m.hi} strokeOpacity={locked ? 0.15 : 0.35} strokeWidth="1" strokeDasharray="2 3" />

      {/* símbolo */}
      <g opacity={locked ? 0.55 : 1} transform="translate(50 51) scale(0.78) translate(-50 -50)">
        {hidden
          ? <text x="50" y="62" textAnchor="middle" fontSize="38" fontWeight="900" fill="#8a8a8a" stroke={INK} strokeWidth="2" fontFamily="Montserrat, sans-serif">?</text>
          : <GlyphShape g={glyph} fill={`url(#${id}-g)`} dark={INK} />}
      </g>

      {/* brillo */}
      {!locked && <path d="M27 38 A26 26 0 0 1 64 25" fill="none" stroke="#fff" strokeOpacity="0.4" strokeWidth="3" strokeLinecap="round" />}
      {/* candado */}
      {locked && !hidden && (
        <g transform="translate(70 70)">
          <circle r="10" fill="#1a1a1a" stroke="#555" strokeWidth="1.5" />
          <rect x="-5" y="-2" width="10" height="8" rx="1.5" fill="#777" />
          <path d="M-3 -2 V-5 a3 3 0 0 1 6 0 V-2" fill="none" stroke="#777" strokeWidth="2" />
        </g>
      )}
    </svg>
  )
}

export const metalName = (id: string) => METALS[badgeOf(id).metal].name
