import { lazy, Suspense, type ComponentType, type ReactNode } from 'react'

// Pantalla que no viaja en el paquete principal: su código llega al entrar en ella y, mientras, se ve
// `fallback` (cabecera real y esqueleto). La `key` hace que cada ruta estrene su frontera: sin ella,
// navegar entre dos pantallas bajo demanda dejaría la anterior puesta en vez de enseñar el esqueleto.
export function lazyScreen<Name extends string>(name: Name, load: () => Promise<{ [K in Name]: ComponentType }>, fallback: ReactNode) {
  const Screen = lazy(async (): Promise<{ default: ComponentType }> => ({ default: (await load())[name] }))
  return (
    <Suspense key={name} fallback={fallback}>
      <Screen />
    </Suspense>
  )
}
