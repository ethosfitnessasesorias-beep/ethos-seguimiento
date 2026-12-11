import { useEffect, useMemo, useState } from 'react'
import { colors, mut } from '../../theme'
import { whatsappLink, type Profile } from '../../lib/db'
import { isoAddDays, todayStr, weekdayOfISO } from '../../lib/events'
import { clientsWithSubmissionSince } from '../../lib/forms'

// Pedir el reporte semanal por WhatsApp, cliente a cliente, con un clic.
// Sale desde el WhatsApp del entrenador (wa.me con el mensaje ya escrito).
// Se marca como "enviado" esta semana al pulsar; si el cliente ya mandó un
// formulario desde el lunes, sale como "recibido" y no hace falta pedírselo.
//
// Lo enviado y el texto del mensaje se guardan en ESTE dispositivo.

const TPL_KEY = 'ethos.reportes.plantilla'
const sentKey = (monday: string) => `ethos.reportes.enviados.${monday}`
const DEFAULT_TPL = '¡Buenos días, {nombre}! 💪 Empieza la semana: ¿me mandas tu reporte semanal desde la app de ETHOS? Así reviso cómo vas y ajustamos lo que haga falta. ¡Gracias!'

const load = <T,>(k: string, fallback: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : fallback } catch { return fallback } }
const save = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* sin almacenamiento */ } }
const firstName = (n: string | null) => (n ?? '').trim().split(/\s+/)[0] || ''

