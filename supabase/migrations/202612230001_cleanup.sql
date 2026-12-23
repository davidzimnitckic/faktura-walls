-- Only update the original wording, preserving custom text and past consent records.
update public.site_settings set value=jsonb_set(value,'{privacy}',to_jsonb(replace(value->>'privacy','Адрес электронной почты, выбранную услугу и комментарий можно указать по желанию.', 'Выбранную услугу и комментарий можно указать по желанию.')))
where key='site' and value->>'privacy' like '%Адрес электронной почты, выбранную услугу и комментарий можно указать по желанию.%';

update public.site_settings set value=value-'email' where key='site' and value ? 'email';
update public.site_settings set value=value-'notification_email' where key='integrations' and value ? 'notification_email';
drop table if exists public.email_events;
-- Keep contact details already provided by customers on older installations.
do $$ begin
  if not exists (select 1 from public.leads l where coalesce(to_jsonb(l)->>'email','') <> '') then
    alter table public.leads drop column if exists email;
  end if;
end $$;
