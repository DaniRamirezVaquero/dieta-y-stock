import { useEffect, useState, type ReactNode, type Ref } from 'react'
import { cn } from '@/lib/utils'
import type { DayScope } from '@/routes/paths'
import { useRevealOnLeave } from './revealContent'

// Esqueletos de carga (mejora 89): la estructura real de cada pantalla principal sin contenido,
// con las superficies y tonos del tema y pulso suave. Solo aparecen si la carga pasa de un
// instante (~200 ms); antes no se enseña nada para no parpadear en cargas rápidas. La cabecera
// y la navegación se pintan reales fuera de aquí: solo pulsa lo que depende de datos.

export const SKELETON_DELAY_MS = 200

function useDelayed(delay = SKELETON_DELAY_MS) {
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setShown(true), delay)
    return () => clearTimeout(timer)
  }, [delay])
  return shown
}

// Barra de texto simulado: gris del tema (nunca verde; el verde solo va en acentos reales).
export function Bar({ className, width }: { className?: string; width?: string }) {
  return <span aria-hidden style={width ? { width } : undefined} className={cn('block rounded-md bg-border', className)} />
}

export function SoftBar({ className }: { className?: string }) {
  return <span aria-hidden className={cn('block rounded-md bg-secondary', className)} />
}

// Tarjeta con las medidas de Card/MealCard: radio, relleno y sombra del tema.
export function Shell({
  className,
  children,
  ref,
  mealIndex,
}: {
  className?: string
  children: ReactNode
  ref?: Ref<HTMLDivElement>
  mealIndex?: number
}) {
  return (
    <div
      ref={ref}
      data-skeleton-meal={mealIndex}
      aria-hidden
      className={cn('flex flex-col gap-3 rounded-card bg-card p-3.5 shadow-recipiente dark:ring-1 dark:ring-border', className)}
    >
      {children}
    </div>
  )
}

// Envoltura común: anuncia la carga a lectores de pantalla y pulsa el contenido (estático con
// prefers-reduced-motion). Antes del umbral solo queda el anuncio, sin nada visible.
export function SkeletonFrame({ variant, className, height, children }: { variant: string; className?: string; height?: number; children: ReactNode }) {
  const shown = useDelayed()
  const ref = useRevealOnLeave()
  return (
    <div ref={ref} role="status" aria-label="Cargando…" data-skeleton={variant} className={cn(height !== undefined && 'overflow-hidden rounded-card', className)} style={height === undefined ? undefined : { height }}>
      {shown && (
        <div aria-hidden className={cn('animate-pulse motion-reduce:animate-none', height !== undefined && 'h-full')}>
          {children}
        </div>
      )}
    </div>
  )
}

// Selector segmentado tal como se pinta (carril, píldora elegida), sin etiquetas: las opciones
// dependen de datos (ámbito elegible, alcance de la lista), pero la forma y la altura son fijas.
export function SegmentedSkeleton({ options }: { options: number }) {
  return (
    <div aria-hidden className="flex rounded-control bg-secondary p-1 dark:bg-card">
      {Array.from({ length: options }, (_, index) => (
        <span
          key={index}
          className={cn('min-h-11 min-w-0 flex-1 rounded-inner', index === 0 && 'bg-card shadow-elegido dark:bg-secondary')}
        />
      ))}
    </div>
  )
}

// Fila de persona del resumen de Hoy (DaySummary): punto neutro —el color viene de los datos—,
// nombre y kcal y barra de comido con su acento. En «Casa» sigue solo la proteína (`folded`);
// en «Mi día», los macros, «Proteína por comida» y la tendencia.
function PersonRowSkeleton({ folded }: { folded: boolean }) {
  return (
    <div className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2">
          <span aria-hidden className="size-2.5 shrink-0 rounded-full bg-border" />
          <Bar className="h-[22px] w-24" />
        </span>
        <Bar className="h-[21px] w-28" />
      </div>
      <span aria-hidden className="relative block h-2.5 rounded-full bg-secondary">
        <span className="absolute inset-y-0 left-0 w-2/5 rounded-full bg-primary" />
      </span>
      {folded ? (
        <div data-skeleton-protein className="flex h-[17px] items-center justify-between gap-2">
          <SoftBar className="h-4 w-14" />
          <SoftBar className="h-4 w-16" />
        </div>
      ) : (
        <>
          <SoftBar className="h-4 w-3/4" />
          {/* «Proteína por comida» (mejora 100): etiqueta, cuatro puntos neutros y conteo, con el alto
              real de su línea de text-label para que no salte al llegar los datos. */}
          <div data-skeleton-protein-meals className="flex h-[17px] items-center gap-2">
            <SoftBar className="h-4 w-28" />
            <span className="flex items-center gap-1.5">
              {[0, 1, 2, 3].map((dot) => (
                <span key={dot} aria-hidden className="size-2.5 rounded-full border border-border" />
              ))}
            </span>
            <SoftBar className="h-4 w-7" />
          </div>
          {/* La línea de tendencia («Ver progreso») llega con los datos: se reserva su alto (min-h-11)
              para que la tarjeta no salte al aparecer. */}
          <div data-skeleton-trend className="flex min-h-11 items-center justify-between gap-2">
            <SoftBar className="h-4 w-36" />
            <SoftBar className="h-4 w-24" />
          </div>
        </>
      )}
    </div>
  )
}

