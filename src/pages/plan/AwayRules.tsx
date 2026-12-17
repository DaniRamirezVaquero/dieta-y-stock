import { Repeat } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { PersonDot } from '@/components/PersonDot'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { todayInMadrid } from '@/lib/dates'
import { fetchAwayRules, removeAwayRule } from '@/lib/plan'
import { ruleSummary, type AwayRule } from '@/lib/planAwayRules'
import type { PlanPerson } from '@/lib/planWeek'
import { AwayRuleForm } from './AwayRuleForm'
import { useOnOpenedByPerson } from '@/lib/useOnOpenedByPerson'

type AwayRulesProps = {
  householdId: string
  people: PlanPerson[]
  userId: string // quien usa la app
  isAdmin: boolean
  // Se llama tras guardar o quitar una regla, para recargar el plan.
  onChanged: () => void
}

type ListState =
  | { status: 'loading' }
  | { status: 'failed'; message: string }
  | { status: 'ready'; rules: AwayRule[] }

type RemoveRuleProps = { name: string; summary: string; busy: boolean; onConfirm: () => void }

// Quitar una regla no se deshace: se pregunta en la misma fila. El foco entra en «Cancelar» y vuelve a «Quitar».
function RemoveRule({ name, summary, busy, onConfirm }: RemoveRuleProps) {
  const [asking, setAsking] = useState(false)
  const wasAsking = useRef(false)
  const remove = useRef<HTMLButtonElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (asking) cancel.current?.focus()
    else if (wasAsking.current) remove.current?.focus()
    wasAsking.current = asking
  }, [asking])

  if (!asking) {
    return (
      <Button
        ref={remove}
        type="button"
        variant="outline"
        disabled={busy}
        aria-label={`Quitar la regla de ${name}: ${summary}`}
        onClick={() => setAsking(true)}
      >
        Quitar
      </Button>
    )
  }

  return (
    <div className="flex w-full flex-col gap-2 rounded-inner bg-secondary p-2.5">
      <p className="text-body">¿Quitar esta regla de {name}?</p>
      <div className="flex gap-2">
        <Button type="button" variant="destructive" className="flex-1" disabled={busy} onClick={onConfirm}>
          {busy ? 'Quitando…' : 'Sí, quitar'}
        </Button>
        <Button
          ref={cancel}
          type="button"
          variant="outline"
          className="flex-1"
          disabled={busy}
          onClick={() => setAsking(false)}
        >
          Cancelar
        </Button>
      </div>
    </div>
  )
}

// Reglas semanales de «fuera»: esas comidas salen fuera cada semana sin marcarlas una a una.
export function AwayRules({ householdId, people, userId, isAdmin, onChanged }: AwayRulesProps) {
  const today = todayInMadrid()
  const [open, setOpen] = useState(false)
  // El contenido se pinta al abrirla por primera vez (sus fechas ocultas chocaban con las de «Fuera varios días»)
  // y desde entonces se queda, para no perder lo elegido al plegarla.
  const [opened, setOpened] = useState(open)
  const [list, setList] = useState<ListState>({ status: 'loading' })
  const [version, setVersion] = useState(0)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const panel = useRef<HTMLDivElement>(null)
  const status = useRef<HTMLParagraphElement>(null)
  const busyRef = useRef(false)
  const panelId = useId()

  useOnOpenedByPerson(open, () => {
    // La tarjeta entera: enfocar el formulario se saltaba las reglas que ya hay.
    panel.current?.focus({ preventScroll: true })
    panel.current?.scrollIntoView?.({ block: 'nearest' })
  })

  useEffect(() => {
    if (!open) return
    let ignore = false
    fetchAwayRules(householdId).then(({ data, error }) => {
      if (ignore) return
      setList(data ? { status: 'ready', rules: data } : { status: 'failed', message: error.message })
    })
    return () => {
      ignore = true
    }
  }, [householdId, open, version])

  // El botón pulsado desaparece con su fila y el foco pasa al aviso. Va en un efecto: vacío está oculto
  // (empty:hidden) y un navegador no lo enfoca.
  useEffect(() => {
    if (message) status.current?.focus()
  }, [message])

  const refresh = () => setVersion((count) => count + 1)
  const editable = people.filter((person) => isAdmin || person.userId === userId)

  const remove = async (rule: AwayRule, name: string) => {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setMessage(null)
    setError(null)
    const result = await removeAwayRule(rule)
    busyRef.current = false
    setBusy(false)
    refresh()
    if (result.error) return setError(result.error.message)
    // La fila se va ya, sin esperar a la recarga: un segundo toque daría «Ya no existe».
    setList((current) =>
      current.status === 'ready' ? { ...current, rules: current.rules.filter((other) => other.id !== rule.id) } : current,
    )
    setMessage(`Quitada la regla de ${name}.`)
    onChanged()
  }

  // Solo las que siguen en marcha o están por empezar, y de personas que siguen en la casa.
  const rows =
    list.status === 'ready'
      ? list.rules.flatMap((rule) => {
          const person = people.find((candidate) => candidate.userId === rule.userId)
          return person && (rule.endsOn === null || rule.endsOn >= today) ? [{ rule, person }] : []
        })
      : []

  return (
    <section className="flex flex-col gap-3">
      <Button
        type="button"
        variant="outline"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          setOpen((now) => !now)
          setOpened(true)
        }}
      >
        <Repeat aria-hidden />
        Fuera cada semana
      </Button>
      <Card
        id={panelId}
        ref={panel}
        hidden={!open}
        tabIndex={-1}
        role="region"
        aria-label="Reglas de fuera cada semana"
        className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
      >
        {opened && (
          <>
            {list.status === 'loading' && <p className="text-body text-muted-foreground">Cargando las reglas…</p>}
            {list.status === 'failed' && (
              <div className="flex flex-col gap-2">
                <p role="alert" className="text-body text-destructive">
                  {list.message}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setList({ status: 'loading' })
                    refresh()
                  }}
                >
                  Reintentar
                </Button>
              </div>
            )}
            {list.status === 'ready' && rows.length === 0 && (
              <p className="text-body text-muted-foreground">Aún no hay reglas.</p>
            )}
            {rows.length > 0 && (
              <ul className="flex flex-col divide-y divide-border">
                {rows.map(({ rule, person }) => (
                  <li key={rule.id} className="flex flex-wrap items-center gap-3 py-2 first:pt-0">
                    <div className="flex min-w-0 flex-1 flex-col">
                      <PersonDot name={person.name} person={person.person} />
                      <span className="text-body text-muted-foreground tabular-nums">{ruleSummary(rule)}</span>
                    </div>
                    {(isAdmin || rule.userId === userId) && (
                      <RemoveRule
                        name={person.name}
                        summary={ruleSummary(rule)}
                        busy={busy}
                        onConfirm={() => void remove(rule, person.name)}
                      />
                    )}
                  </li>
                ))}
              </ul>
            )}
            <p role="alert" className="text-body text-destructive empty:hidden">
              {error}
            </p>
            <p ref={status} tabIndex={-1} role="status" className="text-body text-muted-foreground outline-none empty:hidden">
              {message}
            </p>
            {editable.length > 0 && (
              <div className="border-t border-border pt-3">
                <AwayRuleForm
                  householdId={householdId}
                  people={editable}
                  userId={userId}
                  onCreated={() => {
                    refresh()
                    onChanged()
                  }}
                />
              </div>
            )}
          </>
        )}
      </Card>
    </section>
  )
}
