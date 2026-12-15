import { useState } from 'react'
import { colors, mut } from '../theme'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { updateProfile, type Profile } from '../lib/db'
import { disablePush, enablePush, notificationPermission } from '../lib/push'
import StoragePanel from './trainer/StoragePanel'
import BetaPanel from './trainer/BetaPanel'
import BackupPanel from './trainer/BackupPanel'
import ConectorClaude from './trainer/ConectorClaude'
import { hasFeature } from '../lib/features'
import { replayTour } from './client/Tutorial'
import { ZeusAvatar } from './zeus/Zeus'

const APP_VERSION = '7.19'

interface Props {
  profile: Profile
  onClose: () => void
  onSignOut: () => void
}

function initials(name: string | null): string {
  if (!name) return '·'
  return name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('')
}

export default function Settings({ profile, onClose, onSignOut }: Props) {
  const { refreshProfile } = useAuth()
  const isClient = profile.role === 'client'
  const exp = isClient && hasFeature(profile, 'experiencia')

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 200, background: colors.bg, display: 'flex', justifyContent: 'center', overflowY: 'auto' }} className="om-scroll">
      <div style={{ width: '100%', maxWidth: 460, padding: '0 18px 40px', minHeight: '100dvh' }}>
        {/* header */}
        <div style={{ position: 'sticky', top: 0, background: colors.bg, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: 'calc(14px + env(safe-area-inset-top)) 0 14px', zIndex: 1 }}>
          <div style={{ fontSize: 20, fontWeight: 700 }}>Ajustes</div>
          <button onClick={onClose} style={{ background: colors.surface2, border: '1px solid rgba(var(--line-rgb),0.1)', borderRadius: 999, width: 34, height: 34, color: mut(0.7), cursor: 'pointer', fontSize: 16 }}>✕</button>
        </div>

        {/* identidad */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '6px 2px 20px' }}>
          <div style={{ width: 56, height: 56, borderRadius: '50%', background: 'linear-gradient(135deg,#db1809,#7a0d04)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 19, fontWeight: 700 }}>
            {initials(profile.full_name)}
          </div>
          <div>
            <div style={{ fontSize: 17, fontWeight: 700 }}>{profile.full_name || 'Sin nombre'}</div>
            <div style={{ fontSize: 12.5, color: mut(0.5), marginTop: 2 }}>{isClient ? 'Cliente' : 'Entrenador'} · {profile.email}</div>
          </div>
        </div>

        <AccountSection profile={profile} onSaved={refreshProfile} />
        {exp && <MyProfileSection profile={profile} onSaved={refreshProfile} />}
        {isClient && !exp && <MyDataSection profile={profile} onSaved={refreshProfile} />}
        {isClient && <NotificationsSection clientId={profile.id} />}
        <PasswordSection />
        {exp && (
          <Section title="AYUDA">
            <button onClick={() => replayTour()} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, background: colors.surface1, border: '1px solid rgba(var(--line-rgb),0.06)', borderRadius: 14, padding: '12px 14px', color: colors.text, fontFamily: 'inherit', cursor: 'pointer', textAlign: 'left' }}>
              <ZeusAvatar size={38} expresion="guino" />
              <span style={{ flex: 1 }}>
                <span style={{ display: 'block', fontSize: 13.5, fontWeight: 700 }}>Ver el tutorial otra vez</span>
                <span style={{ display: 'block', fontSize: 11.5, color: mut(0.5), marginTop: 1 }}>Zeus te enseña la app en un minuto</span>
              </span>
              <span style={{ color: mut(0.4), fontSize: 18 }}>›</span>
            </button>
          </Section>
        )}
        {!isClient && <BetaPanel />}
        {!isClient && <StoragePanel />}
        {!isClient && <BackupPanel />}
        {!isClient && <ConectorClaude />}

        {/* cerrar sesión */}
        <Section title="SESIÓN">
          <button onClick={onSignOut} style={{ width: '100%', background: 'rgba(var(--accent-rgb),0.12)', color: colors.accent, border: '1px solid rgba(var(--accent-rgb),0.35)', borderRadius: 12, padding: 13, fontFamily: 'inherit', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>
            Cerrar sesión
          </button>
        </Section>

        <div style={{ textAlign: 'center', fontSize: 11, color: mut(0.3), marginTop: 26, lineHeight: 1.7 }}>
          <img src="/assets/ethos-logo.png" alt="" style={{ height: 26, opacity: 0.5 }} />
          <div style={{ marginTop: 6 }}>ETHOS GYM · Seguimiento</div>
          <div>Versión {APP_VERSION}</div>
        </div>
      </div>
    </div>
  )
}

