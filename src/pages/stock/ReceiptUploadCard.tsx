import { FileUp, TriangleAlert } from 'lucide-react'
import { useEffect, useId, useRef } from 'react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import { ROUTES } from '@/routes/paths'

const ACCEPT = '.pdf,application/pdf'

type ReceiptUploadCardProps = {
  reading: boolean
  // Motivo del último fallo; null si no ha fallado nada.
  message: string | null
  onFile: (file: File) => void
}

// «Sube el ticket»: elegir el PDF, ver que se está leyendo y, si falla, el motivo y la salida a mano.
export function ReceiptUploadCard({ reading, message, onFile }: ReceiptUploadCardProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const pickRef = useRef<HTMLButtonElement>(null)
  const noteId = useId()
  const messageId = useId()

  // El botón que tenía el foco desaparece al leer: al volver (por un fallo) el foco vuelve al principal.
  useEffect(() => {
    if (!reading && message) pickRef.current?.focus()
  }, [reading, message])

  const picker = (
    <input
      ref={inputRef}
      type="file"
      hidden
      accept={ACCEPT}
      aria-label="PDF del ticket"
      onChange={(event) => {
        const file = event.target.files?.[0]
        if (file) onFile(file)
        event.target.value = ''
      }}
    />
  )

  return (
    <Card>
      {picker}
      <CardTitle>{reading ? 'Leyendo el ticket…' : 'Sube el ticket'}</CardTitle>
      {/* Regiones vivas siempre montadas: lo que aparece dentro (la lectura, el fallo) se anuncia. */}
      <p role="status" className="sr-only">
        {reading ? 'Leyendo el ticket…' : ''}
      </p>
      <div role="alert" className="empty:hidden">
        {message && (
          <div id={messageId} className="flex gap-2 rounded-card bg-warning-soft p-3 text-body text-warning-foreground">
            <TriangleAlert className="mt-0.5 size-5 shrink-0" strokeWidth={1.9} aria-hidden />
            <p>{message}</p>
          </div>
        )}
      </div>
      {!reading && !message && <CardDescription>El PDF del ticket digital que te llega por correo.</CardDescription>}
      {!reading && (
        <Button ref={pickRef} type="button" aria-describedby={message ? `${messageId} ${noteId}` : noteId} onClick={() => inputRef.current?.click()}>
          <FileUp strokeWidth={1.9} aria-hidden />
          {message ? 'Elegir otro PDF' : 'Elegir PDF del ticket'}
        </Button>
      )}
      {!reading && message && (
        <Link to={ROUTES.newStock} className="flex min-h-11 items-center text-body text-primary underline underline-offset-4">
          Añadir a mano
        </Link>
      )}
      {!reading && (
        <p id={noteId} className="text-body text-muted-foreground">
          Desde Gmail también puedes usar Compartir → Dieta y Stock.
        </p>
      )}
    </Card>
  )
}
