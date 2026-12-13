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
const GOLD_D = '#A87A12'
const BRONZE = '#C98A3A'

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
const ARMS: Record<ZeusPose, { l: string; r: string; lf: [number, number]; rf: [number, number]; bolt: string; b: boolean; bi: boolean }> = {
  reposo: { l: 'M140 306 Q116 346 124 386', r: 'M260 306 Q284 346 276 386', lf: [124, 392], rf: [276, 392], bolt: 'translate(286 392) rotate(14)', b: true, bi: false },
  flexion: { l: 'M140 306 L100 300 L104 242', r: 'M260 306 L300 300 L296 242', lf: [106, 232], rf: [294, 232], bolt: 'translate(0 0)', b: false, bi: true },
  rayo: { l: 'M140 306 Q116 346 124 386', r: 'M260 306 Q292 268 300 218', lf: [124, 392], rf: [302, 210], bolt: 'translate(308 168) rotate(14)', b: true, bi: false },
  victoria: { l: 'M140 306 Q118 262 104 214', r: 'M260 306 Q282 262 296 214', lf: [102, 206], rf: [298, 206], bolt: 'translate(0 0)', b: false, bi: false },
  // brazos cruzados delante, como apoyado en una mesa (la tarjeta tapa el cuerpo)
  apoyado: { l: 'M140 306 Q122 346 170 352', r: 'M260 306 Q278 346 230 352', lf: [174, 352], rf: [226, 352], bolt: 'translate(0 0)', b: false, bi: false },
}

const HAIR: [number, number, number][] = [[200, 100, 64], [145, 118, 52], [255, 118, 52], [118, 165, 44], [282, 165, 44], [122, 210, 36], [278, 210, 36], [168, 78, 42], [232, 78, 42]]
const CURLS: [number, number, number][] = [[162, 104, 30], [200, 96, 34], [238, 104, 30], [134, 128, 23], [266, 128, 23]]
const BEARD_C: [number, number, number][] = [[138, 222, 40], [158, 262, 46], [200, 288, 54], [242, 262, 46], [262, 222, 40], [200, 248, 50], [176, 308, 36], [224, 308, 36], [200, 322, 34]]
const LAUREL: [number, number, number][] = [[127, 93, -70], [140, 70, -50], [161, 53, -30], [186, 43, -10], [214, 43, 10], [239, 53, 30], [260, 70, 50], [273, 93, 70]]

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

