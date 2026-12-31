import type { ReactNode } from 'react'
import { AuthShell } from '@/components/AuthShell'
import { PageHeader } from '@/components/PageHeader'
import { Bar, PlanMealSkeleton, SegmentedSkeleton, Shell, SkeletonFrame, SoftBar } from '@/components/Skeleton'
import { cn } from '@/lib/utils'

// Esqueleto de cada pantalla y apartado fuera de las cuatro principales (esas están en
// `Skeleton.tsx`; el lector, en `pages/reader`). La flecha de volver y el título van reales fuera
// siempre que no dependan de datos. Si cambia la retícula de una pantalla, cambia su esqueleto.

// Alto de la tarjeta de resumen de «Más» con peso, sin peso de hoy (el caso habitual).
const PERSON_SUMMARY_HEIGHT = 368

const range = (count: number) => Array.from({ length: count }, (_, index) => index)
const WIDTHS = [64, 48, 72, 56, 44, 60]
const width = (index: number) => `${WIDTHS[index % WIDTHS.length]}%`

// --- Piezas ---

// Cabecera cuando el título depende de los datos (nombre del plato, de la dieta…).
function TitleBars({ subtitle = true }: { subtitle?: boolean }) {
  return (
    <div data-skeleton-title className="flex flex-col gap-1 pb-4">
      <Bar className="h-8 w-3/5" />
      {subtitle && <SoftBar className="h-[22px] w-2/5" />}
    </div>
  )
}

const Heading = () => <Bar className="mt-3 h-[21px] w-32" />

function ButtonShape({ primary = false, className }: { primary?: boolean; className?: string }) {
  return <span aria-hidden className={cn('block h-11 rounded-control', primary ? 'bg-primary' : 'bg-secondary', className)} />
}

function FieldShape({ label = true }: { label?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {label && <SoftBar className="h-4 w-24" />}
      <span aria-hidden className="block h-11 rounded-control border border-border bg-card" />
    </div>
  )
}

const Block = ({ className }: { className: string }) => <span aria-hidden className={cn('block rounded-inner bg-secondary', className)} />

// Tarjetas sueltas en columna (alimentos, platos, dietas, filas del repaso).
function RowCards({ rows, thumb = false, trailing = false }: { rows: number; thumb?: boolean; trailing?: boolean }) {
  return (
    <div className="flex flex-col gap-2">
      {range(rows).map((row) => (
        <Shell key={row} className="flex-row items-center">
          {thumb && <Block className="size-11 shrink-0" />}
          <span className="flex min-w-0 flex-1 flex-col gap-1">
            <Bar className="h-[22px]" width={width(row)} />
            <SoftBar className="h-4 w-1/2" />
          </span>
          {trailing && <Bar className="h-[23px] w-14 shrink-0" />}
        </Shell>
      ))}
    </div>
  )
}

// Una sola tarjeta con filas separadas (ingredientes, historial, ajustes).
function Lines({ rows }: { rows: number }) {
  return (
    <div className="flex flex-col divide-y divide-border">
      {range(rows).map((row) => (
        <div key={row} className="flex min-h-11 items-center justify-between gap-3 py-1.5">
          <Bar className="h-[22px]" width={width(row)} />
          <SoftBar className="h-4 w-14 shrink-0" />
        </div>
      ))}
    </div>
  )
}

function CardShape({ rows, title = true, children }: { rows?: number; title?: boolean; children?: ReactNode }) {
  return (
    <Shell>
      {title && <Bar className="h-[21px] w-36" />}
      {rows !== undefined && <Lines rows={rows} />}
      {children}
    </Shell>
  )
}

// Tarjetas de formulario: campos y, si toca, el botón principal.
function FormCard({ fields, button = true, children }: { fields: number; button?: boolean; children?: ReactNode }) {
  return (
    <Shell>
      {children}
      {range(fields).map((field) => (
        <FieldShape key={field} />
      ))}
      {button && <ButtonShape primary />}
    </Shell>
  )
}

function Screen({ variant, children }: { variant: string; children: ReactNode }) {
  return (
    <SkeletonFrame variant={variant}>
      <div className="flex flex-col gap-3">{children}</div>
    </SkeletonFrame>
  )
}

// --- Hojas de «Hoy» ---