// ---------- Secciones ----------
function AccountSection({ profile, onSaved }: { profile: Profile; onSaved: () => Promise<void> }) {
  const [name, setName] = useState(profile.full_name ?? '')
  const [phone, setPhone] = useState(profile.phone ?? '')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const isTrainer = profile.role === 'trainer'

  const save = async () => {
    setBusy(true)
    setMsg(null)
    try {
      await updateProfile(profile.id, {
        full_name: name.trim() || null,
        ...(isTrainer ? { phone: phone.trim() || null } : {}),
      })
      await onSaved()
      setMsg('Guardado ✓')
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Error al guardar.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Section title="CUENTA">
      <Field label="Nombre y apellidos" value={name} onChange={setName} />
      <Field label="Email" value={profile.email ?? ''} onChange={() => {}} disabled />
      {isTrainer && (
        <Field label="Tu WhatsApp (lo usarán tus clientes para contactarte)" value={phone} onChange={setPhone} placeholder="646 65 11 18" />
      )}
      <SaveButton onClick={save} busy={busy} msg={msg} />
    </Section>
  )
}

function MyDataSection({ profile, onSaved }: { profile: Profile; onSaved: () => Promise<void> }) {
  const [phone, setPhone] = useState(profile.phone ?? '')
  const [city, setCity] = useState(profile.city ?? '')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  const save = async () => {
    setBusy(true)
    setMsg(null)
    try {
      await updateProfile(profile.id, { phone: phone.trim() || null, city: city.trim() || null })
      await onSaved()
      setMsg('Guardado ✓')
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Error al guardar.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Section title="MIS DATOS DE CONTACTO">
      <Field label="Teléfono" value={phone} onChange={setPhone} placeholder="+34 600 12 34 56" />
      <Field label="Ciudad" value={city} onChange={setCity} placeholder="Valencia" />
      <SaveButton onClick={save} busy={busy} msg={msg} />
    </Section>
  )
}

// Perfil completo del cliente (antes estaba en la pantalla de Inicio).
// Lo que rellena el entrenador se ve pero no se edita.
function ageFrom(birth: string | null): number | null {
  if (!birth) return null
  const [y, m, d] = birth.slice(0, 10).split('-').map(Number)
  const now = new Date()
  let a = now.getFullYear() - y
  if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) a--
  return a >= 0 && a < 120 ? a : null
}
const fmtD = (iso: string | null) => { if (!iso) return null; const [y, m, d] = iso.slice(0, 10).split('-'); return `${Number(d)}/${Number(m)}/${y}` }
const MONTHS_ES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

function MyProfileSection({ profile: p, onSaved }: { profile: Profile; onSaved: () => Promise<void> }) {
  const [birth, setBirth] = useState(p.birth_date?.slice(0, 10) ?? '')
  const [height, setHeight] = useState(p.height_cm != null ? String(p.height_cm) : '')
  const [phone, setPhone] = useState(p.phone ?? '')
  const [city, setCity] = useState(p.city ?? '')
  const [target, setTarget] = useState(p.target_weight != null ? String(p.target_weight) : '')
  const [goal, setGoal] = useState(p.main_goal ?? '')
  const [injuries, setInjuries] = useState(p.injuries ?? '')
  const [patho, setPatho] = useState(p.pathologies ?? '')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [busy2, setBusy2] = useState(false)
  const [msg2, setMsg2] = useState<string | null>(null)
  const age = ageFrom(p.birth_date) ?? p.age
  const bday = p.birth_date ? `${Number(p.birth_date.slice(8, 10))} de ${MONTHS_ES[Number(p.birth_date.slice(5, 7)) - 1]}` : null

  const save = async () => {
    setBusy(true)
    setMsg(null)
    try {
      const h = height.trim() ? Number(height.replace(',', '.')) : null
      if (h != null && (!Number.isFinite(h) || h < 100 || h > 250)) throw new Error('La altura va en centímetros (p. ej. 175).')
      const a = ageFrom(birth || null)
      const t = target.trim() ? Number(target.replace(',', '.')) : null
      if (t != null && (!Number.isFinite(t) || t < 30 || t > 250)) throw new Error('El peso objetivo va en kg (p. ej. 78).')
      await updateProfile(p.id, { birth_date: birth || null, height_cm: h, target_weight: t, phone: phone.trim() || null, city: city.trim() || null, ...(a != null ? { age: a } : {}) })
      await onSaved()
      setMsg('Guardado ✓')
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Error al guardar.')
    } finally {
      setBusy(false)
    }
  }

  const saveHealth = async () => {
    setBusy2(true)
    setMsg2(null)
    try {
      await updateProfile(p.id, { main_goal: goal.trim() || null, injuries: injuries.trim() || null, pathologies: patho.trim() || null })
      await onSaved()
      setMsg2('Guardado ✓')
    } catch (e) {
      setMsg2(e instanceof Error ? e.message : 'Error al guardar.')
    } finally {
      setBusy2(false)
    }
  }
  const area = (lbl: string, value: string, set: (v: string) => void, ph: string) => (
    <label style={{ display: 'block', marginBottom: 10 }}>
      <span style={{ fontSize: 11, color: mut(0.5), fontWeight: 600, display: 'block', marginBottom: 5 }}>{lbl}</span>
      <textarea value={value} onChange={(e) => set(e.target.value)} placeholder={ph} rows={3} style={{ ...inputStyle(), resize: 'vertical', minHeight: 70, lineHeight: 1.45 }} />
    </label>
  )

  const tile = (value: string, lbl: string, accent?: boolean) => (
    <div style={{ background: colors.surface1, border: `1px solid ${accent ? 'rgba(var(--accent-rgb),0.35)' : 'rgba(var(--line-rgb),0.06)'}`, borderRadius: 13, padding: '12px 8px', textAlign: 'center' }}>
      <div style={{ fontSize: 17, fontWeight: 800, color: accent ? colors.accent : colors.text }}>{value}</div>
      <div style={{ fontSize: 10, color: mut(0.45), marginTop: 2 }}>{lbl}</div>
    </div>
  )

  return (
    <>
      <Section title="MI PERFIL">
        <div className="pn-in" style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 8, marginBottom: 8 }}>
          {tile(age != null ? `${age}` : '—', 'Años')}
          {tile(p.height_cm != null ? `${p.height_cm}` : '—', 'Altura (cm)')}
          {tile(p.current_weight != null ? `${p.current_weight}`.replace('.', ',') : '—', 'Peso (kg)')}
        </div>
        <div className="pn-in" style={{ animationDelay: '70ms', display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 8 }}>
          {tile(p.target_weight != null ? `${p.target_weight}`.replace('.', ',') : '—', 'Objetivo (kg)', true)}
          {tile(bday ?? '—', 'Cumpleaños')}
          {tile(fmtD(p.start_date ?? p.created_at) ?? '—', 'Cliente desde')}
        </div>
        {p.plan && <div className="pn-in" style={{ animationDelay: '140ms', fontSize: 12, color: mut(0.5), margin: '10px 2px 0' }}>Plan: <b style={{ color: mut(0.8) }}>{p.plan}</b></div>}
      </Section>

      <Section title="MIS DATOS">
        <Field label="Fecha de nacimiento" value={birth} onChange={setBirth} type="date" />
        <Field label="Altura (cm)" value={height} onChange={setHeight} placeholder="175" />
        <Field label="Peso objetivo (kg)" value={target} onChange={setTarget} placeholder="78" />
        <Field label="Teléfono" value={phone} onChange={setPhone} placeholder="+34 600 12 34 56" />
        <Field label="Ciudad" value={city} onChange={setCity} placeholder="Valencia" />
        <SaveButton onClick={save} busy={busy} msg={msg} />
        <div style={{ fontSize: 11, color: mut(0.35), marginTop: 8 }}>El peso se actualiza solo con lo que registras en Seguimiento.</div>
      </Section>

      <Section title="SALUD Y OBJETIVO">
        {area('Objetivo principal', goal, setGoal, 'Ej.: perder grasa manteniendo fuerza, correr una media maratón…')}
        {area('Lesiones', injuries, setInjuries, 'Ej.: tendinopatía rotuliana izquierda (2024). Déjalo vacío si no tienes.')}
        {area('Patologías y alergias', patho, setPatho, 'Ej.: hipotiroidismo, alergia a los frutos secos…')}
        <SaveButton onClick={saveHealth} busy={busy2} msg={msg2} />
        <div style={{ fontSize: 11, color: mut(0.35), marginTop: 8 }}>Tu entrenador ve estos cambios en tu ficha.</div>
      </Section>
    </>
  )
}

