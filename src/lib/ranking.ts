import { supabase } from './supabase'

// Clasificación mensual por rayos (la calcula el servidor: /api/ranking).
export interface RankingFila { pos: number; name: string; rayos: number; rango: string; me: boolean }
export interface RankingCliente {
  enabled: boolean
  month?: string
  total?: number
  me?: RankingFila | null
  top?: RankingFila[]
}
export interface RankingEntrenador {
  enabled: boolean
  month?: string
  entries?: RankingFila[]
}

async function token(): Promise<string | null> {
  const { data } = await supabase.auth.getSession()
  return data.session?.access_token ?? null
}

// Se reutiliza unos minutos: la clasificación no cambia de un segundo a otro.
let rankCache: { at: number; p: Promise<unknown> } | null = null
export function fetchRanking<T = RankingCliente>(fresh = false): Promise<T> {
  if (!fresh && rankCache && Date.now() - rankCache.at < 5 * 60_000) return rankCache.p as Promise<T>
  const p = (async () => {
    const t = await token()
    const res = await fetch('/api/ranking', { headers: t ? { Authorization: `Bearer ${t}` } : {} })
    if (!res.ok) throw new Error('No se pudo cargar la clasificación.')
    return (await res.json()) as T
  })()
  rankCache = { at: Date.now(), p }
  p.catch(() => { if (rankCache?.p === p) rankCache = null })
  return p
}

/** El entrenador enciende o apaga la clasificación para sus clientes. */
export async function setRankingEnabled(v: boolean): Promise<void> {
  const { error } = await supabase.auth.updateUser({ data: { ranking_enabled: v } })
  if (error) throw error
}

export const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
export const mesDe = (iso?: string) => (iso ? MESES[Number(iso.slice(5, 7)) - 1] : '')
