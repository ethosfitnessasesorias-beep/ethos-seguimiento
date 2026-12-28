import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { getActiveRoutine } from '../lib/routines'
import { groupLabel, normalizeGroup } from '../lib/exercises'
import CuerpoSVG from './CuerpoSVG'

// ============================================================
//  Series por grupo muscular en la semana, sobre un cuerpo humano.
//  Rojo más intenso = más series hechas. Gris = sin entrenar.
//  Cuenta solo series efectivas marcadas como hechas (no aproximaciones).
// ============================================================

type Grupo = 'pecho' | 'espalda' | 'hombro' | 'trapecio' | 'biceps' | 'triceps' | 'antebrazo' | 'abdomen' | 'cuadriceps' | 'femoral' | 'gluteo' | 'gemelo'
const GRUPOS: Grupo[] = ['pecho', 'espalda', 'hombro', 'trapecio', 'biceps', 'triceps', 'antebrazo', 'abdomen', 'gluteo', 'cuadriceps', 'femoral', 'gemelo']

/** Lleva cualquier nombre de grupo (es/en, del catálogo o de la biblioteca) a uno del mapa. */
function grupoDe(g: string | null | undefined, slug?: string | null): Grupo | null {
  const k = (normalizeGroup(g) ?? normalizeGroup(slug?.split('/')[0]) ?? '').toLowerCase()
  if (!k) return null
  if (/pect|pecho|chest/.test(k)) return 'pecho'
  if (/trap/.test(k)) return 'trapecio'
  if (/lat|espalda|back|dorsal|lumbar/.test(k)) return 'espalda'
  if (/delt|hombro|shoulder/.test(k)) return 'hombro'
  if (/bicep/.test(k)) return 'biceps'
  if (/tricep/.test(k)) return 'triceps'
  if (/forearm|antebrazo/.test(k)) return 'antebrazo'
  if (/abs|abdom|core|oblic/.test(k)) return 'abdomen'
  if (/glut/.test(k)) return 'gluteo'
  if (/quad|cuadri/.test(k)) return 'cuadriceps'
  if (/hamstring|femoral|isquio/.test(k)) return 'femoral'
  if (/calf|calves|gemelo|pantorr/.test(k)) return 'gemelo'
  return null
}

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
function lunes(offset: number): string { const d = new Date(); d.setHours(12); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + offset * 7); return iso(d) }
function masDias(s: string, n: number): string { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d) }

/** Color de una zona según las series hechas. */
function color(n: number): { fill: string; glow?: string } {
  if (n <= 0) return { fill: '#33476d' }
  if (n <= 3) return { fill: '#7a2a24' }
  if (n <= 6) return { fill: '#b8261b' }
  if (n <= 9) return { fill: '#e0261a', glow: 'rgba(224,38,26,.45)' }
  return { fill: '#ff3b30', glow: 'rgba(255,59,48,.7)' }
}

