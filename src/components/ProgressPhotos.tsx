import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { colors, mut } from '../theme'
import {
  addPhoto,
  createPhotoFolder,
  deletePhoto,
  deletePhotoFolder,
  listPhotoFolders,
  listPhotos,
  listWeights,
  movePhoto,
  type PhotoFolder,
  type PhotoWithUrl,
} from '../lib/db'
import { addDocument } from '../lib/documents'
import { sendNow } from '../lib/messages'
import { shortDate } from '../lib/metrics'
import { buildComparisonBlob, downloadBlob } from '../lib/photoCompare'

export interface ComparePhoto {
  url: string | null
  date: string
  weight: number | null
}
export type ComparePair = { before: ComparePhoto; after: ComparePhoto }

interface Props {
  clientId: string
  canUpload?: boolean
  columns?: number
  selectable?: boolean
  onCompareChange?: (pair: ComparePair | null) => void
  /** El entrenador puede enviar la comparativa al cliente. */
  allowSendToClient?: boolean
  /** Al cambiar (incrementar), abre el selector de archivo automáticamente. */
  autoPick?: number
}

export default function ProgressPhotos({ clientId, canUpload = false, columns = 4, selectable = false, onCompareChange, allowSendToClient = false, autoPick = 0 }: Props) {
  const [photos, setPhotos] = useState<PhotoWithUrl[]>([])
  const [folders, setFolders] = useState<PhotoFolder[]>([])
  const [weights, setWeights] = useState<{ log_date: string; weight: number }[]>([])
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [selected, setSelected] = useState<string[]>([])
  const [targetFolder, setTargetFolder] = useState<string>('') // '' = carpeta automática del mes
  const [targetDate, setTargetDate] = useState<string>('')
  const [showDate, setShowDate] = useState(false)
  const [menu, setMenu] = useState<PhotoWithUrl | null>(null)
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [showCompare, setShowCompare] = useState(false)
  const [folderSort, setFolderSort] = useState<'name' | 'date'>('date')
  const [folderFilter, setFolderFilter] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  const reload = useCallback(async () => {
    try {
      setErr(null)
      const [ph, fo, w] = await Promise.all([
        listPhotos(clientId),
        listPhotoFolders(clientId),
        selectable || allowSendToClient ? listWeights(clientId) : Promise.resolve([]),
      ])
      setPhotos(ph)
      setFolders(fo)
      setWeights(w.map((x) => ({ log_date: x.log_date, weight: Number(x.weight) })))
      // Plegadas todas menos la más reciente con fotos, para ver lo último de un vistazo.
      const latest = [...ph].sort((a, b) => (a.log_date < b.log_date ? 1 : -1))[0]
      setCollapsed(new Set(fo.map((f) => f.id).filter((id) => id !== latest?.folder_id)))
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudieron cargar las fotos.')
    } finally {
      setLoading(false)
    }
  }, [clientId, selectable, allowSendToClient])

  useEffect(() => {
    reload()
  }, [reload])

  // Abre el selector de archivo cuando llega la señal (desde un evento de agenda).
  useEffect(() => {
    if (autoPick > 0 && canUpload) inputRef.current?.click()
  }, [autoPick, canUpload])

  const weightAt = useCallback(
    (date: string): number | null => {
      if (weights.length === 0) return null
      let best = weights[0]
      let bestDiff = Infinity
      for (const w of weights) {
        const diff = Math.abs(new Date(w.log_date).getTime() - new Date(date).getTime())
        if (diff < bestDiff) {
          bestDiff = diff
          best = w
        }
      }
      return best.weight
    },
    [weights],
  )

  const selA = photos.find((p) => p.id === selected[0])
  const selB = photos.find((p) => p.id === selected[1])

  useEffect(() => {
    if (!onCompareChange) return
    if (selA && selB) {
      onCompareChange({
        before: { url: selA.url, date: selA.log_date, weight: weightAt(selA.log_date) },
        after: { url: selB.url, date: selB.log_date, weight: weightAt(selB.log_date) },
      })
    } else onCompareChange(null)
  }, [selA, selB, onCompareChange, weightAt])

  const toggleSelect = (id: string) => {
    setSelected((cur) => {
      if (cur.includes(id)) return cur.filter((x) => x !== id)
      if (cur.length < 2) return [...cur, id]
      return [cur[1], id]
    })
  }

  // Carpeta del mes de la foto ("Diciembre 2026"); se crea si no existe.
  const monthFolder = async (iso: string): Promise<string | null> => {
    const [y, m] = iso.split('-').map(Number)
    const name = `${MONTHS[m - 1]} ${y}`
    const found = folders.find((f) => f.name.trim().toLowerCase() === name.toLowerCase())
    if (found) return found.id
    try { return await createPhotoFolder(clientId, name) } catch { return null }
  }

  const onFiles = async (files?: FileList | null) => {
    if (!files || files.length === 0) return
    setUploading(true)
    setErr(null)
    try {
      const date = targetDate || new Date().toISOString().slice(0, 10)
      const folderId = targetFolder || (await monthFolder(date))
      for (const file of Array.from(files)) {
        await addPhoto(clientId, file, folderId, date)
      }
      if (folderId) setCollapsed((c) => { const n = new Set(c); n.delete(folderId); return n })
      setTargetFolder('')
      await reload()
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudieron subir las fotos.')
    } finally {
      setUploading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  const remove = async (p: PhotoWithUrl) => {
    if (!confirm('¿Eliminar esta foto?')) return
    try {
      await deletePhoto(p)
      setSelected((cur) => cur.filter((x) => x !== p.id))
      await reload()
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo eliminar.')
    }
  }

  const newFolder = async (): Promise<string | null> => {
    const name = prompt('Nombre de la nueva carpeta (ej: "Definición", "Antes del verano"):')
    if (!name?.trim()) return null
    try {
      const id = await createPhotoFolder(clientId, name.trim())
      await reload()
      return id
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo crear la carpeta.')
      return null
    }
  }
  const uploadTo = (folderId: string) => { setTargetFolder(folderId); inputRef.current?.click() }
  const removeFolder = async (f: PhotoFolder) => {
    if (!confirm(`¿Eliminar la carpeta «${f.name}»? Las fotos NO se borran, quedan sin carpeta.`)) return
    await deletePhotoFolder(f.id)
    await reload()
  }
  const toggleFolder = (id: string) =>
    setCollapsed((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  const q = folderFilter.trim().toLowerCase()
  const sortedFolders = [...folders].sort((a, b) =>
    folderSort === 'date' ? (a.created_at < b.created_at ? 1 : -1) : a.name.localeCompare(b.name),
  )
  const shownFolders = q ? sortedFolders.filter((f) => f.name.toLowerCase().includes(q)) : sortedFolders
  const groups: { folder: PhotoFolder | null; photos: PhotoWithUrl[] }[] = [
    // Con filtro de texto se ocultan las fotos "sin carpeta".
    ...(q ? [] : [{ folder: null as PhotoFolder | null, photos: photos.filter((p) => !p.folder_id) }]),
    ...shownFolders.map((f) => ({ folder: f as PhotoFolder | null, photos: photos.filter((p) => p.folder_id === f.id) })),
  ]

  return (
    <div>
      {err && (
        <div style={{ fontSize: 12, color: '#f5a99f', background: 'rgba(var(--accent-rgb),0.12)', border: '1px solid rgba(var(--accent-rgb),0.3)', borderRadius: 10, padding: '10px 12px', marginBottom: 12 }}>{err}</div>
      )}

      {/* subir: un botón. Van solas a la carpeta del mes. */}
      {canUpload && (
        <div style={{ marginBottom: 14 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={() => { setTargetFolder(''); inputRef.current?.click() }} disabled={uploading} style={{ flex: 1, background: colors.accent, color: '#fff', border: 'none', borderRadius: 12, padding: '13px 14px', fontFamily: 'inherit', fontSize: 14, fontWeight: 800, cursor: 'pointer', opacity: uploading ? 0.6 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 8a2 2 0 0 1 2-2h2l2-2h6l2 2h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><circle cx="12" cy="13" r="4" /></svg>
              {uploading ? 'Subiendo…' : 'Subir fotos'}
            </button>
            <button onClick={() => setShowDate((v) => !v)} title="Elegir otra fecha" style={{ background: colors.surface2, color: targetDate ? colors.text : mut(0.7), border: '1px solid rgba(var(--line-rgb),0.12)', borderRadius: 12, padding: '0 14px', fontFamily: 'inherit', fontSize: 16, cursor: 'pointer' }}>📅</button>
          </div>
          {showDate && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
              <span style={{ fontSize: 12, color: mut(0.55) }}>Fecha de las fotos:</span>
              <input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} style={{ ...selStyle, flex: 1 }} />
            </div>
          )}
          <div style={{ fontSize: 11, color: mut(0.4), marginTop: 7 }}>
            Se guardan solas en la carpeta del mes{targetDate ? ` (fecha ${shortDate(targetDate)})` : ''}. Puedes subir varias a la vez.
          </div>
          <input ref={inputRef} type="file" accept="image/*" multiple style={{ display: 'none' }} onChange={(e) => onFiles(e.target.files)} />
        </div>
      )}

      {folders.length > 8 && (
        <div style={{ display: 'flex', gap: 8, marginBottom: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <input value={folderFilter} onChange={(e) => setFolderFilter(e.target.value)} placeholder="🔍 Buscar carpeta…" style={{ ...selStyle, flex: 1, minWidth: 140 }} />
          <div style={{ display: 'flex', gap: 4, background: colors.surface2, borderRadius: 999, padding: 3 }}>
            {([['date', 'Fecha'], ['name', 'Nombre']] as ['date' | 'name', string][]).map(([k, l]) => (
              <button key={k} onClick={() => setFolderSort(k)} style={{ background: folderSort === k ? colors.accent : 'transparent', color: folderSort === k ? '#fff' : mut(0.6), border: 'none', borderRadius: 999, padding: '6px 12px', fontFamily: 'inherit', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}>{l}</button>
            ))}
          </div>
        </div>
      )}

      {selectable && photos.length >= 2 && (
        <div style={{ fontSize: 11.5, color: mut(0.45), marginBottom: 10 }}>
          Toca 2 fotos (1ª = antes, 2ª = después) y pulsa «Ver comparativa».
        </div>
      )}

      {loading ? (
        <div style={{ fontSize: 12.5, color: mut(0.4), padding: '10px 0' }}>Cargando fotos…</div>
      ) : photos.length === 0 && folders.length === 0 ? (
        <div style={{ fontSize: 12.5, color: mut(0.4), padding: canUpload ? '6px 0 12px' : '20px 0' }}>
          {canUpload ? 'Aún no hay fotos.' : 'El cliente todavía no ha subido fotos.'}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {groups.map((g) => {
            if (!g.folder && g.photos.length === 0) return null
            const id = g.folder?.id ?? 'root'
            const isCollapsed = g.folder ? collapsed.has(g.folder.id) : false
            return (
              <div key={id}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                  <button onClick={() => g.folder && toggleFolder(g.folder.id)} style={{ display: 'flex', alignItems: 'center', gap: 7, background: 'none', border: 'none', cursor: g.folder ? 'pointer' : 'default', fontFamily: 'inherit', padding: 0, color: colors.text }}>
                    {g.folder && <span style={{ fontSize: 11, color: mut(0.4) }}>{isCollapsed ? '▸' : '▾'}</span>}
                    <span style={{ fontSize: 13, fontWeight: 700 }}>{g.folder ? `📁 ${g.folder.name}` : 'Sin carpeta'}</span>
                    <span style={{ fontSize: 11, color: mut(0.4) }}>{g.photos.length}</span>
                  </button>
                  {canUpload && g.folder && (
                    <span style={{ marginLeft: 'auto', display: 'flex', gap: 4 }}>
                      <button onClick={() => uploadTo(g.folder!.id)} style={{ background: colors.surface2, border: '1px solid rgba(var(--line-rgb),0.1)', color: mut(0.75), cursor: 'pointer', fontSize: 11, fontWeight: 700, fontFamily: 'inherit', borderRadius: 999, padding: '4px 10px' }}>+ Añadir aquí</button>
                      <button onClick={() => removeFolder(g.folder!)} title="Eliminar carpeta" style={{ background: 'none', border: 'none', color: mut(0.35), cursor: 'pointer', fontSize: 13, fontFamily: 'inherit', padding: '2px 6px' }}>🗑</button>
                    </span>
                  )}
                </div>
                {!isCollapsed && (
                  g.photos.length === 0 ? (
                    <div style={{ fontSize: 11.5, color: mut(0.35), padding: '0 0 6px 4px' }}>Carpeta vacía. Pulsa «+ Añadir aquí» o mueve fotos desde el menú ⋯ de cada foto.</div>
                  ) : (
                    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${columns},1fr)`, gap: 7 }}>
                      {g.photos.map((p) => {
                        const pos = selected.indexOf(p.id)
                        const isSel = pos >= 0
                        return (
                          <div
                            key={p.id}
                            onClick={selectable ? () => toggleSelect(p.id) : undefined}
                            style={{ position: 'relative', aspectRatio: '3 / 4', borderRadius: 9, overflow: 'hidden', background: '#161616', border: isSel ? `2px solid ${colors.accent}` : '1px solid rgba(var(--line-rgb),0.06)', cursor: selectable ? 'pointer' : 'default' }}
                          >
                            {p.url ? (
                              <img src={p.thumbUrl ?? p.url} alt={p.log_date} loading="lazy" decoding="async" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                            ) : (
                              <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 9, color: mut(0.3) }}>Foto</div>
                            )}
                            {isSel && (
                              <span style={{ position: 'absolute', top: 4, left: 4, background: colors.accent, color: '#fff', fontSize: 8.5, fontWeight: 700, padding: '2px 5px', borderRadius: 999 }}>{pos === 0 ? 'ANTES' : 'DESPUÉS'}</span>
                            )}
                            <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: '12px 6px 4px', background: 'linear-gradient(transparent,rgba(0,0,0,0.8))', fontSize: 9.5, fontWeight: 600, pointerEvents: 'none' }}>{shortDate(p.log_date)}</div>
                            {canUpload && (
                              <button onClick={(e) => { e.stopPropagation(); setMenu(p) }} title="Opciones" aria-label="Opciones de la foto" style={{ position: 'absolute', top: 4, right: 4, width: 26, height: 26, borderRadius: '50%', background: 'rgba(0,0,0,0.6)', border: '1px solid rgba(var(--line-rgb),0.2)', color: '#fff', cursor: 'pointer', fontSize: 14, lineHeight: 1, padding: 0, fontWeight: 800 }}>⋯</button>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* menú de una foto: mover a carpeta o eliminar */}
      {menu && createPortal(
        <div onClick={() => setMenu(null)} style={{ position: 'fixed', inset: 0, zIndex: 420, background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 18 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: 360, background: colors.surface1, border: '1px solid rgba(var(--line-rgb),0.1)', borderRadius: 20, padding: 16, animation: 'modal-pop .22s ease-out' }}>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
              <div style={{ width: 64, height: 84, borderRadius: 10, overflow: 'hidden', background: '#161616', flex: 'none' }}>{menu.url && <img src={menu.thumbUrl ?? menu.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}</div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 15, fontWeight: 800 }}>Foto del {shortDate(menu.log_date)}</div>
                <div style={{ fontSize: 12, color: mut(0.5), marginTop: 2 }}>{folders.find((f) => f.id === menu.folder_id)?.name ?? 'Sin carpeta'}</div>
              </div>
              <button onClick={() => setMenu(null)} style={{ background: colors.surface2, border: 'none', borderRadius: 999, width: 30, height: 30, color: mut(0.6), cursor: 'pointer', fontSize: 14, alignSelf: 'flex-start' }}>✕</button>
            </div>
            <div style={{ fontSize: 10.5, letterSpacing: 1.3, fontWeight: 700, color: mut(0.45), margin: '16px 2px 8px' }}>MOVER A</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {[{ id: '', name: 'Sin carpeta' }, ...folders].map((f) => {
                const cur = (menu.folder_id ?? '') === f.id
                return (
                  <button key={f.id || 'none'} disabled={cur} onClick={async () => { await movePhoto(menu.id, f.id || null).catch(() => {}); setMenu(null); await reload() }} style={{ background: cur ? colors.accent : colors.surface2, color: cur ? '#fff' : colors.text, border: '1px solid rgba(var(--line-rgb),0.1)', borderRadius: 999, padding: '7px 12px', fontFamily: 'inherit', fontSize: 12.5, fontWeight: 600, cursor: cur ? 'default' : 'pointer' }}>{f.id ? `📁 ${f.name}` : f.name}</button>
                )
              })}
              <button onClick={async () => { const id = await newFolder(); if (id) { await movePhoto(menu.id, id).catch(() => {}); setMenu(null); await reload() } }} style={{ background: 'none', color: mut(0.7), border: '1px dashed rgba(var(--line-rgb),0.25)', borderRadius: 999, padding: '7px 12px', fontFamily: 'inherit', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>+ Nueva carpeta</button>
            </div>
            <button onClick={async () => { const p = menu; setMenu(null); await remove(p) }} style={{ width: '100%', marginTop: 16, background: 'rgba(var(--accent-rgb),0.12)', color: '#f5a99f', border: '1px solid rgba(var(--accent-rgb),0.35)', borderRadius: 12, padding: 12, fontFamily: 'inherit', fontSize: 13.5, fontWeight: 700, cursor: 'pointer' }}>Eliminar foto</button>
          </div>
        </div>,
        document.body,
      )}

      {/* barra flotante de comparación */}
      {selectable && selA && selB && (
        <button onClick={() => setShowCompare(true)} style={{ position: 'sticky', bottom: 8, marginTop: 12, width: '100%', background: colors.accent, color: '#fff', border: 'none', borderRadius: 12, padding: 13, fontFamily: 'inherit', fontSize: 14, fontWeight: 700, cursor: 'pointer', boxShadow: '0 8px 24px rgba(var(--accent-rgb),0.35)' }}>
          Ver comparativa
        </button>
      )}

      {showCompare && selA && selB && createPortal(
        <CompareModal
          clientId={clientId}
          allowSendToClient={allowSendToClient}
          before={{ url: selA.url, date: selA.log_date, weight: weightAt(selA.log_date) }}
          after={{ url: selB.url, date: selB.log_date, weight: weightAt(selB.log_date) }}
          onClose={() => setShowCompare(false)}
        />,
        document.body,
      )}
    </div>
  )
}

const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']

const selStyle: React.CSSProperties = {
  background: colors.surface2,
  color: colors.text,
  border: '1px solid rgba(var(--line-rgb),0.12)',
  borderRadius: 10,
  padding: '9px 10px',
  fontFamily: 'inherit',
  fontSize: 12.5,
  outline: 'none',
}

// ---------- Comparativa a pantalla completa ----------
function CompareModal({ clientId, before, after, allowSendToClient, onClose }: { clientId: string; before: ComparePhoto; after: ComparePhoto; allowSendToClient: boolean; onClose: () => void }) {
  const [busy, setBusy] = useState<null | 'download' | 'send'>(null)
  const [msg, setMsg] = useState<string | null>(null)

  const diff = before.weight != null && after.weight != null ? +(after.weight - before.weight).toFixed(1) : null

  const download = async () => {
    setBusy('download')
    setMsg(null)
    try {
      const blob = await buildComparisonBlob(before, after)
      downloadBlob(blob, 'comparativa-ethos.png')
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'No se pudo generar la imagen.')
    } finally {
      setBusy(null)
    }
  }

  const send = async () => {
    setBusy('send')
    setMsg(null)
    try {
      const blob = await buildComparisonBlob(before, after)
      const file = new File([blob], 'comparativa.png', { type: 'image/png' })
      await addDocument(clientId, file, `Comparativa de progreso`, 'Guía')
      await sendNow(clientId, '📸 Tu entrenador te ha enviado una comparativa de tu progreso. La tienes en Documentos.').catch(() => {})
      setMsg('¡Enviada al cliente! La verá en Documentos.')
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'No se pudo enviar.')
    } finally {
      setBusy(null)
    }
  }

  const pane = (label: string, p: ComparePhoto) => (
    <div style={{ flex: 1, minWidth: 0, textAlign: 'center' }}>
      <div style={{ fontSize: 11, letterSpacing: 1, color: mut(0.5), fontWeight: 700, marginBottom: 7 }}>{label.toUpperCase()}</div>
      <div style={{ borderRadius: 12, overflow: 'hidden', background: '#111', border: '1px solid rgba(var(--line-rgb),0.1)' }}>
        {p.url ? <img src={p.url} alt="" style={{ width: '100%', maxHeight: '62vh', objectFit: 'contain', display: 'block' }} /> : <div style={{ padding: 40, color: mut(0.3) }}>—</div>}
      </div>
      <div style={{ fontSize: 13, fontWeight: 700, marginTop: 8 }}>{shortDate(p.date)}</div>
      {p.weight != null && <div style={{ fontSize: 12, color: mut(0.6) }}>{p.weight} kg</div>}
    </div>
  )

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 300, background: 'rgba(0,0,0,0.82)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 'calc(16px + env(safe-area-inset-top)) 16px calc(16px + env(safe-area-inset-bottom))', overflowY: 'auto' }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: 820 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <div style={{ fontSize: 18, fontWeight: 800 }}>Comparativa de progreso</div>
          <button onClick={onClose} style={{ background: colors.surface2, border: '1px solid rgba(var(--line-rgb),0.15)', borderRadius: 999, width: 36, height: 36, color: mut(0.7), cursor: 'pointer', fontSize: 16 }}>✕</button>
        </div>
        <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
          {pane('Antes', before)}
          {pane('Después', after)}
        </div>
        {diff != null && (
          <div style={{ textAlign: 'center', fontSize: 15, marginTop: 14 }}>
            Diferencia: <b style={{ color: diff <= 0 ? colors.green : colors.amber }}>{diff > 0 ? '+' : ''}{diff} kg</b>
          </div>
        )}
        {msg && <div style={{ textAlign: 'center', fontSize: 12.5, color: msg.startsWith('¡') ? colors.green : '#f5a99f', marginTop: 10 }}>{msg}</div>}
        <div style={{ display: 'flex', gap: 10, marginTop: 16, justifyContent: 'center', flexWrap: 'wrap' }}>
          <button onClick={download} disabled={!!busy} style={{ background: colors.surface2, color: colors.text, border: '1px solid rgba(var(--line-rgb),0.15)', borderRadius: 11, padding: '12px 20px', fontFamily: 'inherit', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>
            {busy === 'download' ? 'Generando…' : '↓ Descargar'}
          </button>
          {allowSendToClient && (
            <button onClick={send} disabled={!!busy} style={{ background: colors.accent, color: '#fff', border: 'none', borderRadius: 11, padding: '12px 20px', fontFamily: 'inherit', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>
              {busy === 'send' ? 'Enviando…' : '✈ Enviar al cliente'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
