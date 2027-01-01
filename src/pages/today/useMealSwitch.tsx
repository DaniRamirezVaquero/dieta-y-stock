import { ArrowLeftRight, Check } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Appear } from "@/components/Appear";
import { Button } from "@/components/ui/button";
import type { MenuEntry } from "@/lib/dayMenu";
import { MEAL_LABEL } from "@/lib/dietLabels";
import type { DietOption } from "@/lib/diets";
import { mealSwitch } from "@/lib/mealSwitch";
import { formatDecimal } from "@/lib/decimal";
import { savePlan, setPersonChoices } from "@/lib/plan";
import type { CookingBatch } from "@/lib/planResolve";
import { optionKcal, type SwitchOrigin } from "@/lib/switchKcal";
import { cn } from "@/lib/utils";
import { TILE, TILE_COMPACT } from "./tileClass";
import type { DayPerson, DayView } from "./useDayPortions";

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
  // Las kcal de cada opción (issue 303): el día y quienes se ven. Sin ellos no salen.
  view?: DayView;
  people?: DayPerson[];
  // Se ha elegido otra: la opción que había antes, para decir qué otras comidas se mueven.
  onSwitch?: (origin: SwitchOrigin) => void;
};

// Dónde va el botón: en la tarjeta desplegada, entre las fichas de la plegada o solo a lo ancho.
export type SwitchVariant = "ghost" | "tile" | "wide";

// Lo elegido se ve un momento antes de plegarse la lista.
const HOLD_MS = 120;

const isStill = () =>
  Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

// «Cambiar desayuno»: las marcadas de la comida, apiladas; un toque guarda la elegida para este día.
// El botón y la lista van por separado porque en la tarjeta plegada el botón es una ficha de una fila.
// Sin `props` no se ofrece cambiar.
export function useMealSwitch(
  props: MealSwitchProps | null
): { trigger: (variant: SwitchVariant) => ReactNode; panel: ReactNode } | null {
  const [open, setOpen] = useState(false);
  // Lo último elegido, desde el toque hasta que llega el día recargado.
  const [pending, setPending] = useState<{ id: string; saving: boolean } | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const listId = useId();
  // Los guardados van en fila: el último toque es el que queda.
  const queue = useRef(Promise.resolve());
  const latest = useRef(0);
  const written = useRef(false);

  const arrived =
    pending !== null && !pending.saving && props?.shown.id === pending.id;
  useEffect(() => {
    if (!arrived) return;
    const timer = window.setTimeout(
      () => {
        setOpen(false);
        setPending(null);
        // Solo si el foco sigue en la lista (o se ha perdido): si ya está en otro sitio, no se le quita.
        const focused = document.activeElement;
        if (focused === document.body || document.getElementById(listId)?.contains(focused)) button.current?.focus();
      },
      isStill() ? 0 : HOLD_MS
    );
    return () => window.clearTimeout(timer);
  }, [arrived, listId]);

  if (!props) return null;
  const { entry, shown, defaultOption, date, householdId, userId, perPerson, batches, onChanged, view, people = [], onSwitch } = props;
  // Solo con la lista abierta: recalcular el día por cada opción no es gratis.
  const kcalFor = (option: DietOption) =>
    view && (open || pending)
      ? people.flatMap((person) => {
          const kcal = optionKcal(view, person, entry.meal, option);
          return kcal === null ? [] : [{ name: person.member.displayName, kcal }];
        })
      : [];
  const mealName = MEAL_LABEL[entry.meal].toLowerCase();
  const marked = pending?.id ?? shown.id;

  const choose = (picked: DietOption) => {
    if (picked.id === marked) {
      setOpen(false);
      return;
    }
    const turn = ++latest.current;
    onSwitch?.({ optionId: shown.id, userId: perPerson ? userId : null });
    setPending({ id: picked.id, saving: true });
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
    queue.current = queue.current.then(async () => {
      const saved =
        result.kind === "house"
          ? await savePlan(householdId, [result.change], result.dropped)
          : await setPersonChoices(householdId, [result.change]);
      if (!saved.error) written.current = true;
      if (turn !== latest.current) return;
      if (saved.error) {
        setPending(null);
        setError(saved.error.message);
        // Si un toque anterior sí se guardó, la tarjeta tiene que enseñarlo.
        if (written.current) onChanged();
      } else {
        setPending({ id: picked.id, saving: false });
        onChanged();
      }
      written.current = false;
    });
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

  const panel = (
    <Appear show={open} slow className="-mt-2.5" innerClassName="pt-2.5">
      <div id={listId} className="flex flex-col gap-2">
        <div
          role="group"
          aria-label={`${MEAL_LABEL[entry.meal]} de hoy`}
          aria-busy={pending !== null}
          className="flex flex-col gap-2"
        >
          {entry.slot.options.map((option) => {
            const current = option.id === marked;
            const figures = kcalFor(option);
            // Con una sola persona, a la derecha; con más, bajo el nombre y una por persona.
            const several = people.length > 1;
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={current}
                onClick={() => choose(option)}
                className={cn(
                  "flex min-h-11 w-full items-center gap-2.5 rounded-control px-3.5 py-2 text-left text-body font-medium [transition:background-color_120ms_ease-out,color_0s_50ms]",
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
                <span className="min-w-0 flex-1 text-balance break-words">
                  {option.name}
                  {several && figures.length > 0 && (
                    <span className="block text-[13.5px] font-[650] tabular-nums">
                      {figures.map((item) => `${item.name} ${formatDecimal(item.kcal, 0)}`).join(" · ")} kcal
                    </span>
                  )}
                </span>
                {!several && figures.length > 0 && (
                  <span className="shrink-0 whitespace-nowrap text-[13.5px] font-[650] tabular-nums">
                    {formatDecimal(figures[0].kcal, 0)} kcal
                  </span>
                )}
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
    </Appear>
  );

  return { trigger, panel };
}
