import { useEffect, useState } from 'react'
import { colors, mut } from '../../theme'
import { fetchRanking, mesDe, setRankingEnabled, type RankingCliente, type RankingEntrenador, type RankingFila } from '../../lib/ranking'
import { RANGOS } from '../../lib/logros'
import Zeus, { type ZeusRango } from '../zeus/Zeus'

const card: React.CSSProperties = { background: colors.surface1, border: '1px solid rgba(var(--line-rgb),0.06)', borderRadius: 16 }
const medal = (pos: number) => (pos === 1 ? '🥇' : pos === 2 ? '🥈' : pos === 3 ? '🥉' : `${pos}`)
const rangoName = (r: string) => RANGOS.find((x) => x.id === r)?.name ?? ''

function Fila({ f, compact }: { f: RankingFila; compact?: boolean }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 9, padding: compact ? '6px 8px' : '7px 9px', borderRadius: 10, background: f.me ? 'rgba(var(--gold-rgb),0.12)' : colors.surface2, border: f.me ? '1px solid rgba(var(--gold-rgb),0.45)' : '1px solid transparent' }}>
      <span style={{ width: 22, textAlign: 'center', fontSize: f.pos <= 3 ? 15 : 12, fontWeight: 800, color: mut(0.6) }}>{medal(f.pos)}</span>
      <div style={{ width: 28, height: 28, borderRadius: '50%', overflow: 'hidden', background: '#0d0d0d', flex: 'none' }}><Zeus head rango={f.rango as ZeusRango} expresion="feliz" size={28} /></div>
      <span style={{ flex: 1, minWidth: 0, fontSize: 12.5, fontWeight: f.me ? 800 : 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{f.me ? 'Tú' : f.name}<span style={{ fontSize: 10.5, color: mut(0.45), fontWeight: 500 }}> · {rangoName(f.rango)}</span></span>
      <span style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--gold)' }}>{f.rayos} ⚡</span>
    </div>
  )
}

/** Clasificación del mes en el Inicio del cliente. Salen todos los clientes, con su nombre. */
export function RankingCliente({ className, style }: { className?: string; style?: React.CSSProperties }) {
  const [r, setR] = useState<RankingCliente | null>(null)
  useEffect(() => { fetchRanking<RankingCliente>().then(setR).catch(() => setR({ enabled: false })) }, [])
  if (!r || !r.enabled || !r.top?.length || (r.total ?? 0) < 2) return null
  const meOutside = r.me && !r.top.some((t) => t.me)
  return (
    <div className={className} style={{ ...style, ...card, padding: '13px 13px 11px', border: '1px solid rgba(var(--gold-rgb),0.3)' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ fontSize: 10.5, letterSpacing: 1.3, fontWeight: 800, color: 'var(--gold)' }}>🏆 CLASIFICACIÓN DE {mesDe(r.month).toUpperCase()}</div>
        {r.me && <div style={{ fontSize: 11.5, color: mut(0.6) }}>Vas <b style={{ color: colors.text }}>{r.me.pos}º</b> de {r.total}</div>}
      </div>
      <div style={{ fontSize: 11, color: mut(0.45), marginTop: 3 }}>Gana quien más cumple el plan: entrenos, registros, récords y progreso.</div>
      <div style={{ marginTop: 9, display: 'flex', flexDirection: 'column', gap: 4 }}>
        {r.top.map((t) => <Fila key={t.pos} f={t} compact />)}
        {meOutside && r.me && <><div style={{ textAlign: 'center', color: mut(0.3), fontSize: 11, lineHeight: 1 }}>⋯</div><Fila f={r.me} compact /></>}
      </div>
    </div>
  )
}

/** Control del entrenador: activa por defecto; se puede apagar. */
export function RankingEntrenador() {
  const [r, setR] = useState<RankingEntrenador | null>(null)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const load = (fresh = false) => fetchRanking<RankingEntrenador>(fresh).then(setR).catch(() => setR({ enabled: true }))
  useEffect(() => { load() }, [])
  const toggle = async (v: boolean) => { setBusy(true); try { await setRankingEnabled(v); await load(true) } finally { setBusy(false) } }
  const on = r?.enabled !== false
  return (
    <div style={{ ...card, padding: '14px 16px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span style={{ fontSize: 20 }}>🏆</span>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 14, fontWeight: 700 }}>Clasificación del mes (rayos)</div>
          <div style={{ fontSize: 11.5, color: mut(0.5), marginTop: 2 }}>{on ? `Activa · todos los clientes del gimnasio compiten juntos${r?.entries ? ` · ${r.entries.length} clientes` : ''}` : 'Oculta para tus clientes (los de otros entrenadores la siguen viendo).'}</div>
        </div>
        <button role="switch" aria-checked={on} aria-label="Activar clasificación" onClick={() => !busy && toggle(!on)} style={{ width: 48, height: 28, flex: 'none', borderRadius: 999, border: 'none', background: on ? 'var(--gold)' : colors.surface2, position: 'relative', cursor: 'pointer', transition: 'background .2s' }}>
          <span style={{ position: 'absolute', top: 3, left: on ? 23 : 3, width: 22, height: 22, borderRadius: '50%', background: '#fff', transition: 'left .2s' }} />
        </button>
      </div>
      <button onClick={() => setOpen((v) => !v)} style={{ background: 'none', border: 'none', color: mut(0.6), fontFamily: 'inherit', fontSize: 12, fontWeight: 600, cursor: 'pointer', padding: '10px 0 2px' }}>{open ? '▾ Ocultar' : `▸ Ver clasificación de ${mesDe(r?.month) || 'este mes'}`}</button>
      {open && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 6 }}>
          {(r?.entries ?? []).map((e) => <Fila key={e.pos + e.name} f={{ ...e, me: false }} />)}
          {!r?.entries?.length && <div style={{ fontSize: 12, color: mut(0.45) }}>Todavía no hay datos este mes.</div>}
        </div>
      )}
    </div>
  )
}
