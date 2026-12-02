// ============================================================
//  Contrato Claude → app  ·  "ethos-rutina/v1"
// ============================================================
// El documento de una rutina tiene dos partes: la rutina legible para una
// persona y, al final, un bloque JSON con este formato. La app SOLO lee el
// bloque JSON, de forma determinista: nunca interpreta el texto libre.
// Plantilla de ejemplo: docs/contrato-rutina-v1.json
//
// Si el formato cambia, se sube la versión ("ethos-rutina/v2") y este
// archivo sigue aceptando las anteriores.

export const CONTRACT_VERSION = 'ethos-rutina/v1'
const ACCEPTED_VERSIONS = [CONTRACT_VERSION]

export type Technique =
  | 'normal' | 'superserie' | 'biserie' | 'triserie' | 'circuito'
  | 'dropset' | 'rest_pause' | 'myoreps' | 'cluster' | 'parciales' | 'fallo'
  | 'tempo' | 'amrap' | 'tiempo' | 'isometrico'

export const TECHNIQUES: Technique[] = [
  'normal', 'superserie', 'biserie', 'triserie', 'circuito',
  'dropset', 'rest_pause', 'myoreps', 'cluster', 'parciales', 'fallo',
  'tempo', 'amrap', 'tiempo', 'isometrico',
]

/** Nombre, color y explicación corta de cada técnica (para el cliente). */
export const TECHNIQUE_INFO: Record<Technique, { label: string; color: string; desc: string }> = {
  normal: { label: 'Normal', color: '#a3a3a3', desc: '' },
  superserie: { label: 'Superserie', color: '#a78bfa', desc: 'Haz una serie de cada ejercicio seguidas, sin descanso. Descansa al terminar cada ronda.' },
  biserie: { label: 'Biserie', color: '#a78bfa', desc: 'Dos ejercicios del mismo músculo encadenados sin descanso entre ellos.' },
  triserie: { label: 'Triserie', color: '#a78bfa', desc: 'Tres ejercicios encadenados sin descanso. Descansa al acabar los tres.' },
  circuito: { label: 'Circuito', color: '#a78bfa', desc: 'Recorre todos los ejercicios seguidos y descansa al terminar la ronda.' },
  dropset: { label: 'Drop set', color: '#f5a623', desc: 'Al acabar la serie, baja el peso sin descansar y sigue hasta completar las caídas indicadas.' },
  rest_pause: { label: 'Rest-pause', color: '#f5a623', desc: 'Llega cerca del fallo, descansa 10-20 s y continúa con el mismo peso. Repite las pausas indicadas.' },
  myoreps: { label: 'Myo-reps', color: '#f5a623', desc: 'Serie de activación y después mini-series cortas con 10-15 s de pausa, mismo peso.' },
  cluster: { label: 'Cluster', color: '#f5a623', desc: 'Divide la serie en bloques de pocas repeticiones con 15-30 s de pausa entre ellos.' },
  parciales: { label: 'Parciales', color: '#f5a623', desc: 'Al no poder completar el recorrido, sigue con repeticiones de rango parcial.' },
  fallo: { label: 'Al fallo', color: '#f87171', desc: 'Repite hasta no poder completar otra repetición con buena técnica.' },
  tempo: { label: 'Tempo', color: '#2dd4bf', desc: 'Controla la velocidad: bajada, pausa abajo, subida y pausa arriba, en segundos.' },
  amrap: { label: 'AMRAP', color: '#f87171', desc: 'Tantas repeticiones como puedas con buena técnica.' },
  tiempo: { label: 'Por tiempo', color: '#2dd4bf', desc: 'Trabaja durante el tiempo indicado en vez de contar repeticiones.' },
  isometrico: { label: 'Isométrico', color: '#2dd4bf', desc: 'Mantén la posición sin moverte el tiempo indicado.' },
}

/** Técnicas que agrupan varios ejercicios encadenados. */
export const GROUP_TECHNIQUES: Technique[] = ['superserie', 'biserie', 'triserie', 'circuito']

export type SetKind = 'normal' | 'approach' | 'amrap' | 'time' | 'iso'

/** "tipo" del JSON (español) → kind interno. */
const KIND_BY_TIPO: Record<string, SetKind> = {
  normal: 'normal',
  aproximacion: 'approach',
  calentamiento: 'approach',
  amrap: 'amrap',
  tiempo: 'time',
  iso: 'iso',
  isometrico: 'iso',
}

