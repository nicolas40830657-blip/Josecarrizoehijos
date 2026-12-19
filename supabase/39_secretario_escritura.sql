alter table secretario_config add column if not exists actor_id uuid references perfiles(id);
update secretario_config set actor_id = '1d990818-fa5c-45eb-bbf0-fcf8deae4376' where id = 1 and actor_id is null;
