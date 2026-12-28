// ============================================================
//  Cuerpo humano (frente y espalda, hombre y mujer) para el mapa muscular.
//  Silueta azul marino y músculos coloreados por grupo. Se dibuja la mitad
//  izquierda y se refleja, para que sea simétrico.
// ============================================================

export type GrupoCuerpo = 'pecho' | 'espalda' | 'hombro' | 'trapecio' | 'biceps' | 'triceps' | 'antebrazo' | 'abdomen' | 'cuadriceps' | 'femoral' | 'gluteo' | 'gemelo'

interface Props {
  vista: 'frente' | 'espalda'
  sexo: 'hombre' | 'mujer'
  /** Color de cada grupo (y brillo opcional). */
  color: (g: GrupoCuerpo) => { fill: string; glow?: string }
  width?: number
}

const SIL = '#1c2a47' // silueta
const LINEA = '#0e1830' // separación entre músculos

export default function CuerpoSVG({ vista, sexo, color, width = 130 }: Props) {
  const m = sexo === 'mujer'
  // Proporciones: hombros (S), cintura (W) y cadera (H). Valores > 0 estrechan, < 0 ensanchan.
  const S = m ? 5 : 0, W = m ? 6 : 0, H = m ? -5 : 0
  const z = (g: GrupoCuerpo) => { const c = color(g); return { fill: c.fill, stroke: LINEA, strokeWidth: 1.1, strokeLinejoin: 'round' as const, style: c.glow ? { filter: `drop-shadow(0 0 3px ${c.glow})` } : undefined } }

  // ---------- silueta (mitad izquierda) ----------
  const torso = `M100 76 L88 76 C80 82 68 86 ${60 + S} 90 C${50 + S} 94 ${45 + S} 104 ${45 + S} 118 L${56 + S} 136
    C${60 + S} 160 ${66 + W} 186 ${68 + W} 204 C${66 + W} 214 ${60 + H} 226 ${57 + H} 246
    C${55 + H} 282 62 310 66 330 C63 352 66 382 71 404 L66 420 L91 422 L90 404 C92 380 93 352 90 332 C92 302 96 272 100 254 Z`
  const brazo = `M${46 + S} 108 C${37 + S} 122 ${35 + S} 150 ${37 + S} 176 C${31 + S} 196 ${29 + S} 220 ${29 + S} 240
    C${23 + S} 252 ${25 + S} 268 ${33 + S} 273 C${40 + S} 267 ${42 + S} 255 ${40 + S} 243 C${44 + S} 222 ${48 + S} 200 ${50 + S} 182
    C${54 + S} 162 ${57 + S} 146 ${57 + S} 132 Z`

  const mitad = (contenido: React.ReactNode) => (
    <>
      <g>{contenido}</g>
      <g transform="translate(200 0) scale(-1 1)">{contenido}</g>
    </>
  )

  const silueta = mitad(<><path d={torso} fill={SIL} /><path d={brazo} fill={SIL} /></>)
  const cabeza = (
    <>
      {m && <path d="M100 10 C76 10 72 34 74 54 C74 70 70 84 66 92 C78 90 86 84 90 76 L110 76 C114 84 122 90 134 92 C130 84 126 70 126 54 C128 34 124 10 100 10 Z" fill="#16223b" />}
      <ellipse cx="100" cy="40" rx={m ? 18 : 20} ry={m ? 23 : 25} fill={SIL} />
      <rect x={m ? 92 : 90} y="58" width={m ? 16 : 20} height="22" rx="6" fill={SIL} />
    </>
  )

  // ---------- músculos de frente ----------
  const frente = mitad(
    <>
      <path d={`M88 78 C80 82 72 86 ${64 + S} 90 L84 92 Z`} {...z('trapecio')} />
      <path d={`M${64 + S} 92 C${52 + S} 92 ${44 + S} 102 ${44 + S} 120 C${47 + S} 128 ${53 + S} 131 ${57 + S} 125 C${59 + S} 113 ${63 + S} 103 ${72 + S} 98 Z`} {...z('hombro')} />
      {m
        ? <path d={`M98 100 C86 98 ${73 + S} 104 ${70 + S} 118 C${69 + S} 134 80 145 93 142 C97 140 98 134 98 128 Z`} {...z('pecho')} />
        : <path d={`M98 96 L98 136 C88 142 ${73 + S} 140 ${65 + S} 131 C${61 + S} 117 ${64 + S} 103 ${75 + S} 97 Z`} {...z('pecho')} />}
      <path d={`M${45 + S} 126 C${38 + S} 140 ${38 + S} 162 ${43 + S} 176 C${51 + S} 174 ${57 + S} 154 ${56 + S} 134 C${53 + S} 128 ${49 + S} 125 ${45 + S} 126 Z`} {...z('biceps')} />
      <path d={`M${38 + S} 182 C${31 + S} 198 ${31 + S} 220 ${33 + S} 236 C${41 + S} 234 ${48 + S} 212 ${50 + S} 188 C${47 + S} 183 ${42 + S} 181 ${38 + S} 182 Z`} {...z('antebrazo')} />
      <path d={`M${67 + W / 2} 142 C${65 + W / 2} 162 ${68 + W} 190 ${76 + W} 208 L84 204 L84 146 Z`} {...z('abdomen')} />
      {(m ? [[146, 18], [168, 18], [190, 20]] : [[142, 16], [161, 16], [180, 17], [200, 18]]).map(([y, h]) => <rect key={y} x="86" y={y} width="12" height={h} rx="4" {...z('abdomen')} />)}
      <path d={`M${65 + H / 2} 236 C${59 + H} 264 61 302 68 322 C74 326 81 324 84 316 C88 290 90 258 88 238 Z`} {...z('cuadriceps')} />
      <path d="M90 284 C86 298 86 314 90 324 C95 320 97 306 96 292 Z" {...z('cuadriceps')} />
      <path d="M67 338 C62 356 64 380 71 396 C77 384 80 360 78 341 Z" {...z('gemelo')} />
      <path d="M83 342 C85 360 87 380 85 394 C90 380 91 360 89 345 Z" {...z('gemelo')} />
    </>,
  )

  // ---------- músculos de espalda ----------
  const espalda = mitad(
    <>
      <path d="M100 64 L100 142 C94 132 86 114 72 98 L89 80 Z" {...z('trapecio')} />
      <path d={`M${64 + S} 92 C${52 + S} 92 ${44 + S} 102 ${44 + S} 120 C${47 + S} 128 ${53 + S} 131 ${57 + S} 125 C${59 + S} 113 ${63 + S} 103 ${72 + S} 98 Z`} {...z('hombro')} />
      <path d={`M${71 + S} 104 C77 116 86 126 96 130 L96 112 C88 106 ${81 + S} 102 ${71 + S} 101 Z`} {...z('espalda')} />
      <path d={`M98 145 L98 198 C88 198 ${76 + W} 188 ${69 + W} 172 C${62 + S} 152 ${62 + S} 136 ${66 + S} 124 C74 130 86 136 98 145 Z`} {...z('espalda')} />
      <path d={`M${45 + S} 124 C${37 + S} 138 ${37 + S} 162 ${42 + S} 178 C${50 + S} 176 ${57 + S} 156 ${57 + S} 134 C${54 + S} 127 ${49 + S} 123 ${45 + S} 124 Z`} {...z('triceps')} />
      <path d={`M${38 + S} 182 C${31 + S} 198 ${31 + S} 220 ${33 + S} 236 C${41 + S} 234 ${48 + S} 212 ${50 + S} 188 C${47 + S} 183 ${42 + S} 181 ${38 + S} 182 Z`} {...z('antebrazo')} />
      <path d={`M100 214 L100 262 C88 269 ${72 + H} 263 ${65 + H} 248 C${61 + H} 232 ${68 + H} 216 80 212 Z`} {...z('gluteo')} />
      <path d={`M${66 + H / 2} 268 C${62 + H / 2} 292 64 314 70 324 C75 326 79 322 80 314 C81 296 80 278 78 268 Z`} {...z('femoral')} />
      <path d="M81 268 C83 286 83 304 82 318 C86 324 92 320 93 306 C95 288 94 274 92 268 Z" {...z('femoral')} />
      <path d="M67 334 C61 350 63 372 71 386 C76 382 78 362 78 342 C75 336 71 333 67 334 Z" {...z('gemelo')} />
      <path d="M80 336 C80 356 81 376 84 388 C89 380 92 360 89 344 C86 338 83 335 80 336 Z" {...z('gemelo')} />
    </>,
  )

  return (
    <svg viewBox="0 0 200 430" width={width} height={width * 2.15} role="img" aria-label={`Cuerpo ${sexo === 'mujer' ? 'de mujer' : 'de hombre'} de ${vista}`}>
      {silueta}
      {cabeza}
      {vista === 'frente' ? frente : espalda}
    </svg>
  )
}
