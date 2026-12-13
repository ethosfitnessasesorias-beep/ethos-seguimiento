import { useEffect, useState } from 'react'
import { colors, mut } from '../../theme'
import type { Profile } from '../../lib/db'
import type { MetricAction } from '../../lib/events'
import Metricas from './Metricas'
import Analisis from './Analisis'
import Seguimiento2 from './Seguimiento2'
import { hasFeature } from '../../lib/features'

// SEGUIMIENTO = registro de métricas + análisis, en dos sub-pestañas.
type Sub = 'metricas' | 'analisis'

export default function Seguimiento(props: { profile: Profile; initialAction: MetricAction | null; onConsumed: () => void }) {
  // Cuentas de pruebas: el seguimiento nuevo con Zeus.
  if (hasFeature(props.profile, 'experiencia')) return <Seguimiento2 {...props} />
  return <SeguimientoClasico {...props} />
}

function SeguimientoClasico({ profile, initialAction, onConsumed }: { profile: Profile; initialAction: MetricAction | null; onConsumed: () => void }) {
  const [sub, setSub] = useState<Sub>('metricas')
  // Si llega una acción de registro desde la agenda, abrir Métricas.
  useEffect(() => { if (initialAction) setSub('metricas') }, [initialAction])

  return (
    <div>
      <div style={{ display: 'flex', gap: 6, background: colors.surface2, borderRadius: 999, padding: 4, marginBottom: 16 }}>
        {([['metricas', 'Mis medidas'], ['analisis', 'Análisis']] as [Sub, string][]).map(([k, l]) => (
          <button key={k} onClick={() => setSub(k)} style={{ flex: 1, background: sub === k ? colors.accent : 'transparent', color: sub === k ? '#fff' : mut(0.6), border: 'none', borderRadius: 999, padding: '9px 0', fontFamily: 'inherit', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}>{l}</button>
        ))}
      </div>
      {sub === 'metricas' ? (
        <Metricas profile={profile} initialAction={initialAction} onConsumed={onConsumed} />
      ) : (
        <Analisis clientId={profile.id} />
      )}
    </div>
  )
}
