import { Eye, EyeOff } from 'lucide-react'
import { useId, useState, type ComponentProps, type ReactNode } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

type FieldProps = {
  label: string
  hint?: string
  // id del mensaje de error del formulario; marca el campo como inválido y lo enlaza.
  errorId?: string
  // Error de este campo: se dice debajo de él.
  error?: string | undefined
  trailing?: ReactNode
} & Omit<ComponentProps<typeof Input>, 'id'>

export function Field({ label, hint, errorId, error, trailing, className, ...inputProps }: FieldProps) {
  const id = useId()
  const hintId = `${id}-hint`
  const ownErrorId = `${id}-error`
  const describedBy = [hint ? hintId : null, error ? ownErrorId : null, errorId].filter(Boolean).join(' ') || undefined

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Input
          id={id}
          aria-invalid={errorId || error ? true : undefined}
          aria-describedby={describedBy}
          className={trailing ? `pr-12 ${className ?? ''}` : className}
          {...inputProps}
        />
        {trailing && <div className="absolute inset-y-0 right-0 flex items-center">{trailing}</div>}
      </div>
      {error && (
        <p id={ownErrorId} role="alert" className="text-label font-normal text-destructive">
          {error}
        </p>
      )}
      {hint && (
        <p id={hintId} className="text-label font-normal text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  )
}

export function PasswordField(props: Omit<ComponentProps<typeof Field>, 'type' | 'trailing'>) {
  const [visible, setVisible] = useState(false)

  return (
    <Field
      {...props}
      type={visible ? 'text' : 'password'}
      trailing={
        <button
          type="button"
          aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
          aria-pressed={visible}
          onClick={() => setVisible((current) => !current)}
          className="flex size-11 items-center justify-center rounded-control text-muted-foreground outline-offset-2 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring"
        >
          {visible ? <EyeOff className="size-5" strokeWidth={1.9} aria-hidden /> : <Eye className="size-5" strokeWidth={1.9} aria-hidden />}
        </button>
      }
    />
  )
}
