import type { PerimeterLog, StepLog, WeightLog } from './db'
import type { ZeusExpresion, ZeusPose } from '../components/zeus/Zeus'

// ============================================================
//  Lo que dice Zeus de cada métrica del Seguimiento
// ============================================================

export interface ZeusMsg { text: string; expresion: ZeusExpresion; pose: ZeusPose; tone: 'good' | 'bad' | 'neutral' }

const n1 = (v: number) => (Math.round(Math.abs(v) * 10) / 10).toString().replace('.', ',')
const days = (a: string, b: string) => Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / 86400000)
const todayISO = () => new Date().toISOString().slice(0, 10)

/** Valor de hace ~7 días (el registro más reciente con al menos 5 días de antigüedad respecto al último). */
function weekAgo<T extends { log_date: string }>(list: T[]): T | null {
  if (list.length < 2) return null
  const last = list[list.length - 1]
  for (let i = list.length - 2; i >= 0; i--) if (days(list[i].log_date, last.log_date) >= 5) return list[i]
  return list[list.length - 2]
}

export type Goal = 'lose' | 'gain' | 'keep'
export function goalOf(weights: WeightLog[], target: number | null): Goal {
  if (target == null || !weights.length) return 'lose'
  const first = Number(weights[0].weight)
  if (Math.abs(target - first) < 0.5) return 'keep'
  return target < first ? 'lose' : 'gain'
}

export function weightMsg(weights: WeightLog[], target: number | null): ZeusMsg & { weekDelta: number | null } {
  if (!weights.length) return { text: 'Aún no te has pesado. Mañana, en ayunas y después del baño, y empezamos a medir tu progreso.', expresion: 'serio', pose: 'reposo', tone: 'neutral', weekDelta: null }
  const last = weights[weights.length - 1]
  const since = days(last.log_date, todayISO())
  if (since > 10) return { text: `Hace ${since} días que no te pesas. Sin datos no puedo ayudarte: súbete a la báscula esta semana.`, expresion: 'serio', pose: 'reposo', tone: 'bad', weekDelta: null }
  const prev = weekAgo(weights)
  if (!prev) return { text: 'Primer pesaje registrado. Repite en unos días y te digo cómo vas.', expresion: 'guino', pose: 'reposo', tone: 'neutral', weekDelta: null }
  const d = Number(last.weight) - Number(prev.weight)
  const goal = goalOf(weights, target)
  const toGoal = target != null ? Number(last.weight) - target : null
  const tail = toGoal != null && Math.abs(toGoal) >= 0.3 ? ` Te faltan ${n1(toGoal)} kg para tu objetivo.` : toGoal != null ? ' ¡Estás en tu objetivo!' : ''
  const flat = Math.abs(d) < 0.2
  if (goal === 'keep') {
    if (Math.abs(d) < 0.6) return { text: `Peso estable (${d >= 0 ? '+' : '−'}${n1(d)} kg). Mantener también es ganar: sigue así.`, expresion: 'feliz', pose: 'reposo', tone: 'good', weekDelta: d }
    return { text: `Esta semana te has movido ${d > 0 ? '+' : '−'}${n1(d)} kg. Nada grave: vuelve a tu rutina de comidas y lo recuperas.`, expresion: 'guino', pose: 'reposo', tone: 'neutral', weekDelta: d }
  }
  const good = goal === 'lose' ? d < 0 : d > 0
  if (flat) return { text: `Peso estable esta semana. Paciencia: la constancia es la que mueve la báscula.${tail}`, expresion: 'serio', pose: 'reposo', tone: 'neutral', weekDelta: d }
  if (good) {
    const fast = goal === 'lose' && -d > Number(last.weight) * 0.012
    if (fast) return { text: `Esta semana llevas ${n1(d)} kg menos. ¡Muy bien! Aunque vas rápido: coméntalo con tu entrenador para no perder músculo.`, expresion: 'sorprendido', pose: 'reposo', tone: 'good', weekDelta: d }
    return { text: goal === 'lose' ? `¡Muy bien! Esta semana llevas bajados ${n1(d)} kg. Sigue así.${tail}` : `¡Bien! +${n1(d)} kg esta semana: estás construyendo. Sigue comiendo y entrenando fuerte.${tail}`, expresion: 'feliz', pose: 'flexion', tone: 'good', weekDelta: d }
  }
  return goal === 'lose'
    ? { text: `No pasa nada: el peso es solo una medida más. Céntrate en mejorar en tus entrenos y dale caña, la siguiente irá mejor.`, expresion: 'guino', pose: 'reposo', tone: 'bad', weekDelta: d }
    : { text: `Has bajado ${n1(d)} kg esta semana. Para ganar hay que comer: revisa que llegas a tus cantidades.`, expresion: 'serio', pose: 'reposo', tone: 'bad', weekDelta: d }
}

