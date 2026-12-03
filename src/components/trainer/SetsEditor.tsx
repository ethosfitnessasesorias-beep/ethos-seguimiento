import { useEffect, useState } from 'react'
import { colors, mut } from '../../theme'
import { TECHNIQUES, TECHNIQUE_INFO, type SetDetail, type SetKind, type Technique } from '../../lib/routineContract'

// Editor de las series de un ejercicio. Trabaja sobre un formato neutro
// (strings en los inputs) para que valga tanto en la revisión previa
// (rutina en memoria) como en una rutina ya guardada (filas de la BD).
//
// Reparto de responsabilidades:
//   · Técnica del EJERCICIO  → superserie, tempo, parciales, al fallo…
//   · TDAI por SERIE         → drop set, myo-reps, rest-pause, cluster.
// Así una superserie y unos myo-reps pueden convivir, y cambiar una cosa no
// borra la otra.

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

// Técnicas de alta intensidad: viven en una SERIE concreta.
export type TdaiKey = 'drops' | 'myoreps' | 'rest_pause' | 'cluster'
export const TDAI: { key: TdaiKey; label: string }[] = [
  { key: 'drops', label: 'Drop set' },
  { key: 'myoreps', label: 'Myo-reps' },
  { key: 'rest_pause', label: 'Rest-pause' },
  { key: 'cluster', label: 'Cluster' },
]

// Las de intensidad ya no se eligen en el ejercicio: se eligen por serie.
const PER_SET_TECHNIQUES: Technique[] = ['dropset', 'myoreps', 'rest_pause', 'cluster']

const TDAI_TECHNIQUE: Record<TdaiKey, Technique> = { drops: 'dropset', myoreps: 'myoreps', rest_pause: 'rest_pause', cluster: 'cluster' }

/** Técnicas de intensidad presentes en las series de un ejercicio (sin repetir). */
export function tdaiTechniques(sets: { detail?: SetDetail | null }[]): Technique[] {
  const out: Technique[] = []
  for (const s of sets) {
    const k = tdaiOf(s.detail)
    if (k && !out.includes(TDAI_TECHNIQUE[k])) out.push(TDAI_TECHNIQUE[k])
  }
  return out
}

export function tdaiOf(detail: SetDetail | null | undefined): TdaiKey | '' {
  const d = (detail ?? {}) as Record<string, unknown>
  if (d.drops) return 'drops'
  if (d.myoreps) return 'myoreps'
  if (d.rest_pause) return 'rest_pause'
  if (d.cluster) return 'cluster'
  return ''
}

function defaultDetail(k: TdaiKey): SetDetail {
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

// Campo de repeticiones: "10" o un rango "8-12". Guarda su propio texto
// mientras se escribe, para que un valor a medias ("8-") no se pierda.
function RepsInput({ set, onCommit }: { set: EditSet; onCommit: (patch: Partial<EditSet>) => void }) {
  const shown = set.repsMin && set.repsMax ? `${set.repsMin}-${set.repsMax}` : set.reps
  const [txt, setTxt] = useState(shown)
  const [focused, setFocused] = useState(false)
  useEffect(() => { if (!focused) setTxt(shown) }, [shown, focused])
  const change = (raw: string) => {
    const v = raw.replace(/[^\d\-\s]/g, '')
    setTxt(v)
    const range = v.match(/^(\d+)\s*-\s*(\d+)$/)
    if (range) onCommit({ repsMin: range[1], repsMax: range[2], reps: '' })
    else if (/^\d+$/.test(v.trim())) onCommit({ reps: v.trim(), repsMin: '', repsMax: '' })
    else if (v.trim() === '') onCommit({ reps: '', repsMin: '', repsMax: '' })
    // "8-" a medias: se espera a que termine de escribir
  }
  return <input value={txt} onChange={(e) => change(e.target.value)} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} placeholder="8 o 6-8" style={inp} />
}