// Tarjeta de comida de Hoy: plegada deja hora y plato; desplegada añade un panel por persona, uno debajo de otro, y el botón.
function MealCardSkeleton({
  expanded = false,
  now = false,
  index,
  ref,
  panels = 1,
}: {
  panels?: number
  expanded?: boolean
  now?: boolean
  index?: number
  ref?: Ref<HTMLDivElement>
}) {
  return (
    <Shell ref={ref} mealIndex={index} className={cn('gap-2.5', now && 'shadow-ahora')}>
      <div className="flex items-center justify-between gap-2">
        <SoftBar className="h-4 w-24" />
        <SoftBar className="h-4 w-12" />
      </div>
      <Bar className="h-[22px] w-2/3" />
      {expanded && (
        <>
          <div className="flex flex-col gap-2">
            {Array.from({ length: panels }, (_, panel) => (
              <div key={panel} data-skeleton-panel className="flex flex-col gap-2.5 rounded-inner bg-secondary p-3">
                <div className="flex items-center gap-2">
                  <span aria-hidden className="size-7 shrink-0 rounded-full bg-border" />
                  <Bar className="h-4 w-24" />
                  <Bar className="ml-auto h-4 w-16" />
                </div>
                {[52, 44, 58].map((width) => (
                  <div key={width} className="flex items-center justify-between gap-3">
                    <Bar className="h-[22px]" width={`${width}%`} />
                    <Bar className="h-[22px] w-14 shrink-0" />
                  </div>
                ))}
                <Bar className="h-4 w-32" />
              </div>
            ))}
          </div>
          <span aria-hidden className="block h-11 rounded-control bg-primary" />
        </>
      )}
    </Shell>
  )
}

// Hoy: selector de ámbito, resumen con las filas del ámbito guardado, comidas y «Añadir comida».
// `nowIndex` es la comida «Ahora» estimada sin datos del día (hora + horario propio, o la pedida en la
// dirección): esa tarjeta va desplegada y marcada, y su ref la desplaza a su sitio al aparecer, para que
// al llegar el contenido no haya salto desde arriba. Sin estimación, todas plegadas y sin desplazamiento.
export function TodaySkeleton({
  scope,
  nowIndex = null,
  nowCardRef,
}: {
  scope: DayScope
  nowIndex?: number | null
  nowCardRef?: Ref<HTMLDivElement>
}) {
  const rows = scope === 'house' ? 2 : 1
  return (
    <SkeletonFrame variant="today">
      <div className="flex flex-col gap-2">
        <SegmentedSkeleton options={2} />
        <Shell>
          <div className="flex flex-col divide-y divide-border">
            {Array.from({ length: rows }, (_, index) => (
              <PersonRowSkeleton key={index} folded={scope === 'house'} />
            ))}
          </div>
        </Shell>
        {Array.from({ length: 5 }, (_, index) => (
          <MealCardSkeleton
            key={index}
            index={index}
            panels={rows}
            expanded={index === nowIndex}
            now={index === nowIndex}
            ref={index === nowIndex ? nowCardRef : undefined}
          />
        ))}
        <div aria-hidden className="flex min-h-11 items-center justify-center">
          <SoftBar className="h-[22px] w-36" />
        </div>
      </div>
    </SkeletonFrame>
  )
}

// Subtítulo de Hoy mientras carga (la dieta vigente): reserva su línea para que la cabecera no salte.
export function TodaySubtitleSkeleton() {
  const shown = useDelayed()
  if (!shown) return <span aria-hidden className="block h-[22px]" />
  return (
    <span aria-hidden className="flex h-[22px] items-center animate-pulse motion-reduce:animate-none">
      <SoftBar className="h-4 w-44" />
    </span>
  )
}

// «Dieta actual, semana N…» de Plan mientras carga: reserva su fila para que la semana no salte.
export function PlanDietLineSkeleton() {
  const shown = useDelayed()
  return (
    <span aria-hidden className="-mt-3.5 mb-0.5 flex h-11 items-center">
      {shown && <SoftBar className="h-4 w-60 animate-pulse motion-reduce:animate-none" />}
    </span>
  )
}

