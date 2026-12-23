import { useEffect, useState } from 'react'
import { colors, mut } from '../../theme'
import { CAT_ORDER, CATS, RANGOS, RAYOS_REGLAS, TOTAL_LOGROS, setSkin, setUi, type LogroState, type Progreso } from '../../lib/logros'
import Zeus, { type ZeusRango } from '../zeus/Zeus'
import { useUiRango, useZeusRango } from '../zeus/useZeusRango'
import Badge, { metalName } from './Badge'
import LogroUnlock, { type Celebracion, type GiftProps } from './LogroUnlock'
import { CAMINO_EVENT } from '../fx/RankAscenso'
import RankIntro, { INTRO_MS } from '../fx/RankIntro'

const ROM = ['I', 'II', 'III', 'IV', 'V', 'VI']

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
export default function LogrosScreen({ prog, uid, canDemo, demo, onDemo, onClose, initialSel, initialCamino, giftState, onClaimGift, extra }: { prog: Progreso; uid: string; canDemo: boolean; demo: boolean; onDemo: (v: boolean) => void; onClose: () => void; initialSel?: string; initialCamino?: boolean; extra?: React.ReactNode } & GiftProps) {
  const [sel, setSel] = useState<LogroState | null>(() => (initialSel ? prog.logros.find((l) => l.id === initialSel) ?? null : null))
  const [claiming, setClaiming] = useState(false)
  const [selRank, setSelRank] = useState<(typeof RANGOS)[number] | null>(null)
  const [play, setPlay] = useState<Celebracion[]>([])
  const skin = useZeusRango(uid)
  const ui = useUiRango(uid)
  const ri = RANGOS.findIndex((r) => r.id === prog.rango.id)
  const [camino, setCamino] = useState(!!initialCamino)
  // Cuenta de pruebas: intro de entreno elegida para verla.
  const [intro, setIntro] = useState<ZeusRango | null>(null)
  useEffect(() => { if (!intro) return; const t = setTimeout(() => setIntro(null), INTRO_MS); return () => clearTimeout(t) }, [intro])
  const [filtro, setFiltro] = useState<string>('todos')
  // «Ver el camino al Olimpo» desde una animación de ascenso.
  useEffect(() => { const f = () => setCamino(true); window.addEventListener(CAMINO_EVENT, f); return () => window.removeEventListener(CAMINO_EVENT, f) }, [])
  const near = prog.logros.filter((l) => !l.done && !l.secret && l.target > 0 && l.value > 0).sort((a, b) => b.value / b.target - a.value / a.target).slice(0, 3)
  const rayosLogro = RAYOS_REGLAS.find((r) => r.title === 'Logro')?.pts ?? 50
  const nf = (v: number) => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')

  const showAll = () => {
    const q: Celebracion[] = []
    for (const cat of CAT_ORDER) {
      const l = prog.logros.filter((x) => x.cat === cat && x.done).slice(-1)[0] ?? prog.logros.find((x) => x.cat === cat)
      if (l) q.push({ kind: 'logro', logro: { ...l, done: true } })
    }
    q.push({ kind: 'rango', rango: prog.rango, xp: prog.xp }, { kind: 'resumen', n: prog.done, rango: prog.rango })
    setPlay(q)
  }

  return (
    <div className="om-scroll t-app" style={{ position: 'fixed', inset: 0, zIndex: 300, background: colors.bg, overflowY: 'auto', display: 'flex', justifyContent: 'center', alignItems: 'flex-start' }}>
      <div style={{ width: '100%', maxWidth: 480, padding: '0 18px calc(40px + env(safe-area-inset-bottom))' }}>
        <div style={{ position: 'sticky', top: 0, zIndex: 2, margin: '0 -18px', background: 'rgba(0,0,0,0.35)', backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: 'calc(14px + env(safe-area-inset-top)) 18px 12px' }}>
          <div className="t-h" style={{ fontSize: 20, fontWeight: 800 }}>Logros</div>
          <button onClick={onClose} aria-label="Cerrar" style={{ background: colors.surface2, border: '1px solid rgba(var(--line-rgb),0.1)', borderRadius: 999, width: 34, height: 34, color: mut(0.7), cursor: 'pointer', fontSize: 16 }}>✕</button>
        </div>

        <div className="nx-in" style={{ display: 'flex', flexDirection: 'column', gap: 16, paddingTop: 4 }}>
        {/* rango en tarjeta griega */}
        <section className="nx-rank" aria-label={`Tu rango: ${prog.rango.name}`}>
          <div className="z zeus-float"><Zeus rango={skin} expresion="motivado" size={78} /></div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="k">Rango {ROM[ri]} de VI</div>
            <div className="n t-h">{prog.rango.name}</div>
            <div className="nx-bar" role="progressbar" aria-valuenow={Math.round(prog.pct * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Progreso de rango"><i style={{ width: `${Math.min(100, prog.pct * 100)}%` }} /></div>
            <div className="m">{prog.next ? <>{nf(prog.xp)} / {nf(prog.next.xp)} ⚡ · <b>{nf(prog.next.xp - prog.xp)} para {prog.next.name}</b></> : <><b>{nf(prog.xp)} ⚡</b> · Rango máximo alcanzado</>}</div>
          </div>
        </section>

        {/* escalera I–VI */}
        <ol className="nx-steps" aria-label="Tu camino al Olimpo">
          {RANGOS.map((r, i) => (
            <li key={r.id} className={i < ri ? 'done' : i === ri ? 'cur' : ''} aria-label={`Rango ${ROM[i]}, ${r.name}, ${i < ri ? 'conseguido' : i === ri ? 'actual' : `desde ${nf(r.xp)} rayos`}`}>
              <span className="c">{ROM[i]}</span><span>{r.name}</span>
            </li>
          ))}
        </ol>

        {/* a punto de caer */}
        {near.length > 0 && (
          <section className="nx-card" aria-label="A punto de caer">
            <div className="nx-lbl" style={{ marginBottom: 10, color: 'var(--rk-soft)' }}>A punto de caer</div>
            <div className="nx-near">
              {near.map((l) => (
                <button key={l.id} className="r" onClick={() => setSel(l)} style={{ background: 'none', border: 0, padding: 0, color: 'inherit', font: 'inherit', textAlign: 'left', cursor: 'pointer' }}>
                  <div><span style={{ color: colors.text }}><b>{l.title}</b> <span>· {fmt(Math.min(l.value, l.target))}/{fmt(l.target)}</span></span><b className="nx-acc">+{rayosLogro} ⚡</b></div>
                  <div className="nx-bar" style={{ height: 5 }}><i style={{ width: `${Math.min(100, (l.value / l.target) * 100)}%` }} /></div>
                </button>
              ))}
            </div>
          </section>
        )}

        <button className="nx-row" onClick={() => setCamino(true)} style={{ borderRadius: 16, padding: '12px 14px', border: '1px solid var(--nx-line)', background: colors.surface1 }}>
          <span className="nx-tile" style={{ fontFamily: 'var(--nx-greek)', background: 'color-mix(in srgb,var(--rk) 16%,transparent)', color: 'var(--rk-soft)' }}>Λ</span>
          <span className="t"><b>El camino al Olimpo</b><span>{prog.next ? `Siguiente: ${prog.next.name}, a ${nf(prog.next.xp - prog.xp)} rayos` : 'Los 6 rangos, qué cambia en cada uno y cuántos rayos piden'}</span></span>
          <span className="nx-chev">›</span>
        </button>

        {/* cómo se ganan rayos */}
        <details className="nx-det">
          <summary><span>⚡ ¿Cómo se ganan rayos?</span><span className="nx-chev">›</span></summary>
          <div className="ch">
            {RAYOS_REGLAS.map((r) => <span key={r.title} title={r.desc}><b style={{ color: 'var(--rk-soft)', marginRight: 4 }}>+{r.pts}</b>{r.title.toLowerCase()}</span>)}
          </div>
          <p className="nx-sub" style={{ margin: '10px 0 0', fontSize: 12 }}>Los rayos nunca se pierden.</p>
        </details>

        {/* personalizar: Zeus e interfaz, por separado, entre los rangos desbloqueados */}
        <details className="nx-det">
          <summary><span>🎨 Tu Olimpo, a tu manera</span><span className="nx-chev">›</span></summary>
          <div style={{ marginTop: 10 }}>
          <div style={{ fontSize: 12, color: mut(0.6), lineHeight: 1.5 }}>Elige qué Zeus te acompaña y cómo se ve tu app. Puedes combinarlos como quieras entre los rangos que ya tienes.</div>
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
        </details>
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
            {/* elegir qué animación ver */}
            {([
              ['Inicio de entreno', RANGOS.map((r) => ({ k: r.id, t: r.name, go: () => setIntro(r.id) }))],
              ['Ascenso de rango', RANGOS.slice(1).map((r) => ({ k: r.id, t: r.name, go: () => setPlay([{ kind: 'rango', rango: r, xp: prog.xp }]) }))],
              ['Logro desbloqueado', CAT_ORDER.map((cat) => ({ k: cat, t: CATS[cat].label, go: () => { const l = prog.logros.filter((x) => x.cat === cat && x.done).slice(-1)[0] ?? prog.logros.find((x) => x.cat === cat); if (l) setPlay([{ kind: 'logro', logro: { ...l, done: true } }]) } }))],
            ] as [string, { k: string; t: string; go: () => void }[]][]).map(([title, opts]) => (
              <div key={title} style={{ marginTop: 12 }}>
                <div style={{ fontSize: 10, letterSpacing: 1.3, fontWeight: 800, color: 'var(--gold)', marginBottom: 6 }}>{title.toUpperCase()}</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {opts.map((o) => <button key={o.k} className="nx-chip" onClick={o.go} style={{ height: 32 }}>▶ {o.t}</button>)}
                </div>
              </div>
            ))}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
              <button className="nx-chip" onClick={() => setPlay([{ kind: 'resumen', n: prog.done, rango: prog.rango }])} style={{ height: 32 }}>▶ Resumen de logros</button>
            </div>
            <button onClick={showAll} style={{ width: '100%', marginTop: 12, background: 'var(--gold)', color: '#1a1205', border: 'none', borderRadius: 11, padding: 11, fontFamily: 'inherit', fontSize: 13, fontWeight: 800, cursor: 'pointer' }}>▶ Ver todas seguidas</button>
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 22, marginTop: 18 }}>
          <div className="nx-chips" role="group" aria-label="Filtrar por categoría" style={{ margin: '0 -18px', padding: '0 18px 2px' }}>
            <button className="nx-chip" aria-pressed={filtro === 'todos'} onClick={() => setFiltro('todos')}>Todos</button>
            {CAT_ORDER.map((cat) => <button key={cat} className="nx-chip" aria-pressed={filtro === cat} onClick={() => setFiltro(cat)}>{CATS[cat].label}</button>)}
          </div>
          {CAT_ORDER.filter((cat) => filtro === 'todos' || filtro === cat).map((cat) => {
            const list = prog.logros.filter((l) => l.cat === cat)
            const c = CATS[cat]
            return (
              <section key={cat} className="nx-cat" style={{ ['--c' as string]: c.color }}>
                <h3><i aria-hidden="true" />{c.label}<small>{list.filter((l) => l.done).length}/{list.length}</small></h3>
                <ul className="nx-meds">
                  {list.map((l, i) => {
                    const hidden = l.secret && !l.done
                    return (
                      <li key={l.id}>
                        <button className={`nx-med${l.done ? '' : ' lock'}`} style={{ ['--i' as string]: i }} onClick={() => setSel(l)} aria-label={`${hidden ? 'Logro secreto' : l.title}: ${l.done ? 'conseguido' : 'bloqueado'}`}>
                          <span className="lk" style={{ position: 'relative' }}>
                            <Badge l={l} size={58} locked={!l.done} />
                            {l.gift && l.done && giftState?.(l.gift) === 'available' && <span style={{ position: 'absolute', top: -4, right: -6, background: colors.accent, color: '#fff', fontSize: 9, fontWeight: 800, borderRadius: 999, padding: '2px 6px', boxShadow: '0 0 0 3px var(--bg)', animation: 'pr-pulse 1.6s ease-in-out infinite' }}>🎁</span>}
                          </span>
                          <b>{hidden ? '???' : l.title}</b>
                          {!l.done && !hidden && l.target > 1 && l.value > 0 && <span className="pb"><i style={{ width: `${Math.min(100, (l.value / l.target) * 100)}%` }} /></span>}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </section>
            )
          })}
        </div>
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
              <button onClick={() => { const r = selRank; setSelRank(null); setPlay([{ kind: 'rango', rango: r, xp: prog.xp }]) }} style={{ background: colors.surface2, color: colors.text, border: '1px solid rgba(var(--line-rgb),0.12)', borderRadius: 12, padding: 11, fontFamily: 'inherit', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>▶ Ver animación de rango</button>
              <button onClick={() => setSelRank(null)} style={{ background: 'none', color: mut(0.6), border: 'none', padding: 6, fontFamily: 'inherit', fontSize: 12.5, cursor: 'pointer' }}>Cerrar</button>
            </div>
          </div>
        </div>
      )}

      {intro && <RankIntro key={intro} rango={intro} day="Entreno de prueba" meta="Vista previa · cuenta de pruebas" onSkip={() => setIntro(null)} />}
      {camino && <CaminoOlimpo prog={prog} onClose={() => setCamino(false)} />}
      {play.length > 0 && <LogroUnlock item={play[0]} remaining={play.length - 1} onNext={() => setPlay((q) => q.slice(1))} giftState={giftState} onClaimGift={onClaimGift} />}
    </div>
  )
}

// ---------- El camino al Olimpo ----------
const CAMINO: Record<ZeusRango, { c: string; t: string }> = {
  mortal: { c: '#E5E5E5', t: 'Empiezas aquí' },
  espartano: { c: '#E8B04A', t: 'Meandro griego y escudo dorado' },
  heroe: { c: '#FF5A4F', t: 'Telón rojo y rayos de héroe' },
  semidios: { c: '#8ED0FF', t: 'Vórtice de tormenta y mar embravecido' },
  titan: { c: '#FF9A4D', t: 'Volcán, coladas y lago de magma' },
  olimpico: { c: '#FFD45C', t: 'Palacio sobre las nubes y sol' },
}
function CaminoOlimpo({ prog, onClose }: { prog: Progreso; onClose: () => void }) {
  const ri = RANGOS.findIndex((r) => r.id === prog.rango.id)
  const nf = (v: number) => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return (
    <div className="om-scroll t-app" role="dialog" aria-label="El camino al Olimpo" style={{ position: 'fixed', inset: 0, zIndex: 305, background: colors.bg, overflowY: 'auto', display: 'flex', justifyContent: 'center', alignItems: 'flex-start' }}>
      <div style={{ width: '100%', maxWidth: 480, padding: 'calc(16px + env(safe-area-inset-top)) 20px calc(36px + env(safe-area-inset-bottom))' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <button onClick={onClose} className="nx-acc" style={{ background: 'none', border: 0, padding: '6px 0', fontFamily: 'inherit', fontSize: 12, fontWeight: 800, letterSpacing: '.14em', cursor: 'pointer' }}>‹ MIS LOGROS</button>
          <b className="nx-sub">{nf(prog.xp)} ⚡</b>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 14, marginTop: 6 }}>
          <h1 className="t-h" style={{ margin: '6px 0 0', font: '800 36px/1.05 var(--nx-greek)', textShadow: '0 0 30px var(--rk-glow)' }}>El camino<br />al Olimpo</h1>
          <p className="nx-sub" style={{ margin: 0, fontSize: 13.5, lineHeight: 1.5, maxWidth: 300 }}>Cada rango cambia tu Zeus y toda la app. Gana rayos entrenando, pesándote y cumpliendo tu plan.</p>
          <div className="nx-lad" style={{ width: '100%' }}>
            {RANGOS.map((r, i) => (
              <div key={r.id} className={`r${i < ri ? ' done' : i === ri ? ' cur' : ''}`} style={{ ['--c' as string]: CAMINO[r.id].c, ['--i' as string]: i }}>
                <span className="z"><Zeus rango={r.id} expresion={i <= ri ? 'feliz' : 'serio'} size={50} /></span>
                <span className="t"><b>{ROM[i]} · {r.name}</b><span>{CAMINO[r.id].t}</span></span>
                <span className="st">
                  {i < ri ? '✓ Conseguido' : i === ri ? 'Tu rango' : `Faltan ${nf(r.xp - prog.xp)} ⚡`}<br />
                  <span style={{ fontWeight: 600, color: 'rgba(245,245,245,.5)' }}>{nf(r.xp)} ⚡</span>
                </span>
              </div>
            ))}
          </div>
          <p className="nx-sub" style={{ margin: '4px 0 0', fontSize: 12 }}>Los rayos nunca se pierden.</p>
        </div>
      </div>
    </div>
  )
}