export default function MapaMuscular({ clientId, compact }: { clientId: string; compact?: boolean }) {
  const [off, setOff] = useState(0)
  const [hechas, setHechas] = useState<Map<Grupo, number> | null>(null)
  const [plan, setPlan] = useState<Map<Grupo, number>>(new Map())
  const mon = lunes(off), sun = masDias(mon, 6)
  // Figura de hombre o de mujer según la ficha del cliente.
  const [sexo, setSexo] = useState<'hombre' | 'mujer'>('hombre')
  useEffect(() => {
    Promise.resolve(supabase.from('profiles').select('sex').eq('id', clientId).maybeSingle()).then((r) => { const v = String((r.data as { sex?: string | null } | null)?.sex ?? '').toLowerCase(); setSexo(/^(f|female|mujer|w)/.test(v) ? 'mujer' : 'hombre') }).catch(() => {})
  }, [clientId])

  // Series pautadas por grupo en la rutina activa (para comparar).
  useEffect(() => {
    getActiveRoutine(clientId).then((r) => {
      const m = new Map<Grupo, number>()
      for (const d of r?.days ?? []) for (const it of d.items) {
        const g = grupoDe(it.exercise?.muscle_group, it.exercise?.slug)
        if (!g) continue
        m.set(g, (m.get(g) ?? 0) + it.sets.filter((s) => s.kind !== 'approach').length)
      }
      setPlan(m)
    }).catch(() => {})
  }, [clientId])

  // Series hechas esa semana.
  useEffect(() => {
    let alive = true
    setHechas(null)
    ;(async () => {
      const { data: ws } = await supabase.from('workout_logs').select('id').eq('client_id', clientId).gte('log_date', mon).lte('log_date', sun)
      const ids = (ws ?? []).map((w) => w.id as string)
      const m = new Map<Grupo, number>()
      if (ids.length) {
        const { data: sets } = await supabase.from('set_logs').select('exercise_id, kind, done').in('workout_log_id', ids).eq('done', true)
        const rows = ((sets ?? []) as { exercise_id: string | null; kind: string }[]).filter((s) => s.exercise_id && s.kind !== 'approach')
        const exIds = Array.from(new Set(rows.map((s) => s.exercise_id as string)))
        const { data: exs } = exIds.length ? await supabase.from('exercises').select('id, muscle_group, slug').in('id', exIds) : { data: [] }
        const gOf = new Map(((exs ?? []) as { id: string; muscle_group: string | null; slug: string | null }[]).map((e) => [e.id, grupoDe(e.muscle_group, e.slug)]))
        for (const s of rows) { const g = gOf.get(s.exercise_id as string); if (g) m.set(g, (m.get(g) ?? 0) + 1) }
      }
      if (alive) setHechas(m)
    })().catch(() => { if (alive) setHechas(new Map()) })
    return () => { alive = false }
  }, [clientId, mon, sun])

  const n = (g: Grupo) => hechas?.get(g) ?? 0
  const total = useMemo(() => GRUPOS.reduce((s, g) => s + n(g), 0), [hechas]) // eslint-disable-line react-hooks/exhaustive-deps
  const sinTocar = GRUPOS.filter((g) => (plan.get(g) ?? 0) > 0 && n(g) === 0)
  const label = off === 0 ? 'Esta semana' : off === -1 ? 'Semana pasada' : `Hace ${-off} semanas`

  return (
    <section className="nx-card" aria-label="Series por grupo muscular">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div>
          <div className="nx-lbl">Músculos trabajados</div>
          <div className="nx-sub" style={{ fontSize: 11.5 }}>{label} · {total} series</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="nx-btn2" aria-label="Semana anterior" onClick={() => setOff((o) => o - 1)} style={{ minHeight: 32, width: 32, padding: 0, borderRadius: '50%' }}>‹</button>
          <button className="nx-btn2" aria-label="Semana siguiente" disabled={off >= 0} onClick={() => setOff((o) => Math.min(0, o + 1))} style={{ minHeight: 32, width: 32, padding: 0, borderRadius: '50%', opacity: off >= 0 ? 0.35 : 1 }}>›</button>
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'center', gap: compact ? 8 : 18, marginTop: 10 }}>
        <CuerpoSVG vista="frente" sexo={sexo} color={(g) => color(n(g))} width={compact ? 112 : 132} />
        <CuerpoSVG vista="espalda" sexo={sexo} color={(g) => color(n(g))} width={compact ? 112 : 132} />
      </div>

      {/* leyenda */}
      <div style={{ display: 'flex', justifyContent: 'center', gap: 10, fontSize: 10.5, color: 'var(--nx-mute)', marginTop: 4, flexWrap: 'wrap' }}>
        {[[0, 'Sin entrenar'], [2, '1-3'], [5, '4-6'], [8, '7-9'], [10, '10+ series']].map(([v, t]) => <span key={t} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><i style={{ width: 10, height: 10, borderRadius: 3, background: color(v as number).fill }} />{t}</span>)}
      </div>

      {/* lista: hechas / pautadas */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px 14px', marginTop: 12 }}>
        {GRUPOS.filter((g) => n(g) > 0 || (plan.get(g) ?? 0) > 0).map((g) => {
          const p = plan.get(g) ?? 0
          return (
            <div key={g} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', fontSize: 12.5, padding: '3px 0', borderBottom: '1px solid var(--nx-line)' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><i style={{ width: 8, height: 8, borderRadius: 2, background: color(n(g)).fill }} />{groupLabel(g)}</span>
              <b className="nx-num" style={{ color: p > 0 && n(g) === 0 ? 'var(--amber)' : undefined }}>{n(g)}{p > 0 && <span className="nx-sub" style={{ fontSize: 11, fontWeight: 600 }}>/{p}</span>}</b>
            </div>
          )
        })}
      </div>
      {hechas && sinTocar.length > 0 && off === 0 && <div style={{ fontSize: 11.5, color: 'var(--amber)', marginTop: 8, fontWeight: 700 }}>⚠️ Aún sin tocar esta semana: {sinTocar.map(groupLabel).join(', ')}</div>}
      {hechas && sinTocar.length > 0 && off < 0 && <div style={{ fontSize: 11.5, color: 'var(--amber)', marginTop: 8, fontWeight: 700 }}>⚠️ Sin entrenar esa semana: {sinTocar.map(groupLabel).join(', ')}</div>}
      <div className="nx-sub" style={{ fontSize: 10.5, marginTop: 6 }}>Series efectivas hechas / pautadas en la rutina para la semana.</div>
    </section>
  )
}
