import { useParams } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { BackLink } from '@/components/BackLink'
import { PageHeader } from '@/components/PageHeader'
import { FoodExclusionsSkeleton } from '@/components/screenSkeletons'
import { profilePath } from '@/routes/paths'

// Mientras llega el código de «Lo que no como»: la cabecera real, que depende de de quién es, y el esqueleto.
export function FoodExclusionsFallback() {
  const auth = useAuth()
  const { userId = '' } = useParams()
  const mine = auth.status === 'signedIn' && auth.session.user.id === userId
  return (
    <>
      <BackLink to={profilePath(userId)} label="Perfil" />
      <PageHeader title={mine ? 'Lo que no como' : 'Lo que no come'} />
      <FoodExclusionsSkeleton />
    </>
  )
}
