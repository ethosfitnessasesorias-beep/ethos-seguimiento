import { colors, mut } from '../../theme'

// ============================================================
//  ZEUS · mascota de Ethos (vista frontal, SVG vectorial)
// ============================================================
// Seis expresiones y cuatro poses, como en la hoja de personaje:
//  - serio: recordatorios        - feliz: entreno hecho
//  - motivado: antes de entrenar - guino: consejos
//  - cansado: descanso           - sorprendido: récord
//  poses: reposo (inicio), flexion (PR), rayo (racha), victoria (objetivo)

export type ZeusExpresion = 'serio' | 'feliz' | 'motivado' | 'guino' | 'cansado' | 'sorprendido'
export type ZeusPose = 'reposo' | 'flexion' | 'rayo' | 'victoria' | 'apoyado'
/** Rango del cliente: Zeus gana equipo a medida que sube. */
export type ZeusRango = 'mortal' | 'espartano' | 'heroe' | 'semidios' | 'titan' | 'olimpico'
export type ZeusTraje = 'normal' | 'profesor'

const INK = '#121212'
const MARBLE = '#D8D2CA'
const BEARD = '#F5F3EF'
const RED = '#E10600'
const NEON = '#FF2B2B'
const SHADE = '#CFC9C0'
const GOLD = '#E8B53A'

const BROWS: Record<ZeusExpresion, [string, string]> = {
  serio: ['M152 144 Q168 134 188 150', 'M248 144 Q232 134 212 150'],
  feliz: ['M152 138 Q168 126 188 134', 'M248 138 Q232 126 212 134'],
  motivado: ['M150 132 Q170 136 190 154', 'M250 132 Q230 136 210 154'],
  guino: ['M152 136 Q168 126 188 134', 'M248 144 Q232 138 212 146'],
  cansado: ['M152 148 Q168 144 188 148', 'M248 148 Q232 144 212 148'],
  sorprendido: ['M152 130 Q168 116 188 126', 'M248 130 Q232 116 212 126'],
}
const MOUTH: Record<ZeusExpresion, [string, string]> = {
  serio: ['M188 226 Q200 230 212 226', 'none'],
  feliz: ['M180 220 Q200 224 220 220 Q216 244 200 245 Q184 244 180 220 Z', '#6E0A0A'],
  motivado: ['M182 216 Q200 212 218 216 Q222 250 200 254 Q178 250 182 216 Z', '#6E0A0A'],
  guino: ['M184 222 Q200 226 216 220 Q212 240 200 240 Q188 240 184 222 Z', '#6E0A0A'],
  cansado: ['M193 228 Q200 231 207 228', 'none'],
  sorprendido: ['M190 228 A10 12 0 1 0 210 228 A10 12 0 1 0 190 228 Z', '#6E0A0A'],
}
// o = abierto, h = sonriente (^), s = cerrado/cansado
const EYES: Record<ZeusExpresion, ['o' | 'h' | 's', 'o' | 'h' | 's']> = {
  serio: ['o', 'o'], feliz: ['h', 'h'], motivado: ['o', 'o'], guino: ['o', 'h'], cansado: ['s', 's'], sorprendido: ['o', 'o'],
}
// Brazos por pose. mu = líneas de músculo (semidiós+), sp = lanza [x0,y0,x1,y1] (espartano).
const ARMS: Record<ZeusPose, { l: string; r: string; lf: [number, number]; rf: [number, number]; bolt: string; b: boolean; bi: boolean; mu: string; sp: [number, number, number, number] }> = {
  reposo: { l: 'M140 306 Q116 346 124 386', r: 'M260 306 Q284 346 276 386', lf: [124, 392], rf: [276, 392], bolt: 'translate(286 392) rotate(14)', b: true, bi: false, mu: 'M112 330 Q123 343 121 362 M288 330 Q277 343 279 362', sp: [114, 452, 114, 36] },
  flexion: { l: 'M140 306 L100 300 L104 242', r: 'M260 306 L300 300 L296 242', lf: [106, 232], rf: [294, 232], bolt: 'translate(0 0)', b: false, bi: true, mu: '', sp: [80, 422, 126, 32] },
  rayo: { l: 'M140 306 Q116 346 124 386', r: 'M260 306 Q292 268 300 218', lf: [124, 392], rf: [302, 210], bolt: 'translate(308 168) rotate(14)', b: true, bi: false, mu: 'M112 330 Q123 343 121 362 M276 284 Q290 272 294 252', sp: [114, 452, 114, 36] },
  victoria: { l: 'M140 306 Q118 262 104 214', r: 'M260 306 Q282 262 296 214', lf: [102, 206], rf: [298, 206], bolt: 'translate(0 0)', b: false, bi: false, mu: 'M122 280 Q110 264 108 244 M278 280 Q290 264 292 244', sp: [76, 396, 122, 8] },
  // brazos cruzados delante, como apoyado en una mesa (la tarjeta tapa el cuerpo)
  apoyado: { l: 'M140 306 Q122 346 170 352', r: 'M260 306 Q278 346 230 352', lf: [174, 352], rf: [226, 352], bolt: 'translate(0 0)', b: false, bi: false, mu: '', sp: [114, 452, 114, 36] },
}

