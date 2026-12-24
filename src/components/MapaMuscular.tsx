import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { getActiveRoutine } from '../lib/routines'
import { groupLabel, normalizeGroup } from '../lib/exercises'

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
  if (n <= 0) return { fill: 'rgba(var(--text-rgb),0.10)' }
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
  const z = (g: Grupo) => { const c = color(n(g)); return { fill: c.fill, style: c.glow ? { filter: `drop-shadow(0 0 3px ${c.glow})` } : undefined, className: 'mm-z' } }
  const sil = 'rgba(var(--text-rgb),0.05)'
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
        {/* DELANTE */}
        <svg viewBox="0 0 100 220" width={compact ? 110 : 130} height={compact ? 242 : 286} role="img" aria-label="Cuerpo de frente">
          <g fill={sil}>
            <circle cx="50" cy="15" r="10" /><rect x="45" y="24" width="10" height="8" rx="3" />
            <path d="M30 34 Q50 28 70 34 L74 60 Q72 96 64 106 L36 106 Q28 96 26 60 Z" />
            <path d="M28 36 Q20 40 19 58 L15 104 L22 106 L28 66 Z" /><path d="M72 36 Q80 40 81 58 L85 104 L78 106 L72 66 Z" />
            <path d="M36 104 L49 106 L48 166 L46 210 L38 210 L35 166 Z" /><path d="M64 104 L51 106 L52 166 L54 210 L62 210 L65 166 Z" />
          </g>
          <ellipse cx="31" cy="41" rx="7.5" ry="6.5" {...z('hombro')} /><ellipse cx="69" cy="41" rx="7.5" ry="6.5" {...z('hombro')} />
          <path d="M37 44 Q44 41 49 44 L49 58 Q43 61 37 57 Z" {...z('pecho')} /><path d="M63 44 Q56 41 51 44 L51 58 Q57 61 63 57 Z" {...z('pecho')} />
          <ellipse cx="25" cy="60" rx="4.6" ry="9" {...z('biceps')} /><ellipse cx="75" cy="60" rx="4.6" ry="9" {...z('biceps')} />
          <ellipse cx="20" cy="84" rx="3.8" ry="11" {...z('antebrazo')} /><ellipse cx="80" cy="84" rx="3.8" ry="11" {...z('antebrazo')} />
          <rect x="43" y="62" width="14" height="34" rx="5" {...z('abdomen')} />
          <path d="M37 110 L48 112 L47 150 Q42 154 38 150 Z" {...z('cuadriceps')} /><path d="M63 110 L52 112 L53 150 Q58 154 62 150 Z" {...z('cuadriceps')} />
          <ellipse cx="41" cy="182" rx="3" ry="12" {...z('gemelo')} /><ellipse cx="59" cy="182" rx="3" ry="12" {...z('gemelo')} />
        </svg>
        {/* DETRÁS */}
        <svg viewBox="0 0 100 220" width={compact ? 110 : 130} height={compact ? 242 : 286} role="img" aria-label="Cuerpo de espaldas">
          <g fill={sil}>
            <circle cx="50" cy="15" r="10" /><rect x="45" y="24" width="10" height="8" rx="3" />
            <path d="M30 34 Q50 28 70 34 L74 60 Q72 96 64 106 L36 106 Q28 96 26 60 Z" />
            <path d="M28 36 Q20 40 19 58 L15 104 L22 106 L28 66 Z" /><path d="M72 36 Q80 40 81 58 L85 104 L78 106 L72 66 Z" />
            <path d="M36 104 L49 106 L48 166 L46 210 L38 210 L35 166 Z" /><path d="M64 104 L51 106 L52 166 L54 210 L62 210 L65 166 Z" />
          </g>
          <path d="M50 28 L64 36 L56 50 L50 54 L44 50 L36 36 Z" {...z('trapecio')} />
          <ellipse cx="30" cy="42" rx="7" ry="6" {...z('hombro')} /><ellipse cx="70" cy="42" rx="7" ry="6" {...z('hombro')} />
          <path d="M37 50 L48 56 L48 86 Q40 84 35 72 Z" {...z('espalda')} /><path d="M63 50 L52 56 L52 86 Q60 84 65 72 Z" {...z('espalda')} />
          <ellipse cx="25" cy="60" rx="4.8" ry="9.5" {...z('triceps')} /><ellipse cx="75" cy="60" rx="4.8" ry="9.5" {...z('triceps')} />
          <ellipse cx="20" cy="84" rx="3.8" ry="11" {...z('antebrazo')} /><ellipse cx="80" cy="84" rx="3.8" ry="11" {...z('antebrazo')} />
          <ellipse cx="43" cy="108" rx="7" ry="7.5" {...z('gluteo')} /><ellipse cx="57" cy="108" rx="7" ry="7.5" {...z('gluteo')} />
          <path d="M37 118 L48 118 L47 152 Q42 156 38 152 Z" {...z('femoral')} /><path d="M63 118 L52 118 L53 152 Q58 156 62 152 Z" {...z('femoral')} />
          <ellipse cx="41" cy="176" rx="4.6" ry="12" {...z('gemelo')} /><ellipse cx="59" cy="176" rx="4.6" ry="12" {...z('gemelo')} />
        </svg>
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