function NotificationsSection({ clientId }: { clientId: string }) {
  const [perm, setPerm] = useState(notificationPermission())
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  const activate = async () => {
    setBusy(true)
    setMsg(null)
    const r = await enablePush(clientId)
    setBusy(false)
    setPerm(notificationPermission())
    if (r === 'ok') setMsg('Notificaciones activadas ✓')
    else if (r === 'denied') setMsg('Bloqueadas. Actívalas en los ajustes del navegador (candado 🔒).')
    else if (r === 'unsupported') setMsg('Tu navegador no admite notificaciones.')
    else setMsg('No se pudo activar.')
  }

  const deactivate = async () => {
    setBusy(true)
    await disablePush()
    setBusy(false)
    setMsg('Notificaciones desactivadas en este dispositivo.')
  }

  const on = perm === 'granted'
  return (
    <Section title="NOTIFICACIONES">
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, background: colors.surface1, border: '1px solid rgba(var(--line-rgb),0.06)', borderRadius: 14, padding: '14px 15px' }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 13.5, fontWeight: 600 }}>Avisos y mensajes</div>
          <div style={{ fontSize: 11.5, color: mut(0.5), marginTop: 2 }}>
            {perm === 'unsupported' ? 'No disponible en este navegador' : on ? 'Activadas en este dispositivo' : 'Desactivadas'}
          </div>
        </div>
        {perm !== 'unsupported' &&
          (on ? (
            <button onClick={deactivate} disabled={busy} style={pillBtn(false)}>Desactivar</button>
          ) : (
            <button onClick={activate} disabled={busy} style={pillBtn(true)}>Activar</button>
          ))}
      </div>
      {msg && <div style={{ fontSize: 11.5, color: mut(0.6), marginTop: 8 }}>{msg}</div>}
    </Section>
  )
}

