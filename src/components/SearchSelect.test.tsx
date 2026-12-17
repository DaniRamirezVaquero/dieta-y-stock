import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { SEARCH_SELECT_TRIGGER, SearchSelect } from '@/components/SearchSelect'
import * as optionSearch from '@/lib/optionSearch'
import type { SearchOption } from '@/lib/optionSearch'

// Espía de `searchOptions` (misma implementación) para comprobar cuándo se filtra.
vi.mock('@/lib/optionSearch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/optionSearch')>()
  return { ...actual, searchOptions: vi.fn(actual.searchOptions) }
})

const OPTIONS: SearchOption<string>[] = [
  { value: 'none', label: 'Dejar para luego', pinned: true },
  { value: 'pollo', label: 'Pechuga de pollo', group: 'Proteína' },
  { value: 'pavo', label: 'Pechuga de pavo', group: 'Proteína' },
  { value: 'salmon', label: 'Salmón', group: 'Proteína' },
  { value: 'arroz', label: 'Arroz', group: 'Hidrato' },
]

function Harness({ initial = '', onChange = vi.fn(), ...rest }: { initial?: string; onChange?: (v: string, query: string) => void; options?: SearchOption<string>[]; errorId?: string; hint?: string; emptyText?: string }) {
  const [value, setValue] = useState(initial)
  return (
    <SearchSelect
      label="Alimento"
      placeholder="Elige un alimento"
      options={rest.options ?? OPTIONS}
      errorId={rest.errorId}
      hint={rest.hint}
      emptyText={rest.emptyText}
      value={value}
      onChange={(next, query) => {
        setValue(next)
        onChange(next, query)
      }}
    />
  )
}

const trigger = () => screen.getByRole('button', { name: /^Alimento/ })

