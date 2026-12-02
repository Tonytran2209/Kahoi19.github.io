-- Existing databases only; no concept, document, account or share link is removed.
alter policy concepts_read on public.concepts using((select private.is_admin()));
alter policy documents_read on public.concept_documents using((select private.is_admin()));
drop table public.concept_grants;
