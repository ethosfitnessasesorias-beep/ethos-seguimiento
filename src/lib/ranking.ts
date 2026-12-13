import { supabase } from './supabase'

// Clasificación mensual por rayos (la calcula el servidor: /api/ranking).
export interface RankingCliente {
  enabled: boolean
  optedIn?: boolean
  month?: string
  total?: number
  me?: { pos: number | null; rayos: number } | null
  top?: { pos: number; alias: string; rango: string; rayos: number; me: boolean }[]
}
export interface RankingEntrenador {
  enabled: boolean
  month?: string
  entries?: { pos: number; name: string; rayos: number; rango: string }[]
  fuera?: { name: string; rayos: number; rango: string }[]
}

async function token(): Promise<string | null> {
  const { data } = await supabase.auth.getSession()
  return data.session?.access_token ?? null
}

export async function fetchRanking<T = RankingCliente>(): Promise<T> {
  const t = await token()
  const res = await fetch('/api/ranking', { headers: t ? { Authorization: `Bearer ${t}` } : {} })
  if (!res.ok) throw new Error('No se pudo cargar la clasificación.')
  return (await res.json()) as T
}

/** El cliente decide si participa (anónimo). */
export async function setRankingOptin(v: boolean): Promise<void> {
  const { error } = await supabase.auth.updateUser({ data: { ranking_optin: v } })
  if (error) throw error
}

/** El entrenador enciende o apaga la clasificación para sus clientes. */
export async function setRankingEnabled(v: boolean): Promise<void> {
  const { error } = await supabase.auth.updateUser({ data: { ranking_enabled: v } })
  if (error) throw error
}

export const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
export const mesDe = (iso?: string) => (iso ? MESES[Number(iso.slice(5, 7)) - 1] : '')
