import { Outlet, ScrollRestoration } from 'react-router'
import { BottomNav } from '@/components/BottomNav'
import { AutoImportProvider } from '@/import/AutoImportProvider'
import { ImportStatusBar } from '@/import/ImportStatusBar'
import { HealthSync } from '@/health/HealthSync'
import { syncKcalProposal } from '@/lib/kcalProposalSync'
import { syncMealDefaults } from '@/lib/mealDefaultsSync'
import { MealNeedsSync } from '@/notifications/MealNeedsSync'
import { NativePushSync } from '@/notifications/NativePushSync'
import { TabTransition } from './TabTransition'

// El proveedor de la importación vive aquí, por encima de las rutas: cambiar de pantalla no la para.
export function AppLayout() {
  return (
    <AutoImportProvider>
      <MealNeedsSync />
      <MealNeedsSync sync={syncMealDefaults} />
      <MealNeedsSync sync={syncKcalProposal} />
      <HealthSync />
      {/* Cada pantalla empieza arriba; al volver atrás se recupera la posición. Lo que solo cambia la dirección de la
          misma pantalla (vista, sitio, filtro) navega con `preventScrollReset`. */}
      <ScrollRestoration />
      <NativePushSync />
      <div className="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col print:block print:min-h-0 print:max-w-none">
        <main className="flex-1 overflow-x-clip px-4 pt-[calc(24px+max(env(safe-area-inset-top),var(--safe-area-inset-top,0px)))] pb-[calc(96px+env(safe-area-inset-bottom))] print:p-0">
          {/* `contents`: la franja es pegajosa respecto a <main>, no a este envoltorio. */}
          <div className="contents print:hidden">
            <ImportStatusBar />
          </div>
          <TabTransition>
            <Outlet />
          </TabTransition>
        </main>
        <BottomNav />
      </div>
      {/* Android dibuja el contenido bajo el reloj y el gesto: franjas opacas para que nada pase por debajo. */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-x-0 top-0 z-20 h-[max(env(safe-area-inset-top),var(--safe-area-inset-top,0px))] bg-background print:hidden"
      />
      <div
        aria-hidden
        className="pointer-events-none fixed inset-x-0 bottom-0 z-10 h-[env(safe-area-inset-bottom)] bg-background print:hidden"
      />
    </AutoImportProvider>
  )
}
