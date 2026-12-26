import { Plus } from 'lucide-react'
import { Fragment, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { BackLink } from '@/components/BackLink'
import { OwnOptionsSkeleton } from '@/components/screenSkeletons'
import { PageHeader } from '@/components/PageHeader'
import { RowMenu } from '@/components/RowMenu'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import { MEAL_LABEL, MEAL_ORDER } from '@/lib/dietLabels'
import { deleteOwnOption, fetchOwnOptions, type OwnOption } from '@/lib/ownOption'
import { ownOptionPath, ROUTES } from '@/routes/paths'
import { OwnDeleteConfirm } from './OwnDeleteConfirm'
import { compositionText } from './ownText'
import { PlanLoadError } from '@/pages/plan/PlanLoadError'

const LOAD_ERROR = 'No hemos podido cargar las opciones propias. Vuelve a intentarlo en un momento.'

// Más › Opciones propias: lo que la casa añadió por su cuenta, por comida. Valen en todas las dietas.
export function OwnOptionsPage() {
  const auth = useAuth()
  const householdId = auth.status === 'signedIn' ? auth.membership?.householdId : undefined
  const [options, setOptions] = useState<OwnOption[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [asking, setAsking] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!householdId) return
    let ignore = false
    fetchOwnOptions(householdId).then(({ data }) => {
      if (ignore) return
      setFailed(data === null)
      if (data) setOptions(data)
    })
    return () => {
      ignore = true
    }
  }, [householdId, attempt])

  if (!householdId) return null

  async function remove(option: OwnOption) {
    if (!householdId) return
    setDeleting(true)
    setDeleteError(null)
    const result = await deleteOwnOption(householdId, option.id)
    setDeleting(false)
    if (result.error) {
      setDeleteError(result.error.message)
      return
    }
    setOptions((current) => current && current.filter((other) => other.id !== option.id))
    setAsking(null)
    setAnnouncement(`«${option.name}» borrada.`)
  }

  const count = options?.length ?? 0
  return (
    <>
      <BackLink to={ROUTES.more} label="Más" />
      <PageHeader title="Opciones propias" subtitle="De la casa, en todas las dietas" />
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
      {!options && !failed && <OwnOptionsSkeleton />}
      {failed && (
        <PlanLoadError
          message={LOAD_ERROR}
          onRetry={() => {
            setFailed(false)
            setAttempt((current) => current + 1)
          }}
        />
      )}
      {options && count === 0 && (
        <Card>
          <CardTitle>Aún no tenéis opciones propias</CardTitle>
          <CardDescription>
            Se crean desde «Plan», con «Añadir opción» en una comida, o aquí abajo.
          </CardDescription>
        </Card>
      )}
      {options &&
        MEAL_ORDER.map((meal) => {
          const own = options.filter((option) => option.meal === meal)
          if (own.length === 0) return null
          return (
            <section key={meal} aria-label={MEAL_LABEL[meal]} className="flex flex-col">
              <h2 className="pt-[18px] pb-2 text-section">
                {MEAL_LABEL[meal]} <span className="font-normal text-muted-foreground tabular-nums">· {own.length}</span>
              </h2>
              <Card className="gap-0 py-1">
                {own.map((option, index) => (
                  <Fragment key={option.id}>
                    {index > 0 && <div className="border-t border-border" />}
                    <div className="flex flex-col gap-2 py-1">
                      <div className="flex min-h-12 items-center gap-2">
                        <Link
                          to={ownOptionPath(option.id)}
                          className="flex min-w-0 flex-1 flex-col rounded-inner py-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
                        >
                          <span className="text-body font-[650] break-words">{option.name}</span>
                          <span className="text-label font-normal text-muted-foreground break-words tabular-nums">
                            {compositionText(option)}
                          </span>
                        </Link>
                        <RowMenu
                          name={option.name}
                          items={[
                            { label: 'Editar', to: ownOptionPath(option.id) },
                            {
                              label: 'Borrar',
                              destructive: true,
                              onSelect: () => {
                                setDeleteError(null)
                                setAsking(option.id)
                              },
                            },
                          ]}
                        />
                      </div>
                      {asking === option.id && (
                        <OwnDeleteConfirm
                          name={option.name}
                          meal={option.meal}
                          busy={deleting}
                          error={deleteError}
                          onConfirm={() => void remove(option)}
                          onCancel={() => setAsking(null)}
                        />
                      )}
                    </div>
                  </Fragment>
                ))}
              </Card>
            </section>
          )
        })}
      {options && (
        <Button asChild variant="outline" className="mt-2">
          <Link to={ROUTES.newOwnOption}>
            <Plus strokeWidth={1.9} aria-hidden />
            Nueva opción propia
          </Link>
        </Button>
      )}
    </>
  )
}