describe('SearchSelect', () => {
  it('muestra el placeholder cuando no hay valor', () => {
    render(<Harness />)
    expect(trigger()).toHaveAccessibleName('Alimento Elige un alimento')
  })

  it('muestra la etiqueta de la opción elegida', () => {
    render(<Harness initial="arroz" />)
    expect(trigger()).toHaveAccessibleName('Alimento Arroz')
  })

  it('al abrir enfoca el buscador y nombra el diálogo', async () => {
    render(<Harness />)
    await userEvent.click(trigger())
    expect(screen.getByRole('dialog', { name: 'Alimento' })).toBeInTheDocument()
    expect(screen.getByLabelText('Buscar')).toHaveFocus()
  })

  it('filtra sin acentos, elige, cierra y devuelve el foco', async () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    await userEvent.click(trigger())
    await userEvent.type(screen.getByLabelText('Buscar'), 'salmon')
    expect(screen.queryByRole('button', { name: 'Arroz' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Salmón' }))
    expect(onChange).toHaveBeenCalledWith('salmon', 'salmon')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger()).toHaveFocus()
    expect(trigger()).toHaveAccessibleName('Alimento Salmón')
  })

  it('al elegir una opción fijada entrega el texto buscado, recortado', async () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    await userEvent.click(trigger())
    await userEvent.type(screen.getByLabelText('Buscar'), '  zzz ')
    await userEvent.click(screen.getByRole('button', { name: 'Dejar para luego' }))
    expect(onChange).toHaveBeenCalledWith('none', 'zzz')
  })

  it('marca la opción elegida con aria-current, sin anunciarla como interruptor', async () => {
    render(<Harness initial="arroz" />)
    await userEvent.click(trigger())
    expect(screen.getByRole('button', { name: 'Arroz' })).toHaveAttribute('aria-current', 'true')
    expect(screen.getByRole('button', { name: 'Arroz' })).not.toHaveAttribute('aria-pressed')
    expect(screen.getByRole('button', { name: 'Salmón' })).not.toHaveAttribute('aria-current')
  })

  it('las listas no se llaman como el diálogo', async () => {
    render(<Harness />)
    await userEvent.click(trigger())
    expect(screen.getByRole('list', { name: 'Acciones' })).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Proteína' })).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Alimento' })).not.toBeInTheDocument()
  })

  it('tocar la etiqueta abre el selector', async () => {
    render(<Harness />)
    await userEvent.click(screen.getByText('Alimento', { selector: 'label' }))
    expect(screen.getByRole('dialog', { name: 'Alimento' })).toBeInTheDocument()
  })

  it('el buscador es de texto, sin la X nativa de los campos de búsqueda', async () => {
    render(<Harness />)
    await userEvent.click(trigger())
    expect(screen.getByLabelText('Buscar')).toHaveAttribute('type', 'text')
  })

  it('exporta el selector del disparador', () => {
    render(<Harness />)
    expect(document.querySelector(SEARCH_SELECT_TRIGGER)).toBe(trigger())
  })

  it('un valor que no está en la lista muestra el placeholder', () => {
    render(<Harness initial="fantasma" />)
    expect(trigger()).toHaveAccessibleName('Alimento Elige un alimento')
  })

  it('las opciones fijas siguen visibles al filtrar', async () => {
    render(<Harness />)
    await userEvent.click(trigger())
    await userEvent.type(screen.getByLabelText('Buscar'), 'zzz')
    expect(screen.getByRole('button', { name: 'Dejar para luego' })).toBeInTheDocument()
    expect(screen.getByText('Sin resultados para «zzz»')).toBeInTheDocument()
  })

  it('Escape cierra sin cambiar', async () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    await userEvent.click(trigger())
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('Intro elige el único resultado', async () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    await userEvent.click(trigger())
    await userEvent.type(screen.getByLabelText('Buscar'), 'pavo{Enter}')
    expect(onChange).toHaveBeenCalledWith('pavo', 'pavo')
  })

  it('Intro no elige una opción fija aunque sea la única que se ve', async () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    await userEvent.click(trigger())
    await userEvent.type(screen.getByLabelText('Buscar'), 'zzz{Enter}')
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('Intro con varios resultados no elige', async () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    await userEvent.click(trigger())
    await userEvent.type(screen.getByLabelText('Buscar'), 'pechuga{Enter}')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('vacía la búsqueda al volver a abrir', async () => {
    render(<Harness />)
    await userEvent.click(trigger())
    await userEvent.type(screen.getByLabelText('Buscar'), 'arroz')
    await userEvent.keyboard('{Escape}')
    await userEvent.click(trigger())
    expect(screen.getByLabelText('Buscar')).toHaveValue('')
  })

  it('enlaza el error y la ayuda al disparador', () => {
    render(
      <>
        <p id="err">Falta el alimento</p>
        <Harness errorId="err" hint="Categoría: proteína" />
      </>,
    )
    expect(trigger()).toHaveAttribute('aria-invalid', 'true')
    expect(trigger()).toHaveAccessibleDescription('Categoría: proteína Falta el alimento')
  })

  it('con la lista vacía abre sin errores y sin «Sin resultados» hasta escribir', async () => {
    render(<Harness options={[]} />)
    await userEvent.click(trigger())
    expect(screen.queryByText(/Sin resultados/)).not.toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Buscar'), 'x')
    expect(screen.getByText('Sin resultados para «x»')).toBeInTheDocument()
    expect(screen.queryByText('No hay opciones todavía.')).not.toBeInTheDocument()
  })

  it('sin opciones sueltas y sin búsqueda dice que no hay opciones', async () => {
    render(<Harness options={[OPTIONS[0]]} />)
    await userEvent.click(trigger())
    expect(screen.getByText('No hay opciones todavía.')).toBeInTheDocument()
  })

  it('emptyText cambia el texto de la lista vacía', async () => {
    render(<Harness options={[]} emptyText="Añade la whey en Alimentos." />)
    await userEvent.click(trigger())
    expect(screen.getByText('Añade la whey en Alimentos.')).toBeInTheDocument()
  })

  it('con opciones sueltas no muestra el texto de lista vacía', async () => {
    render(<Harness />)
    await userEvent.click(trigger())
    expect(screen.queryByText('No hay opciones todavía.')).not.toBeInTheDocument()
  })

  it('al abrir centra la fila elegida en la lista', async () => {
    const centered: string[] = []
    const original = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = function (this: Element, arg?: boolean | ScrollIntoViewOptions) {
      expect(arg).toEqual({ block: 'center' })
      centered.push(this.textContent ?? '')
    }
    try {
      render(<Harness initial="salmon" />)
      await userEvent.click(trigger())
      await waitFor(() => expect(centered).toEqual(['Salmón']))
    } finally {
      Element.prototype.scrollIntoView = original
    }
  })

  it('no filtra con la hoja cerrada ni al repintar abierta con las mismas opciones', async () => {
    const search = vi.mocked(optionSearch.searchOptions)
    search.mockClear()
    const { rerender } = render(<Harness hint="a" />)
    rerender(<Harness hint="b" />)
    expect(search).not.toHaveBeenCalled()
    await userEvent.click(trigger())
    const afterOpen = search.mock.calls.length
    expect(afterOpen).toBeGreaterThan(0)
    rerender(<Harness hint="c" />)
    expect(search).toHaveBeenCalledTimes(afterOpen)
  })

  it('al escribir, la lista vuelve arriba aunque se hubiera desplazado', async () => {
    render(<Harness />)
    await userEvent.click(trigger())
    const list = screen.getByRole('button', { name: 'Arroz' }).closest('.overflow-y-auto') as HTMLElement
    list.scrollTop = 120
    await userEvent.type(screen.getByLabelText('Buscar'), 'a')
    expect(list.scrollTop).toBe(0)
  })
})