const HAIR_TOP: [number, number, number][] = [[200, 100, 64], [145, 118, 52], [255, 118, 52], [168, 78, 42], [232, 78, 42]]
const HAIR_SIDE: [number, number, number][] = [[118, 165, 44], [282, 165, 44], [122, 210, 36], [278, 210, 36]]
const CURLS: [number, number, number][] = [[162, 104, 30], [200, 96, 34], [238, 104, 30], [134, 128, 23], [266, 128, 23]]
const BEARD_C: [number, number, number][] = [[138, 222, 40], [158, 262, 46], [200, 288, 54], [242, 262, 46], [262, 222, 40], [200, 248, 50], [176, 308, 36], [224, 308, 36], [200, 322, 34]]
const LAUREL: [number, number, number][] = [[127, 93, -70], [140, 70, -50], [161, 53, -30], [186, 43, -10], [214, 43, 10], [239, 53, 30], [260, 70, 50], [273, 93, 70]]
const BOLT_D = 'M8 -62 L-18 0 L2 0 L-10 60 L22 -12 L2 -12 L18 -62 Z'

/** Bolas con contorno: primero el borde (negro, 6px más grande) y encima el relleno. */
function Puffs({ list, fill }: { list: [number, number, number][]; fill: string }) {
  return (
    <>
      <g fill={INK}>{list.map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} />)}</g>
      <g fill={fill}>{list.map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r - 6} />)}</g>
    </>
  )
}

function Eye({ cx, kind, pr, iris }: { cx: number; kind: 'o' | 'h' | 's'; pr: number; iris: string }) {
  if (kind === 'h') return <path d={`M${cx - 13} 166 Q${cx} 150 ${cx + 13} 166`} fill="none" stroke={INK} strokeWidth={5} strokeLinecap="round" />
  if (kind === 's') return <path d={`M${cx - 13} 162 Q${cx} 172 ${cx + 13} 162`} fill="none" stroke={INK} strokeWidth={5} strokeLinecap="round" />
  return (
    <g>
      <ellipse cx={cx} cy={162} rx={13} ry={15} fill="#FFFFFF" stroke={INK} strokeWidth={5} />
      <circle cx={cx} cy={164} r={pr} fill={iris} />
      <circle cx={cx} cy={164} r={pr * 0.42} fill={INK} />
      <circle cx={cx + 3} cy={159} r={2.6} fill="#FFFFFF" />
    </g>
  )
}

const polar = (cx: number, cy: number, r: number, deg: number) => { const a = (deg * Math.PI) / 180; return `${(cx + r * Math.sin(a)).toFixed(1)} ${(cy - r * Math.cos(a)).toFixed(1)}` }
const CROWN_D = [-56, -28, 0, 28, 56].map((d) => `M${polar(200, 120.5, 74, d - 7)} L${polar(200, 120.5, d === 0 ? 124 : 112, d)} L${polar(200, 120.5, 74, d + 7)} Z`).join(' ')
const SUN_D = Array.from({ length: 20 }, (_, i) => { const dg = i * 18; return `M${polar(200, 235, 148, dg - 5)} L${polar(200, 235, 204, dg)} L${polar(200, 235, 148, dg + 5)} Z` }).join(' ')

