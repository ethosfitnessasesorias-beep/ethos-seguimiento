import { useEffect, useState } from 'react'
import { rangoLocal, syncSkin, syncUi, uiLocal } from '../../lib/logros'
import type { ZeusRango } from './Zeus'

/** El Zeus que lleva este cliente (rango alcanzado o el que ha elegido). Se actualiza al cambiarlo. */
export function useZeusRango(uid: string): ZeusRango {
  const [r, setR] = useState<ZeusRango>(() => rangoLocal(uid))
  useEffect(() => {
    const upd = () => setR(rangoLocal(uid))
    upd()
    syncSkin(uid)
    window.addEventListener('ethos:zeus', upd)
    return () => window.removeEventListener('ethos:zeus', upd)
  }, [uid])
  return r
}

/** La interfaz (tema) que lleva este cliente. Se actualiza al cambiarla o al subir de rango. */
export function useUiRango(uid: string): ZeusRango {
  const [r, setR] = useState<ZeusRango>(() => uiLocal(uid))
  useEffect(() => {
    const upd = () => setR(uiLocal(uid))
    upd()
    syncUi(uid)
    window.addEventListener('ethos:zeus', upd)
    return () => window.removeEventListener('ethos:zeus', upd)
  }, [uid])
  return r
}
