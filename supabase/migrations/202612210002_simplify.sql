-- Only update the original wording, preserving custom text and past consent records.
update public.site_settings set value=jsonb_set(value,'{privacy}',to_jsonb(replace(value->>'privacy','Адрес электронной почты, выбранную услугу и комментарий можно указать по желанию.', 'Выбранную услугу и комментарий можно указать по желанию.')))
where key='site' and value->>'privacy' like '%Адрес электронной почты, выбранную услугу и комментарий можно указать по желанию.%';
-- Preserve any historical deliveries on upgraded installations.
do $$ begin
  if not exists (select 1 from public.email_events) then
    drop table public.email_events;
  end if;
end $$;
