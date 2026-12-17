import * as React from "react"
import { Calendar, Clock } from "lucide-react"
import { cn } from "@/lib/utils"

const BASE_CLASSES =
  "h-11 w-full min-w-0 rounded-control border border-field-border bg-background px-3 py-1 text-body transition-colors file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:border-2"

// El icono nativo de hora/fecha lo pinta cada navegador a su manera (en Android Chrome queda
// pegado al borde y no respeta márgenes). Se oculta, se estira para que todo el campo abra el
// selector y el icono visible lo dibujamos nosotros con un hueco fijo.
const PICKER_CLASSES =
  "relative appearance-none pe-11 text-start [&::-webkit-date-and-time-value]:text-start [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:m-0 [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-0"

// Las clases de ancho van al contenedor (que es lo que se ve en el diseño), el resto al input.
function splitWidth(className: string | undefined) {
  const tokens = (className ?? "").split(/\s+/).filter(Boolean)
  const isWidth = (token: string) => /(^|:)(w|min-w|max-w)-/.test(token)
  return {
    width: tokens.filter(isWidth).join(" "),
    rest: tokens.filter((token) => !isWidth(token)).join(" "),
  }
}

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  if (type === "time" || type === "date") {
    const { width, rest } = splitWidth(className)
    const Icon = type === "time" ? Clock : Calendar
    return (
      <div className={cn("relative w-full", width)}>
        <input
          type={type}
          data-slot="input"
          className={cn(BASE_CLASSES, PICKER_CLASSES, rest)}
          {...props}
        />
        <Icon
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute end-3 top-1/2 size-5 -translate-y-1/2 text-muted-foreground",
            props.disabled && "opacity-50"
          )}
        />
      </div>
    )
  }
  return <input type={type} data-slot="input" className={cn(BASE_CLASSES, className)} {...props} />
}

export { Input }
