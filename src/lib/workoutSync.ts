import { supabase } from './supabase'
import type { SetLogInput } from './routines'

// Cola de guardado a prueba de cortes de conexión para el entreno en vivo.
//
// Idea: cada serie registrada lleva un id generado en el móvil (no en el
// servidor). Así, marcar/editar una serie se traduce siempre en el mismo
// "upsert" idempotente sobre ese id, que se puede reintentar sin duplicar.
// Las operaciones se guardan en localStorage, de modo que si se cierra la app
// con cosas sin sincronizar, se reenvían al volver a abrirla.

export type QueuedPayload = SetLogInput & { id: string }
type Op = { t: 'up'; p: QueuedPayload } | { t: 'del' }

export function newSetLogId(): string {
  try {
    return crypto.randomUUID()
  } catch {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
    })
  }
}

export interface SyncState {
  pending: number
  online: boolean
  error: boolean // último intento de sincronizar falló (sigue reintentando)
  dropped: number // series que el servidor rechazó de forma definitiva (no se reintentan)
}

// ¿El fallo es de red (hay que reintentar) o un rechazo del servidor que no va a
// cambiar por reintentar (dato no válido, fila que ya no existe)? Sin esta
// distinción una sola serie rechazada bloqueaba todas las siguientes.
function isPermanent(status: number | undefined): boolean {
  if (!status) return false // 0 / indefinido: no hubo respuesta → red
  if (status === 401 || status === 408 || status === 429) return false // sesión caducada, tiempo agotado, demasiadas peticiones
  return status >= 400 && status < 500
}

export class WorkoutQueue {
  private ops = new Map<string, Op>() // por id de serie; la última operación gana
  private key: string
  private flushing = false
  private timer: ReturnType<typeof setTimeout> | null = null
  private subs = new Set<(s: SyncState) => void>()
  private disposed = false
  private error = false
  private dropped = 0

  constructor(workoutId: string) {
    this.key = `ethos.wq.${workoutId}`
    this.loadFromStorage()
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.kick)
      document.addEventListener('visibilitychange', this.onVisible)
    }
    if (this.ops.size) this.schedule(300)
  }

  // ---- API pública ----

  upsert(payload: QueuedPayload) {
    this.ops.set(payload.id, { t: 'up', p: payload })
    this.persistStorage()
    this.emit()
    this.schedule(250)
  }

  remove(id: string) {
    // Si nunca se llegó a sincronizar un alta, un borrado de algo inexistente
    // es inofensivo; de todos modos encolamos el delete.
    this.ops.set(id, { t: 'del' })
    this.persistStorage()
    this.emit()
    this.schedule(250)
  }

  /** Intenta vaciar la cola ya. Devuelve true si quedó vacía. */
  async flush(): Promise<boolean> {
    if (this.flushing) {
      // Espera a que termine el flush en curso.
      await new Promise((r) => setTimeout(r, 400))
    }
    await this.run()
    return this.ops.size === 0
  }

  /** Lo que aún no ha llegado al servidor: para reconstruir la pantalla al volver a entrar. */
  snapshot(): { upserts: QueuedPayload[]; deletes: string[] } {
    const upserts: QueuedPayload[] = []
    const deletes: string[] = []
    for (const [id, op] of this.ops) { if (op.t === 'up') upserts.push(op.p); else deletes.push(id) }
    return { upserts, deletes }
  }

  subscribe(cb: (s: SyncState) => void): () => void {
    this.subs.add(cb)
    cb(this.state())
    return () => this.subs.delete(cb)
  }

  state(): SyncState {
    return {
      pending: this.ops.size,
      online: typeof navigator !== 'undefined' ? navigator.onLine : true,
      error: this.error,
      dropped: this.dropped,
    }
  }

  dispose() {
    this.disposed = true
    if (this.timer) clearTimeout(this.timer)
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.kick)
      document.removeEventListener('visibilitychange', this.onVisible)
    }
    this.subs.clear()
  }

  // ---- interno ----

  private kick = () => this.schedule(100)
  private onVisible = () => { if (document.visibilityState === 'visible') this.schedule(100) }

  private schedule(ms: number) {
    if (this.disposed || this.ops.size === 0) return
    if (this.timer) return
    this.timer = setTimeout(() => {
      this.timer = null
      void this.run()
    }, ms)
  }

  private async run() {
    if (this.flushing || this.disposed) return
    if (this.ops.size === 0) { this.error = false; this.emit(); return }
    this.flushing = true
    try {
      // Snapshot de las operaciones actuales (una por id).
      const entries = Array.from(this.ops.entries())
      let anyError = false
      for (const [id, op] of entries) {
        let failedNet = false
        try {
          if (op.t === 'up') {
            let { error, status } = await supabase.from('set_logs').upsert(op.p)
            // La serie o el ejercicio pautado ya no existe (el entrenador lo cambió
            // mientras se entrenaba): se guarda igual, sin ese vínculo.
            if (error && (error as { code?: string }).code === '23503') {
              const loose = { ...op.p, item_id: null, set_id: null }
              ;({ error, status } = await supabase.from('set_logs').upsert(loose))
            }
            if (error) {
              if (isPermanent(status)) this.dropped++ // rechazo definitivo: se aparta y se sigue
              else failedNet = true
            }
          } else {
            const { error, status } = await supabase.from('set_logs').delete().eq('id', id)
            if (error && !isPermanent(status)) failedNet = true
          }
        } catch {
          failedNet = true // sin respuesta: red caída
        }
        if (failedNet) { anyError = true; break } // se reintenta luego, en orden
        // Sólo se quita si no fue reemplazada por otra más nueva mientras se enviaba.
        if (this.ops.get(id) === op) this.ops.delete(id)
      }
      this.error = anyError
      this.persistStorage()
      this.emit()
      if (this.ops.size > 0) this.schedule(anyError ? 5000 : 500)
    } finally {
      this.flushing = false
    }
  }

  private emit() {
    const s = this.state()
    for (const cb of this.subs) cb(s)
  }

  private loadFromStorage() {
    try {
      const raw = localStorage.getItem(this.key)
      if (!raw) return
      const arr = JSON.parse(raw) as [string, Op][]
      this.ops = new Map(arr)
    } catch { /* storage no disponible */ }
  }

  private persistStorage() {
    try {
      if (this.ops.size === 0) localStorage.removeItem(this.key)
      else localStorage.setItem(this.key, JSON.stringify(Array.from(this.ops.entries())))
    } catch { /* storage no disponible */ }
  }
}

/**
 * Colas que quedaron en el móvil de sesiones anteriores (se cerró la app sin
 * cobertura, se salió del entreno…). Se envían al abrir la pestaña de Entreno,
 * aunque esa sesión ya no esté abierta, para que ninguna serie se quede sin subir.
 */
export async function flushOrphanQueues(exceptWorkoutId?: string | null): Promise<void> {
  let keys: string[] = []
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k && k.startsWith('ethos.wq.') && k !== `ethos.wq.${exceptWorkoutId ?? ''}`) keys.push(k)
    }
  } catch { keys = [] }
  for (const k of keys) {
    const q = new WorkoutQueue(k.slice('ethos.wq.'.length))
    try { await q.flush() } catch { /* se reintentará la próxima vez */ }
    q.dispose()
  }
}
