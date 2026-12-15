import { useEffect, useLayoutEffect, useState } from 'react'
import { colors, mut } from '../../theme'
import { supabase } from '../../lib/supabase'
import Zeus, { ZeusBubble, type ZeusExpresion, type ZeusPose } from '../zeus/Zeus'

// ============================================================
//  TUTORIAL de bienvenida (cliente), guiado por Zeus
// ============================================================
// Sale la primera vez que el cliente entra con su cuenta. Se recuerda en su
// cuenta (metadatos de usuario), así no vuelve a salir en otro móvil; y en el
// propio dispositivo, por si no hay conexión. Se puede repetir desde Ajustes.

const LS_KEY = (uid: string) => `ethos.tour.v1.${uid}`
export const TOUR_EVENT = 'ethos:tour'

export async function tourSeen(uid: string): Promise<boolean> {
  try { if (localStorage.getItem(LS_KEY(uid))) return true } catch { /* sin almacenamiento */ }
  try {
    const { data } = await supabase.auth.getUser()
    if (data.user?.user_metadata?.tour_done) { try { localStorage.setItem(LS_KEY(uid), '1') } catch { /* nada */ } return true }
    return false
  } catch {
    return true // sin conexión: mejor no molestar
  }
}

async function markTourSeen(uid: string) {
  try { localStorage.setItem(LS_KEY(uid), '1') } catch { /* nada */ }
  try { await supabase.auth.updateUser({ data: { tour_done: true } }) } catch { /* se queda en el dispositivo */ }
}

/** Para volver a lanzarlo (desde Ajustes). */
export function replayTour() { window.dispatchEvent(new Event(TOUR_EVENT)) }

interface Step { target?: string; title: string; text: string; expresion: ZeusExpresion; pose: ZeusPose }

function steps(name: string): Step[] {
  return [
    { title: `¡Bienvenido al Olimpo${name ? `, ${name}` : ''}!`, text: 'Soy Zeus y voy a entrenar contigo. Te enseño la app en un minuto.', expresion: 'motivado', pose: 'rayo' },
    { target: 'tab-perfil', title: 'Inicio', text: 'Lo que te toca hoy, tu progreso y tus logros, de un vistazo.', expresion: 'feliz', pose: 'reposo' },
    { target: 'tab-entreno', title: 'Entreno', text: 'Tu rutina, serie a serie. Apunta kg, reps y RIR: yo lo comparo con la última vez.', expresion: 'motivado', pose: 'flexion' },
    { target: 'tab-seguimiento', title: 'Seguimiento', text: 'Peso, perímetros, fotos y pasos. Sin datos no hay progreso.', expresion: 'guino', pose: 'reposo' },
    { target: 'tab-agenda', title: 'Agenda', text: 'Lo que toca cada día. Márcalo como hecho: tu entrenador lo ve todo.', expresion: 'serio', pose: 'reposo' },
    { target: 'tab-academia', title: 'Academia', text: 'Vídeos para entender el porqué: entrenamiento, nutrición, mindset y consejos. Aprender también es entrenar.', expresion: 'guino', pose: 'reposo' },
    { target: 'tab-material', title: 'Material', text: 'Tus documentos, planes y formularios, como el reporte semanal.', expresion: 'feliz', pose: 'reposo' },
    { target: 'notif', title: 'Avisos', text: 'Aquí te llegan los mensajes y recordatorios de tu entrenador.', expresion: 'sorprendido', pose: 'reposo' },
    { target: 'chat', title: 'Chat', text: '¿Dudas? Escribe a tu entrenador por WhatsApp desde aquí.', expresion: 'guino', pose: 'reposo' },
    { target: 'ajustes', title: 'Ajustes', text: 'Tu perfil completo, tus datos y las notificaciones. Desde aquí puedes repetir este tutorial.', expresion: 'serio', pose: 'reposo' },
    { title: '¡Listo!', text: 'Ahora te toca a ti. El Olimpo no se conquista desde el sofá.', expresion: 'feliz', pose: 'victoria' },
  ]
}

const rectOf = (t?: string) => {
  if (!t) return null
  const el = document.querySelector(`[data-tour="${t}"]`) as HTMLElement | null
  if (!el) return null
  const r = el.getBoundingClientRect()
  return r.width > 0 ? r : null
}