// Por rango (diseño "Los 6 rangos de Zeus").
const GLOW: [string, number, string, number, string, number, number][] = [
  ['#E10600', 0.08, '#E10600', 0.10, '#FF2B2B', 0.5, 3],
  ['#E10600', 0.08, '#E10600', 0.10, '#FF2B2B', 0.5, 3],
  ['#E10600', 0.10, '#E10600', 0.13, '#FF2B2B', 0.6, 3],
  ['#E10600', 0.12, '#E10600', 0.16, '#FF2B2B', 0.7, 4],
  ['#E10600', 0.12, '#E8B04A', 0.10, '#E8B04A', 0.7, 4],
  ['#FFC94A', 0.14, '#E10600', 0.14, '#FFD45C', 0.9, 5],
]
const CAPE: [string, string][] = [['#B30500', '#6E0300'], ['#B30500', '#6E0300'], ['#B30500', '#6E0300'], ['#B30500', '#6E0300'], ['#7A0300', '#4A0200'], ['#E10600', '#8A0400']]

interface ZeusProps {
  expresion?: ZeusExpresion
  pose?: ZeusPose
  rango?: ZeusRango
  traje?: ZeusTraje
  brillo?: boolean
  /** Ancho en px (el alto sale solo, proporción 400×470). */
  size?: number
  /** Sólo la cabeza (para avatares). */
  head?: boolean
  className?: string
  style?: React.CSSProperties
}

