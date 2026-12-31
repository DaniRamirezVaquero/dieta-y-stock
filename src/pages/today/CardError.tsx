import { CircleAlert } from 'lucide-react'

// El error de una tarjeta plegada, en su cabecera.
export function CardError({ message }: { message: string }) {
  return (
    <span className="flex items-start gap-1.5 text-[13.5px] font-[650] text-destructive">
      <CircleAlert className="size-[18px] shrink-0" strokeWidth={1.9} aria-hidden />
      <span className="min-w-0 break-words">{message}</span>
    </span>
  )
}
