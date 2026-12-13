import { useEffect, useState } from 'react'
import { colors, mut } from '../../theme'
import { CAT_ORDER, CATS, RANGOS, TOTAL_LOGROS, type LogroState, type Progreso } from '../../lib/logros'
import Zeus from '../zeus/Zeus'
import Badge from './Badge'

const fmt = (v: number) => (Math.round(v * 100) / 100).toString().replace('.', ',')

/** Tarjeta del Inicio: rango actual, XP y últimos logros. */
export function RangoCard({ prog, onOpen, style, className }: { prog: Progreso; onOpen: () => void; style?: React.CSSProperties; className?: string }) {
  const [w, setW] = useState(0)
  useEffect(() => { const t = setTimeout(() => setW(prog.pct), 250); return () => clearTimeout(t) }, [prog.pct])
  // El mejor logro de cada categoría (los especiales primero), hasta 4.
  const best = new Map<string, LogroState>()
  for (const l of prog.logros) if (l.done) best.set(l.cat, l)
  const recent = Array.from(best.values()).sort((a, b) => Number(b.cat === 'especial') - Number(a.cat === 'especial')).slice(0, 4)
  return (
    <button onClick={onOpen} className={className} style={{ ...style, width: '100%', display: 'block', textAlign: 'left', color: colors.text, fontFamily: 'inherit', cursor: 'pointer', background: 'linear-gradient(135deg, rgba(245,197,66,0.10), rgba(17,17,17,1) 55%)', border: '1px solid rgba(245,197,66,0.35)', borderRadius: 16, padding: '14px 14px 13px', position: 'relative', overflow: 'hidden' }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <div style={{ width: 74, height: 82, flex: 'none', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
          <Zeus rango={prog.rango.id} expresion="motivado" size={prog.rango.id === 'olimpico' ? 84 : 70} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 10.5, letterSpacing: 1.4, fontWeight: 700, color: '#F5C542' }}>TU RANGO</div>
          <div style={{ fontSize: 22, fontWeight: 900, letterSpacing: -0.3, lineHeight: 1.1 }}>{prog.rango.name}</div>
          <div style={{ height: 7, background: colors.surface2, borderRadius: 999, overflow: 'hidden', marginTop: 8 }}>
            <div style={{ width: `${Math.min(100, w * 100)}%`, height: '100%', borderRadius: 999, background: 'linear-gradient(90deg,#B7791F,#F5C542)', transition: 'width 1.1s cubic-bezier(.3,.8,.3,1)' }} />
          </div>
          <div style={{ fontSize: 10.5, color: mut(0.5), marginTop: 4 }}>
            {prog.next ? `${prog.xp.toLocaleString('es-ES')} / ${prog.next.xp.toLocaleString('es-ES')} XP · siguiente: ${prog.next.name}` : `${prog.xp.toLocaleString('es-ES')} XP · rango máximo`}
          </div>
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12, borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: 11 }}>
        <div style={{ display: 'flex', gap: 4 }}>
          {recent.length ? recent.map((l) => <Badge key={l.id} l={l} size={32} />) : <span style={{ fontSize: 11.5, color: mut(0.45) }}>Aún sin logros: el primero está cerca.</span>}
        </div>
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: 12, fontWeight: 700 }}>{prog.done}<span style={{ color: mut(0.45) }}>/{TOTAL_LOGROS}</span></span>
        <span style={{ fontSize: 11.5, color: '#F5C542', fontWeight: 700 }}>Ver logros ›</span>
      </div>
    </button>
  )
}

