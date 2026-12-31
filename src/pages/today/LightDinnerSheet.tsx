import { Dialog } from 'radix-ui'
import { lazy, Suspense } from 'react'
import { SHEET_MOTION, SHEET_OVERLAY } from '@/components/motion'
import { LightDinnerSheetSkeleton } from '@/components/screenSkeletons'
import { Button } from '@/components/ui/button'
import type { ContentProps } from './LightDinnerContent'
import { Body, Footer, Header } from './lightDinnerParts'

// La hoja «Elige tu cena ligera» (issue 274). Su contenido no hace falta para pintar «Hoy»: llega al abrirla.
const Content = lazy(() => import('./LightDinnerContent'))

type Props = Omit<ContentProps, 'choice'> & {
  open: boolean
  // null mientras llegan las reservas.
  choice: ContentProps['choice'] | null
  // Para devolver el foco al botón que la abrió.
  onCloseFocus: () => void
}

function Loading() {
  return (
    <>
      <Header title="Elige tu cena ligera" subtitle="Con lo libre en casa hasta la compra del lunes." />
      <Body>
        <LightDinnerSheetSkeleton />
      </Body>
      <Footer>
        <Button type="button" disabled>
          Elegir esta cena
        </Button>
      </Footer>
    </>
  )
}

export function LightDinnerSheet({ open, onClose, choice, view, dayAfter, onCloseFocus }: Props) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className={SHEET_OVERLAY} />
        <Dialog.Content
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            onCloseFocus()
          }}
          className={`${SHEET_MOTION} fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[85dvh] max-w-[560px] flex-col gap-3 rounded-t-sheet bg-card p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-flotante`}
        >
          {choice ? (
            <Suspense fallback={<Loading />}>
              <Content choice={choice} view={view} dayAfter={dayAfter} onClose={onClose} />
            </Suspense>
          ) : (
            <Loading />
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
