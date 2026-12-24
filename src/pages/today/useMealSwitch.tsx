import { ArrowLeftRight, Check } from "lucide-react";
import { useId, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { MenuEntry } from "@/lib/dayMenu";
import { MEAL_LABEL } from "@/lib/dietLabels";
import type { DietOption } from "@/lib/diets";
import { mealSwitch } from "@/lib/mealSwitch";
import { savePlan, setPersonChoices } from "@/lib/plan";
import type { CookingBatch } from "@/lib/planResolve";
import { cn } from "@/lib/utils";
import { TILE, TILE_COMPACT } from "./tileClass";

export type MealSwitchProps = {
  // La de la casa.
  entry: MenuEntry;
  // Lo que se ve en la tarjeta (en «Mi día», lo de quien mira).
  shown: DietOption;
  // Lo que toca ese día sin elección guardada.
  defaultOption: DietOption | null;
  date: string;
  householdId: string;
  userId: string;
  // «Mi día» de una casa de dos o más: cambia solo lo de `userId`.
  perPerson: boolean;
  batches: CookingBatch[];
  // Recarga del día.
  onChanged: () => void;
};

// Dónde va el botón: en la tarjeta desplegada, entre las fichas de la plegada o solo a lo ancho.
export type SwitchVariant = "ghost" | "tile" | "wide";

// «Cambiar desayuno»: las marcadas de la comida, apiladas; un toque guarda la elegida para este día.
// El botón y la lista van por separado porque en la tarjeta plegada el botón es una ficha de una fila.
// Sin `props` no se ofrece cambiar.
export function useMealSwitch(
  props: MealSwitchProps | null
): { trigger: (variant: SwitchVariant) => ReactNode; panel: ReactNode } | null {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const listId = useId();
  if (!props) return null;
  const { entry, shown, defaultOption, date, householdId, userId, perPerson, batches, onChanged } = props;
  const mealName = MEAL_LABEL[entry.meal].toLowerCase();

  const choose = async (picked: DietOption) => {
    if (busy) return;
    if (picked.id === shown.id) {
      setOpen(false);
      return;
    }
    setBusy(true);
    setError(null);
    const houseOption = entry.option ?? picked;
    const result = mealSwitch({
      date,
      meal: entry.meal,
      picked,
      houseOption,
      defaultOption,
      perPerson,
      userId,
      batches,
    });
    const saved =
      result.kind === "house"
        ? await savePlan(householdId, [result.change], result.dropped)
        : await setPersonChoices(householdId, [result.change]);
    setBusy(false);
    if (saved.error) {
      setError(saved.error.message);
      return;
    }
    setOpen(false);
    button.current?.focus();
    onChanged();
  };

  const trigger = (variant: SwitchVariant) => (
    <Button
      ref={button}
      type="button"
      variant={variant === "ghost" ? "ghost" : "outline"}
      className={
        variant === "ghost"
          ? "gap-2.5 self-start text-primary hover:text-primary"
          : variant === "tile"
            ? cn(TILE, TILE_COMPACT)
            : "w-full"
      }
      aria-label={variant === "tile" ? `Cambiar ${mealName}` : undefined}
      aria-expanded={open}
      aria-controls={open ? listId : undefined}
      onClick={() => setOpen((current) => !current)}
    >
      <ArrowLeftRight className="size-5" strokeWidth={1.9} aria-hidden />
      {variant === "tile" ? "Cambiar" : `Cambiar ${mealName}`}
    </Button>
  );

  const panel = open && (
    <div id={listId} className="flex flex-col gap-2">
      <div
        role="group"
        aria-label={`${MEAL_LABEL[entry.meal]} de hoy`}
        aria-busy={busy}
        className="flex flex-col gap-2"
      >
        {entry.slot.options.map((option) => {
          const current = option.id === shown.id;
          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={current}
              onClick={() => void choose(option)}
              className={cn(
                "flex min-h-11 w-full items-center gap-2.5 rounded-control px-3.5 py-2 text-left text-body font-medium",
                current
                  ? "bg-primary text-primary-foreground"
                  : "bg-secondary text-foreground"
              )}
            >
              {current && (
                <Check
                  className="size-5 shrink-0"
                  strokeWidth={2.2}
                  aria-hidden
                />
              )}
              <span className="min-w-0 text-balance">{option.name}</span>
            </button>
          );
        })}
      </div>
      {perPerson && (
        <p className="text-label font-normal text-muted-foreground">
          Solo para ti. Para los dos, cámbialo en «Casa».
        </p>
      )}
      {error && (
        <p role="alert" className="text-body text-destructive">
          {error}
        </p>
      )}
    </div>
  );

  return { trigger, panel };
}
