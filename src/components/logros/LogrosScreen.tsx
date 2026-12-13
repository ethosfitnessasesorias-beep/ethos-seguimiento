import { useEffect, useState } from 'react'
import { colors, mut } from '../../theme'
import { CAT_ORDER, CATS, RANGOS, RAYOS_REGLAS, TOTAL_LOGROS, setSkin, type LogroState, type Progreso } from '../../lib/logros'
import Zeus, { type ZeusRango } from '../zeus/Zeus'
import { useZeusRango } from '../zeus/useZeusRango'
import Badge, { metalName } from './Badge'
import LogroUnlock, { type Celebracion, type GiftProps } from './LogroUnlock'

const fmt = (v: number) => (Math.round(v * 100) / 100).toString().replace('.', ',')

/** Tarjeta del Inicio: rango actual, rayos y mejores logros. */
export function RangoCard({ prog, skin, onOpen, style, className }: { prog: Progreso; skin: ZeusRango; onOpen: () => void; style?: React.CSSProperties; className?: string }) {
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
          <Zeus rango={skin} expresion="motivado" size={skin === 'olimpico' ? 84 : 70} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 10.5, letterSpacing: 1.4, fontWeight: 700, color: '#F5C542' }}>TU RANGO</div>
          <div style={{ fontSize: 22, fontWeight: 900, letterSpacing: -0.3, lineHeight: 1.1 }}>{prog.rango.name}</div>
          <div style={{ height: 7, background: colors.surface2, borderRadius: 999, overflow: 'hidden', marginTop: 8 }}>
            <div style={{ width: `${Math.min(100, w * 100)}%`, height: '100%', borderRadius: 999, background: 'linear-gradient(90deg,#B7791F,#F5C542)', transition: 'width 1.1s cubic-bezier(.3,.8,.3,1)' }} />
          </div>
          <div style={{ fontSize: 10.5, color: mut(0.5), marginTop: 4 }}>
            {prog.next ? `${prog.xp.toLocaleString('es-ES')} / ${prog.next.xp.toLocaleString('es-ES')} rayos · siguiente: ${prog.next.name}` : `${prog.xp.toLocaleString('es-ES')} rayos · rango máximo`}
          </div>
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12, borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: 11 }}>
        <div style={{ display: 'flex', gap: 4 }}>
          {recent.length ? recent.map((l) => <Badge key={l.id} l={l} size={36} />) : <span style={{ fontSize: 11.5, color: mut(0.45) }}>Aún sin logros: el primero está cerca.</span>}
        </div>
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: 12, fontWeight: 700 }}>{prog.done}<span style={{ color: mut(0.45) }}>/{TOTAL_LOGROS}</span></span>
        <span style={{ fontSize: 11.5, color: '#F5C542', fontWeight: 700 }}>Ver logros ›</span>
      </div>
    </button>
  )
}

