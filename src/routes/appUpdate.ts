import { ROUTES } from '@/routes/paths'

// El service worker sirve la versión guardada y la nueva solo entra en la siguiente carga; la app de Android además
// puede seguir días en memoria. Aquí se busca versión nueva al volver a la app y, cuando llega, se recarga sin estorbar:
// enseguida si aún no se ha tocado nada y, si no, al pasar a una pestaña principal (ahí no queda nada a medio escribir).
const SAFE_PATHS: readonly string[] = [ROUTES.today, ROUTES.plan, ROUTES.stock, ROUTES.shopping, ROUTES.more]

type Router = {
  state: { location: { pathname: string } }
  subscribe: (listener: (state: { location: { pathname: string } }) => void) => () => void
}

export function applyNewVersions(
  router: Router,
  sw: ServiceWorkerContainer | undefined = navigator.serviceWorker,
  reload: () => void = () => window.location.reload(),
) {
  if (!sw) return
  // Sin service worker previo, el primer «controllerchange» es la instalación, no una versión nueva.
  let controlled = Boolean(sw.controller)
  let touched = false
  let pending = false
  let path = router.state.location.pathname

  const touch = () => {
    touched = true
  }
  window.addEventListener('pointerdown', touch, { once: true, capture: true })
  window.addEventListener('keydown', touch, { once: true, capture: true })

  sw.addEventListener('controllerchange', () => {
    if (!controlled) {
      controlled = true
      return
    }
    if (touched) pending = true
    else reload()
  })

  router.subscribe(({ location }) => {
    const changed = location.pathname !== path
    path = location.pathname
    if (pending && changed && SAFE_PATHS.includes(path)) {
      pending = false
      reload()
    }
  })

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return
    void sw
      .getRegistration()
      .then((registration) => registration?.update())
      // Sin red no hay versión que buscar.
      .catch(() => undefined)
  })
}
