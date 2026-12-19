import { cn } from '@/lib/utils'

type HouseholdRowProps = {
  name: string
  // «Mercadona», «En la lista · 2 packs»…
  subtitle: string
  have: boolean
  busy: boolean
  onChange: (have: boolean) => void
}

const OPTIONS = [
  { have: true, label: 'Hay' },
  { have: false, label: 'No hay' },
] as const

// Un producto de casa: su nombre (baja de línea si es largo) y el «Hay / No hay» a la derecha.
export function HouseholdRow({ name, subtitle, have, busy, onChange }: HouseholdRowProps) {
  return (
    <li className="flex min-h-14 items-center gap-3 rounded-card bg-card px-3 py-2 shadow-recipiente dark:ring-1 dark:ring-border">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="break-words text-body font-[650]">{name}</span>
        <span className="text-label font-normal text-muted-foreground">{subtitle}</span>
      </span>
      <div role="group" aria-label={`¿Hay ${name}?`} className="flex shrink-0 gap-0.5 rounded-control bg-secondary p-0.5 dark:bg-background">
        {OPTIONS.map((option) => (
          <button
            key={option.label}
            type="button"
            aria-pressed={have === option.have}
            aria-label={`${option.label}: ${name}`}
            disabled={busy}
            onClick={() => have !== option.have && onChange(option.have)}
            className={cn(
              'min-h-11 min-w-11 rounded-inner px-2.5 text-sm font-[650] whitespace-nowrap text-muted-foreground outline-offset-2 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring disabled:opacity-60',
              have === option.have && (option.have ? 'bg-card text-foreground shadow-elegido dark:bg-secondary' : 'bg-warning-soft text-warning-foreground'),
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
    </li>
  )
}
