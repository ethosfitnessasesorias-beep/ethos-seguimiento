import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { colors, mut } from '../theme'

interface Props {
  title: string
  onClose: () => void
  children: ReactNode
}

/** Estilo de las ventanas: 'sheet' (sube desde abajo) o 'center' (centrada, fondo difuminado). */
export const ModalStyle = createContext<'sheet' | 'center'>('sheet')

// Sigue el "visual viewport" para que, al abrirse el teclado del móvil, el
// panel suba por encima de él y no tape los campos.
function useVisualViewport() {
  const [vp, setVp] = useState({ height: window.innerHeight, top: 0 })
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const update = () => setVp({ height: vv.height, top: vv.offsetTop })
    update()
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
    }
  }, [])
  return vp
}

export default function Modal({ title, onClose, children }: Props) {
  const vp = useVisualViewport()
  const center = useContext(ModalStyle) === 'center'
  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        left: 0,
        top: vp.top,
        width: '100%',
        height: vp.height,
        zIndex: center ? 400 : 100, // centrada: por encima de las pantallas de análisis
        background: center ? 'rgba(0,0,0,0.55)' : 'rgba(0,0,0,0.6)',
        backdropFilter: center ? 'blur(14px) saturate(120%)' : 'blur(4px)',
        WebkitBackdropFilter: center ? 'blur(14px) saturate(120%)' : 'blur(4px)',
        display: 'flex',
        alignItems: center ? 'center' : 'flex-end',
        justifyContent: 'center',
        padding: center ? 18 : 0,
        animation: center ? 'lu-bg .2s ease-out both' : undefined,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: center ? 400 : 460,
          maxHeight: '100%',
          overflowY: 'auto',
          background: colors.surface1,
          border: '1px solid rgba(var(--line-rgb),0.1)',
          borderRadius: center ? 22 : '22px 22px 0 0',
          padding: '20px 20px 24px',
          animation: center ? 'modal-pop .26s cubic-bezier(.2,.9,.3,1.15)' : 'sheet-up .18s ease-out',
          boxShadow: center ? '0 24px 60px rgba(0,0,0,0.55)' : undefined,
        }}
        className="om-scroll"
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, position: 'sticky', top: 0, background: colors.surface1, zIndex: 1 }}>
          <div style={{ fontSize: 16, fontWeight: 700 }}>{title}</div>
          <button
            onClick={onClose}
            style={{ background: colors.surface2, border: 'none', borderRadius: 999, width: 30, height: 30, color: mut(0.6), cursor: 'pointer', fontSize: 15 }}
          >
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
