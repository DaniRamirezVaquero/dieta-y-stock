import { useMealSwitch, type MealSwitchProps } from "./useMealSwitch";

// «Cambiar desayuno» en la tarjeta desplegada: el botón y, debajo, las opciones.
export function MealSwitch(props: MealSwitchProps) {
  const change = useMealSwitch(props);
  return (
    <div className="flex flex-col gap-2.5">
      {change?.trigger("ghost")}
      {change?.panel}
    </div>
  );
}
