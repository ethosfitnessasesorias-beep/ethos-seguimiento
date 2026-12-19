// Función de servidor (Vercel) que envía las notificaciones que "tocan ahora"
// por notificación push (clientes) y por correo (avisos al entrenador).
//
// La llaman:
//  - un cron externo (cron-job.org) cada ~15 min con la cabecera del CRON_SECRET,
//  - o la propia app (sesión del entrenador) al pulsar "Enviar ahora".
//
// Variables de entorno (Vercel → Settings → Environment Variables):
//  SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY, RESEND_FROM,
//  VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, CRON_SECRET
import { createClient } from '@supabase/supabase-js'
import webpush from 'web-push'

// Variables de entorno del servidor (Vercel). Se declara aquí para no depender
// de @types/node en la compilación de las funciones.
declare const process: { env: Record<string, string | undefined> }

// Permite que Vercel deje correr la función hasta 60s (aunque nosotros cortamos
// antes, en ~25s, para responder al cron antes de que él la dé por caída).
export const config = { maxDuration: 60 }

const TZ = 'Europe/Madrid'

// Limita cualquier promesa (envío de red) a un máximo de tiempo, para que un
// solo envío colgado no bloquee toda la función y provoque un timeout del cron.
function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout ${label}`)), ms)
    p.then(
      (v) => { clearTimeout(t); resolve(v) },
      (e) => { clearTimeout(t); reject(e) },
    )
  })
}

function madridNow(): { date: string; hhmm: string; weekday: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date())
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  const date = `${g('year')}-${g('month')}-${g('day')}`
  let hh = g('hour')
  if (hh === '24') hh = '00'
  const hhmm = `${hh}:${g('minute')}`
  const [y, m, d] = date.split('-').map(Number)
  const weekday = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7
  return { date, hhmm, weekday }
}
// Suma (o resta) días a una fecha ISO, sin depender de la zona horaria.
function isoAddDays(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + n))
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`
}

function weeksBetween(a: string, b: string): number {
  const [ay, am, ad] = a.split('-').map(Number)
  const [by, bm, bd] = b.split('-').map(Number)
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / (7 * 86400000))
}
function personalize(body: string, name: string | null): string {
  return body.replace(/\{nombre\}/gi, name?.split(' ')[0] || 'crack')
}
// ¿Ya ha llegado la hora de envío? (send_time null = sin restricción)
function timeReached(sendTime: string | null, nowHHMM: string): boolean {
  return !sendTime || nowHHMM >= sendTime
}

const EMAIL_ENABLED = !!process.env.RESEND_API_KEY // solo para los avisos al entrenador
const PUSH_ENABLED = !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY)
if (PUSH_ENABLED) {
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || 'mailto:no-reply@ethosfitnessasesorias.es',
    process.env.VAPID_PUBLIC_KEY as string,
    process.env.VAPID_PRIVATE_KEY as string,
  )
}

