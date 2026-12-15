import { useState } from 'react'
import { colors, mut } from '../../theme'
import { supabase } from '../../lib/supabase'

const card: React.CSSProperties = { background: colors.surface1, border: '1px solid rgba(255,255,255,0.07)', borderRadius: 14, padding: '13px 15px' }
const paso: React.CSSProperties = { fontSize: 12, color: mut(0.7), lineHeight: 1.55, marginTop: 6 }
const code: React.CSSProperties = { display: 'block', marginTop: 8, background: colors.surface2, border: '1px solid rgba(255,255,255,0.08)', borderRadius: 9, padding: '9px 10px', fontFamily: 'monospace', fontSize: 11.5, color: colors.text, wordBreak: 'break-all', whiteSpace: 'pre-wrap' }
const btn: React.CSSProperties = { background: colors.surface2, color: colors.text, border: '1px solid rgba(255,255,255,0.12)', borderRadius: 10, padding: '8px 12px', fontFamily: 'inherit', fontSize: 12, fontWeight: 700, cursor: 'pointer' }

/** Conector de Claude: dirección para añadirlo en Claude, instrucciones y botón para desconectarlo. */
export default function ConectorClaude() {
  const url = `${window.location.origin}/api/mcp`
  const plantilla = 'Este proyecto es para el cliente NOMBRE APELLIDO. Cuando necesites sus datos (entrenos, métricas, formularios o cumplimiento), consúltalos con el conector de ETHOS GYM.'
  const [open, setOpen] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const copy = async (t: string, what: string) => {
    try { await navigator.clipboard.writeText(t); setMsg(`${what} copiado ✓`) } catch { setMsg('No se pudo copiar: selecciónalo y cópialo a mano.') }
  }
  const disconnect = async () => {
    if (!window.confirm('¿Desconectar Claude? Dejará de poder consultar los datos de tus clientes hasta que vuelvas a conectarlo (tendrás que iniciar sesión otra vez desde Claude).')) return
    setBusy(true); setMsg(null)
    const { error } = await supabase.auth.updateUser({ data: { mcp_revoked_before: Date.now() } })
    setBusy(false)
    setMsg(error ? `No se pudo desconectar: ${error.message}` : 'Claude desconectado ✓ Para volver a usarlo, conéctalo de nuevo desde Claude.')
  }
  return (
    <div style={{ marginBottom: 24 }}>
      <div style={{ fontSize: 10.5, letterSpacing: 1.5, color: mut(0.4), fontWeight: 700, margin: '0 2px 10px' }}>CONECTOR DE CLAUDE</div>
      <div style={card}>
        <div style={{ fontSize: 13.5, fontWeight: 700 }}>Claude con los datos de tus clientes</div>
        <div style={{ fontSize: 11.5, color: mut(0.5), marginTop: 3, lineHeight: 1.5 }}>
          Tus proyectos de Claude pueden consultar en directo entrenos, métricas, formularios y cumplimiento de tus clientes, sin exportar nada. Solo lectura: Claude no puede cambiar nada en la app.
        </div>
        {!open ? (
          <button onClick={() => setOpen(true)} style={{ ...btn, width: '100%', marginTop: 12, padding: 11, fontSize: 13 }}>Cómo conectarlo</button>
        ) : (
          <div style={{ marginTop: 10 }}>
            <div style={paso}><b>1.</b> En Claude, abre <b>Ajustes → Conectores</b> y elige <b>añadir un conector personalizado</b>. Ponle de nombre «ETHOS GYM» y pega esta dirección:</div>
            <code style={code}>{url}</code>
            <button onClick={() => copy(url, 'Dirección')} style={{ ...btn, marginTop: 8 }}>Copiar dirección</button>
            <div style={paso}><b>2.</b> Pulsa <b>Conectar</b>. Se abrirá una página de ETHOS: entra con tu email y contraseña de entrenador y pulsa «Permitir acceso».</div>
            <div style={paso}><b>3.</b> En cada proyecto de cliente, añade a las instrucciones del proyecto algo así (cambiando el nombre):</div>
            <code style={{ ...code, wordBreak: 'normal', fontFamily: 'inherit', fontSize: 12 }}>{plantilla}</code>
            <button onClick={() => copy(plantilla, 'Texto')} style={{ ...btn, marginTop: 8 }}>Copiar texto</button>
            <div style={paso}><b>4.</b> Listo. Pídele cosas como «revisa su cumplimiento de las últimas 4 semanas» o «compara su press banca con la plani anterior». Si no consulta los datos, comprueba que el conector esté activado en ese chat.</div>
            <div style={{ fontSize: 11, color: mut(0.45), marginTop: 10, lineHeight: 1.5 }}>
              Claude verá lo mismo que ves tú en la app, incluidos datos de salud (lesiones, patologías). Solo se puede conectar con una cuenta de entrenador.
            </div>
          </div>
        )}
        <button onClick={disconnect} disabled={busy} style={{ ...btn, width: '100%', marginTop: 12, color: '#f5a99f', borderColor: 'rgba(219,24,9,0.35)', opacity: busy ? 0.6 : 1 }}>{busy ? 'Desconectando…' : 'Desconectar Claude'}</button>
        {msg && <div style={{ fontSize: 12, color: msg.includes('✓') ? colors.green : '#f5a99f', marginTop: 8 }}>{msg}</div>}
      </div>
    </div>
  )
}
