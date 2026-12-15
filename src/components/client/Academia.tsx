import { useEffect, useMemo, useState } from 'react'
import { colors, mut } from '../../theme'
import { COMPLETE_PCT, fmtDuration, listModules, myProgress, saveProgress, type AcademyLesson, type LessonProgress, type ModuleWithLessons } from '../../lib/academy'
import { youtubeThumb } from '../../lib/exercises'
import YouTubePlayer from '../YouTubePlayer'
import Zeus, { ZeusAvatar, ZeusBubble } from '../zeus/Zeus'

// ============================================================
//  ACADEMIA (cliente) · módulos en acordeón → lección con reproductor
// ============================================================

const card: React.CSSProperties = { background: colors.surface1, border: '1px solid rgba(var(--line-rgb),0.06)', borderRadius: 16 }

export default function Academia({ clientId, zeus = false }: { clientId: string; zeus?: boolean }) {
  const [mods, setMods] = useState<ModuleWithLessons[] | null>(null)
  const [prog, setProg] = useState<Map<string, LessonProgress>>(new Map())
  const [open, setOpen] = useState<Set<string>>(new Set())
  const [lesson, setLesson] = useState<AcademyLesson | null>(null)

  const load = async () => {
    try {
      const [m, p] = await Promise.all([listModules(), myProgress(clientId)])
      const visible = m.filter((x) => x.published).map((x) => ({ ...x, lessons: x.lessons.filter((l) => l.published) })).filter((x) => x.lessons.length > 0)
      setMods(visible)
      setProg(p)
      // El primer módulo con algo pendiente, abierto.
      const first = visible.find((x) => x.lessons.some((l) => !p.get(l.id)?.completed)) ?? visible[0]
      if (first) setOpen(new Set([first.id]))
    } catch {
      setMods([])
    }
  }
  useEffect(() => { load() }, [clientId]) // eslint-disable-line react-hooks/exhaustive-deps

  const total = useMemo(() => (mods ?? []).reduce((s, m) => s + m.lessons.length, 0), [mods])
  const done = useMemo(() => (mods ?? []).reduce((s, m) => s + m.lessons.filter((l) => prog.get(l.id)?.completed).length, 0), [mods, prog])

  // Desbloqueo secuencial: una lección se abre si la anterior está completa.
  const locked = (m: ModuleWithLessons, idx: number) => m.sequential && idx > 0 && !prog.get(m.lessons[idx - 1].id)?.completed

  if (mods === null) return <div style={{ fontSize: 12.5, color: mut(0.4), padding: 20 }}>Cargando la academia…</div>

  if (lesson) {
    const mod = mods.find((m) => m.id === lesson.module_id)!
    const idx = mod.lessons.findIndex((l) => l.id === lesson.id)
    const next = mod.lessons[idx + 1] ?? null
    return (
      <LessonView
        clientId={clientId}
        lesson={lesson}
        moduleTitle={mod.title}
        progress={prog.get(lesson.id) ?? null}
        next={next && !locked(mod, idx + 1) ? next : null}
        onProgress={(p) => setProg((m) => new Map(m).set(p.lesson_id, p))}
        onOpen={setLesson}
        onBack={() => setLesson(null)}
      />
    )
  }

  if (mods.length === 0) {
    return (
      <div style={{ ...card, border: '1px dashed rgba(var(--line-rgb),0.12)', padding: '36px 20px', textAlign: 'center' }}>
        <div style={{ fontSize: 30, marginBottom: 8 }}>🎓</div>
        <div style={{ fontSize: 15, fontWeight: 700 }}>La Academia está en preparación</div>
        <div style={{ fontSize: 12.5, color: mut(0.5), marginTop: 6, lineHeight: 1.5 }}>Tu entrenador está subiendo los primeros vídeos. Pronto los verás aquí.</div>
      </div>
    )
  }

  const toggle = (id: string) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const continueLesson = (mods.flatMap((m) => m.lessons.map((l) => ({ l, m })))).find((x) => { const p = prog.get(x.l.id); return p && !p.completed && p.last_position_s > 10 })

  return (
    <div className="anim-fade">
      {/* Zeus profesor */}
      {zeus && (
        <div className="pn-in" style={{ ...card, display: 'flex', alignItems: 'flex-end', gap: 4, padding: '12px 12px 0 2px', overflow: 'hidden', marginBottom: 10, border: '1px solid rgba(242,201,76,0.35)', background: 'radial-gradient(circle at 18% 85%, rgba(242,201,76,0.14), transparent 55%), #111' }}>
          <div className="zeus-pop" style={{ flex: 'none', marginBottom: -8 }}><div className="zeus-float"><Zeus traje="profesor" expresion={done === total && total ? 'feliz' : 'guino'} size={112} /></div></div>
          <div style={{ flex: 1, minWidth: 0, paddingBottom: 14 }}>
            <div style={{ fontSize: 10, letterSpacing: 1.3, fontWeight: 700, color: '#F2C94C', margin: '0 0 6px 4px' }}>PROFESOR ZEUS</div>
            <div className="bubble-in" style={{ animationDelay: '.35s' }}>
              <ZeusBubble style={{ fontSize: 13 }}>
                {done === 0 ? 'Bienvenido a mi clase. Aquí se aprende a entrenar con cabeza: abre un módulo y te cuento de qué va.'
                  : done >= total ? '¡Academia completada! Ya sabes casi tanto como yo. Casi.'
                  : `Llevas ${done} de ${total} lecciones. Sigue: el conocimiento también da músculo.`}
              </ZeusBubble>
            </div>
          </div>
        </div>
      )}

      {/* progreso global */}
      <div style={{ ...card, padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 14 }}>
        <Ring pct={total ? done / total : 0} size={54} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 700 }}>Tu progreso en la Academia</div>
          <div style={{ fontSize: 11.5, color: mut(0.5), marginTop: 2 }}>{done} de {total} lecciones completadas</div>
        </div>
        <span style={{ fontSize: 18, fontWeight: 800 }}>{total ? Math.round((done / total) * 100) : 0}<span style={{ fontSize: 11, color: mut(0.45), fontWeight: 600 }}> %</span></span>
      </div>

      {continueLesson && (
        <button onClick={() => setLesson(continueLesson.l)} className="tap" style={{ width: '100%', marginTop: 10, display: 'flex', alignItems: 'center', gap: 12, background: 'linear-gradient(160deg,#1f0603 0%,#111111 62%)', border: '1px solid rgba(var(--accent-rgb),0.35)', borderRadius: 16, padding: '12px 14px', color: colors.text, fontFamily: 'inherit', cursor: 'pointer', textAlign: 'left' }}>
          <Thumb lesson={continueLesson.l} progress={prog.get(continueLesson.l.id)} width={96} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 10.5, letterSpacing: 1.6, color: colors.accent, fontWeight: 700 }}>CONTINUAR VIENDO</div>
            <div style={{ fontSize: 13.5, fontWeight: 700, marginTop: 4, lineHeight: 1.3 }}>{continueLesson.l.title}</div>
            <div style={{ fontSize: 11, color: mut(0.5), marginTop: 3 }}>{continueLesson.m.title} · {prog.get(continueLesson.l.id)?.pct ?? 0} % visto</div>
          </div>
        </button>
      )}

      <div style={{ fontSize: 11, letterSpacing: 1.5, color: mut(0.4), fontWeight: 600, margin: '20px 4px 9px' }}>MÓDULOS</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {mods.map((m, mi) => {
          const d = m.lessons.filter((l) => prog.get(l.id)?.completed).length
          const isOpen = open.has(m.id)
          const complete = d === m.lessons.length
          return (
            <div key={m.id} className="anim-up" style={{ ...card, overflow: 'hidden', border: `1px solid ${complete ? 'rgba(74,222,128,0.3)' : 'rgba(var(--line-rgb),0.06)'}`, animationDelay: `${Math.min(mi, 6) * 0.06}s` }}>
              <button onClick={() => toggle(m.id)} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 13, padding: '13px 15px', background: 'none', border: 'none', color: colors.text, fontFamily: 'inherit', cursor: 'pointer', textAlign: 'left' }}>
                <div style={{ width: 38, height: 38, flex: 'none', borderRadius: 11, background: complete ? 'rgba(74,222,128,0.15)' : colors.surface2, color: complete ? colors.green : colors.text, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, fontWeight: 800 }}>
                  {complete ? <svg className="anim-pop" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={colors.green} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg> : mi + 1}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 700 }}>{m.title}</div>
                  <div style={{ fontSize: 11, color: mut(0.45), marginTop: 2 }}>{d}/{m.lessons.length} lecciones{m.sequential ? ' · en orden' : ''}{m.description && !zeus ? ` · ${m.description}` : ''}</div>
                  <div style={{ height: 4, background: colors.surface2, borderRadius: 999, overflow: 'hidden', marginTop: 8 }}><div style={{ width: `${m.lessons.length ? (d / m.lessons.length) * 100 : 0}%`, height: '100%', background: complete ? colors.green : colors.accent, borderRadius: 999, transition: 'width .6s cubic-bezier(.22,1,.36,1)' }} /></div>
                </div>
                <span style={{ color: mut(0.4), fontSize: 12, transform: isOpen ? 'rotate(180deg)' : 'none', transition: 'transform .25s' }}>▾</span>
              </button>
              <div className="acc-body" style={{ maxHeight: isOpen ? m.lessons.length * 92 + 20 + (zeus ? 160 : 0) : 0, opacity: isOpen ? 1 : 0 }}>
                <div style={{ padding: '0 12px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {zeus && isOpen && (() => {
                    const mins = Math.round(m.lessons.reduce((a, l) => a + (l.duration_s ?? 0), 0) / 60)
                    const intro = m.description?.trim()
                      ? m.description.trim()
                      : `Vamos con «${m.title}».`
                    const extra = complete ? 'Este ya lo dominas. Repásalo cuando quieras.' : `${m.lessons.length} ${m.lessons.length === 1 ? 'lección' : 'lecciones'}${mins ? `, unos ${mins} minutos` : ''}${m.sequential ? ', en orden' : ''}. ¡Atento!`
                    return (
                      <div key={m.id + '-z'} className="bubble-in" style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginBottom: 4 }}>
                        <ZeusAvatar size={40} expresion={complete ? 'feliz' : 'guino'} />
                        <ZeusBubble style={{ flex: 1, fontSize: 12.5, fontWeight: 600 }}>
                          <span style={{ display: 'block', fontSize: 10, letterSpacing: 1.2, fontWeight: 800, color: '#8a6d12', marginBottom: 3 }}>DE QUÉ VA ESTE MÓDULO</span>
                          {intro} <span style={{ fontWeight: 500, color: '#3a3a3a' }}>{extra}</span>
                        </ZeusBubble>
                      </div>
                    )
                  })()}
                  {m.lessons.map((l, li) => {
                    const p = prog.get(l.id)
                    const isLocked = locked(m, li)
                    return (
                      <button key={l.id} disabled={isLocked} onClick={() => setLesson(l)} className="tap" style={{ display: 'flex', gap: 12, alignItems: 'center', background: colors.surface2, border: '1px solid rgba(var(--line-rgb),0.05)', borderRadius: 12, padding: 8, color: colors.text, fontFamily: 'inherit', cursor: isLocked ? 'default' : 'pointer', textAlign: 'left', opacity: isLocked ? 0.45 : 1 }}>
                        <Thumb lesson={l} progress={p} width={110} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 600, lineHeight: 1.3 }}>{l.title}</div>
                          <div style={{ fontSize: 10.5, fontWeight: 600, marginTop: 4, color: p?.completed ? colors.green : p && p.pct > 0 ? colors.amber : mut(0.45) }}>
                            {isLocked ? '🔒 Completa la anterior' : p?.completed ? '✓ Completada' : p && p.pct > 0 ? `${p.pct} % visto` : 'Sin ver'}{l.duration_s ? ` · ${fmtDuration(l.duration_s)}` : ''}
                          </div>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function Thumb({ lesson, progress, width }: { lesson: AcademyLesson; progress?: LessonProgress | null; width: number }) {
  const src = lesson.kind === 'video' && lesson.video_id ? youtubeThumb(lesson.video_id) : null
  const icon = lesson.kind === 'link'
    ? <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#f5a99f" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" /><path d="M14 2v6h6" /></svg>
    : lesson.kind === 'task'
    ? <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#4ade80" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11" /></svg>
    : <svg width="16" height="16" viewBox="0 0 24 24" fill="#fff"><path d="M7 4.5v15l13-7.5z" /></svg>
  return (
    <div style={{ position: 'relative', width, flex: 'none', aspectRatio: '16/9', borderRadius: 9, overflow: 'hidden', background: colors.surface1, border: '1px solid rgba(var(--line-rgb),0.06)' }}>
      {src ? <img src={src} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} /> : <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(120% 100% at 90% 0%, #3a0904 0%, #150605 50%, #0d0d0d 100%)' }} />}
      <span style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%,-50%)', width: 28, height: 28, borderRadius: '50%', background: progress?.completed ? 'rgba(74,222,128,0.92)' : 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {progress?.completed ? <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#062" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg> : icon}
      </span>
      {progress && progress.pct > 0 && !progress.completed && <div style={{ position: 'absolute', left: 0, bottom: 0, height: 3, width: `${progress.pct}%`, background: colors.accent }} />}
    </div>
  )
}

function Ring({ pct, size }: { pct: number; size: number }) {
  const R = size / 2 - 5
  const C = 2 * Math.PI * R
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ flex: 'none', transform: 'rotate(-90deg)' }}>
      <circle cx={size / 2} cy={size / 2} r={R} fill="none" stroke="rgba(var(--line-rgb),0.08)" strokeWidth="5" />
      <circle className="ring-fill" cx={size / 2} cy={size / 2} r={R} fill="none" stroke={pct >= 1 ? colors.green : colors.accent} strokeWidth="5" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - pct)} />
    </svg>
  )
}

