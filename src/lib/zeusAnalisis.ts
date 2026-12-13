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
