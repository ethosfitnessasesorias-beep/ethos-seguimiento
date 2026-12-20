import { useEffect, useState } from 'react'
import { colors, mut } from '../../theme'
import { listClients, setBeta, type Profile } from '../../lib/db'
import { FEATURE_LABELS, IN_DEVELOPMENT } from '../../lib/features'

const card: React.CSSProperties = { background: colors.surface1, border: '1px solid rgba(255,255,255,0.07)', borderRadius: 14, padding: '13px 15px' }

function Switch({ on, onClick, busy }: { on: boolean; onClick: () => void; busy: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={busy}
      style={{ width: 42, height: 24, borderRadius: 999, border: 'none', background: on ? colors.green : 'rgba(255,255,255,0.14)', position: 'relative', cursor: busy ? 'default' : 'pointer', flex: 'none', opacity: busy ? 0.5 : 1, padding: 0 }}
    >
      <span style={{ position: 'absolute', top: 3, left: on ? 21 : 3, width: 18, height: 18, borderRadius: '50%', background: '#fff', transition: 'left .15s' }} />
    </button>
  )
}

/**
 * Modo pruebas. Permite marcar cuentas que SÍ ven las funciones que todavía
 * se están construyendo. Para el resto de clientes la app no cambia nada
 * hasta que la función se publica.
 */
export default function BetaPanel() {
  const [clients, setClients] = useState<Profile[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    listClients('all').then(setClients).catch(() => setClients([]))
  }, [])

  const toggle = async (c: Profile) => {
    setBusy(c.id)
    try {
      const next = !c.beta
      await setBeta(c.id, next)
      setClients((list) => list.map((x) => (x.id === c.id ? { ...x, beta: next } : x)))
    } finally {
      setBusy(null)
    }
  }

  const testers = clients.filter((c) => c.beta)

  return (
    <div style={{ marginBottom: 24 }}>
      <div style={{ fontSize: 10.5, letterSpacing: 1.5, color: mut(0.4), fontWeight: 700, margin: '0 2px 10px' }}>MODO PRUEBAS</div>
      <div style={card}>
        <div style={{ fontSize: 11.5, color: mut(0.55), lineHeight: 1.6 }}>
          {IN_DEVELOPMENT.length === 0 ? (
            <>Ahora mismo no hay ninguna función en desarrollo: todos los clientes ven la app completa. Las cuentas de pruebas pueden además <b style={{ color: mut(0.75) }}>desbloquear todo</b> en Logros (modo demostración) para enseñar la app.</>
          ) : (
            <>
              Funciones todavía ocultas para los clientes:
              <ul style={{ margin: '7px 0 0', paddingLeft: 17 }}>
                {IN_DEVELOPMENT.map((f) => (
                  <li key={f} style={{ marginBottom: 3 }}>{FEATURE_LABELS[f]}</li>
                ))}
              </ul>
              <div style={{ marginTop: 8 }}>
                Tú siempre las ves. Los clientes <b style={{ color: mut(0.75) }}>no ven nada</b> salvo los que marques aquí abajo.
              </div>
            </>
          )}
        </div>

        {(
          <>
            <div style={{ fontSize: 12, fontWeight: 700, color: testers.length > 0 ? colors.green : mut(0.5), margin: '11px 0 9px' }}>
              {testers.length === 0 ? 'Ningún cliente en pruebas' : `${testers.length} en pruebas: ${testers.map((t) => t.full_name || 'Sin nombre').join(', ')}`}
            </div>
            <button onClick={() => setOpen((o) => !o)} style={{ background: 'none', border: 'none', color: mut(0.55), cursor: 'pointer', fontFamily: 'inherit', fontSize: 11.5, fontWeight: 600, padding: 0 }}>
              {open ? '▴ Ocultar lista' : '▾ Elegir cuentas de prueba'}
            </button>
            {open && (
              <div style={{ marginTop: 10 }}>
                {clients.map((c) => (
                  <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {c.full_name || 'Sin nombre'}
                      </div>
                      <div style={{ fontSize: 10.5, color: mut(0.4), marginTop: 2 }}>
                        {(c.status ?? 'active') === 'active' ? c.plan || 'Sin plan' : 'Baja'}
                      </div>
                    </div>
                    <Switch on={c.beta === true} busy={busy === c.id} onClick={() => toggle(c)} />
                  </div>
                ))}
                {clients.length === 0 && <div style={{ fontSize: 12, color: mut(0.4) }}>No hay clientes.</div>}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
