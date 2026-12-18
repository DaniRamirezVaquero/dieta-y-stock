import type { ReactNode } from 'react'

type InfoBlockProps = { title: string; children: ReactNode; where: string }

// Un dato informativo de «Así queda»: qué es y dónde se cambia (si hay que cambiarlo).
export function InfoBlock({ title, children, where }: InfoBlockProps) {
  return (
    <section className="flex flex-col gap-1.5 rounded-inner bg-secondary p-3">
      <h3 className="text-body font-[650]">{title}</h3>
      {children}
      <p className="text-label font-normal text-muted-foreground">{where}</p>
    </section>
  )
}
