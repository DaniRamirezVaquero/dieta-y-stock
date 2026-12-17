import { FileUp, TriangleAlert } from 'lucide-react'
import { useEffect, useId, useRef } from 'react'
import { ProgressBar } from '@/components/ProgressBar'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import { useAutoImport } from '@/import/useAutoImport'
import type { Catalog } from '@/lib/dietImport'

const ACCEPT = '.pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document'
export const PASTE_SECTION_ID = 'con-copiar-y-pegar'

function goToPaste(event: { preventDefault(): void }) {
  event.preventDefault()
  const target = document.getElementById(PASTE_SECTION_ID)
  target?.focus({ preventScroll: true })
  target?.scrollIntoView?.({ block: 'start' })
}

// «Sube la dieta»: elegir el archivo, seguir el progreso y ver el motivo si falla. La conduce el proveedor, no esta pantalla.
export function UploadCard({ catalog }: { catalog: Catalog }) {
  const { state, start, cancel, consume } = useAutoImport()
  const inputRef = useRef<HTMLInputElement>(null)
  const pickRef = useRef<HTMLButtonElement>(null)
  const retryRef = useRef<HTMLButtonElement>(null)
  const previousPhase = useRef(state.phase)
  const noteId = useId()

  // El botón que tenía el foco desaparece al cambiar de estado: el foco pasa al principal del estado nuevo.
  useEffect(() => {
    const before = previousPhase.current
    previousPhase.current = state.phase
    if (state.phase === 'failed') retryRef.current?.focus()
    else if (state.phase === 'idle' && before !== 'idle') pickRef.current?.focus()
  }, [state.phase])

  function handleFile(file: File | undefined) {
    if (file) start(file, catalog)
    if (inputRef.current) inputRef.current.value = ''
  }

  const picker = (
    <input
      ref={inputRef}
      type="file"
      hidden
      accept={ACCEPT}
      aria-label="Archivo de la dieta"
      onChange={(event) => handleFile(event.target.files?.[0])}
    />
  )

  if (state.phase === 'reading' || state.phase === 'working') {
    const working = state.phase === 'working'
    return (
      <Card>
        <CardTitle>Sube la dieta</CardTitle>
        <p className="flex items-center justify-between gap-2 text-body">
          <span role="status">{working ? (state.waiting ? 'Esperando respuesta…' : 'Preparando las comidas…') : 'Leyendo el documento…'}</span>
          {working && (
            <span className="tabular-nums">
              {state.done} de {state.total}
            </span>
          )}
        </p>
        <ProgressBar label="Progreso de la importación" done={working ? state.done : undefined} total={working ? state.total : undefined} />
        <CardDescription>Tarda 1–3 min. Puedes cambiar de pantalla, pero no cierres la app.</CardDescription>
        <Button type="button" variant="outline" onClick={cancel}>
          Cancelar
        </Button>
      </Card>
    )
  }

  if (state.phase === 'failed') {
    // Casi todos los fallos que no son del archivo proponen copiar y pegar: se ofrece un salto directo a esa sección.
    const suggestsPaste = /copiar y pegar/i.test(state.message)
    return (
      <Card>
        {picker}
        <CardTitle>Sube la dieta</CardTitle>
        <div role="alert" className="flex gap-2 rounded-card bg-warning-soft p-3 text-body text-warning-foreground">
          <TriangleAlert className="mt-0.5 size-5 shrink-0" strokeWidth={1.9} aria-hidden />
          <p>{state.message}</p>
        </div>
        <Button
          ref={retryRef}
          type="button"
          onClick={() => {
            consume()
            inputRef.current?.click()
          }}
        >
          <FileUp strokeWidth={1.9} aria-hidden />
          Elegir otro archivo
        </Button>
        {suggestsPaste && (
          <a href={`#${PASTE_SECTION_ID}`} onClick={goToPaste} className="flex min-h-11 items-center text-body text-primary underline underline-offset-4">
            Ir a «Con copiar y pegar»
          </a>
        )}
      </Card>
    )
  }

  return (
    <Card>
      {picker}
      <CardTitle>Sube la dieta</CardTitle>
      <CardDescription>PDF o Word, hasta 10 MB. La app lo lee con Gemini y te deja revisarla.</CardDescription>
      <Button
        ref={pickRef}
        type="button"
        // Con el catálogo vacío el botón principal del paso es el de cargarlo.
        variant={catalog.foods.length === 0 ? 'outline' : 'default'}
        aria-describedby={noteId} disabled={state.phase !== 'idle'} onClick={() => inputRef.current?.click()}>
        <FileUp strokeWidth={1.9} aria-hidden />
        Elegir PDF o Word
      </Button>
      <p id={noteId} className="text-body text-muted-foreground">
        El texto se envía a Gemini (Google). Sube solo dietas sin datos personales.
      </p>
    </Card>
  )
}
