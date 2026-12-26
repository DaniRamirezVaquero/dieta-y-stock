import type { ReactNode } from 'react'
import { Check } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { CheckboxRow } from '@/components/CheckboxRow'
import { Field } from '@/components/Field'
import { Card, CardTitle } from '@/components/ui/card'
import { COOKING_LEAD_MIN, validateNotificationSettings, type NotificationSettings } from '@/lib/notifications'

export const LEAD_HINT = `De ${COOKING_LEAD_MIN.min} a ${COOKING_LEAD_MIN.max} minutos, desde la hora de tu comida.`

type PreferencesFormProps = { initial: NotificationSettings; onSave: (settings: NotificationSettings) => Promise<string | null>
  // Donde se cambian las horas de las comidas, de las que salen estos avisos.
  scheduleLink?: ReactNode
}

const sameSettings = (a: NotificationSettings, b: NotificationSettings): boolean =>
  a.missingEnabled === b.missingEnabled &&
  a.missingTime === b.missingTime &&
  a.missingMorningTime === b.missingMorningTime &&
  a.thawEnabled === b.thawEnabled &&
  a.thawTime === b.thawTime &&
  a.thawOutEnabled === b.thawOutEnabled &&
  a.progressReviewEnabled === b.progressReviewEnabled &&
  a.cookingEnabled === b.cookingEnabled &&
  a.autoConfirmEnabled === b.autoConfirmEnabled &&
  a.shakeEnabled === b.shakeEnabled &&
  a.weighEnabled === b.weighEnabled &&
  a.weighWeekdayTime === b.weighWeekdayTime &&
  a.weighWeekendTime === b.weighWeekendTime &&
  Object.is(a.cookingLeadMin, b.cookingLeadMin)

