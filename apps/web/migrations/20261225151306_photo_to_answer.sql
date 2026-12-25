-- FaultSlip: photo to answer.
--
-- The public Data API gets no access to any table here. Only the app's server code
-- reads and writes them. The triggers below bind that server code too.

create schema private;

create table public.jobs (
  id              uuid primary key default gen_random_uuid(),
  customer_name   text not null check (length(customer_name) between 1 and 80),
  customer_phone  text not null check (customer_phone ~ '^\+?[0-9]{7,15}$'),
  car_model       text not null check (length(car_model) between 1 and 80),
  car_year        int  not null check (car_year between 1950 and 2100),
  link_token_hash text not null unique check (link_token_hash ~ '^[0-9a-f]{64}$'),
  link_expires_at timestamptz not null,
  created_at      timestamptz not null default now()
);

create table public.photos (
  id         uuid primary key default gen_random_uuid(),
  job_id     uuid not null references public.jobs (id) on delete restrict,
  image      bytea not null check (octet_length(image) between 1 and 204800),
  type       text not null default 'image/jpeg' check (type = 'image/jpeg'),
  created_at timestamptz not null default now(),
  unique (id, job_id)
);
create index photos_job_idx on public.photos (job_id);

-- A slip's words and prices never change. A change is a new row that replaces the old one.
create table public.slips (
  id          uuid primary key default gen_random_uuid(),
  job_id      uuid not null references public.jobs (id) on delete restrict,
  photo_id    uuid not null,
  version     int  not null default 1 check (version >= 1),
  replaces_id uuid unique references public.slips (id) on delete restrict,
  note        text not null check (length(note) between 3 and 1000),
  warning     text not null check (warning in ('can_wait', 'fix_soon', 'not_safe')),
  condition   text not null check (condition in ('new', 'tokunbo', 'none')),
  part_kobo   bigint not null check (part_kobo between 0 and 10000000000),
  labour_kobo bigint not null check (labour_kobo between 0 and 10000000000),
  state       text not null default 'sent' check (state in ('sent', 'approved', 'declined', 'replaced')),
  created_at  timestamptz not null default now(),
  check (part_kobo + labour_kobo > 0),
  check ((version = 1) = (replaces_id is null)),
  foreign key (photo_id, job_id) references public.photos (id, job_id) on delete restrict
);
create index slips_job_idx on public.slips (job_id);
create index slips_photo_idx on public.slips (photo_id, job_id);

create table public.decisions (
  id                uuid primary key default gen_random_uuid(),
  slip_id           uuid not null unique references public.slips (id) on delete restrict,
  answer            text not null check (answer in ('approved', 'declined')),
  understood        boolean not null default false,
  agreed_total_kobo bigint not null,
  warning_shown     text not null check (length(warning_shown) between 1 and 300),
  slip_snapshot     jsonb not null,
  decided_at        timestamptz not null,
  check (answer = 'approved' or understood)
);

create table private.attempts (
  name         text primary key,
  used         int not null,
  window_start timestamptz not null
);

-- Data API: no policies and no grants, so no visitor or signed-in user can reach a row.
alter table public.jobs enable row level security;
alter table public.photos enable row level security;
alter table public.slips enable row level security;
alter table public.decisions enable row level security;
alter table private.attempts enable row level security;
revoke all on public.jobs, public.photos, public.slips, public.decisions from anon, authenticated;

create function private.refuse_change() returns trigger
  language plpgsql set search_path = '' as $$
begin
  raise exception '% on % is not allowed: this record is locked', tg_op, tg_table_name
    using errcode = 'FS001';
end $$;

-- Answers: add only. Never edited, deleted or emptied.
create trigger decisions_locked before update or delete on public.decisions
  for each row execute function private.refuse_change();
create trigger decisions_not_emptied before truncate on public.decisions
  for each statement execute function private.refuse_change();

create trigger photos_locked before update on public.photos
  for each row execute function private.refuse_change();

-- The database, not the app, writes what was agreed and when.
create function private.record_decision() returns trigger
  language plpgsql set search_path = '' as $$
declare
  slip public.slips;
begin
  select * into slip from public.slips where id = new.slip_id for update;
  if not found or slip.state <> 'sent' then
    raise exception 'this slip is not waiting for an answer' using errcode = 'FS002';
  end if;
  if new.agreed_total_kobo is distinct from slip.part_kobo + slip.labour_kobo then
    raise exception 'the price shown is not the price saved' using errcode = 'FS003';
  end if;
  new.slip_snapshot := to_jsonb(slip) - 'state';
  new.decided_at := clock_timestamp();
  return new;
end $$;
create trigger decisions_record before insert on public.decisions
  for each row execute function private.record_decision();

create function private.apply_decision() returns trigger
  language plpgsql set search_path = '' as $$
begin
  update public.slips set state = new.answer where id = new.slip_id;
  return null;
end $$;
create trigger decisions_apply after insert on public.decisions
  for each row execute function private.apply_decision();

create function private.guard_slip() returns trigger
  language plpgsql set search_path = '' as $$
declare
  answered text;
begin
  if tg_op = 'INSERT' then
    if new.state <> 'sent' then
      raise exception 'a new slip has no answer yet' using errcode = 'FS001';
    end if;
    return new;
  end if;

  select answer into answered from public.decisions where slip_id = old.id;

  if tg_op = 'DELETE' then
    if answered is not null then
      raise exception 'an answered slip cannot be deleted' using errcode = 'FS001';
    end if;
    return old;
  end if;

  if to_jsonb(new) - 'state' <> to_jsonb(old) - 'state' then
    raise exception 'a slip cannot be edited: make a new version' using errcode = 'FS001';
  end if;
  if new.state = old.state
     or (old.state = 'sent' and new.state = 'replaced' and answered is null)
     or (old.state = 'sent' and new.state = answered) then
    return new;
  end if;
  raise exception 'a slip cannot go from % to %', old.state, new.state using errcode = 'FS001';
end $$;
create trigger slips_guard before insert or update or delete on public.slips
  for each row execute function private.guard_slip();
