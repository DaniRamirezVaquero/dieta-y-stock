import { ScrapQuestion } from '@/components/ScrapQuestion'
import { scrapSinceText, scrapText } from '@/lib/scrapText'
import type { ScrapGroup } from '@/lib/stockScraps'
import type { ScrapAnswer } from './useScrapAnswers'

type Props = { groups: ScrapGroup[]; today: string; onAnswer: (group: ScrapGroup, answer: ScrapAnswer) => void; titleClassName: string }

// «Restos por revisar» de «Pendientes» (issue 420): una fila por alimento y sitio.
export function ScrapSection({ groups, today, onAnswer, titleClassName }: Props) {
  return (
    <section className="flex flex-col gap-2" aria-labelledby="pending-scraps">
      <div className="flex flex-col gap-0.5">
        <h2 id="pending-scraps" className={titleClassName}>
          Restos por revisar
        </h2>
        <p className="text-body text-muted-foreground">Queda tan poco que quizá ya no esté.</p>
      </div>
      <ul className="flex flex-col divide-y divide-border rounded-card bg-card px-3 shadow-recipiente dark:ring-1 dark:ring-border">
        {groups.map((group) => (
          <li key={group.key} className="flex flex-col gap-2 py-3">
            <div className="flex flex-col">
              <span className="text-body font-[650] break-words">{group.name}</span>
              <span className="text-label font-normal text-muted-foreground tabular-nums">{scrapSinceText(group.since, today)}</span>
            </div>
            <ScrapQuestion
              fact={scrapText(group)}
              question="¿Es así?"
              first={{ label: 'Ya no queda', onClick: () => onAnswer(group, 'gone') }}
              second={{ label: 'Sigue ahí', onClick: () => onAnswer(group, 'kept') }}
              subject={group.name}
            />
          </li>
        ))}
      </ul>
    </section>
  )
}
