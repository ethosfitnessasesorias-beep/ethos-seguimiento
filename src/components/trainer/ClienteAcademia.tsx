import { useEffect, useState } from 'react'
import { colors, mut } from '../../theme'
import { fmtDuration, listModules, myProgress, type AcademyLesson, type LessonProgress, type ModuleWithLessons } from '../../lib/academy'
import { refreshThumbs, youtubeThumb } from '../../lib/exercises'

const card: React.CSSProperties = { background: colors.surface1, border: '1px solid rgba(255,255,255,0.06)', borderRadius: 16 }

// Vista del entrenador de la Academia de UN cliente: qué módulos ve, su
// progreso, y sus "deberes" (tareas) pendientes.
export default function ClienteAcademia({ clientId }: { clientId: string }) {
  const [mods, setMods] = useState<ModuleWithLessons[] | null>(null)
  const [, setThumbTick] = useState(0) // al cambiar, se vuelven a pedir las miniaturas
  const [prog, setProg] = useState<Map<string, LessonProgress>>(new Map())

  useEffect(() => {
    Promise.all([listModules(), myProgress(clientId)])
      .then(([m, p]) => {
        // Módulos visibles para este cliente.
        const visible = m.filter((x) => x.published && (x.visible_to_all || x.clientIds.includes(clientId)))
          .map((x) => ({ ...x, lessons: x.lessons.filter((l) => l.published) }))
        setMods(visible)
        setProg(p)
      })
      .catch(() => setMods([]))
  }, [clientId])

  if (mods === null) return <div style={{ fontSize: 13, color: mut(0.4), padding: 20 }}>Cargando academia…</div>

  const allLessons = mods.flatMap((m) => m.lessons)
  const done = allLessons.filter((l) => prog.get(l.id)?.completed).length
  const pendingTasks = allLessons.filter((l) => l.kind === 'task' && !prog.get(l.id)?.completed)
  const pct = allLessons.length ? Math.round((done / allLessons.length) * 100) : 0

  if (mods.length === 0) {
    return <div style={{ ...card, padding: '28px 20px', textAlign: 'center', fontSize: 13, color: mut(0.45) }}>Este cliente no tiene módulos de Academia visibles. Asígnaselos desde la pestaña Academia del menú principal.</div>
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* progreso global */}
      <div style={{ ...card, padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 14 }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 13, fontWeight: 700 }}>Progreso en la Academia</div>
          <div style={{ height: 6, background: colors.surface2, borderRadius: 999, overflow: 'hidden', marginTop: 8 }}><div style={{ width: `${pct}%`, height: '100%', background: pct === 100 ? colors.green : colors.accent, borderRadius: 999 }} /></div>
        </div>
        <span style={{ fontSize: 16, fontWeight: 800 }}>{done}<span style={{ fontSize: 11, color: mut(0.45), fontWeight: 600 }}> / {allLessons.length}</span></span>
        <button onClick={() => { refreshThumbs(); setThumbTick((n) => n + 1) }} title="Volver a descargar las miniaturas de YouTube" style={{ flex: 'none', background: 'none', color: colors.text, border: '1px solid rgba(255,255,255,0.14)', borderRadius: 10, padding: '7px 10px', fontFamily: 'inherit', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>↻ Miniaturas</button>
      </div>

      {/* deberes pendientes */}
      {pendingTasks.length > 0 && (
        <div style={{ ...card, padding: '14px 16px', border: '1px solid rgba(245,166,35,0.3)' }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: colors.amber, marginBottom: 8 }}>✅ Deberes sin completar ({pendingTasks.length})</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {pendingTasks.map((l) => (
              <div key={l.id} style={{ fontSize: 12.5, color: mut(0.75) }}>· {l.title}</div>
            ))}
          </div>
        </div>
      )}

      {/* módulos y lecciones */}
      {mods.map((m) => {
        const d = m.lessons.filter((l) => prog.get(l.id)?.completed).length
        return (
          <div key={m.id} style={{ ...card, padding: '14px 16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
              <div style={{ fontSize: 13.5, fontWeight: 700, flex: 1 }}>{m.title}</div>
              <span style={{ fontSize: 12, fontWeight: 700, color: d === m.lessons.length && m.lessons.length ? colors.green : mut(0.6) }}>{d}/{m.lessons.length}</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {m.lessons.map((l) => <LessonLine key={l.id} lesson={l} progress={prog.get(l.id)} />)}
            </div>
          </div>
        )
      })}
    </div>
  )
}

function LessonLine({ lesson: l, progress }: { lesson: AcademyLesson; progress?: LessonProgress }) {
  const completed = progress?.completed
  const icon = l.kind === 'link' ? '📄' : l.kind === 'task' ? '✅' : '🎬'
  const thumb = l.kind === 'video' && l.video_id ? youtubeThumb(l.video_id) : null
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 0', borderTop: '1px solid rgba(255,255,255,0.05)' }}>
      <div style={{ width: 40, aspectRatio: '16/9', borderRadius: 6, flex: 'none', overflow: 'hidden', background: colors.surface2, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13 }}>
        {thumb ? <img src={thumb} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : icon}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 12.5, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{l.title}</div>
        <div style={{ fontSize: 10.5, color: completed ? colors.green : progress && progress.pct > 0 ? colors.amber : mut(0.45), marginTop: 1 }}>
          {completed ? '✓ Completado' : progress && progress.pct > 0 ? `${progress.pct} % visto` : 'Sin empezar'}{l.duration_s ? ` · ${fmtDuration(l.duration_s)}` : ''}
        </div>
      </div>
    </div>
  )
}
