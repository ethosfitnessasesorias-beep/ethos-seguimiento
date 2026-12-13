import { useEffect, useState } from 'react'
import { colors, mut } from '../../theme'
import { supabase } from '../../lib/supabase'

const card: React.CSSProperties = { background: colors.surface1, border: '1px solid rgba(255,255,255,0.07)', borderRadius: 14, padding: '13px 15px' }

async function call(q: string) {
  const { data } = await supabase.auth.getSession()
  const res = await fetch(`/api/backup?${q}`, { headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}` } })
  const j = await res.json().catch(() => ({}))
  if (!res.ok || j.ok === false) throw new Error(j.error || 'No se pudo completar.')
  return j
}
const fecha = (name: string) => { const m = name.match(/(\d{4})-(\d{2})-(\d{2})/); return m ? `${Number(m[3])}/${Number(m[2])}/${m[1]}` : name }
const peso = (b: number | null) => (b == null ? '' : b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`)

/** Copia de seguridad de los datos (el plan gratuito de Supabase no las hace). */
export default function BackupPanel() {
  const [copias, setCopias] = useState<{ name: string; size: number | null }[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const load = () => call('list=1').then((j) => setCopias(j.copias ?? [])).catch(() => setCopias([]))
  useEffect(() => { load() }, [])

  const crear = async () => {
    setBusy(true); setMsg(null)
    // La pestaña se abre ya (dentro del toque) para que el navegador no la bloquee.
    const win = window.open('', '_blank')
    try {
      const j = await call('manual=1')
      if (j.link) { if (win) win.location.href = j.link; else window.location.href = j.link } else win?.close()
      setMsg(`Copia creada ✓ · ${Number(j.rows).toLocaleString('es-ES')} registros · ${peso(j.bytes)}${j.errors?.length ? ` · con ${j.errors.length} avisos` : ''}`)
      await load()
    } catch (e) {
      win?.close()
      setMsg(e instanceof Error ? e.message : 'No se pudo crear la copia.')
    } finally { setBusy(false) }
  }

  return (
    <div style={{ marginBottom: 24 }}>
      <div style={{ fontSize: 10.5, letterSpacing: 1.5, color: mut(0.4), fontWeight: 700, margin: '0 2px 10px' }}>COPIA DE SEGURIDAD</div>
      <div style={card}>
        <div style={{ fontSize: 13.5, fontWeight: 700 }}>Datos de la app</div>
        <div style={{ fontSize: 11.5, color: mut(0.5), marginTop: 3, lineHeight: 1.5 }}>
          Se hace una copia automática cada madrugada (se guardan las últimas 14) y los lunes se envía al correo del entrenador principal. Incluye todos los datos; no las fotos ni los documentos.
        </div>
        <div style={{ fontSize: 12, color: mut(0.7), marginTop: 10 }}>
          {copias === null ? 'Consultando…' : copias.length ? <>Última copia: <b style={{ color: colors.green }}>{fecha(copias[0].name)}</b> {peso(copias[0].size) && `· ${peso(copias[0].size)}`} · {copias.length} guardadas</> : <span style={{ color: colors.amber }}>Todavía no hay ninguna copia.</span>}
        </div>
        <button onClick={crear} disabled={busy} style={{ width: '100%', marginTop: 12, background: colors.surface2, color: colors.text, border: '1px solid rgba(255,255,255,0.12)', borderRadius: 11, padding: 11, fontFamily: 'inherit', fontSize: 13, fontWeight: 700, cursor: 'pointer', opacity: busy ? 0.6 : 1 }}>
          {busy ? 'Creando copia… (puede tardar medio minuto)' : '⬇ Crear copia ahora y descargarla'}
        </button>
        {msg && <div style={{ fontSize: 12, color: msg.includes('✓') ? colors.green : '#f5a99f', marginTop: 8 }}>{msg}</div>}
      </div>
    </div>
  )
}
