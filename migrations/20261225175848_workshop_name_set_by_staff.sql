-- Staff now set their workshop's name. Until they do, it is empty and the app asks for it before the first send.
alter table public.workshops alter column name drop not null;
update public.workshops set name = null where name = 'Workshop'; -- the stand-in from the last migration
