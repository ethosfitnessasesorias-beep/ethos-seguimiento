// ============================================================
//  Consejo de carga de Zeus (doble progresión). Solo SUGIERE: el socio decide.
// ============================================================
// Tiene en cuenta la sesión anterior, lo que toca hoy (rango y RIR) y lo que
// llevas hecho hoy, y cambia después de cada serie.
//
//  Reps «efectivas» = reps ± la diferencia con el RIR pautado (si tocaba RIR 0
//  y dejaste 2 en reserva, 12 reps cuentan como 14; si tocaba RIR 1 y fuiste al
//  fallo, 8 reps cuentan como 7).
//
//  ANTES de la primera serie (con la primera serie de la última vez):
//    · 3 o más reps por encima del rango → subir (calculado con el 1RM, máx. +10 %)
//    · en el tope o un poco por encima   → subida ligera (un escalón)
//    · dentro del rango                  → mantener y buscar 1 rep más
//    · 1 por debajo                      → mantener e intentar llegar al mínimo
//    · más abajo                         → bajar
//  ENTRE SERIES (con la última serie de hoy; cuenta con el cansancio):
//    · 3 o más por encima      → subir
//    · 1-2 por encima          → subida ligera o mantener (el cansancio te meterá en rango)
//    · dentro, con margen      → mantener
//    · justo en el mínimo      → bajada ligera (con el cansancio la siguiente saldría por debajo)
//    · por debajo              → bajar
//  AL ACABAR EL EJERCICIO: lo que toca la próxima vez (con la primera serie de hoy).
//
// Ejemplo (rango 12-15 a RIR 0): la semana pasada 7,5×13 → hoy «mantén 7,5»;
// sale 7,5×16 → «subida ligera o mantén»; sale 7,5×14 → «la próxima vez, 10 kg».
// Semana siguiente: 10×13 → «mantén»; si hubiera salido 10×12 → «baja a 7,5».

export interface CargaSerie { w: number; r: number; rir: number | null }
export interface CargaPlan { lo: number | null; hi: number | null; rir: number | null }
export interface CargaConsejo {
  dir: 'up' | 'keep' | 'down'
  /** antes de empezar, entre series o para la próxima vez */
  fase: 'inicio' | 'serie' | 'proxima'
  title: string
  text: string
  /** Botones para rellenar las series que faltan: [principal, alternativa]. */
  main: { kg: number; label: string } | null
  alt: { kg: number; label: string } | null
}

const e1rm = (w: number, r: number) => (r <= 1 ? w : w * (1 + r / 30))
const step = (w: number) => (w >= 5 ? 2.5 : 1)
const snap = (v: number, ref: number) => { const s = step(ref); return Math.max(s, Math.round(v / s) * s) }
/** Siguiente peso «real» por encima / por debajo (múltiplos del escalón). */
const nextUp = (w: number) => { const s = step(w); return (Math.floor(w / s + 1e-9) + 1) * s }
const nextDown = (w: number) => { const s = step(w); return Math.max(s, (Math.ceil(w / s - 1e-9) - 1) * s) }
export const kgTxt = (v: number) => String(Math.round(v * 100) / 100).replace('.', ',')

/** Peso corporal: los kg apuntados son lastre (corporal) o asistencia (asistida). */
export type CargaTipo = 'externa' | 'corporal' | 'asistida'

export function consejoCarga(plan: CargaPlan, prev: CargaSerie[], hoy: CargaSerie[], prevDate: string | null, quedan: number, tipo: CargaTipo = 'externa'): CargaConsejo | null {
  const c = calcular(plan, prev, hoy, prevDate, quedan, tipo)
  if (!c) return null
  const fix = (t: string) => t.replace(/Pasar a sin lastre/g, 'Quitar el lastre').replace(/[Pp]asa a sin lastre/g, (m) => (m[0] === 'P' ? 'Quita el lastre' : 'quita el lastre')).replace(/Pasar a sin asistencia/g, 'Sin asistencia').replace(/[Pp]asa a sin asistencia/g, (m) => (m[0] === 'P' ? 'Hazlas sin asistencia' : 'hazlas sin asistencia'))
  return { ...c, title: fix(c.title), main: c.main && { ...c.main, label: fix(c.main.label) }, alt: c.alt && { ...c.alt, label: fix(c.alt.label) } }
}

