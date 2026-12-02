create schema if not exists private;
grant usage on schema private to authenticated;
-- Run once in the Supabase SQL editor as the database owner.
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  role text not null default 'viewer' check (role in ('admin','viewer'))
);
create function private.new_profile() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id,email) values(new.id,lower(new.email));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function private.new_profile();
insert into public.profiles(id,email) select id,lower(email) from auth.users where email is not null on conflict do nothing;
create function private.sync_profile_email() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set email=lower(new.email) where id=new.id;
  return new;
end $$;
create trigger on_auth_user_email_updated after update of email on auth.users for each row execute function private.sync_profile_email();
create function private.is_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.profiles where id=auth.uid() and role='admin')
$$;
create table public.concepts (
  id uuid primary key default gen_random_uuid(),
  title text not null check(length(trim(title)) between 1 and 160),
  description text not null default '' check(length(description)<=2000),
  sector text not null check(sector in ('pharma','health','edu','corp','ngo')),
  status text not null default 'Concept' check(status in ('Concept','In review','Live')),
  created_at timestamptz not null default now()
);
create table public.concept_documents (
  concept_id uuid primary key references public.concepts(id) on delete cascade,
  html text not null check(octet_length(html) between 1 and 2097152)
);
create table public.concept_grants (
  concept_id uuid not null references public.concepts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key(concept_id,user_id)
);
create index on public.concept_grants(user_id);
alter table public.profiles enable row level security;
alter table public.concepts enable row level security;
alter table public.concept_documents enable row level security;
alter table public.concept_grants enable row level security;
create policy profiles_read on public.profiles for select to authenticated using(id=(select auth.uid()) or (select private.is_admin()));
create policy concepts_read on public.concepts for select to authenticated using((select private.is_admin()) or exists(select 1 from public.concept_grants g where g.concept_id=id and g.user_id=(select auth.uid())));
create policy documents_read on public.concept_documents for select to authenticated using((select private.is_admin()) or exists(select 1 from public.concept_grants g where g.concept_id=concept_documents.concept_id and g.user_id=(select auth.uid())));
create policy grants_read on public.concept_grants for select to authenticated using(user_id=(select auth.uid()) or (select private.is_admin()));
create policy grants_insert on public.concept_grants for insert to authenticated with check((select private.is_admin()));
create policy grants_delete on public.concept_grants for delete to authenticated using((select private.is_admin()));
-- Writes to concepts/documents go through the atomic RPC only.
create function private.add_concept(p_title text,p_description text,p_sector text,p_status text,p_html text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare cid uuid;
begin
  if not private.is_admin() then raise exception 'Admin required' using errcode='42501'; end if;
  insert into public.concepts(title,description,sector,status) values(trim(p_title),p_description,p_sector,p_status) returning id into cid;
  insert into public.concept_documents(concept_id,html) values(cid,p_html);
  return cid;
end $$;
create function private.set_user_role(p_user_id uuid,p_role text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Admin required' using errcode='42501'; end if;
  if p_user_id=auth.uid() then raise exception 'Cannot change your own role'; end if;
  update public.profiles set role=p_role where id=p_user_id;
  if not found then raise exception 'User not found'; end if;
end $$;
revoke all on public.profiles,public.concepts,public.concept_documents,public.concept_grants from anon,authenticated;
grant select on public.profiles,public.concepts,public.concept_documents,public.concept_grants to authenticated;
grant insert,delete on public.concept_grants to authenticated;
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
