import { FileUp, RotateCw, TriangleAlert } from 'lucide-react'
import { useEffect, useId, useRef } from 'react'
import { ProgressBar } from '@/components/ProgressBar'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import { ConfirmCancelImport } from '@/import/ConfirmCancelImport'
import { ImportProgressList } from '@/import/ImportProgressList'
import { useAutoImport } from '@/import/useAutoImport'
import { useElapsed } from '@/import/useElapsed'
import type { Catalog } from '@/lib/dietImport'
import { cancelDetail, currentPhase, missingText } from '@/lib/dietImportProgress'

const ACCEPT = '.pdf,.docx,.json,application/pdf,application/json,application/vnd.openxmlformats-officedocument.wordprocessingml.document'
export const PASTE_SECTION_ID = 'con-copiar-y-pegar'

function goToPaste(event: { preventDefault(): void }) {
  event.preventDefault()
  const target = document.getElementById(PASTE_SECTION_ID)
  // El enlace plegado se abre al llegar.
  if (target?.getAttribute('aria-expanded') === 'false') target.click()
  target?.focus({ preventScroll: true })
  target?.scrollIntoView?.({ block: 'start' })
}

// «Sube la dieta»: elegir el archivo, seguir el progreso y ver el motivo si falla. La conduce el proveedor, no esta pantalla.
type UploadCardProps = {
  catalog: Catalog
  // Un .json no pasa por Gemini: su texto va directo a la revisión (o al cuadro de pegar si no es válido).
  onJsonFile?: (text: string) => void
}

const isJsonFile = (file: File): boolean => /\.json$/i.test(file.name) || file.type === 'application/json'

