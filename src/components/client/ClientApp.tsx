import { useEffect, useState } from 'react'
import { hasFeature } from '../../lib/features'
import { colors, mut } from '../../theme'
import { getMyTrainer, whatsappLink, type Profile } from '../../lib/db'
import type { FormLink } from '../../lib/events'
import { useAuth } from '../../lib/auth'
import { listNotifications, type NotificationItem } from '../../lib/messages'
import { Bell, User, Pulse, Calendar, FileIcon, Gear, Dumbbell, GraduationCap } from '../icons'
import Settings from '../Settings'
import Perfil from './Perfil'
import Panel from './Panel'
import { useUiRango } from '../zeus/useZeusRango'
import Tutorial, { TOUR_EVENT, tourSeen } from './Tutorial'
import Seguimiento from './Seguimiento'
import Material from './Material'
import Agenda from './Agenda'
import Entreno from './Entreno'
import Academia from './Academia'
import Notificaciones from './Notificaciones'
import InstallPrompt from './InstallPrompt'
import NotifPrompt from './NotifPrompt'

export type ClientTab = 'perfil' | 'entreno' | 'seguimiento' | 'agenda' | 'academia' | 'material'

const titles: Record<ClientTab, string> = {
  perfil: 'Perfil',
  entreno: 'Entreno',
  seguimiento: 'Seguimiento',
  agenda: 'Agenda',
  academia: 'Academia',
  material: 'Material',
}

interface Props {
  profile: Profile
  onSignOut: () => void
}

