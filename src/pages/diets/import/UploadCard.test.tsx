import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { AutoImportContext, type AutoImportState } from '@/import/autoImportContext'
import { CATALOG } from '@/lib/dietTestKit'
import { UploadCard } from './UploadCard'

function renderCard(state: AutoImportState) {
  const value = { state, start: vi.fn(), cancel: vi.fn(), consume: vi.fn(), resume: vi.fn(), retrySame: vi.fn() }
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
    expect(screen.getByRole('button', { name: 'Elegir PDF, Word o JSON' })).toBeEnabled()
    expect(screen.getByText(/Sube solo dietas sin datos personales/)).toBeInTheDocument()
  })

  it('al elegir un archivo arranca la importación con el catálogo', async () => {
    const value = renderCard({ phase: 'idle' })
    const file = new File(['x'], 'dieta.pdf', { type: 'application/pdf' })
    await userEvent.upload(screen.getByLabelText('Archivo de la dieta'), file)
    expect(value.start).toHaveBeenCalledWith(file, CATALOG)
  })

  it('leyendo: barra indeterminada, nombre del archivo y tiempo transcurrido', () => {
    renderCard({ phase: 'reading', fileName: 'Dieta_demo.pdf', startedAt: Date.now() - 72_000, phases: [{ id: 'outline', label: 'Leyendo el documento', status: 'active' }] })
    expect(screen.getByRole('status')).toHaveTextContent('Leyendo el documento')
    expect(screen.getByText('Dieta_demo.pdf')).toBeInTheDocument()
    expect(screen.getByText(/^1:12 · suele tardar/)).toBeInTheDocument()
    expect(screen.getByRole('progressbar')).not.toHaveAttribute('aria-valuenow')
  })

  it('trabajando: fases de usuario, no «3 de 7 trozos»', () => {
    renderCard({
      phase: 'working',
      done: 3,
      total: 7,
      waiting: false,
      phases: [
        { id: 'outline', label: 'Leyendo el documento', status: 'done' },
        { id: 'week-1', label: 'Semana 1', status: 'done' },
        { id: 'week-2', label: 'Semana 2', status: 'active' },
        { id: 'rest', label: 'Completando platos y alimentos', status: 'pending' },
      ],
    })
    expect(screen.getByRole('status')).toHaveTextContent('Semana 2')
    expect(screen.queryByText(/3 de 7/)).not.toBeInTheDocument()
    const items = screen.getAllByRole('listitem')
    expect(items).toHaveLength(4)
    expect(items[2]).toHaveAttribute('aria-current', 'step')
    expect(items[0]).toHaveTextContent('hecho')
    expect(items[3]).toHaveTextContent('pendiente')
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '3')
  })

  it('esperando turno de Gemini', () => {
    renderCard({ phase: 'working', done: 1, total: 7, waiting: true })
    expect(screen.getByRole('status')).toHaveTextContent('Esperando turno de Gemini…')
  })

  it('cancelar pregunta antes, dice qué se pierde y «Seguir esperando» no cancela', async () => {
    const value = renderCard({
      phase: 'working',
      done: 2,
      total: 7,
      waiting: false,
      phases: [
        { id: 'outline', label: 'Leyendo el documento', status: 'done' },
        { id: 'week-1', label: 'Semana 1', status: 'done' },
        { id: 'week-2', label: 'Semana 2', status: 'active' },
      ],
    })
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar importación' }))
    expect(value.cancel).not.toHaveBeenCalled()
    expect(screen.getByRole('group')).toHaveTextContent('¿Cancelar la importación?')
    expect(screen.getByRole('group')).toHaveTextContent('semana 1')
    expect(screen.getByRole('group')).toHaveTextContent('el cupo que ya se ha usado')
    expect(screen.getByRole('button', { name: 'Seguir esperando' })).toHaveFocus()
    await userEvent.click(screen.getByRole('button', { name: 'Seguir esperando' }))
    expect(value.cancel).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Cancelar importación' })).toHaveFocus()
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar importación' }))
    await userEvent.click(within(screen.getByRole('group')).getByRole('button', { name: 'Cancelar importación' }))
    expect(value.cancel).toHaveBeenCalledTimes(1)
  })

  it('Escape cierra la pregunta sin cancelar', async () => {
    const value = renderCard({ phase: 'reading' })
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar importación' }))
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('group')).not.toBeInTheDocument()
    expect(value.cancel).not.toHaveBeenCalled()
  })

  it('fallo con trozos buenos: dice qué falta y «Reintentar solo lo que falta» los conserva', async () => {
    const value = renderCard({
      phase: 'failed',
      message: 'Gemini no responde ahora mismo. Vuelve a probar en unos minutos o usa copiar y pegar.',
      partialJson: null,
      kind: 'transient',
      canResume: true,
      canRetrySame: true,
      fileName: 'Dieta_demo.pdf',
      phases: [
        { id: 'outline', label: 'Leyendo el documento', status: 'done' },
        { id: 'week-1', label: 'Semana 1', status: 'done' },
        { id: 'week-2', label: 'Semana 2', status: 'failed' },
      ],
    })
    expect(screen.getByRole('heading', { name: 'Falta una parte de la dieta' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Falta: Semana 2. Lo demás está leído y guardado.')
    const resume = screen.getByRole('button', { name: 'Reintentar solo lo que falta' })
    expect(resume).toHaveFocus()
    expect(resume.className).toContain('bg-primary')
    await userEvent.click(resume)
    expect(value.resume).toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar con el mismo archivo' }))
    expect(value.retrySame).toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Elegir otro archivo' })).toBeInTheDocument()
  })

  it('fallo que no es del archivo: «Reintentar con el mismo archivo» principal y «Elegir otro archivo»', async () => {
    const value = renderCard({ phase: 'failed', message: 'Gemini no responde ahora mismo.', partialJson: null, kind: 'transient', canRetrySame: true })
    expect(screen.getByRole('alert')).toHaveTextContent('El archivo está bien.')
    const same = screen.getByRole('button', { name: 'Reintentar con el mismo archivo' })
    expect(same).toHaveFocus()
    expect(same.className).toContain('bg-primary')
    expect(screen.queryByRole('button', { name: 'Reintentar solo lo que falta' })).not.toBeInTheDocument()
    await userEvent.click(same)
    expect(value.retrySame).toHaveBeenCalled()
  })

  it('fallo del archivo: solo «Elegir otro archivo», sin reintentos', () => {
    renderCard({ phase: 'failed', message: 'No encontramos ninguna comida en este PDF.', partialJson: null, kind: 'file' })
    expect(screen.getByRole('button', { name: 'Elegir otro archivo' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Reintentar/ })).not.toBeInTheDocument()
  })

  it('cupo diario agotado: «Reintentar» desactivado, sin inventar la hora, y salida a mano', async () => {
    const value = renderCard({
      phase: 'failed',
      message: 'Hoy ya se ha usado todo el cupo gratuito de Gemini. Prueba mañana o usa copiar y pegar.',
      partialJson: null,
      kind: 'daily',
    })
    expect(screen.getByRole('heading', { name: 'Gemini no puede más por hoy' })).toBeInTheDocument()
    const retry = screen.getByRole('button', { name: 'Reintentar' })
    expect(retry).toBeDisabled()
    expect(retry).toHaveAccessibleDescription(/Vuelve mañana/)
    expect(screen.queryByText(/\d{1,2}:\d{2}/)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Hazlo a mano con Gemini o ChatGPT' })).toHaveAttribute('href', '#con-copiar-y-pegar')
    expect(screen.queryByRole('button', { name: 'Elegir otro archivo' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Descartar' }))
    expect(value.consume).toHaveBeenCalled()
  })

  it('al reintentar, el foco pasa al título porque el botón desaparece', () => {
    const base = { start: vi.fn(), cancel: vi.fn(), consume: vi.fn(), resume: vi.fn(), retrySame: vi.fn() }
    const view = (state: AutoImportState) => (
      <AutoImportContext.Provider value={{ ...base, state }}>
        <UploadCard catalog={CATALOG} />
      </AutoImportContext.Provider>
    )
    const { rerender } = render(view({ phase: 'failed', message: 'Gemini no responde.', partialJson: null, canResume: true }))
    rerender(view({ phase: 'working', done: 0, total: 0, waiting: false }))
    expect(screen.getByRole('heading', { name: 'Importando la dieta' })).toHaveFocus()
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
    await userEvent.click(screen.getByRole('link', { name: 'Hazlo a mano con Gemini o ChatGPT' }))
    expect(heading).toHaveFocus()
    heading.remove()
  })

  it('al cancelar, el foco vuelve a «Elegir PDF, Word o JSON»', () => {
    const value = { state: { phase: 'reading' } as AutoImportState, start: vi.fn(), cancel: vi.fn(), consume: vi.fn(), resume: vi.fn(), retrySame: vi.fn() }
    const view = (state: AutoImportState) => (
      <AutoImportContext.Provider value={{ ...value, state }}>
        <UploadCard catalog={CATALOG} />
      </AutoImportContext.Provider>
    )
    const { rerender } = render(view({ phase: 'reading' }))
    rerender(view({ phase: 'idle' }))
    expect(screen.getByRole('button', { name: 'Elegir PDF, Word o JSON' })).toHaveFocus()
  })

  it('la nota de privacidad va en texto de cuerpo, no en el pequeño', () => {
    renderCard({ phase: 'idle' })
    const note = screen.getByText(/Sube solo dietas sin datos personales/)
    expect(note.className).toContain('text-body')
    expect(note.className).not.toContain('text-label')
  })
})
