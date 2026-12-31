import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { OpenedRow } from './MealStockRows'
import { MealNoticeBlock } from './MealNotices'
import { foldText, groupOpened, type OpenedStock } from './mealStockGroups'
import type { FinishPack } from './useFinishPack'

const opened = (extra: Partial<OpenedStock> = {}): OpenedStock => ({
  kind: 'opened',
  itemId: 's1',
  foodId: 'f1',
  foodName: 'Queso fresco',
  location: 'fridge',
  text: 'abierto hace 7 días',
  perishable: true,
  deadline: '2026-11-05',
  deadlineText: 'ya pasó su fecha',
  quantity: 62.5,
  missing: null,
  low: true,
  ...extra,
})

const idle: FinishPack = { busy: new Set(), error: null, onFinish: vi.fn() }

function setup(notices: OpenedStock[], finish: FinishPack = idle) {
  const [group] = groupOpened(notices)
  render(
    <MemoryRouter>
      <OpenedRow group={group} finish={finish} eaten={false} placed={false} />
    </MemoryRouter>,
  )
}

const two = () => [opened(), opened({ itemId: 's2' })]

describe('OpenedRow', () => {
  it('junta los envases del mismo alimento y sitio en una fila que lleva al alimento', () => {
    setup(two())
    expect(groupOpened(two())).toHaveLength(1)
    const link = screen.getByRole('link', { name: /Queso fresco/ })
    expect(link).toHaveTextContent(/Ya pasó su fecha · 2 abiertos · 125\sg/)
    expect(link.getAttribute('href')).toContain('f1')
    expect(link).not.toContainElement(screen.getByRole('button', { name: '¿Se acabó?' }))
  })

  it('con uno solo lleva a su envase', () => {
    setup([opened()])
    expect(screen.getByRole('link')).toHaveAttribute('href', '/stock/s1')
  })

  it('con dos pregunta por los dos', async () => {
    const onFinish = vi.fn()
    const notices = two()
    setup(notices, { ...idle, onFinish })
    await userEvent.click(screen.getByRole('button', { name: '¿Se acabó?' }))
    expect(screen.getByRole('group')).toHaveAccessibleName(/dos envases.*125\sg.*No se puede deshacer/)
    await userEvent.click(screen.getByRole('button', { name: 'Sí, los dos' }))
    expect(onFinish).toHaveBeenCalledWith(notices)
  })

  it('«Solo uno» acaba uno', async () => {
    const onFinish = vi.fn()
    const notices = two()
    setup(notices, { ...idle, onFinish })
    await userEvent.click(screen.getByRole('button', { name: '¿Se acabó?' }))
    await userEvent.click(screen.getByRole('button', { name: 'Solo uno' }))
    expect(onFinish).toHaveBeenCalledWith([notices[0]])
  })

  it('mientras guarda se desactiva y un fallo se ve en su fila', async () => {
    setup([opened()], { ...idle, busy: new Set(['s1']), error: { itemId: 's1', message: 'No se ha podido guardar.' } })
    const button = screen.getByRole('button', { name: '¿Se acabó?' })
    expect(button).toHaveAttribute('aria-disabled', 'true')
    await userEvent.click(button)
    expect(screen.queryByRole('group')).not.toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('No se ha podido guardar.')
  })
})

describe('MealNoticeBlock', () => {
  const info = [
    { key: 'a', node: <p>Espárrago</p>, opened: { location: 'freezer' as const, count: 1 } },
    { key: 'b', node: <p>Gambas</p>, opened: { location: 'freezer' as const, count: 1 } },
  ]

  it('pliega lo que solo informa si hay más de uno', async () => {
    render(<MealNoticeBlock info={info} />)
    const fold = screen.getByRole('button', { name: foldText(info, false) })
    expect(fold).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('Gambas')).not.toBeInTheDocument()
    await userEvent.click(fold)
    expect(screen.getByText('Gambas')).toBeInTheDocument()
  })

  it('con uno solo lo enseña sin plegar', () => {
    render(<MealNoticeBlock info={info.slice(0, 1)} />)
    expect(screen.getByText('Espárrago')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})