function LessonView({ clientId, lesson, moduleTitle, progress, next, onProgress, onOpen, onBack }: {
  clientId: string; lesson: AcademyLesson; moduleTitle: string; progress: LessonProgress | null; next: AcademyLesson | null
  onProgress: (p: LessonProgress) => void; onOpen: (l: AcademyLesson) => void; onBack: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [justDone, setJustDone] = useState(false)

  const save = async (pos: number, dur: number | null, force?: boolean) => {
    try {
      const wasDone = progress?.completed ?? false
      const p = await saveProgress(clientId, lesson.id, pos, dur ?? lesson.duration_s, force)
      onProgress(p)
      if (!wasDone && p.completed) setJustDone(true)
    } catch { /* se reintenta en el siguiente tick */ }
  }

  const toggleDone = async () => {
    setBusy(true)
    await save(progress?.last_position_s ?? 0, lesson.duration_s, !(progress?.completed ?? false))
    setBusy(false)
  }

  return (
    <div className="anim-fade">
      <button onClick={onBack} style={{ display: 'flex', alignItems: 'center', gap: 5, background: 'none', border: 'none', color: mut(0.6), fontFamily: 'inherit', fontSize: 12.5, fontWeight: 600, cursor: 'pointer', padding: 0, marginBottom: 12 }}>‹ {moduleTitle}</button>
      {lesson.kind === 'video' && lesson.video_id ? (
        <YouTubePlayer
          videoId={lesson.video_id}
          startAt={progress && !progress.completed ? progress.last_position_s : 0}
          autoplay
          onProgress={(pos, dur) => save(pos, dur)}
          onEnded={(dur) => save(dur, dur, true)}
        />
      ) : lesson.kind === 'link' && lesson.video_id ? (
        <a href={lesson.video_id} target="_blank" rel="noopener" onClick={() => save(progress?.last_position_s ?? 0, lesson.duration_s, true)} style={{ display: 'flex', alignItems: 'center', gap: 14, background: 'linear-gradient(160deg,#1f0603 0%,#111111 62%)', border: '1px solid rgba(var(--accent-rgb),0.35)', borderRadius: 16, padding: 18, textDecoration: 'none', color: colors.text }}>
          <span style={{ width: 44, height: 44, flex: 'none', borderRadius: 12, background: 'rgba(var(--accent-rgb),0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={colors.accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" /><path d="M14 2v6h6M8 13h8M8 17h5" /></svg></span>
          <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 14, fontWeight: 700 }}>Abrir documento</div><div style={{ fontSize: 11.5, color: mut(0.55), marginTop: 2 }}>Se abre en una pestaña nueva</div></div>
          <span style={{ fontSize: 18, color: colors.accent }}>↗</span>
        </a>
      ) : (
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, background: 'rgba(74,222,128,0.08)', border: '1px solid rgba(74,222,128,0.3)', borderRadius: 16, padding: 18 }}>
          <span style={{ width: 44, height: 44, flex: 'none', borderRadius: 12, background: 'rgba(74,222,128,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={colors.green} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11" /></svg></span>
          <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 14, fontWeight: 700 }}>Tarea para completar</div><div style={{ fontSize: 11.5, color: mut(0.55), marginTop: 2 }}>Márcala como hecha cuando la termines</div></div>
        </div>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 14, flexWrap: 'wrap', fontSize: 11.5, color: mut(0.5) }}>
        <span style={{ fontSize: 10.5, fontWeight: 700, color: '#f5a99f', background: 'rgba(var(--accent-rgb),0.12)', border: '1px solid rgba(var(--accent-rgb),0.3)', padding: '3px 9px', borderRadius: 999 }}>{moduleTitle}</span>
        {lesson.duration_s && <span>{fmtDuration(lesson.duration_s)}</span>}
        {progress && progress.pct > 0 && <span>· {progress.pct} % visto</span>}
      </div>
      <div style={{ fontSize: 19, fontWeight: 800, lineHeight: 1.3, marginTop: 9 }}>{lesson.title}</div>
      {lesson.description && <div style={{ fontSize: 12.5, color: mut(0.65), lineHeight: 1.55, marginTop: 8 }}>{lesson.description}</div>}

      <button onClick={toggleDone} disabled={busy} className="tap" style={{ width: '100%', marginTop: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 9, background: progress?.completed ? 'rgba(74,222,128,0.12)' : colors.surface1, color: progress?.completed ? colors.green : colors.text, border: `1px solid ${progress?.completed ? 'rgba(74,222,128,0.4)' : 'rgba(var(--line-rgb),0.1)'}`, borderRadius: 12, padding: 12, fontFamily: 'inherit', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
        {progress?.completed && <svg className={justDone ? 'anim-pop' : undefined} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={colors.green} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}
        {progress?.completed ? 'Lección completada' : 'Marcar como vista'}
      </button>
      {lesson.kind === 'video' && <div style={{ fontSize: 11, color: mut(0.4), textAlign: 'center', marginTop: 8 }}>Se marca sola al ver el {COMPLETE_PCT} % del vídeo.</div>}

      {next && (
        <>
          <div style={{ fontSize: 11, letterSpacing: 1.5, color: mut(0.4), fontWeight: 600, margin: '22px 4px 11px' }}>SIGUIENTE LECCIÓN</div>
          <button onClick={() => onOpen(next)} className="tap" style={{ width: '100%', display: 'flex', gap: 12, alignItems: 'center', ...card, padding: 10, color: colors.text, fontFamily: 'inherit', cursor: 'pointer', textAlign: 'left' }}>
            <Thumb lesson={next} width={120} />
            <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 13, fontWeight: 600, lineHeight: 1.3 }}>{next.title}</div><div style={{ fontSize: 10.5, color: mut(0.45), marginTop: 4 }}>{next.duration_s ? fmtDuration(next.duration_s) : 'Vídeo'}</div></div>
            <span style={{ color: colors.accent, fontWeight: 700 }}>›</span>
          </button>
        </>
      )}
    </div>
  )
}
