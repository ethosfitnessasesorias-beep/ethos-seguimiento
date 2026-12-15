import { Component, type ReactNode } from 'react'

// Red de seguridad: si una pantalla falla por algo inesperado, en vez de
// quedarse la app en blanco se muestra un aviso con un botón para recargar.
export default class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(error: unknown) { console.error('[ETHOS] error en pantalla:', error) }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, padding: 28, background: '#080808', color: '#F5F5F5', fontFamily: 'Montserrat, system-ui, sans-serif', textAlign: 'center' }}>
        <img src="/assets/ethos-logo.png" alt="" style={{ height: 54, opacity: 0.9 }} />
        <div style={{ fontSize: 18, fontWeight: 800 }}>Algo no ha ido bien</div>
        <div style={{ fontSize: 13.5, lineHeight: 1.5, color: 'rgba(var(--text-rgb),0.6)', maxWidth: 320 }}>Tus datos están a salvo. Recarga la app; si vuelve a pasar, avisa a tu entrenador.</div>
        <button onClick={() => window.location.reload()} style={{ background: 'var(--accent)', color: '#fff', border: 'none', borderRadius: 13, padding: '13px 26px', fontFamily: 'inherit', fontSize: 14.5, fontWeight: 800, cursor: 'pointer' }}>Recargar</button>
      </div>
    )
  }
}