export default function SetsEditor({ sets, technique, intMode, notes, onSet, onAddSet, onDelSet, onTechnique, onNotes }: {
  sets: EditSet[]
  technique: Technique
  intMode: 'rir' | 'rpe'
  notes?: string
  onSet: (idx: number, patch: Partial<EditSet>) => void
  onAddSet: () => void
  onDelSet: (idx: number) => void
  onTechnique: (t: Technique) => void
  onNotes?: (v: string) => void
}) {
  const [open, setOpen] = useState<number | null>(null)
  const cols = '20px 1fr 0.9fr 0.9fr 0.9fr 1fr 0.95fr 22px'

  // Opciones de técnica del ejercicio: sin las de intensidad (van por serie).
  // Si la rutina traía una de ellas, se deja visible para poder cambiarla.
  const techOptions = TECHNIQUES.filter((t) => !PER_SET_TECHNIQUES.includes(t) || t === technique)

  const setTdai = (i: number, k: TdaiKey | '') => {
    onSet(i, { detail: k === '' ? {} : defaultDetail(k) })
    if (k !== '') setOpen(i)
  }

  const patchDetail = (i: number, fn: (d: SetDetail) => void) => {
    const copy = JSON.parse(JSON.stringify(sets[i].detail ?? {})) as SetDetail
    fn(copy)
    onSet(i, { detail: copy })
  }

  return (
    <div style={{ background: colors.surface1, borderRadius: 12, padding: '10px 10px 8px', marginTop: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 11, color: mut(0.5), fontWeight: 600 }}>Técnica del ejercicio</span>
        <select value={technique} onChange={(e) => onTechnique(e.target.value as Technique)} style={{ background: colors.surface2, border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: '6px 8px', color: colors.text, fontFamily: 'inherit', fontSize: 12, fontWeight: 600, outline: 'none', colorScheme: 'dark' }}>
          {techOptions.map((t) => <option key={t} value={t}>{TECHNIQUE_INFO[t].label}{PER_SET_TECHNIQUES.includes(t) ? ' (ahora va por serie)' : ''}</option>)}
        </select>
      </div>
      <div style={{ fontSize: 10.5, color: mut(0.42), marginBottom: 9, lineHeight: 1.4 }}>
        Las técnicas de alta intensidad se eligen <b style={{ color: mut(0.6) }}>en la columna TDAI de cada serie</b>, no aquí. Así puedes tener una superserie y, además, myo-reps solo en la última.
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: cols, gap: 4, padding: '0 2px 6px' }}>
        <span style={head}>#</span><span style={head}>REPS</span><span style={head}>KG</span><span style={head}>{intMode.toUpperCase()}</span><span style={head}>DESC</span><span style={head}>TDAI</span><span style={head}>TIPO</span><span />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        {sets.map((s, i) => {
          const isTime = s.kind === 'time' || s.kind === 'iso'
          const k = tdaiOf(s.detail)
          const isOpen = open === i
          return (
            <div key={i} style={{ background: k || isOpen ? 'rgba(245,166,35,0.06)' : 'transparent', borderRadius: 9, padding: k || isOpen ? '4px 3px' : 0 }}>
              <div style={{ display: 'grid', gridTemplateColumns: cols, gap: 4, alignItems: 'center' }}>
                <span style={{ fontSize: 11, fontWeight: 700, textAlign: 'center', color: s.kind === 'approach' ? mut(0.4) : mut(0.7) }}>{s.kind === 'approach' ? 'AP' : i + 1}</span>
                {isTime ? (
                  <input value={s.secs} onChange={(e) => onSet(i, { secs: e.target.value })} inputMode="numeric" placeholder="seg" style={inp} />
                ) : (
                  <RepsInput set={s} onCommit={(patch) => onSet(i, patch)} />
                )}
                <input value={s.weight} onChange={(e) => onSet(i, { weight: e.target.value })} inputMode="decimal" placeholder="kg" style={inp} />
                <input value={intMode === 'rir' ? s.rir : s.rpe} onChange={(e) => onSet(i, intMode === 'rir' ? { rir: e.target.value } : { rpe: e.target.value })} inputMode="decimal" placeholder={intMode} style={inp} />
                <input value={s.rest} onChange={(e) => onSet(i, { rest: e.target.value })} inputMode="numeric" placeholder="s" style={inp} />
                <select value={k} onChange={(e) => setTdai(i, e.target.value as TdaiKey | '')} title="Técnica de alta intensidad de esta serie" style={{ ...inp, padding: '7px 2px', fontSize: 10.5, colorScheme: 'dark', color: k ? '#f5a623' : mut(0.45), borderColor: k ? 'rgba(245,166,35,0.45)' : 'rgba(255,255,255,0.08)', fontWeight: 700 }}>
                  <option value="">—</option>
                  {TDAI.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
                </select>
                <select value={s.kind} onChange={(e) => onSet(i, { kind: e.target.value as SetKind })} style={{ ...inp, padding: '7px 2px', fontSize: 10.5, colorScheme: 'dark' }}>
                  {KIND_LABELS.map((kk) => <option key={kk.key} value={kk.key}>{kk.label}</option>)}
                </select>
                <button onClick={() => setOpen(isOpen ? null : i)} title="Ajustes, tempo y nota de esta serie" style={{ background: 'none', border: 'none', color: isOpen ? colors.accent : mut(0.35), cursor: 'pointer', fontSize: 13, padding: 0, fontWeight: 700 }}>{isOpen ? '▾' : '⋯'}</button>
              </div>

              {isOpen && (
                <div style={{ padding: '9px 4px 5px', display: 'flex', flexDirection: 'column', gap: 9 }}>
                  {k === 'myoreps' && s.detail.myoreps && (
                    <div style={{ display: 'flex', gap: 9, alignItems: 'center', flexWrap: 'wrap' }}>
                      <span style={{ ...miniLbl, color: '#f5a623' }}>MYO-REPS</span>
                      <span style={miniLbl}>Mini-series</span>
                      <input value={String(s.detail.myoreps.mini_sets ?? '')} onChange={(e) => patchDetail(i, (dd) => { dd.myoreps!.mini_sets = n(e.target.value) ?? 0 })} inputMode="numeric" style={mini} />
                      <span style={miniLbl}>Reps c/u</span>
                      <input value={String(s.detail.myoreps.reps_per_mini ?? '')} onChange={(e) => patchDetail(i, (dd) => { dd.myoreps!.reps_per_mini = n(e.target.value) ?? 0 })} inputMode="numeric" style={mini} />
                      <span style={miniLbl}>Pausa (s)</span>
                      <input value={String(s.detail.myoreps.pause_s ?? '')} onChange={(e) => patchDetail(i, (dd) => { dd.myoreps!.pause_s = n(e.target.value) ?? 0 })} inputMode="numeric" style={mini} />
                    </div>
                  )}
                  {k === 'rest_pause' && s.detail.rest_pause && (
                    <div style={{ display: 'flex', gap: 9, alignItems: 'center', flexWrap: 'wrap' }}>
                      <span style={{ ...miniLbl, color: '#f5a623' }}>REST-PAUSE</span>
                      <span style={miniLbl}>Pausas</span>
                      <input value={String(s.detail.rest_pause.pauses ?? '')} onChange={(e) => patchDetail(i, (dd) => { dd.rest_pause!.pauses = n(e.target.value) ?? 0 })} inputMode="numeric" style={mini} />
                      <span style={miniLbl}>Duración (s)</span>
                      <input value={String(s.detail.rest_pause.pause_s ?? '')} onChange={(e) => patchDetail(i, (dd) => { dd.rest_pause!.pause_s = n(e.target.value) ?? 0 })} inputMode="numeric" style={mini} />
                    </div>
                  )}
                  {k === 'cluster' && s.detail.cluster && (
                    <div style={{ display: 'flex', gap: 9, alignItems: 'center', flexWrap: 'wrap' }}>
                      <span style={{ ...miniLbl, color: '#f5a623' }}>CLUSTER</span>
                      <span style={miniLbl}>Bloques</span>
                      <input value={String(s.detail.cluster.blocks ?? '')} onChange={(e) => patchDetail(i, (dd) => { dd.cluster!.blocks = n(e.target.value) ?? 0 })} inputMode="numeric" style={mini} />
                      <span style={miniLbl}>Reps/bloque</span>
                      <input value={String(s.detail.cluster.reps_per_block ?? '')} onChange={(e) => patchDetail(i, (dd) => { dd.cluster!.reps_per_block = n(e.target.value) ?? 0 })} inputMode="numeric" style={mini} />
                      <span style={miniLbl}>Pausa (s)</span>
                      <input value={String(s.detail.cluster.pause_s ?? '')} onChange={(e) => patchDetail(i, (dd) => { dd.cluster!.pause_s = n(e.target.value) ?? 0 })} inputMode="numeric" style={mini} />
                    </div>
                  )}
                  {k === 'drops' && s.detail.drops && (
                    <div style={{ display: 'flex', gap: 7, alignItems: 'center', flexWrap: 'wrap' }}>
                      <span style={{ ...miniLbl, color: '#f5a623' }}>DROP SET</span>
                      <span style={miniLbl}>Caídas</span>
                      {s.detail.drops.map((dr, di) => (
                        <span key={di} style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                          <input value={dr.target_weight != null ? String(dr.target_weight) : ''} onChange={(e) => patchDetail(i, (dd) => { dd.drops![di].target_weight = n(e.target.value) })} inputMode="decimal" placeholder="kg" style={mini} />
                          <span style={{ fontSize: 10, color: mut(0.4) }}>×</span>
                          <input value={dr.reps != null ? String(dr.reps) : ''} onChange={(e) => patchDetail(i, (dd) => { dd.drops![di].reps = n(e.target.value) })} inputMode="numeric" placeholder="reps" style={mini} />
                          <button onClick={() => patchDetail(i, (dd) => { dd.drops!.splice(di, 1) })} style={{ background: 'none', border: 'none', color: mut(0.35), cursor: 'pointer', fontSize: 11, padding: 0 }}>✕</button>
                        </span>
                      ))}
                      <button onClick={() => patchDetail(i, (dd) => { (dd.drops ??= []).push({ reps: null, target_weight: null }) })} style={{ background: 'none', border: '1px dashed rgba(255,255,255,0.2)', color: mut(0.5), borderRadius: 7, padding: '3px 8px', fontFamily: 'inherit', fontSize: 11, cursor: 'pointer' }}>+ caída</button>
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
      {(() => {
        // Explicación de cada técnica en uso: la del ejercicio y las TDAI de sus series.
        const used: { t: Technique; where: string }[] = []
        if (technique !== 'normal' && !PER_SET_TECHNIQUES.includes(technique)) used.push({ t: technique, where: 'todo el ejercicio' })
        for (const o of TDAI) {
          const idx = sets.map((s, i) => (tdaiOf(s.detail) === o.key ? i + 1 : 0)).filter(Boolean)
          if (idx.length) used.push({ t: TDAI_TECHNIQUE[o.key], where: idx.length === sets.length ? 'todas las series' : `serie${idx.length > 1 ? 's' : ''} ${idx.join(', ')}` })
        }
        if (!used.length) return null
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 10 }}>
            {used.map(({ t, where }) => {
              const info = TECHNIQUE_INFO[t]
              return (
                <div key={t} style={{ background: `${info.color}12`, border: `1px solid ${info.color}45`, borderRadius: 9, padding: '7px 10px' }}>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: info.color }}>{info.label} <span style={{ color: mut(0.5), fontWeight: 600 }}>· {where}</span></div>
                  {info.desc && <div style={{ fontSize: 11, color: mut(0.65), marginTop: 2, lineHeight: 1.4 }}>{info.desc}</div>}
                </div>
              )
            })}
            <div style={{ fontSize: 10, color: mut(0.38) }}>Así se lo explica la app al cliente.</div>
          </div>
        )
      })()}
      <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
        <button onClick={onAddSet} style={{ flex: 1, background: 'none', border: '1px dashed rgba(255,255,255,0.14)', borderRadius: 9, padding: 8, color: mut(0.6), fontFamily: 'inherit', fontSize: 11.5, fontWeight: 600, cursor: 'pointer' }}>+ Añadir serie</button>
        {sets.length > 0 && <button onClick={() => onDelSet(sets.length - 1)} style={{ background: 'none', border: '1px dashed rgba(255,255,255,0.14)', borderRadius: 9, padding: '8px 12px', color: mut(0.5), fontFamily: 'inherit', fontSize: 11.5, fontWeight: 600, cursor: 'pointer' }}>− Quitar última</button>}
      </div>
      {onNotes && (
        <div style={{ marginTop: 10 }}>
          <div style={{ ...miniLbl, marginBottom: 4 }}>Nota del ejercicio (la ve el cliente arriba, como “Tu entrenador”)</div>
          <textarea value={notes ?? ''} onChange={(e) => onNotes(e.target.value)} placeholder="Indicaciones de técnica, qué vigilar…" style={{ width: '100%', minHeight: 54, resize: 'vertical', background: colors.surface2, border: '1px solid rgba(255,255,255,0.08)', borderRadius: 9, padding: '8px 10px', color: colors.text, fontFamily: 'inherit', fontSize: 12, lineHeight: 1.45, outline: 'none', display: 'block' }} />
        </div>
      )}
    </div>
  )
}