export default function ClientApp({ profile, onSignOut }: Props) {
  const { refreshProfile } = useAuth()
  const [cTab, setCTab] = useState<ClientTab>('perfil')
  const [openFormType, setOpenFormType] = useState<FormLink | null>(null)
  const [openMetricAction, setOpenMetricAction] = useState<'weight' | 'perim' | 'photo' | 'steps' | null>(null)
  const [openDayId, setOpenDayId] = useState<string | null>(null)
  const [immersive, setImmersive] = useState(false)
  const [messages, setMessages] = useState<NotificationItem[]>([])
  const [showNotif, setShowNotif] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [trainer, setTrainer] = useState<{ full_name: string | null; phone: string | null } | null>(null)

  useEffect(() => {
    getMyTrainer().then(setTrainer).catch(() => {})
  }, [])

  const openChat = () => {
    const link = whatsappLink(
      trainer?.phone,
      `Hola${trainer?.full_name ? ' ' + trainer.full_name.split(' ')[0] : ''}, soy ${profile.full_name?.split(' ')[0] || 'tu cliente'} 👋`,
    )
    if (link) window.open(link, '_blank')
  }

  const loadMessages = () => {
    listNotifications(profile).then(setMessages).catch(() => {})
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(loadMessages, [profile.id, profile.messages_read_until])
  const unread = messages.filter((m) => !m.read).length

  const openForm = (formType: FormLink) => {
    setOpenFormType(formType)
    setCTab('material')
  }

  const openMetric = (action: 'weight' | 'perim' | 'photo' | 'steps') => {
    setOpenMetricAction(action)
    setCTab('seguimiento')
  }

  const openWhatsApp = (message: string) => {
    const link = whatsappLink(trainer?.phone, message)
    if (link) window.open(link, '_blank')
  }

  const showEntreno = hasFeature(profile, 'rutinas')
  const showAcademia = hasFeature(profile, 'academia')
  const showExp = hasFeature(profile, 'experiencia')

  // Tutorial de bienvenida: la primera vez que entra, y cuando lo pide desde Ajustes.
  const [tour, setTour] = useState(false)
  useEffect(() => {
    if (!showExp) return
    let alive = true
    tourSeen(profile.id).then((seen) => { if (alive && !seen) { setCTab('perfil'); setTour(true) } })
    const replay = () => { setShowSettings(false); setShowNotif(false); setImmersive(false); setCTab('perfil'); setTour(true) }
    window.addEventListener(TOUR_EVENT, replay)
    return () => { alive = false; window.removeEventListener(TOUR_EVENT, replay) }
  }, [profile.id, showExp])
  // La interfaz evoluciona con el rango (o la que el cliente haya elegido).
  const ui = useUiRango(profile.id)
  useEffect(() => {
    if (!showExp) return
    document.documentElement.setAttribute('data-rango', ui)
    return () => document.documentElement.removeAttribute('data-rango')
  }, [showExp, ui])
  const tabColor = (k: ClientTab) => (cTab === k ? colors.accent : mut(0.45))
  const tabs: { key: ClientTab; label: string; icon: React.ReactNode }[] = [
    { key: 'perfil', label: showExp ? 'Inicio' : 'Perfil', icon: showExp ? <HomeIcon /> : <User /> },
    ...(showEntreno ? [{ key: 'entreno' as const, label: 'Entreno', icon: <Dumbbell /> }] : []),
    { key: 'seguimiento', label: 'Seguimiento', icon: <Pulse /> },
    { key: 'agenda', label: 'Agenda', icon: <Calendar /> },
    ...(showAcademia ? [{ key: 'academia' as const, label: 'Academia', icon: <GraduationCap /> }] : []),
    { key: 'material', label: 'Material', icon: <FileIcon size={22} stroke="currentColor" /> },
  ]

  return (
    <div
      style={{
        minHeight: '100dvh',
        display: 'flex',
        justifyContent: 'center',
        background: 'radial-gradient(900px 500px at 50% -10%, #161616 0%, #080808 55%)',
      }}
    >
      <div
        className="t-app"
        style={{
          width: '100%',
          maxWidth: 480,
          height: '100dvh',
          background: colors.bg,
          display: 'flex',
          flexDirection: 'column',
          borderLeft: '1px solid rgba(var(--line-rgb),0.05)',
          borderRight: '1px solid rgba(var(--line-rgb),0.05)',
          position: 'relative',
        }}
      >
        {/* header (se oculta durante el entreno para vista limpia) */}
        {!immersive && (
        <div
          className="t-header"
          style={{
            flex: 'none',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: 'max(14px, env(safe-area-inset-top)) 20px 14px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <img src="/assets/ethos-logo.png" style={{ height: 30, width: 'auto' }} />
            <div style={{ lineHeight: 1.05 }}>
              <div style={{ fontSize: 9, letterSpacing: 2.5, color: mut(0.45), fontWeight: 600 }}>ETHOS GYM</div>
              <div style={{ fontSize: 15, fontWeight: 700 }}>{cTab === 'perfil' && showExp ? 'Inicio' : titles[cTab]}</div>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {trainer?.phone && (
              <IconCircle onClick={openChat} title="Chatear con tu entrenador" tour="chat">
                <ChatIcon />
              </IconCircle>
            )}
            <div style={{ position: 'relative' }}>
              <IconCircle onClick={() => setShowNotif(true)} title="Notificaciones" tour="notif">
                <Bell size={18} />
              </IconCircle>
              {unread > 0 && (
                <span style={{ position: 'absolute', top: -2, right: -2, minWidth: 17, height: 17, padding: '0 4px', borderRadius: 999, background: colors.accent, color: '#fff', fontSize: 10, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', border: '2px solid #080808' }}>
                  {unread}
                </span>
              )}
            </div>
            <IconCircle onClick={() => setShowSettings(true)} title="Ajustes" tour="ajustes">
              <Gear size={18} />
            </IconCircle>
          </div>
        </div>

        )}

        {/* scroll body */}
        <div className="om-scroll" data-app-scroll style={{ flex: 1, overflowY: 'auto', padding: immersive ? '0 18px 0' : '4px 18px 26px' }}>
          <InstallPrompt />
          <NotifPrompt clientId={profile.id} />
          {cTab === 'perfil' && showExp && <Panel profile={profile} onOpenForm={openForm} onOpenMetric={openMetric} onOpenWhatsApp={openWhatsApp} onAdherenceChange={refreshProfile} onOpenWorkout={showEntreno ? (dayId) => { setOpenDayId(dayId); setCTab('entreno') } : undefined} onOpenSettings={() => setShowSettings(true)} onOpenTab={(t) => { if (t === 'entreno' && !showEntreno) return; setCTab(t) }} />}
          {cTab === 'perfil' && !showExp && <Perfil profile={profile} onOpenForm={openForm} onOpenMetric={openMetric} onOpenWhatsApp={openWhatsApp} onAdherenceChange={refreshProfile} onOpenWorkout={showEntreno ? (dayId) => { setOpenDayId(dayId); setCTab('entreno') } : undefined} />}
          {cTab === 'entreno' && showEntreno && <Entreno profile={profile} openDayId={openDayId} onConsumed={() => setOpenDayId(null)} onImmersiveChange={setImmersive} />}
          {cTab === 'seguimiento' && <Seguimiento profile={profile} initialAction={openMetricAction} onConsumed={() => setOpenMetricAction(null)} />}
          {cTab === 'agenda' && <Agenda clientId={profile.id} onOpenForm={openForm} onOpenMetric={openMetric} onOpenWhatsApp={openWhatsApp} onAdherenceChange={refreshProfile} onOpenWorkout={showEntreno ? (dayId) => { setOpenDayId(dayId); setCTab('entreno') } : undefined} />}
          {cTab === 'academia' && showAcademia && <Academia clientId={profile.id} zeus={showExp} />}
          {cTab === 'material' && <Material profile={profile} initialFormType={openFormType} onConsumed={() => setOpenFormType(null)} />}
        </div>

        {/* bottom tab bar (se oculta durante el entreno para vista limpia) */}
        {!immersive && (
        <div
          className="t-tabbar"
          style={{
            flex: 'none',
            display: 'grid',
            gridTemplateColumns: `repeat(${tabs.length},1fr)`,
            padding: '10px 4px calc(14px + env(safe-area-inset-bottom))',
            background: 'rgba(13,13,13,0.92)',
            backdropFilter: 'blur(12px)',
            borderTop: '1px solid rgba(var(--line-rgb),0.07)',
          }}
        >
          {tabs.map((t) => (
            <button
              key={t.key}
              data-tour={`tab-${t.key}`}
              className={cTab === t.key ? 't-act' : undefined}
              onClick={() => { if (t.key !== 'entreno') setImmersive(false); setCTab(t.key) }}
              style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, color: tabColor(t.key) }}
            >
              {t.icon}
              <span style={{ fontSize: tabs.length > 6 ? 8.5 : 9.5, fontWeight: 600 }}>{t.label}</span>
            </button>
          ))}
        </div>
        )}
      </div>

      {showNotif && (
        <Notificaciones
          profile={profile}
          items={messages}
          onClose={() => {
            setShowNotif(false)
            refreshProfile()
          }}
        />
      )}

      {showSettings && <Settings profile={profile} onSignOut={onSignOut} onClose={() => setShowSettings(false)} />}

      {tour && <Tutorial uid={profile.id} name={profile.full_name?.trim().split(/\s+/)[0] ?? ''} onClose={() => setTour(false)} />}
    </div>
  )
}

function ChatIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#25D366" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
    </svg>
  )
}

function HomeIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 10.5L12 3l9 7.5" /><path d="M5 9.5V20h5v-6h4v6h5V9.5" />
    </svg>
  )
}

function IconCircle({ children, onClick, title, tour }: { children: React.ReactNode; onClick?: () => void; title?: string; tour?: string }) {
  return (
    <button
      onClick={onClick}
      title={title}
      data-tour={tour}
      style={{
        width: 38,
        height: 38,
        borderRadius: '50%',
        background: colors.surface2,
        border: '1px solid rgba(var(--line-rgb),0.08)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: onClick ? 'pointer' : 'default',
        padding: 0,
      }}
    >
      {children}
    </button>
  )
}