async function sendEmail(to: string, subject: string, text: string) {
  const from = process.env.RESEND_FROM || 'ETHOS GYM <onboarding@resend.dev>'
  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(), 5000)
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to, subject, text }),
      signal: ac.signal,
    })
    if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`)
  } finally {
    clearTimeout(timer)
  }
}

// Comparación en tiempo constante (no revela el secreto por tiempos de respuesta).
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}

interface Req { headers: Record<string, string | undefined> }
interface Res { status: (n: number) => Res; json: (b: unknown) => void }

export default async function handler(req: Req, res: Res) {
  const supabase = createClient(process.env.SUPABASE_URL as string, process.env.SUPABASE_SERVICE_ROLE_KEY as string, {
    auth: { persistSession: false },
  })

  // Autorización: cron (CRON_SECRET) o un entrenador con sesión válida.
  const auth = req.headers['authorization']
  let authorized = false
  const secret = process.env.CRON_SECRET
  if (secret && auth && safeEqual(auth, `Bearer ${secret}`)) authorized = true
  else if (auth?.startsWith('Bearer ')) {
    const token = auth.slice(7)
    const { data } = await supabase.auth.getUser(token)
    if (data.user) {
      const { data: prof } = await supabase.from('profiles').select('role').eq('id', data.user.id).maybeSingle()
      if (prof?.role === 'trainer') authorized = true
    }
  }
  // Cerrado por defecto: sin secreto de cron ni sesión de entrenador, no se envía nada.
  if (!authorized) return res.status(401).json({ error: 'no autorizado' })

  const { date: today, hhmm, weekday } = madridNow()
  let emails = 0 // solo avisos al entrenador
  let pushes = 0
  const errors: string[] = []

  // Presupuesto de tiempo. El cron corta a los 30s y el arranque en frío de
  // Vercel (que no podemos medir aquí) ya se come varios segundos, así que
  // cortamos pronto. Lo que no dé tiempo se hace en la siguiente pasada.
  const startedAt = Date.now()
  const withinBudget = () => Date.now() - startedAt < 17000

  // Caché de email/nombre por cliente, para no repetir consultas en cada envío.
  const infoCache = new Map<string, { email: string | null; name: string | null }>()
  const clientInfo = async (clientId: string) => {
    const cached = infoCache.get(clientId)
    if (cached) return cached
    const { data } = await supabase.from('profiles').select('email, full_name').eq('id', clientId).maybeSingle()
    const info = { email: data?.email ?? null, name: data?.full_name ?? null }
    infoCache.set(clientId, info)
    return info
  }

  const subsCache = new Map<string, { id: string; subscription: unknown }[]>()
  const sendPush = async (clientId: string, title: string, body: string): Promise<number> => {
    if (!PUSH_ENABLED) return 0
    let subs = subsCache.get(clientId)
    if (!subs) {
      const { data } = await supabase.from('push_subscriptions').select('id, subscription').eq('client_id', clientId)
      subs = (data ?? []) as { id: string; subscription: unknown }[]
      subsCache.set(clientId, subs)
    }
    let n = 0
    for (const s of subs) {
      try {
        await withTimeout(
          webpush.sendNotification(s.subscription as webpush.PushSubscription, JSON.stringify({ title, body })),
          5000,
          'push',
        )
        pushes++
        n++
      } catch (e: unknown) {
        const code = (e as { statusCode?: number }).statusCode
        if (code === 404 || code === 410) await supabase.from('push_subscriptions').delete().eq('id', s.id)
        else errors.push(`push ${clientId}: ${e instanceof Error ? e.message : e}`)
      }
    }
    return n
  }

  // Avisos al cliente: SOLO notificación push (ya no se envían correos). El
  // mensaje queda además en su bandeja dentro de la app. Si el cliente no tiene
  // las notificaciones activadas no hay nada que reintentar: se da por hecho.
  const deliver = async (clientId: string, body: string): Promise<boolean> => {
    const { name } = await clientInfo(clientId)
    const text = personalize(body, name)
    try {
      const n = await sendPush(clientId, 'ETHOS GYM', text)
      return n > 0 || (subsCache.get(clientId)?.length ?? 0) === 0
    } catch (e) {
      errors.push(`push ${clientId}: ${e instanceof Error ? e.message : e}`)
      return false
    }
  }
  // Avisos al entrenador: por correo (el entrenador lo prefiere así). Los clientes, solo push.
  const notifyTrainer = async (email: string | null, title: string, text: string): Promise<boolean> => {
    if (!EMAIL_ENABLED || !email) return false
    await sendEmail(email, title, text)
    emails++
    return true
  }

  // 1) Mensajes puntuales: vencidos y no enviados, respetando su hora.
  const { data: oneOffs } = await supabase
    .from('messages')
    .select('id, client_id, body, send_date, send_time')
    .lte('send_date', today)
    .is('notified_at', null)
    .order('send_date', { ascending: true })
    .limit(40)
  // Fecha a partir de la cual un mensaje se da por perdido (email inválido, el
  // cliente sin push…). Si no, se reintentaría en CADA pasada para siempre y
  // acabaría consumiendo todo el tiempo disponible.
  const giveUpBefore = isoAddDays(today, -5)
  for (const m of oneOffs ?? []) {
    if (!withinBudget()) break
    // Si es de un día anterior, se envía ya. Si es de hoy, espera a su hora.
    if (m.send_date === today && !timeReached(m.send_time, hhmm)) continue
    const ok = await deliver(m.client_id, m.body)
    if (ok) {
      await supabase.from('messages').update({ notified_at: new Date().toISOString() }).eq('id', m.id)
    } else if (m.send_date < giveUpBefore) {
      // Se marca como enviado para no bloquear las siguientes pasadas.
      await supabase.from('messages').update({ notified_at: new Date().toISOString() }).eq('id', m.id)
      errors.push(`msg ${m.id}: no se pudo entregar en 5 días, se descarta`)
    }
  }

  // 2) Mensajes recurrentes que tocan hoy, respetando su hora.
  const { data: schedules } = await supabase
    .from('message_schedules')
    .select('id, client_id, body, weekday, interval_weeks, start_date, end_date, send_time')
  // Todo lo ya enviado hoy, en UNA consulta (antes era una por programación).
  const { data: sentRows } = await supabase.from('schedule_sends').select('schedule_id').eq('send_date', today)
  const sentToday = new Set((sentRows ?? []).map((r) => r.schedule_id as string))
  for (const s of schedules ?? []) {
    if (!withinBudget()) break
    try {
      if (s.end_date && today > s.end_date) continue
      if (today < s.start_date) continue
      if (weekday !== s.weekday) continue
      if (!timeReached(s.send_time, hhmm)) continue
      const w = weeksBetween(s.start_date, today)
      if (w < 0 || w % Math.max(1, s.interval_weeks) !== 0) continue
      if (sentToday.has(s.id)) continue
      const ok = await deliver(s.client_id, s.body)
      if (ok) await supabase.from('schedule_sends').insert({ schedule_id: s.id, send_date: today })
    } catch (e) {
      errors.push(`sched ${s.id}: ${e instanceof Error ? e.message : e}`)
    }
  }

  // 3) Recordatorio CON ANTELACIÓN (el día antes) de tareas importantes:
  //    formularios, registros de métricas y envíos al coach. NO avisa de entrenos.
  const TYPE_LABEL: Record<string, string> = {
    reporte: 'rellenar tu reporte',
    cambio: 'rellenar el cambio de planificación',
    encuesta: 'rellenar la encuesta de satisfacción',
    nutricion: 'rellenar tu registro nutricional',
    peso: 'registrar tu peso',
    perimetros: 'registrar tus perímetros',
    pasos: 'registrar tu media de pasos',
    fotos: 'subir tus fotos de progreso',
    video: 'enviar tus vídeos al coach',
    comida: 'enviar la foto de tu comida',
    llamada: 'tu llamada con el coach',
    revision: 'tu revisión / entreno personal',
  }
  const REMIND_TYPES = Object.keys(TYPE_LABEL)
  // Mañana en horario de Madrid.
  const [ty, tm, td] = today.split('-').map(Number)
  const tmr = new Date(Date.UTC(ty, tm - 1, td + 1))
  const tomorrow = `${tmr.getUTCFullYear()}-${String(tmr.getUTCMonth() + 1).padStart(2, '0')}-${String(tmr.getUTCDate()).padStart(2, '0')}`
  let reminders = 0
  // Se envía el día antes, a partir de las 10:00 (para no molestar de madrugada).
  if (hhmm >= '10:00') {
    const { data: tomEvents } = await supabase
      .from('events')
      .select('id, client_id, type, title, completed, reminded_at')
      .eq('event_date', tomorrow)
      .is('reminded_at', null)
      .eq('completed', false)
      .in('type', REMIND_TYPES)
    for (const ev of tomEvents ?? []) {
      if (!withinBudget()) break
      try {
        const what = ev.title || TYPE_LABEL[ev.type] || 'una tarea'
        const body = `📋 Recordatorio: mañana toca ${what}. ¡No lo olvides, {nombre}!`
        const ok = await deliver(ev.client_id, body)
        if (ok) {
          await supabase.from('events').update({ reminded_at: new Date().toISOString() }).eq('id', ev.id)
          reminders++
        }
      } catch (e) {
        errors.push(`event ${ev.id}: ${e instanceof Error ? e.message : e}`)
      }
    }
  }

  // 4) Notas privadas de agenda del entrenador que tocan hoy → correo al entrenador.
  let agenda = 0
  if (EMAIL_ENABLED) {
    const { data: rems } = await supabase
      .from('agenda_reminders')
      .select('id, trainer_id, client_id, remind_date, body')
      .lte('remind_date', today)
      .is('notified_at', null)
    // Emails de entrenadores y nombres de clientes implicados, en UNA consulta.
    const ids = Array.from(
      new Set([...(rems ?? []).map((r) => r.trainer_id as string), ...(rems ?? []).map((r) => r.client_id as string | null).filter(Boolean) as string[]]),
    )
    interface Person { id: string; email: string | null; full_name: string | null }
    let people: Person[] = []
    if (ids.length) {
      const { data } = await supabase.from('profiles').select('id, email, full_name').in('id', ids)
      people = (data ?? []) as Person[]
    }
    const byId = new Map<string, Person>(people.map((x) => [x.id, x]))
    for (const r of rems ?? []) {
      if (!withinBudget()) break
      try {
        const t = byId.get(r.trainer_id as string)
        if (!t) continue
        const clientName = r.client_id && byId.get(r.client_id as string)?.full_name
          ? ` · ${byId.get(r.client_id as string)!.full_name}`
          : ''
        if (!(await notifyTrainer(t.email, `ETHOS · Recordatorio de agenda${clientName}`, `Recordatorio para hoy${clientName}:\n\n${r.body}`))) continue
        await supabase.from('agenda_reminders').update({ notified_at: new Date().toISOString() }).eq('id', r.id)
        agenda++
      } catch (e) {
        errors.push(`agenda ${r.id}: ${e instanceof Error ? e.message : e}`)
      }
    }
  }

  // 5) Cumpleaños, temporalidades (textos por hito), reseñas a los 2 meses y
  //    aviso de analítica al entrenador cada 6 meses. Se envían una vez, por la mañana.
  let greetings = 0
  const monthsBetween = (a: string, b: string): number => {
    const [ay, am, ad] = a.split('-').map(Number)
    const [by, bm, bd] = b.split('-').map(Number)
    let m = (by - ay) * 12 + (bm - am)
    if (bd < ad) m -= 1
    return Math.max(0, m)
  }
  const greet = async (clientId: string, body: string, patch: Record<string, unknown>) => {
    const ok = await deliver(clientId, body)
    if (ok) {
      // También aparece en la campana de notificaciones del cliente.
      await supabase.from('messages').insert({ client_id: clientId, body, send_date: today, notified_at: new Date().toISOString() })
      await supabase.from('profiles').update(patch).eq('id', clientId)
      greetings++
    }
  }
  // Textos del entrenador para cada hito de permanencia (meses exactos).
  const ANNIV_TEXTS: Record<number, string> = {
    3: '{nombre} hoy hace 3 meses desde que te pusiste en mis manos. Quería darte las gracias por depositar tu confianza en mí estos 3 meses y que pienses en lo que llevamos y en lo que nos queda por conseguir, que no es poco, ¡Vamos a tope!',
    6: '{nombre} hoy hace medio año desde que nos hallamos juntos en el camino, 6 meses codo con codo, parece mentira... Nada, simplemente quería darte las gracias una vez más por depositar tu confianza en mí y toca seguir remando los dos hacia un mismo destino. ¡A seguir! Te espera un regalito <3',
    9: '{nombre} hoy hace 9 meses desde que surcamos juntos esta odisea, 3/4 de año mano a mano, parece mentira... Queda nada para el año, a ver si lo conseguimos. Volver a darte las gracias una vez más por depositar tu confianza en mí y toca seguir más fuerte que nunca.',
    12: '{nombre} madre mía quién lo iba a decir, hoy hace 1 año que nos embarcamos juntos en esta aventura, 365 días, parece mentira, lo que hemos conseguido es algo digno de admirar, que orgulloso estoy de lo que hemos construido. Por último me gustaría volver a agradecerte la confianza que depositas en mí, de corazón, gracias. Por eso te tengo preparada una sorpresa, un premio por tu fidelidad.',
    18: '{nombre} otros 6 meses más juntos... Exactamente hoy hace 1 año y 6 meses desde que te pusiste en mis manos. Quería darte las gracias por seguir confiando en mí. Te espera un regalito <3',
    24: '{nombre} que absoluta barbaridad, ya hace 2 años que nos embarcamos juntos en esta aventura, 730 días, parece mentira, lo que hemos conseguido es algo digno de admirar, que orgulloso estoy de lo que hemos construido. Por último me gustaría volver a agradecerte la confianza que depositas en mí, de corazón, gracias. ¡Por lo que llevamos y por lo que queda por venir!. Te espera un regalito <3.',
    30: '{nombre} dos años y medio ya caminando juntos... 30 meses, se dice pronto. Quería darte las gracias una vez más por seguir confiando en mí después de todo este tiempo, pocas cosas me hacen tanta ilusión. ¡A seguir sumando! Te espera un regalito <3',
    36: '{nombre} 3 AÑOS. Tres años enteros construyendo esto juntos, 1095 días, es una absoluta locura y un orgullo enorme. Gracias de corazón por confiar en mí un año más; lo que hemos conseguido juntos no lo consigue cualquiera. ¡Por muchos más! Te espera un regalito <3',
  }
  const REVIEW_TEXT =
    '{nombre} ya llevamos 2 meses trabajando juntos 💪 Quería pedirte un pequeño favor: si estás contento con cómo va todo, nos ayudaría muchísimo que nos dejaras una reseñita en Trustpilot: https://www.trustpilot.com/review/ethosfitness.es y en Google Maps: https://g.page/r/CcAVSxAhkVsUEBM/review — Esto nos ayuda enormemente a seguir creciendo y poder ayudar a más personas. ¡Mil gracias de corazón!'
  const REVIEW_REMINDER =
    '{nombre} ¿me harías un favorcito? Si todavía no has podido dejarnos tu reseña, me ayudarías muchísimo: Trustpilot: https://www.trustpilot.com/review/ethosfitness.es y Google Maps: https://g.page/r/CcAVSxAhkVsUEBM/review — Solo te llevará un minuto y nos ayuda a seguir creciendo y ayudar a más personas. ¡Mil gracias de corazón!'
  if (hhmm >= '10:00') {
    const curYear = Number(today.slice(0, 4))
    const todayMD = today.slice(5)
    const dim = new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0).getDate()
    const todayDay = Number(today.slice(8, 10))
    const { data: clients } = await supabase
      .from('profiles')
      .select('id, full_name, trainer_id, birth_date, start_date, last_birthday, last_anniversary, last_analitica, review_asked, status')
      .eq('role', 'client')
    // Emails de los entrenadores (para el aviso de analítica).
    const { data: trainerRows } = await supabase.from('profiles').select('id, email').eq('role', 'trainer')
    const trainerEmail = new Map<string, string | null>(
      ((trainerRows ?? []) as { id: string; email: string | null }[]).map((t) => [t.id, t.email ?? null]),
    )
    // Clientes con la reseña YA confirmada (check «resena_hecha» del checklist de
    // Seguimiento): a estos no se les vuelve a recordar.
    const { data: segRows } = await supabase.from('client_checklists').select('client_id, done').eq('kind', 'seguimiento')
    const reviewDone = new Set(
      (segRows ?? [])
        .filter((r) => Array.isArray(r.done) && (r.done as string[]).includes('resena_hecha'))
        .map((r) => r.client_id as string),
    )
    for (const c of clients ?? []) {
      if (!withinBudget()) break
      if ((c.status ?? 'active') !== 'active') continue
      try {
        // Cumpleaños
        if (c.birth_date && c.birth_date.slice(5) === todayMD && c.last_birthday !== curYear) {
          const months = c.start_date ? monthsBetween(c.start_date, today) : 0
          const extra = months >= 1 ? ` Ya llevamos ${months} ${months === 1 ? 'mes' : 'meses'} trabajando juntos.` : ''
          await greet(c.id, `🎂 ¡Feliz cumpleaños, {nombre}!${extra} Gracias por confiar en ETHOS. ¡Que tengas un gran día! 🎉`, { last_birthday: curYear })
        }
        if (c.start_date) {
          const months = monthsBetween(c.start_date, today)
          const startDay = Number(c.start_date.slice(8, 10))
          const dayMatches = todayDay === Math.min(startDay, dim)
          // Temporalidades: solo en los hitos con texto definido (3, 6, 9, 12, 18, 24, 30, 36 meses).
          const anniv = ANNIV_TEXTS[months]
          if (anniv && dayMatches && c.last_anniversary !== today) {
            await greet(c.id, anniv, { last_anniversary: today })
          }
          // Petición de reseñas a los 2 meses exactos (una sola vez).
          if (months === 2 && dayMatches && !c.review_asked) {
            await greet(c.id, REVIEW_TEXT, { review_asked: today })
          }
          // Recordatorio de reseña a los 3, 6 y 12 meses si aún no consta como hecha.
          if ((months === 3 || months === 6 || months === 12) && dayMatches && !reviewDone.has(c.id) && c.review_asked !== today) {
            await greet(c.id, REVIEW_REMINDER, { review_asked: today })
          }
          // Analítica: email automático AL ENTRENADOR cada 6 meses de permanencia.
          if (months > 0 && months % 6 === 0 && dayMatches && c.last_analitica !== today) {
            if (c.trainer_id && await notifyTrainer(
              trainerEmail.get(c.trainer_id) ?? null,
              `ETHOS · Analítica de ${c.full_name || 'cliente'}`,
              `A ${c.full_name || 'tu cliente'} le toca analítica: hoy cumple ${months} meses contigo.`,
            )) {
              await supabase.from('profiles').update({ last_analitica: today }).eq('id', c.id)
              agenda++
            }
          }
        }
      } catch (e) {
        errors.push(`greet ${c.id}: ${e instanceof Error ? e.message : e}`)
      }
    }
  }

  // 5b) Cumplimiento del plan guardado en cada perfil (listas y alertas del entrenador).
  //     Depende del día (las tareas que «ya tocaban» crecen cada día), así que se
  //     recalcula una vez de madrugada. Misma regla que planAdherence() en src/lib/events.ts.
  let adherence = 0
  if (withinBudget() && hhmm >= '03:00' && hhmm < '03:30') {
    try {
      const rows: { client_id: string; event_date: string; completed: boolean }[] = []
      for (let from = 0; from < 200000; from += 1000) {
        const { data, error } = await supabase.from('events').select('client_id, event_date, completed').or(`completed.eq.true,event_date.lt.${today}`).order('id').range(from, from + 999)
        if (error) throw error
        rows.push(...((data ?? []) as typeof rows))
        if ((data ?? []).length < 1000) break
      }
      const agg = new Map<string, [number, number]>()
      for (const e of rows) { const a2 = agg.get(e.client_id) ?? [0, 0]; a2[1]++; if (e.completed) a2[0]++; agg.set(e.client_id, a2) }
      const { data: profs } = await supabase.from('profiles').select('id, adherence').eq('role', 'client')
      for (const pr of (profs ?? []) as { id: string; adherence: number | null }[]) {
        if (!withinBudget()) break
        const a2 = agg.get(pr.id)
        const pct = a2 && a2[1] ? Math.round((a2[0] / a2[1]) * 100) : 0
        if (pr.adherence !== pct) { await supabase.from('profiles').update({ adherence: pct }).eq('id', pr.id); adherence++ }
      }
    } catch (e) {
      errors.push(`adherence: ${e instanceof Error ? e.message : e}`)
    }
  }

  // 6) Aviso automático de inactividad: clientes con rutina activa que llevan
  //    varios días sin registrar un entreno. Como mucho un aviso por semana.
  let nudges = 0
  const INACTIVE_DAYS = 6
  // Las rutinas están en modo pruebas: sólo las ven las cuentas con "beta".
  // Mientras sea así, el aviso de "sin entrenar" sólo va a esas cuentas; si no,
  // llegaría a clientes que ni siquiera tienen la pestaña de Entreno.
  // Al publicar las rutinas para todos, poner esto en false.
  const ROUTINES_BETA_ONLY = false
  // Día en que la pestaña Entreno se abrió a todos: quien nunca ha entrenado no cuenta
  // como «inactivo» desde antes de poder verla (si no, el primer día recibiría un
  // «llevas 40 días sin entrenar»).
  const ROUTINES_LAUNCH = '2026-12-15'
  const NUDGE_EVERY_DAYS = 7
  const hour6 = Number(hhmm.slice(0, 2))
  if (withinBudget() && hour6 >= 9 && hour6 < 13) {
    try {
      // Clientes con rutina activa.
      const { data: actRoutines } = await supabase.from('routines').select('client_id, starts_on').eq('status', 'active')
      const routineStart = new Map<string, string | null>()
      for (const r of (actRoutines ?? []) as { client_id: string; starts_on: string | null }[]) {
        if (!routineStart.has(r.client_id)) routineStart.set(r.client_id, r.starts_on ?? null)
      }
      const activeIds = Array.from(routineStart.keys())
      if (activeIds.length > 0) {
        // Último entreno terminado de cada uno.
        const { data: wl } = await supabase
          .from('workout_logs')
          .select('client_id, log_date')
          .in('client_id', activeIds)
          .not('finished_at', 'is', null)
          .gte('log_date', isoAddDays(today, -45)) // sólo lo reciente: basta para saber si entrenó esta semana
          .order('log_date', { ascending: false })
        const lastWorkout = new Map<string, string>()
        for (const w of (wl ?? []) as { client_id: string; log_date: string }[]) {
          if (!lastWorkout.has(w.client_id)) lastWorkout.set(w.client_id, w.log_date)
        }
        // Perfiles (nombre, estado, último aviso).
        const { data: profs } = await supabase
          .from('profiles')
          .select('id, full_name, status, beta, last_workout_nudge')
          .in('id', activeIds)
        for (const c of (profs ?? []) as { id: string; full_name: string | null; status: string | null; beta: boolean | null; last_workout_nudge: string | null }[]) {
          if (ROUTINES_BETA_ONLY && !c.beta) continue
          if (!withinBudget()) break
          if ((c.status ?? 'active') !== 'active') continue
          // Referencia: último entreno o, si nunca ha entrenado, el inicio del plan.
          const started = routineStart.get(c.id) ?? null
          const ref = lastWorkout.get(c.id) ?? (started ? (started > ROUTINES_LAUNCH ? started : ROUTINES_LAUNCH) : null)
          if (!ref) continue
          const daysSince = Math.floor((new Date(today).getTime() - new Date(ref).getTime()) / 86400000)
          if (daysSince < INACTIVE_DAYS) continue
          // No repetir el aviso en menos de una semana.
          if (c.last_workout_nudge && Math.floor((new Date(today).getTime() - new Date(c.last_workout_nudge).getTime()) / 86400000) < NUDGE_EVERY_DAYS) continue
          const name = (c.full_name ?? '').split(' ')[0] || ''
          const body = `${name ? name + ', ' : ''}llevas ${daysSince} días sin registrar un entreno 💪 Tu rutina te está esperando en la app. ¡A por ello, un paso cada día!`
          try {
            const ok = await deliver(c.id, body)
            if (ok) {
              await supabase.from('messages').insert({ client_id: c.id, body, send_date: today, notified_at: new Date().toISOString() })
              await supabase.from('profiles').update({ last_workout_nudge: today }).eq('id', c.id)
              nudges++
            }
          } catch (e) {
            errors.push(`nudge ${c.id}: ${e instanceof Error ? e.message : e}`)
          }
        }
      }
    } catch (e) {
      errors.push(`nudges: ${e instanceof Error ? e.message : e}`)
    }
  }

  // Copia de seguridad diaria: de madrugada se lanza /api/backup (función aparte,
  // con su propio tiempo). Si la copia de hoy ya existe, responde al instante.
  if (authorized && hhmm >= '04:00' && hhmm < '06:00' && process.env.CRON_SECRET && req.headers['host']) {
    const ac = new AbortController()
    const t = setTimeout(() => ac.abort(), 2500) // no se espera a que termine
    try { await fetch(`https://${req.headers['host']}/api/backup`, { headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` }, signal: ac.signal }) } catch { /* sigue trabajando sola */ } finally { clearTimeout(t) }
  }

  // Avisos de Zeus: logros, subidas de rango y resumen del domingo.
  let zeus = { logros: 0, resumenes: 0 }
  if (withinBudget()) {
    // Carga aparte: si algo fallara aquí, el resto de avisos ya se han enviado.
    try {
      const { zeusTick } = await import('./_zeus.js')
      zeus = await zeusTick({ supabase, today, hhmm, weekday, withinBudget, sendPush, errors })
    } catch (e) { errors.push(`zeus: ${e instanceof Error ? e.message : e}`) }
  }

  return res.status(200).json({ ok: true, date: today, time: hhmm, emails, pushes, reminders, agenda, greetings, nudges, adherence, zeus, truncated: !withinBudget(), ms: Date.now() - startedAt, errors, channels: { email: EMAIL_ENABLED, push: PUSH_ENABLED } })
}