export interface SetDetail {
  drops?: { reps: number | null; target_weight: number | null }[]
  myoreps?: { mini_sets: number; reps_per_mini: number; pause_s: number }
  rest_pause?: { pauses: number; pause_s: number }
  cluster?: { blocks: number; reps_per_block: number; pause_s: number }
}

export interface ParsedSet {
  kind: SetKind
  counts_for_progress: boolean
  reps: number | null
  reps_min: number | null
  reps_max: number | null
  target_weight: number | null
  rir: number | null
  rpe: number | null
  tempo: string | null
  rest_s: number | null
  duration_s: number | null
  detail: SetDetail
  notes: string | null
}

export interface ParsedItem {
  raw_name: string
  muscle_group: string | null
  exercise_slug: string | null // "ejercicio_id" opcional: salta el reconocimiento por nombre
  position: number
  technique: Technique
  group_key: string | null // "grupo_superserie" tal como viene (A, B…)
  notes: string | null
  sets: ParsedSet[]
}

export interface ParsedDay {
  name: string
  weekday: number | null // 0 = lunes … 6 = domingo
  notes: string | null
  items: ParsedItem[]
}

export interface ParsedRoutine {
  version: string
  client: string | null
  name: string
  weeks: number | null
  starts_on: string | null
  notes: string | null
  days: ParsedDay[]
}

export interface ParseResult {
  routine: ParsedRoutine | null
  /** Impiden importar. Cada uno dice dónde está el problema. */
  errors: string[]
  /** No impiden importar, pero conviene revisarlos. */
  warnings: string[]
}

const WEEKDAYS: Record<string, number> = {
  lunes: 0, martes: 1, miercoles: 2, jueves: 3, viernes: 4, sabado: 5, domingo: 6,
}

function plain(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
}

/** Número o null. Acepta "70", "72,5" y 70. Marca error si no es número. */
function num(v: unknown, path: string, errors: string[]): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'))
  if (!Number.isFinite(n)) {
    errors.push(`${path}: "${String(v)}" no es un número.`)
    return null
  }
  return n
}

function str(v: unknown): string | null {
  if (v === null || v === undefined) return null
  const s = String(v).trim()
  return s ? s : null
}

/**
 * Localiza el bloque JSON dentro del documento pegado. Acepta el JSON solo,
 * un bloque ```json … ``` o texto con el JSON al final.
 */
