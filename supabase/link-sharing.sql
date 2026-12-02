-- Apply after schema.sql on new installs, or once on existing installations.
create table public.concept_shares (
  concept_id uuid primary key references public.concepts(id) on delete cascade,
  token uuid not null unique default gen_random_uuid()
);
alter table public.concept_shares enable row level security;
revoke all on public.concept_shares from public,anon,authenticated;
grant select on public.concept_shares to authenticated;
create policy shares_admin_read on public.concept_shares for select to authenticated using((select private.is_admin()));
create function private.set_concept_sharing(p_concept_id uuid,p_enabled boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result uuid;
begin
  if not private.is_admin() then raise exception 'Admin required' using errcode='42501'; end if;
  if not exists(select 1 from public.concepts where id=p_concept_id) then raise exception 'Concept not found'; end if;
  if p_enabled is null then raise exception 'Sharing state required'; end if;
  if p_enabled then
    insert into public.concept_shares as s(concept_id) values(p_concept_id)
    on conflict(concept_id) do update set token=s.token returning token into result;
  else
    delete from public.concept_shares where concept_id=p_concept_id;
  end if;
  return result;
end $$;
create function private.get_shared_concept(p_token uuid)
returns table(title text,html text) language sql stable security definer set search_path = '' as $$
  select c.title,d.html from public.concept_shares s
  join public.concepts c on c.id=s.concept_id
  join public.concept_documents d on d.concept_id=c.id
  where s.token=p_token
$$;
create function public.set_concept_sharing(p_concept_id uuid,p_enabled boolean)
returns uuid language sql security invoker set search_path = '' as $$
  select private.set_concept_sharing(p_concept_id,p_enabled)
$$;
create function public.get_shared_concept(p_token uuid)
returns table(title text,html text) language sql stable security invoker set search_path = '' as $$
  select * from private.get_shared_concept(p_token)
$$;
revoke all on function private.set_concept_sharing(uuid,boolean),private.get_shared_concept(uuid),public.set_concept_sharing(uuid,boolean),public.get_shared_concept(uuid) from public,anon,authenticated;
grant usage on schema private to anon;
grant execute on function private.get_shared_concept(uuid),public.get_shared_concept(uuid) to anon,authenticated;
grant execute on function private.set_concept_sharing(uuid,boolean),public.set_concept_sharing(uuid,boolean) to authenticated;
