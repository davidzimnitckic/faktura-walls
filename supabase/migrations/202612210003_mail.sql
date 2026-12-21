alter table public.leads add column if not exists email text not null default '';

create table if not exists public.email_events (
  id uuid primary key default gen_random_uuid(),
  event_key text unique not null,
  recipient text not null,
  template text not null,
  entity_id uuid,
  status text not null check(status in ('queued','sending','sent','failed','unconfigured')),
  provider_message_id text,
  error_summary text not null default '',
  attempts integer not null default 0,
  next_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

alter table public.email_events enable row level security;
revoke all on table public.email_events from public, anon, authenticated;
create index if not exists mail_queue on public.email_events(status,next_at);

update public.site_settings
set value=jsonb_set(
  value,
  '{privacy}',
  to_jsonb(replace(
    value->>'privacy',
    'Выбранную услугу и комментарий можно указать по желанию.',
    'Адрес электронной почты, выбранную услугу и комментарий можно указать по желанию.'
  ))
)
where key='site'
  and value->>'privacy' like '%Выбранную услугу и комментарий можно указать по желанию.%';
