-- Mejora 80: marca de origen de lo añadido. `proposed` = el batido nació de la propuesta automática (aviso de proteína
-- baja o «Añadir batido»), no de un añadido manual de verdad; así «Hoy» puede ofrecer recalcular su dosis.
-- Compatible hacia atrás: el cliente anterior no la manda y queda en false.
alter table public.meal_additions add column proposed boolean not null default false;