export function stepsMsg(steps: StepLog[]): ZeusMsg {
  if (!steps.length) return { text: 'Apunta tu media de pasos de la semana (te la da el móvil o el reloj). Moverse también cuenta.', expresion: 'serio', pose: 'reposo', tone: 'neutral' }
  const v = Number(steps[steps.length - 1].steps)
  const prev = steps.length > 1 ? Number(steps[steps.length - 2].steps) : null
  const trend = prev != null ? (v > prev * 1.05 ? ' Y has subido respecto a la anterior.' : v < prev * 0.95 ? ' Aunque has bajado respecto a la anterior.' : '') : ''
  if (v < 5000) return { text: `${v.toLocaleString('es-ES')} pasos al día es poco. Toca subir el ritmo: escaleras, paseos después de comer… muévete más.${trend}`, expresion: 'serio', pose: 'reposo', tone: 'bad' }
  if (v < 8000) return { text: `Vas bien con ${v.toLocaleString('es-ES')} pasos, pero puedes más: intenta llegar a 8.000 al día.${trend}`, expresion: 'guino', pose: 'reposo', tone: 'neutral' }
  if (v < 10000) return { text: `¡Buen ritmo! ${v.toLocaleString('es-ES')} pasos al día. A por los 10.000.${trend}`, expresion: 'feliz', pose: 'reposo', tone: 'good' }
  return { text: `¡${v.toLocaleString('es-ES')} pasos al día! Ni Hermes se mueve tanto. Sigue así.${trend}`, expresion: 'motivado', pose: 'rayo', tone: 'good' }
}

export function perimMsg(perims: PerimeterLog[], goal: Goal): ZeusMsg {
  if (!perims.length) return { text: 'Mide tus perímetros una vez al mes: a veces la báscula no se mueve pero la cinta sí.', expresion: 'guino', pose: 'reposo', tone: 'neutral' }
  if (perims.length < 2) return { text: 'Primeras medidas guardadas. En unas semanas comparamos.', expresion: 'feliz', pose: 'reposo', tone: 'neutral' }
  const a = perims[perims.length - 2], b = perims[perims.length - 1]
  const cin = a.cintura != null && b.cintura != null ? Number(b.cintura) - Number(a.cintura) : null
  if (cin == null) return { text: 'Apunta también la cintura: es la medida que mejor dice cómo vas.', expresion: 'guino', pose: 'reposo', tone: 'neutral' }
  if (goal !== 'gain') {
    if (cin <= -0.5) return { text: `Tu cintura baja ${n1(cin)} cm: eso es grasa que se va. ¡Muy bien!`, expresion: 'feliz', pose: 'flexion', tone: 'good' }
    if (cin >= 0.5) return { text: `La cintura sube ${n1(cin)} cm. Revisa comidas y descanso; la próxima medición irá mejor.`, expresion: 'serio', pose: 'reposo', tone: 'bad' }
    return { text: 'Cintura estable. Sigue con el plan: los cambios llegan.', expresion: 'serio', pose: 'reposo', tone: 'neutral' }
  }
  const brazo = a.brazo != null && b.brazo != null ? Number(b.brazo) - Number(a.brazo) : null
  if (brazo != null && brazo >= 0.3) return { text: `+${n1(brazo)} cm de brazo. Eso es músculo, no casualidad.`, expresion: 'motivado', pose: 'flexion', tone: 'good' }
  return { text: cin <= 0.5 ? 'Ganando sin acumular cintura: así se hace.' : `La cintura sube ${n1(cin)} cm: vigila no pasarte con el volumen.`, expresion: cin <= 0.5 ? 'feliz' : 'serio', pose: 'reposo', tone: cin <= 0.5 ? 'good' : 'neutral' }
}

