-- #329: pasar a Recomendado podía fallar siempre con «No se ha podido guardar». La migración del modo
-- Recomendado (20270113120000) pasó la proteína y la grasa a numeric(4,2), pero el mínimo se quedó en
-- numeric(3,1): con una proteína recomendada de 1,76 g/kg el cliente recorta el mínimo a 1,76, Postgres lo
-- redondeaba a 1,8 al guardarlo y el CHECK de mínimo <= objetivo rechazaba la fila (1,8 > 1,76).
-- El mínimo lleva los mismos dos decimales que el objetivo al que se recorta; rangos y CHECK no cambian.
alter table public.person_profiles
  alter column protein_min_g_per_kg type numeric(4,2);
