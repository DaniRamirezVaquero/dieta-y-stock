import { lazy, Suspense, useLayoutEffect, type ComponentType, type ReactNode } from 'react'
import { requireFreshData } from '@/lib/dataCache'

// Corre antes que las cargas de la pantalla (efecto de layout): lo que lea no puede ser de hace un rato.
function FreshData() {
  useLayoutEffect(requireFreshData, [])
  return null
}

// Pantalla que no viaja en el paquete principal: su código llega al entrar en ella y, mientras, se ve
// `fallback` (cabecera real y esqueleto). La `key` hace que cada ruta estrene su frontera: sin ella,
// navegar entre dos pantallas bajo demanda dejaría la anterior puesta en vez de enseñar el esqueleto.
// Casi todas guardan algo calculado con lo que leen, así que parten de datos frescos; con `cached`, la pantalla solo
// enseña y se actualiza sola (`useDataVersion`), y puede empezar por lo último conocido.
export function lazyScreen<Name extends string>(name: Name, load: () => Promise<{ [K in Name]: ComponentType }>, fallback: ReactNode, { cached = false } = {}) {
  const Screen = lazy(async (): Promise<{ default: ComponentType }> => ({ default: (await load())[name] }))
  return (
    <Suspense key={name} fallback={fallback}>
      {!cached && <FreshData />}
      <Screen />
    </Suspense>
  )
}
