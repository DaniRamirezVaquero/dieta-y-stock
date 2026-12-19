-- Fase 26 A2: importar la dieta desde el agente por el MCP. El agente deja el JSON ya validado como borrador de la casa;
-- la persona lo abre en «Importar dieta», revisa y guarda ella, igual que con Gemini. Nunca se guarda una dieta directa.
create table public.diet_import_drafts (
  household_id uuid primary key references public.households on delete cascade,
  text text not null check (length(text) between 2 and 200000),
  created_by uuid not null,
  created_at timestamptz not null default now()
);

alter table public.diet_import_drafts enable row level security;
create policy "diet_import_drafts: miembros leen" on public.diet_import_drafts for select to authenticated
  using ((select private.is_household_member(household_id)));
create policy "diet_import_drafts: miembros descartan" on public.diet_import_drafts for delete to authenticated
  using ((select private.is_household_member(household_id)));
revoke all on public.diet_import_drafts from anon, authenticated;
grant select, delete on public.diet_import_drafts to authenticated;

-- Un solo borrador por casa: el nuevo sustituye al anterior.
create function public.mcp_save_diet_draft(person uuid, hid uuid, txt text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.mcp_as(person, hid);
  insert into public.diet_import_drafts (household_id, text, created_by) values (hid, txt, person)
  on conflict (household_id) do update set text = excluded.text, created_by = excluded.created_by, created_at = now();
  insert into public.mcp_audit (household_id, user_id, tool, detail)
  values (hid, person, 'importar_dieta', jsonb_build_object('chars', length(txt)));
end;
$$;
revoke execute on function public.mcp_save_diet_draft(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.mcp_save_diet_draft(uuid, uuid, text) to service_role;
