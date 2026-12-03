import { useState } from 'react'
import { colors, mut } from '../../theme'
import { TECHNIQUES, TECHNIQUE_INFO, type SetDetail, type SetKind, type Technique } from '../../lib/routineContract'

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
  detail: SetDetail
  notes: string
}

export const KIND_LABELS: { key: SetKind; label: string }[] = [
  { key: 'normal', label: 'Normal' },
  { key: 'approach', label: 'Aproximación' },
  { key: 'amrap', label: 'AMRAP' },
  { key: 'time', label: 'Por tiempo' },
  { key: 'iso', label: 'Isométrico' },
]

// Técnicas cuyo trabajo extra vive en una SERIE concreta, no en el ejercicio.
type DetailKey = 'drops' | 'myoreps' | 'rest_pause' | 'cluster'
const DETAIL_KEY: Partial<Record<Technique, DetailKey>> = {
  dropset: 'drops', myoreps: 'myoreps', rest_pause: 'rest_pause', cluster: 'cluster',
}
const DETAIL_LABEL: Record<DetailKey, string> = {
  drops: 'Drop set', myoreps: 'Myo-reps', rest_pause: 'Rest-pause', cluster: 'Cluster',
}

function defaultDetail(k: DetailKey): SetDetail {
  switch (k) {
    case 'drops': return { drops: [{ reps: null, target_weight: null }] }
    case 'myoreps': return { myoreps: { mini_sets: 3, reps_per_mini: 4, pause_s: 15 } }
    case 'rest_pause': return { rest_pause: { pauses: 2, pause_s: 15 } }
    case 'cluster': return { cluster: { blocks: 4, reps_per_block: 3, pause_s: 20 } }
  }
}

const inp: React.CSSProperties = { width: '100%', minWidth: 0, background: colors.surface2, border: '1px solid rgba(255,255,255,0.08)', borderRadius: 8, padding: '7px 4px', color: colors.text, fontFamily: 'inherit', fontSize: 12.5, fontWeight: 600, textAlign: 'center', outline: 'none' }
const head: React.CSSProperties = { fontSize: 9, fontWeight: 700, letterSpacing: 0.5, color: mut(0.4), textAlign: 'center' }
const mini: React.CSSProperties = { ...inp, width: 54, padding: '5px 2px', fontSize: 11.5 }
const miniLbl: React.CSSProperties = { fontSize: 10, color: mut(0.5), fontWeight: 600 }

const n = (v: string): number | null => (v.trim() === '' ? null : Number(v.replace(',', '.')))

