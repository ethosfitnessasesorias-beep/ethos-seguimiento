import { useEffect, useState } from 'react'
import { colors, mut } from '../../theme'
import { listClients, type Profile } from '../../lib/db'
import { youtubeId, youtubeThumb } from '../../lib/exercises'
import {
  allProgress, createLesson, createModule, deleteLesson, deleteModule, fmtDuration, listModuleClients,
  listModules, reorderModules, setModuleClients, updateLesson, updateModule,
  type AcademyLesson, type LessonProgress, type ModuleWithLessons,
} from '../../lib/academy'

// Gestión de la Academia (entrenador): CRUD de módulos y lecciones, pegar
// enlace de YouTube, publicar/ocultar, visibilidad por cliente y desbloqueo
// secuencial. Contenido en tablas, no hardcodeado.

const card: React.CSSProperties = { background: colors.surface1, border: '1px solid rgba(255,255,255,0.06)', borderRadius: 16 }
const field: React.CSSProperties = { width: '100%', background: colors.surface2, border: '1px solid rgba(255,255,255,0.1)', borderRadius: 10, padding: '10px 12px', color: colors.text, fontFamily: 'inherit', fontSize: 13, outline: 'none' }

export default function AcademiaTrainer() {
  const [mods, setMods] = useState<ModuleWithLessons[]>([])
  const [clients, setClients] = useState<Profile[]>([])
  const [progress, setProgress] = useState<LessonProgress[]>([])
  const [loading, setLoading] = useState(true)
  const [newMod, setNewMod] = useState('')
  const [editClients, setEditClients] = useState<string | null>(null)
  const [drag, setDrag] = useState<string | null>(null)

  const load = async () => {
    setLoading(true)
    try {
      const [m, c, p] = await Promise.all([listModules(), listClients('active'), allProgress()])
      setMods(m)
      setClients(c)
      setProgress(p)
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => { load() }, [])

  const addModule = async () => {
    if (!newMod.trim()) return
    await createModule(newMod, null)
    setNewMod('')
    load()
  }

  const viewers = (lessonId: string) => progress.filter((p) => p.lesson_id === lessonId && (p.completed || p.pct >= 50)).length

  if (loading) return <div style={{ fontSize: 13, color: mut(0.4), padding: 20 }}>Cargando la academia…</div>

  return (
    <div>
      <div style={{ marginBottom: 20 }}>
        <div style={{ fontSize: 26, fontWeight: 700 }}>Academia</div>
        <div style={{ fontSize: 13.5, color: mut(0.5), marginTop: 4 }}>Tus vídeos formativos de YouTube, organizados en módulos para tus clientes.</div>
      </div>

      <div style={{ ...card, padding: '14px 16px', marginBottom: 16, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <input value={newMod} onChange={(e) => setNewMod(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addModule()} placeholder="Nombre del nuevo módulo (ej: Fundamentos de nutrición)" style={{ ...field, flex: 1, minWidth: 200 }} />
        <button onClick={addModule} disabled={!newMod.trim()} style={{ background: colors.accent, color: '#fff', border: 'none', borderRadius: 10, padding: '11px 18px', fontFamily: 'inherit', fontSize: 13, fontWeight: 700, cursor: 'pointer', opacity: newMod.trim() ? 1 : 0.5 }}>+ Crear módulo</button>
      </div>

      {mods.length === 0 && <div style={{ ...card, padding: '30px 20px', textAlign: 'center', fontSize: 13, color: mut(0.45) }}>Crea tu primer módulo y empieza a añadir lecciones con el enlace de YouTube.</div>}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {mods.map((m) => (
          <ModuleCard
            key={m.id}
            module={m}
            viewers={viewers}
            draggable
            onDragStart={() => setDrag(m.id)}
            onDrop={async () => {
              if (!drag || drag === m.id) return
              const ids = mods.map((x) => x.id)
              const from = ids.indexOf(drag)
              const to = ids.indexOf(m.id)
              ids.splice(to, 0, ids.splice(from, 1)[0])
              setMods(ids.map((id) => mods.find((x) => x.id === id)!))
              await reorderModules(ids)
              setDrag(null)
            }}
            onChange={load}
            onEditClients={() => setEditClients(m.id)}
          />
        ))}
      </div>

      {editClients && <ClientsModal moduleId={editClients} clients={clients} onClose={() => setEditClients(null)} onSaved={load} />}
    </div>
  )
}

function ModuleCard({ module: m, viewers, onChange, onEditClients, draggable, onDragStart, onDrop }: {
  module: ModuleWithLessons; viewers: (id: string) => number; onChange: () => void; onEditClients: () => void
  draggable?: boolean; onDragStart?: () => void; onDrop?: () => void
}) {
  const [open, setOpen] = useState(false)
  const [url, setUrl] = useState('')
  const [title, setTitle] = useState('')
  const [dur, setDur] = useState('')
  const [adding, setAdding] = useState(false)
  const [editTitle, setEditTitle] = useState<string | null>(null)
  const vid = youtubeId(url)

  const add = async () => {
    if (!vid || !title.trim()) return
    setAdding(true)
    try {
      await createLesson(m.id, title, vid, dur ? toSecs(dur) : null, null)
      setUrl(''); setTitle(''); setDur('')
      onChange()
      setOpen(true)
    } finally {
      setAdding(false)
    }
  }

  return (
    <div style={{ ...card, overflow: 'hidden' }} draggable={draggable} onDragStart={onDragStart} onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px' }}>
        <span style={{ color: mut(0.3), cursor: 'grab', fontSize: 16 }} title="Arrastra para reordenar">⠿</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          {editTitle !== null ? (
            <input autoFocus value={editTitle} onChange={(e) => setEditTitle(e.target.value)} onBlur={async () => { if (editTitle.trim()) await updateModule(m.id, { title: editTitle.trim() }); setEditTitle(null); onChange() }} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} style={{ ...field, fontSize: 15, fontWeight: 700 }} />
          ) : (
            <div onClick={() => setEditTitle(m.title)} style={{ fontSize: 15, fontWeight: 700, cursor: 'text' }}>{m.title}</div>
          )}
          <div style={{ fontSize: 11.5, color: mut(0.45), marginTop: 2 }}>{m.lessons.length} lecciones · {m.visible_to_all ? 'visible para todos' : 'clientes concretos'}{m.sequential ? ' · secuencial' : ''}</div>
        </div>
        <Toggle on={m.published} label={m.published ? 'Publicado' : 'Borrador'} onClick={async () => { await updateModule(m.id, { published: !m.published }); onChange() }} />
        <button onClick={() => setOpen((o) => !o)} style={{ background: colors.surface2, border: '1px solid rgba(255,255,255,0.1)', color: colors.text, borderRadius: 9, padding: '8px 12px', fontFamily: 'inherit', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>{open ? 'Cerrar' : 'Gestionar'}</button>
      </div>

      {open && (
        <div style={{ padding: '0 16px 16px', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
          {/* lecciones */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, margin: '14px 0' }}>
            {m.lessons.map((l) => (
              <LessonRow key={l.id} lesson={l} viewers={viewers(l.id)} onChange={onChange} />
            ))}
            {m.lessons.length === 0 && <div style={{ fontSize: 12, color: mut(0.4), padding: '4px 0' }}>Sin lecciones todavía.</div>}
          </div>

          {/* añadir lección */}
          <div style={{ background: colors.surface2, borderRadius: 12, padding: 14 }}>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10 }}>Añadir lección</div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-start' }}>
              {vid && <img src={youtubeThumb(vid)} alt="" style={{ width: 120, aspectRatio: '16/9', objectFit: 'cover', borderRadius: 9, flex: 'none' }} />}
              <div style={{ flex: 1, minWidth: 200, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Enlace de YouTube (youtu.be/… o youtube.com/watch…)" style={field} />
                {url && !vid && <div style={{ fontSize: 11.5, color: colors.amber }}>No reconozco ese enlace. Usa uno de youtube.com o youtu.be.</div>}
                <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Título de la lección" style={field} />
                <div style={{ display: 'flex', gap: 8 }}>
                  <input value={dur} onChange={(e) => setDur(e.target.value)} placeholder="Duración (ej: 8:30)" style={{ ...field, flex: 1 }} />
                  <button onClick={add} disabled={!vid || !title.trim() || adding} style={{ background: vid && title.trim() ? colors.accent : colors.surface1, color: vid && title.trim() ? '#fff' : mut(0.4), border: 'none', borderRadius: 10, padding: '0 18px', fontFamily: 'inherit', fontSize: 13, fontWeight: 700, cursor: vid && title.trim() ? 'pointer' : 'default' }}>{adding ? '…' : 'Añadir'}</button>
                </div>
              </div>
            </div>
          </div>

          {/* ajustes del módulo */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginTop: 14, flexWrap: 'wrap' }}>
            <Toggle on={m.visible_to_all} label="Visible para todos" onClick={async () => { await updateModule(m.id, { visible_to_all: !m.visible_to_all }); onChange() }} />
            {!m.visible_to_all && <button onClick={onEditClients} style={{ background: colors.surface2, border: '1px solid rgba(255,255,255,0.12)', color: colors.text, borderRadius: 9, padding: '7px 12px', fontFamily: 'inherit', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>Elegir clientes</button>}
            <Toggle on={m.sequential} label="Desbloqueo en orden" onClick={async () => { await updateModule(m.id, { sequential: !m.sequential }); onChange() }} />
            <button onClick={async () => { if (confirm(`¿Eliminar el módulo "${m.title}" y sus ${m.lessons.length} lecciones? El progreso de los clientes se borra.`)) { await deleteModule(m.id); onChange() } }} style={{ marginLeft: 'auto', background: 'none', border: 'none', color: mut(0.4), fontFamily: 'inherit', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>Eliminar módulo</button>
          </div>
        </div>
      )}
    </div>
  )
}

function LessonRow({ lesson: l, viewers, onChange }: { lesson: AcademyLesson; viewers: number; onChange: () => void }) {
  const [edit, setEdit] = useState<string | null>(null)
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 11, background: colors.surface2, borderRadius: 11, padding: 8 }}>
      <img src={youtubeThumb(l.video_id)} alt="" style={{ width: 92, aspectRatio: '16/9', objectFit: 'cover', borderRadius: 8, flex: 'none' }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        {edit !== null ? (
          <input autoFocus value={edit} onChange={(e) => setEdit(e.target.value)} onBlur={async () => { if (edit.trim()) await updateLesson(l.id, { title: edit.trim() }); setEdit(null); onChange() }} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} style={{ ...field, fontSize: 13, fontWeight: 600 }} />
        ) : (
          <div onClick={() => setEdit(l.title)} style={{ fontSize: 13, fontWeight: 600, cursor: 'text', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{l.title}</div>
        )}
        <div style={{ fontSize: 10.5, color: mut(0.45), marginTop: 3 }}>{l.duration_s ? fmtDuration(l.duration_s) + ' · ' : ''}visto por {viewers} cliente{viewers === 1 ? '' : 's'}{l.published ? '' : ' · oculta'}</div>
      </div>
      <a href={`https://youtu.be/${l.video_id}`} target="_blank" rel="noopener" style={{ fontSize: 11, color: mut(0.5), flex: 'none' }}>↗</a>
      <button onClick={async () => { await updateLesson(l.id, { published: !l.published }); onChange() }} title={l.published ? 'Ocultar' : 'Publicar'} style={{ background: 'none', border: 'none', color: l.published ? colors.green : mut(0.4), cursor: 'pointer', fontSize: 15, flex: 'none' }}>{l.published ? '👁' : '🚫'}</button>
      <button onClick={async () => { if (confirm(`¿Eliminar la lección "${l.title}"?`)) { await deleteLesson(l.id); onChange() } }} style={{ background: 'none', border: 'none', color: mut(0.35), cursor: 'pointer', fontSize: 13, flex: 'none' }}>✕</button>
    </div>
  )
}

function Toggle({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', padding: 0 }}>
      <span style={{ width: 38, height: 22, borderRadius: 999, background: on ? colors.green : 'rgba(255,255,255,0.14)', display: 'flex', alignItems: 'center', padding: 2, justifyContent: on ? 'flex-end' : 'flex-start', transition: 'background .2s', flex: 'none' }}><span style={{ width: 18, height: 18, borderRadius: '50%', background: '#fff' }} /></span>
      <span style={{ fontSize: 12, fontWeight: 600, color: mut(0.65) }}>{label}</span>
    </button>
  )
}

function ClientsModal({ moduleId, clients, onClose, onSaved }: { moduleId: string; clients: Profile[]; onClose: () => void; onSaved: () => void }) {
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [loaded, setLoaded] = useState(false)
  useEffect(() => { listModuleClients(moduleId).then((ids) => { setSel(new Set(ids)); setLoaded(true) }) }, [moduleId])
  const save = async () => { await setModuleClients(moduleId, Array.from(sel)); onSaved(); onClose() }
  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 300, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 18 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: colors.surface1, border: '1px solid rgba(255,255,255,0.1)', borderRadius: 18, padding: 20, width: '100%', maxWidth: 420, maxHeight: '80vh', display: 'flex', flexDirection: 'column' }}>
        <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>¿Quién ve este módulo?</div>
        <div style={{ fontSize: 12, color: mut(0.5), marginBottom: 12 }}>Marca los clientes que tendrán acceso.</div>
        <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }} className="om-scroll">
          {!loaded ? <div style={{ fontSize: 12, color: mut(0.4) }}>Cargando…</div> : clients.map((c) => {
            const on = sel.has(c.id)
            return (
              <button key={c.id} onClick={() => setSel((s) => { const n = new Set(s); if (n.has(c.id)) n.delete(c.id); else n.add(c.id); return n })} style={{ display: 'flex', alignItems: 'center', gap: 10, background: on ? 'rgba(219,24,9,0.1)' : colors.surface2, border: `1px solid ${on ? 'rgba(219,24,9,0.4)' : 'rgba(255,255,255,0.06)'}`, borderRadius: 10, padding: '9px 11px', cursor: 'pointer', fontFamily: 'inherit', color: colors.text, textAlign: 'left' }}>
                <span style={{ width: 18, height: 18, borderRadius: 6, border: `1.5px solid ${on ? colors.accent : 'rgba(255,255,255,0.25)'}`, background: on ? colors.accent : 'transparent', flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, color: '#fff', fontWeight: 800 }}>{on ? '✓' : ''}</span>
                <span style={{ flex: 1, fontSize: 13, fontWeight: 600 }}>{c.full_name ?? 'Sin nombre'}</span>
              </button>
            )
          })}
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
          <button onClick={onClose} style={{ flex: 1, background: colors.surface2, border: '1px solid rgba(255,255,255,0.1)', color: colors.text, borderRadius: 11, padding: 12, fontFamily: 'inherit', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>Cancelar</button>
          <button onClick={save} style={{ flex: 2, background: colors.accent, border: 'none', color: '#fff', borderRadius: 11, padding: 12, fontFamily: 'inherit', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>Guardar ({sel.size})</button>
        </div>
      </div>
    </div>
  )
}

function toSecs(s: string): number | null {
  const parts = s.split(':').map((x) => Number(x.trim()))
  if (parts.some((n) => Number.isNaN(n))) return null
  if (parts.length === 2) return parts[0] * 60 + parts[1]
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2]
  if (parts.length === 1) return parts[0] * 60
  return null
}
