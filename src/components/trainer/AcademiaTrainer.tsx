import { useEffect, useState } from 'react'
import { colors, mut } from '../../theme'
import { listClients, type Profile } from '../../lib/db'
import { refreshThumbs, youtubeId, youtubeThumb } from '../../lib/exercises'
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
  const [, setThumbTick] = useState(0) // al cambiar, se vuelven a pedir las miniaturas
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
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 10, flexWrap: 'wrap' }}>
          <button onClick={() => { refreshThumbs(); setThumbTick((n) => n + 1) }} style={{ background: 'none', color: colors.text, border: '1px solid rgba(255,255,255,0.14)', borderRadius: 10, padding: '7px 12px', fontFamily: 'inherit', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>↻ Actualizar miniaturas</button>
          <span style={{ fontSize: 11.5, color: mut(0.45) }}>Si cambias una miniatura en YouTube, a tus clientes se les actualiza sola en menos de un día. Este botón la refresca al momento en este dispositivo.</span>
        </div>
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

      {mods.length > 0 && <ClientProgress mods={mods} clients={clients} progress={progress} />}

      {editClients && <ClientsModal moduleId={editClients} clients={clients} onClose={() => setEditClients(null)} onSaved={load} />}
    </div>
  )
}

// Progreso por cliente: qué módulos ve cada uno y cuánto lleva.
function ClientProgress({ mods, clients, progress }: { mods: ModuleWithLessons[]; clients: Profile[]; progress: LessonProgress[] }) {
  const [openClient, setOpenClient] = useState<string | null>(null)
  const doneByClient = new Map<string, Set<string>>()
  for (const p of progress) {
    if (!p.completed) continue
    if (!doneByClient.has(p.client_id)) doneByClient.set(p.client_id, new Set())
    doneByClient.get(p.client_id)!.add(p.lesson_id)
  }
  // Módulos visibles para un cliente (todos, o los asignados).
  const modsFor = (clientId: string) => mods.filter((m) => m.published && (m.visible_to_all || m.clientIds?.includes(clientId)))
  return (
    <div style={{ marginTop: 22 }}>
      <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 4 }}>Progreso por cliente</div>
      <div style={{ fontSize: 12.5, color: mut(0.5), marginBottom: 14 }}>Qué módulos ve cada cliente y cuánto lleva completado.</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {clients.map((c) => {
          const done = doneByClient.get(c.id) ?? new Set()
          const visibleMods = modsFor(c.id)
          const totalLessons = visibleMods.reduce((s, m) => s + m.lessons.filter((l) => l.published).length, 0)
          const doneLessons = visibleMods.reduce((s, m) => s + m.lessons.filter((l) => l.published && done.has(l.id)).length, 0)
          const pct = totalLessons ? Math.round((doneLessons / totalLessons) * 100) : 0
          const open = openClient === c.id
          return (
            <div key={c.id} style={{ ...card, padding: '12px 15px' }}>
              <button onClick={() => setOpenClient(open ? null : c.id)} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, background: 'none', border: 'none', color: colors.text, fontFamily: 'inherit', cursor: 'pointer', textAlign: 'left' }}>
                <span style={{ width: 34, height: 34, flex: 'none', borderRadius: '50%', background: colors.surface2, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700 }}>{(c.full_name ?? '?').split(' ').slice(0, 2).map((w) => w[0]).join('').toUpperCase()}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 600 }}>{c.full_name ?? 'Sin nombre'}</div>
                  <div style={{ height: 6, background: colors.surface2, borderRadius: 999, overflow: 'hidden', marginTop: 7 }}><div style={{ width: `${pct}%`, height: '100%', background: pct === 100 ? colors.green : colors.accent, borderRadius: 999 }} /></div>
                </div>
                <span style={{ fontSize: 12.5, fontWeight: 700, flex: 'none', color: pct === 100 ? colors.green : colors.text }}>{doneLessons}/{totalLessons}</span>
                <span style={{ color: mut(0.4), fontSize: 12, flex: 'none' }}>{open ? '▴' : '▾'}</span>
              </button>
              {open && (
                <div style={{ marginTop: 10, borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {visibleMods.length === 0 && <div style={{ fontSize: 12, color: mut(0.4) }}>No tiene módulos visibles.</div>}
                  {visibleMods.map((m) => {
                    const pub = m.lessons.filter((l) => l.published)
                    const d = pub.filter((l) => done.has(l.id)).length
                    return (
                      <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 12.5 }}>
                        <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.title}</span>
                        <div style={{ width: 70, height: 5, background: colors.surface2, borderRadius: 999, overflow: 'hidden', flex: 'none' }}><div style={{ width: `${pub.length ? (d / pub.length) * 100 : 0}%`, height: '100%', background: d === pub.length && pub.length ? colors.green : colors.accent }} /></div>
                        <span style={{ fontSize: 11, color: mut(0.5), flex: 'none', width: 34, textAlign: 'right' }}>{d}/{pub.length}</span>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
        {clients.length === 0 && <div style={{ fontSize: 12.5, color: mut(0.4) }}>No tienes clientes activos.</div>}
      </div>
    </div>
  )
}

function ModuleCard({ module: m, viewers, onChange, onEditClients, draggable, onDragStart, onDrop }: {
  module: ModuleWithLessons; viewers: (id: string) => number; onChange: () => void; onEditClients: () => void
  draggable?: boolean; onDragStart?: () => void; onDrop?: () => void
}) {
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState<'video' | 'link' | 'task'>('video')
  const [url, setUrl] = useState('')
  const [title, setTitle] = useState('')
  const [dur, setDur] = useState('')
  const [desc, setDesc] = useState('')
  const [adding, setAdding] = useState(false)
  const [editTitle, setEditTitle] = useState<string | null>(null)
  const vid = youtubeId(url)
  // ¿se puede añadir? vídeo: enlace YT válido. enlace: una URL. tarea: solo título.
  const canAdd = !!title.trim() && (kind === 'task' || (kind === 'video' ? !!vid : /^https?:\/\//i.test(url.trim())))

  const add = async () => {
    if (!canAdd) return
    setAdding(true)
    try {
      await createLesson(m.id, title, {
        kind,
        videoId: kind === 'video' ? vid : kind === 'link' ? url.trim() : null,
        durationS: dur ? toSecs(dur) : null,
        description: desc.trim() || null,
      })
      setUrl(''); setTitle(''); setDur(''); setDesc('')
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
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10 }}>Añadir contenido</div>
            <div style={{ display: 'flex', gap: 5, marginBottom: 10 }}>
              {([['video', '🎬 Vídeo'], ['link', '📄 Documento'], ['task', '✅ Tarea']] as [typeof kind, string][]).map(([k, l]) => (
                <button key={k} onClick={() => setKind(k)} style={{ flex: 1, background: kind === k ? colors.accent : colors.surface1, color: kind === k ? '#fff' : mut(0.6), border: `1px solid ${kind === k ? colors.accent : 'rgba(255,255,255,0.08)'}`, borderRadius: 9, padding: '8px 0', fontFamily: 'inherit', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>{l}</button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-start' }}>
              {kind === 'video' && vid && <img src={youtubeThumb(vid)} alt="" style={{ width: 120, aspectRatio: '16/9', objectFit: 'cover', borderRadius: 9, flex: 'none' }} />}
              <div style={{ flex: 1, minWidth: 200, display: 'flex', flexDirection: 'column', gap: 8 }}>
                {kind === 'video' && <>
                  <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Enlace de YouTube (youtu.be/… o youtube.com/watch…)" style={field} />
                  {url && !vid && <div style={{ fontSize: 11.5, color: colors.amber }}>No reconozco ese enlace. Usa uno de youtube.com o youtu.be.</div>}
                </>}
                {kind === 'link' && <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Enlace al documento (Drive, PDF, web…)" style={field} />}
                <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={kind === 'task' ? 'Título de la tarea' : 'Título'} style={field} />
                {kind !== 'task'
                  ? <textarea value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Descripción (opcional)" rows={2} style={{ ...field, resize: 'vertical', lineHeight: 1.5 }} />
                  : <textarea value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="¿Qué tiene que hacer el cliente?" rows={2} style={{ ...field, resize: 'vertical', lineHeight: 1.5 }} />}
                <div style={{ display: 'flex', gap: 8 }}>
                  {kind === 'video' && <input value={dur} onChange={(e) => setDur(e.target.value)} placeholder="Duración (ej: 8:30)" style={{ ...field, flex: 1 }} />}
                  <button onClick={add} disabled={!canAdd || adding} style={{ marginLeft: 'auto', background: canAdd ? colors.accent : colors.surface1, color: canAdd ? '#fff' : mut(0.4), border: 'none', borderRadius: 10, padding: '10px 18px', fontFamily: 'inherit', fontSize: 13, fontWeight: 700, cursor: canAdd ? 'pointer' : 'default' }}>{adding ? '…' : 'Añadir'}</button>
                </div>
              </div>
            </div>
          </div>

          {/* ajustes del módulo */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginTop: 14, flexWrap: 'wrap' }}>
            <Toggle on={m.visible_to_all} label="Visible para todos" onClick={async () => { await updateModule(m.id, { visible_to_all: !m.visible_to_all }); onChange() }} />
            {!m.visible_to_all && <button onClick={onEditClients} style={{ background: colors.surface2, border: '1px solid rgba(255,255,255,0.12)', color: colors.text, borderRadius: 9, padding: '7px 12px', fontFamily: 'inherit', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>Elegir clientes</button>}
            <Toggle on={m.sequential} label="Desbloqueo en orden" onClick={async () => { await updateModule(m.id, { sequential: !m.sequential }); onChange() }} />
            <span title="Con el desbloqueo en orden, el cliente solo puede abrir una lección cuando ha completado la anterior. Sin él, puede verlas en cualquier orden." style={{ fontSize: 10.5, color: mut(0.4), cursor: 'help', flexBasis: '100%' }}>{m.sequential ? 'El cliente debe completar cada lección para abrir la siguiente.' : 'El cliente puede ver las lecciones en cualquier orden.'}</span>
            <button onClick={async () => { if (confirm(`¿Eliminar el módulo "${m.title}" y sus ${m.lessons.length} lecciones? El progreso de los clientes se borra.`)) { await deleteModule(m.id); onChange() } }} style={{ marginLeft: 'auto', background: 'none', border: 'none', color: mut(0.4), fontFamily: 'inherit', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>Eliminar módulo</button>
          </div>
        </div>
      )}
    </div>
  )
}

function LessonRow({ lesson: l, viewers, onChange }: { lesson: AcademyLesson; viewers: number; onChange: () => void }) {
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState(l.title)
  const [url, setUrl] = useState(l.video_id ?? '')
  const [dur, setDur] = useState(l.duration_s ? fmtDuration(l.duration_s) : '')
  const [desc, setDesc] = useState(l.description ?? '')
  const thumb = l.kind === 'video' && l.video_id ? youtubeThumb(l.video_id) : null
  const kindLabel = l.kind === 'link' ? 'Documento' : l.kind === 'task' ? 'Tarea' : null
  const openHref = l.kind === 'video' && l.video_id ? `https://youtu.be/${l.video_id}` : l.kind === 'link' && l.video_id ? l.video_id : null

  const save = async () => {
    const patch: Record<string, unknown> = { title: title.trim() || l.title, description: desc.trim() || null }
    if (l.kind === 'video') { const v = youtubeId(url); if (v) patch.video_id = v; patch.duration_s = dur ? toSecs(dur) : null }
    else if (l.kind === 'link') { if (url.trim()) patch.video_id = url.trim() }
    await updateLesson(l.id, patch)
    setEditing(false)
    onChange()
  }

  return (
    <div style={{ background: colors.surface2, borderRadius: 11, padding: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
        <div style={{ width: 72, aspectRatio: '16/9', borderRadius: 8, flex: 'none', overflow: 'hidden', background: colors.surface1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          {thumb ? <img src={thumb} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <span style={{ fontSize: 18 }}>{l.kind === 'link' ? '📄' : '✅'}</span>}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{l.title}</div>
          <div style={{ fontSize: 10.5, color: mut(0.45), marginTop: 3 }}>{kindLabel ? kindLabel + ' · ' : ''}{l.duration_s ? fmtDuration(l.duration_s) + ' · ' : ''}{l.kind === 'task' ? 'completada por' : 'visto por'} {viewers} cliente{viewers === 1 ? '' : 's'}{l.published ? '' : ' · oculta'}</div>
        </div>
        {openHref && <a href={openHref} target="_blank" rel="noopener" title="Abrir" style={{ fontSize: 11, color: mut(0.5), flex: 'none' }}>↗</a>}
        <button onClick={() => setEditing((v) => !v)} title="Editar" style={{ background: 'none', border: 'none', color: editing ? colors.accent : mut(0.5), cursor: 'pointer', fontSize: 13, flex: 'none' }}>✎</button>
        <button onClick={async () => { await updateLesson(l.id, { published: !l.published }); onChange() }} title={l.published ? 'Ocultar' : 'Publicar'} style={{ background: 'none', border: 'none', color: l.published ? colors.green : mut(0.4), cursor: 'pointer', fontSize: 15, flex: 'none' }}>{l.published ? '👁' : '🚫'}</button>
        <button onClick={async () => { if (confirm(`¿Eliminar "${l.title}"?`)) { await deleteLesson(l.id); onChange() } }} title="Eliminar" style={{ background: 'none', border: 'none', color: mut(0.35), cursor: 'pointer', fontSize: 13, flex: 'none' }}>✕</button>
      </div>
      {editing && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10, paddingTop: 10, borderTop: '1px solid rgba(255,255,255,0.06)' }}>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Título" style={{ ...field, fontSize: 13 }} />
          {l.kind === 'video' && <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Enlace de YouTube" style={{ ...field, fontSize: 13 }} />}
          {l.kind === 'link' && <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Enlace al documento" style={{ ...field, fontSize: 13 }} />}
          <textarea value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Descripción" rows={2} style={{ ...field, fontSize: 13, resize: 'vertical', lineHeight: 1.5 }} />
          {l.kind === 'video' && <input value={dur} onChange={(e) => setDur(e.target.value)} placeholder="Duración (ej: 8:30)" style={{ ...field, fontSize: 13 }} />}
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={() => { setEditing(false); setTitle(l.title); setUrl(l.video_id ?? ''); setDesc(l.description ?? '') }} style={{ flex: 1, background: colors.surface1, border: '1px solid rgba(255,255,255,0.1)', color: colors.text, borderRadius: 9, padding: 9, fontFamily: 'inherit', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>Cancelar</button>
            <button onClick={save} style={{ flex: 2, background: colors.accent, border: 'none', color: '#fff', borderRadius: 9, padding: 9, fontFamily: 'inherit', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}>Guardar cambios</button>
          </div>
        </div>
      )}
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