export default function SetsEditor({ sets, technique, intMode, onSet, onAddSet, onDelSet, onTechnique }: {
  sets: EditSet[]
  technique: Technique
  intMode: 'rir' | 'rpe'
  onSet: (idx: number, patch: Partial<EditSet>) => void
  onAddSet: () => void
  onDelSet: (idx: number) => void
  onTechnique: (t: Technique) => void
}) {
  const [open, setOpen] = useState<number | null>(null)
  const dk = DETAIL_KEY[technique]
  const cols = '22px 1.1fr 1fr 1fr 1fr 0.9fr 24px 24px'

  // ¿En qué series se aplica de verdad la técnica?
  const applied = dk ? sets.map((s, i) => ((s.detail as Record<string, unknown>)[dk] ? i : -1)).filter((i) => i >= 0) : []
  const scopeText = !dk ? null
    : applied.length === 0 ? 'sin asignar a ninguna serie'
    : applied.length === sets.length ? 'en todas las series'
    : applied.length === 1 && applied[0] === sets.length - 1 ? 'solo en la última serie'
    : `solo en ${applied.length === 1 ? 'la serie' : 'las series'} ${applied.map((i) => i + 1).join(' y ')}`

  const toggleDetail = (i: number) => {
    if (!dk) return
    const has = !!(sets[i].detail as Record<string, unknown>)[dk]
    onSet(i, { detail: has ? {} : defaultDetail(dk) })
    if (!has) setOpen(i)
  }

  const patchDetail = (i: number, fn: (d: SetDetail) => void) => {
    const copy = JSON.parse(JSON.stringify(sets[i].detail ?? {})) as SetDetail
    fn(copy)
    onSet(i, { detail: copy })
  }

  return (
    <div style={{ background: colors.surface1, borderRadius: 12, padding: '10px 10px 8px', marginTop: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 11, color: mut(0.5), fontWeight: 600 }}>Técnica</span>
        <select value={technique} onChange={(e) => onTechnique(e.target.value as Technique)} style={{ background: colors.surface2, border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: '6px 8px', color: colors.text, fontFamily: 'inherit', fontSize: 12, fontWeight: 600, outline: 'none', colorScheme: 'dark' }}>
          {TECHNIQUES.map((t) => <option key={t} value={t}>{TECHNIQUE_INFO[t].label}</option>)}
        </select>
        {dk && (
          <span style={{ fontSize: 10.5, fontWeight: 700, color: applied.length === 0 ? '#fbbf24' : '#f5a623', background: applied.length === 0 ? 'rgba(245,158,11,0.12)' : 'rgba(245,166,35,0.12)', border: `1px solid ${applied.length === 0 ? 'rgba(245,158,11,0.4)' : 'rgba(245,166,35,0.35)'}`, borderRadius: 999, padding: '4px 9px' }}>
            {DETAIL_LABEL[dk]} · {scopeText}
          </span>
        )}
      </div>
      {dk && (
        <div style={{ fontSize: 10.5, color: mut(0.45), marginBottom: 9, lineHeight: 1.4 }}>
          Pulsa el ⚡ de una serie para aplicarle {DETAIL_LABEL[dk].toLowerCase()} y ajustar sus números. Lo normal es solo en la última.
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: cols, gap: 5, padding: '0 2px 6px' }}>
        <span style={head}>#</span><span style={head}>REPS</span><span style={head}>KG</span><span style={head}>{intMode.toUpperCase()}</span><span style={head}>DESC</span><span style={head}>TIPO</span><span style={head}>⚡</span><span />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
        {sets.map((s, i) => {
          const isTime = s.kind === 'time' || s.kind === 'iso'
          const has = dk ? !!(s.detail as Record<string, unknown>)[dk] : false
          const isOpen = open === i
          return (
            <div key={i} style={{ background: has || isOpen ? 'rgba(245,166,35,0.06)' : 'transparent', borderRadius: 9, padding: has || isOpen ? '4px 3px' : 0 }}>
              <div style={{ display: 'grid', gridTemplateColumns: cols, gap: 5, alignItems: 'center' }}>
                <span style={{ fontSize: 11, fontWeight: 700, textAlign: 'center', color: s.kind === 'approach' ? mut(0.4) : mut(0.7) }}>{s.kind === 'approach' ? 'AP' : i + 1}</span>
                {isTime ? (
                  <input value={s.secs} onChange={(e) => onSet(i, { secs: e.target.value })} inputMode="numeric" placeholder="seg" style={inp} />
                ) : (
                  <input value={s.repsMin && s.repsMax ? `${s.repsMin}-${s.repsMax}` : s.reps} onChange={(e) => { const v = e.target.value; const m = v.match(/^(\d+)\s*-\s*(\d+)$/); if (m) onSet(i, { repsMin: m[1], repsMax: m[2], reps: '' }); else onSet(i, { reps: v.replace(/[^\d]/g, ''), repsMin: '', repsMax: '' }) }} inputMode="numeric" placeholder="8 o 6-8" style={inp} />
                )}
                <input value={s.weight} onChange={(e) => onSet(i, { weight: e.target.value })} inputMode="decimal" placeholder="kg" style={inp} />
                <input value={intMode === 'rir' ? s.rir : s.rpe} onChange={(e) => onSet(i, intMode === 'rir' ? { rir: e.target.value } : { rpe: e.target.value })} inputMode="decimal" placeholder={intMode} style={inp} />
                <input value={s.rest} onChange={(e) => onSet(i, { rest: e.target.value })} inputMode="numeric" placeholder="s" style={inp} />
                <select value={s.kind} onChange={(e) => onSet(i, { kind: e.target.value as SetKind })} style={{ ...inp, padding: '7px 2px', fontSize: 10.5, colorScheme: 'dark' }}>
                  {KIND_LABELS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
                </select>
                {dk ? (
                  <button onClick={() => toggleDetail(i)} title={has ? `Quitar ${DETAIL_LABEL[dk].toLowerCase()} de esta serie` : `Aplicar ${DETAIL_LABEL[dk].toLowerCase()} a esta serie`} style={{ background: has ? '#f5a623' : 'none', border: `1px ${has ? 'solid' : 'dashed'} ${has ? '#f5a623' : 'rgba(255,255,255,0.18)'}`, borderRadius: 7, padding: '4px 0', color: has ? '#080808' : mut(0.4), fontFamily: 'inherit', fontSize: 11, fontWeight: 800, cursor: 'pointer' }}>⚡</button>
                ) : <span />}
                <button onClick={() => setOpen(isOpen ? null : i)} title="Tempo y nota de esta serie" style={{ background: 'none', border: 'none', color: isOpen ? colors.accent : mut(0.35), cursor: 'pointer', fontSize: 13, padding: 0, fontWeight: 700 }}>{isOpen ? '▾' : '⋯'}</button>
              </div>

              {isOpen && (
                <div style={{ padding: '9px 4px 5px', display: 'flex', flexDirection: 'column', gap: 9 }}>
                  {has && dk === 'myoreps' && s.detail.myoreps && (
                    <div style={{ display: 'flex', gap: 9, alignItems: 'center', flexWrap: 'wrap' }}>
                      <span style={miniLbl}>Mini-series</span>
                      <input value={String(s.detail.myoreps.mini_sets ?? '')} onChange={(e) => patchDetail(i, (d) => { d.myoreps!.mini_sets = n(e.target.value) ?? 0 })} inputMode="numeric" style={mini} />
                      <span style={miniLbl}>Reps c/u</span>
                      <input value={String(s.detail.myoreps.reps_per_mini ?? '')} onChange={(e) => patchDetail(i, (d) => { d.myoreps!.reps_per_mini = n(e.target.value) ?? 0 })} inputMode="numeric" style={mini} />
                      <span style={miniLbl}>Pausa (s)</span>
                      <input value={String(s.detail.myoreps.pause_s ?? '')} onChange={(e) => patchDetail(i, (d) => { d.myoreps!.pause_s = n(e.target.value) ?? 0 })} inputMode="numeric" style={mini} />
                    </div>
                  )}
                  {has && dk === 'rest_pause' && s.detail.rest_pause && (
                    <div style={{ display: 'flex', gap: 9, alignItems: 'center', flexWrap: 'wrap' }}>
                      <span style={miniLbl}>Pausas</span>
                      <input value={String(s.detail.rest_pause.pauses ?? '')} onChange={(e) => patchDetail(i, (d) => { d.rest_pause!.pauses = n(e.target.value) ?? 0 })} inputMode="numeric" style={mini} />
                      <span style={miniLbl}>Duración (s)</span>
                      <input value={String(s.detail.rest_pause.pause_s ?? '')} onChange={(e) => patchDetail(i, (d) => { d.rest_pause!.pause_s = n(e.target.value) ?? 0 })} inputMode="numeric" style={mini} />
                    </div>
                  )}
                  {has && dk === 'cluster' && s.detail.cluster && (
                    <div style={{ display: 'flex', gap: 9, alignItems: 'center', flexWrap: 'wrap' }}>
                      <span style={miniLbl}>Bloques</span>
                      <input value={String(s.detail.cluster.blocks ?? '')} onChange={(e) => patchDetail(i, (d) => { d.cluster!.blocks = n(e.target.value) ?? 0 })} inputMode="numeric" style={mini} />
                      <span style={miniLbl}>Reps/bloque</span>
                      <input value={String(s.detail.cluster.reps_per_block ?? '')} onChange={(e) => patchDetail(i, (d) => { d.cluster!.reps_per_block = n(e.target.value) ?? 0 })} inputMode="numeric" style={mini} />
                      <span style={miniLbl}>Pausa (s)</span>
                      <input value={String(s.detail.cluster.pause_s ?? '')} onChange={(e) => patchDetail(i, (d) => { d.cluster!.pause_s = n(e.target.value) ?? 0 })} inputMode="numeric" style={mini} />
                    </div>
                  )}
                  {has && dk === 'drops' && s.detail.drops && (
                    <div style={{ display: 'flex', gap: 7, alignItems: 'center', flexWrap: 'wrap' }}>
                      <span style={miniLbl}>Caídas</span>
                      {s.detail.drops.map((dr, di) => (
                        <span key={di} style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                          <input value={dr.target_weight != null ? String(dr.target_weight) : ''} onChange={(e) => patchDetail(i, (d) => { d.drops![di].target_weight = n(e.target.value) })} inputMode="decimal" placeholder="kg" style={mini} />
                          <span style={{ fontSize: 10, color: mut(0.4) }}>×</span>
                          <input value={dr.reps != null ? String(dr.reps) : ''} onChange={(e) => patchDetail(i, (d) => { d.drops![di].reps = n(e.target.value) })} inputMode="numeric" placeholder="reps" style={mini} />
                          <button onClick={() => patchDetail(i, (d) => { d.drops!.splice(di, 1); if (!d.drops!.length) delete d.drops })} style={{ background: 'none', border: 'none', color: mut(0.35), cursor: 'pointer', fontSize: 11, padding: 0 }}>✕</button>
                        </span>
                      ))}
                      <button onClick={() => patchDetail(i, (d) => { (d.drops ??= []).push({ reps: null, target_weight: null }) })} style={{ background: 'none', border: '1px dashed rgba(255,255,255,0.2)', color: mut(0.5), borderRadius: 7, padding: '3px 8px', fontFamily: 'inherit', fontSize: 11, cursor: 'pointer' }}>+</button>
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: 9, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span style={miniLbl}>Tempo</span>
                    <input value={s.tempo} onChange={(e) => onSet(i, { tempo: e.target.value })} placeholder="3-1-1-0" style={{ ...mini, width: 76 }} />
                  </div>
                  <div>
                    <div style={{ ...miniLbl, marginBottom: 4 }}>Nota de esta serie (la ve el cliente bajo la serie)</div>
                    <input value={s.notes} onChange={(e) => onSet(i, { notes: e.target.value })} placeholder="p. ej. Solo en esta: 3 mini-series de 4" style={{ ...inp, textAlign: 'left', padding: '7px 9px', fontSize: 12 }} />
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>
      <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
        <button onClick={onAddSet} style={{ flex: 1, background: 'none', border: '1px dashed rgba(255,255,255,0.14)', borderRadius: 9, padding: 8, color: mut(0.6), fontFamily: 'inherit', fontSize: 11.5, fontWeight: 600, cursor: 'pointer' }}>+ Añadir serie</button>
        {sets.length > 0 && <button onClick={() => onDelSet(sets.length - 1)} style={{ background: 'none', border: '1px dashed rgba(255,255,255,0.14)', borderRadius: 9, padding: '8px 12px', color: mut(0.5), fontFamily: 'inherit', fontSize: 11.5, fontWeight: 600, cursor: 'pointer' }}>− Quitar última</button>}
      </div>
    </div>
  )
}