export default function Zeus({ expresion = 'serio', pose = 'reposo', rango = 'mortal', traje = 'normal', brillo = false, size = 160, head = false, className, style }: ZeusProps) {
  const e = expresion
  const prof = traje === 'profesor'
  // El profesor sujeta la regla en alto con la mano derecha.
  const p: ZeusPose = prof && pose === 'reposo' ? 'rayo' : pose
  const a = ARMS[p]
  const [bl, br] = BROWS[e]
  const [md, mf] = MOUTH[e]
  const [el, er] = EYES[e]
  const pr = e === 'sorprendido' ? 5 : 8
  const ri = Math.max(0, ['mortal', 'espartano', 'heroe', 'semidios', 'titan', 'olimpico'].indexOf(rango))
  const spartan = ri === 1, cape = ri >= 2, muscular = ri >= 3, armor = ri >= 4, god = ri === 5
  const rays = head ? 0 : [0, 0, 1, 2, 2, 3][ri]
  const AR = god
    ? { fill: '#F2C14E', line: '#A8741A', glow: '#FFF0B8', trim: '#FFD45C', belt: '#E10600', buckle: '#FFD45C', sA: '#FFD45C', sB: '#FFF4DE' }
    : { fill: '#2B2B2E', line: '#E8B04A', glow: '#FF2B2B', trim: '#E8B04A', belt: '#E8B04A', buckle: '#E10600', sA: '#E10600', sB: '#2B2B2E' }
  const trim = armor ? AR.trim : '#E8B04A'
  const T = muscular ? {
    torso: 'M124 298 Q200 280 276 298 Q288 352 268 404 Q200 418 132 404 Q112 352 124 298 Z',
    chest: 'M200 304 L200 332 M208 324 Q238 332 264 314',
    tunic: 'M124 298 Q148 290 172 292 L276 370 Q274 390 268 404 Q200 418 132 404 Q112 352 124 298 Z',
    sash: 'M174 296 L272 369',
    belt: 'M126 366 Q200 382 276 366 L274 383 Q200 399 128 383 Z',
    skirt: 'M160 394 L158 409 M188 398 L187 413 M212 398 L213 413 M240 394 L242 409',
  } : {
    torso: 'M138 300 Q200 284 262 300 L262 404 Q200 416 138 404 Z',
    chest: 'M200 308 L200 352 M168 334 Q184 342 198 336 M232 334 Q216 342 202 336',
    tunic: 'M138 300 Q160 294 178 296 L262 366 L262 404 Q200 416 138 404 Z',
    sash: 'M180 301 L258 366',
    belt: 'M140 366 Q200 380 260 366 L260 382 Q200 396 140 382 Z',
    skirt: 'M165 393 L163 407 M190 396 L189 411 M215 396 L216 411 M240 393 L242 407',
  }
  const GL = GLOW[ri], CP = CAPE[ri]
  const sp = a.sp, sdx = sp[2] - sp[0], sdy = sp[3] - sp[1]
  const L = Math.round(Math.sqrt(sdx * sdx + sdy * sdy))
  const sang = (Math.atan2(sdx, -sdy) * 180) / Math.PI
  const handR = muscular ? 24 : 19
  const iris = god ? '#E8A400' : RED
  const vb = head ? '84 28 232 232' : god ? '-12 -16 424 496' : spartan ? '0 -6 400 476' : '0 0 400 470'
  const [, , vw, vh] = vb.split(' ').map(Number)
  const h = Math.round((size * vh) / vw)

  return (
    <svg viewBox={vb} width={size} height={h} role="img" aria-label={`Zeus ${['mortal', 'espartano', 'héroe', 'semidiós', 'titán', 'olímpico'][ri]}, ${e}`} className={className} style={{ display: 'block', overflow: 'visible', ...style }}>
      {/* OLÍMPICO: aura solar */}
      {god && !head && (
        <g>
          <path d={SUN_D} fill="#FFC94A" opacity="0.28" />
          <circle cx="200" cy="235" r="206" fill="none" stroke={RED} strokeWidth="3" opacity="0.45" />
        </g>
      )}
      {brillo && !head && (
        <g>
          <circle cx="200" cy="235" r="196" fill={GL[0]} opacity={GL[1]} />
          <circle cx="200" cy="235" r="150" fill={GL[2]} opacity={GL[3]} />
          <circle cx="200" cy="235" r="192" fill="none" stroke={GL[4]} opacity={GL[5]} strokeWidth={GL[6]} />
        </g>
      )}
      {/* rayos alrededor (héroe en adelante) */}
      <g fill={god ? '#FFD45C' : NEON} stroke={INK} strokeWidth={5} strokeLinejoin="round">
        {rays >= 1 && <><path d={BOLT_D} transform="translate(52 126) rotate(-18) scale(0.85)" /><path d={BOLT_D} transform="translate(348 126) rotate(18) scale(-0.85 0.85)" /></>}
        {rays >= 2 && <><path d={BOLT_D} transform="translate(46 304) rotate(-8) scale(0.6)" /><path d={BOLT_D} transform="translate(354 304) rotate(8) scale(-0.6 0.6)" /></>}
        {rays >= 3 && <><path d={BOLT_D} transform="translate(34 214) rotate(-26) scale(0.5)" /><path d={BOLT_D} transform="translate(366 214) rotate(26) scale(-0.5 0.5)" /></>}
      </g>

      {!head && (
        <g>
          <ellipse cx="200" cy="452" rx="100" ry="11" fill="#000" opacity="0.45" />
          {cape && (
            <g>
              <path d="M146 292 Q200 280 254 292 Q304 344 320 438 Q292 428 268 440 Q240 428 214 442 Q200 432 186 442 Q160 428 132 440 Q108 428 80 438 Q96 344 146 292 Z" fill={CP[0]} stroke={INK} strokeWidth={6} strokeLinejoin="round" />
              <path d="M112 360 Q102 398 98 430 M288 360 Q298 398 302 430" fill="none" stroke={CP[1]} strokeWidth={4} strokeLinecap="round" />
              {armor && <path d="M84 434 Q110 424 132 436 Q160 424 186 438 Q200 428 214 438 Q240 424 268 436 Q290 424 316 434" fill="none" stroke={trim} strokeWidth={5} strokeLinecap="round" />}
            </g>
          )}
          <rect x="164" y="384" width="30" height="58" rx="13" fill={MARBLE} stroke={INK} strokeWidth={6} />
          <rect x="206" y="384" width="30" height="58" rx="13" fill={MARBLE} stroke={INK} strokeWidth={6} />
          {armor && (
            <g fill={trim} stroke={INK} strokeWidth={4}>
              <rect x="168" y="406" width="22" height="28" rx="8" />
              <rect x="210" y="406" width="22" height="28" rx="8" />
            </g>
          )}
          <rect x="155" y="434" width="44" height="15" rx="7" fill={RED} stroke={INK} strokeWidth={5} />
          <rect x="201" y="434" width="44" height="15" rx="7" fill={RED} stroke={INK} strokeWidth={5} />
          <path d={T.torso} fill={armor ? AR.fill : MARBLE} stroke={INK} strokeWidth={6} strokeLinejoin="round" />
          {!armor ? (
            <g>
              <path d={T.chest} fill="none" stroke="#A9A198" strokeWidth={4} strokeLinecap="round" />
              <path d={T.tunic} fill="#2B2B2E" stroke={INK} strokeWidth={6} strokeLinejoin="round" />
              <path d={T.sash} fill="none" stroke={RED} strokeWidth={6} strokeLinecap="round" />
              <path d={T.belt} fill={RED} stroke={INK} strokeWidth={5} strokeLinejoin="round" />
              <path d={T.skirt} fill="none" stroke="#4A4A50" strokeWidth={4} strokeLinecap="round" />
            </g>
          ) : (
            <g>
              <path d="M200 304 L200 362 M146 318 Q170 342 198 332 M254 318 Q230 342 202 332" fill="none" stroke={AR.line} strokeWidth={4} strokeLinecap="round" />
              <path d="M180 346 L197 346 M203 346 L220 346 M182 359 L197 359 M203 359 L218 359" fill="none" stroke={AR.glow} strokeWidth={3} strokeLinecap="round" />
              <path d="M146 300 Q200 318 254 300" fill="none" stroke={trim} strokeWidth={5} strokeLinecap="round" />
              {[[141, 388, AR.sA], [165, 390, AR.sB], [189, 391, AR.sA], [213, 390, AR.sB], [237, 388, AR.sA]].map(([x, y, f], i) => <rect key={i} x={x as number} y={y as number} width="22" height="30" rx="5" fill={f as string} stroke={INK} strokeWidth={4} />)}
              <path d="M126 366 Q200 382 276 366 L274 383 Q200 399 128 383 Z" fill={AR.belt} stroke={INK} strokeWidth={5} strokeLinejoin="round" />
              <circle cx="200" cy="383" r="10" fill={AR.buckle} stroke={INK} strokeWidth={3} />
            </g>
          )}
          {cape && (
            <g fill={trim} stroke={INK} strokeWidth={3}>
              <circle cx="148" cy="300" r="9" />
              <circle cx="252" cy="300" r="9" />
            </g>
          )}
        </g>
      )}

      {/* pelo (el casco espartano tapa la parte de arriba) */}
      {!spartan && <Puffs list={HAIR_TOP} fill={BEARD} />}
      <Puffs list={HAIR_SIDE} fill={BEARD} />
      <path d="M140 112 q12 -12 26 -2 M234 110 q12 -10 26 2 M104 158 q-8 14 4 26 M296 158 q8 14 -4 26 M186 66 q14 -10 28 0 M112 206 q-4 10 4 18 M288 206 q4 10 -4 18" fill="none" stroke={SHADE} strokeWidth={4} strokeLinecap="round" />

      {/* cara */}
      <circle cx="200" cy="172" r="80" fill={MARBLE} stroke={INK} strokeWidth={6} />

      {/* corona de rayos (olímpico), rizos y laurel */}
      {god && <path d={CROWN_D} fill="#FFD45C" stroke={INK} strokeWidth={4} strokeLinejoin="round" />}
      <Puffs list={CURLS} fill={BEARD} />
      {!spartan && (
        <g>
          <path d="M127 93 A78 78 0 0 1 273 93" fill="none" stroke={god ? '#FFD45C' : armor ? '#E8B04A' : RED} strokeWidth={5} strokeLinecap="round" />
          <g fill={god ? '#FFD45C' : armor ? '#E8B04A' : RED} stroke={INK} strokeWidth={3}>
            {LAUREL.map(([x, y, r], i) => <ellipse key={i} cx={x} cy={y} rx="13" ry="6" transform={`rotate(${r} ${x} ${y})`} />)}
          </g>
        </g>
      )}
      {prof && !spartan && (
        <g>
          {/* birrete */}
          <path d="M200 8 L282 36 L200 64 L118 36 Z" fill="#1d1d1f" stroke={INK} strokeWidth={5} strokeLinejoin="round" />
          <path d="M146 46 L146 70 Q200 90 254 70 L254 46" fill="#2a2a2e" stroke={INK} strokeWidth={5} strokeLinejoin="round" />
          <path d="M200 36 L262 52 L262 88" fill="none" stroke={GOLD} strokeWidth={4} strokeLinecap="round" />
          <circle cx="262" cy="92" r="7" fill={GOLD} stroke={INK} strokeWidth={3} />
        </g>
      )}

      {/* barba */}
      <Puffs list={BEARD_C} fill={BEARD} />
      <path d="M166 256 q12 10 0 24 M234 256 q-12 10 0 24 M200 292 q12 12 0 26 M144 228 q10 8 2 20 M256 228 q-10 8 -2 20 M184 322 q6 8 0 14 M216 322 q-6 8 0 14" fill="none" stroke={SHADE} strokeWidth={4} strokeLinecap="round" />

      {/* ESPARTANO: casco con penacho */}
      {spartan && (
        <g>
          <path d="M112 92 Q200 -30 288 92" fill="none" stroke={INK} strokeWidth={36} strokeLinecap="round" />
          <path d="M112 92 Q200 -30 288 92" fill="none" stroke={RED} strokeWidth={24} strokeLinecap="round" />
          <path d="M138 56 L130 42 M168 36 L164 20 M200 28 L200 12 M232 36 L236 20 M262 56 L270 42" fill="none" stroke="#8A0400" strokeWidth={4} strokeLinecap="round" />
          <path d="M118 150 Q112 52 200 46 Q288 52 282 150 L262 150 Q258 128 236 124 Q200 118 164 124 Q142 128 138 150 Z" fill="#C9923E" stroke={INK} strokeWidth={6} strokeLinejoin="round" />
          <path d="M118 148 Q116 186 128 206 Q142 204 146 188 L140 150 Z M282 148 Q284 186 272 206 Q258 204 254 188 L260 150 Z" fill="#C9923E" stroke={INK} strokeWidth={5} strokeLinejoin="round" />
          <path d="M194 120 L196 150 Q200 156 204 150 L206 120 Z" fill="#C9923E" stroke={INK} strokeWidth={4} strokeLinejoin="round" />
          <path d="M126 132 Q200 100 274 132" fill="none" stroke="#8C5E22" strokeWidth={4} strokeLinecap="round" />
          <path d="M142 98 Q160 66 198 60" fill="none" stroke="#F2C77A" strokeWidth={5} strokeLinecap="round" />
        </g>
      )}

      {/* gesto */}
      {(e === 'motivado' || ri >= 3) && (
        <g>
          <circle cx="170" cy="162" r="24" fill={god ? '#FFD45C' : NEON} opacity={god ? 0.45 : 0.25} />
          <circle cx="230" cy="162" r="24" fill={god ? '#FFD45C' : NEON} opacity={god ? 0.45 : 0.25} />
        </g>
      )}
      <Eye cx={170} kind={el} pr={pr} iris={iris} />
      <Eye cx={230} kind={er} pr={pr} iris={iris} />
      {prof && (
        <g fill="none" stroke={INK}>
          <circle cx="170" cy="163" r="21" strokeWidth={6} fill="rgba(200,230,255,0.18)" />
          <circle cx="230" cy="163" r="21" strokeWidth={6} fill="rgba(200,230,255,0.18)" />
          <path d="M191 160 Q200 154 209 160" strokeWidth={5} />
          <path d="M149 158 L130 150 M251 158 L270 150" strokeWidth={5} strokeLinecap="round" />
        </g>
      )}
      {[bl, br].map((d, i) => <path key={'b' + i} d={d} fill="none" stroke={INK} strokeWidth={17} strokeLinecap="round" />)}
      {[bl, br].map((d, i) => <path key={'w' + i} d={d} fill="none" stroke={BEARD} strokeWidth={10} strokeLinecap="round" />)}
      <path d="M199 168 Q195 186 190 189 Q200 196 210 189" fill="none" stroke="#9C948A" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
      <path d={md} fill={mf} stroke={INK} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
      <path d="M200 206 Q182 194 160 204 Q150 214 158 222 Q176 222 200 212 Z" fill={BEARD} stroke={INK} strokeWidth={5} strokeLinejoin="round" />
      <path d="M200 206 Q218 194 240 204 Q250 214 242 222 Q224 222 200 212 Z" fill={BEARD} stroke={INK} strokeWidth={5} strokeLinejoin="round" />

      {!head && (
        <g>
          {[a.l, a.r].map((d, i) => <path key={'ao' + i} d={d} fill="none" stroke={INK} strokeWidth={muscular ? 62 : 46} strokeLinecap="round" strokeLinejoin="round" />)}
          {[a.l, a.r].map((d, i) => <path key={'ai' + i} d={d} fill="none" stroke={MARBLE} strokeWidth={muscular ? 50 : 34} strokeLinecap="round" strokeLinejoin="round" />)}
          {a.bi && (
            <g>
              <circle cx="120" cy="290" r={muscular ? 22 : 16} fill={MARBLE} />
              <circle cx="280" cy="290" r={muscular ? 22 : 16} fill={MARBLE} />
              <path d="M102 292 Q120 262 138 288 M298 292 Q280 262 262 288" fill="none" stroke={INK} strokeWidth={5} strokeLinecap="round" />
            </g>
          )}
          {muscular && !armor && p !== 'victoria' && p !== 'apoyado' && (
            <g>
              <path d="M96 332 Q86 290 132 284 Q156 284 160 304 Q126 300 96 332 Z M304 332 Q314 290 268 284 Q244 284 240 304 Q274 300 304 332 Z" fill={MARBLE} stroke={INK} strokeWidth={5} strokeLinejoin="round" />
              <path d="M108 312 Q122 298 142 298 M292 312 Q278 298 258 298" fill="none" stroke="#9C948A" strokeWidth={4} strokeLinecap="round" />
            </g>
          )}
          {muscular && a.mu && <path d={a.mu} fill="none" stroke="#9C948A" strokeWidth={5} strokeLinecap="round" />}
          {armor && (
            <g>
              <path d="M98 320 Q98 284 138 282 Q162 284 162 306 Q132 302 98 320 Z M302 320 Q302 284 262 282 Q238 284 238 306 Q268 302 302 320 Z" fill={AR.fill} stroke={INK} strokeWidth={5} strokeLinejoin="round" />
              <path d="M106 308 Q126 294 152 296 M294 308 Q274 294 248 296" fill="none" stroke={trim} strokeWidth={4} strokeLinecap="round" />
            </g>
          )}
          {a.b && !prof && (
            <g transform={a.bolt}>
              <path d={BOLT_D} fill={god ? '#FFD45C' : NEON} stroke={INK} strokeWidth={5} strokeLinejoin="round" />
              <path d="M10 -52 L-6 -8" fill="none" stroke="#FFF0E0" strokeWidth={3} strokeLinecap="round" />
            </g>
          )}
          {spartan && p !== 'apoyado' && (
            <g transform={`translate(${sp[0]} ${sp[1]}) rotate(${sang.toFixed(1)})`}>
              <path d="M-5 0 L0 16 L5 0 Z" fill="#C9923E" stroke={INK} strokeWidth={3} strokeLinejoin="round" />
              <rect x="-4" y={-(L - 58)} width="8" height={L - 58} fill="#6B4A2B" stroke={INK} strokeWidth={3} />
              <rect x="-6" y={-L + 52} width="12" height="9" rx="2" fill="#8C5E22" stroke={INK} strokeWidth={3} />
              <path d={`M0 ${-L} Q17 ${-L + 30} 7 ${-L + 56} L-7 ${-L + 56} Q-17 ${-L + 30} 0 ${-L} Z`} fill="#C9923E" stroke={INK} strokeWidth={4} strokeLinejoin="round" />
              <path d={`M0 ${-L + 10} L0 ${-L + 48}`} fill="none" stroke="#F2C77A" strokeWidth={3} strokeLinecap="round" />
            </g>
          )}
          {/* PROFESOR: regla en la mano */}
          {prof && (
            <g transform={`translate(${a.rf[0]} ${a.rf[1]}) rotate(24)`}>
              <rect x="-11" y="-150" width="22" height="160" rx="4" fill="#F2C94C" stroke={INK} strokeWidth={5} />
              <path d="M-11 -130 h9 M-11 -110 h13 M-11 -90 h9 M-11 -70 h13 M-11 -50 h9 M-11 -30 h13" stroke={INK} strokeWidth={3} />
            </g>
          )}
          {armor && (
            <g fill={trim} stroke={INK} strokeWidth={5}>
              <circle cx={a.lf[0]} cy={a.lf[1]} r={29} />
              <circle cx={a.rf[0]} cy={a.rf[1]} r={29} />
            </g>
          )}
          <circle cx={a.lf[0]} cy={a.lf[1]} r={handR} fill={MARBLE} stroke={INK} strokeWidth={6} />
          <circle cx={a.rf[0]} cy={a.rf[1]} r={handR} fill={MARBLE} stroke={INK} strokeWidth={6} />
        </g>
      )}
      {!head && (e === 'motivado' || p === 'rayo' || god) && !prof && (
        <path d="M86 66 L66 46 M314 66 L334 46 M64 134 L40 130 M336 134 L360 130 M78 102 L56 92 M322 102 L344 92" fill="none" stroke={god ? '#FFD45C' : NEON} strokeWidth={6} strokeLinecap="round" />
      )}
      {e === 'cansado' && (
        <g fill={BEARD} stroke={INK} strokeWidth={2} fontFamily="Georgia, serif" fontWeight={700}>
          <text x="300" y="82" fontSize="34">Z</text>
          <text x="330" y="52" fontSize="24">z</text>
        </g>
      )}
    </svg>
  )
}