// «Elige tu cena ligera»: opciones con su radio, nombre, ingredientes y cifras.
export const LightDinnerSheetSkeleton = () => (
  <Screen variant="light-dinner">
    <SoftBar className="h-4 w-32" />
    {range(2).map((row) => (
      <div key={row} className="flex min-h-11 items-start gap-3 px-3 py-2.5">
        <span aria-hidden className="size-[22px] shrink-0 rounded-full border-2 border-border" />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <Bar className="h-[22px]" width={width(row)} />
          <SoftBar className="h-4 w-4/5" />
          <SoftBar className="h-4 w-1/2" />
        </span>
      </div>
    ))}
    <ButtonShape />
  </Screen>
)

// --- Catálogo (alimentos, platos, opciones propias) ---

export const FoodsSkeleton = () => (
  <Screen variant="foods">
    <FieldShape />
    <SegmentedSkeleton options={4} />
    <RowCards rows={6} />
  </Screen>
)

export const DishesSkeleton = () => (
  <Screen variant="dishes">
    <FieldShape />
    <RowCards rows={6} />
  </Screen>
)

export const DishDetailSkeleton = () => (
  <Screen variant="dish-detail">
    <TitleBars />
    <CardShape rows={5} />
    <CardShape>
      <SoftBar className="h-4 w-full" />
      <SoftBar className="h-4 w-5/6" />
      <SoftBar className="h-4 w-2/3" />
    </CardShape>
  </Screen>
)

// Editar plato o alimento: la cabecera va real fuera.
export const EditorSkeleton = () => (
  <Screen variant="editor">
    <FormCard fields={3} button={false} />
    <CardShape rows={4} />
    <ButtonShape primary />
  </Screen>
)

export const OwnOptionsSkeleton = () => (
  <Screen variant="own-options">
    <Heading />
    <CardShape rows={3} title={false} />
    <Heading />
    <CardShape rows={2} title={false} />
  </Screen>
)

export const OwnOptionFormSkeleton = () => (
  <Screen variant="own-option-form">
    <FormCard fields={2} button={false} />
    <CardShape rows={3} />
    <ButtonShape primary />
  </Screen>
)

// --- Dietas ---

export const DietsSkeleton = () => (
  <Screen variant="diets">
    <RowCards rows={3} />
  </Screen>
)

export const DietDetailSkeleton = () => (
  <Screen variant="diet-detail">
    <TitleBars />
    <div className="flex gap-2">
      <ButtonShape className="flex-1" />
      <ButtonShape className="flex-1" />
    </div>
    <FieldShape />
    <CardShape rows={5} />
    <CardShape rows={3} />
  </Screen>
)

// La tarjeta «Dieta guardada» mientras se leen las medidas de la casa.
export const DietSavedSkeleton = () => (
  <SkeletonFrame variant="diet-saved">
    <Shell>
      <div className="flex items-start gap-2.5">
        <span aria-hidden className="size-9 shrink-0 rounded-full bg-secondary" />
        <div className="flex flex-1 flex-col gap-1.5">
          <Bar className="h-[21px] w-32" />
          <SoftBar className="h-4 w-full" />
        </div>
      </div>
      <ButtonShape primary />
      <div className="grid grid-cols-2 gap-2">
        <ButtonShape />
        <ButtonShape />
      </div>
    </Shell>
  </SkeletonFrame>
)

export const DietChoicesSkeleton = () => (
  <Screen variant="diet-choices">
    <SoftBar className="h-4 w-full" />
    <PlanMealSkeleton />
    <PlanMealSkeleton />
    <PlanMealSkeleton />
  </Screen>
)

export const ImportDietSkeleton = () => (
  <Screen variant="import-diet">
    <Shell>
      <Bar className="h-[21px] w-40" />
      <SoftBar className="h-4 w-3/4" />
      <ButtonShape primary />
    </Shell>
    <Shell>
      <Bar className="h-[21px] w-32" />
      <Block className="h-28" />
      <ButtonShape />
    </Shell>
  </Screen>
)

// --- Comidas ---

// Confirmar comida y «Comí otra cosa» suelta: título, quién, ingredientes y botón.
export const MealFormSkeleton = () => (
  <Screen variant="meal-form">
    <TitleBars />
    <SegmentedSkeleton options={2} />
    <CardShape rows={4} />
    <CardShape rows={2} />
    <ButtonShape primary />
  </Screen>
)

export const CookingCardSkeleton = () => (
  <Screen variant="cooking-card">
    <TitleBars />
    <CardShape rows={5} />
    <CardShape>
      <SoftBar className="h-4 w-full" />
      <SoftBar className="h-4 w-5/6" />
      <SoftBar className="h-4 w-full" />
      <SoftBar className="h-4 w-1/2" />
    </CardShape>
  </Screen>
)

