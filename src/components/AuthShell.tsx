import { useEffect, useRef, type ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { BrandMark } from '@/components/BrandMark'
import { Card } from '@/components/ui/card'

// Las pantallas de antes de entrar: la marca arriba y una columna.
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col px-4 pt-16 pb-6">
      <BrandMark />
      {children}
    </main>
  )
}

// Tarjeta de un estado sin formulario (correo enviado, enlace caducado, hecho). Sustituye a lo que hubiera en la
// pantalla, así que se lleva el foco al título.
export function AuthNotice({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: ReactNode }) {
  const titleRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => titleRef.current?.focus({ preventScroll: true }), [])

  return (
    <AuthShell>
      <Card>
        <span className="flex size-11 items-center justify-center rounded-inner bg-secondary">
          <Icon className="size-5" strokeWidth={1.9} aria-hidden />
        </span>
        <h1 ref={titleRef} tabIndex={-1} className="text-display focus:outline-none">
          {title}
        </h1>
        {children}
      </Card>
    </AuthShell>
  )
}
