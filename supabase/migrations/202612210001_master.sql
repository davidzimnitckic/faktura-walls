-- Keep authorship links in historical records, but only one login is active.
-- For an installation with only a former administrator, keep that login.
update public.profiles set is_active=false
 where is_active and id <> (select id from public.profiles where is_active
 order by (role='master') desc, (email='master@local.test') desc, last_sign_in_at desc nulls last, id limit 1);
delete from public.app_sessions where user_id in (select id from public.profiles where not is_active);
update public.profiles set role='master',
 full_name=case when is_active and full_name='Администратор' then 'Мастер' else full_name end
 where role='admin';
alter table public.profiles drop constraint profiles_role_check;
alter table public.profiles add constraint profiles_role_check check(role='master');
create unique index single_active_master on public.profiles(is_active) where is_active;

alter table public.leads add column opened_at timestamptz;
update public.leads l set opened_at=l.updated_at
where status<>'new' or exists (select 1 from public.notifications n
 where n.entity_type='lead' and n.entity_id=l.id and n.read_at is not null);
create index leads_unopened on public.leads(created_at desc) where opened_at is null;

-- The server owns private reads and writes. Keep the existing restricted table grants.
alter policy profile_read on public.profiles using (id=auth.uid() and public.wall_role()='master');
alter policy lead_read on public.leads using (false);
alter policy event_read on public.lead_events using (false);
alter policy note_read on public.lead_notes using (false);
alter policy audit_read on public.audit_logs using (false);
alter policy email_read on public.email_events using (false);
alter policy settings_read on public.site_settings using (false);
alter policy revision_read on public.consent_revisions using (false);
