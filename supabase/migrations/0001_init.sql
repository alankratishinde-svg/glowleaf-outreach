-- Glowleaf creator outreach schema. All access is server-side with the secret key; RLS on, no policies.
create extension if not exists pgcrypto;

create table runs (
  id uuid primary key default gen_random_uuid(),
  token text unique not null,
  file_hash text not null,
  mode text not null check (mode in ('live','sample')),
  status text not null default 'active' check (status in ('active','complete')),
  reminder_at timestamptz not null,
  close_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index on runs (file_hash, created_at);

create table invites (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references runs on delete cascade,
  position int not null,
  invite_id text not null,
  creator_id text not null, name text not null, email text not null, niche text not null default '',
  standard_fee int not null, max_fee int not null,
  campaign text not null, deliverables text not null, post_deadline date not null, manager_email text not null,
  group_key text not null,
  status text not null default 'OPEN' check (status in ('OPEN','CONFIRMED','DECLINED','NO_RESPONSE','ESCALATED')),
  stage text not null default 'awaiting_reply',
  current_offer int, offer_version int not null default 1, agreed_fee int,
  max_counter_sent boolean not null default false, clarification_sent boolean not null default false,
  reminder_sent boolean not null default false, replied boolean not null default false,
  reason text, rule text, consent_event uuid,
  reply_alias text unique not null,
  last_activity timestamptz not null default now(),
  version int not null default 0,
  unique (run_id, invite_id),
  check (status <> 'CONFIRMED' or (agreed_fee is not null and agreed_fee <= max_fee and consent_event is not null))
);

create table events (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references runs on delete cascade,
  invite_pk uuid references invites on delete cascade,
  kind text not null,
  body text, extraction jsonb, rule text, state_before jsonb,
  created_at timestamptz not null default now()
);

create table inbound (
  id uuid primary key default gen_random_uuid(),
  provider_event_id text unique not null,
  email_id text,
  invite_pk uuid references invites on delete cascade,
  from_email text, to_email text, subject text, body text,
  status text not null default 'received' check (status in ('received','processed','failed','ignored')),
  attempts int not null default 0, error text,
  received_at timestamptz not null default now()
);

create table messages (
  id uuid primary key default gen_random_uuid(),
  run_id uuid references runs on delete cascade,
  invite_pk uuid references invites on delete cascade,
  kind text not null,
  audience text not null check (audience in ('creator','manager','uploader')),
  to_email text not null, reply_to text, subject text not null, text text not null,
  idempotency_key text unique not null,
  status text not null default 'queued' check (status in ('queued','sending','accepted','delivered','bounced','failed','suppressed','captured')),
  provider_id text, attempts int not null default 0, error text,
  locked_until timestamptz, next_attempt_at timestamptz not null default now(),
  created_at timestamptz not null default now(), sent_at timestamptz
);
create index on messages (status, next_attempt_at);

create table suppressions (
  email text not null, scope text not null, created_at timestamptz not null default now(),
  primary key (email, scope)
);

create table summaries (
  run_id uuid not null references runs on delete cascade,
  group_key text not null, subject text not null, body text not null,
  created_at timestamptz not null default now(),
  primary key (run_id, group_key)
);

create table feedback (
  id uuid primary key default gen_random_uuid(),
  invite_pk uuid not null references invites on delete cascade,
  event_id uuid references events on delete set null,
  quote text not null, suggested_intent text not null, suggested_amount int,
  reviewer text not null, parser_version text not null,
  preview jsonb not null, applied boolean not null default false, approved_fixture boolean not null default false,
  created_at timestamptz not null default now()
);

alter table runs enable row level security; alter table invites enable row level security;
alter table events enable row level security; alter table inbound enable row level security;
alter table messages enable row level security; alter table suppressions enable row level security;
alter table summaries enable row level security; alter table feedback enable row level security;

-- Atomic state change + outbound messages + audit event, guarded by optimistic version.
create or replace function apply_transition(p_invite uuid, p_version int, p_patch jsonb, p_messages jsonb, p_event jsonb, p_suppress_scope text default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare r invites; ev uuid;
begin
  select * into r from invites where id = p_invite and version = p_version for update;
  if not found then return false; end if;
  insert into events (run_id, invite_pk, kind, body, extraction, rule, state_before)
    values (r.run_id, r.id, p_event->>'kind', p_event->>'body', p_event->'extraction', p_event->>'rule', to_jsonb(r))
    returning id into ev;
  r := jsonb_populate_record(r, p_patch);
  if r.status = 'CONFIRMED' and r.consent_event is null then r.consent_event := ev; end if;
  update invites set status = r.status, stage = r.stage, current_offer = r.current_offer, offer_version = r.offer_version,
    agreed_fee = r.agreed_fee, max_counter_sent = r.max_counter_sent, clarification_sent = r.clarification_sent,
    reminder_sent = r.reminder_sent, replied = r.replied, reason = r.reason, rule = coalesce(p_event->>'rule', r.rule),
    consent_event = r.consent_event, version = r.version + 1, last_activity = now()
  where id = p_invite;
  insert into messages (run_id, invite_pk, kind, audience, to_email, reply_to, subject, text, idempotency_key, status)
    select r.run_id, r.id, m.kind, m.audience, m.to_email, m.reply_to, m.subject, m.text, m.idempotency_key, coalesce(m.status, 'queued')
    from jsonb_to_recordset(coalesce(p_messages, '[]')) as m(kind text, audience text, to_email text, reply_to text, subject text, text text, idempotency_key text, status text)
  on conflict (idempotency_key) do nothing;
  if p_suppress_scope is not null then
    insert into suppressions (email, scope) values (r.email, p_suppress_scope) on conflict do nothing;
    update messages set status = 'suppressed' where to_email = r.email and audience = 'creator' and status in ('queued','sending')
      and run_id in (select id from runs where p_suppress_scope = 'brand' and mode = 'live' or id::text = p_suppress_scope);
  end if;
  return true;
end $$;

-- Claim due messages for dispatch; stale 'sending' rows are reclaimed (resend uses the same idempotency key).
create or replace function claim_messages(p_limit int)
returns setof messages language sql security definer set search_path = public as $$
  update messages set status = 'sending', attempts = attempts + 1, locked_until = now() + interval '2 minutes'
  where id in (
    select id from messages
    where (status = 'queued' or (status = 'sending' and locked_until < now())) and next_attempt_at <= now()
    order by created_at limit p_limit for update skip locked)
  returning *;
$$;

revoke execute on function apply_transition, claim_messages from public, anon, authenticated;
