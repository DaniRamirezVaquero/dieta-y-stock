import { Copy, Share2 } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { copyText } from '@/lib/clipboard'
import { formatInviteCode } from '@/lib/household'

const COPY_FALLBACK_NOTICE = 'Mantén pulsado para copiar'

export function InviteCode({ code, copyTextLabel = false, centered = false }: { code: string; copyTextLabel?: boolean; centered?: boolean }) {
  const [notice, setNotice] = useState('')
  const canShare = typeof navigator.share === 'function'

  async function copyCode() {
    const outcome = await copyText(code)
    setNotice(outcome === 'copied' ? 'Copiado' : COPY_FALLBACK_NOTICE)
  }

  async function shareCode() {
    try {
      await navigator.share({ text: `Únete a mi casa en Dieta y Stock con el código ${formatInviteCode(code)}` })
    } catch {
      // Cancelar el panel de compartir no es un error.
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className={centered ? 'flex flex-col items-center gap-2' : 'flex items-center justify-between gap-2 rounded-inner bg-secondary py-2 pr-2 pl-3.5'}>
        <span className={centered ? 'text-[28px] leading-tight font-extrabold tracking-[0.18em] tabular-nums select-all' : 'text-quantity select-all'}>{formatInviteCode(code)}</span>
        {centered && <p className="text-label text-muted-foreground">Pásaselo a quien quieras invitar a la casa. Lo meterá al crear su cuenta.</p>}
        <div className="flex gap-2">
          {canShare && (
            <Button type="button" variant="outline" size="icon" aria-label="Compartir código" onClick={shareCode}>
              <Share2 strokeWidth={1.9} aria-hidden />
            </Button>
          )}
          <Button type="button" variant="outline" size={copyTextLabel ? 'default' : 'icon'} aria-label="Copiar código" onClick={copyCode}>
            <Copy strokeWidth={1.9} aria-hidden />{copyTextLabel && 'Copiar código'}
          </Button>
        </div>
      </div>
      <span role="status" className="sr-only">
        {notice}
      </span>
      {notice && (
        <p aria-hidden className="text-label text-muted-foreground">
          {notice}
        </p>
      )}
    </div>
  )
}