export default function Tutorial({ uid, name, onClose }: { uid: string; name: string; onClose: () => void }) {
  // Sólo los pasos cuyo botón existe en esta cuenta (p. ej. sin Academia, no se
  // explica). Se comprueba al avanzar, porque algún botón (el chat) aparece un
  // instante después de abrir la app.
  const [all] = useState(() => steps(name))
  const [i, setI] = useState(0)
  const exists = (k: number) => !all[k].target || !!rectOf(all[k].target)
  const list = all.filter((_, k) => k === i || exists(k))
  const step = all[i]
  const pos = list.indexOf(step)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const [vh, setVh] = useState(window.innerHeight)

  useLayoutEffect(() => {
    const upd = () => { setRect(rectOf(step.target)); setVh(window.innerHeight) }
    upd()
    window.addEventListener('resize', upd)
    return () => window.removeEventListener('resize', upd)
  }, [step])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') finish() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }) // eslint-disable-line react-hooks/exhaustive-deps

  const finish = () => { markTourSeen(uid); onClose() }
  const go = (dir: 1 | -1) => {
    for (let k = i + dir; k >= 0 && k < all.length; k += dir) if (exists(k)) { setI(k); return }
    if (dir === 1) finish()
  }
  const next = () => go(1)
  const last = i === all.length - 1
  const pad = 6
  // La tarjeta va donde haya sitio: encima del botón si está abajo, debajo si está arriba.
  const below = rect ? rect.top < vh / 2 : false

  const panel = (
    <div key={i} className="bubble-in" style={{ maxWidth: 420, width: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6 }}>
        <div className="zeus-pop" style={{ flex: 'none', marginBottom: -4 }}>
          <div className="zeus-float"><Zeus expresion={step.expresion} pose={step.pose} size={rect ? 88 : 116} /></div>
        </div>
        <div style={{ flex: 1, minWidth: 0, marginBottom: 8 }}>
          <ZeusBubble>
            <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 3 }}>{step.title}</div>
            <div style={{ fontSize: 13, fontWeight: 500, lineHeight: 1.4, color: '#2a2a2a' }}>{step.text}</div>
          </ZeusBubble>
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12 }}>
        <span style={{ flex: 1, fontSize: 12, fontWeight: 700, color: mut(0.5) }}>{pos + 1} / {list.length}</span>
        {!last && <button onClick={finish} style={{ background: 'none', border: 'none', color: mut(0.6), fontFamily: 'inherit', fontSize: 12.5, fontWeight: 600, cursor: 'pointer', padding: '8px 6px' }}>Saltar</button>}
        {i > 0 && !last && <button onClick={() => go(-1)} aria-label="Anterior" style={{ background: colors.surface2, border: '1px solid rgba(var(--line-rgb),0.12)', color: colors.text, fontFamily: 'inherit', fontSize: 13, fontWeight: 700, cursor: 'pointer', padding: '8px 13px', borderRadius: 999 }}>‹</button>}
        <button onClick={next} style={{ background: colors.accent, border: 'none', color: '#fff', fontFamily: 'inherit', fontSize: 13, fontWeight: 700, cursor: 'pointer', padding: '9px 18px', borderRadius: 999 }}>
          {i === 0 ? 'Empezar' : last ? '¡A entrenar!' : 'Siguiente'}
        </button>
      </div>
    </div>
  )

  return (
    <div role="dialog" aria-label="Tutorial de la app" style={{ position: 'fixed', inset: 0, zIndex: 400 }} onClick={(e) => e.stopPropagation()}>
      {rect ? (
        <div style={{ position: 'fixed', left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2, borderRadius: 14, animation: 'tour-ring 1.8s ease-in-out infinite', transition: 'left .35s cubic-bezier(.3,.8,.3,1), top .35s cubic-bezier(.3,.8,.3,1), width .35s, height .35s', pointerEvents: 'none' }} />
      ) : (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.82)', backdropFilter: 'blur(3px)' }} />
      )}
      <div style={{
        position: 'fixed', left: 0, right: 0, display: 'flex', justifyContent: 'center', padding: '0 16px',
        ...(rect
          ? below ? { top: rect.bottom + pad + 14 } : { bottom: vh - rect.top + pad + 14 }
          : { top: '50%', transform: 'translateY(-50%)' }),
      }}>
        {panel}
      </div>
    </div>
  )
}