export function extractJson(text: string): string | null {
  const t = text.trim()
  if (!t) return null
  const fences = [...t.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)]
  for (let i = fences.length - 1; i >= 0; i--) {
    if (fences[i][1].includes('"contrato"')) return fences[i][1].trim()
  }
  // Sin vallas: el objeto que contiene "contrato", por balance de llaves.
  const key = t.lastIndexOf('"contrato"')
  if (key === -1) return t.startsWith('{') ? t : null
  const start = t.lastIndexOf('{', key)
  if (start === -1) return null
  let depth = 0
  let inStr = false
  let esc = false
  for (let i = start; i < t.length; i++) {
    const c = t[i]
    if (inStr) {
      if (esc) esc = false
      else if (c === '\\') esc = true
      else if (c === '"') inStr = false
    } else if (c === '"') inStr = true
    else if (c === '{') depth++
    else if (c === '}') {
      depth--
      if (depth === 0) return t.slice(start, i + 1)
    }
  }
  return null
}

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Lee el documento pegado y devuelve la rutina validada o los errores. */
export function parseRoutineDoc(text: string): ParseResult {
  const errors: string[] = []
  const warnings: string[] = []
  const fail = (msg: string): ParseResult => ({ routine: null, errors: [msg], warnings })

  const json = extractJson(text)
  if (!json) return fail('No se ha encontrado el bloque JSON de la rutina. Tiene que empezar por { "contrato": "ethos-rutina/v1", … }.')

  let data: unknown
  try {
    data = JSON.parse(json)
  } catch (e) {
    const m = e instanceof Error ? e.message : ''
    return fail(`El bloque JSON está mal formado (falta una coma, una comilla o una llave). Detalle: ${m}`)
  }
  if (!isObj(data)) return fail('El bloque JSON tiene que ser un objeto { … }.')

  const version = str(data.contrato)
  if (!version) return fail('Falta el campo "contrato" (debe ser "ethos-rutina/v1").')
  if (!ACCEPTED_VERSIONS.includes(version)) {
    return fail(`Versión de contrato desconocida: "${version}". Esta app entiende: ${ACCEPTED_VERSIONS.join(', ')}.`)
  }

  const name = str(data.nombre_rutina)
  if (!name) errors.push('Falta "nombre_rutina".')
  if (!Array.isArray(data.dias) || data.dias.length === 0) {
    return { routine: null, errors: [...errors, 'Falta "dias" o está vacío: la rutina necesita al menos un día.'], warnings }
  }

  const days: ParsedDay[] = []
  data.dias.forEach((d: unknown, di: number) => {
    const dp = `Día ${di + 1}`
    if (!isObj(d)) return void errors.push(`${dp}: no es un objeto.`)
    const dayName = str(d.nombre) ?? `Día ${di + 1}`
    const label = `${dp} (${dayName})`

    let weekday: number | null = null
    if (d.dia_semana !== undefined && d.dia_semana !== null && d.dia_semana !== '') {
      if (typeof d.dia_semana === 'number' && d.dia_semana >= 0 && d.dia_semana <= 6) weekday = d.dia_semana
      else if (plain(String(d.dia_semana)) in WEEKDAYS) weekday = WEEKDAYS[plain(String(d.dia_semana))]
      else warnings.push(`${label}: "dia_semana" no reconocido ("${String(d.dia_semana)}"). Usa lunes…domingo.`)
    }

    if (!Array.isArray(d.ejercicios) || d.ejercicios.length === 0) {
      return void errors.push(`${label}: no tiene ejercicios.`)
    }

    const items: ParsedItem[] = []
    d.ejercicios.forEach((x: unknown, xi: number) => {
      const xp = `${label} · ejercicio ${xi + 1}`
      if (!isObj(x)) return void errors.push(`${xp}: no es un objeto.`)
      const rawName = str(x.nombre)
      if (!rawName) return void errors.push(`${xp}: falta "nombre".`)
      const xl = `${label} · ${rawName}`

      let technique: Technique = 'normal'
      const tec = str(x.tecnica)
      if (tec) {
        const t = plain(tec).replace(/[\s-]+/g, '_') as Technique
        if (TECHNIQUES.includes(t)) technique = t
        else errors.push(`${xl}: técnica desconocida "${tec}". Válidas: ${TECHNIQUES.join(', ')}.`)
      }
      const groupKey = str(x.grupo_superserie)
      if (GROUP_TECHNIQUES.includes(technique) && !groupKey) {
        errors.push(`${xl}: es ${technique} pero falta "grupo_superserie" (la misma letra en los ejercicios que van encadenados).`)
      }

      if (!Array.isArray(x.series) || x.series.length === 0) {
        return void errors.push(`${xl}: no tiene series.`)
      }

      const sets: ParsedSet[] = []
      x.series.forEach((s: unknown, si: number) => {
        const sp = `${xl} · serie ${si + 1}`
        if (!isObj(s)) return void errors.push(`${sp}: no es un objeto.`)
        const tipo = plain(str(s.tipo) ?? 'normal')
        const kind = KIND_BY_TIPO[tipo]
        if (!kind) return void errors.push(`${sp}: tipo desconocido "${tipo}". Válidos: ${Object.keys(KIND_BY_TIPO).join(', ')}.`)

        const reps = num(s.reps, `${sp} · reps`, errors)
        const repsMin = num(s.reps_min, `${sp} · reps_min`, errors)
        const repsMax = num(s.reps_max, `${sp} · reps_max`, errors)
        const duration = num(s.duracion, `${sp} · duracion`, errors)

        if ((kind === 'time' || kind === 'iso') && duration === null) {
          errors.push(`${sp}: es de tipo ${tipo} y necesita "duracion" en segundos.`)
        }
        if ((kind === 'normal' || kind === 'approach') && reps === null && repsMin === null && repsMax === null) {
          errors.push(`${sp}: faltan las repeticiones ("reps", o "reps_min" y "reps_max").`)
        }
        if (repsMin !== null && repsMax !== null && repsMin > repsMax) {
          errors.push(`${sp}: reps_min (${repsMin}) es mayor que reps_max (${repsMax}).`)
        }

        const detail: SetDetail = {}
        if (s.drops !== undefined && s.drops !== null) {
          if (!Array.isArray(s.drops)) errors.push(`${sp}: "drops" debe ser una lista.`)
          else {
            detail.drops = s.drops.map((dr: unknown, dri: number) => {
              const o = isObj(dr) ? dr : {}
              return {
                reps: num(o.reps, `${sp} · drop ${dri + 1} · reps`, errors),
                target_weight: num(o.peso_objetivo, `${sp} · drop ${dri + 1} · peso_objetivo`, errors),
              }
            })
          }
        }
        if (isObj(s.myoreps)) {
          detail.myoreps = {
            mini_sets: num(s.myoreps.mini_series, `${sp} · myoreps.mini_series`, errors) ?? 0,
            reps_per_mini: num(s.myoreps.reps_por_mini, `${sp} · myoreps.reps_por_mini`, errors) ?? 0,
            pause_s: num(s.myoreps.pausa, `${sp} · myoreps.pausa`, errors) ?? 15,
          }
          if (detail.myoreps.mini_sets <= 0) errors.push(`${sp}: myoreps necesita "mini_series" mayor que 0.`)
        }
        if (isObj(s.cluster)) {
          detail.cluster = {
            blocks: num(s.cluster.bloques, `${sp} · cluster.bloques`, errors) ?? 0,
            reps_per_block: num(s.cluster.reps_por_bloque, `${sp} · cluster.reps_por_bloque`, errors) ?? 0,
            pause_s: num(s.cluster.pausa, `${sp} · cluster.pausa`, errors) ?? 20,
          }
          if (detail.cluster.blocks <= 0) errors.push(`${sp}: cluster necesita "bloques" mayor que 0.`)
        }
        if (isObj(s.rest_pause)) {
          detail.rest_pause = {
            pauses: num(s.rest_pause.pausas, `${sp} · rest_pause.pausas`, errors) ?? 0,
            pause_s: num(s.rest_pause.pausa, `${sp} · rest_pause.pausa`, errors) ?? 15,
          }
          if (detail.rest_pause.pauses <= 0) errors.push(`${sp}: rest_pause necesita "pausas" mayor que 0.`)
        }

        // Coherencia técnica ↔ sub-estructura: avisa, no bloquea.
        if (technique === 'dropset' && !detail.drops?.length) warnings.push(`${sp}: el ejercicio es dropset pero esta serie no trae "drops".`)
        if (technique === 'myoreps' && !detail.myoreps) warnings.push(`${sp}: el ejercicio es myoreps pero esta serie no trae "myoreps".`)
        if (technique === 'rest_pause' && !detail.rest_pause) warnings.push(`${sp}: el ejercicio es rest_pause pero esta serie no trae "rest_pause".`)
        if (technique === 'cluster' && !detail.cluster) warnings.push(`${sp}: el ejercicio es cluster pero esta serie no trae "cluster".`)
        if (technique === 'tempo' && !str(s.tempo)) warnings.push(`${sp}: el ejercicio es tempo pero esta serie no trae "tempo" (p. ej. "3-1-1-0").`)

        const rir = num(s.rir, `${sp} · rir`, errors)
        const rpe = num(s.rpe, `${sp} · rpe`, errors)
        if (rpe !== null && (rpe < 1 || rpe > 10)) errors.push(`${sp}: el RPE va de 1 a 10 (pone ${rpe}).`)

        sets.push({
          kind,
          counts_for_progress: kind !== 'approach',
          reps,
          reps_min: repsMin,
          reps_max: repsMax,
          target_weight: num(s.peso_objetivo, `${sp} · peso_objetivo`, errors),
          rir,
          rpe,
          tempo: str(s.tempo),
          rest_s: num(s.descanso, `${sp} · descanso`, errors),
          duration_s: duration,
          detail,
          notes: str(s.notas),
        })
      })

      items.push({
        raw_name: rawName,
        muscle_group: str(x.grupo_muscular),
        exercise_slug: str(x.ejercicio_id),
        position: num(x.orden, `${xl} · orden`, errors) ?? xi + 1,
        technique,
        group_key: groupKey,
        notes: str(x.notas),
        sets,
      })
    })

    // Un grupo de superserie con un solo ejercicio es casi seguro un error.
    const groups = new Map<string, number>()
    for (const it of items) if (it.group_key) groups.set(it.group_key, (groups.get(it.group_key) ?? 0) + 1)
    for (const [k, n] of groups) {
      if (n === 1) warnings.push(`${label}: el grupo "${k}" solo tiene un ejercicio; una superserie necesita al menos dos.`)
    }

    items.sort((a, b) => a.position - b.position)
    days.push({ name: dayName, weekday, notes: str(d.notas), items })
  })

  let startsOn = str(data.inicio)
  if (startsOn && !/^\d{4}-\d{2}-\d{2}$/.test(startsOn)) {
    warnings.push(`"inicio" debe tener formato AAAA-MM-DD (pone "${startsOn}"). Se ignora.`)
    startsOn = null
  }

  if (errors.length > 0) return { routine: null, errors, warnings }
  return {
    routine: {
      version,
      client: str(data.cliente),
      name: name as string,
      weeks: num(data.semanas, 'semanas', errors),
      starts_on: startsOn,
      notes: str(data.notas),
      days,
    },
    errors,
    warnings,
  }
}
