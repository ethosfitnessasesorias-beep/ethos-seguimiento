// Botón «Exportar para Claude» de la ficha del cliente: descarga su historial en Markdown.
import { supabase } from './supabase'
import { buildHistorial } from './exportCore'

export function buildClientExport(clientId: string) {
  return buildHistorial(supabase, clientId)
}

/** Descarga el archivo en el dispositivo. */
export function downloadText(filename: string, text: string) {
  const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
