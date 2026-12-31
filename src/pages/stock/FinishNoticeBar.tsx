import type { Ref } from 'react'
import { FloatingNotice } from '@/components/FloatingNotice'
import type { FinishNotice } from './useFinish'

// El aviso de `useFinish`: lo hecho (con «Deshacer» si lo hay) o el fallo, que no se cierra solo.
export function FinishNoticeBar({ notice, onDismiss, ref }: { notice: FinishNotice | null; onDismiss: () => void; ref?: Ref<HTMLDivElement> }) {
  return (
    <FloatingNotice ref={ref} message={notice && !notice.failed ? notice.text : null} onUndo={notice?.onUndo} onDismiss={onDismiss}>
      {notice?.failed && (
        <p role="alert" className="rounded-card bg-card p-3 text-body text-destructive shadow-flotante dark:ring-1 dark:ring-border">
          {notice.text}
        </p>
      )}
    </FloatingNotice>
  )
}
