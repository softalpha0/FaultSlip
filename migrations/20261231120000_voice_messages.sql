-- An optional voice message on a slip. It is kept and locked the same way as a photo.
-- Slips already saved have none, and nothing about them changes.

create table public.voices (
  id         uuid primary key default gen_random_uuid(),
  job_id     uuid not null references public.jobs (id) on delete restrict,
  audio      bytea not null check (octet_length(audio) between 1 and 256000),
  created_at timestamptz not null default now(),
  unique (id, job_id)
);
create index voices_job_idx on public.voices (job_id);

-- Data API: no policies and no grants, as for every other table.
alter table public.voices enable row level security;
revoke all on public.voices from anon, authenticated;

create trigger voices_locked before update on public.voices
  for each row execute function private.refuse_change();

alter table public.slips
  add column voice_id uuid,
  add foreign key (voice_id, job_id) references public.voices (id, job_id) on delete restrict;
-- Each message belongs to one slip only. So a new version can never carry the old message, which may say the old price.
create unique index slips_one_voice on public.slips (voice_id, job_id);

-- As before, and a draft's voice message can also change.
create or replace function private.guard_slip() returns trigger
  language plpgsql set search_path = '' as $$
declare
  previous public.slips;
  answered text;
  movable  constant text[] := array['state', 'sent_at', 'not_done_at'];
  content  constant text[] := array['note', 'warning', 'condition', 'part_kobo', 'labour_kobo', 'photo_id', 'voice_id'];
begin
  if tg_op = 'INSERT' then
    if new.state <> 'draft' or new.sent_at is not null or new.not_done_at is not null then
      raise exception 'a new slip starts as a draft' using errcode = 'FS001';
    end if;
    if new.replaces_id is null then
      new.fault_id := new.id;
      return new;
    end if;
    select * into previous from public.slips where id = new.replaces_id for update;
    if previous.job_id is distinct from new.job_id
       or previous.version + 1 <> new.version
       or previous.state not in ('sent', 'approved', 'declined')
       or exists (select 1 from public.jobs j where j.id = new.job_id and j.is_sample) then
      raise exception 'this slip cannot be replaced' using errcode = 'FS001';
    end if;
    new.fault_id := previous.fault_id;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if old.state = 'draft' or private.is_old_sample(old.job_id) then
      return old;
    end if;
    raise exception 'a slip that was sent cannot be deleted' using errcode = 'FS001';
  end if;

  -- A draft was never shown to anyone, so its content can still change.
  if old.state = 'draft' and new.state = 'draft' then
    if to_jsonb(new) - content <> to_jsonb(old) - content then
      raise exception 'only the content of a draft can change' using errcode = 'FS001';
    end if;
    return new;
  end if;

  if to_jsonb(new) - movable <> to_jsonb(old) - movable then
    raise exception 'a slip cannot be edited: make a new version' using errcode = 'FS001';
  end if;

  if old.state = 'draft' and new.state = 'sent' and new.not_done_at is null then
    new.sent_at := clock_timestamp();
    update public.slips set state = 'replaced'
    where fault_id = new.fault_id and state in ('sent', 'declined');
    return new;
  end if;

  if new.sent_at is distinct from old.sent_at then
    raise exception 'the sending time cannot change' using errcode = 'FS001';
  end if;

  -- Not done: takes approved work off the bill. There is no way back.
  if new.state = old.state then
    if new.not_done_at is distinct from old.not_done_at then
      if old.state <> 'approved' or old.not_done_at is not null then
        raise exception 'only approved work can be marked not done, once' using errcode = 'FS001';
      end if;
      new.not_done_at := clock_timestamp();
    end if;
    return new;
  end if;

  -- Every other move is made by the triggers above, never by a direct update.
  if pg_trigger_depth() > 1 and new.not_done_at is not distinct from old.not_done_at then
    select answer into answered from public.decisions where slip_id = old.id;
    if (old.state = 'sent' and new.state = answered)
       or (old.state in ('sent', 'declined', 'approved') and new.state = 'replaced') then
      return new;
    end if;
  end if;
  raise exception 'a slip cannot go from % to %', old.state, new.state using errcode = 'FS001';
end $$;

-- As before, and voice messages go with their sample.
create or replace function private.clean_samples() returns int
  language plpgsql set search_path = '' as $$
declare
  old_jobs uuid[];
begin
  select coalesce(array_agg(id), '{}') into old_jobs from (
    select id from public.jobs where is_sample and created_at < now() - interval '24 hours'
    order by created_at limit 200 for update skip locked
  ) j;
  delete from public.decisions where slip_id in (select id from public.slips where job_id = any (old_jobs));
  delete from public.slips where job_id = any (old_jobs);
  delete from public.photos where job_id = any (old_jobs);
  delete from public.voices where job_id = any (old_jobs);
  delete from public.job_links where job_id = any (old_jobs);
  delete from public.jobs where id = any (old_jobs);
  return coalesce(array_length(old_jobs, 1), 0);
end $$;