export default function ReportesSemana({ clients, onOpenClient }: { clients: Profile[]; onOpenClient: (id: string) => void }) {
  const today = todayStr()
  const monday = isoAddDays(today, -weekdayOfISO(today))
  const isMonday = weekdayOfISO(today) === 0
  const active = useMemo(() => clients.filter((c) => c.role === 'client' && (c.status ?? 'active') === 'active'), [clients])

  const [tpl, setTpl] = useState<string>(() => load(TPL_KEY, DEFAULT_TPL))
  const [editing, setEditing] = useState(false)
  const [sent, setSent] = useState<string[]>(() => load(sentKey(monday), []))
  const [reported, setReported] = useState<Set<string>>(new Set())
  const [open, setOpen] = useState(isMonday)

  useEffect(() => {
    // El lunes a las 00:00 en hora local, en formato ISO para comparar con created_at.
    const since = new Date(`${monday}T00:00:00`).toISOString()
    clientsWithSubmissionSince(active.map((c) => c.id), since).then(setReported).catch(() => setReported(new Set()))
  }, [active, monday])

  // Al cambiar de semana se empieza de cero (las de semanas anteriores se limpian).
  useEffect(() => {
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i)
        if (k && k.startsWith('ethos.reportes.enviados.') && k !== sentKey(monday)) localStorage.removeItem(k)
      }
    } catch { /* sin almacenamiento */ }
  }, [monday])

  const markSent = (id: string) => setSent((s) => { const n = s.includes(id) ? s : [...s, id]; save(sentKey(monday), n); return n })
  const unmark = (id: string) => setSent((s) => { const n = s.filter((x) => x !== id); save(sentKey(monday), n); return n })
  const message = (c: Profile) => tpl.replace(/\{nombre\}/gi, firstName(c.full_name) || 'crack')

  const status = (c: Profile): 'recibido' | 'enviado' | 'pendiente' => (reported.has(c.id) ? 'recibido' : sent.includes(c.id) ? 'enviado' : 'pendiente')
  const order = { pendiente: 0, enviado: 1, recibido: 2 } as const
  const rows = [...active].sort((a, b) => order[status(a)] - order[status(b)] || (a.full_name ?? '').localeCompare(b.full_name ?? ''))
  const pending = rows.filter((c) => status(c) === 'pendiente').length
  const doneCount = rows.length - pending

  const card: React.CSSProperties = { background: colors.surface1, border: `1px solid ${isMonday && pending ? 'rgba(37,211,102,0.35)' : 'rgba(255,255,255,0.06)'}`, borderRadius: 16, padding: 20 }

  return (
    <div style={card}>
      <button onClick={() => setOpen((o) => !o)} style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', background: 'none', border: 'none', padding: 0, color: colors.text, fontFamily: 'inherit', cursor: 'pointer', textAlign: 'left' }}>
        <span style={{ fontSize: 15, fontWeight: 700, flex: 1 }}>📲 Pedir reportes de la semana</span>
        <span style={{ fontSize: 11.5, fontWeight: 700, color: pending ? (isMonday ? '#25d366' : mut(0.55)) : colors.green }}>{doneCount}/{rows.length}</span>
        <span style={{ color: mut(0.4), fontSize: 12 }}>{open ? '▴' : '▾'}</span>
      </button>
      <div style={{ fontSize: 11.5, color: mut(0.5), marginTop: 4 }}>
        {isMonday ? 'Hoy es lunes: pulsa' : 'Semana del lunes ' + monday.slice(8, 10) + '/' + monday.slice(5, 7) + '. Pulsa'}
        {' '}WhatsApp en cada cliente y se abre el chat con el mensaje ya escrito.
      </div>

      {open && (
        <>
          <div style={{ marginTop: 12 }}>
            {editing ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <textarea value={tpl} onChange={(e) => setTpl(e.target.value)} style={{ width: '100%', minHeight: 84, resize: 'vertical', background: colors.surface2, border: '1px solid rgba(255,255,255,0.1)', borderRadius: 10, padding: '9px 11px', color: colors.text, fontFamily: 'inherit', fontSize: 12.5, lineHeight: 1.45, outline: 'none' }} />
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <span style={{ fontSize: 10.5, color: mut(0.45), flex: 1 }}>Escribe {'{nombre}'} donde quieras el nombre del cliente.</span>
                  <button onClick={() => { setTpl(DEFAULT_TPL); save(TPL_KEY, DEFAULT_TPL) }} style={{ background: 'none', border: 'none', color: mut(0.5), fontFamily: 'inherit', fontSize: 11, cursor: 'pointer' }}>Restaurar</button>
                  <button onClick={() => { save(TPL_KEY, tpl.trim() || DEFAULT_TPL); setTpl(tpl.trim() || DEFAULT_TPL); setEditing(false) }} style={{ background: colors.accent, border: 'none', color: '#fff', borderRadius: 8, padding: '6px 12px', fontFamily: 'inherit', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}>Guardar</button>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', background: colors.surface2, borderRadius: 10, padding: '9px 11px' }}>
                <div style={{ flex: 1, fontSize: 12, color: mut(0.7), lineHeight: 1.45, fontStyle: 'italic' }}>“{tpl}”</div>
                <button onClick={() => setEditing(true)} style={{ flex: 'none', background: 'none', border: 'none', color: colors.accent, fontFamily: 'inherit', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}>✎ Editar</button>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 14 }}>
            {rows.length === 0 && <div style={{ fontSize: 12.5, color: mut(0.45) }}>No hay clientes activos.</div>}
            {rows.map((c) => {
              const st = status(c)
              const link = whatsappLink(c.phone, message(c))
              return (
                <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 10, opacity: st === 'pendiente' ? 1 : 0.6 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <button onClick={() => onOpenClient(c.id)} style={{ background: 'none', border: 'none', padding: 0, color: colors.text, fontFamily: 'inherit', fontSize: 13, fontWeight: 600, cursor: 'pointer', textAlign: 'left' }}>{c.full_name || 'Cliente'}</button>
                    <div style={{ fontSize: 11, marginTop: 1, color: st === 'recibido' ? colors.green : st === 'enviado' ? '#25d366' : mut(0.45) }}>
                      {st === 'recibido' ? '✓ Reporte recibido esta semana' : st === 'enviado' ? 'Mensaje enviado · esperando reporte' : link ? 'Pendiente de pedir' : 'Sin teléfono en su ficha'}
                    </div>
                  </div>
                  {st === 'enviado' && <button onClick={() => unmark(c.id)} title="Desmarcar" style={{ background: 'none', border: 'none', color: mut(0.35), fontFamily: 'inherit', fontSize: 11, cursor: 'pointer' }}>Desmarcar</button>}
                  {link ? (
                    <a href={link} target="_blank" rel="noopener noreferrer" onClick={() => markSent(c.id)}
                      style={{ flex: 'none', display: 'inline-flex', alignItems: 'center', gap: 6, background: st === 'pendiente' ? '#25d366' : 'transparent', color: st === 'pendiente' ? '#062' : '#25d366', border: '1px solid #25d366', borderRadius: 9, padding: '6px 11px', fontSize: 11.5, fontWeight: 800, textDecoration: 'none' }}>
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 00-8.6 15.1L2 22l5-1.3A10 10 0 1012 2zm0 18.2c-1.5 0-3-.4-4.3-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1112 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.6.8-.8 1-.3.2-.5.1a6.7 6.7 0 01-3.3-2.9c-.2-.4.2-.4.7-1.3a.4.4 0 000-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 00-.7.3 3 3 0 00-.9 2.2 5.2 5.2 0 001.1 2.7 11.8 11.8 0 004.5 4c1.7.7 2.3.8 3.1.6a2.6 2.6 0 001.7-1.2 2.1 2.1 0 00.2-1.2c-.1-.1-.3-.2-.5-.3z" /></svg>
                      {st === 'pendiente' ? 'WhatsApp' : 'Otra vez'}
                    </a>
                  ) : (
                    <button onClick={() => onOpenClient(c.id)} style={{ flex: 'none', background: 'none', border: '1px solid rgba(255,255,255,0.15)', color: mut(0.6), borderRadius: 9, padding: '6px 11px', fontFamily: 'inherit', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}>Añadir teléfono ›</button>
                  )}
                </div>
              )
            })}
          </div>
          <div style={{ fontSize: 10.5, color: mut(0.35), marginTop: 12, lineHeight: 1.45 }}>
            Lo marcado como enviado se guarda en este dispositivo y se reinicia cada lunes. «Recibido» se comprueba con los formularios que el cliente envía desde la app.
          </div>
        </>
      )}
    </div>
  )
}
