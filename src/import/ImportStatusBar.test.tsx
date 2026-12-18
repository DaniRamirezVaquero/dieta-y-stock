import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { AutoImportContext, type AutoImportState } from './autoImportContext'
import { ImportStatusBar } from './ImportStatusBar'

function renderBar(state: AutoImportState, path = '/') {
  const value = { state, start: () => {}, cancel: () => {}, consume: () => {}, resume: () => {}, retrySame: () => {} }
  return render(
    <AutoImportContext.Provider value={value}>
      <MemoryRouter initialEntries={[path]}>
        <ImportStatusBar />
      </MemoryRouter>
    </AutoImportContext.Provider>,
  )
}

const FILE = { version: 1 } as never

describe('ImportStatusBar', () => {
  it('no pinta nada en reposo', () => {
    const { container } = renderBar({ phase: 'idle' })
    expect(container).toBeEmptyDOMElement()
  })

  it('leyendo: barra indeterminada y enlace «Ver»', () => {
    renderBar({ phase: 'reading' })
    expect(screen.getByText('Importando la dieta')).toBeInTheDocument()
    expect(screen.getByRole('progressbar')).not.toHaveAttribute('aria-valuenow')
    expect(screen.getByRole('link', { name: 'Ver' })).toHaveAttribute('href', '/mas/dietas/importar')
  })

  it('trabajando: fase en curso y tiempo, no «3 de 7»', () => {
    renderBar({
      phase: 'working',
      done: 3,
      total: 7,
      waiting: false,
      startedAt: Date.now() - 72_000,
      phases: [
        { id: 'outline', label: 'Leyendo el documento', status: 'done' },
        { id: 'week-2', label: 'Semana 2', status: 'active' },
      ],
    })
    expect(screen.getByText('Semana 2 · 1:12')).toBeInTheDocument()
    expect(screen.queryByText(/3 de 7/)).not.toBeInTheDocument()
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '3')
  })

  it('esperando turno de Gemini', () => {
    renderBar({ phase: 'working', done: 1, total: 7, waiting: true })
    expect(screen.getByText('Esperando respuesta…')).toBeInTheDocument()
  })

  it('lista: «Revisar» lleva a la importación', () => {
    renderBar({ phase: 'ready', file: FILE, json: '{}', fileName: 'Dieta_demo.pdf' })
    expect(screen.getByRole('status')).toHaveTextContent('Dieta leída. Ya puedes revisarla.')
    expect(screen.getByRole('status')).toHaveTextContent('Dieta_demo.pdf')
    const link = screen.getByRole('link', { name: 'Revisar' })
    expect(link).toHaveAttribute('href', '/mas/dietas/importar')
    // Es el único botón del recipiente: va en primario.
    expect(link.className).toContain('bg-primary')
  })

  it('fallo: dice qué importación es, el motivo y «Ver el error»', () => {
    renderBar({ phase: 'failed', message: 'Hoy ya se ha usado todo el cupo gratuito de Gemini.', partialJson: null })
    expect(screen.getByRole('alert')).toHaveTextContent('Importación de la dieta')
    expect(screen.getByRole('alert')).toHaveTextContent('cupo gratuito')
    expect(screen.getByRole('link', { name: 'Ver el error' })).toHaveAttribute('href', '/mas/dietas/importar')
  })

  it('el fallo se puede descartar con un botón de 44 px y sin ir a la pantalla', async () => {
    const consume = vi.fn()
    render(
      <AutoImportContext.Provider value={{ state: { phase: 'failed', message: 'Gemini no responde.', partialJson: null }, start: () => {}, cancel: () => {}, consume, resume: () => {}, retrySame: () => {} }}>
        <MemoryRouter>
          <ImportStatusBar />
        </MemoryRouter>
      </AutoImportContext.Provider>,
    )
    const dismiss = screen.getByRole('button', { name: 'Descartar el aviso' })
    expect(dismiss.className).toContain('size-11')
    await userEvent.click(dismiss)
    expect(consume).toHaveBeenCalled()
  })

  it('la franja de «lista para revisar» no se descarta: lleva el resultado', () => {
    renderBar({ phase: 'ready', file: FILE, json: '{}' })
    expect(screen.queryByRole('button', { name: 'Descartar el aviso' })).not.toBeInTheDocument()
  })

  it('todas las franjas son pegajosas y con fondo sólido para no quedar fuera de la vista', () => {
    for (const state of [{ phase: 'reading' }, { phase: 'ready', file: FILE, json: '{}' }, { phase: 'failed', message: 'x', partialJson: null }] as AutoImportState[]) {
      const { container, unmount } = renderBar(state)
      const sticky = container.firstElementChild as HTMLElement
      expect(sticky.className).toContain('sticky')
      expect(sticky.className).toContain('top-0')
      expect(sticky.className).toContain('bg-background')
      unmount()
    }
  })

  it('el contador no está dentro de la región de estado', () => {
    renderBar({ phase: 'working', done: 3, total: 7, waiting: false })
    expect(screen.getByRole('status')).toHaveTextContent(/^Importando la dieta$/)
  })

  it('se oculta en la propia pantalla de importar', () => {
    const { container } = renderBar({ phase: 'ready', file: FILE, json: '{}' }, '/mas/dietas/importar')
    expect(container).toBeEmptyDOMElement()
  })
})
