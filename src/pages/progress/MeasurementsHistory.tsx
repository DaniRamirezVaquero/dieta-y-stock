import { useEffect, useRef, useState } from 'react'
import { FoldSection } from '@/components/FoldSection'
import { Button } from '@/components/ui/button'
import { deleteMeasurement, saveMeasurement, type Measurement, type MeasurementDraft } from '@/lib/profiles'
import { lastScale } from '@/lib/review'
import { MeasurementForm } from '@/pages/profile/MeasurementForm'
import { MeasurementList } from '@/pages/profile/MeasurementList'

type EditorState = { mode: 'closed' } | { mode: 'new' } | { mode: 'edit'; measurement: Measurement }

type MeasurementsHistoryProps = {
  householdId: string
  userId: string
  displayName: string
  today: string
  canEdit: boolean
  measurements: Measurement[]
  open: boolean
  onToggle: () => void
  onChange: (update: (current: Measurement[]) => Measurement[]) => void
}

// «Historial de medidas»: la lista que antes vivía en el perfil, editable, con el formulario completo para añadir o corregir.
export function MeasurementsHistory({ householdId, userId, displayName, today, canEdit, measurements, open, onToggle, onChange }: MeasurementsHistoryProps) {
  const [editor, setEditor] = useState<EditorState>({ mode: 'closed' })
  const formAnchor = useRef<HTMLDivElement>(null)
  // El formulario va fuera del plegable (su barra de guardar es fija y el plegable recorta): se lleva a la vista al abrirlo.
  useEffect(() => {
    if (editor.mode !== 'closed') formAnchor.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' })
  }, [editor])

  async function handleSubmit(draft: MeasurementDraft, id?: string): Promise<string | null> {
    const { data, error } = await saveMeasurement(householdId, userId, draft, today, id)
    if (error) return error.message
    onChange((current) => [...current.filter((item) => item.id !== data.id), data])
    setEditor({ mode: 'closed' })
    return null
  }

  async function handleDelete(id: string): Promise<string | null> {
    const { error } = await deleteMeasurement(id)
    if (error) return error.message
    onChange((current) => current.filter((item) => item.id !== id))
    setEditor({ mode: 'closed' })
    return null
  }

  return (
    <>
      {canEdit && editor.mode !== 'closed' && (
        <div ref={formAnchor} className="scroll-mt-4">
          <MeasurementForm
            key={editor.mode === 'edit' ? editor.measurement.id : 'new'}
            initial={editor.mode === 'edit' ? editor.measurement : null}
            defaultSource={lastScale(measurements) ?? 'manual'}
            today={today}
            history={measurements}
            onSubmit={(draft) => handleSubmit(draft, editor.mode === 'edit' ? editor.measurement.id : undefined)}
            onDelete={editor.mode === 'edit' ? () => handleDelete(editor.measurement.id) : undefined}
            onCancel={() => setEditor({ mode: 'closed' })}
          />
        </div>
      )}
      <FoldSection id="historial-medidas" title="Historial de medidas" summary={String(measurements.length)} open={open} onToggle={onToggle}>
        <div className="flex flex-col gap-3 pt-2">
          {canEdit && editor.mode === 'closed' && (
            <Button type="button" variant="outline" className="min-h-11 self-start" onClick={() => setEditor({ mode: 'new' })}>
              + Nueva medida
            </Button>
          )}
          <MeasurementList plain measurements={measurements} canEdit={canEdit} onEdit={(measurement) => setEditor({ mode: 'edit', measurement })} />
          {!canEdit && <p className="text-body text-muted-foreground">Solo {displayName} puede cambiar sus datos.</p>}
        </div>
      </FoldSection>
    </>
  )
}
