import { useEffect, useState } from 'react'
import { colors, mut } from '../../theme'
import type { Profile } from '../../lib/db'
import type { FormLink } from '../../lib/events'
import Documentos from './Documentos'
import Formularios from './Formularios'

// MATERIAL = documentos (planificaciones, guías, contrato…) + formularios.
type Sub = 'documentos' | 'formularios'

export default function Material({ profile, initialFormType, onConsumed }: { profile: Profile; initialFormType: FormLink | null; onConsumed: () => void }) {
  const [sub, setSub] = useState<Sub>('documentos')
  // Si llega un formulario desde la agenda, abrir Formularios.
  useEffect(() => { if (initialFormType) setSub('formularios') }, [initialFormType])

  return (
    <div>
      <div style={{ display: 'flex', gap: 6, background: colors.surface2, borderRadius: 999, padding: 4, marginBottom: 16 }}>
        {([['documentos', 'Documentos'], ['formularios', 'Formularios']] as [Sub, string][]).map(([k, l]) => (
          <button key={k} onClick={() => setSub(k)} style={{ flex: 1, background: sub === k ? colors.accent : 'transparent', color: sub === k ? '#fff' : mut(0.6), border: 'none', borderRadius: 999, padding: '9px 0', fontFamily: 'inherit', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}>{l}</button>
        ))}
      </div>
      {sub === 'documentos' ? (
        <Documentos clientId={profile.id} />
      ) : (
        <Formularios profile={profile} initialFormType={initialFormType} onConsumed={onConsumed} />
      )}
    </div>
  )
}
