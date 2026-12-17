import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { NOTICE_MS } from '@/components/FloatingNotice'
import { ROUTES } from '@/routes/paths'
import { foodNoticeText, type FoodNotice } from './foodNotice'

type FoodNoticeBarProps = { notice: FoodNotice | null; onDismiss: () => void }

// Aviso flotante sobre la barra inferior (como `FloatingNotice`, pero con el enlace «Añadir otro»). Se cierra solo a
// los 6 s salvo mientras el enlace tiene el foco. El `role="status"` va siempre montado para que se anuncie al aparecer.
export function FoodNoticeBar({ notice, onDismiss }: FoodNoticeBarProps) {
  const [held, setHeld] = useState(false)
  const dismiss = useRef(onDismiss)
  useEffect(() => {
    dismiss.current = onDismiss
  })
  useEffect(() => {
    if (notice === null || held) return
    const timer = window.setTimeout(() => dismiss.current(), NOTICE_MS)
    return () => window.clearTimeout(timer)
  }, [notice, held])

  return (
    <div role="status" className="sticky bottom-24 z-10 mt-3 empty:hidden">
      {notice && (
        <p className="flex min-h-12 flex-wrap items-center justify-between gap-x-3 rounded-card bg-card px-3 py-1 text-body shadow-flotante dark:ring-1 dark:ring-border">
          <span className="py-2">{foodNoticeText(notice)}</span>
          {notice.kind === 'created' && (
            <Link
              to={ROUTES.newFood}
              onFocus={() => setHeld(true)}
              onBlur={() => setHeld(false)}
              className="inline-flex min-h-11 items-center font-[650] text-primary underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
            >
              Añadir otro
            </Link>
          )}
        </p>
      )}
    </div>
  )
}
