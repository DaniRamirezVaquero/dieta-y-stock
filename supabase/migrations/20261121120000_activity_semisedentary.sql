-- Nivel de actividad intermedio: sedentario que entrena 1–2 días a la semana (factor 1,3 en el cliente).
alter type public.activity_level add value if not exists 'semisedentary' after 'sedentary';
