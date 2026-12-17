-- Quinto tipo de trozo de la importación: foods (datos de los alimentos que ningún otro trozo declaró).
alter table public.diet_import_chunks drop constraint diet_import_chunks_kind_check;
alter table public.diet_import_chunks
  add constraint diet_import_chunks_kind_check check (kind in ('outline', 'fixed', 'week', 'dishes', 'foods'));
