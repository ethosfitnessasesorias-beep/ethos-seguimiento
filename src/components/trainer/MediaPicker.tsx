import { useEffect, useMemo, useState } from 'react'
import { colors, mut } from '../../theme'
import { fetchFullLibrary, groupLabel, MUSCLE_GROUPS, normalizeGroup, resolveExercise, setExerciseMedia, setExercisePerfil, youtubeId, type Exercise, type LibraryItem, type MediaSource } from '../../lib/exercises'
import ExerciseMedia from '../ExerciseMedia'
import Modal from '../Modal'
import { perfilEjercicio, type TipoCarga } from '../../lib/perfilEjercicio'

// Cambiar la demostración (GIF o vídeo) de un ejercicio del catálogo.
// El cambio es del EJERCICIO: se ve en todas las rutinas y clientes que lo usan.

export default function MediaPicker({ exercise, onSaved, onClose }: {
  exercise: Exercise
  onSaved: (ex: Exercise) => void
  onClose: () => void
}) {
  const [tab, setTab] = useState<'gif' | 'video'>(exercise.media_source === 'youtube' ? 'video' : 'gif')
  const [lib, setLib] = useState<LibraryItem[] | null>(null)
  const [libErr, setLibErr] = useState(false)
  const [q, setQ] = useState(exercise.name)
  const [group, setGroup] = useState<string | null>(normalizeGroup(exercise.muscle_group))
  const [url, setUrl] = useState(exercise.media_source === 'youtube' && exercise.media_path ? `https://youtu.be/${exercise.media_path}` : '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  // Tipo de carga y unilateral (si no se ha fijado, lo que deduce la app por el nombre).
  const auto = perfilEjercicio(exercise)
  const [tipo, setTipo] = useState<TipoCarga>(auto.tipo)
  const [pct, setPct] = useState(String(Math.round((auto.pct || 0.9) * 100)))
  const [uni, setUni] = useState(auto.unilateral)
  const [perfilMsg, setPerfilMsg] = useState<string | null>(null)
  const savePerfil = async () => {
    setPerfilMsg(null)
    try {
      const v = { load_type: tipo, bw_pct: tipo === 'externa' ? null : Math.min(100, Math.max(10, Number(pct) || 90)) / 100, unilateral: uni }
      await setExercisePerfil(exercise.id, v)
      onSaved({ ...exercise, ...v })
      setPerfilMsg('Guardado ✓')
    } catch (e) { setPerfilMsg(e instanceof Error ? e.message : 'No se ha podido guardar.') }
  }

  useEffect(() => {
    if (lib) return
    fetchFullLibrary().then(setLib).catch(() => setLibErr(true))
  }, [lib])

  // La biblioteca como pseudo-ejercicios, para reutilizar el buscador difuso.
  const pseudo = useMemo<Exercise[]>(() => (lib ?? []).map((l, i) => ({
    id: `lib:${i}`, name: l.name, aliases: [], muscle_group: l.muscle_group, equipment: null,
    slug: l.slug, media_source: 'repo', media_path: l.media_path, created_by: null, created_at: '',
  })), [lib])

  const results = useMemo(() => {
    const pool = group ? pseudo.filter((e) => e.muscle_group === group) : pseudo
    const term = q.trim()
    if (!term) return pool.slice(0, 40)
    const r = resolveExercise(term, pool)
    const byId = new Map(pool.map((e) => [e.id, e]))
    const ranked = r.options.map((o) => byId.get(o.candidate.id)).filter(Boolean) as Exercise[]
    const low = term.toLowerCase()
    const extra = pool.filter((e) => !ranked.includes(e) && e.name.toLowerCase().includes(low))
    return [...ranked, ...extra].slice(0, 40)
  }, [q, group, pseudo])

  const save = async (source: MediaSource, path: string | null) => {
    setBusy(true)
    setErr(null)
    try {
      await setExerciseMedia(exercise.id, source, path)
      onSaved({ ...exercise, media_source: source, media_path: path })
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se ha podido guardar.')
    } finally {
      setBusy(false)
    }
  }

  const vid = youtubeId(url)
  const chip = (on: boolean): React.CSSProperties => ({ flex: 'none', background: on ? colors.accent : colors.surface2, color: on ? '#fff' : mut(0.6), border: `1px solid ${on ? colors.accent : 'rgba(255,255,255,0.08)'}`, borderRadius: 999, padding: '6px 12px', fontFamily: 'inherit', fontSize: 11.5, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' })

  return (
    <Modal title="Ejercicio: demostración y tipo de carga" onClose={onClose}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 12 }}>
        <div style={{ width: 92, flex: 'none' }}><ExerciseMedia exercise={exercise} height={70} radius={9} /></div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 700 }}>{exercise.name}</div>
          <div style={{ fontSize: 11.5, color: mut(0.5), marginTop: 3, lineHeight: 1.4 }}>Demostración actual. El cambio se aplica a este ejercicio en todas las rutinas y clientes.</div>
        </div>
      </div>

      {/* Tipo de carga: para que el progreso de dominadas, fondos… cuente con el peso corporal */}
      <div style={{ background: colors.surface2, borderRadius: 12, padding: '10px 12px', marginBottom: 12 }}>
        <div style={{ fontSize: 11, letterSpacing: 1.2, fontWeight: 700, color: mut(0.5), marginBottom: 8 }}>TIPO DE CARGA</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {([['externa', 'Kg (normal)'], ['corporal', 'Peso corporal (+ lastre)'], ['asistida', 'Asistida (− asistencia)']] as [TipoCarga, string][]).map(([k, l]) => <button key={k} onClick={() => setTipo(k)} style={chip(tipo === k)}>{l}</button>)}
        </div>
        {tipo !== 'externa' && (
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, fontSize: 12.5, color: mut(0.7) }}>
            % del peso corporal que mueve
            <input value={pct} onChange={(e) => setPct(e.target.value.replace(/[^0-9]/g, ''))} inputMode="numeric" style={{ width: 56, background: colors.surface1, border: '1px solid rgba(255,255,255,0.12)', borderRadius: 8, padding: '6px 8px', color: colors.text, fontFamily: 'inherit', fontSize: 13 }} /> %
          </label>
        )}
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, fontSize: 12.5, color: mut(0.75), cursor: 'pointer' }}>
          <input type="checkbox" checked={uni} onChange={(e) => setUni(e.target.checked)} /> Unilateral (reps por brazo o pierna)
        </label>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8 }}>
          <button onClick={savePerfil} style={{ background: colors.accent, color: '#fff', border: 'none', borderRadius: 9, padding: '7px 14px', fontFamily: 'inherit', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}>Guardar tipo</button>
          {perfilMsg && <span style={{ fontSize: 12, color: perfilMsg.startsWith('Guardado') ? colors.green : '#fbbf24' }}>{perfilMsg}</span>}
        </div>
        <div style={{ fontSize: 11, color: mut(0.45), marginTop: 6, lineHeight: 1.45 }}>La app ya lo deduce por el nombre (dominadas, fondos, flexiones…). Cámbialo solo si se equivoca. Aplica a todos los clientes.</div>
      </div>

      <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
        <button onClick={() => setTab('gif')} style={chip(tab === 'gif')}>GIF de la biblioteca</button>
        <button onClick={() => setTab('video')} style={chip(tab === 'video')}>Vídeo de YouTube</button>
      </div>

      {tab === 'gif' ? (
        <>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar en la biblioteca (1323 ejercicios)…" style={{ width: '100%', background: colors.surface2, border: '1px solid rgba(255,255,255,0.1)', borderRadius: 11, padding: '10px 12px', color: colors.text, fontFamily: 'inherit', fontSize: 13, outline: 'none', marginBottom: 8 }} />
          <div className="om-scroll" style={{ display: 'flex', gap: 5, overflowX: 'auto', marginBottom: 10, paddingBottom: 3 }}>
            <button onClick={() => setGroup(null)} style={chip(!group)}>Todos</button>
            {MUSCLE_GROUPS.map((g) => <button key={g} onClick={() => setGroup(g === group ? null : g)} style={chip(g === group)}>{groupLabel(g)}</button>)}
          </div>
          {libErr && <div style={{ fontSize: 12.5, color: '#fbbf24', padding: 12, textAlign: 'center' }}>No se pudo cargar la biblioteca. Revisa la conexión.</div>}
          {!lib && !libErr && <div style={{ fontSize: 12.5, color: mut(0.45), padding: 12, textAlign: 'center' }}>Cargando biblioteca…</div>}
          {lib && (
            <div className="om-scroll" style={{ maxHeight: 360, overflowY: 'auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 8 }}>
              {results.map((e) => {
                const current = exercise.media_source === 'repo' && exercise.media_path === e.media_path
                return (
                  <button key={e.id} onClick={() => save('repo', e.media_path)} disabled={busy || current} title={current ? 'Es la demostración actual' : 'Usar esta demostración'} style={{ background: colors.surface2, border: `1px solid ${current ? colors.green : 'rgba(255,255,255,0.07)'}`, borderRadius: 11, padding: 6, cursor: busy || current ? 'default' : 'pointer', fontFamily: 'inherit', color: colors.text, textAlign: 'left' }}>
                    <ExerciseMedia exercise={e} height={96} radius={7} />
                    <div style={{ fontSize: 11, fontWeight: 600, marginTop: 5, lineHeight: 1.3 }}>{e.name}</div>
                    {current && <div style={{ fontSize: 10, fontWeight: 700, color: colors.green, marginTop: 2 }}>✓ Actual</div>}
                  </button>
                )
              })}
              {results.length === 0 && <div style={{ gridColumn: '1 / -1', fontSize: 12.5, color: mut(0.45), padding: 14, textAlign: 'center' }}>Sin resultados. Prueba otro nombre o quita el filtro de grupo.</div>}
            </div>
          )}
        </>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://youtu.be/… o un Short" style={{ width: '100%', background: colors.surface2, border: '1px solid rgba(255,255,255,0.1)', borderRadius: 11, padding: '10px 12px', color: colors.text, fontFamily: 'inherit', fontSize: 13, outline: 'none' }} />
          {url.trim() && !vid && <div style={{ fontSize: 11.5, color: '#fbbf24' }}>No reconozco ese enlace de YouTube.</div>}
          {vid && <div style={{ width: 220 }}><ExerciseMedia exercise={{ name: exercise.name, media_source: 'youtube', media_path: vid }} height={124} radius={9} /></div>}
          <button onClick={() => vid && save('youtube', vid)} disabled={!vid || busy} style={{ background: vid ? colors.accent : colors.surface2, color: vid ? '#fff' : mut(0.4), border: 'none', borderRadius: 11, padding: 12, fontFamily: 'inherit', fontSize: 13, fontWeight: 700, cursor: vid && !busy ? 'pointer' : 'default' }}>{busy ? 'Guardando…' : 'Usar este vídeo'}</button>
          <div style={{ fontSize: 11, color: mut(0.45), lineHeight: 1.45 }}>Útil para tus propios vídeos: súbelos a YouTube (pueden ser «no listados») y pega aquí el enlace.</div>
        </div>
      )}

      {err && <div style={{ fontSize: 12, color: '#f5a99f', marginTop: 10 }}>{err}</div>}
      {exercise.media_source !== 'none' && (
        <button onClick={() => save('none', null)} disabled={busy} style={{ width: '100%', marginTop: 12, background: 'none', border: '1px dashed rgba(255,255,255,0.15)', borderRadius: 11, padding: 10, color: mut(0.5), fontFamily: 'inherit', fontSize: 12, fontWeight: 600, cursor: busy ? 'default' : 'pointer' }}>Quitar la demostración</button>
      )}
    </Modal>
  )
}