export const PlanSearchSkeleton = () => (
  <Screen variant="plan-search">
    <Heading />
    <RowCards rows={4} />
  </Screen>
)

// --- Stock y compra ---

export const StockFoodSkeleton = () => (
  <Screen variant="stock-food">
    <div className="flex items-center gap-3">
      <Block className="size-14 shrink-0" />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <Bar className="h-[23px] w-2/3" />
        <SoftBar className="h-4 w-1/3" />
      </span>
      <Block className="size-11 shrink-0" />
    </div>
    <Shell>
      <Bar className="h-11 w-32" />
    </Shell>
    <Heading />
    <RowCards rows={1} trailing />
  </Screen>
)

export const StockItemSkeleton = () => (
  <Screen variant="stock-item">
    <TitleBars />
    <Shell>
      <div aria-hidden className="flex justify-between gap-2">
        <Bar className="h-[22px] w-2/5" />
        <Bar className="h-[22px] w-16" />
      </div>
      <div aria-hidden className="flex gap-1.5 *:h-14 *:flex-1">
        {range(4).map((button) => (
          <Block key={button} className="" />
        ))}
      </div>
    </Shell>
  </Screen>
)

export const AddStockSkeleton = () => (
  <Screen variant="add-stock">
    <FormCard fields={2}>
      <SegmentedSkeleton options={2} />
    </FormCard>
  </Screen>
)

export const ReviewStockSkeleton = () => (
  <Screen variant="review-stock">
    <Heading />
    <RowCards rows={4} trailing />
  </Screen>
)

export const ReceiptSkeleton = () => (
  <Screen variant="receipt">
    <Shell>
      <SoftBar className="h-4 w-full" />
      <SoftBar className="h-4 w-2/3" />
      <ButtonShape primary />
    </Shell>
  </Screen>
)

export const StoreShoppingSkeleton = () => (
  <Screen variant="store-shopping">
    {range(3).map((card) => (
      <Shell key={card}>
        <div className="flex justify-between gap-2">
          <Bar className="h-[22px] w-2/5" />
          <Bar className="h-[22px] w-14" />
        </div>
        <SegmentedSkeleton options={3} />
      </Shell>
    ))}
  </Screen>
)

// --- Plan ---

// «Semana»: las herramientas plegadas.
export const WeekToolsSkeleton = () => (
  <Screen variant="week-tools">
    {range(4).map((tool) => (
      <Shell key={tool}>
        <div className="flex min-h-11 items-center gap-2">
          <Block className="size-5 shrink-0" />
          <Bar className="h-[21px] w-40" />
        </div>
      </Shell>
    ))}
  </Screen>
)

export const PrintPlanSkeleton = () => (
  <Screen variant="print-plan">
    <SoftBar className="h-4 w-3/4" />
    <CardShape title={false}>
      {range(7).map((day) => (
        <div key={day} className="flex items-center gap-2">
          <Bar className="h-9 w-10 shrink-0" />
          <Block className="h-9 flex-1" />
          <Block className="h-9 flex-1" />
        </div>
      ))}
    </CardShape>
  </Screen>
)

// --- Progreso ---

// La forma de la tarjeta «Revisión»: fecha con «Cambiar fecha» y sus dos partes. Mide como la habitual (248 px).
function ReviewCardShape() {
  return (
    <Shell className="gap-0 pt-3 pb-1">
      <div className="flex items-start justify-between gap-2 pb-1.5">
        <span className="flex flex-col gap-0.5">
          <Bar className="h-[23px] w-24" />
          <SoftBar className="h-[17px] w-40" />
        </span>
        <SoftBar className="h-11 w-24" />
      </div>
      <div className="flex flex-col divide-y divide-border border-t border-border">
        {range(2).map((part) => (
          <div key={part} className={part === 0 ? 'py-1' : 'flex flex-col gap-2 pt-1 pb-3'}>
            <div className="flex min-h-[52px] items-center gap-3">
              <Block className="size-7 shrink-0 rounded-full" />
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <Bar className="h-5 w-24" />
                <SoftBar className="h-4 w-2/3" />
              </span>
            </div>
            {part === 1 && <ButtonShape primary />}
          </div>
        ))}
      </div>
    </Shell>
  )
}

// Mientras llegan las revisiones y las fotos, con el resto de «Progreso» ya pintado.
export const ReviewCardSkeleton = () => (
  <Screen variant="review-card">
    <ReviewCardShape />
  </Screen>
)

