import { useEffect, useState } from 'react'
import { colors, mut } from '../../theme'
import { CAT_ORDER, CATS, RANGOS, RAYOS_REGLAS, TOTAL_LOGROS, setSkin, setUi, type LogroState, type Progreso } from '../../lib/logros'
import Zeus, { type ZeusRango } from '../zeus/Zeus'
import { useUiRango, useZeusRango } from '../zeus/useZeusRango'
import Badge, { metalName } from './Badge'
import LogroUnlock, { RankActions, type Celebracion, type GiftProps } from './LogroUnlock'

const fmt = (v: number) => (Math.round(v * 100) / 100).toString().replace('.', ',')

/** Tarjeta del Inicio: rango actual, rayos y mejores logros. */
function Candado() {
  return <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
}
/** Miniatura de la app con el tema de un rango (los temas funcionan anidados). */
function MiniApp({ rango }: { rango: ZeusRango }) {
  const bar: React.CSSProperties = { borderRadius: 16, border: '1px solid rgba(var(--line-rgb),0.1)', background: 'var(--card-bg)' }
  return (
    <div className="px-mini" data-rango={rango} style={{ ['--px-k' as string]: 0.31 }}>
      <div className="t-app">
        <div className="t-header" style={{ flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '18px 20px 14px' }}>
          <div style={{ fontSize: 17, fontWeight: 800 }}>Inicio</div>
          <div style={{ width: 38, height: 38, borderRadius: 999, background: 'var(--surface2)' }} />
        </div>
        <div style={{ flex: 1, padding: '4px 18px 0', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="t-h" style={{ fontSize: 30, fontWeight: 800, letterSpacing: -0.3 }}>Hola</div>
          <div className="t-zeus" style={{ position: 'relative', overflow: 'hidden', height: 96, borderRadius: 16, border: '1px solid' }} />
          <div className="t-card" style={{ ...bar, height: 120, padding: 16 }}>
            <div style={{ height: 12, width: '45%', borderRadius: 6, background: 'rgba(var(--text-rgb),0.5)' }} />
            <div style={{ height: 44, marginTop: 18, borderRadius: 12, background: 'var(--accent)' }} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div className="t-card" style={{ ...bar, height: 110, padding: 14 }}><div style={{ height: 22, width: '60%', borderRadius: 6, background: 'var(--text)' }} /><div style={{ height: 8, marginTop: 40, borderRadius: 4, background: 'var(--accent)' }} /></div>
            <div className="t-card" style={{ ...bar, height: 110, padding: 14, borderColor: 'rgba(var(--gold-rgb),0.4)' }}><div style={{ height: 22, width: '70%', borderRadius: 6, background: 'var(--gold)' }} /><div style={{ height: 8, marginTop: 40, borderRadius: 4, background: 'var(--green)' }} /></div>
          </div>
        </div>
        <div className="t-tabbar" style={{ flex: 'none', display: 'grid', gridTemplateColumns: 'repeat(6,1fr)', padding: '14px 4px 18px', borderTop: '1px solid' }}>
          {[0, 1, 2, 3, 4, 5].map((k) => <div key={k} className={k === 0 ? 't-act' : undefined} style={{ display: 'flex', justifyContent: 'center', color: k === 0 ? 'var(--accent)' : 'rgba(var(--text-rgb),0.45)' }}><svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor"><rect x="4" y="4" width="16" height="16" rx="4" /></svg></div>)}
        </div>
      </div>
    </div>
  )
}

export function RangoCard({ prog, skin, onOpen, style, className }: { prog: Progreso; skin: ZeusRango; onOpen: () => void; style?: React.CSSProperties; className?: string }) {
  const [w, setW] = useState(0)
  useEffect(() => { const t = setTimeout(() => setW(prog.pct), 250); return () => clearTimeout(t) }, [prog.pct])
  // El mejor logro de cada categoría (los especiales primero), hasta 4.
  const best = new Map<string, LogroState>()
  for (const l of prog.logros) if (l.done) best.set(l.cat, l)
  const recent = Array.from(best.values()).sort((a, b) => Number(b.cat === 'especial') - Number(a.cat === 'especial')).slice(0, 4)
  return (
    <button onClick={onOpen} className={className} style={{ ...style, width: '100%', display: 'block', textAlign: 'left', color: colors.text, fontFamily: 'inherit', cursor: 'pointer', background: 'linear-gradient(135deg, rgba(var(--gold-rgb),0.10), rgba(17,17,17,1) 55%)', border: '1px solid rgba(var(--gold-rgb),0.35)', borderRadius: 16, padding: '14px 14px 13px', position: 'relative', overflow: 'hidden' }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <div style={{ width: 74, height: 82, flex: 'none', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
          <Zeus rango={skin} expresion="motivado" size={skin === 'olimpico' ? 84 : 70} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 10.5, letterSpacing: 1.4, fontWeight: 700, color: 'var(--gold)' }}>TU RANGO</div>
          <div style={{ fontSize: 22, fontWeight: 900, letterSpacing: -0.3, lineHeight: 1.1 }}>{prog.rango.name}</div>
          <div style={{ height: 7, background: colors.surface2, borderRadius: 999, overflow: 'hidden', marginTop: 8 }}>
            <div style={{ width: `${Math.min(100, w * 100)}%`, height: '100%', borderRadius: 999, background: 'linear-gradient(90deg,#B7791F,#F5C542)', transition: 'width 1.1s cubic-bezier(.3,.8,.3,1)' }} />
          </div>
          <div style={{ fontSize: 10.5, color: mut(0.5), marginTop: 4 }}>
            {prog.next ? `${prog.xp.toLocaleString('es-ES')} / ${prog.next.xp.toLocaleString('es-ES')} rayos · siguiente: ${prog.next.name}` : `${prog.xp.toLocaleString('es-ES')} rayos · rango máximo`}
          </div>
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12, borderTop: '1px solid rgba(var(--line-rgb),0.06)', paddingTop: 11 }}>
        <div style={{ display: 'flex', gap: 4 }}>
          {recent.length ? recent.map((l) => <Badge key={l.id} l={l} size={36} />) : <span style={{ fontSize: 11.5, color: mut(0.45) }}>Aún sin logros: el primero está cerca.</span>}
        </div>
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: 12, fontWeight: 700 }}>{prog.done}<span style={{ color: mut(0.45) }}>/{TOTAL_LOGROS}</span></span>
        <span style={{ fontSize: 11.5, color: 'var(--gold)', fontWeight: 700 }}>Ver logros ›</span>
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
  const ui = useUiRango(uid)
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
    <div className="om-scroll t-app" style={{ position: 'fixed', inset: 0, zIndex: 300, background: colors.bg, overflowY: 'auto', display: 'flex', justifyContent: 'center', alignItems: 'flex-start' }}>
      <div style={{ width: '100%', maxWidth: 480, padding: '0 18px calc(40px + env(safe-area-inset-bottom))' }}>
        <div style={{ position: 'sticky', top: 0, zIndex: 2, margin: '0 -18px', background: 'rgba(0,0,0,0.35)', backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: 'calc(14px + env(safe-area-inset-top)) 18px 12px' }}>
          <div className="t-h" style={{ fontSize: 20, fontWeight: 800 }}>Logros</div>
          <button onClick={onClose} aria-label="Cerrar" style={{ background: colors.surface2, border: '1px solid rgba(var(--line-rgb),0.1)', borderRadius: 999, width: 34, height: 34, color: mut(0.7), cursor: 'pointer', fontSize: 16 }}>✕</button>
        </div>

        {/* rango */}
        <div className="pn-in" style={{ textAlign: 'center', padding: '6px 0 4px' }}>
          <div style={{ display: 'flex', justifyContent: 'center' }}><div className="zeus-float"><Zeus rango={skin} expresion="motivado" pose="victoria" size={skin === 'olimpico' ? 190 : 170} /></div></div>
          <div style={{ fontSize: 11, letterSpacing: 2, fontWeight: 800, color: 'var(--gold)', marginTop: 8 }}>RANGO</div>
          <div className="t-h" style={{ fontSize: 30, fontWeight: 900 }}>{prog.rango.name}</div>
          <div style={{ fontSize: 12.5, color: mut(0.55), marginTop: 2 }}>{prog.rango.lema}</div>
          <div style={{ fontSize: 12, color: mut(0.6), marginTop: 10 }}>
            <b style={{ color: colors.text }}>{prog.xp.toLocaleString('es-ES')} rayos</b>{prog.next ? ` · faltan ${(prog.next.xp - prog.xp).toLocaleString('es-ES')} para ${prog.next.name}` : ''}
          </div>
          <div style={{ maxWidth: 330, margin: '12px auto 0' }}><RankActions rango={prog.rango.id} rangoName={prog.rango.name} xp={prog.xp} /></div>
        </div>

        {/* personalizar: Zeus e interfaz, por separado, entre los rangos desbloqueados */}
        <div className="pn-in" style={{ animationDelay: '80ms', marginTop: 18 }}>
          <div className="t-h" style={{ fontSize: 19, fontWeight: 800, letterSpacing: -0.2 }}>Tu Olimpo, a tu manera</div>
          <div style={{ fontSize: 12, color: mut(0.6), marginTop: 4, lineHeight: 1.5 }}>Elige qué Zeus te acompaña y cómo se ve tu app. Puedes combinarlos como quieras entre los rangos que ya tienes.</div>

          <div style={{ fontSize: 11, letterSpacing: 2, fontWeight: 800, color: 'var(--gold)', margin: '18px 2px 10px' }}>TU ZEUS</div>
          <div className="px-grid">
            {RANGOS.map((r, i) => {
              const open = i <= ri
              const using = skin === r.id
              return (
                <button key={r.id} className="px-op" disabled={!open} aria-disabled={!open} aria-pressed={using} aria-label={`Zeus ${r.name}${open ? '' : ', bloqueado'}`} onClick={() => setSelRank(r)} style={{ color: colors.text, fontFamily: 'inherit', cursor: open ? 'pointer' : 'not-allowed' }}>
                  {!open && <span className="px-lock"><Candado /></span>}
                  <div className="px-vis" style={{ height: 80, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}><Zeus rango={r.id} expresion={open ? 'feliz' : 'serio'} size={r.id === 'olimpico' ? 74 : 62} /></div>
                  <span className="px-name">{r.name}</span>
                  <span className="px-state">{using ? 'EN USO' : open ? 'Elegir' : `${r.xp.toLocaleString('es-ES')} rayos`}</span>
                </button>
              )
            })}
          </div>

          <div style={{ fontSize: 11, letterSpacing: 2, fontWeight: 800, color: 'var(--gold)', margin: '20px 2px 10px' }}>TU INTERFAZ</div>
          <div className="px-grid">
            {RANGOS.map((r, i) => {
              const open = i <= ri
              const using = ui === r.id
              return (
                <button key={r.id} className="px-op" disabled={!open} aria-disabled={!open} aria-pressed={using} aria-label={`Interfaz ${r.name}${open ? '' : ', bloqueada'}`} onClick={() => setUi(uid, r.id === prog.rango.id ? null : r.id)} style={{ color: colors.text, fontFamily: 'inherit', cursor: open ? 'pointer' : 'not-allowed' }}>
                  {!open && <span className="px-lock"><Candado /></span>}
                  <div className="px-vis" style={{ width: '100%' }}><MiniApp rango={r.id} /></div>
                  <span className="px-name">{r.name}</span>
                  <span className="px-state">{using ? 'EN USO' : open ? 'Elegir' : `${r.xp.toLocaleString('es-ES')} rayos`}</span>
                </button>
              )
            })}
          </div>
          <div style={{ fontSize: 11, color: mut(0.4), textAlign: 'center', margin: '10px 0 6px', lineHeight: 1.5 }}>
            Al subir de rango, Zeus y la interfaz evolucionan solos, salvo que hayas elegido otros. Los rayos nunca se pierden.
          </div>
        </div>

        {/* cómo se ganan rayos (compacto) */}
        <div className="pn-in" style={{ animationDelay: '95ms', marginTop: 10, background: colors.surface1, border: '1px solid rgba(var(--line-rgb),0.06)', borderRadius: 13, padding: '9px 11px' }}>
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
          <div className="pn-in" style={{ animationDelay: '110ms', marginTop: 12, background: 'rgba(var(--gold-rgb),0.06)', border: '1px dashed rgba(var(--gold-rgb),0.45)', borderRadius: 14, padding: '12px 14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 10, letterSpacing: 1.3, fontWeight: 800, color: 'var(--gold)' }}>CUENTA DE PRUEBAS</div>
                <div style={{ fontSize: 13, fontWeight: 700, marginTop: 2 }}>Desbloquear todo (demostración)</div>
                <div style={{ fontSize: 11, color: mut(0.5), marginTop: 2 }}>Todos los logros y rangos, solo en esta vista. No cambia los datos reales.</div>
              </div>
              <button role="switch" aria-checked={demo} aria-label="Desbloquear todo" onClick={() => onDemo(!demo)} style={{ width: 50, height: 30, flex: 'none', borderRadius: 999, border: 'none', background: demo ? 'var(--gold)' : colors.surface2, position: 'relative', cursor: 'pointer', transition: 'background .2s' }}>
                <span style={{ position: 'absolute', top: 3, left: demo ? 23 : 3, width: 24, height: 24, borderRadius: '50%', background: '#fff', transition: 'left .2s' }} />
              </button>
            </div>
            <button onClick={showAll} style={{ width: '100%', marginTop: 10, background: 'var(--gold)', color: '#1a1205', border: 'none', borderRadius: 11, padding: 11, fontFamily: 'inherit', fontSize: 13, fontWeight: 800, cursor: 'pointer' }}>▶ Ver todas las animaciones</button>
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
                    <button key={l.id} onClick={() => setSel(l)} style={{ background: l.done ? `radial-gradient(circle at 50% 30%, ${c.color}1f, #111 70%)` : colors.surface1, border: `1px solid ${l.done ? c.color + '55' : 'rgba(var(--line-rgb),0.05)'}`, borderRadius: 14, padding: '12px 4px 10px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 7, color: colors.text, fontFamily: 'inherit', cursor: 'pointer' }}>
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
              <button onClick={() => setSel(null)} style={{ background: colors.surface2, border: '1px solid rgba(var(--line-rgb),0.1)', color: colors.text, borderRadius: 999, padding: '9px 18px', fontFamily: 'inherit', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>Cerrar</button>
            </div>
          </div>
        </div>
      )}

      {/* elegir el Zeus de un rango */}
      {selRank && (
        <div onClick={() => setSelRank(null)} style={{ position: 'fixed', inset: 0, zIndex: 310, background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, animation: 'lu-bg .2s ease-out both' }}>
          <div onClick={(e) => e.stopPropagation()} className="zeus-pop" style={{ width: '100%', maxWidth: 320, background: 'radial-gradient(circle at 50% 30%, rgba(var(--gold-rgb),0.14), #111 65%)', border: '1px solid rgba(var(--gold-rgb),0.4)', borderRadius: 20, padding: '20px 20px 18px', textAlign: 'center' }}>
            <div style={{ display: 'flex', justifyContent: 'center' }}><div className="zeus-float"><Zeus rango={selRank.id} expresion="motivado" pose="victoria" size={selRank.id === 'olimpico' ? 190 : 165} /></div></div>
            <div style={{ fontSize: 11, letterSpacing: 2, fontWeight: 800, color: 'var(--gold)', marginTop: 8 }}>ZEUS</div>
            <div style={{ fontSize: 24, fontWeight: 900 }}>{selRank.name}</div>
            <div style={{ fontSize: 12.5, color: mut(0.6), marginTop: 4 }}>{selRank.lema}</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 16 }}>
              {skin === selRank.id
                ? <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--gold)', padding: 10 }}>✓ Es el Zeus que llevas</div>
                : <button onClick={() => { setSkin(uid, selRank.id === prog.rango.id ? null : selRank.id); setSelRank(null) }} style={{ background: 'var(--gold)', color: '#1a1205', border: 'none', borderRadius: 12, padding: 12, fontFamily: 'inherit', fontSize: 14, fontWeight: 800, cursor: 'pointer' }}>Usar este Zeus</button>}
              <button onClick={() => { const r = selRank; setSelRank(null); setPlay([{ kind: 'rango', rango: r }]) }} style={{ background: colors.surface2, color: colors.text, border: '1px solid rgba(var(--line-rgb),0.12)', borderRadius: 12, padding: 11, fontFamily: 'inherit', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>▶ Ver animación de rango</button>
              <button onClick={() => setSelRank(null)} style={{ background: 'none', color: mut(0.6), border: 'none', padding: 6, fontFamily: 'inherit', fontSize: 12.5, cursor: 'pointer' }}>Cerrar</button>
            </div>
          </div>
        </div>
      )}

      {play.length > 0 && <LogroUnlock item={play[0]} remaining={play.length - 1} onNext={() => setPlay((q) => q.slice(1))} giftState={giftState} onClaimGift={onClaimGift} />}
    </div>
  )
}