/** Rayo suelto (firma de Zeus). */
function Bolt({ x, y, rot = 0, s = 1, fill = NEON }: { x: number; y: number; rot?: number; s?: number; fill?: string }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${s})`}>
      <path d="M8 -62 L-18 0 L2 0 L-10 60 L22 -12 L2 -12 L18 -62 Z" fill={fill} stroke={INK} strokeWidth={5} strokeLinejoin="round" />
      <path d="M10 -52 L-6 -8" fill="none" stroke="#FFF1D6" strokeWidth={3} strokeLinecap="round" />
    </g>
  )
}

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
  const a = prof && pose === 'reposo' ? ARMS.rayo : ARMS[pose]
  const [bl, br] = BROWS[e]
  const [md, mf] = MOUTH[e]
  const [el, er] = EYES[e]
  const pr = e === 'sorprendido' ? 5 : 8
  const R = ['mortal', 'espartano', 'heroe', 'semidios', 'titan', 'olimpico'].indexOf(rango)
  const strong = R >= 3 // semidiós en adelante: musculoso
  const godly = R >= 5
  const tunic = R === 4 ? GOLD : godly ? '#F3EEE4' : '#2B2B2E'
  const stripe = R === 4 ? GOLD_D : godly ? GOLD : RED
  const laurel = R >= 4 ? GOLD : RED
  const iris = godly ? '#FFB300' : RED
  const armO = strong ? 56 : 46, armI = strong ? 44 : 34
  const vb = head ? '84 28 232 232' : godly ? '-30 -40 460 530' : R === 1 ? '0 -50 400 520' : '0 0 400 470'
  const [, , vw, vh] = vb.split(' ').map(Number)
  const h = Math.round((size * vh) / vw)
  const uid = `z${R}${prof ? 'p' : ''}`
  return (
    <svg viewBox={vb} width={size} height={h} role="img" aria-label={`Zeus, ${e}`} className={className} style={{ display: 'block', overflow: 'visible', ...style }}>
      <defs>
        <radialGradient id={`${uid}-aura`}>
          <stop offset="0%" stopColor="#FFD54F" stopOpacity="0.55" />
          <stop offset="55%" stopColor="#FF8F00" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#FF8F00" stopOpacity="0" />
        </radialGradient>
      </defs>
      {brillo && !head && (
        <g>
          <circle cx="200" cy="235" r="196" fill={RED} opacity="0.08" />
          <circle cx="200" cy="235" r="150" fill={RED} opacity="0.10" />
          <circle cx="200" cy="235" r="192" fill="none" stroke={NEON} opacity="0.5" strokeWidth={3} />
        </g>
      )}
      {/* OLÍMPICO: aura dorada con rayos de luz */}
      {godly && !head && (
        <g>
          <circle cx="200" cy="220" r="250" fill={`url(#${uid}-aura)`} />
          <g stroke="#FFD54F" strokeWidth={6} strokeLinecap="round" opacity="0.55">
            {Array.from({ length: 16 }, (_, i) => { const t = (i / 16) * Math.PI * 2; return <line key={i} x1={200 + Math.cos(t) * 205} y1={220 + Math.sin(t) * 205} x2={200 + Math.cos(t) * 245} y2={220 + Math.sin(t) * 245} /> })}
          </g>
          <circle cx="200" cy="220" r="214" fill="none" stroke="#FFD54F" strokeWidth={3} opacity="0.6" />
          <circle cx="200" cy="220" r="226" fill="none" stroke="#FFD54F" strokeWidth={1.5} opacity="0.35" strokeDasharray="6 10" />
        </g>
      )}
      {/* HÉROE en adelante: capa */}
      {R >= 2 && !head && (
        <path d="M134 300 Q90 380 72 452 Q200 476 328 452 Q310 380 266 300 Z" fill={godly ? '#F3EEE4' : R === 4 ? '#7A0D04' : RED} stroke={INK} strokeWidth={6} strokeLinejoin="round" />
      )}
      {/* ESPARTANO: lanza (detrás del brazo) */}
      {R === 1 && !head && pose !== 'apoyado' && (
        <g>
          <line x1={a.rf[0] + 4} y1={-30} x2={a.rf[0] - 2} y2={455} stroke={INK} strokeWidth={12} strokeLinecap="round" />
          <line x1={a.rf[0] + 4} y1={-30} x2={a.rf[0] - 2} y2={455} stroke="#8B5A2B" strokeWidth={6} strokeLinecap="round" />
          <path d={`M${a.rf[0] + 4} -78 L${a.rf[0] + 20} -30 L${a.rf[0] + 4} -18 L${a.rf[0] - 12} -30 Z`} fill="#C9CED6" stroke={INK} strokeWidth={5} strokeLinejoin="round" />
        </g>
      )}
      {!head && (
        <g>
          <ellipse cx="200" cy="452" rx={godly ? 70 : 100} ry="11" fill="#000" opacity={godly ? 0.25 : 0.45} />
          <rect x="164" y="384" width="30" height="58" rx="13" fill={MARBLE} stroke={INK} strokeWidth={6} />
          <rect x="206" y="384" width="30" height="58" rx="13" fill={MARBLE} stroke={INK} strokeWidth={6} />
          <rect x="155" y="434" width="44" height="15" rx="7" fill={R >= 4 ? GOLD : RED} stroke={INK} strokeWidth={5} />
          <rect x="201" y="434" width="44" height="15" rx="7" fill={R >= 4 ? GOLD : RED} stroke={INK} strokeWidth={5} />
          <path d="M138 300 Q200 284 262 300 L262 404 Q200 416 138 404 Z" fill={MARBLE} stroke={INK} strokeWidth={6} strokeLinejoin="round" />
          <path d="M200 308 L200 352 M168 334 Q184 342 198 336 M232 334 Q216 342 202 336" fill="none" stroke="#A9A198" strokeWidth={4} strokeLinecap="round" />
          {strong && <path d="M150 318 Q170 312 190 322 M146 346 Q156 352 166 346" fill="none" stroke="#A9A198" strokeWidth={4} strokeLinecap="round" />}
          <path d="M138 300 Q160 294 178 296 L262 366 L262 404 Q200 416 138 404 Z" fill={tunic} stroke={INK} strokeWidth={6} strokeLinejoin="round" />
          <path d="M180 301 L258 366" fill="none" stroke={stripe} strokeWidth={6} strokeLinecap="round" />
          {R === 4 && <path d="M200 340 L250 372 M186 360 L230 390" fill="none" stroke={GOLD_D} strokeWidth={4} strokeLinecap="round" />}
          <path d="M140 366 Q200 380 260 366 L260 382 Q200 396 140 382 Z" fill={R >= 4 ? GOLD : RED} stroke={INK} strokeWidth={5} strokeLinejoin="round" />
          <path d="M165 393 L163 407 M190 396 L189 411 M215 396 L216 411 M240 393 L242 407" fill="none" stroke={godly ? '#C9B98F' : '#4A4A50'} strokeWidth={4} strokeLinecap="round" />
        </g>
      )}

      {/* pelo */}
      <Puffs list={HAIR} fill={BEARD} />
      <path d="M140 112 q12 -12 26 -2 M234 110 q12 -10 26 2 M104 158 q-8 14 4 26 M296 158 q8 14 -4 26 M186 66 q14 -10 28 0 M112 206 q-4 10 4 18 M288 206 q4 10 -4 18" fill="none" stroke={SHADE} strokeWidth={4} strokeLinecap="round" />

      {/* cara */}
      <circle cx="200" cy="172" r="80" fill={MARBLE} stroke={INK} strokeWidth={6} />

      {/* rizos y laurel (o casco espartano) */}
      {R === 1 ? (
        <g>
          {/* penacho */}
          <path d="M120 70 Q200 -60 280 70 Q200 10 120 70 Z" fill={RED} stroke={INK} strokeWidth={6} strokeLinejoin="round" />
          <path d="M150 40 Q200 -18 250 40" fill="none" stroke="#8E0400" strokeWidth={4} strokeLinecap="round" />
          {/* casco con carrilleras */}
          <path d="M112 196 L112 120 Q112 52 200 46 Q288 52 288 120 L288 196 Q270 198 262 178 L262 132 Q200 118 138 132 L138 178 Q130 198 112 196 Z" fill={BRONZE} stroke={INK} strokeWidth={6} strokeLinejoin="round" />
          <path d="M130 118 Q200 100 270 118" fill="none" stroke="#F2C27B" strokeWidth={5} strokeLinecap="round" />
          <path d="M138 132 Q200 118 262 132" fill="none" stroke={INK} strokeWidth={5} />
        </g>
      ) : (
        <g>
          <Puffs list={CURLS} fill={BEARD} />
          <path d="M127 93 A78 78 0 0 1 273 93" fill="none" stroke={laurel} strokeWidth={5} strokeLinecap="round" />
          <g fill={laurel} stroke={INK} strokeWidth={3}>
            {LAUREL.map(([x, y, r], i) => <ellipse key={i} cx={x} cy={y} rx={godly ? 16 : 13} ry={godly ? 7 : 6} transform={`rotate(${r} ${x} ${y})`} />)}
          </g>
          {prof && (
            <g>
              {/* birrete */}
              <path d="M200 8 L282 36 L200 64 L118 36 Z" fill="#1d1d1f" stroke={INK} strokeWidth={5} strokeLinejoin="round" />
              <path d="M146 46 L146 70 Q200 90 254 70 L254 46" fill="#2a2a2e" stroke={INK} strokeWidth={5} strokeLinejoin="round" />
              <path d="M200 36 L262 52 L262 88" fill="none" stroke={GOLD} strokeWidth={4} strokeLinecap="round" />
              <circle cx="262" cy="92" r="7" fill={GOLD} stroke={INK} strokeWidth={3} />
            </g>
          )}
        </g>
      )}

      {/* barba */}
      <Puffs list={BEARD_C} fill={BEARD} />
      <path d="M166 256 q12 10 0 24 M234 256 q-12 10 0 24 M200 292 q12 12 0 26 M144 228 q10 8 2 20 M256 228 q-10 8 -2 20 M184 322 q6 8 0 14 M216 322 q-6 8 0 14" fill="none" stroke={SHADE} strokeWidth={4} strokeLinecap="round" />

      {/* gesto */}
      {(e === 'motivado' || godly) && (
        <g>
          <circle cx="170" cy="162" r="24" fill={godly ? '#FFD54F' : NEON} opacity="0.28" />
          <circle cx="230" cy="162" r="24" fill={godly ? '#FFD54F' : NEON} opacity="0.28" />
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
          {/* TITÁN: hombreras de oro */}
          {R === 4 && (
            <g fill={GOLD} stroke={INK} strokeWidth={5} strokeLinejoin="round">
              <path d="M104 300 Q118 270 156 282 L150 316 Q124 318 104 300 Z" />
              <path d="M296 300 Q282 270 244 282 L250 316 Q276 318 296 300 Z" />
            </g>
          )}
          {[a.l, a.r].map((d, i) => <path key={'ao' + i} d={d} fill="none" stroke={INK} strokeWidth={armO} strokeLinecap="round" strokeLinejoin="round" />)}
          {[a.l, a.r].map((d, i) => <path key={'ai' + i} d={d} fill="none" stroke={MARBLE} strokeWidth={armI} strokeLinecap="round" strokeLinejoin="round" />)}
          {(a.bi || (strong && pose === 'flexion')) && (
            <g>
              <circle cx="120" cy="290" r={strong ? 22 : 16} fill={MARBLE} />
              <circle cx="280" cy="290" r={strong ? 22 : 16} fill={MARBLE} />
              <path d={strong ? 'M96 294 Q120 252 144 288 M304 294 Q280 252 256 288' : 'M102 292 Q120 262 138 288 M298 292 Q280 262 262 288'} fill="none" stroke={INK} strokeWidth={5} strokeLinecap="round" />
            </g>
          )}
          {strong && pose !== 'flexion' && pose !== 'apoyado' && (
            <path d={pose === 'victoria' ? 'M116 262 q-10 -10 -4 -24 M284 262 q10 -10 4 -24' : 'M118 330 q-12 6 -10 22 M282 330 q12 6 10 22'} fill="none" stroke="#A9A198" strokeWidth={4} strokeLinecap="round" />
          )}
          {/* brazaletes de oro (titán y olímpico) */}
          {R >= 4 && pose !== 'apoyado' && (
            <g fill={GOLD} stroke={INK} strokeWidth={4}>
              <circle cx={a.lf[0]} cy={a.lf[1]} r={25} />
              <circle cx={a.rf[0]} cy={a.rf[1]} r={25} />
            </g>
          )}
          {a.b && !prof && R !== 1 && <g transform={a.bolt}><Bolt x={0} y={0} fill={godly ? '#FFD54F' : NEON} /></g>}
          {/* PROFESOR: regla en la mano */}
          {prof && (
            <g transform={`translate(${a.rf[0]} ${a.rf[1]}) rotate(24)`}>
              <rect x="-11" y="-150" width="22" height="160" rx="4" fill="#F2C94C" stroke={INK} strokeWidth={5} />
              <path d="M-11 -130 h9 M-11 -110 h13 M-11 -90 h9 M-11 -70 h13 M-11 -50 h9 M-11 -30 h13" stroke={INK} strokeWidth={3} />
            </g>
          )}
          <circle cx={a.lf[0]} cy={a.lf[1]} r="19" fill={MARBLE} stroke={INK} strokeWidth={6} />
          <circle cx={a.rf[0]} cy={a.rf[1]} r="19" fill={MARBLE} stroke={INK} strokeWidth={6} />
          {/* HÉROE y SEMIDIÓS: rayos alrededor · OLÍMPICO: rayos dorados en ambas manos */}
          {(R === 2 || R === 3) && (
            <g>
              <Bolt x={58} y={110} rot={-18} s={0.7} />
              <Bolt x={344} y={96} rot={16} s={0.8} />
              {R === 3 && <Bolt x={40} y={250} rot={-8} s={0.55} />}
            </g>
          )}
          {godly && pose !== 'apoyado' && (
            <g>
              <Bolt x={a.lf[0] - 18} y={a.lf[1] - 70} rot={-12} s={1.05} fill="#FFD54F" />
              <Bolt x={a.rf[0] + 18} y={a.rf[1] - 70} rot={12} s={1.05} fill="#FFD54F" />
            </g>
          )}
        </g>
      )}
      {!head && (e === 'motivado' || pose === 'rayo' || R >= 3) && !prof && (
        <path d="M86 66 L66 46 M314 66 L334 46 M64 134 L40 130 M336 134 L360 130 M78 102 L56 92 M322 102 L344 92" fill="none" stroke={godly ? '#FFD54F' : NEON} strokeWidth={6} strokeLinecap="round" />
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