function calcular(plan: CargaPlan, prev: CargaSerie[], hoy: CargaSerie[], prevDate: string | null, quedan: number, tipo: CargaTipo): CargaConsejo | null {
  const lo = plan.lo ?? plan.hi, hi = plan.hi ?? plan.lo
  if (hi == null || lo == null) return null
  const fase: CargaConsejo['fase'] = !hoy.length ? 'inicio' : quedan > 0 ? 'serie' : 'proxima'
  const ref = fase === 'inicio' ? prev[0] : fase === 'serie' ? hoy[hoy.length - 1] : hoy[0]
  if (!ref || !(ref.r > 0) || (tipo === 'externa' ? !(ref.w > 0) : ref.w < 0)) return null
  const dif = plan.rir != null && ref.rir != null ? ref.rir - plan.rir : 0
  const e = ref.r + dif
  const w = ref.w
  const mid = Math.round((lo + hi) / 2)
  const rango = `${lo === hi ? lo : `${lo}-${hi}`} reps${plan.rir != null ? ` a RIR ${plan.rir}` : ''}`
  // Cómo se nombra una carga según el tipo de ejercicio.
  const lbl = (k: number) => tipo === 'corporal' ? (k > 0 ? `+${kgTxt(k)} kg de lastre` : 'sin lastre') : tipo === 'asistida' ? (k > 0 ? `${kgTxt(k)} kg de asistencia` : 'sin asistencia') : `${kgTxt(k)} kg`
  const serieTxt = `${tipo === 'externa' ? `${kgTxt(w)} kg` : `peso corporal ${tipo === 'corporal' ? (w > 0 ? `+ ${kgTxt(w)} kg` : '') : w > 0 ? `con ${kgTxt(w)} kg de asistencia` : ''}`.trim()} × ${ref.r}${ref.rir != null ? ` a RIR ${ref.rir}` : ''}`
  const rirTxt = dif > 0 ? ` Te sobraron ${dif} en reserva, así que cuentan como ${e}.` : dif < 0 ? ` Fuiste más cerca del fallo de lo pautado, así que cuentan como ${e}.` : ''
  const intro = fase === 'inicio' ? `La última vez${prevDate ? ` (${prevDate})` : ''} tu primera serie fue ${serieTxt}.`
    : fase === 'serie' ? `Acabas de hacer ${serieTxt}.`
    : `Hoy tu primera serie fue ${serieTxt}.`
  const base = `${intro}${rirTxt} Tu rango es ${rango}.`
  // Subir/bajar: con carga externa se calcula; con peso corporal, a pasos de lastre o asistencia.
  const subirCalc = () => tipo === 'corporal' ? w + 5 : tipo === 'asistida' ? Math.max(0, w - 10) : Math.max(nextUp(w), Math.min(snap(e1rm(w, e) / (1 + (mid + (plan.rir ?? 0)) / 30), w), snap(w * 1.1, w)))
  const bajarCalc = () => tipo === 'corporal' ? Math.max(0, w - 5) : tipo === 'asistida' ? w + 10 : Math.min(nextDown(w), Math.max(snap(e1rm(w, e) / (1 + (lo + 1 + (plan.rir ?? 0)) / 30), w), snap(w * 0.85, w)))
  const subir1 = () => (tipo === 'corporal' ? w + 2.5 : tipo === 'asistida' ? Math.max(0, w - 5) : nextUp(w))
  const bajar1 = () => (tipo === 'corporal' ? Math.max(0, w - 2.5) : tipo === 'asistida' ? w + 5 : nextDown(w))
  const verboSube = tipo === 'externa' ? 'sube a' : 'pasa a'
  // Peso corporal sin lastre y por debajo del rango: no se puede bajar más carga.
  if (tipo === 'corporal' && w <= 0 && e < (fase === 'serie' ? lo : lo - 1)) {
    return { dir: 'down', fase, title: fase === 'proxima' ? 'La próxima vez: busca más reps sin lastre' : 'Haz las reps que puedas, con buena técnica', text: `${base} Sin lastre no se puede bajar más el peso: haz las repeticiones que puedas con buena técnica${fase === 'serie' ? ' en la siguiente' : ''}. Si te quedas muy lejos del rango, usa una goma o la máquina de asistencia.`, main: null, alt: null }
  }
  const btn = (kg: number, label: string) => (fase === 'proxima' ? null : { kg, label })
  const pre = fase === 'proxima' ? 'La próxima vez: ' : ''

  // Entre series: cuenta con el cansancio.
  if (fase === 'serie') {
    if (e >= hi + 3) { const up = subirCalc(); return { dir: 'up', fase, title: `Te sobra: ${verboSube} ${lbl(up)}`, text: `${base} Te has pasado bastante del rango: aunque el cansancio te quite alguna rep, con ${lbl(up)} seguirás dentro.`, main: btn(up, `${tipo === 'externa' ? 'Subir a' : 'Pasar a'} ${lbl(up)}`), alt: btn(w, `Mantener ${lbl(w)}`) } }
    if (e > hi) { const up = subir1(); return { dir: 'up', fase, title: `Subida ligera: ${lbl(up)}, o mantén`, text: `${base} Te has pasado del rango, pero por poco: si descansas poco, el cansancio ya te meterá en rango manteniendo ${lbl(w)}; si vas sobrado, sube a ${lbl(up)}.`, main: btn(up, `${tipo === 'externa' ? 'Subir a' : 'Pasar a'} ${lbl(up)}`), alt: btn(w, `Mantener ${lbl(w)}`) } }
    if (e > lo) return { dir: 'keep', fase, title: `Mantén ${lbl(w)}`, text: `${base} Estás dentro del rango y con margen: aunque pierdas alguna rep por el cansancio, seguirás dentro.`, main: btn(w, `Mantener ${lbl(w)}`), alt: btn(bajar1(), `${tipo === 'externa' ? 'Bajar a' : 'Pasar a'} ${lbl(bajar1())}`) }
    if (e === lo) { const dn = bajar1(); return { dir: 'down', fase, title: `Bajada ligera: ${lbl(dn)}`, text: `${base} Has llegado justo al mínimo: con el cansancio acumulado, la siguiente serie saldría por debajo del rango. Baja un poco para hacerla bien.`, main: btn(dn, `${tipo === 'externa' ? 'Bajar a' : 'Pasar a'} ${lbl(dn)}`), alt: btn(w, `Mantener ${lbl(w)}`) } }
    const dn = bajarCalc()
    return { dir: 'down', fase, title: `${tipo === 'externa' ? 'Baja a' : 'Pasa a'} ${lbl(dn)}`, text: `${base} Te has quedado por debajo del rango. Baja para volver a entrar en él con buena técnica.`, main: btn(dn, `${tipo === 'externa' ? 'Bajar a' : 'Pasar a'} ${lbl(dn)}`), alt: btn(w, `Mantener ${lbl(w)}`) }
  }

  // Antes de empezar o para la próxima vez: manda la primera serie.
  if (e >= hi + 3) { const up = subirCalc(); return { dir: 'up', fase, title: `${pre}${verboSube} ${lbl(up)}`.replace(/^[sp]/, (c) => c.toUpperCase()), text: `${base} Te pasaste bastante del rango, así que toca subir. Con ${lbl(up)} deberías caer en unas ${mid} reps.`, main: btn(up, `${tipo === 'externa' ? 'Subir a' : 'Pasar a'} ${lbl(up)}`), alt: btn(w, `Mantener ${lbl(w)}`) } }
  if (e >= hi) { const up = subir1(); return { dir: 'up', fase, title: `${pre}subida ligera: ${lbl(up)}`.replace(/^s/, 'S'), text: `${base} Llegaste al tope del rango, así que toca una subida ligera. Es normal perder alguna rep al subir.`, main: btn(up, `${tipo === 'externa' ? 'Subir a' : 'Pasar a'} ${lbl(up)}`), alt: btn(w, `Mantener ${lbl(w)}`) } }
  if (e >= lo - 1) {
    const meta = Math.min(hi, Math.max(lo, e + 1))
    return { dir: 'keep', fase, title: `${pre}mantén ${lbl(w)} y busca ${meta} reps`.replace(/^m/, 'M'), text: `${base} ${e >= lo ? 'Estás dentro del rango' : 'Te faltó poco para el mínimo'}: mantén el peso y suma reps. Cuando llegues a ${hi} en la primera serie, toca subir.`, main: btn(w, `Mantener ${lbl(w)}`), alt: btn(subir1(), `Probar ${lbl(subir1())}`) }
  }
  const dn = bajarCalc()
  return { dir: 'down', fase, title: `${pre}${tipo === 'externa' ? 'baja a' : 'pasa a'} ${lbl(dn)}`.replace(/^[bp]/, (c) => c.toUpperCase()), text: `${base} Te quedaste por debajo del rango. Baja un poco para hacer las reps con buena técnica.`, main: btn(dn, `${tipo === 'externa' ? 'Bajar a' : 'Pasar a'} ${lbl(dn)}`), alt: btn(w, `Mantener ${lbl(w)}`) }
}
