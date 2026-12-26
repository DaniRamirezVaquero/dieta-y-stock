import { useLocation } from 'react-router'

export type BackTarget = { to: string; label: string }
export type BackState = { back: BackTarget }

// «Volver» lleva a donde se estaba: quien enlaza manda `state={backFrom(...)}`; al entrar directo vale `fallback`.
export function useBackTarget(fallback: BackTarget): BackTarget {
  return (useLocation().state as Partial<BackState> | null)?.back ?? fallback
}

export const backFrom = (to: string, label: string): BackState => ({ back: { to, label } })