function PasswordSection() {
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  const save = async () => {
    if (pw.length < 6) return setMsg('Mínimo 6 caracteres.')
    if (pw !== pw2) return setMsg('Las contraseñas no coinciden.')
    setBusy(true)
    setMsg(null)
    const { error } = await supabase.auth.updateUser({ password: pw })
    setBusy(false)
    if (error) setMsg(error.message)
    else {
      setMsg('Contraseña actualizada ✓')
      setPw('')
      setPw2('')
    }
  }

  return (
    <Section title="SEGURIDAD">
      <Field label="Nueva contraseña" value={pw} onChange={setPw} type="password" placeholder="••••••••" />
      <Field label="Repite la contraseña" value={pw2} onChange={setPw2} type="password" placeholder="••••••••" />
      <SaveButton onClick={save} busy={busy} msg={msg} label="Cambiar contraseña" />
    </Section>
  )
}

// ---------- UI helpers ----------
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 24 }}>
      <div style={{ fontSize: 10.5, letterSpacing: 1.5, color: mut(0.4), fontWeight: 700, margin: '0 2px 10px' }}>{title}</div>
      {children}
    </div>
  )
}

const inputStyle = (disabled?: boolean): React.CSSProperties => ({
  width: '100%',
  background: disabled ? '#0c0c0c' : colors.surface2,
  border: '1px solid rgba(var(--line-rgb),0.1)',
  borderRadius: 10,
  padding: '12px 13px',
  color: disabled ? mut(0.45) : colors.text,
  fontFamily: 'inherit',
  fontSize: 14,
  outline: 'none',
})

function Field({ label, value, onChange, type = 'text', placeholder, disabled }: { label: string; value: string; onChange: (v: string) => void; type?: string; placeholder?: string; disabled?: boolean }) {
  return (
    <label style={{ display: 'block', marginBottom: 10 }}>
      <span style={{ fontSize: 11, color: mut(0.5), fontWeight: 600, display: 'block', marginBottom: 5 }}>{label}</span>
      <input value={value} onChange={(e) => onChange(e.target.value)} type={type} placeholder={placeholder} disabled={disabled} style={inputStyle(disabled)} />
    </label>
  )
}

function SaveButton({ onClick, busy, msg, label = 'Guardar' }: { onClick: () => void; busy: boolean; msg: string | null; label?: string }) {
  const good = msg?.includes('✓')
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 4 }}>
      <button onClick={onClick} disabled={busy} style={{ background: colors.accent, color: '#fff', border: 'none', borderRadius: 11, padding: '11px 20px', fontFamily: 'inherit', fontSize: 13.5, fontWeight: 700, cursor: 'pointer', opacity: busy ? 0.6 : 1 }}>
        {busy ? '…' : label}
      </button>
      {msg && <span style={{ fontSize: 12, color: good ? colors.green : '#f5a99f' }}>{msg}</span>}
    </div>
  )
}

function pillBtn(primary: boolean): React.CSSProperties {
  return {
    background: primary ? colors.accent : colors.surface2,
    color: primary ? '#fff' : mut(0.7),
    border: primary ? 'none' : '1px solid rgba(var(--line-rgb),0.12)',
    borderRadius: 999,
    padding: '9px 16px',
    fontFamily: 'inherit',
    fontSize: 12.5,
    fontWeight: 600,
    cursor: 'pointer',
  }
}
