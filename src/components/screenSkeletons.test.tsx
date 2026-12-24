import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SKELETON_DELAY_MS } from '@/components/Skeleton'
import * as skeletons from './screenSkeletons'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('esqueletos de pantallas y apartados', () => {
  it.each(Object.entries(skeletons))('%s: anuncia la carga y, pasado el umbral, pinta su forma', (_, Component) => {
    const { container } = render(<Component />)
    expect(screen.getByRole('status')).toHaveAttribute('aria-label', 'Cargando…')
    expect(container.querySelector('[data-skeleton] > div')).toBeNull()

    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS))

    expect(container.querySelector('[data-skeleton] > div')?.className).toContain('animate-pulse')
  })
})

// La regla de CLAUDE.md, «toda carga se enseña con su esqueleto», comprobada sobre el código.
describe('ninguna carga de datos se enseña con texto', () => {
  const sources = import.meta.glob<string>(['../**/*.tsx', '!../**/*.test.tsx'], {
    query: '?raw',
    import: 'default',
    eager: true,
  })
  // La guarda de sesión aún no sabe qué pantalla viene. El rótulo de un botón trabajando
  // (`ocupado ? 'Calculando…' : 'Calcular'`) no es una carga de pantalla.
  const ALLOWED = ['/auth/guards.tsx']
  const withoutBusyLabels = (code: string) =>
    code.replace(/aria-label="Cargando…"/g, '').replace(/\?\s*'(Cargando|Calculando)[^']*…'/g, '')

  it('no queda «Cargando…» ni «Calculando…» pintado fuera de las excepciones', () => {
    const offenders = Object.entries(sources)
      .filter(([path]) => !ALLOWED.some((allowed) => path.endsWith(allowed)))
      .filter(([, code]) => /(>\s*|'|")(Cargando|Calculando)[^<'"\n]*…\s*(<|'|")/.test(withoutBusyLabels(code)))
      .map(([path]) => path)
    expect(Object.keys(sources).length).toBeGreaterThan(100)
    expect(offenders).toEqual([])
  })
})