/** Avatar redondo de Zeus (cabeza), con aro rojo. */
export function ZeusAvatar({ size = 40, expresion = 'feliz' }: { size?: number; expresion?: ZeusExpresion }) {
  return (
    <div style={{ width: size, height: size, flex: 'none', borderRadius: '50%', background: '#0d0d0d', border: `${Math.max(2, Math.round(size / 18))}px solid ${RED}`, overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <Zeus head expresion={expresion} size={size * 1.02} />
    </div>
  )
}

/** Bocadillo de texto de Zeus (fondo claro, como en el kit de la app). */
export function ZeusBubble({ children, tail = 'left', style }: { children: React.ReactNode; tail?: 'left' | 'bottom' | 'none'; style?: React.CSSProperties }) {
  return (
    <div style={{ position: 'relative', background: BEARD, color: INK, borderRadius: 14, padding: '10px 13px', fontSize: 13.5, fontWeight: 700, lineHeight: 1.35, boxShadow: '0 6px 18px rgba(0,0,0,0.35)', ...style }}>
      {children}
      {tail === 'left' && <span style={{ position: 'absolute', left: -7, top: 16, width: 0, height: 0, borderTop: '7px solid transparent', borderBottom: '7px solid transparent', borderRight: `8px solid ${BEARD}` }} />}
      {tail === 'bottom' && <span style={{ position: 'absolute', left: '50%', bottom: -7, marginLeft: -7, width: 0, height: 0, borderLeft: '7px solid transparent', borderRight: '7px solid transparent', borderTop: `8px solid ${BEARD}` }} />}
    </div>
  )
}

/** Consejo de Zeus (tarjeta con avatar). */
export function ZeusTip({ title = 'Consejo de Zeus', text, expresion = 'guino' }: { title?: string; text: string; expresion?: ZeusExpresion }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, background: colors.surface1, border: '1px solid rgba(255,255,255,0.06)', borderRadius: 16, padding: '13px 15px' }}>
      <ZeusAvatar size={42} expresion={expresion} />
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 11, color: mut(0.45), fontWeight: 600 }}>{title}</div>
        <div style={{ fontSize: 13, lineHeight: 1.4, marginTop: 2 }}>{text}</div>
      </div>
    </div>
  )
}
