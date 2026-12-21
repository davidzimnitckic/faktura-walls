-- Store the actual policy revisions referenced by consent_version.
create table public.consent_revisions (
  version text primary key,
  body text not null,
  created_at timestamptz not null default now()
);
alter table public.consent_revisions enable row level security;
revoke all on public.consent_revisions from public,anon,authenticated;
grant select on public.consent_revisions to authenticated;
create policy revision_read on public.consent_revisions for select to authenticated using(public.wall_role()='admin');
