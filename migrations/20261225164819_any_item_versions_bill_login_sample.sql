-- Any item, slip versions, the final bill, staff login and the public sample.
-- Existing jobs, links, slips and answers are kept.

-- Workshops and staff ---------------------------------------------------------
create table public.workshops (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(name) between 1 and 80),
  phone      text,
  created_at timestamptz not null default now()
);
insert into public.workshops (name) values ('Workshop');

create table public.staff (
  user_id     text primary key references auth."user" (id) on delete cascade,
  workshop_id uuid not null references public.workshops (id) on delete restrict,
  created_at  timestamptz not null default now()
);
create index staff_workshop_idx on public.staff (workshop_id);

-- Jobs: a type of item and what it is, in place of car model and year ---------
alter table public.jobs
  add column workshop_id uuid references public.workshops (id) on delete restrict,
  add column is_sample   boolean not null default false,
  add column item_type   text,
  add column item_name   text;

update public.jobs set
  workshop_id = (select id from public.workshops limit 1),
  item_type = 'car',
  item_name = car_model || ', ' || car_year;

alter table public.jobs
  alter column item_type set not null,
  alter column item_name set not null,
  add check (item_type in ('car', 'phone', 'laptop', 'generator', 'ac', 'appliance', 'other')),
  add check (length(item_name) between 1 and 100),
  -- A sample belongs to no workshop, so it never appears in one.
  add check (is_sample = (workshop_id is null));
create index jobs_workshop_idx on public.jobs (workshop_id, created_at desc);
create index jobs_sample_idx on public.jobs (created_at) where is_sample;

-- A job can be sent more than once. Each send makes a link; older links keep working.
create table public.job_links (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  job_id     uuid not null references public.jobs (id) on delete restrict,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index job_links_job_idx on public.job_links (job_id);
insert into public.job_links (token_hash, job_id, expires_at, created_at)
  select link_token_hash, id, link_expires_at, created_at from public.jobs;

alter table public.jobs
  drop column car_model, drop column car_year, drop column link_token_hash, drop column link_expires_at;

-- Slips: fault_id joins every version of one fault ----------------------------
drop trigger slips_guard on public.slips;

alter table public.slips
  add column fault_id    uuid,
  add column sent_at     timestamptz,
  add column not_done_at timestamptz,
  drop constraint slips_state_check,
  add constraint slips_state_check check (state in ('draft', 'sent', 'approved', 'declined', 'replaced')),
  alter column state set default 'draft';

with recursive chain as (
  select id, id as fault_id from public.slips where replaces_id is null
  union all
  select s.id, c.fault_id from public.slips s join chain c on s.replaces_id = c.id
)
update public.slips s set fault_id = c.fault_id, sent_at = s.created_at from chain c where c.id = s.id;

alter table public.slips
  alter column fault_id set not null,
  add check (state = 'draft' or sent_at is not null),
  add check (not_done_at is null or state in ('approved', 'replaced'));

-- One fault can never be waiting twice, or be in the bill twice.
create unique index slips_one_draft on public.slips (fault_id) where state = 'draft';
create unique index slips_one_sent on public.slips (fault_id) where state = 'sent';
create unique index slips_one_approved on public.slips (fault_id) where state = 'approved';

-- The heading the customer saw, next to the words already kept in warning_shown.
alter table public.decisions
  add column warning_label text check (length(warning_label) between 1 and 60);

-- Data API: still no access for anyone ----------------------------------------
alter table public.workshops enable row level security;
alter table public.staff enable row level security;
alter table public.job_links enable row level security;
revoke all on public.workshops, public.staff, public.job_links from anon, authenticated;

-- Locks -----------------------------------------------------------------------
-- Jobs never change. This also means a real job can't be turned into a sample.
create trigger jobs_locked before update on public.jobs
  for each row execute function private.refuse_change();

-- The clean-up may remove a sample after 24 hours. Nothing else is ever removable once sent.
create function private.is_old_sample(job uuid) returns boolean
  language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.jobs j
    where j.id = job and j.is_sample and j.created_at < now() - interval '24 hours'
  );
$$;

create function private.guard_decision() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE'
     and private.is_old_sample((select s.job_id from public.slips s where s.id = old.slip_id)) then
    return old;
  end if;
  raise exception '% on decisions is not allowed: this record is locked', tg_op using errcode = 'FS001';
end $$;
drop trigger decisions_locked on public.decisions;
create trigger decisions_locked before update or delete on public.decisions
  for each row execute function private.guard_decision();

create or replace function private.record_decision() returns trigger
  language plpgsql set search_path = '' as $$
declare
  slip public.slips;
  job  public.jobs;
begin
  select * into slip from public.slips where id = new.slip_id for update;
  if not found or slip.state <> 'sent' then
    raise exception 'this slip is not waiting for an answer' using errcode = 'FS002';
  end if;
  if new.agreed_total_kobo is distinct from slip.part_kobo + slip.labour_kobo then
    raise exception 'the price shown is not the price saved' using errcode = 'FS003';
  end if;
  if new.warning_label is null then
    raise exception 'the warning heading is missing' using errcode = 'FS003';
  end if;
  select * into job from public.jobs where id = slip.job_id;
  new.slip_snapshot := to_jsonb(slip) - 'state' - 'not_done_at'
    || jsonb_build_object('item_type', job.item_type, 'item_name', job.item_name);
  new.decided_at := clock_timestamp();
  return new;
end $$;

-- Approving a new version takes the old approved version out of the bill.
create or replace function private.apply_decision() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if new.answer = 'approved' then
    update public.slips set state = 'replaced'
    where state = 'approved' and id <> new.slip_id
      and fault_id = (select fault_id from public.slips where id = new.slip_id);
  end if;
  update public.slips set state = new.answer where id = new.slip_id;
  return null;
end $$;

create or replace function private.guard_slip() returns trigger
  language plpgsql set search_path = '' as $$
declare
  previous public.slips;
  answered text;
  movable  constant text[] := array['state', 'sent_at', 'not_done_at'];
  content  constant text[] := array['note', 'warning', 'condition', 'part_kobo', 'labour_kobo', 'photo_id'];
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
create trigger slips_guard before insert or update or delete on public.slips
  for each row execute function private.guard_slip();

create function private.clean_samples() returns int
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
  delete from public.job_links where job_id = any (old_jobs);
  delete from public.jobs where id = any (old_jobs);
  return coalesce(array_length(old_jobs, 1), 0);
end $$;
