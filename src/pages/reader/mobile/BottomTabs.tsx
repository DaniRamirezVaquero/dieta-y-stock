import { cn } from '@/lib/utils'
import { READER_TABS, type ReaderTab } from '../readerTabs'
import { FOCUS } from './styles'

export function BottomTabs({ tab, onTab }: { tab: ReaderTab; onTab: (tab: ReaderTab) => void }) {
  return (
    <nav aria-label="Secciones" className="fixed inset-x-2.5 bottom-[calc(10px+env(safe-area-inset-bottom))] z-20 mx-auto flex max-w-[540px] rounded-sheet bg-card p-1.5 shadow-flotante dark:ring-1 dark:ring-border print:hidden">
      {READER_TABS.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          onClick={() => onTab(id)}
          aria-current={tab === id ? 'page' : undefined}
          className={cn('flex h-[50px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-inner text-xs leading-tight font-[650]', tab === id ? 'text-foreground' : 'text-muted-foreground', FOCUS)}
        >
          <span className={cn('flex h-7 w-[52px] items-center justify-center rounded-full', tab === id && 'bg-secondary')}>
            <Icon className="size-5" strokeWidth={1.9} aria-hidden />
          </span>
          {label}
        </button>
      ))}
    </nav>
  )
}
