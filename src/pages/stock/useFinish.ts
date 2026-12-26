import { useRef, useState } from 'react'
import type { Result } from '@/lib/result'

export const RELOAD_FAILED = 'Se ha guardado, pero no se ha podido recargar la lista. Recarga la pantalla antes de seguir.'

export type FinishNotice = { failed: boolean; text: string; onUndo?: () => void }

// «Se acabó» desde la lista del stock: guarda, recarga y lo cuenta. Una acción por fila a la vez.
export function useFinish(reload: () => Promise<boolean>) {
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set())
  const [notice, setNotice] = useState<FinishNotice | null>(null)
  // La comprobación va antes de cualquier await: dos toques seguidos no guardan dos veces.
  const running = useRef(new Set<string>())

  // `onUndo` solo para lo que se puede deshacer: el aviso lo ofrece si ha ido bien.
  // `done` puede calcularse al terminar (lo que de verdad salió). Se resuelve a true si se ha guardado.
  async function finish(key: string, done: string | (() => string), action: () => Promise<Result<null>>, onUndo?: () => void) {
    if (running.current.has(key)) return false
    running.current.add(key)
    setBusy(new Set(running.current))
    setNotice(null)
    const { error } = await action()
    const reloaded = error ? true : await reload()
    running.current.delete(key)
    setBusy(new Set(running.current))
    if (error) setNotice({ failed: true, text: error.message })
    else setNotice(reloaded ? { failed: false, text: typeof done === 'string' ? done : done(), onUndo } : { failed: true, text: RELOAD_FAILED })
    return !error
  }

  return { busy, notice, finish, tell: (text: string, failed = false, onUndo?: () => void) => setNotice({ failed, text, onUndo }), clear: () => setNotice(null) }
}
