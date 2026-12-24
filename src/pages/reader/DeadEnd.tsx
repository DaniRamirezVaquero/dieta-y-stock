import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { BrandMark } from '@/components/BrandMark'
import { Card } from '@/components/ui/card'

type DeadEndProps = { icon: LucideIcon; title: string; children: ReactNode; action?: ReactNode }

// Pantallas sin salida del enlace y del acceso del nutricionista: la marca y una tarjeta que dice qué ha pasado.
export function DeadEnd({ icon: Icon, title, children, action }: DeadEndProps) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col px-4 pt-16 pb-6 md:max-w-[512px] md:justify-center md:pt-6">
      <BrandMark />
      <Card className="md:gap-3.5 md:p-6">
        <span className="flex size-11 items-center justify-center rounded-inner bg-secondary">
          <Icon className="size-5" strokeWidth={1.9} aria-hidden />
        </span>
        <h1 className="text-display break-words">{title}</h1>
        <p className="break-words text-muted-foreground">{children}</p>
        {action}
      </Card>
    </main>
  )
}
