import { useMemo, useState } from 'react'
import { colors, mut } from '../../theme'
import { createExercise, groupLabel, MUSCLE_GROUPS, normalizeGroup, resolveExercise, youtubeId, type Exercise } from '../../lib/exercises'
import ExerciseMedia from '../ExerciseMedia'
import Modal from '../Modal'

// Buscador para asignar/crear el ejercicio de un item pautado. El nombre
// elegido se guarda como alias (lo hace quien llama), así que la próxima
// vez el reconocimiento es exacto.

export default function ExercisePicker({ catalog, rawName, muscleGroup, onPick, onCreated, onClose }: {
  catalog: Exercise[]; rawName: string; muscleGroup: string | null
  onPick: (id: string) => void; onCreated: (ex: Exercise) => void; onClose: () => void
}) {
  const [q, setQ] = useState(rawName)
  const [groupFilter, setGroupFilter] = useState<string | null>(normalizeGroup(muscleGroup))
  const [creating, setCreating] = useState(false)
  const [newName, setNewName] = useState(rawName)
  const [newGroup, setNewGroup] = useState(normalizeGroup(muscleGroup) ?? 'otro')
  const [newUrl, setNewUrl] = useState('')
  const [busy, setBusy] = useState(false)

  const results = useMemo(() => {
    const pool = groupFilter ? catalog.filter((e) => normalizeGroup(e.muscle_group) === groupFilter) : catalog
    const term = q.trim()
    if (!term) return pool.slice(0, 60)
    const r = resolveExercise(term, pool)
    const byId = new Map(pool.map((e) => [e.id, e]))
    const ranked = r.options.map((o) => byId.get(o.candidate.id)).filter(Boolean) as Exercise[]
    const low = term.toLowerCase()
    const extra = pool.filter((e) => !ranked.includes(e) && (e.name.toLowerCase().includes(low) || e.aliases.some((a) => a.toLowerCase().includes(low))))
    return [...ranked, ...extra].slice(0, 60)
  }, [q, catalog, groupFilter])

  const create = async () => {
    if (!newName.trim()) return
    setBusy(true)
    try {
      const vid = youtubeId(newUrl)
      const media = vid ? { source: 'youtube' as const, path: vid } : { source: 'none' as const, path: null }
      const ex = await createExercise(newName, newGroup, media, rawName)
      onCreated(ex)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title="Elegir ejercicio" onClose={onClose}>
      <div style={{ fontSize: 12, color: mut(0.5), marginBottom: 10 }}>Pautado como <span style={{ color: colors.text, fontWeight: 600 }}>“{rawName}”</span>. Elige el del catálogo o crea uno nuevo.</div>
      {!creating ? (
        <>
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar ejercicio…" style={{ width: '100%', background: colors.surface2, border: '1px solid rgba(255,255,255,0.1)', borderRadius: 11, padding: '11px 13px', color: colors.text, fontFamily: 'inherit', fontSize: 13.5, outline: 'none', marginBottom: 8 }} />
          <div className="om-scroll" style={{ display: 'flex', gap: 5, overflowX: 'auto', marginBottom: 10, paddingBottom: 3 }}>
            <button onClick={() => setGroupFilter(null)} style={{ flex: 'none', background: !groupFilter ? colors.accent : colors.surface2, color: !groupFilter ? '#fff' : mut(0.6), border: `1px solid ${!groupFilter ? colors.accent : 'rgba(255,255,255,0.08)'}`, borderRadius: 999, padding: '6px 12px', fontFamily: 'inherit', fontSize: 11.5, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>Todos</button>
            {MUSCLE_GROUPS.map((g) => (
              <button key={g} onClick={() => setGroupFilter(g === groupFilter ? null : g)} style={{ flex: 'none', background: g === groupFilter ? colors.accent : colors.surface2, color: g === groupFilter ? '#fff' : mut(0.6), border: `1px solid ${g === groupFilter ? colors.accent : 'rgba(255,255,255,0.08)'}`, borderRadius: 999, padding: '6px 12px', fontFamily: 'inherit', fontSize: 11.5, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>{groupLabel(g)}</button>
            ))}
          </div>
          <div style={{ maxHeight: 340, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }} className="om-scroll">
            {results.map((e) => (
              <button key={e.id} onClick={() => onPick(e.id)} style={{ display: 'flex', alignItems: 'center', gap: 11, background: colors.surface2, border: '1px solid rgba(255,255,255,0.06)', borderRadius: 11, padding: 8, cursor: 'pointer', fontFamily: 'inherit', color: colors.text, textAlign: 'left' }}>
                <div style={{ width: 58, flex: 'none' }}><ExerciseMedia exercise={e} height={42} radius={7} /></div>
                <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 13, fontWeight: 600 }}>{e.name}</div><div style={{ fontSize: 10.5, color: mut(0.45), marginTop: 2 }}>{groupLabel(e.muscle_group)}{e.media_source === 'none' ? ' · sin demostración' : ''}</div></div>
              </button>
            ))}
            {results.length === 0 && <div style={{ fontSize: 12.5, color: mut(0.4), padding: 14, textAlign: 'center' }}>Nada en el catálogo. Crea uno nuevo.</div>}
          </div>
          <button onClick={() => setCreating(true)} style={{ width: '100%', marginTop: 10, background: 'none', border: '1px dashed rgba(255,255,255,0.18)', color: mut(0.65), borderRadius: 11, padding: 12, fontFamily: 'inherit', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>+ Crear ejercicio nuevo</button>
        </>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label style={{ fontSize: 11.5, color: mut(0.55) }}>Nombre<input value={newName} onChange={(e) => setNewName(e.target.value)} style={{ width: '100%', marginTop: 5, background: colors.surface2, border: '1px solid rgba(255,255,255,0.1)', borderRadius: 10, padding: '11px 12px', color: colors.text, fontFamily: 'inherit', fontSize: 13.5, outline: 'none' }} /></label>
          <label style={{ fontSize: 11.5, color: mut(0.55) }}>Grupo muscular
            <select value={newGroup} onChange={(e) => setNewGroup(e.target.value)} style={{ width: '100%', marginTop: 5, background: colors.surface2, border: '1px solid rgba(255,255,255,0.1)', borderRadius: 10, padding: '11px 12px', color: colors.text, fontFamily: 'inherit', fontSize: 13.5, outline: 'none', colorScheme: 'dark' }}>
              {MUSCLE_GROUPS.map((g) => <option key={g} value={g}>{groupLabel(g)}</option>)}
            </select>
          </label>
          <label style={{ fontSize: 11.5, color: mut(0.55) }}>Vídeo de YouTube (opcional)<input value={newUrl} onChange={(e) => setNewUrl(e.target.value)} placeholder="https://youtu.be/…" style={{ width: '100%', marginTop: 5, background: colors.surface2, border: '1px solid rgba(255,255,255,0.1)', borderRadius: 10, padding: '11px 12px', color: colors.text, fontFamily: 'inherit', fontSize: 13, outline: 'none' }} /></label>
          <div style={{ fontSize: 11, color: mut(0.4), lineHeight: 1.4 }}>Si no pones vídeo, el cliente verá un marcador y podrás añadir la demostración más adelante.</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={() => setCreating(false)} style={{ flex: 1, background: colors.surface2, border: '1px solid rgba(255,255,255,0.1)', color: colors.text, borderRadius: 11, padding: 12, fontFamily: 'inherit', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>Volver</button>
            <button onClick={create} disabled={busy || !newName.trim()} style={{ flex: 2, background: colors.accent, border: 'none', color: '#fff', borderRadius: 11, padding: 12, fontFamily: 'inherit', fontSize: 13, fontWeight: 700, cursor: 'pointer', opacity: busy ? 0.6 : 1 }}>{busy ? 'Creando…' : 'Crear y asignar'}</button>
          </div>
        </div>
      )}
    </Modal>
  )
}
