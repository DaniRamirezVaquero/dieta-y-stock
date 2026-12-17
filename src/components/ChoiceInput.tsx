import { Check } from 'lucide-react'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

type ChoiceInputProps = { type: 'checkbox' | 'radio' } & Omit<ComponentProps<'input'>, 'type'>

// Casilla o radio nativos con el aspecto de DESIGN.md: borde de 2 px en tinta apagada (≥ 3:1 contra el recipiente,
// también en oscuro) y marca en el primario. El input sigue siendo el nativo: teclado y lectores no cambian.
export function ChoiceInput({ type, className, ...props }: ChoiceInputProps) {
  const isRadio = type === 'radio'
  return (
    <span className="relative flex size-[22px] shrink-0">
      <input
        type={type}
        className={cn(
          'peer size-full appearance-none border-2 border-muted-foreground bg-card transition-colors checked:border-primary checked:bg-primary disabled:opacity-50 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring',
          isRadio ? 'rounded-full' : 'rounded-check',
          className,
        )}
        {...props}
      />
      {isRadio ? (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 m-auto size-2 rounded-full bg-primary-foreground opacity-0 peer-checked:opacity-100"
        />
      ) : (
        <Check
          aria-hidden
          strokeWidth={3}
          className="pointer-events-none absolute inset-0 m-auto size-3.5 scale-50 text-primary-foreground opacity-0 transition-[opacity,scale] duration-200 ease-standard peer-checked:scale-100 peer-checked:opacity-100 motion-reduce:transition-none"
        />
      )}
    </span>
  )
}
