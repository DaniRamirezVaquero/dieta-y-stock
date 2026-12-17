-- Las unidades caseras empiezan siempre por mayúscula, vengan de donde vengan (ficha, importación, ticket,
-- catálogos de partida): el teclado del móvil ya la pone y el resto se creaban en minúscula.
-- El índice único (food_id, lower(name)) y las RPC comparan sin distinguir mayúsculas: no cambia nada más.
create function private.capitalize_unit_name()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.name := upper(left(new.name, 1)) || substr(new.name, 2);
  return new;
end;
$$;

create trigger food_units_capitalize_name
  before insert or update of name on public.food_units
  for each row execute function private.capitalize_unit_name();

update public.food_units
set name = name
where left(name, 1) <> upper(left(name, 1));