/** Pantalla completa de logros y rangos. */
export default function LogrosScreen({ prog, uid, canDemo, demo, onDemo, onClose, initialSel, giftState, onClaimGift, extra }: { prog: Progreso; uid: string; canDemo: boolean; demo: boolean; onDemo: (v: boolean) => void; onClose: () => void; initialSel?: string; extra?: React.ReactNode } & GiftProps) {
  const [sel, setSel] = useState<LogroState | null>(() => (initialSel ? prog.logros.find((l) => l.id === initialSel) ?? null : null))
  const [claiming, setClaiming] = useState(false)
  const [selRank, setSelRank] = useState<(typeof RANGOS)[number] | null>(null)
  const [play, setPlay] = useState<Celebracion[]>([])
  const skin = useZeusRango(uid)
  const ri = RANGOS.findIndex((r) => r.id === prog.rango.id)

  const showAll = () => {
    const q: Celebracion[] = []
    for (const cat of CAT_ORDER) {
      const l = prog.logros.filter((x) => x.cat === cat && x.done).slice(-1)[0] ?? prog.logros.find((x) => x.cat === cat)
      if (l) q.push({ kind: 'logro', logro: { ...l, done: true } })
    }
    q.push({ kind: 'rango', rango: prog.rango }, { kind: 'resumen', n: prog.done, rango: prog.rango })
    setPlay(q)
  }

  return (
    <div className="om-scroll" style={{ position: 'fixed', inset: 0, zIndex: 300, background: colors.bg, overflowY: 'auto', display: 'flex', justifyContent: 'center' }}>
      <div style={{ width: '100%', maxWidth: 480, padding: '0 18px calc(40px + env(safe-area-inset-bottom))' }}>
        <div style={{ position: 'sticky', top: 0, zIndex: 2, background: colors.bg, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: 'calc(14px + env(safe-area-inset-top)) 0 12px' }}>
          <div style={{ fontSize: 20, fontWeight: 800 }}>Logros</div>
          <button onClick={onClose} aria-label="Cerrar" style={{ background: colors.surface2, border: '1px solid rgba(255,255,255,0.1)', borderRadius: 999, width: 34, height: 34, color: mut(0.7), cursor: 'pointer', fontSize: 16 }}>✕</button>
        </div>

        {/* rango */}
        <div className="pn-in" style={{ textAlign: 'center', padding: '6px 0 4px' }}>
          <div style={{ display: 'flex', justifyContent: 'center' }}><div className="zeus-float"><Zeus rango={skin} expresion="motivado" pose="victoria" size={skin === 'olimpico' ? 190 : 170} /></div></div>
          <div style={{ fontSize: 11, letterSpacing: 2, fontWeight: 800, color: '#F5C542', marginTop: 8 }}>RANGO</div>
          <div style={{ fontSize: 30, fontWeight: 900 }}>{prog.rango.name}</div>
          <div style={{ fontSize: 12.5, color: mut(0.55), marginTop: 2 }}>{prog.rango.lema}</div>
          <div style={{ fontSize: 12, color: mut(0.6), marginTop: 10 }}>
            <b style={{ color: colors.text }}>{prog.xp.toLocaleString('es-ES')} rayos</b>{prog.next ? ` · faltan ${(prog.next.xp - prog.xp).toLocaleString('es-ES')} para ${prog.next.name}` : ''}
          </div>
        </div>

        {/* escalera de rangos: los desbloqueados se pueden elegir */}
        <div className="pn-in" style={{ animationDelay: '80ms', display: 'grid', gridTemplateColumns: 'repeat(6,1fr)', gap: 4, margin: '16px 0 4px' }}>
          {RANGOS.map((r, i) => {
            const open = i <= ri
            const using = skin === r.id
            return (
              <button key={r.id} onClick={() => open && setSelRank(r)} style={{ background: using ? 'rgba(245,197,66,0.10)' : 'none', border: `1px solid ${using ? 'rgba(245,197,66,0.5)' : 'transparent'}`, borderRadius: 12, padding: '4px 0 6px', textAlign: 'center', opacity: open ? 1 : 0.35, filter: open ? undefined : 'grayscale(1) brightness(.6)', cursor: open ? 'pointer' : 'default', color: colors.text, fontFamily: 'inherit' }}>
                <div style={{ height: 66, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}><Zeus rango={r.id} expresion={open ? 'feliz' : 'serio'} size={r.id === 'olimpico' ? 62 : 52} /></div>
                <div style={{ fontSize: 9.5, fontWeight: 800, marginTop: 4, color: using ? '#F5C542' : mut(0.75) }}>{r.name}</div>
                <div style={{ fontSize: 8.5, color: using ? '#F5C542' : mut(0.4), fontWeight: using ? 800 : 500 }}>{using ? 'EN USO' : open ? 'Elegir' : `${r.xp.toLocaleString('es-ES')} ⚡`}</div>
              </button>
            )
          })}
        </div>
        <div style={{ fontSize: 11, color: mut(0.4), textAlign: 'center', margin: '6px 0 6px', lineHeight: 1.5 }}>
          Toca un rango desbloqueado para vestir a Zeus con ese diseño. Los rayos nunca se pierden: el rango solo sube.
        </div>

        {/* cómo se ganan rayos (compacto) */}
        <div className="pn-in" style={{ animationDelay: '95ms', marginTop: 10, background: colors.surface1, border: '1px solid rgba(255,255,255,0.06)', borderRadius: 13, padding: '9px 11px' }}>
          <div style={{ fontSize: 10, letterSpacing: 1.3, fontWeight: 800, color: mut(0.45), marginBottom: 6 }}>CÓMO SE GANAN RAYOS</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
            {RAYOS_REGLAS.map((r) => (
              <span key={r.title} title={r.desc} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: colors.surface2, borderRadius: 999, padding: '4px 9px', fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap' }}>
                <span style={{ color: '#FF5A4E', fontWeight: 900 }}>+{r.pts}</span>{r.title.toLowerCase()}
              </span>
            ))}
          </div>
        </div>

        {extra}

        {/* modo demostración (sólo cuentas de pruebas) */}
        {canDemo && (
          <div className="pn-in" style={{ animationDelay: '110ms', marginTop: 12, background: 'rgba(245,197,66,0.06)', border: '1px dashed rgba(245,197,66,0.45)', borderRadius: 14, padding: '12px 14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 10, letterSpacing: 1.3, fontWeight: 800, color: '#F5C542' }}>CUENTA DE PRUEBAS</div>
                <div style={{ fontSize: 13, fontWeight: 700, marginTop: 2 }}>Desbloquear todo (demostración)</div>
                <div style={{ fontSize: 11, color: mut(0.5), marginTop: 2 }}>Todos los logros y rangos, solo en esta vista. No cambia los datos reales.</div>
              </div>
              <button role="switch" aria-checked={demo} aria-label="Desbloquear todo" onClick={() => onDemo(!demo)} style={{ width: 50, height: 30, flex: 'none', borderRadius: 999, border: 'none', background: demo ? '#F5C542' : colors.surface2, position: 'relative', cursor: 'pointer', transition: 'background .2s' }}>
                <span style={{ position: 'absolute', top: 3, left: demo ? 23 : 3, width: 24, height: 24, borderRadius: '50%', background: '#fff', transition: 'left .2s' }} />
              </button>
            </div>
            <button onClick={showAll} style={{ width: '100%', marginTop: 10, background: '#F5C542', color: '#1a1205', border: 'none', borderRadius: 11, padding: 11, fontFamily: 'inherit', fontSize: 13, fontWeight: 800, cursor: 'pointer' }}>▶ Ver todas las animaciones</button>
          </div>
        )}

        {CAT_ORDER.map((cat, ci) => {
          const list = prog.logros.filter((l) => l.cat === cat)
          const c = CATS[cat]
          return (
            <div key={cat} className="pn-in" style={{ animationDelay: `${140 + ci * 60}ms`, marginTop: 22 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '0 2px 10px' }}>
                <span style={{ width: 10, height: 10, borderRadius: 3, background: c.color, boxShadow: `0 0 10px ${c.color}` }} />
                <span style={{ fontSize: 12, letterSpacing: 1.3, fontWeight: 800, color: c.color }}>{c.label.toUpperCase()}</span>
                <span style={{ fontSize: 11.5, color: mut(0.4) }}>{list.filter((l) => l.done).length}/{list.length}</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 8 }}>
                {list.map((l) => {
                  const hidden = l.secret && !l.done
                  return (
                    <button key={l.id} onClick={() => setSel(l)} style={{ background: l.done ? `radial-gradient(circle at 50% 30%, ${c.color}1f, #111 70%)` : colors.surface1, border: `1px solid ${l.done ? c.color + '55' : 'rgba(255,255,255,0.05)'}`, borderRadius: 14, padding: '12px 4px 10px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 7, color: colors.text, fontFamily: 'inherit', cursor: 'pointer' }}>
                      <div style={{ position: 'relative' }}>
                        <Badge l={l} size={68} locked={!l.done} />
                        {l.gift && l.done && giftState?.(l.gift) === 'available' && <span style={{ position: 'absolute', top: -4, right: -6, background: colors.accent, color: '#fff', fontSize: 9, fontWeight: 800, borderRadius: 999, padding: '2px 6px', boxShadow: '0 0 0 3px #111', animation: 'pr-pulse 1.6s ease-in-out infinite' }}>🎁</span>}
                      </div>
                      <div style={{ fontSize: 10.5, fontWeight: 700, lineHeight: 1.2, textAlign: 'center', color: l.done ? colors.text : mut(0.5), minHeight: 26, display: 'flex', alignItems: 'center', padding: '0 4px' }}>{hidden ? '???' : l.title}</div>
                      {!l.done && !hidden && l.target > 1 && (
                        <div style={{ width: '76%', height: 3, borderRadius: 999, background: colors.surface2, overflow: 'hidden' }}>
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

      {/* detalle de un logro */}
      {sel && (
        <div onClick={() => setSel(null)} style={{ position: 'fixed', inset: 0, zIndex: 310, background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, animation: 'lu-bg .2s ease-out both' }}>
          <div onClick={(e) => e.stopPropagation()} className="zeus-pop" style={{ width: '100%', maxWidth: 320, background: colors.surface1, border: `1px solid ${CATS[sel.cat].color}55`, borderRadius: 20, padding: '22px 20px 18px', textAlign: 'center', boxShadow: `0 0 40px ${CATS[sel.cat].color}22` }}>
            <div style={{ display: 'flex', justifyContent: 'center' }}><Badge l={sel} size={130} locked={!sel.done} /></div>
            <div style={{ fontSize: 11, letterSpacing: 1.5, fontWeight: 800, color: CATS[sel.cat].color, marginTop: 12 }}>{CATS[sel.cat].label.toUpperCase()}{sel.secret && !sel.done ? '' : ` · ${metalName(sel.id).toUpperCase()}`}</div>
            <div style={{ fontSize: 20, fontWeight: 900, marginTop: 4 }}>{sel.secret && !sel.done ? 'Logro secreto' : sel.title}</div>
            <div style={{ fontSize: 13.5, color: mut(0.65), marginTop: 6, lineHeight: 1.45 }}>{sel.secret && !sel.done ? 'Zeus no suelta pistas. Sigue entrenando y lo descubrirás.' : sel.desc}</div>
            {!(sel.secret && !sel.done) && (
              <div style={{ marginTop: 14, fontSize: 13, fontWeight: 700, color: sel.done ? colors.green : mut(0.7) }}>
                {sel.done ? '✓ Conseguido' : `${fmt(Math.min(sel.value, sel.target))} / ${fmt(sel.target)}${sel.unit ? ` ${sel.unit}` : ''}`}
              </div>
            )}
            {sel.gift && (
              <div style={{ marginTop: 14 }}>
                {!sel.done ? (
                  <div style={{ fontSize: 12.5, color: mut(0.6) }}>🎁 Al conseguirlo podrás solicitar tu regalo.</div>
                ) : giftState?.(sel.gift) === 'available' ? (
                  <button disabled={claiming} onClick={async () => { if (!onClaimGift) return; setClaiming(true); try { await onClaimGift(sel.gift!) } finally { setClaiming(false) } }} style={{ width: '100%', background: 'linear-gradient(180deg,#FF3B30,#C40500)', color: '#fff', border: 'none', borderRadius: 12, padding: 12, fontFamily: 'inherit', fontSize: 14, fontWeight: 800, cursor: 'pointer' }}>{claiming ? 'Solicitando…' : '🎁 Solicitar mi regalo'}</button>
                ) : (
                  <div style={{ fontSize: 13, fontWeight: 700, color: colors.green }}>{giftState?.(sel.gift) === 'delivered' ? '🎁 Regalo entregado ✓' : '🎁 Regalo solicitado: tu entrenador te lo entregará.'}</div>
                )}
              </div>
            )}
            <div style={{ display: 'flex', gap: 8, marginTop: 16, justifyContent: 'center' }}>
              {sel.done && <button onClick={() => { const l = sel; setSel(null); setPlay([{ kind: 'logro', logro: l }]) }} style={{ background: CATS[sel.cat].color, border: 'none', color: '#0b0b0b', borderRadius: 999, padding: '9px 16px', fontFamily: 'inherit', fontSize: 13, fontWeight: 800, cursor: 'pointer' }}>▶ Ver animación</button>}
              <button onClick={() => setSel(null)} style={{ background: colors.surface2, border: '1px solid rgba(255,255,255,0.1)', color: colors.text, borderRadius: 999, padding: '9px 18px', fontFamily: 'inherit', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>Cerrar</button>
            </div>
          </div>
        </div>
      )}

      {/* elegir el Zeus de un rango */}
      {selRank && (
        <div onClick={() => setSelRank(null)} style={{ position: 'fixed', inset: 0, zIndex: 310, background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, animation: 'lu-bg .2s ease-out both' }}>
          <div onClick={(e) => e.stopPropagation()} className="zeus-pop" style={{ width: '100%', maxWidth: 320, background: 'radial-gradient(circle at 50% 30%, rgba(245,197,66,0.14), #111 65%)', border: '1px solid rgba(245,197,66,0.4)', borderRadius: 20, padding: '20px 20px 18px', textAlign: 'center' }}>
            <div style={{ display: 'flex', justifyContent: 'center' }}><div className="zeus-float"><Zeus rango={selRank.id} expresion="motivado" pose="victoria" size={selRank.id === 'olimpico' ? 190 : 165} /></div></div>
            <div style={{ fontSize: 11, letterSpacing: 2, fontWeight: 800, color: '#F5C542', marginTop: 8 }}>ZEUS</div>
            <div style={{ fontSize: 24, fontWeight: 900 }}>{selRank.name}</div>
            <div style={{ fontSize: 12.5, color: mut(0.6), marginTop: 4 }}>{selRank.lema}</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 16 }}>
              {skin === selRank.id
                ? <div style={{ fontSize: 13, fontWeight: 800, color: '#F5C542', padding: 10 }}>✓ Es el Zeus que llevas</div>
                : <button onClick={() => { setSkin(uid, selRank.id === prog.rango.id ? null : selRank.id); setSelRank(null) }} style={{ background: '#F5C542', color: '#1a1205', border: 'none', borderRadius: 12, padding: 12, fontFamily: 'inherit', fontSize: 14, fontWeight: 800, cursor: 'pointer' }}>Usar este Zeus</button>}
              <button onClick={() => { const r = selRank; setSelRank(null); setPlay([{ kind: 'rango', rango: r }]) }} style={{ background: colors.surface2, color: colors.text, border: '1px solid rgba(255,255,255,0.12)', borderRadius: 12, padding: 11, fontFamily: 'inherit', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>▶ Ver animación de rango</button>
              <button onClick={() => setSelRank(null)} style={{ background: 'none', color: mut(0.6), border: 'none', padding: 6, fontFamily: 'inherit', fontSize: 12.5, cursor: 'pointer' }}>Cerrar</button>
            </div>
          </div>
        </div>
      )}

      {play.length > 0 && <LogroUnlock item={play[0]} remaining={play.length - 1} onNext={() => setPlay((q) => q.slice(1))} giftState={giftState} onClaimGift={onClaimGift} />}
    </div>
  )
}
