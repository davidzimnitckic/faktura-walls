-- Local PostgreSQL installs the auth.uid() stub before applying this file.
create table public.profiles (
  id uuid primary key references auth.users(id) on delete restrict, full_name text not null,
  email text not null unique, role text not null check (role in ('admin','master')),
  is_active boolean not null default true, last_sign_in_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.site_settings (
  key text primary key, value jsonb not null, updated_by uuid references public.profiles,
  updated_at timestamptz not null default now()
);
create table public.portfolio_categories (
  id uuid primary key default gen_random_uuid(), title text not null, slug text not null unique,
  sort_order integer not null default 0, is_active boolean not null default true
);
create table public.media_assets (
  id uuid primary key, url text not null unique, thumb text not null unique,
  width integer not null check(width > 0), height integer not null check(height > 0),
  uploaded_by uuid references public.profiles, created_at timestamptz not null default now()
);
create table public.portfolio_projects (
  id uuid primary key default gen_random_uuid(), title text not null, slug text not null unique,
  description text not null, category_id uuid not null references public.portfolio_categories,
  status text not null check(status in ('draft','published','archived')),
  is_featured boolean not null default false, sort_order integer not null default 0,
  seo_title text not null default '', seo_description text not null default '',
  cover_image_id uuid references public.media_assets, published_at timestamptz,
  updated_at timestamptz not null default now()
);
create table public.portfolio_images (
  project_id uuid not null references public.portfolio_projects on delete cascade,
  id uuid not null references public.media_assets, alt text not null, caption text not null default '',
  sort_order integer not null default 0, primary key(project_id,id)
);
create table public.services (
  id uuid primary key default gen_random_uuid(), title text not null, slug text not null unique,
  short_description text not null, description text not null, image_id uuid references public.media_assets,
  image_alt text, image_caption text, benefits jsonb not null default '[]', project_ids jsonb not null default '[]',
  sort_order integer not null default 0, is_published boolean not null default false,
  seo_title text not null default '', seo_description text not null default '',
  updated_at timestamptz not null default now()
);
create table public.leads (
  id uuid primary key default gen_random_uuid(), public_number bigint generated always as identity (start with 1001) unique,
  name text not null, phone text not null, email text not null default '',
  service_id uuid references public.services on delete set null, service_title text,
  message text not null default '', status text not null default 'new' check(status in ('new','contacted','in_progress','completed','cancelled')),
  source text not null, assigned_to uuid references public.profiles,
  consent_at timestamptz not null default now(), consent_version text not null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.lead_notes (
  id uuid primary key default gen_random_uuid(), lead_id uuid not null references public.leads,
  author_id uuid not null references public.profiles, body text not null, created_at timestamptz not null default now()
);
create table public.lead_events (
  id uuid primary key default gen_random_uuid(), lead_id uuid not null references public.leads,
  actor_id uuid references public.profiles, event_type text not null, body text not null default '',
  old_value jsonb, new_value jsonb, note_id uuid references public.lead_notes, created_at timestamptz not null default clock_timestamp()
);
create table public.reviews (
  id uuid primary key default gen_random_uuid(), author_name text not null, body text not null,
  rating smallint check(rating between 1 and 5), status text not null default 'pending' check(status in ('pending','approved','rejected','archived')),
  consent_at timestamptz not null default now(), consent_version text not null,
  moderated_by uuid references public.profiles, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.notifications (
  id uuid primary key default gen_random_uuid(), recipient_id uuid not null references public.profiles,
  title text not null, body text not null, entity_type text not null check(entity_type in ('lead','review')),
  entity_id uuid not null, read_at timestamptz, created_at timestamptz not null default now()
);
create table public.audit_logs (
  id uuid primary key default gen_random_uuid(), actor_id uuid references public.profiles, action text not null,
  entity_type text not null, entity_id text not null, safe_metadata jsonb,
  created_at timestamptz not null default clock_timestamp()
);
create table public.email_events (
  id uuid primary key default gen_random_uuid(), event_key text unique not null, recipient text not null, template text not null,
  entity_id uuid, status text not null check(status in ('queued','sending','sent','failed','unconfigured')),
  provider_message_id text, error_summary text not null default '', attempts integer not null default 0,
  next_at timestamptz not null default now(), created_at timestamptz not null default now(), sent_at timestamptz
);
create table public.notification_preferences (
  user_id uuid primary key references public.profiles, email_new_lead boolean not null default true,
  email_new_review boolean not null default true, in_app_new_lead boolean not null default true,
  in_app_new_review boolean not null default true, updated_at timestamptz not null default now()
);
create table public.app_sessions (
  token_hash text primary key, user_id uuid not null references public.profiles,
  expires_at timestamptz not null, kind text not null check(kind in ('login','reset'))
);
create index app_sessions_user on public.app_sessions(user_id);
create index leads_created on public.leads(created_at desc);
create index leads_status on public.leads(status,created_at desc);
create index leads_phone on public.leads(phone);
create index leads_assigned on public.leads(assigned_to);
create index leads_service on public.leads(service_id);
create index projects_status on public.portfolio_projects(status,sort_order);
create index projects_category on public.portfolio_projects(category_id);
create index reviews_status on public.reviews(status,created_at desc);
create index notification_inbox on public.notifications(recipient_id,read_at,created_at desc);
create index lead_events_history on public.lead_events(lead_id,created_at desc);
create index lead_notes_history on public.lead_notes(lead_id,created_at desc);
create index mail_queue on public.email_events(status,next_at);

-- Writes go through the Node API only. No PostgREST write grants, even for admins.
do $$
declare t text;
begin
  foreach t in array array['profiles','site_settings','portfolio_categories','media_assets','portfolio_projects','portfolio_images','services','leads','lead_notes','lead_events','reviews','notifications','audit_logs','email_events','notification_preferences','app_sessions']
  loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on table public.%I from public, anon, authenticated',t);
  end loop;
end $$;

create function public.wall_role() returns text
  language sql stable security definer set search_path = ''
  as $$select role from public.profiles where id=auth.uid() and is_active$$;
revoke all on function public.wall_role() from public;
grant execute on function public.wall_role() to authenticated, anon;

grant select on public.portfolio_categories,public.portfolio_projects,public.portfolio_images to anon,authenticated;
grant select (id,title,slug,short_description,description,image_id,image_alt,image_caption,benefits,sort_order,is_published,seo_title,seo_description) on public.services to anon,authenticated;
grant select (id,author_name,body,rating,status,created_at) on public.reviews to anon,authenticated;
create policy category_read on public.portfolio_categories for select using(is_active or public.wall_role() is not null);
create policy project_read on public.portfolio_projects for select using (
  (status='published' and exists(select from public.portfolio_categories c where c.id=category_id and c.is_active))
  or public.wall_role() is not null);
create policy image_read on public.portfolio_images for select using(exists(select from public.portfolio_projects p where p.id=project_id));
create policy service_read on public.services for select using(is_published or public.wall_role() is not null);
create policy review_read on public.reviews for select using(status='approved' or public.wall_role() is not null);

grant select on public.profiles,public.notifications,public.notification_preferences,public.audit_logs,public.email_events,public.site_settings,public.media_assets to authenticated;
create policy profile_read on public.profiles for select to authenticated using (
  public.wall_role()='admin' or (id=auth.uid() and public.wall_role()='master'));
create policy notification_read on public.notifications for select to authenticated using (
  public.wall_role() is not null and recipient_id=auth.uid());
create policy preference_read on public.notification_preferences for select to authenticated using (
  public.wall_role() is not null and user_id=auth.uid());
create policy audit_read on public.audit_logs for select to authenticated using(public.wall_role()='admin');
create policy email_read on public.email_events for select to authenticated using(public.wall_role()='admin');
create policy settings_read on public.site_settings for select to authenticated using(public.wall_role()='admin');
create policy asset_read on public.media_assets for select to authenticated using(public.wall_role() is not null);

-- CRM reads for masters go through the paginated API with export control.
grant select on public.leads,public.lead_notes,public.lead_events to authenticated;
create policy lead_read on public.leads for select to authenticated using(public.wall_role()='admin');
create policy note_read on public.lead_notes for select to authenticated using(public.wall_role()='admin');
create policy event_read on public.lead_events for select to authenticated using(public.wall_role()='admin');

do $$
begin
  if exists(select from pg_publication where pubname='supabase_realtime') then
    alter publication supabase_realtime add table public.notifications;
  end if;
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets(id,name,public,allowed_mime_types)
    values('wall-photos','wall-photos',false,array['image/webp']) on conflict(id) do nothing;
  end if;
end $$;
