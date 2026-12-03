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
}

export class WorkoutQueue {
  private ops = new Map<string, Op>() // por id de serie; la última operación gana
  private key: string
  private flushing = false
  private timer: ReturnType<typeof setTimeout> | null = null
  private subs = new Set<(s: SyncState) => void>()
  private disposed = false
  private error = false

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
        try {
          if (op.t === 'up') {
            const { error } = await supabase.from('set_logs').upsert(op.p)
            if (error) throw error
          } else {
            const { error } = await supabase.from('set_logs').delete().eq('id', id)
            if (error) throw error
          }
          // Solo quitamos la operación si no fue reemplazada por otra más nueva
          // mientras sincronizábamos.
          if (this.ops.get(id) === op) this.ops.delete(id)
        } catch {
          anyError = true
          break // red caída: paramos y reintentamos luego
        }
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
