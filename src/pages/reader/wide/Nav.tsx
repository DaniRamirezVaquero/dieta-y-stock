import { Eye, LogOut } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { BrandMark } from '@/components/BrandMark'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { READER_TABS, type ReaderTab } from '../readerTabs'
import type { ReaderLayout } from '../useReaderLayout'
import { FOCUS } from './ui'

type Props = { layout: Exclude<ReaderLayout, 'mobile'>; tab: ReaderTab; onTab: (tab: ReaderTab) => void; email: string; personName: string; onSignOut: () => void }

const accountText = (email: string, name: string) => `Has entrado como ${email}. ${name} te ha dado acceso y puede quitártelo cuando quiera.`

// Fuera del escritorio, «Solo lectura» abre la cuenta en un panel; Escape lo cierra y devuelve el foco.
function Account({ email, personName, onSignOut, rail }: Pick<Props, 'email' | 'personName' | 'onSignOut'> & { rail: boolean }) {
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setOpen(false)
      button.current?.focus()
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [open])
  return (
    <div className={cn(rail ? 'mt-auto' : 'flex flex-1')}>
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={cn('flex flex-col items-center justify-center gap-1 rounded-control text-muted-foreground', FOCUS, rail ? 'min-h-[60px] w-20' : 'h-[50px] flex-1 gap-0.5')}
      >
        <span className="flex h-7 items-center">
          <Eye className="size-[22px]" aria-hidden />
        </span>
        <span className="text-xs leading-tight font-semibold">Solo lectura</span>
      </button>
      {open && (
        <div
          role="region"
          aria-label="Tu cuenta"
          className={cn('fixed z-20 flex w-[300px] flex-col gap-3 rounded-card bg-card p-4 shadow-flotante dark:border', rail ? 'bottom-4 left-[100px]' : 'right-5 bottom-[92px]')}
        >
          <h2 className="text-[17px] font-bold">Solo lectura</h2>
          <p className="text-sm [overflow-wrap:anywhere]">{accountText(email, personName)}</p>
          <Button type="button" variant="outline" onClick={onSignOut}>
            <LogOut aria-hidden />
            Cerrar sesión
          </Button>
        </div>
      )}
    </div>
  )
}

export function Nav({ layout, tab, onTab, email, personName, onSignOut }: Props) {
  const combined = layout !== 'landscape'
  // En vertical y escritorio, «Resumen» y «Días» son la misma pantalla.
  const tabs = READER_TABS.filter((item) => !(combined && item.id === 'dias'))
  const isOn = (id: ReaderTab) => id === tab || (combined && id === 'resumen' && tab === 'dias')

  if (layout === 'desktop') {
    return (
      <nav aria-label="Secciones" className="sticky top-0 flex h-dvh w-[220px] shrink-0 flex-col gap-5 overflow-y-auto bg-card px-3.5 py-5 shadow-recipiente">
        <BrandMark />
        <div className="flex flex-col gap-0.5">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-current={isOn(id) ? 'page' : undefined}
              onClick={() => onTab(id)}
              className={cn('flex min-h-[46px] items-center gap-3 rounded-inner px-3 text-left text-body font-[650]', FOCUS, isOn(id) ? 'bg-secondary text-foreground' : 'text-muted-foreground')}
            >
              <Icon className="size-5" aria-hidden />
              {label}
            </button>
          ))}
        </div>
        <div className="mt-auto flex flex-col gap-2.5 border-t pt-3.5">
          <p className="flex items-center gap-2 text-sm font-[650]">
            <Eye className="size-[18px] text-muted-foreground" aria-hidden />
            Solo lectura
          </p>
          <p className="text-[13px] leading-[1.3] text-muted-foreground [overflow-wrap:anywhere]">{accountText(email, personName)}</p>
          <Button type="button" variant="ghost" className="justify-start px-0" onClick={onSignOut}>
            <LogOut aria-hidden />
            Cerrar sesión
          </Button>
        </div>
      </nav>
    )
  }

  const rail = layout === 'landscape'
  return (
    <nav
      aria-label="Secciones"
      className={cn(
        rail
          ? 'sticky top-0 flex h-dvh w-[92px] shrink-0 flex-col items-center bg-card pt-[18px] pb-3.5 shadow-recipiente'
          : 'fixed inset-x-0 bottom-2.5 z-10 mx-auto flex w-[min(640px,calc(100%-32px))] justify-between rounded-sheet bg-card px-2.5 py-1.5 shadow-flotante dark:border',
      )}
    >
      {rail && <img src="/favicon.svg" alt="Táper" className="size-10 rounded-xl" />}
      <div className={rail ? 'mt-6 flex flex-col gap-1.5' : 'flex flex-[4]'}>
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-current={isOn(id) ? 'page' : undefined}
            onClick={() => onTab(id)}
            className={cn('flex flex-col items-center justify-center rounded-control', FOCUS, rail ? 'h-[68px] w-20 gap-1' : 'h-[50px] flex-1 gap-0.5', isOn(id) ? 'text-foreground' : 'text-muted-foreground')}
          >
            <span className={cn('flex w-14 items-center justify-center rounded-full', rail ? 'h-8' : 'h-7', isOn(id) && 'bg-secondary')}>
              <Icon className="size-[22px]" aria-hidden />
            </span>
            <span className="text-[13px] leading-tight font-[650]">{label}</span>
          </button>
        ))}
      </div>
      <Account email={email} personName={personName} onSignOut={onSignOut} rail={rail} />
    </nav>
  )
}
