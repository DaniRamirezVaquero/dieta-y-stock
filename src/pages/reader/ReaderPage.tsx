import { useCallback, useEffect, useRef, useState } from 'react'
import { Navigate, useSearchParams } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { Button } from '@/components/ui/button'
import { fetchReaderReport, READER_NO_ACCESS, type ReaderAccess } from '@/lib/reader'
import type { ReaderReport } from '@/lib/readerReport'
import { ROUTES } from '@/routes/paths'
import { AccessRemoved } from './AccessRemoved'
import { ReaderMobile } from './mobile/ReaderMobile'
import { isReaderTab, type ReaderTab } from './readerTabs'
import { ReaderSkeleton } from './ReaderSkeleton'
import { useReaderLayout } from './useReaderLayout'
import { useReaderPhotos } from './useReaderPhotos'
import { ReaderWide } from './wide/ReaderWide'

const TAB_PARAM = 'ver'
const DAY_PARAM = 'dia'
const DIET_PARAM = 'dieta'

const query = (tab: ReaderTab, scope: string | null, day?: string | null): Record<string, string> => ({
  ...(tab === 'resumen' ? {} : { [TAB_PARAM]: tab }),
  ...(scope ? { [DIET_PARAM]: scope } : {}),
  ...(day ? { [DAY_PARAM]: day } : {}),
})

type LoadState = { status: 'loading' } | { status: 'removed' } | { status: 'failed'; message: string } | { status: 'ready'; report: ReaderReport }

function Reader({ access, onSignOut }: { access: ReaderAccess; onSignOut: () => void }) {
  const layout = useReaderLayout()
  const [params, setParams] = useSearchParams()
  const [state, setState] = useState<LoadState>({ status: 'loading' })
  const { linkId } = access
  const scope = params.get(DIET_PARAM)
  // Los informes ya pedidos, para que volver a una dieta no espere otra vez.
  const loaded = useRef(new Map<string | null, ReaderReport>())

  const load = useCallback(async (isStale: () => boolean = () => false) => {
    const known = loaded.current.get(scope)
    if (known) return setState({ status: 'ready', report: known })
    const { data, error } = await fetchReaderReport(linkId, scope)
    if (data) loaded.current.set(scope, data)
    // Si mientras tanto ha elegido otra dieta, esta respuesta ya no manda.
    if (isStale()) return
    if (data) return setState({ status: 'ready', report: data })
    if (error.message === READER_NO_ACCESS) return setState({ status: 'removed' })
    setState({ status: 'failed', message: error.message })
  }, [linkId, scope])
  useEffect(() => {
    let stale = false
    // La carga solo cambia el estado al llegar la respuesta.
    // oxlint-disable-next-line react/set-state-in-effect
    void load(() => stale)
    return () => {
      stale = true
    }
  }, [load])

  const wanted = params.get(TAB_PARAM)
  const tab: ReaderTab = isReaderTab(wanted) ? wanted : 'resumen'
  const photos = useReaderPhotos(linkId, tab === 'fotos' && state.status === 'ready' && state.report.photoCount > 0)

  const onTab = (next: ReaderTab, day?: string) => setParams(query(next, scope, day))
  if (state.status === 'loading') return <ReaderSkeleton layout={layout} tab={tab} onTab={onTab} onSignOut={onSignOut} />
  if (state.status === 'removed') return <AccessRemoved personName={access.personName} onSignOut={onSignOut} />
  if (state.status === 'failed') {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col items-start justify-center gap-3 px-4">
        <p role="alert" className="text-body">
          {state.message}
        </p>
        <Button
          type="button"
          onClick={() => {
            setState({ status: 'loading' })
            void load()
          }}
        >
          Reintentar
        </Button>
        <Button type="button" variant="ghost" className="-ml-4" onClick={onSignOut}>
          Cerrar sesión
        </Button>
      </main>
    )
  }

  const View = layout === 'mobile' ? ReaderMobile : ReaderWide
  return (
    <View
      report={state.report}
      access={access}
      tab={tab}
      onTab={onTab}
      day={params.get(DAY_PARAM)}
      // Pasar de un día a otro no llena el historial: «atrás» vuelve al apartado anterior.
      onDay={(day) => setParams(query(tab, scope, day), { replace: true, preventScrollReset: true })}
      onScope={(next) => {
        if (!loaded.current.has(next || null)) setState({ status: 'loading' })
        setParams(query(tab, next || null))
      }}
      photos={photos}
      onSignOut={onSignOut}
    />
  )
}

// La vista del nutricionista (fase 59): solo lectura, sin barra ni pantallas de la casa.
export function ReaderPage() {
  const auth = useAuth()
  if (auth.status !== 'signedIn') return null
  if (auth.membership) return <Navigate to={ROUTES.today} replace />
  if (!auth.reader) return <Navigate to={ROUTES.welcome} replace />
  const signOut = () => void auth.signOut()
  if (!auth.reader.active) return <AccessRemoved personName={auth.reader.personName} onSignOut={signOut} />
  return <Reader access={auth.reader} onSignOut={signOut} />
}
