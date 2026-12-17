import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { AutoImportContext, type AutoImportState } from '@/import/autoImportContext'
import { CATALOG } from '@/lib/dietTestKit'
import { UploadCard } from './UploadCard'

function renderCard(state: AutoImportState) {
  const value = { state, start: vi.fn(), cancel: vi.fn(), consume: vi.fn() }
  render(
    <AutoImportContext.Provider value={value}>
      <UploadCard catalog={CATALOG} />
    </AutoImportContext.Provider>,
  )
  return value
}

describe('UploadCard', () => {
  it('en reposo ofrece elegir el archivo y avisa de la privacidad', () => {
    renderCard({ phase: 'idle' })
    expect(screen.getByRole('heading', { name: 'Sube la dieta' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Elegir PDF o Word' })).toBeEnabled()
    expect(screen.getByText(/Sube solo dietas sin datos personales/)).toBeInTheDocument()
  })

  it('al elegir un archivo arranca la importación con el catálogo', async () => {
    const value = renderCard({ phase: 'idle' })
    const file = new File(['x'], 'dieta.pdf', { type: 'application/pdf' })
    await userEvent.upload(screen.getByLabelText('Archivo de la dieta'), file)
    expect(value.start).toHaveBeenCalledWith(file, CATALOG)
  })

  it('leyendo: barra indeterminada y cancelar', async () => {
    const value = renderCard({ phase: 'reading' })
    expect(screen.getByRole('status')).toHaveTextContent('Leyendo el documento…')
    expect(screen.getByRole('progressbar')).not.toHaveAttribute('aria-valuenow')
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(value.cancel).toHaveBeenCalled()
  })

  it('trabajando: «3 de 7» y la barra', () => {
    renderCard({ phase: 'working', done: 3, total: 7, waiting: false })
    expect(screen.getByRole('status')).toHaveTextContent('Preparando las comidas…')
    expect(screen.getByText('3 de 7')).toBeInTheDocument()
    expect(screen.getByText('Tarda 1–3 min. Puedes cambiar de pantalla, pero no cierres la app.')).toBeInTheDocument()
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '3')
  })

  it('esperando respuesta', () => {
    renderCard({ phase: 'working', done: 1, total: 7, waiting: true })
    expect(screen.getByRole('status')).toHaveTextContent('Esperando respuesta…')
  })

  it('con fallo muestra el motivo y un solo botón principal «Elegir otro archivo» con el foco', async () => {
    const value = renderCard({ phase: 'failed', message: 'El archivo pasa de 10 MB.', partialJson: null })
    expect(screen.getByRole('alert')).toHaveTextContent('El archivo pasa de 10 MB.')
    const retry = screen.getByRole('button', { name: 'Elegir otro archivo' })
    expect(retry).toHaveFocus()
    expect(retry.className).toContain('bg-primary')
    expect(screen.queryByRole('link', { name: /copiar y pegar/ })).not.toBeInTheDocument()
    const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => undefined)
    await userEvent.click(retry)
    expect(value.consume).toHaveBeenCalled()
    expect(click).toHaveBeenCalledTimes(1)
    click.mockRestore()
  })

  it('si el fallo propone copiar y pegar, ofrece el salto a esa sección y le da el foco', async () => {
    renderCard({ phase: 'failed', message: 'Este PDF no tiene texto (parece escaneado). Usa copiar y pegar con Gemini.', partialJson: null })
    const heading = document.createElement('h2')
    heading.id = 'con-copiar-y-pegar'
    heading.tabIndex = -1
    document.body.append(heading)
    await userEvent.click(screen.getByRole('link', { name: /Con copiar y pegar/ }))
    expect(heading).toHaveFocus()
    heading.remove()
  })

  it('al cancelar, el foco vuelve a «Elegir PDF o Word»', () => {
    const value = { state: { phase: 'reading' } as AutoImportState, start: vi.fn(), cancel: vi.fn(), consume: vi.fn() }
    const view = (state: AutoImportState) => (
      <AutoImportContext.Provider value={{ ...value, state }}>
        <UploadCard catalog={CATALOG} />
      </AutoImportContext.Provider>
    )
    const { rerender } = render(view({ phase: 'reading' }))
    rerender(view({ phase: 'idle' }))
    expect(screen.getByRole('button', { name: 'Elegir PDF o Word' })).toHaveFocus()
  })

  it('la nota de privacidad va en texto de cuerpo, no en el pequeño', () => {
    renderCard({ phase: 'idle' })
    const note = screen.getByText(/Sube solo dietas sin datos personales/)
    expect(note.className).toContain('text-body')
    expect(note.className).not.toContain('text-label')
  })
})