export function UploadCard({ catalog, onJsonFile }: UploadCardProps) {
  const { state, start, cancel, consume, resume, retrySame } = useAutoImport()
  const elapsed = useElapsed(state.phase === 'idle' ? undefined : state.startedAt)
  const inputRef = useRef<HTMLInputElement>(null)
  const pickRef = useRef<HTMLButtonElement>(null)
  const retryRef = useRef<HTMLButtonElement>(null)
  const previousPhase = useRef(state.phase)
  const noteId = useId()
  const dailyId = useId()
  const titleRef = useRef<HTMLHeadingElement>(null)

  // El botón que tenía el foco desaparece al cambiar de estado: el foco pasa al principal del estado nuevo.
  useEffect(() => {
    const before = previousPhase.current
    previousPhase.current = state.phase
    if (state.phase === 'failed') (retryRef.current ?? titleRef.current)?.focus()
    // «Reintentar» hace desaparecer el botón con el foco: pasa al título del estado nuevo.
    else if (before === 'failed' && (state.phase === 'reading' || state.phase === 'working')) titleRef.current?.focus()
    else if (state.phase === 'idle' && before !== 'idle') pickRef.current?.focus()
  }, [state.phase])

  function handleFile(file: File | undefined) {
    if (file && isJsonFile(file) && onJsonFile) void file.text().then(onJsonFile)
    else if (file) start(file, catalog)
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
    const phases = state.phases ?? []
    const current = currentPhase(phases)
    return (
      <Card>
        <CardTitle ref={titleRef} tabIndex={-1} className="focus:outline-none">
          Importando la dieta
        </CardTitle>
        {state.fileName && <p className="text-body [overflow-wrap:anywhere] text-muted-foreground">{state.fileName}</p>}
        <p className="flex flex-wrap items-baseline justify-between gap-x-2 text-body">
          <span role="status">{state.phase === 'working' && state.waiting ? 'Esperando turno de Gemini…' : (current?.label ?? 'Leyendo el documento')}</span>
          {elapsed && (
            <span className="tabular-nums text-muted-foreground">
              {elapsed} · suele tardar 1–3 min
            </span>
          )}
        </p>
        {phases.length > 0 && <ImportProgressList phases={phases} />}
        <ProgressBar label="Progreso de la importación" done={working ? state.done : undefined} total={working ? state.total : undefined} />
        <CardDescription>Puedes cambiar de pantalla: te avisamos al terminar. No cierres la app.</CardDescription>
        <ConfirmCancelImport detail={cancelDetail(phases)} onConfirm={cancel} />
      </Card>
    )
  }

  if (state.phase === 'failed') {
    const kind = state.kind ?? 'transient'
    const daily = kind === 'daily'
    const phases = state.phases ?? []
    const missing = missingText(phases)
    // Casi todos los fallos que no son del archivo proponen copiar y pegar: se ofrece un salto directo a esa sección.
    const suggestsPaste = daily || kind === 'unavailable' || /copiar y pegar/i.test(state.message)
    const title = daily
      ? 'Gemini no puede más por hoy'
      : kind === 'file'
        ? 'No se ha podido leer el archivo'
        : kind === 'unavailable'
          ? 'Gemini no puede importar esta dieta'
          : state.canResume
            ? 'Falta una parte de la dieta'
            : 'No se ha podido leer'
    const fileNote = kind === 'transient' ? 'El archivo está bien.' : null
    const choose = (primary: boolean) => (
      <Button
        ref={primary ? retryRef : undefined}
        type="button"
        variant={primary ? 'default' : 'outline'}
        onClick={() => {
          consume()
          inputRef.current?.click()
        }}
      >
        <FileUp strokeWidth={1.9} aria-hidden />
        Elegir otro archivo
      </Button>
    )
    return (
      <Card>
        {picker}
        <CardTitle ref={titleRef} tabIndex={-1} className="focus:outline-none">
          {title}
        </CardTitle>
        {state.fileName && <p className="text-body [overflow-wrap:anywhere] text-muted-foreground">{state.fileName}</p>}
        <div role="alert" className="flex gap-2 rounded-card bg-warning-soft p-3 text-body text-warning-foreground">
          <TriangleAlert className="mt-0.5 size-5 shrink-0" strokeWidth={1.9} aria-hidden />
          <div className="flex min-w-0 flex-col gap-1">
            <p>{state.message}</p>
            {fileNote && <p>{fileNote}</p>}
            {state.canResume && missing && <p>{missing} Lo demás está leído y guardado.</p>}
          </div>
        </div>
        {phases.length > 1 && <ImportProgressList phases={phases} />}
        {state.canResume && (
          <>
            <Button ref={retryRef} type="button" onClick={resume}>
              <RotateCw strokeWidth={1.9} aria-hidden />
              Reintentar solo lo que falta
            </Button>
            <p className="text-body text-muted-foreground">No se vuelve a leer lo que ya está leído.</p>
          </>
        )}
        {state.canRetrySame && (
          <Button ref={state.canResume ? undefined : retryRef} type="button" variant={state.canResume ? 'outline' : 'default'} onClick={retrySame}>
            <RotateCw strokeWidth={1.9} aria-hidden />
            Reintentar con el mismo archivo
          </Button>
        )}
        {daily && (
          <>
            <Button type="button" disabled aria-describedby={dailyId}>
              <RotateCw strokeWidth={1.9} aria-hidden />
              Reintentar
            </Button>
            <p id={dailyId} className="text-body text-muted-foreground">
              Hoy no quedan peticiones de Gemini. Vuelve mañana o hazlo a mano.
            </p>
          </>
        )}
        {kind === 'file' || kind === 'transient' ? choose(!state.canResume && !state.canRetrySame) : null}
        {suggestsPaste && (
          <a href={`#${PASTE_SECTION_ID}`} onClick={goToPaste} className="flex min-h-11 items-center text-body text-primary underline underline-offset-4">
            Hazlo a mano con Gemini o ChatGPT
          </a>
        )}
        {(daily || kind === 'unavailable') && (
          <Button type="button" variant="ghost" onClick={consume}>
            Descartar
          </Button>
        )}
      </Card>
    )
  }

  return (
    <Card>
      {picker}
      <CardTitle>Sube la dieta</CardTitle>
      <CardDescription>PDF o Word, hasta 10 MB: la app lo lee con Gemini y te deja revisarla. Un .json se revisa directamente.</CardDescription>
      <Button
        ref={pickRef}
        type="button"
        // Con el catálogo vacío el botón principal del paso es el de cargarlo.
        variant={catalog.foods.length === 0 ? 'outline' : 'default'}
        aria-describedby={noteId} disabled={state.phase !== 'idle'} onClick={() => inputRef.current?.click()}>
        <FileUp strokeWidth={1.9} aria-hidden />
        Elegir PDF, Word o JSON
      </Button>
      <p id={noteId} className="text-body text-muted-foreground">
        El texto se envía a Gemini (Google). Sube solo dietas sin datos personales.
      </p>
    </Card>
  )
}