export function fatMsg(series: { value: number }[]): ZeusMsg {
  if (series.length < 1) return { text: 'Para estimar tu composición necesito tu altura, tu peso y tus perímetros (cuello, cintura y cadera).', expresion: 'guino', pose: 'reposo', tone: 'neutral' }
  if (series.length < 2) return { text: `Grasa estimada: ${n1(series[0].value)} %. Con la próxima medición veremos la tendencia.`, expresion: 'serio', pose: 'reposo', tone: 'neutral' }
  const d = series[series.length - 1].value - series[0].value
  if (d <= -0.5) return { text: `Has bajado ${n1(d)} puntos de grasa desde el inicio. ¡Eso es recomposición de verdad!`, expresion: 'feliz', pose: 'flexion', tone: 'good' }
  if (d >= 0.5) return { text: `La grasa estimada sube ${n1(d)} puntos. Es una estimación, pero conviene revisar el plan con tu entrenador.`, expresion: 'serio', pose: 'reposo', tone: 'bad' }
  return { text: 'Composición estable. Si entrenas fuerte, estás cambiando grasa por músculo.', expresion: 'guino', pose: 'reposo', tone: 'neutral' }
}

export function photosMsg(count: number, lastISO: string | null): ZeusMsg {
  if (!count) return { text: 'Hazte tus primeras fotos de progreso: frente, perfil y espalda. Dentro de unos meses me lo agradecerás.', expresion: 'guino', pose: 'reposo', tone: 'neutral' }
  const d = lastISO ? days(lastISO, todayISO()) : 0
  if (d > 30) return { text: `Tu última foto es de hace ${d} días. Toca una nueva para comparar.`, expresion: 'serio', pose: 'reposo', tone: 'bad' }
  return { text: `${count} ${count === 1 ? 'foto' : 'fotos'} de progreso. Toca dos para ver tu antes y después.`, expresion: 'feliz', pose: 'reposo', tone: 'good' }
}

// ---------- Perímetros: cualquier zona ----------
const REDUCE = new Set(['cintura', 'cadera', 'cuello'])
const LABELS: Record<string, string> = { cuello: 'cuello', pecho: 'pecho', cintura: 'cintura', cadera: 'cadera', brazo: 'brazo derecho', brazo_izq: 'brazo izquierdo', pierna: 'pierna derecha', pierna_izq: 'pierna izquierda' }

