import type { ReaderTab } from '../readerTabs'
import { Card, Empty } from './ui'

const texts = (name: string): Record<ReaderTab, [string, string]> => ({
  resumen: ['Aún no hay medidas ni dieta', `En cuanto ${name} apunte su peso, verás aquí cómo evoluciona y qué ha pasado desde la última visita.`],
  dias: ['Aún no hay días que mostrar', `Cuando ${name} importe su dieta y registre comidas, verás aquí qué comió cada día y qué se salió del plan.`],
  evolucion: ['Aún no hay medidas', `En cuanto ${name} apunte la primera, verás aquí su peso, su grasa, su músculo y sus contornos.`],
  fotos: ['Aún no hay fotos', `Cuando ${name} guarde fotos de dos fechas, podrás compararlas aquí.`],
  dieta: ['Aún no ha importado ninguna dieta', `Cuando ${name} importe la que le has pautado, verás aquí su menú.`],
})

const ROWS = [
  ['Medidas', 'Ninguna todavía'],
  ['Dieta', 'Sin importar'],
  ['Objetivo', 'Falta su primera medida para calcularlo'],
]

export function SinDatos({ tab, name }: { tab: ReaderTab; name: string }) {
  const [title, text] = texts(name)[tab]
  return (
    <>
      <Empty title={title} text={text} />
      {tab === 'resumen' && (
        <Card>
          <dl className="divide-y divide-border">
            {ROWS.map(([term, value]) => (
              <div key={term} className="grid grid-cols-[78px_minmax(0,1fr)] gap-2 py-[9px] text-sm leading-[1.35]">
                <dt className="font-[650]">{term}</dt>
                <dd className="text-muted-foreground">{value}</dd>
              </div>
            ))}
          </dl>
        </Card>
      )}
    </>
  )
}
