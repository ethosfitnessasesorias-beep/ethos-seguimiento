import { useEffect, useMemo, useState } from 'react'
import { colors, mut } from '../../theme'
import { createExercise, fetchFullLibrary, groupLabel, MUSCLE_GROUPS, normalizeGroup, resolveExercise, youtubeId, type Exercise, type LibraryItem } from '../../lib/exercises'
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
  // Biblioteca completa (1323) a demanda.
  const [scope, setScope] = useState<'catalog' | 'library'>('catalog')
  const [lib, setLib] = useState<LibraryItem[] | null>(null)
  const [libErr, setLibErr] = useState(false)
  const [picking, setPicking] = useState<string | null>(null) // media_path en curso

  useEffect(() => {
    if (scope !== 'library' || lib) return
    setLibErr(false)
    fetchFullLibrary().then(setLib).catch(() => setLibErr(true))
  }, [scope, lib])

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

  // La biblioteca se trata como pseudo-ejercicios para reusar el buscador difuso.
  const libPseudo = useMemo<Exercise[]>(() => (lib ?? []).map((l, i) => ({
    id: `lib:${i}`, name: l.name, aliases: [], muscle_group: l.muscle_group, equipment: null,
    slug: l.slug, media_source: 'repo', media_path: l.media_path, created_by: null, created_at: '',
  })), [lib])

  const libResults = useMemo(() => {
    const pool = groupFilter ? libPseudo.filter((e) => e.muscle_group === groupFilter) : libPseudo
    const term = q.trim()
    if (!term) return pool.slice(0, 80)
    const r = resolveExercise(term, pool)
    const byId = new Map(pool.map((e) => [e.id, e]))
    const ranked = r.options.map((o) => byId.get(o.candidate.id)).filter(Boolean) as Exercise[]
    const low = term.toLowerCase()
    const extra = pool.filter((e) => !ranked.includes(e) && e.name.toLowerCase().includes(low))
    return [...ranked, ...extra].slice(0, 80)
  }, [q, libPseudo, groupFilter])

  const pickFromLibrary = async (e: Exercise) => {
    setPicking(e.media_path)
    try {
      const ex = await createExercise(e.name, e.muscle_group, { source: 'repo', path: e.media_path }, rawName)
      onCreated(ex)
    } finally {
      setPicking(null)
    }
  }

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
      <div style={{ fontSize: 12, color: mut(0.5), marginBottom: 10 }}>{rawName ? <>Pautado como <span style={{ color: colors.text, fontWeight: 600 }}>“{rawName}”</span>. </> : null}Elige el del catálogo o crea uno nuevo.</div>
      {!creating ? (
        <>
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar ejercicio…" style={{ width: '100%', background: colors.surface2, border: '1px solid rgba(255,255,255,0.1)', borderRadius: 11, padding: '11px 13px', color: colors.text, fontFamily: 'inherit', fontSize: 13.5, outline: 'none', marginBottom: 8 }} />
          <div className="om-scroll" style={{ display: 'flex', gap: 5, overflowX: 'auto', marginBottom: 10, paddingBottom: 3 }}>
            <button onClick={() => setGroupFilter(null)} style={{ flex: 'none', background: !groupFilter ? colors.accent : colors.surface2, color: !groupFilter ? '#fff' : mut(0.6), border: `1px solid ${!groupFilter ? colors.accent : 'rgba(255,255,255,0.08)'}`, borderRadius: 999, padding: '6px 12px', fontFamily: 'inherit', fontSize: 11.5, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>Todos</button>
            {MUSCLE_GROUPS.map((g) => (
              <button key={g} onClick={() => setGroupFilter(g === groupFilter ? null : g)} style={{ flex: 'none', background: g === groupFilter ? colors.accent : colors.surface2, color: g === groupFilter ? '#fff' : mut(0.6), border: `1px solid ${g === groupFilter ? colors.accent : 'rgba(255,255,255,0.08)'}`, borderRadius: 999, padding: '6px 12px', fontFamily: 'inherit', fontSize: 11.5, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>{groupLabel(g)}</button>
            ))}
          </div>
          {scope === 'catalog' ? (
            <div style={{ maxHeight: 300, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }} className="om-scroll">
              {results.map((e) => (
                <button key={e.id} onClick={() => onPick(e.id)} style={{ display: 'flex', alignItems: 'center', gap: 11, background: colors.surface2, border: '1px solid rgba(255,255,255,0.06)', borderRadius: 11, padding: 8, cursor: 'pointer', fontFamily: 'inherit', color: colors.text, textAlign: 'left' }}>
                  <div style={{ width: 58, flex: 'none' }}><ExerciseMedia exercise={e} height={42} radius={7} /></div>
                  <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 13, fontWeight: 600 }}>{e.name}</div><div style={{ fontSize: 10.5, color: mut(0.45), marginTop: 2 }}>{groupLabel(e.muscle_group)}{e.media_source === 'none' ? ' · sin demostración' : ''}</div></div>
                </button>
              ))}
              {results.length === 0 && <div style={{ fontSize: 12.5, color: mut(0.4), padding: 14, textAlign: 'center' }}>Nada en tu catálogo. Busca en la biblioteca completa o crea uno nuevo.</div>}
            </div>
          ) : (
            <div style={{ maxHeight: 300, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }} className="om-scroll">
              {libErr && <div style={{ fontSize: 12.5, color: '#fbbf24', padding: 14, textAlign: 'center' }}>No se pudo cargar la biblioteca. Revisa la conexión. <button onClick={() => { setLib(null); setLibErr(false) }} style={{ background: 'none', border: 'none', color: colors.accent, cursor: 'pointer', fontFamily: 'inherit', fontSize: 12.5, fontWeight: 700, textDecoration: 'underline' }}>Reintentar</button></div>}
              {!lib && !libErr && <div style={{ fontSize: 12.5, color: mut(0.4), padding: 14, textAlign: 'center' }}>Cargando biblioteca (1323 ejercicios)…</div>}
              {lib && libResults.map((e) => (
                <button key={e.id} onClick={() => pickFromLibrary(e)} disabled={!!picking} style={{ display: 'flex', alignItems: 'center', gap: 11, background: colors.surface2, border: '1px solid rgba(255,255,255,0.06)', borderRadius: 11, padding: 8, cursor: picking ? 'default' : 'pointer', fontFamily: 'inherit', color: colors.text, textAlign: 'left', opacity: picking && picking !== e.media_path ? 0.5 : 1 }}>
                  <div style={{ width: 58, flex: 'none' }}><ExerciseMedia exercise={e} height={42} radius={7} /></div>
                  <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 13, fontWeight: 600 }}>{e.name}</div><div style={{ fontSize: 10.5, color: mut(0.45), marginTop: 2 }}>{groupLabel(e.muscle_group)}{picking === e.media_path ? ' · añadiendo…' : ''}</div></div>
                </button>
              ))}
              {lib && libResults.length === 0 && <div style={{ fontSize: 12.5, color: mut(0.4), padding: 14, textAlign: 'center' }}>Sin resultados en la biblioteca.</div>}
            </div>
          )}
          <button onClick={() => setScope((s) => (s === 'catalog' ? 'library' : 'catalog'))} style={{ width: '100%', marginTop: 10, background: scope === 'library' ? colors.surface2 : 'rgba(219,24,9,0.08)', border: `1px solid ${scope === 'library' ? 'rgba(255,255,255,0.12)' : 'rgba(219,24,9,0.3)'}`, color: scope === 'library' ? mut(0.7) : colors.accent, borderRadius: 11, padding: 11, fontFamily: 'inherit', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}>
            {scope === 'catalog' ? '🔍 Buscar en toda la biblioteca (1323 ejercicios)' : '‹ Volver a tu catálogo'}
          </button>
          <button onClick={() => setCreating(true)} style={{ width: '100%', marginTop: 8, background: 'none', border: '1px dashed rgba(255,255,255,0.18)', color: mut(0.65), borderRadius: 11, padding: 12, fontFamily: 'inherit', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>+ Crear ejercicio nuevo</button>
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