// Guardado automático: la casilla guarda al cambiar; la hora y los minutos, al salir del campo si son válidos.
export function PreferencesForm({ initial, onSave, scheduleLink }: PreferencesFormProps) {
  const [missingEnabled, setMissingEnabled] = useState(initial.missingEnabled)
  const [missingTime, setMissingTime] = useState(initial.missingTime)
  const [morningTime, setMorningTime] = useState(initial.missingMorningTime)
  const [thawEnabled, setThawEnabled] = useState(initial.thawEnabled)
  const [thawTime, setThawTime] = useState(initial.thawTime)
  const [thawOutEnabled, setThawOutEnabled] = useState(initial.thawOutEnabled)
  const [progressReviewEnabled, setProgressReviewEnabled] = useState(initial.progressReviewEnabled)
  const [cookingEnabled, setCookingEnabled] = useState(initial.cookingEnabled)
  const [lead, setLead] = useState(String(initial.cookingLeadMin))
  const [shakeEnabled, setShakeEnabled] = useState(initial.shakeEnabled)
  const [autoConfirmEnabled, setAutoConfirmEnabled] = useState(initial.autoConfirmEnabled)
  const [weighEnabled, setWeighEnabled] = useState(initial.weighEnabled)
  const [weekdayTime, setWeekdayTime] = useState(initial.weighWeekdayTime)
  const [weekendTime, setWeekendTime] = useState(initial.weighWeekendTime)
  const [weekdayTouched, setWeekdayTouched] = useState(false)
  const [weekendTouched, setWeekendTouched] = useState(false)
  // Un campo solo marca su error después de haber salido de él.
  const [missingTouched, setMissingTouched] = useState(false)
  const [morningTouched, setMorningTouched] = useState(false)
  const [timeTouched, setTimeTouched] = useState(false)
  const [leadTouched, setLeadTouched] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const lastSaved = useRef(initial)
  const latest = useRef(0)
  const missingErrorId = useId()
  const morningErrorId = useId()
  const timeErrorId = useId()
  const leadErrorId = useId()
  const weekdayErrorId = useId()
  const weekendErrorId = useId()

  // Vacío no es 0: Number('') daría 0 y guardaría «0 minutos» sin que se haya escrito nada.
  const build = (overrides: Partial<NotificationSettings> = {}): NotificationSettings => ({
    thawEnabled,
    thawTime,
    thawOutEnabled,
    progressReviewEnabled,
    cookingEnabled,
    cookingLeadMin: lead.trim() === '' ? Number.NaN : Number(lead),
    missingEnabled,
    missingTime,
    missingMorningTime: morningTime,
    autoConfirmEnabled,
    shakeEnabled,
    weighEnabled,
    weighWeekdayTime: weekdayTime,
    weighWeekendTime: weekendTime,
    ...overrides,
  })

  const checked = validateNotificationSettings(build())
  const fieldError = (field: string, touched: boolean): string | null =>
    touched && checked.error?.field === field ? checked.error.message : null
  const missingError = fieldError('missingTime', missingTouched)
  const morningError = fieldError('missingMorningTime', morningTouched)
  const timeError = fieldError('thawTime', timeTouched)
  const leadError = fieldError('cookingLeadMin', leadTouched)
  const weekdayError = fieldError('weighWeekdayTime', weekdayTouched)
  const weekendError = fieldError('weighWeekendTime', weekendTouched)

  async function commit(next: NotificationSettings) {
    // Con algún campo inválido no se guarda nada: su error ya está bajo el campo.
    if (validateNotificationSettings(next).error) return
    if (sameSettings(next, lastSaved.current)) return
    const attempt = ++latest.current
    setSaved(false)
    const message = await onSave(next)
    if (attempt !== latest.current) return
    if (message === null) lastSaved.current = next
    setSaveError(message)
    setSaved(message === null)
  }

  return (
    <div className="flex flex-col gap-2">
      <Card>
        <CardTitle>Cuando falta algo</CardTitle>
        <CheckboxRow
          label="Avisarme si falta algo"
          checked={missingEnabled}
          onChange={(value) => {
            setMissingEnabled(value)
            setSaved(false)
            void commit(build({ missingEnabled: value }))
          }}
        />
        <p className="-mt-2 text-label font-normal text-muted-foreground">
          Lo que no hay o no llega para mañana. Si sigue faltando, te lo recuerdo por la mañana y 1 h antes del almuerzo y la
          cena.
        </p>
        <Field
          label="Hora del aviso"
          type="time"
          className="tabular-nums"
          disabled={!missingEnabled}
          errorId={missingError ? missingErrorId : undefined}
          value={missingTime}
          onChange={(event) => {
            setSaved(false)
            setMissingTime(event.target.value)
          }}
          onBlur={() => {
            setMissingTouched(true)
            void commit(build())
          }}
        />
        {missingError && (
          <p id={missingErrorId} className="-mt-2 text-label text-destructive">
            {missingError}
          </p>
        )}
        <Field
          label="Hora del recordatorio"
          type="time"
          className="tabular-nums"
          disabled={!missingEnabled}
          errorId={morningError ? morningErrorId : undefined}
          value={morningTime}
          onChange={(event) => {
            setSaved(false)
            setMorningTime(event.target.value)
          }}
          onBlur={() => {
            setMorningTouched(true)
            void commit(build())
          }}
        />
        {morningError && (
          <p id={morningErrorId} className="-mt-2 text-label text-destructive">
            {morningError}
          </p>
        )}
      </Card>
      <Card>
        <CardTitle>Descongelar</CardTitle>
        <CheckboxRow
          label="Avisarme la víspera"
          checked={thawEnabled}
          onChange={(value) => {
            setThawEnabled(value)
            setSaved(false)
            void commit(build({ thawEnabled: value }))
          }}
        />
        <p className="-mt-2 text-label font-normal text-muted-foreground">De lo que solo está en el congelador.</p>
        <Field
          label="Hora"
          type="time"
          className="tabular-nums"
          disabled={!thawEnabled}
          errorId={timeError ? timeErrorId : undefined}
          value={thawTime}
          onChange={(event) => {
            setSaved(false)
            setThawTime(event.target.value)
          }}
          onBlur={() => {
            setTimeTouched(true)
            void commit(build())
          }}
        />
        {timeError && (
          <p id={timeErrorId} className="-mt-2 text-label text-destructive">
            {timeError}
          </p>
        )}
        <CheckboxRow
          label="Avisarme para sacarlo de la nevera"
          checked={thawOutEnabled}
          onChange={(value) => {
            setThawOutEnabled(value)
            setSaved(false)
            void commit(build({ thawOutEnabled: value }))
          }}
        />
        <p className="-mt-2 text-label font-normal text-muted-foreground">
          Una hora antes de la comida para la que se descongeló.
        </p>
      </Card>
      <Card>
        <CardTitle>Antes de cocinar</CardTitle>
        <CheckboxRow
          label="Avisarme de lo abierto o preparado"
          checked={cookingEnabled}
          onChange={(value) => {
            setCookingEnabled(value)
            setSaved(false)
            void commit(build({ cookingEnabled: value }))
          }}
        />
        <p className="-mt-2 text-label font-normal text-muted-foreground">
          Envases abiertos y platos ya preparados de esa comida.
        </p>
        <Field
          label="Minutos antes"
          type="text"
          inputMode="numeric"
          className="tabular-nums"
          disabled={!cookingEnabled}
          hint={LEAD_HINT}
          errorId={leadError ? leadErrorId : undefined}
          value={lead}
          onChange={(event) => {
            setSaved(false)
            setLead(event.target.value)
          }}
          onBlur={() => {
            setLeadTouched(true)
            void commit(build())
          }}
        />
        {scheduleLink}
        {leadError && (
          <p id={leadErrorId} className="-mt-2 text-label text-destructive">
            {leadError}
          </p>
        )}
      </Card>
      <Card>
        <CardTitle>Batido</CardTitle>
        <CheckboxRow
          label="Avisarme del batido"
          checked={shakeEnabled}
          onChange={(value) => {
            setShakeEnabled(value)
            setSaved(false)
            void commit(build({ shakeEnabled: value }))
          }}
        />
        <p className="-mt-2 text-label font-normal text-muted-foreground">
          A la hora de la comida del batido y 1 h después si sigue sin marcar.
        </p>
      </Card>
      <Card>
        <CardTitle>Comida apuntada sola</CardTitle>
        <CheckboxRow
          label="Avisarme para revisarla"
          checked={autoConfirmEnabled}
          onChange={(value) => {
            setAutoConfirmEnabled(value)
            setSaved(false)
            void commit(build({ autoConfirmEnabled: value }))
          }}
        />
        <p className="-mt-2 text-label font-normal text-muted-foreground">
          Si una comida tuya se apunta sola, te aviso para que la revises.
        </p>
      </Card>
      <Card>
        <CardTitle>Revisión de progreso</CardTitle>
        <CheckboxRow
          label="Avisarme de cambios de objetivo"
          checked={progressReviewEnabled}
          onChange={(value) => {
            setProgressReviewEnabled(value)
            setSaved(false)
            void commit(build({ progressReviewEnabled: value }))
          }}
        />
        <p className="-mt-2 text-label font-normal text-muted-foreground">
          Solo cuando tu revisión propone cambiar las kcal.
        </p>
      </Card>
      <Card>
        <CardTitle>Pesarte</CardTitle>
        <CheckboxRow
          label="Recordarme que me pese"
          checked={weighEnabled}
          onChange={(value) => {
            setWeighEnabled(value)
            setSaved(false)
            void commit(build({ weighEnabled: value }))
          }}
        />
        <p className="-mt-2 text-label font-normal text-muted-foreground">
          Solo si aún no hay un pesaje de ese día. Al abrir el aviso sincronizo Health Connect y, si sigue sin haber peso, te
          dejo apuntarlo.
        </p>
        <Field
          label="Hora entre semana"
          type="time"
          className="tabular-nums"
          disabled={!weighEnabled}
          errorId={weekdayError ? weekdayErrorId : undefined}
          value={weekdayTime}
          onChange={(event) => {
            setSaved(false)
            setWeekdayTime(event.target.value)
          }}
          onBlur={() => {
            setWeekdayTouched(true)
            void commit(build())
          }}
        />
        {weekdayError && (
          <p id={weekdayErrorId} className="-mt-2 text-label text-destructive">
            {weekdayError}
          </p>
        )}
        <Field
          label="Hora en fin de semana"
          type="time"
          className="tabular-nums"
          disabled={!weighEnabled}
          errorId={weekendError ? weekendErrorId : undefined}
          value={weekendTime}
          onChange={(event) => {
            setSaved(false)
            setWeekendTime(event.target.value)
          }}
          onBlur={() => {
            setWeekendTouched(true)
            void commit(build())
          }}
        />
        {weekendError && (
          <p id={weekendErrorId} className="-mt-2 text-label text-destructive">
            {weekendError}
          </p>
        )}
      </Card>
      {saveError && (
        <p role="alert" className="text-body text-destructive">
          {saveError}
        </p>
      )}
      <p role="status" className="flex min-h-5 items-center gap-1.5 text-body font-[650] text-primary">
        {saved && (
          <>
            <Check className="size-5" strokeWidth={1.9} aria-hidden />
            Guardado.
          </>
        )}
      </p>
    </div>
  )
}