// Tarjeta de comida del Plan (PlanMealCard): título con su «⋯» y opciones con su radio.
export function PlanMealSkeleton() {
  return (
    <Shell>
      <div className="-my-1.5 flex min-h-11 items-center justify-between gap-2">
        <Bar className="h-[21px] w-24" />
        <SoftBar className="h-4 w-5 rounded-full" />
      </div>
      {[0, 1].map((option) => (
        <div key={option} className="flex min-h-11 items-start gap-3 py-2">
          <span aria-hidden className="mt-0.5 size-[22px] shrink-0 rounded-full border-2 border-border" />
          <span className="flex min-w-0 flex-1 flex-col">
            <Bar className="h-[22px] w-3/5" />
            {/* Stock y una línea de proteína y kcal por persona: tres líneas de text-label reservadas. */}
            <span data-skeleton-option-info className="flex h-[51px] flex-col justify-around">
              <SoftBar className="h-3 w-1/3" />
              <SoftBar className="h-3 w-4/5" />
              <SoftBar className="h-3 w-4/5" />
            </span>
          </span>
        </div>
      ))}
    </Shell>
  )
}

// Plan: tira de días, título del día y sus tarjetas de comida. Cabecera y WeekNav van reales fuera.
export function PlanSkeleton() {
  return (
    <SkeletonFrame variant="plan">
      <div className="flex flex-col gap-3">
        <div aria-hidden className="flex gap-0.5 rounded-control bg-secondary p-0.5 dark:bg-card">
          {Array.from({ length: 7 }, (_, index) => (
            <span
              key={index}
              className={cn(
                'flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-inner',
                index === 0 && 'bg-card shadow-elegido dark:bg-secondary',
              )}
            >
              <SoftBar className="h-3 w-7 rounded-[4px]" />
              <Bar className="h-[18px] w-6 rounded-[5px]" />
            </span>
          ))}
        </div>
        <div className="pt-2">
          <Bar className="h-[21px] w-44" />
        </div>
        <PlanMealSkeleton />
        <PlanMealSkeleton />
        <PlanMealSkeleton />
        <PlanMealSkeleton />
      </div>
    </SkeletonFrame>
  )
}

// Stock: filas de alimento (foto, nombre y sitios, total). Buscador y apartados van reales fuera.
export function StockSkeleton() {
  return (
    <SkeletonFrame variant="stock">
      <ul aria-hidden className="flex flex-col gap-2">
        {[64, 48, 72, 56, 44, 60].map((width, index) => (
          <li
            key={index}
            className="flex items-center gap-3 rounded-card bg-card p-2 shadow-recipiente dark:ring-1 dark:ring-border"
          >
            <span aria-hidden className="size-16 shrink-0 rounded-inner bg-secondary" />
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <Bar className="h-[22px]" width={`${width}%`} />
              <SoftBar className="h-4 w-1/2" />
            </span>
            <Bar className="mr-1 h-[23px] w-16 shrink-0" />
          </li>
        ))}
      </ul>
    </SkeletonFrame>
  )
}

// Sección de la compra (FoldSection): cabecera con icono, título y resumen, y filas con casilla,
// foto, nombre y cantidad, separadas por la línea que no llega a los bordes.
function ShoppingSectionSkeleton({ rows }: { rows: number }) {
  return (
    <section aria-hidden className="rounded-card bg-card p-3.5 shadow-recipiente dark:ring-1 dark:ring-border">
      <div className="flex min-h-11 items-center justify-between gap-2">
        <span className="flex items-center gap-2">
          <span aria-hidden className="size-5 shrink-0 rounded-md bg-secondary" />
          <Bar className="h-[21px] w-32" />
        </span>
        <span className="flex items-center gap-2">
          <SoftBar className="h-4 w-16" />
          <span aria-hidden className="size-5 shrink-0 rounded-md bg-secondary" />
        </span>
      </div>
      {rows > 0 && (
        <ul className="flex flex-col pt-1">
          {Array.from({ length: rows }, (_, index) => (
            <li key={index} className={cn('px-0', index > 0 && 'border-t border-border')}>
              <div className="flex min-h-[3.25rem] items-center gap-3 py-1">
                <span aria-hidden className="size-[22px] shrink-0 rounded-check border-2 border-border" />
                <span aria-hidden className="size-9 shrink-0 rounded-inner bg-secondary" />
                <span className="flex min-w-0 flex-1">
                  <Bar className="h-[22px] w-3/5" />
                </span>
                <Bar className="h-[23px] w-14 shrink-0" />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

// Compra: selector de alcance si la semana lo permite y las secciones de tienda. Cabecera real fuera.
export function ShoppingSkeleton() {
  return (
    <SkeletonFrame variant="shopping">
      <div className="flex flex-col gap-3">
        <SegmentedSkeleton options={2} />
        <ShoppingSectionSkeleton rows={5} />
        <ShoppingSectionSkeleton rows={0} />
      </div>
    </SkeletonFrame>
  )
}