/** Pantalla completa de logros y rangos. */
export default function LogrosScreen({ prog, onClose }: { prog: Progreso; onClose: () => void }) {
  const [sel, setSel] = useState<LogroState | null>(null)
  const ri = RANGOS.findIndex((r) => r.id === prog.rango.id)
  return (
    <div className="om-scroll" style={{ position: 'fixed', inset: 0, zIndex: 300, background: colors.bg, overflowY: 'auto', display: 'flex', justifyContent: 'center' }}>
      <div style={{ width: '100%', maxWidth: 480, padding: '0 18px 40px' }}>
        <div style={{ position: 'sticky', top: 0, zIndex: 2, background: colors.bg, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: 'calc(16px + env(safe-area-inset-top)) 0 12px' }}>
          <div style={{ fontSize: 20, fontWeight: 800 }}>Logros</div>
          <button onClick={onClose} aria-label="Cerrar" style={{ background: colors.surface2, border: '1px solid rgba(255,255,255,0.1)', borderRadius: 999, width: 34, height: 34, color: mut(0.7), cursor: 'pointer', fontSize: 16 }}>✕</button>
        </div>

        {/* rango */}
        <div className="pn-in" style={{ textAlign: 'center', padding: '6px 0 4px' }}>
          <div style={{ display: 'flex', justifyContent: 'center' }}><div className="zeus-float"><Zeus rango={prog.rango.id} expresion="motivado" pose="victoria" size={170} /></div></div>
          <div style={{ fontSize: 11, letterSpacing: 2, fontWeight: 800, color: '#F5C542', marginTop: 8 }}>RANGO</div>
          <div style={{ fontSize: 30, fontWeight: 900 }}>{prog.rango.name}</div>
          <div style={{ fontSize: 12.5, color: mut(0.55), marginTop: 2 }}>{prog.rango.lema}</div>
          <div style={{ fontSize: 12, color: mut(0.6), marginTop: 10 }}>
            <b style={{ color: colors.text }}>{prog.xp.toLocaleString('es-ES')} XP</b>{prog.next ? ` · faltan ${(prog.next.xp - prog.xp).toLocaleString('es-ES')} para ${prog.next.name}` : ''}
          </div>
        </div>

        {/* escalera de rangos */}
        <div className="pn-in" style={{ animationDelay: '80ms', display: 'grid', gridTemplateColumns: 'repeat(6,1fr)', gap: 4, margin: '16px 0 8px' }}>
          {RANGOS.map((r, i) => (
            <div key={r.id} style={{ textAlign: 'center', opacity: i <= ri ? 1 : 0.35, filter: i <= ri ? undefined : 'grayscale(1) brightness(.6)' }}>
              <div style={{ height: 66, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}><Zeus rango={r.id} expresion={i <= ri ? 'feliz' : 'serio'} size={r.id === 'olimpico' ? 62 : 52} /></div>
              <div style={{ fontSize: 9.5, fontWeight: 800, marginTop: 4, color: i === ri ? '#F5C542' : mut(0.7) }}>{r.name}</div>
              <div style={{ fontSize: 8.5, color: mut(0.4) }}>{r.xp ? `${r.xp / 1000}k` : '0'} XP</div>
            </div>
          ))}
        </div>
        <div style={{ fontSize: 11, color: mut(0.4), textAlign: 'center', margin: '4px 0 6px', lineHeight: 1.5 }}>
          Sumas XP entrenando, registrando peso, fotos y pasos, enviando reportes, viendo la Academia y consiguiendo logros.
        </div>

        {CAT_ORDER.map((cat, ci) => {
          const list = prog.logros.filter((l) => l.cat === cat)
          const c = CATS[cat]
          return (
            <div key={cat} className="pn-in" style={{ animationDelay: `${140 + ci * 60}ms`, marginTop: 20 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '0 2px 10px' }}>
                <span style={{ width: 10, height: 10, borderRadius: 3, background: c.color, boxShadow: `0 0 10px ${c.color}` }} />
                <span style={{ fontSize: 12, letterSpacing: 1.3, fontWeight: 800, color: c.color }}>{c.label.toUpperCase()}</span>
                <span style={{ fontSize: 11.5, color: mut(0.4) }}>{list.filter((l) => l.done).length}/{list.length}</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 8 }}>
                {list.map((l) => {
                  const hidden = l.secret && !l.done
                  return (
                    <button key={l.id} onClick={() => setSel(l)} style={{ background: colors.surface1, border: `1px solid ${l.done ? c.color + '55' : 'rgba(255,255,255,0.05)'}`, borderRadius: 13, padding: '10px 4px 8px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, color: colors.text, fontFamily: 'inherit', cursor: 'pointer' }}>
                      <Badge l={l} size={50} locked={!l.done} />
                      <div style={{ fontSize: 10, fontWeight: 700, lineHeight: 1.2, textAlign: 'center', color: l.done ? colors.text : mut(0.5), minHeight: 24, display: 'flex', alignItems: 'center' }}>{hidden ? '???' : l.title}</div>
                      {!l.done && !hidden && l.target > 1 && (
                        <div style={{ width: '80%', height: 3, borderRadius: 999, background: colors.surface2, overflow: 'hidden' }}>
                          <div style={{ width: `${Math.min(100, (l.value / l.target) * 100)}%`, height: '100%', background: c.color }} />
                        </div>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>

      {sel && (
        <div onClick={() => setSel(null)} style={{ position: 'fixed', inset: 0, zIndex: 310, background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, animation: 'lu-bg .2s ease-out both' }}>
          <div onClick={(e) => e.stopPropagation()} className="zeus-pop" style={{ width: '100%', maxWidth: 320, background: colors.surface1, border: `1px solid ${CATS[sel.cat].color}55`, borderRadius: 20, padding: '22px 20px 18px', textAlign: 'center', boxShadow: `0 0 40px ${CATS[sel.cat].color}22` }}>
            <div style={{ display: 'flex', justifyContent: 'center' }}><Badge l={sel} size={110} locked={!sel.done} /></div>
            <div style={{ fontSize: 11, letterSpacing: 1.5, fontWeight: 800, color: CATS[sel.cat].color, marginTop: 12 }}>{CATS[sel.cat].label.toUpperCase()}</div>
            <div style={{ fontSize: 20, fontWeight: 900, marginTop: 4 }}>{sel.secret && !sel.done ? 'Logro secreto' : sel.title}</div>
            <div style={{ fontSize: 13.5, color: mut(0.65), marginTop: 6, lineHeight: 1.45 }}>{sel.secret && !sel.done ? 'Zeus no suelta pistas. Sigue entrenando y lo descubrirás.' : sel.desc}</div>
            {!(sel.secret && !sel.done) && (
              <div style={{ marginTop: 14, fontSize: 13, fontWeight: 700, color: sel.done ? colors.green : mut(0.7) }}>
                {sel.done ? '✓ Conseguido' : `${fmt(Math.min(sel.value, sel.target))} / ${fmt(sel.target)}${sel.unit ? ` ${sel.unit}` : ''}`}
              </div>
            )}
            <button onClick={() => setSel(null)} style={{ marginTop: 16, background: colors.surface2, border: '1px solid rgba(255,255,255,0.1)', color: colors.text, borderRadius: 999, padding: '9px 20px', fontFamily: 'inherit', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>Cerrar</button>
          </div>
        </div>
      )}
    </div>
  )
}
