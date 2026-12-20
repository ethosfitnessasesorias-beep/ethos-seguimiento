// Tarjeta para compartir (formato historia 1080×1920): ascenso de rango con Zeus.
// Se dibuja en un <canvas> y se comparte como imagen (WhatsApp, Instagram…);
// si el móvil no permite compartir archivos, se descarga.
import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import Zeus, { type ZeusRango } from '../components/zeus/Zeus'

export const RANK_CARD: Record<ZeusRango, { accent: string; roman: string; unlock: string }> = {
  mortal: { accent: '#A8A49E', roman: 'I', unlock: 'Tu punto de partida.' },
  espartano: { accent: '#D9A24E', roman: 'II', unlock: 'Casco y lanza espartanos.' },
  heroe: { accent: '#FF5A4F', roman: 'III', unlock: 'Capa roja y rayos.' },
  semidios: { accent: '#FF2B2B', roman: 'IV', unlock: 'Rayos y musculatura de mármol.' },
  titan: { accent: '#E8B04A', roman: 'V', unlock: 'Armadura de obsidiana y oro.' },
  olimpico: { accent: '#FFD45C', roman: 'VI', unlock: 'Corona de rayos y aura divina.' },
}

/** El dibujo de Zeus como imagen (se pinta el componente fuera de pantalla y se copia su SVG). */
async function zeusImage(rango: ZeusRango, size: number): Promise<HTMLImageElement> {
  const host = document.createElement('div')
  host.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;pointer-events:none'
  document.body.appendChild(host)
  const root = createRoot(host)
  flushSync(() => root.render(createElement(Zeus, { rango, expresion: 'feliz', pose: 'victoria', brillo: rango === 'olimpico', size })))
  const svg = host.querySelector('svg')
  let markup = svg ? svg.outerHTML : ''
  root.unmount(); host.remove()
  if (!markup.includes('xmlns=')) markup = markup.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"')
  const img = new Image()
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(markup)
  await img.decode()
  return img
}
async function logoImage(): Promise<HTMLImageElement | null> {
  try { const img = new Image(); img.src = '/assets/ethos-logo.png'; await img.decode(); return img } catch { return null }
}
function fitText(ctx: CanvasRenderingContext2D, text: string, max: number, size: number, weight: number, family: string): number {
  let s = size
  do { ctx.font = `${weight} ${s}px ${family}`; s -= 4 } while (ctx.measureText(text).width > max && s > 24)
  return s + 4
}

export async function rankCard(opts: { rango: ZeusRango; rangoName: string; name?: string | null; xp?: number | null }): Promise<Blob> {
  const W = 1080, H = 1920
  const st = RANK_CARD[opts.rango]
  const c = document.createElement('canvas'); c.width = W; c.height = H
  const ctx = c.getContext('2d')!
  const F = "'Montserrat', system-ui, sans-serif"
  try { await Promise.all([document.fonts.load(`900 120px Montserrat`), document.fonts.load(`700 40px Montserrat`)]) } catch { /* sin fuente: se usa la del sistema */ }

  // Fondo: negro con resplandor del color del rango y rayos.
  ctx.fillStyle = '#060606'; ctx.fillRect(0, 0, W, H)
  const g = ctx.createRadialGradient(W / 2, 860, 40, W / 2, 860, 900)
  g.addColorStop(0, st.accent + '66'); g.addColorStop(0.45, st.accent + '1f'); g.addColorStop(1, '#06060600')
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H)
  ctx.save(); ctx.translate(W / 2, 860)
  for (let i = 0; i < 36; i++) { ctx.rotate((Math.PI * 2) / 36); ctx.fillStyle = i % 2 ? st.accent + '14' : st.accent + '08'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-60, -1300); ctx.lineTo(60, -1300); ctx.closePath(); ctx.fill() }
  ctx.restore()

  // Cabecera: logo y «¡HE ASCENDIDO!».
  const logo = await logoImage()
  if (logo) { const lh = 92, lw = (logo.width / logo.height) * lh; ctx.drawImage(logo, W / 2 - lw / 2, 110, lw, lh) }
  ctx.textAlign = 'center'; ctx.fillStyle = '#F5F5F5'
  ctx.font = `700 34px ${F}`; ctx.fillText('E T H O S   G Y M', W / 2, 250)
  ctx.fillStyle = st.accent; ctx.font = `800 46px ${F}`; ctx.fillText('¡HE ASCENDIDO!', W / 2, 360)

  // Zeus del nuevo rango.
  try { const z = await zeusImage(opts.rango, 620); const zh = 760, zw = (z.width / z.height) * zh; ctx.drawImage(z, W / 2 - zw / 2, 430, zw, zh) } catch { /* sin Zeus, la tarjeta sigue valiendo */ }

  // Rango.
  ctx.fillStyle = '#B4B0AA'; ctx.font = `700 36px ${F}`; ctx.fillText(`RANGO ${st.roman} DE VI`, W / 2, 1300)
  const name = opts.rangoName.toUpperCase()
  const fs = fitText(ctx, name, W - 140, 150, 900, F)
  ctx.font = `900 ${fs}px ${F}`; ctx.shadowColor = st.accent; ctx.shadowBlur = 40; ctx.fillStyle = st.accent
  ctx.fillText(name, W / 2, 1300 + fs + 10); ctx.shadowBlur = 0
  ctx.fillStyle = '#D6D1C8'; ctx.font = `600 38px ${F}`; ctx.fillText(st.unlock, W / 2, 1300 + fs + 90)

  // Quién y cuántos rayos.
  const who = (opts.name ?? '').trim().split(/\s+/)[0]
  if (who || opts.xp != null) {
    const line = [who, opts.xp != null ? `${Math.round(opts.xp).toLocaleString('es-ES')} rayos ⚡` : ''].filter(Boolean).join(' · ')
    ctx.fillStyle = '#F5F5F5'; ctx.font = `800 44px ${F}`; ctx.fillText(line, W / 2, 1640)
  }
  ctx.fillStyle = '#8E8A84'; ctx.font = `600 30px ${F}`; ctx.fillText('Entrenando con ETHOS · cada rayo se gana cumpliendo', W / 2, 1760)

  return await new Promise<Blob>((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error('No se pudo crear la imagen.'))), 'image/png'))
}

/** Comparte la imagen (menú del móvil) o, si no se puede, la descarga. Devuelve cómo acabó. */
export async function shareImage(blob: Blob, filename: string, text: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([blob], filename, { type: blob.type })
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
  if (nav.share && nav.canShare?.({ files: [file] })) {
    try { await nav.share({ files: [file], text }); return 'shared' } catch (e) { if ((e as Error)?.name === 'AbortError') return 'cancelled' }
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a'); a.href = url; a.download = filename
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
  return 'downloaded'
}