export const ProgressSkeleton = () => (
  <Screen variant="progress">
    {/* Persona y «Peso · Comida». */}
    <SegmentedSkeleton options={2} />
    <SegmentedSkeleton options={2} />
    <Shell>
      <Bar className="h-9 w-32" />
      <Block className="h-40" />
    </Shell>
    <ReviewCardShape />
    <ButtonShape primary />
    <Heading />
    <div className="grid grid-cols-2 gap-2">
      {range(4).map((measure) => (
        <Shell key={measure} className="gap-2">
          <SoftBar className="h-4 w-1/2" />
          <Bar className="h-7 w-2/3" />
        </Shell>
      ))}
    </div>
  </Screen>
)

// Va debajo del selector de periodo de «Comida», que ya está pintado.
export const FoodProgressSkeleton = () => (
  <Screen variant="food-progress">
    <Shell>
      <div className="flex items-end justify-between gap-3">
        <Bar className="h-[21px] w-24" />
        <Bar className="h-8 w-28" />
      </div>
      <Block className="h-40" />
      <SoftBar className="h-4 w-2/3" />
    </Shell>
    <CardShape rows={3} />
  </Screen>
)

export const MeasureDetailSkeleton = () => (
  <Screen variant="measure-detail">
    <Shell>
      <SegmentedSkeleton options={3} />
      <Block className="h-48" />
    </Shell>
    <Heading />
    <CardShape rows={4} title={false} />
  </Screen>
)

export const ReviewSkeleton = () => (
  <Screen variant="review">
    <TitleBars />
    <Block className="h-2" />
    <Shell>
      <SoftBar className="h-4 w-3/4" />
      <div className="grid grid-cols-2 gap-2">
        {range(6).map((field) => (
          <FieldShape key={field} />
        ))}
      </div>
    </Shell>
  </Screen>
)

export const BalanceSkeleton = () => (
  <Screen variant="balance">
    <CardShape>
      <Bar className="h-9 w-32" />
      <Block className="h-32" />
    </CardShape>
    <CardShape rows={3} />
    <ButtonShape primary />
  </Screen>
)

export const PhotosSkeleton = () => (
  <Screen variant="photos">
    <SegmentedSkeleton options={3} />
    <div className="grid grid-cols-2 gap-3">
      <Block className="aspect-[3/4]" />
      <Block className="aspect-[3/4]" />
    </div>
    <div className="grid grid-cols-2 gap-3">
      <FieldShape />
      <FieldShape />
    </div>
  </Screen>
)

// --- Más: resumen, avisos, salud, pendientes y perfil ---

// Resumen de la persona en «Más», con la forma y el alto de la tarjeta habitual (`PersonSummary`): el menú de debajo no
// puede moverse al llegar. `height`: el alto que tuvo la última vez, que manda (varía con el peso de hoy o el ritmo).
export const PersonSummarySkeleton = ({ height }: { height?: number }) => (
  <SkeletonFrame variant="person-summary" height={height ?? PERSON_SUMMARY_HEIGHT}>
      <Shell className="h-full gap-0">
        <div className="flex h-[22px] items-center justify-between gap-2">
          <Bar className="h-4 w-24" />
          <SoftBar className="h-4 w-20" />
        </div>
        <Bar className="mt-3 h-10 w-44" />
        <Bar className="mt-2 h-[22px] w-4/5" />
        <Block className="mt-3 h-[63px]" />
        <SoftBar className="mt-3 h-[25px] w-3/5" />
        <span className="mt-3 flex min-h-12 items-center border-t border-border">
          <Bar className="h-[22px] w-36" />
        </span>
        <div className="mt-2 border-t border-border pt-3">
          <ButtonShape />
        </div>
      </Shell>
  </SkeletonFrame>
)

export const NotificationsSkeleton = () => (
  <SkeletonFrame variant="notifications">
    <div className="flex flex-col gap-2">
      <Shell>
        <Bar className="h-[21px] w-32" />
        <SoftBar className="h-4 w-full" />
        <ButtonShape primary />
      </Shell>
      <CardShape rows={5} />
    </div>
  </SkeletonFrame>
)

export const HealthSkeleton = () => (
  <Screen variant="health">
    <Shell>
      <div className="flex items-center justify-between gap-2">
        <Bar className="h-[21px] w-36" />
        <SoftBar className="h-4 w-24" />
      </div>
      <SoftBar className="h-4 w-full" />
      <SoftBar className="h-4 w-3/4" />
      <ButtonShape primary />
    </Shell>
  </Screen>
)

