import { useEffect, useState } from 'react'
import { rangoLocal, syncSkin } from '../../lib/logros'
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
