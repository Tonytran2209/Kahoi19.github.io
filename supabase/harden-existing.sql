create schema if not exists private;
grant usage on schema private to authenticated;
alter function public.new_profile() set schema private;
alter function public.sync_profile_email() set schema private;
alter function public.is_admin() set schema private;
alter function public.add_concept(text,text,text,text,text) set schema private;
alter function public.set_user_role(uuid,text) set schema private;
create or replace function private.add_concept(p_title text,p_description text,p_sector text,p_status text,p_html text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare cid uuid;
begin
  if not private.is_admin() then raise exception 'Admin required' using errcode='42501'; end if;
  insert into public.concepts(title,description,sector,status) values(trim(p_title),p_description,p_sector,p_status) returning id into cid;
  insert into public.concept_documents(concept_id,html) values(cid,p_html);
  return cid;
end $$;
create or replace function private.set_user_role(p_user_id uuid,p_role text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Admin required' using errcode='42501'; end if;
  if p_user_id=auth.uid() then raise exception 'Cannot change your own role'; end if;
  update public.profiles set role=p_role where id=p_user_id;
  if not found then raise exception 'User not found'; end if;
end $$;
drop policy profiles_read on public.profiles;
drop policy concepts_read on public.concepts;
drop policy documents_read on public.concept_documents;
drop policy grants_read on public.concept_grants;
drop policy grants_admin on public.concept_grants;
create policy profiles_read on public.profiles for select to authenticated using(id=(select auth.uid()) or (select private.is_admin()));
create policy concepts_read on public.concepts for select to authenticated using((select private.is_admin()) or exists(select 1 from public.concept_grants g where g.concept_id=id and g.user_id=(select auth.uid())));
create policy documents_read on public.concept_documents for select to authenticated using((select private.is_admin()) or exists(select 1 from public.concept_grants g where g.concept_id=concept_documents.concept_id and g.user_id=(select auth.uid())));
create policy grants_read on public.concept_grants for select to authenticated using(user_id=(select auth.uid()) or (select private.is_admin()));
create policy grants_insert on public.concept_grants for insert to authenticated with check((select private.is_admin()));
create policy grants_delete on public.concept_grants for delete to authenticated using((select private.is_admin()));
-- Explicit revocation also removes Supabase's default authenticated function grants.
revoke all on all functions in schema private from public,anon,authenticated;
grant execute on function private.is_admin(),private.add_concept(text,text,text,text,text),private.set_user_role(uuid,text) to authenticated;
-- Only SECURITY INVOKER wrappers are exposed as Data API RPCs.
create function public.add_concept(p_title text,p_description text,p_sector text,p_status text,p_html text)
returns uuid language sql security invoker set search_path = '' as $$
  select private.add_concept(p_title,p_description,p_sector,p_status,p_html)
$$;
create function public.set_user_role(p_user_id uuid,p_role text)
returns void language sql security invoker set search_path = '' as $$
  select private.set_user_role(p_user_id,p_role)
$$;
revoke all on function public.add_concept(text,text,text,text,text),public.set_user_role(uuid,text) from public,anon,authenticated;
grant execute on function public.add_concept(text,text,text,text,text),public.set_user_role(uuid,text) to authenticated;