export function perimFieldMsg(perims: PerimeterLog[], field: string, goal: Goal): ZeusMsg {
  const name = LABELS[field] ?? field
  const vals = perims.map((p) => (p as unknown as Record<string, number | null>)[field]).filter((v): v is number => v != null).map(Number)
  if (!vals.length) return { text: `Aún no tienes ninguna medida de ${name}. Apúntala en tu próxima medición.`, expresion: 'guino', pose: 'reposo', tone: 'neutral' }
  const last = vals[vals.length - 1]
  if (vals.length < 2) return { text: `Primera medida de ${name}: ${n1(last)} cm. En la próxima vemos hacia dónde va.`, expresion: 'feliz', pose: 'reposo', tone: 'neutral' }
  const d = last - vals[vals.length - 2]
  const tot = last - vals[0]
  const since = ` (${tot > 0 ? '+' : tot < 0 ? '−' : ''}${n1(tot)} cm desde el inicio)`
  // Simetría entre lados.
  let sym = ''
  const pair = field.startsWith('brazo') ? ['brazo', 'brazo_izq'] : field.startsWith('pierna') ? ['pierna', 'pierna_izq'] : null
  if (pair) {
    const lp = perims[perims.length - 1] as unknown as Record<string, number | null>
    if (lp[pair[0]] != null && lp[pair[1]] != null) {
      const gap = Math.abs(Number(lp[pair[0]]) - Number(lp[pair[1]]))
      if (gap >= 1.5) sym = ` Ojo: hay ${n1(gap)} cm de diferencia entre lado derecho e izquierdo; coméntalo con tu entrenador.`
    }
  }
  const sign = (v: number) => `${v > 0 ? '+' : '−'}${n1(v)}`
  if (REDUCE.has(field)) {
    if (goal !== 'gain') {
      if (d <= -0.5) return { text: `Tu ${name} baja ${n1(d)} cm desde la última medida${since}. Eso es grasa que se va. ¡Muy bien!`, expresion: 'feliz', pose: 'flexion', tone: 'good' }
      if (d >= 0.5) return { text: `${name.charAt(0).toUpperCase() + name.slice(1)} ${sign(d)} cm${since}. Revisa comidas y descanso; la próxima irá mejor.`, expresion: 'serio', pose: 'reposo', tone: 'bad' }
      return { text: `${name.charAt(0).toUpperCase() + name.slice(1)} estable${since}. Sigue con el plan: los cambios llegan.`, expresion: 'serio', pose: 'reposo', tone: 'neutral' }
    }
    if (d <= 0.5) return { text: `Ganando peso sin acumular en ${name}${since}: así se hace un buen volumen.`, expresion: 'feliz', pose: 'reposo', tone: 'good' }
    return { text: `${name.charAt(0).toUpperCase() + name.slice(1)} ${sign(d)} cm${since}. Vigila no pasarte con las calorías.`, expresion: 'serio', pose: 'reposo', tone: 'neutral' }
  }
  if (goal === 'gain') {
    if (d >= 0.3) return { text: `${sign(d)} cm de ${name}${since}. Eso es músculo, no casualidad.${sym}`, expresion: 'motivado', pose: 'flexion', tone: 'good' }
    if (d <= -0.3) return { text: `El ${name} baja ${n1(d)} cm${since}. Para crecer: come suficiente y entrena fuerte.${sym}`, expresion: 'serio', pose: 'reposo', tone: 'bad' }
    return { text: `${name.charAt(0).toUpperCase() + name.slice(1)} estable${since}. Aprieta en los entrenos para que suba.${sym}`, expresion: 'guino', pose: 'reposo', tone: 'neutral' }
  }
  if (d >= -0.5) return { text: `Tu ${name} se mantiene mientras pierdes grasa${since}: estás conservando músculo. Perfecto.${sym}`, expresion: 'feliz', pose: 'flexion', tone: 'good' }
  return { text: `El ${name} baja ${n1(d)} cm${since}. Es normal al perder grasa; lo importante es que tu fuerza no baje.${sym}`, expresion: 'guino', pose: 'reposo', tone: 'neutral' }
}

// ---------- Composición: varios análisis ----------
export type CompKey = 'fatPct' | 'fatKg' | 'muscleKg' | 'imc' | 'whtr'
export const COMP_KEYS: { key: CompKey; label: string; unit: string }[] = [
  { key: 'fatPct', label: 'Grasa %', unit: '%' },
  { key: 'fatKg', label: 'Grasa kg', unit: 'kg' },
  { key: 'muscleKg', label: 'Músculo kg', unit: 'kg' },
  { key: 'imc', label: 'IMC', unit: '' },
  { key: 'whtr', label: 'Cintura/altura', unit: '' },
]