export const PendingSkeleton = () => (
  <Screen variant="pending">
    <Heading />
    <RowCards rows={2} />
    <Heading />
    <RowCards rows={3} />
  </Screen>
)

// Sección de comidas sin apuntar de «Pendientes», cuando el día ya está pintado.
export const PendingMealsSkeleton = () => (
  <Screen variant="pending-meals">
    <RowCards rows={3} />
  </Screen>
)

export const ProfileSkeleton = () => (
  <Screen variant="profile">
    <Heading />
    <Shell>
      <Bar className="h-9 w-36" />
      <Lines rows={3} />
      <ButtonShape />
      <SoftBar className="h-24 w-full rounded-inner" />
    </Shell>
    <Shell>
      <Lines rows={1} />
    </Shell>
    <Heading />
    <Shell>
      <Lines rows={4} />
    </Shell>
  </Screen>
)

export const FoodExclusionsSkeleton = () => (
  <Screen variant="food-exclusions">
    <Shell>
      <Lines rows={4} />
    </Shell>
  </Screen>
)

// Filas de la hoja «¿Qué no comes?».
export const ExclusionOptionsSkeleton = () => (
  <SkeletonFrame variant="exclusion-options">
    <Lines rows={5} />
  </SkeletonFrame>
)

export const ExclusionSheetSkeleton = () => (
  <SkeletonFrame variant="exclusion-sheet">
    <div className="flex flex-col gap-3">
      <FieldShape />
      <SegmentedSkeleton options={2} />
      <Lines rows={2} />
      <ButtonShape />
    </div>
  </SkeletonFrame>
)

// --- Apartados dentro de una tarjeta ya pintada ---

export const AwayRulesSkeleton = () => (
  <SkeletonFrame variant="away-rules">
    <Lines rows={2} />
  </SkeletonFrame>
)

export const ReaderSectionSkeleton = () => (
  <SkeletonFrame variant="reader-section">
    <Shell>
      <SoftBar className="h-4 w-full" />
      <SoftBar className="h-4 w-2/3" />
      <ButtonShape />
    </Shell>
  </SkeletonFrame>
)

export const InviteCodeSkeleton = () => (
  <SkeletonFrame variant="invite-code" className="flex justify-center">
    <Bar className="mt-1 h-11 w-44" />
  </SkeletonFrame>
)

// Invitación del nutricionista: aún no se sabe de quién es, así que todo pulsa.
export const ReaderInviteSkeleton = () => (
  <main className="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col justify-center gap-3 px-4">
    <SkeletonFrame variant="reader-invite">
      <div className="flex flex-col gap-3">
        <TitleBars />
        <FormCard fields={3} />
      </div>
    </SkeletonFrame>
  </main>
)

// Recuperar la contraseña: pantallas públicas, sin AppLayout.
export const RecoverPasswordSkeleton = () => (
  <AuthShell>
    <PageHeader title="Recuperar la contraseña" subtitle="Te mandamos un enlace para poner otra." />
    <SkeletonFrame variant="recover-password">
      <FormCard fields={1} />
    </SkeletonFrame>
  </AuthShell>
)

// El título depende de si el enlace vale.
export const NewPasswordSkeleton = () => (
  <AuthShell>
    <SkeletonFrame variant="new-password">
      <TitleBars />
      <FormCard fields={1} />
    </SkeletonFrame>
  </AuthShell>
)

// «Qué encaja ahora» (issue 117): las tres alternativas, en la hoja y en el aviso de proteína.
function ProposalShapes({ rows }: { rows: number }) {
  return (
    <div className="flex flex-col gap-2">
      {range(rows).map((row) => (
        <div key={row} className="flex flex-col gap-1 rounded-inner border border-border bg-card p-3">
          <div className="flex items-center justify-between gap-3">
            <Bar className="h-[22px]" width={width(row)} />
            <Bar className="h-[23px] w-14 shrink-0" />
          </div>
          <SoftBar className="h-4 w-3/5" />
          <SoftBar className="h-4 w-2/5" />
        </div>
      ))}
    </div>
  )
}

export function FitNowSheetSkeleton() {
  return (
    <SkeletonFrame variant="fit-now">
      <ProposalShapes rows={3} />
    </SkeletonFrame>
  )
}

export function FitNowNoticeSkeleton() {
  return (
    <SkeletonFrame variant="fit-now-notice">
      <ProposalShapes rows={2} />
    </SkeletonFrame>
  )
}
