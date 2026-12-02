import { colors, mut } from '../../theme'
import { TECHNIQUES, TECHNIQUE_INFO, type SetKind, type Technique } from '../../lib/routineContract'

// Editor de las series de un ejercicio. Trabaja sobre un formato neutro
// (strings en los inputs) para que valga tanto en la revisión previa
// (rutina en memoria) como en una rutina ya guardada (filas de la BD).

export interface EditSet {
  kind: SetKind
  reps: string
  repsMin: string
  repsMax: string
  weight: string
  rir: string
  rpe: string
  tempo: string
  rest: string
  secs: string
}

export const KIND_LABELS: { key: SetKind; label: string }[] = [
  { key: 'normal', label: 'Normal' },
  { key: 'approach', label: 'Aproximación' },
  { key: 'amrap', label: 'AMRAP' },
  { key: 'time', label: 'Por tiempo' },
  { key: 'iso', label: 'Isométrico' },
]

const inp: React.CSSProperties = { width: '100%', minWidth: 0, background: colors.surface2, border: '1px solid rgba(255,255,255,0.08)', borderRadius: 8, padding: '7px 4px', color: colors.text, fontFamily: 'inherit', fontSize: 12.5, fontWeight: 600, textAlign: 'center', outline: 'none' }
const head: React.CSSProperties = { fontSize: 9, fontWeight: 700, letterSpacing: 0.5, color: mut(0.4), textAlign: 'center' }

export default function SetsEditor({ sets, technique, intMode, onSet, onAddSet, onDelSet, onTechnique }: {
  sets: EditSet[]
  technique: Technique
  intMode: 'rir' | 'rpe'
  onSet: (idx: number, patch: Partial<EditSet>) => void
  onAddSet: () => void
  onDelSet: (idx: number) => void
  onTechnique: (t: Technique) => void
}) {
  const cols = '22px 1.1fr 1fr 1fr 1fr 0.9fr 26px'
  return (
    <div style={{ background: colors.surface1, borderRadius: 12, padding: '10px 10px 8px', marginTop: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 11, color: mut(0.5), fontWeight: 600 }}>Técnica</span>
        <select value={technique} onChange={(e) => onTechnique(e.target.value as Technique)} style={{ background: colors.surface2, border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: '6px 8px', color: colors.text, fontFamily: 'inherit', fontSize: 12, fontWeight: 600, outline: 'none', colorScheme: 'dark' }}>
          {TECHNIQUES.map((t) => <option key={t} value={t}>{TECHNIQUE_INFO[t].label}</option>)}
        </select>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: cols, gap: 5, padding: '0 2px 6px' }}>
        <span style={head}>#</span><span style={head}>REPS</span><span style={head}>KG</span><span style={head}>{intMode.toUpperCase()}</span><span style={head}>DESC</span><span style={head}>TIPO</span><span />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
        {sets.map((s, i) => {
          const isTime = s.kind === 'time' || s.kind === 'iso'
          return (
            <div key={i} style={{ display: 'grid', gridTemplateColumns: cols, gap: 5, alignItems: 'center' }}>
              <span style={{ fontSize: 11, fontWeight: 700, textAlign: 'center', color: s.kind === 'approach' ? mut(0.4) : mut(0.7) }}>{s.kind === 'approach' ? 'AP' : i + 1}</span>
              {isTime ? (
                <input value={s.secs} onChange={(e) => onSet(i, { secs: e.target.value })} inputMode="numeric" placeholder="seg" style={{ ...inp, gridColumn: 'span 1' }} />
              ) : (
                <input value={s.repsMin && s.repsMax ? `${s.repsMin}-${s.repsMax}` : s.reps} onChange={(e) => { const v = e.target.value; const m = v.match(/^(\d+)\s*-\s*(\d+)$/); if (m) onSet(i, { repsMin: m[1], repsMax: m[2], reps: '' }); else onSet(i, { reps: v.replace(/[^\d]/g, ''), repsMin: '', repsMax: '' }) }} inputMode="numeric" placeholder="8 o 6-8" style={inp} />
              )}
              <input value={s.weight} onChange={(e) => onSet(i, { weight: e.target.value })} inputMode="decimal" placeholder="kg" style={inp} />
              <input value={intMode === 'rir' ? s.rir : s.rpe} onChange={(e) => onSet(i, intMode === 'rir' ? { rir: e.target.value } : { rpe: e.target.value })} inputMode="decimal" placeholder={intMode} style={inp} />
              <input value={s.rest} onChange={(e) => onSet(i, { rest: e.target.value })} inputMode="numeric" placeholder="s" style={inp} />
              <select value={s.kind} onChange={(e) => onSet(i, { kind: e.target.value as SetKind })} style={{ ...inp, padding: '7px 2px', fontSize: 10.5, colorScheme: 'dark' }}>
                {KIND_LABELS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
              </select>
              <button onClick={() => onDelSet(i)} style={{ background: 'none', border: 'none', color: mut(0.35), cursor: 'pointer', fontSize: 13, padding: 0 }}>✕</button>
            </div>
          )
        })}
      </div>
      <button onClick={onAddSet} style={{ width: '100%', marginTop: 8, background: 'none', border: '1px dashed rgba(255,255,255,0.14)', borderRadius: 9, padding: 8, color: mut(0.6), fontFamily: 'inherit', fontSize: 11.5, fontWeight: 600, cursor: 'pointer' }}>+ Añadir serie</button>
    </div>
  )
}
