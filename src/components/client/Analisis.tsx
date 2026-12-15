import { useEffect, useMemo, useState } from 'react'
import { colors, mut } from '../../theme'
import { getProfile, listPerimeters, listWeights, PERIMETER_FIELDS, type PerimeterLog, type Profile, type WeightLog } from '../../lib/db'
import { perimeterRows, perimeterSeries, weightSeries } from '../../lib/metrics'
import { compositionSeries } from '../../lib/composition'
import MetricChart from '../MetricChart'
import { Calendar } from '../icons'

export const COMP_OPTIONS = [
  { key: 'fatPct', label: 'Grasa %', unit: '%', color: '#f5a623' },
  { key: 'fatKg', label: 'Grasa kg', unit: 'kg', color: '#f5a623' },
  { key: 'muscleKg', label: 'Músculo kg', unit: 'kg', color: 'var(--accent)' },
  { key: 'boneKg', label: 'Óseo kg', unit: 'kg', color: '#2dd4bf' },
] as const

const card: React.CSSProperties = {
  background: colors.surface1,
  border: '1px solid rgba(var(--line-rgb),0.06)',
  borderRadius: 18,
  padding: 17,
}

export default function Analisis({ clientId }: { clientId: string }) {
  const [weights, setWeights] = useState<WeightLog[]>([])
  const [perims, setPerims] = useState<PerimeterLog[]>([])
  const [prof, setProf] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const [perimField, setPerimField] = useState('cintura')
  const [compKey, setCompKey] = useState<string>('fatPct')

  useEffect(() => {
    Promise.all([listWeights(clientId), listPerimeters(clientId), getProfile(clientId)])
      .then(([w, p, pf]) => {
        setWeights(w)
        setPerims(p)
        setProf(pf)
      })
      .finally(() => setLoading(false))
  }, [clientId])

  const target = prof?.target_weight ?? null
  const first = weights.length ? Number(weights[0].weight) : null
  const current = weights.length ? Number(weights[weights.length - 1].weight) : null
  const rows = perimeterRows(perims)
  const perimLabel = PERIMETER_FIELDS.find((f) => f.key === perimField)?.label ?? 'Perímetro'

  const compSeries = useMemo(
    () => (prof ? compositionSeries(prof.sex, prof.height_cm, weights, perims) : []),
    [prof, weights, perims],
  )
  const compOpt = COMP_OPTIONS.find((o) => o.key === compKey) ?? COMP_OPTIONS[0]
  const compPoints = compSeries.map((c) => ({
    date: c.date,
    value: c[compOpt.key as 'fatPct' | 'fatKg' | 'muscleKg' | 'boneKg'],
  }))

  if (loading) return <div style={{ fontSize: 13, color: mut(0.4), padding: 20 }}>Cargando análisis…</div>

  if (weights.length === 0 && perims.length === 0) {
    return (
      <div style={{ ...card, border: '1px dashed rgba(var(--line-rgb),0.12)', textAlign: 'center', padding: '34px 18px' }}>
        <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 6 }}>Sin datos todavía</div>
        <div style={{ fontSize: 12.5, color: mut(0.5), lineHeight: 1.6 }}>
          Registra tu peso y tus perímetros en la pestaña Métricas y aquí verás tu evolución.
        </div>
      </div>
    )
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
        <div style={{ fontSize: 12, color: mut(0.5) }}>Todos los resultados</div>
        <span style={{ fontSize: 11, fontWeight: 600, background: colors.surface2, border: '1px solid rgba(var(--line-rgb),0.1)', padding: '6px 11px', borderRadius: 999, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <Calendar size={12} stroke="currentColor" strokeWidth={2} />
          Evolución
        </span>
      </div>

      {/* peso */}
      <div style={card}>
        <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 2 }}>Peso corporal</div>
        <div style={{ fontSize: 11, color: mut(0.4), marginBottom: 8 }}>kg · toca un punto para ver el dato</div>
        <MetricChart points={weightSeries(weights)} color={colors.accent} unit="kg" height={180} />
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginTop: 12 }}>
          <MiniStat label="Inicial" value={first != null ? String(first) : '—'} />
          <MiniStat label="Actual" value={current != null ? String(current) : '—'} />
          <MiniStat label="Objetivo" value={target != null ? String(target) : '—'} accent />
        </div>
      </div>

      {/* perímetro seleccionable */}
      <div style={{ ...card, marginTop: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, gap: 8 }}>
          <div>
            <div style={{ fontSize: 14, fontWeight: 700 }}>Perímetro</div>
            <div style={{ fontSize: 11, color: mut(0.4) }}>cm · {perimLabel.toLowerCase()}</div>
          </div>
        </div>
        <div className="om-scroll" style={{ display: 'flex', gap: 6, marginBottom: 12, overflowX: 'auto' }}>
          {PERIMETER_FIELDS.map((f) => {
            const active = f.key === perimField
            return (
              <button
                key={f.key}
                onClick={() => setPerimField(f.key)}
                style={{ flex: 'none', fontSize: 11, fontWeight: 600, background: active ? colors.amber : colors.surface2, color: active ? '#0a0a0a' : mut(0.6), border: active ? 'none' : '1px solid rgba(var(--line-rgb),0.08)', padding: '6px 12px', borderRadius: 999, cursor: 'pointer', fontFamily: 'inherit' }}
              >
                {f.label}
              </button>
            )
          })}
        </div>
        <MetricChart points={perimeterSeries(perims, perimField)} color={colors.amber} unit="cm" height={150} showAxis={false} />
      </div>

      {/* composición corporal · tendencia */}
      <div style={{ ...card, marginTop: 14 }}>
        <div style={{ fontSize: 14, fontWeight: 700 }}>Composición corporal</div>
        <div style={{ fontSize: 11, color: mut(0.4), margin: '2px 0 10px' }}>tendencia estimada</div>
        <div className="om-scroll" style={{ display: 'flex', gap: 6, marginBottom: 12, overflowX: 'auto' }}>
          {COMP_OPTIONS.map((o) => {
            const active = o.key === compKey
            return (
              <button
                key={o.key}
                onClick={() => setCompKey(o.key)}
                style={{ flex: 'none', fontSize: 11, fontWeight: 600, background: active ? o.color : colors.surface2, color: active ? '#0a0a0a' : mut(0.6), border: active ? 'none' : '1px solid rgba(var(--line-rgb),0.08)', padding: '6px 12px', borderRadius: 999, cursor: 'pointer', fontFamily: 'inherit' }}
              >
                {o.label}
              </button>
            )
          })}
        </div>
        {compPoints.length >= 2 ? (
          <MetricChart points={compPoints} color={compOpt.color} unit={compOpt.unit} height={150} showAxis={false} />
        ) : (
          <div style={{ fontSize: 12, color: mut(0.4), padding: '8px 0' }}>
            Se necesitan al menos 2 registros de perímetros (con cintura y cuello) y el sexo/altura en tu ficha.
          </div>
        )}
      </div>

      {/* cambio por perímetro */}
      <div style={{ ...card, marginTop: 14 }}>
        <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 13 }}>Cambio por perímetro</div>
        {rows.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
            {rows.map((p) => (
              <div key={p.key} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span style={{ fontSize: 12, color: mut(0.7), width: 74, flex: 'none' }}>{p.name}</span>
                <div style={{ flex: 1, height: 7, background: colors.surface2, borderRadius: 999, overflow: 'hidden' }}>
                  <div style={{ width: p.barW, height: '100%', background: p.dColor, borderRadius: 999 }} />
                </div>
                <span style={{ fontSize: 11, fontWeight: 600, color: p.dColor, width: 44, textAlign: 'right', flex: 'none' }}>{p.delta ?? '—'}</span>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ fontSize: 12, color: mut(0.4) }}>Aún no hay perímetros registrados.</div>
        )}
      </div>
    </div>
  )
}

function MiniStat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div style={{ background: accent ? 'rgba(var(--accent-rgb),0.1)' : colors.surface2, border: accent ? '1px solid rgba(var(--accent-rgb),0.3)' : undefined, borderRadius: 12, padding: 11, textAlign: 'center' }}>
      <div style={{ fontSize: 10, color: mut(0.45) }}>{label}</div>
      <div style={{ fontSize: 17, fontWeight: 700, marginTop: 2, color: accent ? colors.accent : undefined }}>{value}</div>
    </div>
  )
}
