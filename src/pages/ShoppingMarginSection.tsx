import { ChevronRight } from 'lucide-react'
import { useEffect, useId, useRef, useState, type FormEvent, type SyntheticEvent } from 'react'
import { Field } from '@/components/Field'
import { CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { fetchShoppingMargin, setShoppingMargin } from '@/lib/household'
import { SHOPPING_MARGIN_DEFAULT, SHOPPING_MARGIN_MAX } from '@/lib/shoppingList'

// Margen de la compra: lo puede cambiar cualquier miembro (es un ajuste de la compra, no de la casa).
export function ShoppingMarginSection({ householdId, initialOpen = false }: { householdId: string; initialOpen?: boolean }) {
  const errorId = useId()
  const [text, setText] = useState(String(SHOPPING_MARGIN_DEFAULT))
  const [saved, setSaved] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [open, setOpen] = useState(initialOpen)
  const ref = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    if (initialOpen) ref.current?.scrollIntoView?.({ block: 'center' })
  }, [initialOpen])

  useEffect(() => {
    let ignore = false
    void fetchShoppingMargin(householdId).then(({ data }) => {
      if (ignore || data === null) return
      setText(String(data))
    })
    return () => {
      ignore = true
    }
  }, [householdId])

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaved(null)
    const value = Number(text)
    setSaving(true)
    const result = await setShoppingMargin(householdId, text.trim() === '' ? Number.NaN : value)
    setSaving(false)
    if (result.error) {
      setError(result.error.message)
      return
    }
    setError(null)
    setSaved(result.data)
  }

  return (
    <details ref={ref} open={open} className="group" onToggle={(event: SyntheticEvent<HTMLDetailsElement>) => setOpen(event.currentTarget.open)}>
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 rounded-inner px-1 focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1"><b className="block">Margen de compra</b><small className="block text-label text-muted-foreground">Se compra un poco más de lo justo</small></span>
        <span className="text-body font-[650] tabular-nums">{text} %</span>
        <ChevronRight aria-hidden className="size-4 text-muted-foreground transition-transform group-open:rotate-90" />
      </summary>
      {open && <form onSubmit={handleSave} className="flex flex-col gap-3 border-t border-border pt-3">
      <CardTitle>Margen de compra</CardTitle>
      <Field
        label="Comprar un poco más de lo justo (%)"
        hint={`Entre 0 y ${SHOPPING_MARGIN_MAX}. Con 0 la lista pide justo lo que marca el plan.`}
        inputMode="numeric"
        className="h-11 tabular-nums"
        errorId={error ? errorId : undefined}
        value={text}
        onChange={(event) => {
          setText(event.target.value)
          setSaved(null)
        }}
      />
      {error && (
        <p id={errorId} role="alert" className="text-body text-destructive">
          {error}
        </p>
      )}
      {saved !== null && (
        <p role="status" className="text-body text-muted-foreground">
          Margen guardado: {saved} %.
        </p>
      )}
      <Button type="submit" variant="outline" disabled={saving} className="min-h-11 self-start">
        {saving ? 'Guardando…' : 'Guardar margen'}
      </Button>
      </form>}
    </details>
  )
}
