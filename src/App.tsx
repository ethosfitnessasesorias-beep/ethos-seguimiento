import { lazy, Suspense, useEffect, useState } from 'react'
import { colors, mut } from './theme'
import { useAuth } from './lib/auth'
import Login from './screens/Login'
import Invitacion from './screens/Invitacion'
import ResetPassword from './screens/ResetPassword'
import ContratoGate from './components/client/ContratoGate'
import ClienteInactivo from './screens/ClienteInactivo'

// Cada perfil descarga solo su parte de la app (la del entrenador no viaja al
// móvil del cliente, ni al revés). Si un trozo no carga porque se acaba de
// publicar una versión nueva, se recarga la página una vez para cogerla.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function lazyApp<T extends { default: React.ComponentType<any> }>(load: () => Promise<T>) {
  return lazy(() => load().then((m) => { try { sessionStorage.removeItem('ethos.chunk.retry') } catch { /* nada */ } return m }).catch((e) => {
    let retried = true
    try { retried = sessionStorage.getItem('ethos.chunk.retry') === '1'; sessionStorage.setItem('ethos.chunk.retry', '1') } catch { /* nada */ }
    if (!retried) { window.location.reload(); return new Promise<T>(() => {}) }
    throw e
  }))
}
const ClientApp = lazyApp(() => import('./components/client/ClientApp'))
const TrainerApp = lazyApp(() => import('./components/trainer/TrainerApp'))

function readInviteToken(): string | null {
  const t = new URLSearchParams(window.location.search).get('invite')
  return t && /^[0-9a-f-]{36}$/i.test(t) ? t : null
}

function clearInviteParam() {
  window.history.replaceState({}, '', window.location.pathname)
}

export default function App() {
  const { loading, session, profile, recovery, refreshProfile, signOut } = useAuth()
  const [inviteToken, setInviteToken] = useState<string | null>(readInviteToken)
  const [splashDone, setSplashDone] = useState(false)

  // La animación de inicio se muestra al menos ~1,6 s en la primera carga.
  useEffect(() => {
    const t = setTimeout(() => setSplashDone(true), 1600)
    return () => clearTimeout(t)
  }, [])

  if (loading || !splashDone) return <Splash />

  // Restablecer contraseña (tras pulsar el enlace del correo).
  if (recovery) return <ResetPassword />

  // Registro por invitación (enlace ?invite=…)
  if (!session && inviteToken) {
    return (
      <Invitacion
        token={inviteToken}
        onDone={() => {
          clearInviteParam()
          setInviteToken(null)
        }}
      />
    )
  }

  if (!session) return <Login />
  // Sesión iniciada pero sin ficha: si venía con invitación, completarla ahí.
  if (!profile && inviteToken) {
    return (
      <Invitacion
        token={inviteToken}
        onDone={() => {
          clearInviteParam()
          setInviteToken(null)
        }}
      />
    )
  }
  if (!profile) return <ProfileSetup userId={session.user.id} email={session.user.email ?? null} onDone={refreshProfile} />

  if (profile.role === 'trainer') return <Suspense fallback={<Splash />}><TrainerApp profile={profile} onSignOut={signOut} /></Suspense>

  // Clientes dados de baja: acceso bloqueado.
  if ((profile.status ?? 'active') === 'inactive') return <ClienteInactivo onSignOut={signOut} />

  // El cliente no entra a la app hasta firmar el contrato.
  if (!profile.contract_signed_at) return <ContratoGate profile={profile} onSigned={refreshProfile} />

  return <Suspense fallback={<Splash />}><ClientApp profile={profile} onSignOut={signOut} /></Suspense>
}

function Splash() {
  return (
    <div className="splash">
      <div className="splash-logo-wrap">
        <div className="splash-glow" />
        <img className="splash-logo" src="/assets/ethos-logo.png" alt="ETHOS GYM" />
      </div>
      <div className="splash-title">ETHOS GYM · SEGUIMIENTO</div>
      <div className="splash-bar" />
    </div>
  )
}

// Hay cuenta pero no hay ficha: la cuenta no ha entrado con invitación (o el
// alta se quedó a medias). Nadie puede crearse una ficha por su cuenta; sólo
// se entra con el enlace que manda el entrenador.
function ProfileSetup({ email }: { userId: string; email: string | null; onDone: () => Promise<void> }) {
  const { signOut } = useAuth()
  return (
    <div style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 22 }}>
      <div style={{ width: '100%', maxWidth: 360, background: colors.surface1, border: '1px solid rgba(255,255,255,0.07)', borderRadius: 20, padding: 24 }}>
        <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 6 }}>Tu cuenta aún no tiene acceso</div>
        <div style={{ fontSize: 13, color: mut(0.6), lineHeight: 1.55, marginBottom: 18 }}>
          A ETHOS se entra con el enlace de invitación que te envía tu entrenador. Si ya lo tienes, ábrelo de nuevo para terminar el alta{email ? <> con <b style={{ color: colors.text }}>{email}</b></> : null}. Si no, pídeselo.
        </div>
        <button
          onClick={signOut}
          style={{ width: '100%', background: colors.surface2, color: colors.text, border: '1px solid rgba(255,255,255,0.1)', borderRadius: 12, padding: 14, fontFamily: 'inherit', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}
        >
          Cerrar sesión
        </button>
      </div>
    </div>
  )
}
