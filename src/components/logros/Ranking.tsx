import { useEffect, useState } from 'react'
import { colors, mut } from '../../theme'
import { fetchRanking, mesDe, setRankingEnabled, setRankingOptin, type RankingCliente, type RankingEntrenador } from '../../lib/ranking'
import { RANGOS } from '../../lib/logros'
import Zeus, { type ZeusRango } from '../zeus/Zeus'

const card: React.CSSProperties = { background: colors.surface1, border: '1px solid rgba(255,255,255,0.06)', borderRadius: 16 }
const medal = (pos: number) => (pos === 1 ? '🥇' : pos === 2 ? '🥈' : pos === 3 ? '🥉' : `${pos}`)
const rangoName = (r: string) => RANGOS.find((x) => x.id === r)?.name ?? ''

function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} style={{ width: 48, height: 28, flex: 'none', borderRadius: 999, border: 'none', background: on ? '#F5C542' : colors.surface2, position: 'relative', cursor: 'pointer', transition: 'background .2s' }}>
      <span style={{ position: 'absolute', top: 3, left: on ? 23 : 3, width: 22, height: 22, borderRadius: '50%', background: '#fff', transition: 'left .2s' }} />
    </button>
  )
}

/** Clasificación del mes para el cliente (dentro de Logros). Solo sale si el entrenador la activa. */
export function RankingCliente() {
  const [r, setR] = useState<RankingCliente | null>(null)
  const [busy, setBusy] = useState(false)
  const load = () => fetchRanking<RankingCliente>().then(setR).catch(() => setR({ enabled: false }))
  useEffect(() => { load() }, [])
  if (!r || !r.enabled) return null
  const toggle = async (v: boolean) => { setBusy(true); try { await setRankingOptin(v); await load() } finally { setBusy(false) } }
  return (
    <div className="pn-in" style={{ animationDelay: '100ms', ...card, marginTop: 12, padding: '12px 13px', border: '1px solid rgba(245,197,66,0.3)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 10.5, letterSpacing: 1.3, fontWeight: 800, color: '#F5C542' }}>CLASIFICACIÓN DE {mesDe(r.month).toUpperCase()}</div>
          <div style={{ fontSize: 12, color: mut(0.6), marginTop: 2 }}>{r.optedIn ? `Participas de forma anónima${r.me?.pos ? ` · vas ${r.me.pos}º de ${r.total}` : ''}` : 'Opcional y anónima: nadie ve tu nombre.'}</div>
        </div>
        <Switch on={!!r.optedIn} onChange={(v) => !busy && toggle(v)} label="Participar en la clasificación" />
      </div>
      {r.me && <div style={{ fontSize: 11.5, color: mut(0.55), marginTop: 8 }}>Este mes llevas <b style={{ color: '#F5C542' }}>{r.me.rayos} rayos</b>.</div>}
      {(r.top?.length ?? 0) > 0 && (
        <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 4 }}>
          {r.top!.map((t) => (
            <div key={t.pos} style={{ display: 'flex', alignItems: 'center', gap: 9, padding: '6px 8px', borderRadius: 10, background: t.me ? 'rgba(245,197,66,0.12)' : colors.surface2, border: t.me ? '1px solid rgba(245,197,66,0.45)' : '1px solid transparent' }}>
              <span style={{ width: 22, textAlign: 'center', fontSize: t.pos <= 3 ? 15 : 12, fontWeight: 800, color: mut(0.6) }}>{medal(t.pos)}</span>
              <div style={{ width: 28, height: 28, borderRadius: '50%', overflow: 'hidden', background: '#0d0d0d', flex: 'none' }}><Zeus head rango={t.rango as ZeusRango} expresion="feliz" size={28} /></div>
              <span style={{ flex: 1, fontSize: 12.5, fontWeight: t.me ? 800 : 600 }}>{t.alias}<span style={{ fontSize: 10.5, color: mut(0.45), fontWeight: 500 }}> · {rangoName(t.rango)}</span></span>
              <span style={{ fontSize: 12.5, fontWeight: 800, color: '#F5C542' }}>{t.rayos} ⚡</span>
            </div>
          ))}
        </div>
      )}
      {r.optedIn && !r.top?.length && <div style={{ fontSize: 11.5, color: mut(0.45), marginTop: 8 }}>Aún no hay más participantes este mes.</div>}
    </div>
  )
}

/** Control del entrenador: encender/apagar y ver la clasificación con nombres. */
export function RankingEntrenador() {
  const [r, setR] = useState<RankingEntrenador | null>(null)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const load = () => fetchRanking<RankingEntrenador>().then(setR).catch(() => setR({ enabled: false }))
  useEffect(() => { load() }, [])
  const toggle = async (v: boolean) => { setBusy(true); try { await setRankingEnabled(v); await load() } finally { setBusy(false) } }
  return (
    <div style={{ ...card, padding: '14px 16px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span style={{ fontSize: 20 }}>🏆</span>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 14, fontWeight: 700 }}>Clasificación del mes (rayos)</div>
          <div style={{ fontSize: 11.5, color: mut(0.5), marginTop: 2 }}>{r?.enabled ? `Activa · ${r.entries?.length ?? 0} participando en ${mesDe(r.month)}` : 'Desactivada: tus clientes no la ven.'} Es opcional y anónima para ellos.</div>
        </div>
        <Switch on={!!r?.enabled} onChange={(v) => !busy && toggle(v)} label="Activar clasificación" />
      </div>
      {r?.enabled && (
        <>
          <button onClick={() => setOpen((v) => !v)} style={{ background: 'none', border: 'none', color: mut(0.6), fontFamily: 'inherit', fontSize: 12, fontWeight: 600, cursor: 'pointer', padding: '10px 0 2px' }}>{open ? '▾ Ocultar' : '▸ Ver clasificación con nombres'}</button>
          {open && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 6 }}>
              {(r.entries ?? []).map((e) => (
                <div key={e.pos + e.name} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 9px', borderRadius: 10, background: colors.surface2 }}>
                  <span style={{ width: 24, textAlign: 'center', fontWeight: 800 }}>{medal(e.pos)}</span>
                  <span style={{ flex: 1, fontSize: 13, fontWeight: 600 }}>{e.name}<span style={{ fontSize: 11, color: mut(0.45) }}> · {rangoName(e.rango)}</span></span>
                  <span style={{ fontSize: 13, fontWeight: 800, color: '#F5C542' }}>{e.rayos} ⚡</span>
                </div>
              ))}
              {!r.entries?.length && <div style={{ fontSize: 12, color: mut(0.45) }}>Nadie participa todavía. Cada cliente lo activa desde Logros.</div>}
              {(r.fuera?.length ?? 0) > 0 && <div style={{ fontSize: 11, color: mut(0.4), marginTop: 6 }}>No participan: {r.fuera!.map((f) => `${f.name} (${f.rayos} ⚡)`).join(', ')}</div>}
            </div>
          )}
        </>
      )}
    </div>
  )
}