export function compMsg(key: CompKey, s: { value: number }[], goal: Goal): ZeusMsg {
  if (!s.length) {
    if (key === 'imc') return { text: 'Para el IMC necesito tu altura (Ajustes → Mi perfil) y tu peso.', expresion: 'guino', pose: 'reposo', tone: 'neutral' }
    if (key === 'whtr') return { text: 'Para este índice necesito tu altura y tu cintura.', expresion: 'guino', pose: 'reposo', tone: 'neutral' }
    return fatMsg([])
  }
  const last = s[s.length - 1].value
  const tot = s.length > 1 ? last - s[0].value : 0
  if (key === 'fatPct') return fatMsg(s)
  if (key === 'fatKg') {
    if (s.length < 2) return { text: `Llevas unos ${n1(last)} kg de grasa (estimados). Con la próxima medición veremos cuánto quitamos.`, expresion: 'serio', pose: 'reposo', tone: 'neutral' }
    if (tot <= -0.5) return { text: `Has perdido unos ${n1(tot)} kg de grasa desde el inicio. Eso no es agua: es grasa de verdad.`, expresion: 'feliz', pose: 'flexion', tone: 'good' }
    if (tot >= 0.5) return { text: `La grasa estimada sube ${n1(tot)} kg. ${goal === 'gain' ? 'En volumen es normal subir algo; que no se dispare.' : 'Revisa el plan con tu entrenador.'}`, expresion: goal === 'gain' ? 'guino' : 'serio', pose: 'reposo', tone: goal === 'gain' ? 'neutral' : 'bad' }
    return { text: 'Grasa estable en kilos. Si el peso baja, es que estás perdiendo otra cosa: que no sea músculo.', expresion: 'guino', pose: 'reposo', tone: 'neutral' }
  }
  if (key === 'muscleKg') {
    if (s.length < 2) return { text: `Masa muscular estimada: ${n1(last)} kg. El objetivo: que no baje nunca.`, expresion: 'motivado', pose: 'flexion', tone: 'neutral' }
    if (tot >= 0.5) return { text: `+${n1(tot)} kg de músculo estimado desde el inicio. Así se construye un cuerpo de dios.`, expresion: 'motivado', pose: 'flexion', tone: 'good' }
    if (tot >= -0.7) return { text: goal === 'lose' ? 'Mantienes el músculo mientras pierdes grasa. Eso es lo más difícil y lo estás haciendo.' : 'Músculo estable. Sube cargas poco a poco para que crezca.', expresion: 'feliz', pose: 'reposo', tone: 'good' }
    return { text: `El músculo estimado baja ${n1(tot)} kg. Prioriza proteína y fuerza en los entrenos.`, expresion: 'serio', pose: 'reposo', tone: 'bad' }
  }
  if (key === 'imc') {
    const cat = last < 18.5 ? 'bajo peso' : last < 25 ? 'rango saludable' : last < 30 ? 'sobrepeso' : 'obesidad'
    return { text: `IMC ${n1(last)}: ${cat}${s.length > 1 ? ` (${tot > 0 ? '+' : tot < 0 ? '−' : ''}${n1(tot)} desde el inicio)` : ''}. Recuerda: el IMC no distingue músculo de grasa, mira también tu cintura.`, expresion: last < 25 && last >= 18.5 ? 'feliz' : 'guino', pose: 'reposo', tone: last < 25 && last >= 18.5 ? 'good' : 'neutral' }
  }
  // cintura / altura
  const v = last
  if (v < 0.5) return { text: `Índice cintura/altura ${v.toFixed(2).replace('.', ',')}: por debajo de 0,5, zona saludable. Es de los mejores indicadores de salud.`, expresion: 'feliz', pose: 'flexion', tone: 'good' }
  if (v < 0.6) return { text: `Índice cintura/altura ${v.toFixed(2).replace('.', ',')}: algo por encima de 0,5. Bajar cintura es la prioridad para tu salud.`, expresion: 'serio', pose: 'reposo', tone: 'neutral' }
  return { text: `Índice cintura/altura ${v.toFixed(2).replace('.', ',')}: alto. Cada centímetro de cintura que bajes cuenta, y mucho.`, expresion: 'serio', pose: 'reposo', tone: 'bad' }
}
