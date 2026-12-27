import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PlanSkeleton, ShoppingSkeleton, StockSkeleton, TodaySkeleton } from './Skeleton'

describe('esqueletos de carga (mejora 89)', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it.each([
    ['today', <TodaySkeleton key="t" scope="mine" />],
    ['plan', <PlanSkeleton key="p" />],
    ['stock', <StockSkeleton key="s" />],
    ['shopping', <ShoppingSkeleton key="c" />],
  ])('%s: antes del umbral no se enseña nada y pasado se ve el esqueleto, sin «Cargando…» visible', (variant, element) => {
    const { container } = render(element)
    const frame = container.querySelector(`[data-skeleton="${variant}"]`)
    expect(frame).not.toBeNull()
    expect(frame?.children.length).toBe(0)
    act(() => vi.advanceTimersByTime(199))
    expect(frame?.children.length).toBe(0)
    act(() => vi.advanceTimersByTime(1))
    expect(frame?.children.length).toBe(1)
    // El texto solo lo oye el lector de pantalla.
    expect(screen.getByRole('status')).toHaveAttribute('aria-label', 'Cargando…')
    expect(screen.queryByText('Cargando…')).toBeNull()
  })

  it('el pulso se apaga con prefers-reduced-motion', () => {
    const { container } = render(<PlanSkeleton />)
    act(() => vi.advanceTimersByTime(200))
    const pulse = container.querySelector('[data-skeleton="plan"] > div')
    expect(pulse?.className).toContain('animate-pulse')
    expect(pulse?.className).toContain('motion-reduce:animate-none')
  })

  it('Hoy pinta las filas del ámbito guardado: una en Mi día, dos en Casa', () => {
    const mine = render(<TodaySkeleton scope="mine" />)
    act(() => vi.advanceTimersByTime(200))
    const mineRows = mine.container.querySelectorAll('[data-skeleton="today"] .divide-y > div')
    expect(mineRows.length).toBe(1)
    mine.unmount()

    const house = render(<TodaySkeleton scope="house" />)
    act(() => vi.advanceTimersByTime(200))
    const houseRows = house.container.querySelectorAll('[data-skeleton="today"] .divide-y > div')
    expect(houseRows.length).toBe(2)
  })

  it('Hoy despliega y marca solo la tarjeta estimada y le pasa la ref al aparecer', () => {
    const ref = vi.fn()
    const { container } = render(<TodaySkeleton scope="mine" nowIndex={3} nowCardRef={ref} />)
    expect(ref).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(200))
    const cards = container.querySelectorAll('[data-skeleton-meal]')
    expect(cards.length).toBe(5)
    expect(ref).toHaveBeenCalledWith(cards[3])
    expect(cards[3].className).toContain('shadow-ahora')
    expect(cards[3].querySelectorAll('[data-skeleton-panel]').length).toBe(1)
    expect(container.querySelectorAll('.shadow-ahora').length).toBe(1)
  })

  it('Hoy reserva «Proteína por comida» y «Ver progreso», y Plan la de proteína/kcal de cada opción', () => {
    const today = render(<TodaySkeleton scope="mine" />)
    act(() => vi.advanceTimersByTime(200))
    expect(today.container.querySelectorAll('[data-skeleton-protein-meals]').length).toBe(1)
    // Cuatro puntos por persona, como la línea real.
    expect(today.container.querySelectorAll('[data-skeleton-protein-meals] .rounded-full').length).toBe(4)
    expect(today.container.querySelectorAll('[data-skeleton-trend]').length).toBe(1)
    today.unmount()

    // En «Casa» la fila llega plegada: solo la proteína bajo la barra.
    const house = render(<TodaySkeleton scope="house" />)
    act(() => vi.advanceTimersByTime(200))
    expect(house.container.querySelectorAll('[data-skeleton-protein]').length).toBe(2)
    expect(house.container.querySelectorAll('[data-skeleton-protein-meals], [data-skeleton-trend]').length).toBe(0)
    house.unmount()

    const plan = render(<PlanSkeleton />)
    act(() => vi.advanceTimersByTime(200))
    // Cuatro tarjetas con dos opciones: ocho líneas de info reservadas.
    expect(plan.container.querySelectorAll('[data-skeleton-option-info]').length).toBe(8)
  })
})
