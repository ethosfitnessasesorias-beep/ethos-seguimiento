import { useEffect, useState } from 'react'
import { colors, mut } from '../../theme'
import { supabase } from '../../lib/supabase'

const card: React.CSSProperties = { background: colors.surface1, border: '1px solid rgba(255,255,255,0.07)', borderRadius: 14, padding: '13px 15px' }

async function call(q: string) {
  const { data } = await supabase.auth.getSession()
  const res = await fetch(`/api/backup?${q}`, { headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}` } })
  const j = await res.json().catch(() => ({}))
  if (!res.ok || j.ok === false) throw new Error(j.error || 'No se pudo completar.')
  return j
}
const fecha = (name: string) => { const m = name.match(/(\d{4})-(\d{2})-(\d{2})/); return m ? `${Number(m[3])}/${Number(m[2])}/${m[1]}` : name }
const peso = (b: number | null) => (b == null ? '' : b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`)

const CARPETA = '1bHTnAU73RsTogctVfRzEiTSb3lB-PSJN'
const script = (token: string, semanas: number) => `// ETHOS · Copia de seguridad en Google Drive
var APP = '${window.location.origin}';
var CLAVE = '${token}';
var CARPETA = '${CARPETA}';   // carpeta de Drive donde se guardan
var CADA_SEMANAS = ${semanas};  // cada cuántas semanas
var GUARDAR = 4;       // copias que se conservan

function instalar() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('copiaEthos').timeBased().everyWeeks(CADA_SEMANAS).onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(7).create();
  copiaEthos();
}

function copiaEthos() {
  var r = UrlFetchApp.fetch(APP + '/api/backup?drive=1', { headers: { Authorization: 'Bearer ' + CLAVE }, muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('ETHOS respondio ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 200));
  var j = JSON.parse(r.getContentText());
  var zip = UrlFetchApp.fetch(j.link).getBlob().setName(j.name);
  var carpeta = DriveApp.getFolderById(CARPETA);
  var mismo = carpeta.getFilesByName(j.name);
  while (mismo.hasNext()) mismo.next().setTrashed(true);
  carpeta.createFile(zip);
  var todos = [], it = carpeta.getFiles();
  while (it.hasNext()) { var f = it.next(); if (/^ethos-\\d{4}-\\d{2}-\\d{2}\\.zip$/.test(f.getName())) todos.push(f); }
  todos.sort(function (a, b) { return a.getName() < b.getName() ? 1 : -1; });
  todos.slice(GUARDAR).forEach(function (f) { f.setTrashed(true); });
}
`

/** Copia automática a una carpeta de Google Drive, con un script en la cuenta de Google del entrenador. */
function DrivePanel() {
  const [open, setOpen] = useState(false)
  const [token, setToken] = useState<string | null>(null)
  const [semanas, setSemanas] = useState(1)
  const [msg, setMsg] = useState<string | null>(null)
  const abrir = async () => {
    setOpen(true); setMsg(null)
    if (!token) call('token=1').then((j) => setToken(j.token)).catch((e) => setMsg(e instanceof Error ? e.message : 'No se pudo preparar.'))
  }
  const code = token ? script(token, semanas) : ''
  const copiar = async () => {
    try { await navigator.clipboard.writeText(code); setMsg('Código copiado ✓') } catch { setMsg('No se pudo copiar: selecciona el texto del recuadro y cópialo a mano.') }
  }
  const paso: React.CSSProperties = { fontSize: 12, color: mut(0.7), lineHeight: 1.55, marginTop: 6 }
  return (
    <div style={{ ...card, marginTop: 10 }}>
      <div style={{ fontSize: 13.5, fontWeight: 700 }}>Copia en Google Drive</div>
      <div style={{ fontSize: 11.5, color: mut(0.5), marginTop: 3, lineHeight: 1.5 }}>
        Guarda sola la copia en tu carpeta de Drive, en un archivo .zip. Se configura una vez, desde un ordenador.
      </div>
      {!open ? (
        <button onClick={abrir} style={{ width: '100%', marginTop: 12, background: colors.surface2, color: colors.text, border: '1px solid rgba(255,255,255,0.12)', borderRadius: 11, padding: 11, fontFamily: 'inherit', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>Configurar</button>
      ) : (
        <div style={{ marginTop: 10 }}>
          <label style={{ fontSize: 12, color: mut(0.7) }}>Frecuencia:{' '}
            <select value={semanas} onChange={(e) => setSemanas(Number(e.target.value))} style={{ background: colors.surface2, color: colors.text, border: '1px solid rgba(255,255,255,0.12)', borderRadius: 8, padding: '5px 8px', fontFamily: 'inherit', fontSize: 12 }}>
              <option value={1}>cada semana</option><option value={2}>cada 2 semanas</option><option value={4}>cada 4 semanas</option>
            </select>
          </label>
          <div style={paso}><b>1.</b> Pulsa "Copiar código".</div>
          <div style={paso}><b>2.</b> Abre <a href="https://script.google.com/home/projects/create" target="_blank" rel="noreferrer" style={{ color: colors.text }}>script.google.com</a> con la cuenta de Google dueña de la carpeta y crea un proyecto nuevo.</div>
          <div style={paso}><b>3.</b> Borra lo que haya en el editor, pega el código y guarda (icono del disquete).</div>
          <div style={paso}><b>4.</b> Arriba, elige la función <b>instalar</b> y pulsa "Ejecutar". Google pedirá permiso: "Revisar permisos" → tu cuenta → "Configuración avanzada" → "Ir al proyecto" → "Permitir".</div>
          <div style={paso}><b>5.</b> Mira la carpeta de Drive: debe aparecer ya el primer archivo ethos-FECHA.zip. A partir de ahí se guarda sola los lunes y se conservan las 4 últimas.</div>
          <button onClick={copiar} disabled={!token} style={{ width: '100%', marginTop: 12, background: colors.surface2, color: colors.text, border: '1px solid rgba(255,255,255,0.12)', borderRadius: 11, padding: 11, fontFamily: 'inherit', fontSize: 13, fontWeight: 700, cursor: 'pointer', opacity: token ? 1 : 0.6 }}>{token ? 'Copiar código' : 'Preparando…'}</button>
          {msg && <div style={{ fontSize: 12, color: msg.includes('✓') ? colors.green : '#f5a99f', marginTop: 8 }}>{msg}</div>}
          {token && <textarea readOnly value={code} onFocus={(e) => e.currentTarget.select()} style={{ width: '100%', height: 110, marginTop: 10, background: colors.surface2, color: mut(0.6), border: '1px solid rgba(255,255,255,0.08)', borderRadius: 9, padding: 8, fontFamily: 'monospace', fontSize: 10, boxSizing: 'border-box' }} />}
          <div style={{ fontSize: 11, color: mut(0.45), marginTop: 8, lineHeight: 1.5 }}>El código lleva una clave que permite descargar la copia: no lo compartas con nadie.</div>
        </div>
      )}
    </div>
  )
}

/** Copia de seguridad de los datos (el plan gratuito de Supabase no las hace). */
export default function BackupPanel() {
  const [copias, setCopias] = useState<{ name: string; size: number | null }[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const load = () => call('list=1').then((j) => setCopias(j.copias ?? [])).catch(() => setCopias([]))
  useEffect(() => { load() }, [])

  const crear = async () => {
    setBusy(true); setMsg(null)
    // La pestaña se abre ya (dentro del toque) para que el navegador no la bloquee.
    const win = window.open('', '_blank')
    try {
      const j = await call('manual=1')
      if (j.link) { if (win) win.location.href = j.link; else window.location.href = j.link } else win?.close()
      setMsg(`Copia creada ✓ · ${Number(j.rows).toLocaleString('es-ES')} registros · ${peso(j.bytes)}${j.errors?.length ? ` · con ${j.errors.length} avisos` : ''}`)
      await load()
    } catch (e) {
      win?.close()
      setMsg(e instanceof Error ? e.message : 'No se pudo crear la copia.')
    } finally { setBusy(false) }
  }

  return (
    <div style={{ marginBottom: 24 }}>
      <div style={{ fontSize: 10.5, letterSpacing: 1.5, color: mut(0.4), fontWeight: 700, margin: '0 2px 10px' }}>COPIA DE SEGURIDAD</div>
      <div style={card}>
        <div style={{ fontSize: 13.5, fontWeight: 700 }}>Datos de la app</div>
        <div style={{ fontSize: 11.5, color: mut(0.5), marginTop: 3, lineHeight: 1.5 }}>
          Se hace una copia automática cada madrugada (se guardan las últimas 14) y los lunes se envía al correo del entrenador principal. Incluye todos los datos; no las fotos ni los documentos.
        </div>
        <div style={{ fontSize: 12, color: mut(0.7), marginTop: 10 }}>
          {copias === null ? 'Consultando…' : copias.length ? <>Última copia: <b style={{ color: colors.green }}>{fecha(copias[0].name)}</b> {peso(copias[0].size) && `· ${peso(copias[0].size)}`} · {copias.length} guardadas</> : <span style={{ color: colors.amber }}>Todavía no hay ninguna copia.</span>}
        </div>
        <button onClick={crear} disabled={busy} style={{ width: '100%', marginTop: 12, background: colors.surface2, color: colors.text, border: '1px solid rgba(255,255,255,0.12)', borderRadius: 11, padding: 11, fontFamily: 'inherit', fontSize: 13, fontWeight: 700, cursor: 'pointer', opacity: busy ? 0.6 : 1 }}>
          {busy ? 'Creando copia… (puede tardar medio minuto)' : '⬇ Crear copia ahora y descargarla'}
        </button>
        {msg && <div style={{ fontSize: 12, color: msg.includes('✓') ? colors.green : '#f5a99f', marginTop: 8 }}>{msg}</div>}
      </div>
      <DrivePanel />
    </div>
  )
}
