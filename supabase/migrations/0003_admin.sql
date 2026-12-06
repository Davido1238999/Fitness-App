-- 0003_admin.sql
-- Accounts (suspend/block), admin console, audit log, App Store subscription mirror,
-- Apple offer codes + promotional offers, in-app promotions, settings, rate limits.
-- Every new table: RLS enabled, NO policies, privileges revoked from anon/authenticated (server only).
-- Every function: SECURITY DEFINER, search_path '', EXECUTE for service_role only,
-- except account_can_read(), account_can_write(), my_account_status() (authenticated).
--
-- The first owner is created by hand in the SQL editor (never automated):
--   insert into public.admins (user_id, role, display_name)
--   select id, 'owner', '<name>' from auth.users
--   where lower(email) = lower('<owner email>') and email_confirmed_at is not null;
-- Run it only for an account whose password and MFA factors are known to be the owner's own
-- (see README: reset the password first and check auth.mfa_factors is empty for that user).

-- ═══════════════ 1. Types
create type public.account_state     as enum ('active','suspended','blocked');
create type public.admin_role        as enum ('support','admin','owner');            -- ascending power
create type public.ban_sync          as enum ('none','pending','applied','failed');
create type public.sub_state         as enum ('active','grace','billing_retry','expired','revoked','refunded');
create type public.audience          as enum ('all','non_pro','pro','trial','lapsed','billing_issue','users');
create type public.cta_kind          as enum ('none','paywall','promo_offer','offer_code','url');
create type public.placement         as enum ('home_banner','sheet','paywall_banner');
create type public.code_kind         as enum ('one_time','custom');
create type public.code_status       as enum ('available','assigned','exported','redeemed','void');
create type public.assignment_status as enum ('assigned','revealed','redeemed','revoked');

-- ═══════════════ 2. Admins, notes, audit
create table public.admins (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  role         public.admin_role not null,
  display_name text not null default '' check (char_length(display_name) <= 60),
  created_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  disabled_at  timestamptz,
  granted_at      timestamptz not null default now(),   -- sessions older than this are never admin sessions
  password_set_at timestamptz default now()              -- null = invited, must choose a password after the first sign-in
);

create function public._admins_keep_owner() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.admins)
     and not exists (select 1 from public.admins where role = 'owner' and disabled_at is null) then
    raise exception 'last_owner' using errcode = 'P0001';
  end if;
  return null;
end $$;
create constraint trigger admins_keep_owner after update or delete on public.admins
  deferrable initially deferred for each row execute function public._admins_keep_owner();

create table public.admin_user_notes (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  author_id  uuid references auth.users (id) on delete set null,
  body       text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index on public.admin_user_notes (user_id, created_at desc);

create table public.admin_audit_log (
  id          bigint generated always as identity primary key,
  at          timestamptz not null default now(),
  actor_id    uuid,                 -- null = system (app self-service, cron)
  actor_email text,
  actor_role  public.admin_role,
  action      text not null,        -- 'account.suspended', 'offer_code.assign', ...
  target_type text not null,        -- user|promotion|offer_batch|offer_code|promo_offer|promo_grant|setting|admin|subscription
  target_id   text,
  before      jsonb,
  after       jsonb,
  reason      text,
  ip          inet,
  user_agent  text,
  request_id  uuid
);
create index on public.admin_audit_log (at desc);
create index on public.admin_audit_log (target_type, target_id, at desc);
create index on public.admin_audit_log (actor_id, at desc);
create index on public.admin_audit_log (action, at desc);

create function public._audit_append_only() returns trigger
language plpgsql set search_path = '' as $$
begin raise exception 'admin_audit_log is append-only' using errcode = '42501'; end $$;
create trigger audit_no_update   before update or delete on public.admin_audit_log
  for each row execute function public._audit_append_only();
create trigger audit_no_truncate before truncate on public.admin_audit_log
  for each statement execute function public._audit_append_only();

-- ═══════════════ 3. Account status
create table public.account_status (
  user_id         uuid primary key references auth.users (id) on delete cascade,
  state           public.account_state not null default 'active',
  suspended_until timestamptz,
  reason          text check (char_length(reason) <= 1000),       -- internal, never sent to the app
  user_message    text check (char_length(user_message) <= 500),  -- shown in the app
  ban_sync        public.ban_sync not null default 'none',         -- GoTrue ban mirror
  ban_error       text,
  changed_by      uuid references auth.users (id) on delete set null,
  changed_at      timestamptz not null default now(),
  check (state <> 'suspended' or suspended_until is not null)
);
create index on public.account_status (state) where state <> 'active';
create index on public.account_status (ban_sync) where ban_sync in ('pending','failed');

create function public.handle_new_auth_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.account_status (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;
create trigger on_auth_user_created_status after insert on auth.users
  for each row execute function public.handle_new_auth_user();
insert into public.account_status (user_id) select id from auth.users on conflict do nothing;

-- Effective state: an elapsed suspension is 'active' (no cron). Missing row = active.
create function public.account_state_of(p_user uuid) returns public.account_state
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case when s.state = 'suspended' and s.suspended_until <= now()
                then 'active'::public.account_state else s.state end
    from public.account_status s where s.user_id = p_user), 'active'::public.account_state)
$$;
create function public.account_can_read() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.account_state_of(auth.uid()) <> 'blocked' $$;
create function public.account_can_write() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.account_state_of(auth.uid()) = 'active' $$;

create function public.my_account_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'state',   public.account_state_of(auth.uid()),
    'until',   (select s.suspended_until from public.account_status s
                where s.user_id = auth.uid() and s.state = 'suspended' and s.suspended_until > now()),
    'message', (select s.user_message from public.account_status s
                where s.user_id = auth.uid() and public.account_state_of(auth.uid()) <> 'active'))
$$;

-- ═══════════════ 4. Restrictive account guards on every per-user table (+ photos bucket)
-- Suspended = read-only, blocked = nothing. AND-ed with "own rows"/"own profile".
-- Any future migration that adds a per-user table must end with: select public._apply_account_guards();
create function public._apply_account_guards() returns void
language plpgsql set search_path = '' as $$
declare t text;
begin
  for t in select distinct tablename from pg_policies
           where schemaname = 'public' and policyname in ('own rows','own profile') loop
    execute format('drop policy if exists "account guard read" on public.%I', t);
    execute format('drop policy if exists "account guard insert" on public.%I', t);
    execute format('drop policy if exists "account guard update" on public.%I', t);
    execute format('drop policy if exists "account guard delete" on public.%I', t);
    execute format('create policy "account guard read" on public.%I as restrictive for select to authenticated using ((select public.account_can_read()))', t);
    execute format('create policy "account guard insert" on public.%I as restrictive for insert to authenticated with check ((select public.account_can_write()))', t);
    execute format('create policy "account guard update" on public.%I as restrictive for update to authenticated using ((select public.account_can_write())) with check ((select public.account_can_write()))', t);
    execute format('create policy "account guard delete" on public.%I as restrictive for delete to authenticated using ((select public.account_can_write()))', t);
  end loop;
end $$;
select public._apply_account_guards();

create policy "account guard photos read" on storage.objects as restrictive for select to authenticated
  using (bucket_id <> 'progress-photos' or (select public.account_can_read()));
create policy "account guard photos insert" on storage.objects as restrictive for insert to authenticated
  with check (bucket_id <> 'progress-photos' or (select public.account_can_write()));
create policy "account guard photos delete" on storage.objects as restrictive for delete to authenticated
  using (bucket_id <> 'progress-photos' or (select public.account_can_write()));

-- ═══════════════ 5. Settings and rate limits
create table public.app_settings (
  key        text primary key check (key in ('pricing','maintenance','app_version','support','promotions','ai')),
  value      jsonb not null check (jsonb_typeof(value) = 'object'),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.app_settings (key, value) values
 ('pricing',     '{"currency":"ILS","vat_rate":0.18,"commission_rate":0.15,"products":{"com.davidfit.fitflow.pro.monthly":{"price":0,"months":1},"com.davidfit.fitflow.pro.yearly":{"price":0,"months":12}}}'),
 ('maintenance', '{"active":false,"message":null,"blocks_app":false,"blocks_ai":true}'),
 ('app_version', '{"minimum":null,"latest":null,"message":null,"store_url":null}'),
 ('support',     '{"email":null}'),
 ('promotions',  '{"url_allowlist":[]}'),
 ('ai',          '{"daily_limit":null}')
on conflict do nothing;

create unlogged table public.rate_limits (
  bucket       text not null,
  window_start timestamptz not null,
  hits         int not null default 0,
  primary key (bucket, window_start)
);
create function public.hit_rate_limit(p_bucket text, p_limit int, p_window_seconds int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_start timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
        v_hits int;
begin
  insert into public.rate_limits as r (bucket, window_start, hits) values (p_bucket, v_start, 1)
  on conflict (bucket, window_start) do update set hits = r.hits + 1
  returning hits into v_hits;
  if random() < 0.01 then delete from public.rate_limits where window_start < now() - interval '1 day'; end if;
  return v_hits <= p_limit;                -- true = allowed
end $$;

-- ═══════════════ 6. App Store subscription mirror
create table public.subscriptions (
  environment             text not null check (environment in ('Production','Sandbox')),
  original_transaction_id text not null,
  user_id                 uuid references auth.users (id) on delete set null,
  link_conflict_user_id   uuid,                         -- another account claimed it: admin decides
  app_account_token       uuid,
  product_id              text not null,
  state                   public.sub_state not null,
  auto_renew              boolean,
  auto_renew_product_id   text,
  expires_at              timestamptz,
  grace_expires_at        timestamptz,
  purchased_at            timestamptz,
  original_purchased_at   timestamptz,
  latest_transaction_id   text,
  offer_type              smallint,                     -- 1 intro, 2 promotional, 3 offer code, 4 win-back
  offer_identifier        text,
  offer_discount_type     text,                         -- FREE_TRIAL | PAY_AS_YOU_GO | PAY_UP_FRONT | ONE_TIME
  offer_period            text,
  price_milli             bigint,
  currency                text,
  storefront              text,
  ownership               text,                         -- PURCHASED | FAMILY_SHARED
  revoked_at              timestamptz,
  revocation_reason       smallint,
  expiration_intent       smallint,
  last_notification_type  text,
  last_subtype            text,
  last_signed_at          timestamptz not null,         -- out-of-order guard
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  primary key (environment, original_transaction_id)
);
create index on public.subscriptions (user_id);
create index on public.subscriptions (environment, state, expires_at);
create index on public.subscriptions (original_transaction_id);
create index on public.subscriptions (link_conflict_user_id) where link_conflict_user_id is not null;

create table public.subscription_events (
  id                      bigint generated always as identity primary key,
  notification_uuid       uuid,
  environment             text not null,
  original_transaction_id text not null,
  transaction_id          text,
  user_id                 uuid,
  type                    text not null,
  subtype                 text,
  product_id              text,
  state_after             public.sub_state,
  offer_type              smallint,
  offer_identifier        text,
  price_milli             bigint,
  currency                text,
  expires_at              timestamptz,
  signed_at               timestamptz not null,
  received_at             timestamptz not null default now(),
  payload                 jsonb not null                -- normalized decoded tx + renewal; never raw JWS
);
create index on public.subscription_events (original_transaction_id, signed_at desc);
create index on public.subscription_events (user_id, signed_at desc);
create index on public.subscription_events (environment, type, signed_at desc);

create table public.apple_notifications (
  notification_uuid       uuid primary key,
  notification_type       text not null,
  subtype                 text,
  environment             text not null,
  signed_at               timestamptz not null,
  original_transaction_id text,
  user_id                 uuid,
  received_at             timestamptz not null default now(),
  attempts                int not null default 1,
  processed_at            timestamptz,
  outcome                 text,                          -- applied | stale | recorded
  last_error              text,
  source                  text not null default 'webhook' check (source in ('webhook','sync','replay'))
);
create index on public.apple_notifications (received_at desc);
create index on public.apple_notifications (received_at) where processed_at is null;

-- ═══════════════ 7. Promotional offers (configured in App Store Connect)
create table public.promo_offers (
  id             uuid primary key default gen_random_uuid(),
  product_id     text not null check (product_id in ('com.davidfit.fitflow.pro.monthly','com.davidfit.fitflow.pro.yearly')),
  apple_offer_id text not null check (apple_offer_id ~ '^[A-Za-z0-9._-]{1,64}$'),
  label          text not null check (char_length(label) between 1 and 60),
  description    text check (char_length(description) <= 300),
  active         boolean not null default true,
  created_by uuid, created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now(),
  unique (product_id, apple_offer_id)
);
create table public.promo_offer_grants (
  id              uuid primary key default gen_random_uuid(),
  promo_offer_id  uuid not null references public.promo_offers (id) on delete cascade,
  user_id         uuid references auth.users (id) on delete cascade,
  segment         public.audience,
  starts_at       timestamptz not null default now(),
  expires_at      timestamptz not null,
  max_redemptions int not null default 1 check (max_redemptions between 1 and 12),
  note            text check (char_length(note) <= 300),
  created_by uuid, created_at timestamptz not null default now(),
  revoked_at timestamptz, revoked_by uuid,
  check ((user_id is null) <> (segment is null)),
  check (segment is distinct from 'users'),
  check (expires_at > starts_at)
);
create index on public.promo_offer_grants (user_id) where revoked_at is null;
create index on public.promo_offer_grants (promo_offer_id) where revoked_at is null;
create table public.promo_offer_signatures (
  id             uuid primary key default gen_random_uuid(),
  nonce          uuid not null unique,
  user_id        uuid not null references auth.users (id) on delete cascade,
  promo_offer_id uuid not null references public.promo_offers (id) on delete cascade,
  grant_id       uuid references public.promo_offer_grants (id) on delete set null,
  created_at     timestamptz not null default now(),
  redeemed_at    timestamptz,
  transaction_id text unique
);
create index on public.promo_offer_signatures (user_id, promo_offer_id, created_at desc);

-- ═══════════════ 8. Offer codes (created in App Store Connect, imported here)
create table public.offer_code_batches (
  id              uuid primary key default gen_random_uuid(),
  label           text not null check (char_length(label) between 1 and 60),       -- "3 חודשים חינם"
  description     text check (char_length(description) <= 300),
  kind            public.code_kind not null,
  product_id      text not null check (product_id in ('com.davidfit.fitflow.pro.monthly','com.davidfit.fitflow.pro.yearly')),
  offer_reference text not null check (char_length(offer_reference) between 1 and 64), -- ASC reference name; matched to offerIdentifier
  benefit         text not null check (benefit in ('free','pay_as_you_go','pay_up_front')),
  is_free         boolean generated always as (benefit = 'free') stored,             -- "חשבון חינם" batches
  offer_period    text check (offer_period ~ '^P\d+[DWMY]$'),
  environment     text not null default 'Production' check (environment in ('Production','Sandbox')),
  codes_expire_at timestamptz,
  created_by uuid, created_at timestamptz not null default now(),
  archived_at timestamptz
);
create table public.offer_codes (
  id                      uuid primary key default gen_random_uuid(),
  batch_id                uuid not null references public.offer_code_batches (id) on delete restrict,
  code                    text not null unique check (code ~ '^[A-Z0-9]{4,64}$'),
  status                  public.code_status not null default 'available',
  imported_at             timestamptz not null default now(),
  exported_at timestamptz, exported_by uuid,
  voided_at timestamptz,
  redeemed_at timestamptz,
  redeemed_transaction_id text
);
create index on public.offer_codes (batch_id, status);
create table public.offer_code_assignments (
  id                      uuid primary key default gen_random_uuid(),
  code_id                 uuid not null references public.offer_codes (id) on delete restrict,
  batch_id                uuid not null references public.offer_code_batches (id) on delete restrict,
  user_id                 uuid references auth.users (id) on delete set null,
  single_use              boolean not null,
  status                  public.assignment_status not null default 'assigned',
  note                    text check (char_length(note) <= 300),
  assigned_by uuid, assigned_at timestamptz not null default now(),
  revealed_at timestamptz,
  redeemed_at timestamptz, redeemed_transaction_id text,
  revoked_at timestamptz, revoked_by uuid
);
create unique index offer_code_one_holder on public.offer_code_assignments (code_id)
  where single_use and status <> 'revoked';
create unique index offer_code_one_open_per_user on public.offer_code_assignments (batch_id, user_id)
  where status in ('assigned','revealed');
create index on public.offer_code_assignments (user_id, status);

create table public.offer_redemptions_unmatched (
  id bigint generated always as identity primary key,
  environment text, original_transaction_id text, transaction_id text unique, user_id uuid,
  offer_identifier text, received_at timestamptz not null default now()
);

-- One row per offer redemption that was attributed (offer codes and promotional offers).
-- Renewals inside a multi-period offer carry the same offer on a new transaction: they are not
-- redemptions, and this ledger is what tells them apart (see _claim_offer_attribution).
create table public.offer_attributions (
  environment             text not null,
  transaction_id          text not null,
  original_transaction_id text not null,
  offer_type              smallint not null,
  offer_identifier        text not null,
  definite                boolean not null,       -- true = came from SUBSCRIBED / OFFER_REDEEMED
  attributed_at           timestamptz not null default now(),
  primary key (environment, transaction_id)
);
create index on public.offer_attributions (environment, original_transaction_id, offer_type, offer_identifier);

-- ═══════════════ 9. Promotions (in-app announcements)
create table public.promotions (
  id             uuid primary key default gen_random_uuid(),
  internal_name  text not null check (char_length(internal_name) between 1 and 80),
  title          text not null check (char_length(title) between 1 and 80),
  body           text not null default '' check (char_length(body) <= 400),
  cta_kind       public.cta_kind not null default 'none',
  cta_label      text check (char_length(cta_label) <= 30),
  cta_url        text check (cta_url is null or cta_url ~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?([/?#][^\s\\]*)?$'),
  promo_offer_id uuid references public.promo_offers (id) on delete restrict,
  offer_batch_id uuid references public.offer_code_batches (id) on delete restrict,
  audience       public.audience not null default 'all',
  placement      public.placement not null default 'home_banner',
  starts_at      timestamptz not null default now(),
  ends_at        timestamptz,
  priority       int not null default 0 check (priority between -100 and 100),
  active         boolean not null default false,
  dismissible    boolean not null default true,
  min_app_version text check (min_app_version ~ '^\d+(\.\d+){0,2}$'),
  created_by uuid, created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now(),
  archived_at    timestamptz,
  check (ends_at is null or ends_at > starts_at),
  check ((cta_kind = 'url') = (cta_url is not null)),
  check ((cta_kind = 'promo_offer') = (promo_offer_id is not null)),
  check ((cta_kind = 'offer_code') = (offer_batch_id is not null)),
  check (cta_kind = 'none' or cta_label is not null)
);
create index promotions_live on public.promotions (priority desc, starts_at desc) where active and archived_at is null;
create table public.promotion_targets (
  promotion_id uuid not null references public.promotions (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  primary key (promotion_id, user_id)
);
create table public.promotion_events (
  promotion_id uuid not null references public.promotions (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  kind         text not null check (kind in ('impression','click','dismiss')),
  day          date not null default current_date,
  count        int not null default 1,
  primary key (promotion_id, user_id, kind, day)
);
create index on public.promotion_events (promotion_id, kind);

-- ═══════════════ 10. Authorization + audit helpers
-- Mirror of src/lib/admin/permissions.ts (ROLE_PERMS). Keep the two in sync.
create function public._role_can(p_role public.admin_role, p_perm text) returns boolean
language sql immutable set search_path = '' as $$
  select case
    when p_perm in ('users.view','users.note','users.suspend','subs.sync','promotions.view','codes.view',
                    'promo_offers.view','audit.view_user','settings.view') then true
    when p_perm in ('users.block','users.delete','subs.resolve_conflict','promotions.manage','codes.manage',
                    'codes.assign','codes.reveal','promo_offers.manage','promo_offers.grant','audit.view',
                    'settings.manage') then p_role >= 'admin'
    when p_perm in ('settings.pricing','admins.manage') then p_role = 'owner'
    else false end
$$;

create function public._require(p_actor uuid, p_perm text) returns public.admin_role
language plpgsql stable security definer set search_path = '' as $$
declare r public.admin_role;
begin
  select a.role into r from public.admins a
   where a.user_id = p_actor and a.disabled_at is null and public.account_state_of(p_actor) = 'active';
  if r is null then raise exception 'not_admin' using errcode = '42501'; end if;
  if not public._role_can(r, p_perm) then raise exception 'forbidden:%', p_perm using errcode = '42501'; end if;
  return r;
end $$;

-- p_ctx = {"ip": "...", "ua": "...", "request_id": "uuid"} (validated in TS)
create function public._audit(p_actor uuid, p_action text, p_target_type text, p_target_id text,
                              p_before jsonb, p_after jsonb, p_reason text, p_ctx jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into public.admin_audit_log (actor_id, actor_email, actor_role, action, target_type, target_id,
                                      before, after, reason, ip, user_agent, request_id)
  select p_actor, u.email, a.role, p_action, p_target_type, p_target_id, p_before, p_after, left(p_reason, 1000),
         nullif(p_ctx->>'ip','')::inet, left(p_ctx->>'ua', 300), nullif(p_ctx->>'request_id','')::uuid
  from (select 1) d
  left join auth.users u on u.id = p_actor
  left join public.admins a on a.user_id = p_actor
$$;

-- Session check used by the admin DAL on every request.
create function public.admin_whoami(p_actor uuid, p_session uuid, p_max_hours int) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('user_id', a.user_id, 'role', a.role, 'display_name', a.display_name, 'email', u.email,
                            'needs_password', a.password_set_at is null)
  from public.admins a join auth.users u on u.id = a.user_id
  where a.user_id = p_actor and a.disabled_at is null
    and u.email_confirmed_at is not null
    and public.account_state_of(p_actor) = 'active'
    and exists (select 1 from auth.sessions s
                where s.id = p_session and s.user_id = p_actor
                  and s.created_at >= a.granted_at          -- a session from before the role was granted is not an admin session
                  and s.created_at > now() - make_interval(hours => least(greatest(p_max_hours, 1), 24)))
$$;
create function public.admin_email_is_admin(p_email text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins a join auth.users u on u.id = a.user_id
                 where lower(u.email) = lower(btrim(p_email)) and a.disabled_at is null
                   and u.email_confirmed_at is not null) $$;

-- ═══════════════ 11. Subscription flags and audiences
create function public.user_sub_flags(p_user uuid)
returns table(is_pro boolean, in_trial boolean, ever_subscribed boolean, billing_issue boolean,
              product_id text, expires_at timestamptz, auto_renew boolean)
language sql stable security definer set search_path = '' as $$
  select coalesce(bool_or(x.pro), false),
         coalesce(bool_or(x.pro and s.offer_type = 1 and s.offer_discount_type = 'FREE_TRIAL'), false),
         count(s.original_transaction_id) > 0,
         coalesce(bool_or(s.state in ('grace','billing_retry')), false),
         (array_agg(s.product_id order by x.pro desc, s.expires_at desc nulls last))[1],
         max(s.expires_at),
         (array_agg(s.auto_renew order by x.pro desc, s.expires_at desc nulls last))[1]
  from public.subscriptions s
  cross join lateral (select (s.state = 'active' and (s.expires_at is null or s.expires_at > now()))
                          or (s.state = 'grace' and (s.grace_expires_at is null or s.grace_expires_at > now())) as pro) x
  where s.user_id = p_user
$$;

create function public.user_in_audience(p_user uuid, p_aud public.audience) returns boolean
language sql stable security definer set search_path = '' as $$
  select case p_aud
    when 'all' then true
    when 'pro' then f.is_pro
    when 'non_pro' then not f.is_pro
    when 'trial' then f.in_trial
    when 'lapsed' then f.ever_subscribed and not f.is_pro
    when 'billing_issue' then f.billing_issue
    else false end
  from public.user_sub_flags(p_user) f
$$;

create function public.promo_offer_eligibility(p_user uuid, p_offer uuid) returns uuid   -- grant id or null
language sql stable security definer set search_path = '' as $$
  select g.id from public.promo_offer_grants g
  join public.promo_offers o on o.id = g.promo_offer_id and o.active
  where g.promo_offer_id = p_offer and g.revoked_at is null
    and now() >= g.starts_at and now() < g.expires_at
    and public.account_state_of(p_user) = 'active'
    and (g.user_id = p_user or (g.user_id is null and public.user_in_audience(p_user, g.segment)))
    and (select count(*) from public.promo_offer_signatures s
         where s.user_id = p_user and s.promo_offer_id = p_offer and s.redeemed_at is not null) < g.max_redemptions
  order by g.user_id nulls last, g.expires_at desc
  limit 1
$$;

-- a >= b for "1.6" style versions; missing parts count as 0 (1.6 = 1.6.0).
create function public._version_ge(a text, b text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce((string_to_array(a, '.')::int[] || array[0,0,0])[1:3] >= (string_to_array(b, '.')::int[] || array[0,0,0])[1:3], false) $$;

create function public.promotions_for_user(p_user uuid, p_app_version text) returns setof public.promotions
language sql stable security definer set search_path = '' as $$
  select p.* from public.promotions p
  where p.active and p.archived_at is null
    and now() >= p.starts_at and (p.ends_at is null or now() < p.ends_at)
    and (p.min_app_version is null or (p_app_version is not null and public._version_ge(p_app_version, p.min_app_version)))
    and case when p.audience = 'users'
             then exists (select 1 from public.promotion_targets t where t.promotion_id = p.id and t.user_id = p_user)
             else public.user_in_audience(p_user, p.audience) end
    and not (p.dismissible and exists (select 1 from public.promotion_events e
             where e.promotion_id = p.id and e.user_id = p_user and e.kind = 'dismiss'))
    and (p.cta_kind <> 'promo_offer' or public.promo_offer_eligibility(p_user, p.promo_offer_id) is not null)
    and (p.cta_kind <> 'offer_code' or exists (select 1 from public.offer_code_assignments a
             where a.batch_id = p.offer_batch_id and a.user_id = p_user and a.status in ('assigned','revealed')))
  order by p.priority desc, p.starts_at desc
  limit 10
$$;

-- ═══════════════ 12. Account mutations
create function public.admin_set_account_state(
  p_actor uuid, p_user uuid, p_state public.account_state, p_until timestamptz,
  p_reason text, p_user_message text, p_ctx jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_role public.admin_role; v_before public.account_status; v_after public.account_status;
        v_from public.account_state; v_ban text;
begin
  if p_user = p_actor then raise exception 'cannot_target_self' using errcode = '42501'; end if;
  if not exists (select 1 from auth.users where id = p_user) then raise exception 'user_not_found' using errcode = 'P0002'; end if;
  insert into public.account_status (user_id) values (p_user) on conflict do nothing;
  select * into v_before from public.account_status where user_id = p_user for update;
  v_from := public.account_state_of(p_user);
  v_role := public._require(p_actor, case when p_state = 'blocked' or v_from = 'blocked' then 'users.block' else 'users.suspend' end);
  if v_role <> 'owner' and exists (select 1 from public.admins where user_id = p_user and disabled_at is null) then
    raise exception 'target_is_admin' using errcode = '42501'; end if;
  if char_length(coalesce(btrim(p_reason), '')) < 3 then raise exception 'reason_required' using errcode = '22023'; end if;
  if p_state = 'suspended' and (p_until is null or p_until <= now() or p_until > now() + interval '366 days') then
    raise exception 'invalid_until' using errcode = '22023'; end if;
  v_ban := case when p_state = 'blocked' and v_from <> 'blocked' then 'ban'
                when p_state <> 'blocked' and v_from = 'blocked' then 'unban' end;
  update public.account_status set
    state = p_state,
    suspended_until = case when p_state = 'suspended' then p_until end,
    reason = btrim(p_reason),
    user_message = case when p_state = 'active' then null else nullif(btrim(p_user_message), '') end,
    ban_sync = case when v_ban is null then ban_sync else 'pending'::public.ban_sync end,
    ban_error = null, changed_by = p_actor, changed_at = now()
  where user_id = p_user returning * into v_after;
  perform public._audit(p_actor, 'account.' || p_state::text, 'user', p_user::text,
                        to_jsonb(v_before), to_jsonb(v_after), p_reason, p_ctx);
  return jsonb_build_object('state', v_after.state, 'until', v_after.suspended_until, 'ban_change', v_ban);
end $$;

-- p_banned = what was sent to Supabase Auth (true = ban). When the account state changed in the
-- meantime (another admin unblocked), the result is stale: the row stays 'pending' so the next
-- retry applies the current state, instead of reading 'applied' while Auth still says otherwise.
create function public.admin_record_ban_sync(p_actor uuid, p_user uuid, p_ok boolean, p_error text, p_ctx jsonb,
                                             p_banned boolean default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public._require(p_actor, 'users.block');
  update public.account_status
     set ban_sync = case when p_banned is not null and p_banned <> (state = 'blocked') then 'pending'::public.ban_sync
                         when p_ok then 'applied'::public.ban_sync else 'failed'::public.ban_sync end,
         ban_error = case when p_ok then null else left(p_error, 500) end
   where user_id = p_user;
  perform public._audit(p_actor, case when p_ok then 'account.ban_synced' else 'account.ban_sync_failed' end,
                        'user', p_user::text, null, jsonb_build_object('error', left(p_error, 500)), null, p_ctx);
end $$;

-- Same as admin_record_ban_sync, for the reconcile cron (actor = system).
create function public.system_record_ban_sync(p_user uuid, p_ok boolean, p_error text, p_banned boolean default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.account_status
     set ban_sync = case when p_banned is not null and p_banned <> (state = 'blocked') then 'pending'::public.ban_sync
                         when p_ok then 'applied'::public.ban_sync else 'failed'::public.ban_sync end,
         ban_error = case when p_ok then null else left(p_error, 500) end
   where user_id = p_user;
  perform public._audit(null, case when p_ok then 'account.ban_synced' else 'account.ban_sync_failed' end,
                        'user', p_user::text, null, jsonb_build_object('error', left(p_error, 500)), 'reconcile', '{}'::jsonb);
end $$;

-- Users whose GoTrue ban mirror needs (re)applying. desired_ban = true means "ban".
create function public.system_pending_ban_syncs(p_limit int default 50)
returns table(user_id uuid, desired_ban boolean)
language sql stable security definer set search_path = '' as $$
  select s.user_id, s.state = 'blocked' from public.account_status s
  where s.ban_sync = 'failed' or (s.ban_sync = 'pending' and s.changed_at < now() - interval '2 minutes')
  order by s.changed_at limit least(greatest(p_limit, 1), 200)
$$;

-- Housekeeping for the reconcile cron.
create function public.system_reconcile() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_void int; v_purged int;
begin
  update public.offer_codes c set status = 'void', voided_at = now()
    from public.offer_code_batches b
   where b.id = c.batch_id and c.status = 'available' and b.codes_expire_at is not null and b.codes_expire_at <= now();
  get diagnostics v_void = row_count;
  delete from public.rate_limits where window_start < now() - interval '1 day';
  get diagnostics v_purged = row_count;
  if v_void > 0 then
    perform public._audit(null, 'offer_codes.expire', 'offer_batch', null, null, jsonb_build_object('count', v_void), 'reconcile', '{}'::jsonb);
  end if;
  return jsonb_build_object('codes_voided', v_void, 'rate_limits_purged', v_purged);
end $$;

create function public.admin_add_note(p_actor uuid, p_user uuid, p_body text, p_ctx jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform public._require(p_actor, 'users.note');
  insert into public.admin_user_notes (user_id, author_id, body) values (p_user, p_actor, btrim(p_body)) returning id into v_id;
  perform public._audit(p_actor, 'user.note', 'user', p_user::text, null, jsonb_build_object('note_id', v_id), null, p_ctx);
  return v_id;
end $$;

-- Audit first; the server then deletes storage objects + auth user (cascade).
create function public.admin_prepare_user_deletion(p_actor uuid, p_user uuid, p_reason text, p_ctx jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_user = p_actor then raise exception 'cannot_target_self' using errcode = '42501'; end if;
  perform public._require(p_actor, 'users.delete');
  if not exists (select 1 from auth.users where id = p_user) then raise exception 'user_not_found' using errcode = 'P0002'; end if;
  if exists (select 1 from public.admins where user_id = p_user) then raise exception 'target_is_admin' using errcode = '42501'; end if;
  if char_length(coalesce(btrim(p_reason), '')) < 3 then raise exception 'reason_required' using errcode = '22023'; end if;
  perform public._audit(p_actor, 'user.delete', 'user', p_user::text,
    (select jsonb_build_object('email_sha256', encode(extensions.digest(lower(email), 'sha256'), 'hex'), 'created_at', created_at,
            'subscriptions', (select coalesce(jsonb_agg(original_transaction_id), '[]') from public.subscriptions where user_id = p_user))
     from auth.users where id = p_user), null, p_reason, p_ctx);
end $$;

create function public.admin_resolve_link_conflict(p_actor uuid, p_env text, p_otid text, p_keep_current boolean, p_ctx jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_before public.subscriptions; v_after public.subscriptions;
begin
  perform public._require(p_actor, 'subs.resolve_conflict');
  select * into v_before from public.subscriptions where environment = p_env and original_transaction_id = p_otid for update;
  if not found or v_before.link_conflict_user_id is null then raise exception 'no_conflict' using errcode = 'P0002'; end if;
  update public.subscriptions
     set user_id = case when p_keep_current then user_id else link_conflict_user_id end,
         link_conflict_user_id = null, updated_at = now()
   where environment = p_env and original_transaction_id = p_otid returning * into v_after;
  perform public._audit(p_actor, 'subscription.link_resolved', 'subscription', p_env || ':' || p_otid,
    jsonb_build_object('user_id', v_before.user_id, 'conflict', v_before.link_conflict_user_id),
    jsonb_build_object('user_id', v_after.user_id), null, p_ctx);
end $$;

-- ═══════════════ 13. Offer codes
create function public.admin_import_offer_codes(p_actor uuid, p_batch jsonb, p_codes text[], p_ctx jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_kind public.code_kind := (p_batch->>'kind')::public.code_kind; v_ins int;
begin
  perform public._require(p_actor, 'codes.manage');
  if coalesce(array_length(p_codes, 1), 0) not between 1 and 50000 then raise exception 'invalid_code_count' using errcode = '22023'; end if;
  if v_kind = 'custom' and array_length(p_codes, 1) <> 1 then raise exception 'custom_needs_one_code' using errcode = '22023'; end if;
  insert into public.offer_code_batches (label, description, kind, product_id, offer_reference, benefit, offer_period,
                                         environment, codes_expire_at, created_by)
  values (p_batch->>'label', nullif(p_batch->>'description',''), v_kind, p_batch->>'product_id', p_batch->>'offer_reference',
          p_batch->>'benefit', nullif(p_batch->>'offer_period',''), coalesce(p_batch->>'environment','Production'),
          nullif(p_batch->>'codes_expire_at','')::timestamptz, p_actor)
  returning id into v_id;
  insert into public.offer_codes (batch_id, code)
  select v_id, c from unnest(p_codes) c on conflict (code) do nothing;
  get diagnostics v_ins = row_count;
  if v_ins = 0 then raise exception 'no_new_codes' using errcode = '22023'; end if;   -- rolls the empty batch back
  perform public._audit(p_actor, 'offer_codes.import', 'offer_batch', v_id::text, null,
    jsonb_build_object('label', p_batch->>'label', 'inserted', v_ins, 'duplicates', array_length(p_codes,1) - v_ins), null, p_ctx);
  return jsonb_build_object('batch_id', v_id, 'inserted', v_ins, 'duplicates', array_length(p_codes,1) - v_ins);
end $$;

-- Add more codes to an existing one_time batch (ASC lets you generate more for the same offer).
create function public.admin_add_offer_codes(p_actor uuid, p_batch uuid, p_codes text[], p_ctx jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_ins int;
begin
  perform public._require(p_actor, 'codes.manage');
  if not exists (select 1 from public.offer_code_batches where id = p_batch and kind = 'one_time' and archived_at is null) then
    raise exception 'batch_unavailable' using errcode = '22023'; end if;
  if coalesce(array_length(p_codes, 1), 0) not between 1 and 50000 then raise exception 'invalid_code_count' using errcode = '22023'; end if;
  insert into public.offer_codes (batch_id, code) select p_batch, c from unnest(p_codes) c on conflict (code) do nothing;
  get diagnostics v_ins = row_count;
  perform public._audit(p_actor, 'offer_codes.add', 'offer_batch', p_batch::text, null,
    jsonb_build_object('inserted', v_ins, 'duplicates', array_length(p_codes,1) - v_ins), null, p_ctx);
  return jsonb_build_object('inserted', v_ins, 'duplicates', array_length(p_codes,1) - v_ins);
end $$;

create function public.admin_assign_offer_code(p_actor uuid, p_user uuid, p_batch uuid, p_note text, p_ctx jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare b public.offer_code_batches; c public.offer_codes; v_id uuid;
begin
  perform public._require(p_actor, 'codes.assign');
  if not exists (select 1 from auth.users where id = p_user) then raise exception 'user_not_found' using errcode = 'P0002'; end if;
  if public.account_state_of(p_user) = 'blocked' then raise exception 'user_blocked' using errcode = '22023'; end if;
  select * into b from public.offer_code_batches where id = p_batch;
  if not found or b.archived_at is not null or (b.codes_expire_at is not null and b.codes_expire_at <= now()) then
    raise exception 'batch_unavailable' using errcode = '22023'; end if;
  if exists (select 1 from public.offer_code_assignments where batch_id = p_batch and user_id = p_user and status in ('assigned','revealed')) then
    raise exception 'already_assigned' using errcode = '23505'; end if;
  if b.kind = 'one_time' then
    select * into c from public.offer_codes where batch_id = p_batch and status = 'available'
      order by imported_at, id limit 1 for update skip locked;
    if not found then raise exception 'batch_exhausted' using errcode = '22023'; end if;
    update public.offer_codes set status = 'assigned' where id = c.id;
  else
    select * into c from public.offer_codes where batch_id = p_batch and status <> 'void' limit 1;
    if not found then raise exception 'batch_exhausted' using errcode = '22023'; end if;
  end if;
  insert into public.offer_code_assignments (code_id, batch_id, user_id, single_use, note, assigned_by)
  values (c.id, p_batch, p_user, b.kind = 'one_time', nullif(btrim(p_note), ''), p_actor) returning id into v_id;
  perform public._audit(p_actor, 'offer_code.assign', 'user', p_user::text, null,
    jsonb_build_object('assignment_id', v_id, 'batch_id', p_batch, 'code_id', c.id, 'label', b.label, 'is_free', b.is_free),
    null, p_ctx);
  return jsonb_build_object('assignment_id', v_id,
    'code_masked', left(c.code, 4) || repeat('•', greatest(char_length(c.code) - 4, 0)));
end $$;

create function public.admin_revoke_offer_assignment(p_actor uuid, p_assignment uuid, p_reason text, p_ctx jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.offer_code_assignments; v_seen boolean;
begin
  perform public._require(p_actor, 'codes.assign');
  select * into a from public.offer_code_assignments where id = p_assignment for update;
  if not found or a.status not in ('assigned','revealed') then raise exception 'not_revocable' using errcode = '22023'; end if;
  update public.offer_code_assignments set status = 'revoked', revoked_at = now(), revoked_by = p_actor where id = p_assignment;
  if a.single_use then   -- a code somebody has seen (the user, or an admin) may have leaked: void it, otherwise return it to the pool
    v_seen := a.status = 'revealed' or exists (select 1 from public.admin_audit_log l
                where l.action = 'offer_code.reveal' and l.target_type = 'offer_code' and l.target_id = a.code_id::text);
    update public.offer_codes
       set status = case when v_seen then 'void'::public.code_status else 'available'::public.code_status end,
           voided_at = case when v_seen then now() end
     where id = a.code_id;
  end if;
  perform public._audit(p_actor, 'offer_code.revoke', 'user', a.user_id::text,
    jsonb_build_object('assignment_id', a.id, 'status', a.status), null, p_reason, p_ctx);
end $$;

create function public.admin_reveal_offer_code(p_actor uuid, p_code uuid, p_ctx jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare c public.offer_codes;
begin
  perform public._require(p_actor, 'codes.reveal');
  select * into c from public.offer_codes where id = p_code for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  -- A code an admin has read is no longer safe to hand to a user as unused: an available
  -- one-time code leaves the pool as 'exported' (the same state as a CSV export).
  if c.status = 'available' and (select kind from public.offer_code_batches where id = c.batch_id) = 'one_time' then
    update public.offer_codes set status = 'exported', exported_at = now(), exported_by = p_actor where id = p_code;
  end if;
  perform public._audit(p_actor, 'offer_code.reveal', 'offer_code', p_code::text, null,
                        jsonb_build_object('status_before', c.status), null, p_ctx);
  return c.code;
end $$;

-- Every code of the batch that left the pool as 'exported', for downloading the file again
-- (an export marks the codes before the browser has the file). Audited.
create function public.admin_exported_offer_codes(p_actor uuid, p_batch uuid, p_ctx jsonb)
returns table(code text)
language plpgsql security definer set search_path = '' as $$
declare v_codes text[];
begin
  perform public._require(p_actor, 'codes.manage');
  select coalesce(array_agg(c.code order by c.exported_at, c.id), '{}') into v_codes
    from public.offer_codes c where c.batch_id = p_batch and c.status = 'exported';
  perform public._audit(p_actor, 'offer_codes.reexport', 'offer_batch', p_batch::text, null,
                        jsonb_build_object('count', coalesce(array_length(v_codes, 1), 0)), null, p_ctx);
  return query select x from unnest(v_codes) x;
end $$;

create function public.admin_export_offer_codes(p_actor uuid, p_batch uuid, p_count int, p_ctx jsonb)
returns table(code text)
language plpgsql security definer set search_path = '' as $$
declare v_codes text[];
begin
  perform public._require(p_actor, 'codes.manage');
  if p_count not between 1 and 10000 then raise exception 'invalid_count' using errcode = '22023'; end if;
  with picked as (
    select c.id from public.offer_codes c
     where c.batch_id = p_batch and c.status = 'available'
     order by c.imported_at, c.id limit p_count for update skip locked),
  upd as (
    update public.offer_codes oc set status = 'exported', exported_at = now(), exported_by = p_actor
      from picked where oc.id = picked.id
    returning oc.code as exported_code)
  select coalesce(array_agg(upd.exported_code), '{}') into v_codes from upd;
  perform public._audit(p_actor, 'offer_codes.export', 'offer_batch', p_batch::text, null,
                        jsonb_build_object('count', coalesce(array_length(v_codes, 1), 0)), null, p_ctx);
  return query select x from unnest(v_codes) x;
end $$;

create function public.admin_void_offer_codes(p_actor uuid, p_batch uuid, p_reason text, p_ctx jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  perform public._require(p_actor, 'codes.manage');
  update public.offer_codes set status = 'void', voided_at = now() where batch_id = p_batch and status = 'available';
  get diagnostics v_n = row_count;
  perform public._audit(p_actor, 'offer_codes.void', 'offer_batch', p_batch::text, null, jsonb_build_object('count', v_n), p_reason, p_ctx);
  return v_n;
end $$;

create function public.admin_archive_offer_batch(p_actor uuid, p_batch uuid, p_ctx jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public._require(p_actor, 'codes.manage');
  update public.offer_code_batches set archived_at = now() where id = p_batch and archived_at is null;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  perform public._audit(p_actor, 'offer_batch.archive', 'offer_batch', p_batch::text, null, null, null, p_ctx);
end $$;

-- ═══════════════ 14. Promotional offers
create function public.admin_upsert_promo_offer(p_actor uuid, p_id uuid, p_data jsonb, p_ctx jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_before public.promo_offers; v_after public.promo_offers;
begin
  perform public._require(p_actor, 'promo_offers.manage');
  if p_id is null then
    insert into public.promo_offers (product_id, apple_offer_id, label, description, active, created_by, updated_by)
    values (p_data->>'product_id', p_data->>'apple_offer_id', p_data->>'label', nullif(p_data->>'description',''),
            coalesce((p_data->>'active')::boolean, true), p_actor, p_actor)
    returning * into v_after;
  else
    select * into v_before from public.promo_offers where id = p_id for update;
    if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
    update public.promo_offers set label = p_data->>'label', description = nullif(p_data->>'description',''),
           active = coalesce((p_data->>'active')::boolean, active), updated_by = p_actor, updated_at = now()
     where id = p_id returning * into v_after;          -- product/offer id are immutable once created
  end if;
  perform public._audit(p_actor, 'promo_offer.save', 'promo_offer', v_after.id::text,
                        case when p_id is null then null else to_jsonb(v_before) end, to_jsonb(v_after), null, p_ctx);
  return v_after.id;
end $$;

create function public.admin_grant_promo_offer(p_actor uuid, p_offer uuid, p_user uuid, p_segment public.audience,
  p_starts timestamptz, p_expires timestamptz, p_max int, p_note text, p_ctx jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform public._require(p_actor, 'promo_offers.grant');
  if p_expires > now() + interval '366 days' then raise exception 'invalid_expiry' using errcode = '22023'; end if;
  insert into public.promo_offer_grants (promo_offer_id, user_id, segment, starts_at, expires_at, max_redemptions, note, created_by)
  values (p_offer, p_user, p_segment, coalesce(p_starts, now()), p_expires, coalesce(p_max, 1), nullif(btrim(p_note),''), p_actor)
  returning id into v_id;
  perform public._audit(p_actor, 'promo_offer.grant', case when p_user is null then 'promo_offer' else 'user' end,
    coalesce(p_user::text, p_offer::text), null,
    jsonb_build_object('grant_id', v_id, 'offer', p_offer, 'segment', p_segment, 'expires_at', p_expires, 'max', p_max), null, p_ctx);
  return v_id;
end $$;

create function public.admin_revoke_promo_grant(p_actor uuid, p_grant uuid, p_ctx jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare g public.promo_offer_grants;
begin
  perform public._require(p_actor, 'promo_offers.grant');
  update public.promo_offer_grants set revoked_at = now(), revoked_by = p_actor
   where id = p_grant and revoked_at is null returning * into g;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  perform public._audit(p_actor, 'promo_offer.revoke_grant', 'promo_grant', p_grant::text, to_jsonb(g), null, null, p_ctx);
end $$;

-- ═══════════════ 15. Promotions
create function public._url_allowed(p_url text) returns boolean
language sql stable security definer set search_path = '' as $$
  -- The shape check keeps this parser in step with WHATWG URL parsers (the app and the TS check):
  -- no userinfo (nothing but ':port' may follow the host), no backslash, no whitespace or control characters, and a host made only
  -- of letters, digits, dots and hyphens that ends at ':port', '/', '?', '#' or the end.
  select p_url is null or (
    p_url ~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?([/?#][^\s\\]*)?$'
    and p_url !~ '[\\[:cntrl:][:space:]]'
    and exists (
      select 1 from public.app_settings s,
           jsonb_array_elements_text(coalesce(s.value->'url_allowlist', '[]'::jsonb)) h(x)
      where s.key = 'promotions'
        and (lower(substring(p_url from '^https://([A-Za-z0-9.-]+)')) = lower(h.x)
             or right(lower(substring(p_url from '^https://([A-Za-z0-9.-]+)')), char_length(h.x) + 1) = '.' || lower(h.x))))
$$;

create function public.admin_upsert_promotion(p_actor uuid, p_id uuid, p_data jsonb, p_targets uuid[], p_ctx jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_before public.promotions; v_after public.promotions; v_url text := nullif(p_data->>'cta_url','');
begin
  perform public._require(p_actor, 'promotions.manage');
  if not public._url_allowed(v_url) then raise exception 'url_not_allowed' using errcode = '22023'; end if;
  if p_id is null then
    insert into public.promotions (internal_name, title, body, cta_kind, cta_label, cta_url, promo_offer_id, offer_batch_id,
      audience, placement, starts_at, ends_at, priority, dismissible, min_app_version, active, created_by, updated_by)
    values (p_data->>'internal_name', p_data->>'title', coalesce(p_data->>'body',''), (p_data->>'cta_kind')::public.cta_kind,
      nullif(p_data->>'cta_label',''), v_url, nullif(p_data->>'promo_offer_id','')::uuid, nullif(p_data->>'offer_batch_id','')::uuid,
      (p_data->>'audience')::public.audience, (p_data->>'placement')::public.placement,
      coalesce(nullif(p_data->>'starts_at','')::timestamptz, now()), nullif(p_data->>'ends_at','')::timestamptz,
      coalesce((p_data->>'priority')::int, 0), coalesce((p_data->>'dismissible')::boolean, true),
      nullif(p_data->>'min_app_version',''), false, p_actor, p_actor)            -- saving never activates
    returning * into v_after;
  else
    select * into v_before from public.promotions where id = p_id for update;
    if not found or v_before.archived_at is not null then raise exception 'not_found' using errcode = 'P0002'; end if;
    update public.promotions set internal_name = p_data->>'internal_name', title = p_data->>'title',
      body = coalesce(p_data->>'body',''), cta_kind = (p_data->>'cta_kind')::public.cta_kind,
      cta_label = nullif(p_data->>'cta_label',''), cta_url = v_url,
      promo_offer_id = nullif(p_data->>'promo_offer_id','')::uuid, offer_batch_id = nullif(p_data->>'offer_batch_id','')::uuid,
      audience = (p_data->>'audience')::public.audience, placement = (p_data->>'placement')::public.placement,
      starts_at = coalesce(nullif(p_data->>'starts_at','')::timestamptz, starts_at), ends_at = nullif(p_data->>'ends_at','')::timestamptz,
      priority = coalesce((p_data->>'priority')::int, 0), dismissible = coalesce((p_data->>'dismissible')::boolean, true),
      min_app_version = nullif(p_data->>'min_app_version',''), updated_by = p_actor, updated_at = now()
    where id = p_id returning * into v_after;
  end if;
  delete from public.promotion_targets where promotion_id = v_after.id;
  if v_after.audience = 'users' then
    if coalesce(array_length(p_targets, 1), 0) not between 1 and 500 then raise exception 'targets_required' using errcode = '22023'; end if;
    insert into public.promotion_targets (promotion_id, user_id)
    select v_after.id, u.id from auth.users u where u.id = any (p_targets) on conflict do nothing;
  end if;
  perform public._audit(p_actor, 'promotion.save', 'promotion', v_after.id::text,
                        case when p_id is null then null else to_jsonb(v_before) end, to_jsonb(v_after), null, p_ctx);
  return v_after.id;
end $$;

create function public.admin_set_promotion_active(p_actor uuid, p_id uuid, p_active boolean, p_ctx jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.promotions;
begin
  perform public._require(p_actor, 'promotions.manage');
  update public.promotions set active = p_active, updated_by = p_actor, updated_at = now()
   where id = p_id and archived_at is null returning * into p;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if p_active and p.ends_at is not null and p.ends_at <= now() then raise exception 'promotion_ended' using errcode = '22023'; end if;
  if p_active and not public._url_allowed(p.cta_url) then raise exception 'url_not_allowed' using errcode = '22023'; end if;
  perform public._audit(p_actor, case when p_active then 'promotion.activate' else 'promotion.deactivate' end,
                        'promotion', p_id::text, null, jsonb_build_object('active', p_active), null, p_ctx);
end $$;

create function public.admin_archive_promotion(p_actor uuid, p_id uuid, p_ctx jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public._require(p_actor, 'promotions.manage');
  update public.promotions set archived_at = now(), active = false, updated_by = p_actor, updated_at = now()
   where id = p_id and archived_at is null;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  perform public._audit(p_actor, 'promotion.archive', 'promotion', p_id::text, null, null, null, p_ctx);
end $$;

-- ═══════════════ 16. Settings and admins
create function public.admin_set_setting(p_actor uuid, p_key text, p_value jsonb, p_ctx jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_before jsonb;
begin
  perform public._require(p_actor, case when p_key in ('pricing','ai') then 'settings.pricing' else 'settings.manage' end);
  if jsonb_typeof(p_value) <> 'object' then raise exception 'invalid_value' using errcode = '22023'; end if;
  select value into v_before from public.app_settings where key = p_key for update;
  if not found then raise exception 'unknown_key' using errcode = '22023'; end if;
  update public.app_settings set value = p_value, updated_by = p_actor, updated_at = now() where key = p_key;
  perform public._audit(p_actor, 'setting.update', 'setting', p_key, v_before, p_value, null, p_ctx);
end $$;

-- Target must already be an auth user (the server creates an invited user first if needed).
-- A NEW admin row is only given to a fresh invited account: one that has no password, has never
-- signed in, and has no sessions or MFA factors. Sign-up in the app is open, so an existing
-- account may have been registered by somebody else with the future admin's address; giving it
-- the role would hand that person admin credentials. Role changes of existing admins are not affected.
create function public.admin_upsert_admin(p_actor uuid, p_user uuid, p_role public.admin_role, p_display_name text, p_ctx jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_before public.admins; v_after public.admins;
begin
  perform public._require(p_actor, 'admins.manage');
  if p_user = p_actor then raise exception 'cannot_target_self' using errcode = '42501'; end if;
  if not exists (select 1 from auth.users where id = p_user) then raise exception 'user_not_found' using errcode = 'P0002'; end if;
  select * into v_before from public.admins where user_id = p_user for update;
  if v_before.user_id is null and (
       exists (select 1 from auth.users u where u.id = p_user
               and (coalesce(u.encrypted_password, '') <> '' or u.last_sign_in_at is not null))
       or exists (select 1 from auth.sessions s where s.user_id = p_user)
       or exists (select 1 from auth.mfa_factors f where f.user_id = p_user)) then
    raise exception 'account_exists' using errcode = '22023';
  end if;
  insert into public.admins (user_id, role, display_name, created_by, password_set_at)
  values (p_user, p_role, left(coalesce(btrim(p_display_name), ''), 60), p_actor, null)
  on conflict (user_id) do update set role = excluded.role, display_name = excluded.display_name, disabled_at = null,
    granted_at = case when public.admins.disabled_at is not null then now() else public.admins.granted_at end
  returning * into v_after;
  perform public._audit(p_actor, 'admin.upsert', 'admin', p_user::text,
                        case when v_before.user_id is null then null else to_jsonb(v_before) end, to_jsonb(v_after), null, p_ctx);
end $$;

-- Called after an invited admin chose a password (the password itself is set through Supabase Auth).
create function public.admin_mark_password_set(p_actor uuid, p_ctx jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public._require(p_actor, 'users.view');
  update public.admins set password_set_at = now() where user_id = p_actor;
  perform public._audit(p_actor, 'admin.password_set', 'admin', p_actor::text, null, null, null, p_ctx);
end $$;

create function public.admin_disable_admin(p_actor uuid, p_user uuid, p_ctx jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.admins;
begin
  perform public._require(p_actor, 'admins.manage');
  if p_user = p_actor then raise exception 'cannot_target_self' using errcode = '42501'; end if;
  update public.admins set disabled_at = now() where user_id = p_user and disabled_at is null returning * into v;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  perform public._audit(p_actor, 'admin.disable', 'admin', p_user::text, null, to_jsonb(v), null, p_ctx);
end $$;               -- the deferred constraint trigger refuses removing the last active owner

-- ═══════════════ 17. Apple webhook application (TS verifies + normalizes + derives state)
-- Decides whether a transaction that carries an offer is a NEW redemption, and records it.
-- p_definite = the notification itself says so (SUBSCRIBED / OFFER_REDEEMED). Anything else
-- (renewals, status changes, manual sync, the app's link call) only counts when this
-- subscription has no recorded redemption of the same offer yet: every discounted renewal of a
-- multi-period offer repeats the offer on a new transactionId and must not be attributed again.
create function public._claim_offer_attribution(p_env text, p_otid text, p_txid text, p_offer_type smallint,
                                                p_offer text, p_definite boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_id text;
begin
  if p_txid is null or p_offer is null or p_otid is null then return false; end if;
  perform pg_advisory_xact_lock(hashtext(p_env || ':' || p_otid));
  if exists (select 1 from public.offer_attributions where environment = p_env and transaction_id = p_txid) then return false; end if;
  if not p_definite then
    if exists (select 1 from public.offer_attributions where environment = p_env and original_transaction_id = p_otid
                 and offer_type = p_offer_type and offer_identifier = p_offer) then return false; end if;
  else
    -- The same redemption may already have been recorded provisionally (app link or sync that
    -- arrived before the webhook, possibly under a later renewal's transactionId): confirm it.
    select transaction_id into v_id from public.offer_attributions
     where environment = p_env and original_transaction_id = p_otid and offer_type = p_offer_type
       and offer_identifier = p_offer and not definite and attributed_at > now() - interval '35 days'
     order by attributed_at desc limit 1;
    if v_id is not null then
      update public.offer_attributions set definite = true where environment = p_env and transaction_id = v_id;
      return false;
    end if;
  end if;
  insert into public.offer_attributions (environment, transaction_id, original_transaction_id, offer_type, offer_identifier, definite)
  values (p_env, p_txid, p_otid, p_offer_type, p_offer, p_definite);
  return true;
end $$;

create function public._attribute_offer_code(p_env text, p_otid text, p_txid text, p_user uuid, p_offer text,
                                             p_definite boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.offer_code_assignments; c public.offer_codes;
begin
  if not public._claim_offer_attribution(p_env, p_otid, p_txid, 3::smallint, p_offer, p_definite) then return; end if;
  if p_user is not null then
    select x.* into a from public.offer_code_assignments x
      join public.offer_code_batches b on b.id = x.batch_id
      join public.offer_codes oc on oc.id = x.code_id
     where x.user_id = p_user and x.status in ('assigned','revealed') and b.environment = p_env
       and (b.offer_reference = p_offer or oc.code = upper(p_offer))
     order by x.assigned_at limit 1 for update of x;
    if found then
      update public.offer_code_assignments set status = 'redeemed', redeemed_at = now(), redeemed_transaction_id = p_txid where id = a.id;
      if a.single_use then
        update public.offer_codes set status = 'redeemed', redeemed_at = now(), redeemed_transaction_id = p_txid where id = a.code_id;
      end if;
      return;
    end if;
  end if;
  select * into c from public.offer_codes where code = upper(p_offer) for update;   -- literal code without assignment
  if found and c.status not in ('redeemed','void') and
     (select kind from public.offer_code_batches where id = c.batch_id) = 'one_time' then
    update public.offer_codes set status = 'redeemed', redeemed_at = now(), redeemed_transaction_id = p_txid where id = c.id;
    return;
  end if;
  insert into public.offer_redemptions_unmatched (environment, original_transaction_id, transaction_id, user_id, offer_identifier)
  values (p_env, p_otid, p_txid, p_user, p_offer) on conflict (transaction_id) do nothing;
end $$;

create function public.apple_apply_notification(p jsonb) returns text   -- applied | duplicate | stale | recorded
language plpgsql security definer set search_path = '' as $$
declare
  v_uuid uuid := (p->>'notification_uuid')::uuid;
  v_env text := p->>'environment';
  v_signed timestamptz := to_timestamp((p->>'signed_at_ms')::bigint / 1000.0);
  v_tx jsonb := coalesce(p->'tx', '{}'::jsonb); v_rn jsonb := coalesce(p->'renewal', '{}'::jsonb);
  v_otid text := v_tx->>'original_transaction_id';
  v_token uuid; v_user uuid; v_seen timestamptz; v_rows int; v_outcome text := 'applied';
  v_source text := case when p->>'source' in ('sync','replay') then p->>'source' else 'webhook' end;
  -- partial = the transaction in this notification is not the subscription's current one
  -- (REFUND of an older purchase while the subscription is still active): keep the mirrored
  -- product, expiry and offer, and take only the state and the renewal info.
  v_partial boolean := coalesce((p->>'partial')::boolean, false);
  v_definite boolean := (p->>'type') in ('SUBSCRIBED','OFFER_REDEEMED');
begin
  insert into public.apple_notifications (notification_uuid, notification_type, subtype, environment, signed_at, original_transaction_id, source)
  values (v_uuid, p->>'type', p->>'subtype', v_env, v_signed, v_otid, v_source)
  on conflict (notification_uuid) do update set attempts = public.apple_notifications.attempts + 1,
    subtype = coalesce(public.apple_notifications.subtype, excluded.subtype),
    original_transaction_id = coalesce(public.apple_notifications.original_transaction_id, excluded.original_transaction_id)
  returning processed_at into v_seen;                         -- row lock serializes concurrent deliveries
  if v_seen is not null then return 'duplicate'; end if;

  if v_otid is null or p->>'state' is null then               -- TEST, SUMMARY, consumption, etc.
    update public.apple_notifications set processed_at = now(), outcome = 'recorded', last_error = null where notification_uuid = v_uuid;
    return 'recorded';
  end if;

  begin v_token := nullif(coalesce(v_tx->>'app_account_token', v_rn->>'app_account_token'), '')::uuid;
  exception when invalid_text_representation then v_token := null; end;
  select id into v_user from auth.users where id = v_token;      -- unknown user -> null

  if v_partial and exists (select 1 from public.subscriptions where environment = v_env and original_transaction_id = v_otid) then
    update public.subscriptions s set
        state = (p->>'state')::public.sub_state,
        auto_renew = coalesce((v_rn->>'auto_renew')::boolean, s.auto_renew),
        auto_renew_product_id = coalesce(v_rn->>'auto_renew_product_id', s.auto_renew_product_id),
        grace_expires_at = (v_rn->>'grace_expires_at')::timestamptz,
        expiration_intent = (v_rn->>'expiration_intent')::smallint,
        last_notification_type = p->>'type', last_subtype = p->>'subtype', last_signed_at = v_signed, updated_at = now()
     where s.environment = v_env and s.original_transaction_id = v_otid and s.last_signed_at <= v_signed;
  else
  insert into public.subscriptions as s (environment, original_transaction_id, user_id, app_account_token, product_id, state,
      auto_renew, auto_renew_product_id, expires_at, grace_expires_at, purchased_at, original_purchased_at, latest_transaction_id,
      offer_type, offer_identifier, offer_discount_type, offer_period, price_milli, currency, storefront, ownership,
      revoked_at, revocation_reason, expiration_intent, last_notification_type, last_subtype, last_signed_at)
  values (v_env, v_otid, v_user, v_token, v_tx->>'product_id', (p->>'state')::public.sub_state, (v_rn->>'auto_renew')::boolean,
      v_rn->>'auto_renew_product_id', (v_tx->>'expires_at')::timestamptz, (v_rn->>'grace_expires_at')::timestamptz,
      (v_tx->>'purchased_at')::timestamptz, (v_tx->>'original_purchased_at')::timestamptz, v_tx->>'transaction_id',
      (v_tx->>'offer_type')::smallint, v_tx->>'offer_identifier', v_tx->>'offer_discount_type', v_tx->>'offer_period',
      (v_tx->>'price_milli')::bigint, v_tx->>'currency', v_tx->>'storefront', v_tx->>'ownership',
      (v_tx->>'revoked_at')::timestamptz, (v_tx->>'revocation_reason')::smallint, (v_rn->>'expiration_intent')::smallint,
      p->>'type', p->>'subtype', v_signed)
  on conflict (environment, original_transaction_id) do update set
      user_id = coalesce(s.user_id, excluded.user_id),
      link_conflict_user_id = case when s.user_id is not null and excluded.user_id is not null and excluded.user_id <> s.user_id
                                   then excluded.user_id else s.link_conflict_user_id end,
      app_account_token = coalesce(excluded.app_account_token, s.app_account_token),
      product_id = excluded.product_id, state = excluded.state,
      auto_renew = coalesce(excluded.auto_renew, s.auto_renew),
      auto_renew_product_id = coalesce(excluded.auto_renew_product_id, s.auto_renew_product_id),
      expires_at = coalesce(excluded.expires_at, s.expires_at), grace_expires_at = excluded.grace_expires_at,
      purchased_at = coalesce(excluded.purchased_at, s.purchased_at),
      original_purchased_at = coalesce(s.original_purchased_at, excluded.original_purchased_at),
      latest_transaction_id = coalesce(excluded.latest_transaction_id, s.latest_transaction_id),
      offer_type = excluded.offer_type, offer_identifier = excluded.offer_identifier,
      offer_discount_type = excluded.offer_discount_type, offer_period = excluded.offer_period,
      price_milli = coalesce(excluded.price_milli, s.price_milli), currency = coalesce(excluded.currency, s.currency),
      storefront = coalesce(excluded.storefront, s.storefront), ownership = coalesce(excluded.ownership, s.ownership),
      revoked_at = excluded.revoked_at, revocation_reason = excluded.revocation_reason,
      expiration_intent = excluded.expiration_intent, last_notification_type = excluded.last_notification_type,
      last_subtype = excluded.last_subtype, last_signed_at = excluded.last_signed_at, updated_at = now()
  where s.last_signed_at <= excluded.last_signed_at;
  end if;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then v_outcome := 'stale'; end if;

  select user_id into v_user from public.subscriptions where environment = v_env and original_transaction_id = v_otid;

  insert into public.subscription_events (notification_uuid, environment, original_transaction_id, transaction_id, user_id,
      type, subtype, product_id, state_after, offer_type, offer_identifier, price_milli, currency, expires_at, signed_at, payload)
  values (v_uuid, v_env, v_otid, v_tx->>'transaction_id', v_user, p->>'type', p->>'subtype', v_tx->>'product_id',
      (p->>'state')::public.sub_state, (v_tx->>'offer_type')::smallint, v_tx->>'offer_identifier',
      (v_tx->>'price_milli')::bigint, v_tx->>'currency', (v_tx->>'expires_at')::timestamptz, v_signed,
      jsonb_build_object('tx', v_tx, 'renewal', v_rn));

  if v_partial then
    null;                                   -- an old transaction: never a new redemption
  elsif (v_tx->>'offer_type')::int = 3 then
    perform public._attribute_offer_code(v_env, v_otid, v_tx->>'transaction_id', v_user, v_tx->>'offer_identifier', v_definite);
  elsif (v_tx->>'offer_type')::int = 2 and v_user is not null and v_tx->>'transaction_id' is not null
        and not exists (select 1 from public.promo_offer_signatures where transaction_id = v_tx->>'transaction_id')
        and public._claim_offer_attribution(v_env, v_otid, v_tx->>'transaction_id', 2::smallint, v_tx->>'offer_identifier', v_definite) then
    update public.promo_offer_signatures ps set redeemed_at = now(), transaction_id = v_tx->>'transaction_id'
     where ps.id = (select ps2.id from public.promo_offer_signatures ps2
                    join public.promo_offers o on o.id = ps2.promo_offer_id
                    where ps2.user_id = v_user and o.apple_offer_id = v_tx->>'offer_identifier' and ps2.redeemed_at is null
                    order by ps2.created_at desc limit 1);
  end if;

  update public.apple_notifications set processed_at = now(), outcome = v_outcome, user_id = v_user, last_error = null
   where notification_uuid = v_uuid;
  return v_outcome;
end $$;

create function public.apple_record_notification_failure(p_uuid uuid, p_type text, p_env text, p_signed_ms bigint, p_error text) returns void
language sql security definer set search_path = '' as $$
  insert into public.apple_notifications (notification_uuid, notification_type, environment, signed_at, last_error)
  values (p_uuid, p_type, p_env, to_timestamp(p_signed_ms / 1000.0), left(p_error, 500))
  on conflict (notification_uuid) do update
    set attempts = public.apple_notifications.attempts + 1, last_error = left(p_error, 500)
$$;

-- ═══════════════ 18. App (iOS) RPCs — called by /api/app/v1/* with the verified user id
create function public.app_link_subscription(p_user uuid, p_snapshot jsonb) returns text  -- linked|already|conflict|blocked
language plpgsql security definer set search_path = '' as $$
declare v_env text := p_snapshot->>'environment'; v_otid text := p_snapshot->>'original_transaction_id'; s public.subscriptions;
        v_blocked boolean := public.account_state_of(p_user) = 'blocked';
begin
  select * into s from public.subscriptions where environment = v_env and original_transaction_id = v_otid for update;
  -- A blocked caller gets 'blocked', but a subscription nobody has claimed is still attached to
  -- the account, so the block follows the subscription on the AI routes (which otherwise accept
  -- an unlinked subscription without a bearer token).
  if v_blocked and found and s.user_id is distinct from p_user and s.user_id is not null then return 'blocked'; end if;
  if found then
    if s.user_id = p_user then return case when v_blocked then 'blocked' else 'already' end; end if;
    if s.user_id is not null then
      update public.subscriptions set link_conflict_user_id = p_user, updated_at = now()
       where environment = v_env and original_transaction_id = v_otid;
      return 'conflict';
    end if;
    update public.subscriptions set user_id = p_user, updated_at = now()
     where environment = v_env and original_transaction_id = v_otid;
  else       -- first sight via the app (webhook not yet received): insert a provisional snapshot
    insert into public.subscriptions (environment, original_transaction_id, user_id, product_id, state, expires_at,
      purchased_at, original_purchased_at, latest_transaction_id, offer_type, offer_identifier, offer_discount_type,
      offer_period, price_milli, currency, storefront, ownership, revoked_at, last_notification_type, last_signed_at)
    values (v_env, v_otid, p_user, p_snapshot->>'product_id', (p_snapshot->>'state')::public.sub_state,
      (p_snapshot->>'expires_at')::timestamptz, (p_snapshot->>'purchased_at')::timestamptz,
      (p_snapshot->>'original_purchased_at')::timestamptz, p_snapshot->>'transaction_id', (p_snapshot->>'offer_type')::smallint,
      p_snapshot->>'offer_identifier', p_snapshot->>'offer_discount_type', p_snapshot->>'offer_period',
      (p_snapshot->>'price_milli')::bigint, p_snapshot->>'currency', p_snapshot->>'storefront', p_snapshot->>'ownership',
      (p_snapshot->>'revoked_at')::timestamptz, 'APP_LINK', to_timestamp(0));   -- epoch: any webhook overrides it
  end if;
  if v_blocked then return 'blocked'; end if;
  if (p_snapshot->>'offer_type')::int = 3 then
    perform public._attribute_offer_code(v_env, v_otid, p_snapshot->>'transaction_id', p_user, p_snapshot->>'offer_identifier', false);
  end if;
  return 'linked';
end $$;

-- True when the App Store transaction id belongs to a subscription linked to this user.
-- Gate for the V2 promotional-offer JWS, which is bound to a transaction and to nothing else.
create function public.app_user_owns_transaction(p_user uuid, p_txid text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.subscriptions s
                 where s.user_id = p_user and (s.original_transaction_id = p_txid or s.latest_transaction_id = p_txid))
$$;

-- The subscription a signed-in Pro user's AI usage is counted against when the request carries
-- no signed transaction (same key as requests that do carry one: the originalTransactionId).
create function public.app_pro_subject(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select s.original_transaction_id from public.subscriptions s
  where s.user_id = p_user
    and ((s.state = 'active' and (s.expires_at is null or s.expires_at > now()))
      or (s.state = 'grace' and (s.grace_expires_at is null or s.grace_expires_at > now())))
  order by (s.environment = 'Production') desc, s.expires_at desc nulls last
  limit 1
$$;

create function public.app_bootstrap(p_user uuid, p_app_version text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'account', (select jsonb_build_object('state', public.account_state_of(p_user),
        'until', case when s.state = 'suspended' and s.suspended_until > now() then s.suspended_until end,
        'message', case when public.account_state_of(p_user) <> 'active' then s.user_message end)
      from (select 1) d left join public.account_status s on s.user_id = p_user),
    'subscription', (select jsonb_build_object('is_pro', f.is_pro, 'in_trial', f.in_trial, 'billing_issue', f.billing_issue,
        'product_id', f.product_id, 'expires_at', f.expires_at, 'auto_renew', f.auto_renew, 'linked', f.ever_subscribed)
      from public.user_sub_flags(p_user) f),
    'promotions', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'title', p.title, 'body', p.body,
        'placement', p.placement, 'priority', p.priority, 'dismissible', p.dismissible, 'ends_at', p.ends_at,
        'cta', jsonb_build_object('kind', p.cta_kind, 'label', p.cta_label, 'url', p.cta_url,
           'promo_offer_id', p.promo_offer_id,
           'product_id', (select o.product_id from public.promo_offers o where o.id = p.promo_offer_id),
           'assignment_id', (select a.id from public.offer_code_assignments a where a.batch_id = p.offer_batch_id
                             and a.user_id = p_user and a.status in ('assigned','revealed') limit 1)))
        order by p.priority desc, p.starts_at desc)
      from public.promotions_for_user(p_user, p_app_version) p), '[]'::jsonb),
    'offer_codes', coalesce((select jsonb_agg(jsonb_build_object('assignment_id', a.id, 'label', b.label,
        'description', b.description, 'product_id', b.product_id, 'is_free', b.is_free, 'expires_at', b.codes_expire_at,
        'status', a.status) order by a.assigned_at desc)
      from public.offer_code_assignments a join public.offer_code_batches b on b.id = a.batch_id
      where a.user_id = p_user and a.status in ('assigned','revealed')
        and (b.codes_expire_at is null or b.codes_expire_at > now())), '[]'::jsonb),
    'promotional_offers', coalesce((select jsonb_agg(jsonb_build_object('promo_offer_id', o.id, 'product_id', o.product_id,
        'apple_offer_id', o.apple_offer_id, 'label', o.label,
        'expires_at', (select g.expires_at from public.promo_offer_grants g where g.id = public.promo_offer_eligibility(p_user, o.id))))
      from public.promo_offers o
      where o.active and public.promo_offer_eligibility(p_user, o.id) is not null), '[]'::jsonb))
$$;

create function public.app_reveal_offer_code(p_user uuid, p_assignment uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.offer_code_assignments; v_code text; b public.offer_code_batches;
begin
  if public.account_state_of(p_user) <> 'active' then raise exception 'account_not_active' using errcode = '42501'; end if;
  select * into a from public.offer_code_assignments where id = p_assignment and user_id = p_user for update;
  if not found or a.status not in ('assigned','revealed') then raise exception 'not_found' using errcode = 'P0002'; end if;
  select * into b from public.offer_code_batches where id = a.batch_id;
  select code into v_code from public.offer_codes where id = a.code_id;
  if a.status = 'assigned' then
    update public.offer_code_assignments set status = 'revealed', revealed_at = now() where id = a.id;
  end if;
  return jsonb_build_object('code', v_code, 'label', b.label, 'product_id', b.product_id, 'environment', b.environment);
end $$;

create function public.app_prepare_promo_signature(p_user uuid, p_offer uuid, p_nonce uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_grant uuid; o public.promo_offers; v_max int; v_redeemed int; v_open int;
begin
  perform pg_advisory_xact_lock(hashtext('promo-sign:' || p_user::text || ':' || p_offer::text));
  v_grant := public.promo_offer_eligibility(p_user, p_offer);
  if v_grant is null then raise exception 'not_eligible' using errcode = '42501'; end if;
  -- Signatures stay valid at Apple for 24 hours whether or not we count them, so the ones still
  -- outstanding count toward the grant: remaining redemptions plus two retries (a cancelled
  -- purchase needs a new nonce). Without this, pre-issued signatures outlive max_redemptions.
  select g.max_redemptions into v_max from public.promo_offer_grants g where g.id = v_grant;
  select count(*) filter (where s.redeemed_at is not null),
         count(*) filter (where s.redeemed_at is null and s.created_at > now() - interval '24 hours')
    into v_redeemed, v_open
    from public.promo_offer_signatures s where s.user_id = p_user and s.promo_offer_id = p_offer;
  if v_open >= greatest(v_max - v_redeemed, 0) + 2 then raise exception 'too_many_pending' using errcode = '53400'; end if;
  select * into o from public.promo_offers where id = p_offer;
  insert into public.promo_offer_signatures (nonce, user_id, promo_offer_id, grant_id) values (p_nonce, p_user, p_offer, v_grant);
  return jsonb_build_object('product_id', o.product_id, 'apple_offer_id', o.apple_offer_id, 'grant_id', v_grant);
end $$;

create function public.app_record_promotion_events(p_user uuid, p_events jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into public.promotion_events as e (promotion_id, user_id, kind)
  select distinct (x->>'promotion_id')::uuid, p_user, x->>'kind'
  from jsonb_array_elements(p_events) x
  where exists (select 1 from public.promotions p where p.id = (x->>'promotion_id')::uuid)
  on conflict (promotion_id, user_id, kind, day) do update set count = e.count + 1
$$;

create function public.app_prepare_account_deletion(p_user uuid, p_ctx jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.account_state_of(p_user) = 'blocked' then raise exception 'account_blocked' using errcode = '42501'; end if;
  if exists (select 1 from public.admins where user_id = p_user and disabled_at is null) then raise exception 'target_is_admin' using errcode = '42501'; end if;
  perform public._audit(null, 'user.self_delete', 'user', p_user::text, null, null, null, p_ctx);
end $$;

-- ═══════════════ 19. Dashboard reads (all re-check the permission)
create function public.admin_search_users(p_actor uuid, p_q text default null, p_state public.account_state default null,
  p_pro boolean default null, p_trial boolean default null,
  p_from timestamptz default null, p_to timestamptz default null,          -- [from, to): the console sends Israel-day bounds
  p_cursor_created timestamptz default null, p_cursor_id uuid default null, p_limit int default 50,
  p_ban_sync text default null)                                            -- 'problem' = ban mirror failed or pending
returns table(id uuid, email text, display_name text, created_at timestamptz, last_sign_in_at timestamptz,
              state public.account_state, suspended_until timestamptz, is_pro boolean, in_trial boolean,
              product_id text, is_admin boolean, ai_7d bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare v_q text := nullif(btrim(p_q), ''); v_uuid uuid; v_like text;
        v_today date := (now() at time zone 'Asia/Jerusalem')::date;       -- ai_usage.day is an Israel date
begin
  perform public._require(p_actor, 'users.view');
  if v_q is not null then
    begin v_uuid := v_q::uuid; exception when invalid_text_representation then v_uuid := null; end;
    v_like := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;
  return query
  select u.id, u.email::text, pr.display_name, u.created_at, u.last_sign_in_at,
         public.account_state_of(u.id), st.suspended_until, f.is_pro, f.in_trial, f.product_id,
         exists (select 1 from public.admins ad where ad.user_id = u.id and ad.disabled_at is null),
         coalesce((select sum(a.count) from public.ai_usage a
                   where a.day > v_today - 7
                     and (a.subject = 'user:' || u.id::text
                          or a.subject in (select x.original_transaction_id from public.subscriptions x where x.user_id = u.id))), 0)::bigint
  from auth.users u
  left join public.users_profiles pr on pr.id = u.id
  left join public.account_status st on st.user_id = u.id
  cross join lateral public.user_sub_flags(u.id) f
  where (v_q is null or u.id = v_uuid or u.email ilike v_like or pr.display_name ilike v_like
         or exists (select 1 from public.subscriptions x where x.user_id = u.id and x.original_transaction_id = v_q))
    and (p_state is null or public.account_state_of(u.id) = p_state)
    and (p_pro is null or f.is_pro = p_pro)
    and (p_trial is null or f.in_trial = p_trial)
    and (p_from is null or u.created_at >= p_from)
    and (p_to is null or u.created_at < p_to)
    and (p_ban_sync is null or (p_ban_sync = 'problem' and st.ban_sync in ('failed','pending')))
    and (p_cursor_created is null or (u.created_at, u.id) < (p_cursor_created, p_cursor_id))
  order by u.created_at desc, u.id desc
  limit least(greatest(p_limit, 1), 100);
end $$;

create function public.admin_user_detail(p_actor uuid, p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  perform public._require(p_actor, 'users.view');
  select jsonb_build_object(
    'id', u.id, 'email', u.email, 'created_at', u.created_at, 'last_sign_in_at', u.last_sign_in_at,
    'confirmed_at', u.email_confirmed_at, 'banned_until', u.banned_until,
    'profile', (select jsonb_build_object('display_name', p.display_name, 'goal', p.goal, 'experience', p.experience,
                 'units', p.units, 'timezone', p.timezone) from public.users_profiles p where p.id = u.id),
    'status', (select to_jsonb(s) - 'changed_by' || jsonb_build_object('effective', public.account_state_of(u.id))
               from public.account_status s where s.user_id = u.id),
    'is_admin', exists (select 1 from public.admins a where a.user_id = u.id and a.disabled_at is null),
    'flags', (select to_jsonb(f) from public.user_sub_flags(u.id) f),
    'subscriptions', coalesce((select jsonb_agg(to_jsonb(s) order by s.updated_at desc) from public.subscriptions s where s.user_id = u.id), '[]'),
    'events', coalesce((select jsonb_agg(to_jsonb(e) - 'payload' order by e.signed_at desc)
                        from (select * from public.subscription_events e where e.user_id = u.id order by signed_at desc limit 50) e), '[]'),
    'assignments', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'batch', b.label, 'batch_id', b.id, 'is_free', b.is_free,
                     'status', a.status, 'assigned_at', a.assigned_at, 'revealed_at', a.revealed_at, 'redeemed_at', a.redeemed_at,
                     'code_masked', left(c.code, 4) || repeat('•', greatest(char_length(c.code) - 4, 0))) order by a.assigned_at desc)
                     from public.offer_code_assignments a join public.offer_code_batches b on b.id = a.batch_id
                     join public.offer_codes c on c.id = a.code_id where a.user_id = u.id), '[]'),
    'grants', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'offer', o.label, 'offer_id', o.id, 'expires_at', g.expires_at,
                     'max', g.max_redemptions, 'revoked_at', g.revoked_at) order by g.created_at desc)
                     from public.promo_offer_grants g join public.promo_offers o on o.id = g.promo_offer_id where g.user_id = u.id), '[]'),
    'signatures', coalesce((select jsonb_agg(jsonb_build_object('offer', o.label, 'created_at', s.created_at, 'redeemed_at', s.redeemed_at)
                     order by s.created_at desc) from public.promo_offer_signatures s join public.promo_offers o on o.id = s.promo_offer_id
                     where s.user_id = u.id), '[]'),
    'notes', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'body', n.body, 'created_at', n.created_at,
                     'author', (select email from auth.users where id = n.author_id)) order by n.created_at desc)
                     from public.admin_user_notes n where n.user_id = u.id), '[]'),
    'audit', coalesce((select jsonb_agg(to_jsonb(l) - 'ip' - 'user_agent' order by l.at desc)
                     from (select * from public.admin_audit_log where target_type = 'user' and target_id = u.id::text
                           order by at desc limit 50) l), '[]')
  ) into v
  from auth.users u where u.id = p_user;
  if v is null then raise exception 'user_not_found' using errcode = 'P0002'; end if;
  return v;
end $$;

create function public.admin_user_activity(p_actor uuid, p_user uuid) returns jsonb   -- counts and dates only
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  perform public._require(p_actor, 'users.view');
  select jsonb_build_object(
    'workouts_completed_total', (select count(*) from public.workout_sessions where user_id = p_user and status = 'completed'),
    'workouts_30d', (select count(*) from public.workout_sessions where user_id = p_user and status = 'completed' and date > current_date - 30),
    'last_workout_date', (select max(date) from public.workout_sessions where user_id = p_user and status = 'completed'),
    'sets_30d', (select count(*) from public.workout_sets where user_id = p_user and completed_at > now() - interval '30 days'),
    'nutrition_days_30d', (select count(distinct date) from public.nutrition_logs where user_id = p_user and date > current_date - 30),
    'water_days_30d', (select count(distinct date) from public.water_logs where user_id = p_user and date > current_date - 30),
    'habit_days_30d', (select count(distinct date) from public.daily_habits where user_id = p_user and date > current_date - 30),
    'measurements_total', (select count(*) from public.body_measurements where user_id = p_user),
    'photos_total', (select count(*) from public.progress_photos where user_id = p_user),
    'plans_total', (select count(*) from public.workout_plans where user_id = p_user),
    'last_activity_date', greatest(
       (select max(date) from public.workout_sessions where user_id = p_user),
       (select max(date) from public.nutrition_logs where user_id = p_user),
       (select max(date) from public.water_logs where user_id = p_user),
       (select max(date) from public.daily_habits where user_id = p_user))
  ) into v;
  return v;
end $$;

create function public.admin_user_ai_usage(p_actor uuid, p_user uuid, p_days int default 30)
returns table(day date, count bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform public._require(p_actor, 'users.view');
  return query
  select a.day, sum(a.count)::bigint from public.ai_usage a
   where a.day > (now() at time zone 'Asia/Jerusalem')::date - least(greatest(p_days, 1), 90)
     and (a.subject = 'user:' || p_user::text
          or a.subject in (select x.original_transaction_id from public.subscriptions x where x.user_id = p_user))
   group by a.day order by a.day;
end $$;

create function public.admin_kpis(p_actor uuid, p_env text default 'Production') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_price jsonb; v jsonb;
        v_today date := (now() at time zone 'Asia/Jerusalem')::date;       -- the console works in Israel time; so does ai_usage.day
begin
  perform public._require(p_actor, 'users.view');
  select value into v_price from public.app_settings where key = 'pricing';
  with subs as (
    select s.*, ((s.state = 'active' and (s.expires_at is null or s.expires_at > now()))
              or (s.state = 'grace' and (s.grace_expires_at is null or s.grace_expires_at > now()))) as pro
    from public.subscriptions s where s.environment = p_env),
  churned as (
    select count(distinct e.original_transaction_id) as n from public.subscription_events e
    where e.environment = p_env and e.signed_at > now() - interval '30 days'
      and e.type in ('EXPIRED','GRACE_PERIOD_EXPIRED','REFUND','REVOKE')
      and e.state_after in ('expired','revoked','refunded')),              -- a refund of an old purchase is not churn
  mrr as (
    select coalesce(sum((v_price->'products'->s.product_id->>'price')::numeric
                        / nullif((v_price->'products'->s.product_id->>'months')::numeric, 0)), 0) as gross
    from subs s where s.pro and coalesce(s.offer_discount_type, '') <> 'FREE_TRIAL')
  select jsonb_build_object(
    'users_total', (select count(*) from auth.users),
    'users_new_7d', (select count(*) from auth.users where created_at > now() - interval '7 days'),
    'users_new_30d', (select count(*) from auth.users where created_at > now() - interval '30 days'),
    'suspended', (select count(*) from public.account_status where state = 'suspended' and suspended_until > now()),
    'blocked', (select count(*) from public.account_status where state = 'blocked'),
    'pro_active', (select count(*) from subs where pro),
    'pro_by_product', (select coalesce(jsonb_object_agg(product_id, n), '{}') from (select product_id, count(*) n from subs where pro group by 1) x),
    'trials_active', (select count(*) from subs where pro and offer_type = 1 and offer_discount_type = 'FREE_TRIAL'),
    'free_offer_active', (select count(*) from subs where pro and offer_type in (2,3) and offer_discount_type = 'FREE_TRIAL'),
    'billing_issues', (select count(*) from subs where state in ('grace','billing_retry')),
    'auto_renew_off', (select count(*) from subs where pro and auto_renew is false),
    'churn_30d', (select n from churned),
    'churn_rate_30d', (select round(n::numeric / nullif(n + (select count(*) from subs where pro), 0), 4) from churned),
    'mrr_gross', (select round(gross, 2) from mrr),
    'mrr_net', (select round(gross / (1 + coalesce((v_price->>'vat_rate')::numeric, 0))
                              * (1 - coalesce((v_price->>'commission_rate')::numeric, 0.15)), 2) from mrr),
    'currency', v_price->>'currency',
    'ai_today', (select coalesce(sum(count), 0) from public.ai_usage where day = v_today),
    'ai_7d', (select coalesce(sum(count), 0) from public.ai_usage where day > v_today - 7),
    'signups_by_day', (select jsonb_agg(jsonb_build_object('day', d::date,
        'n', (select count(*) from auth.users u
              where u.created_at >= (d at time zone 'Asia/Jerusalem')
                and u.created_at < ((d + interval '1 day') at time zone 'Asia/Jerusalem'))) order by d)
        from generate_series((v_today - 29)::timestamp, v_today::timestamp, interval '1 day') d),
    'ai_by_day', (select jsonb_agg(jsonb_build_object('day', d::date,
        'n', (select coalesce(sum(a.count), 0) from public.ai_usage a where a.day = d::date)) order by d)
        from generate_series((v_today - 29)::timestamp, v_today::timestamp, interval '1 day') d),
    'top_ai_users', (select coalesce(jsonb_agg(t order by t.n desc), '[]') from (
        -- One row per account, or per subscription when it is not linked to an account (never one
        -- lump for all unlinked usage). The same id can exist in both environments: prefer p_env.
        select x.user_id, case when x.user_id is null then x.subject end as original_transaction_id, sum(x.n) as n
        from (select a.subject, a.count as n,
                     coalesce(case when a.subject ~ '^user:[0-9a-f-]{36}$' then substr(a.subject, 6)::uuid end,
                              (select sx.user_id from public.subscriptions sx where sx.original_transaction_id = a.subject
                               order by (sx.environment = p_env) desc limit 1)) as user_id
              from public.ai_usage a where a.day > v_today - 7 and a.subject <> 'owner') x
        group by 1, 2 order by 3 desc limit 5) t),
    'attention', jsonb_build_object(
      'ban_sync', (select count(*) from public.account_status where ban_sync = 'failed'
                     or (ban_sync = 'pending' and changed_at < now() - interval '5 minutes')),
      'link_conflicts', (select count(*) from public.subscriptions where link_conflict_user_id is not null),
      'unmatched_redemptions_30d', (select count(*) from public.offer_redemptions_unmatched where received_at > now() - interval '30 days'),
      'failed_notifications_24h', (select count(*) from public.apple_notifications where processed_at is null and received_at > now() - interval '24 hours'),
      'last_notification_at', (select max(received_at) from public.apple_notifications where source = 'webhook'),
      'suspensions_ending_7d', (select count(*) from public.account_status where state = 'suspended' and suspended_until between now() and now() + interval '7 days'),
      'promotions_ending_48h', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', internal_name, 'ends_at', ends_at)), '[]')
                                from public.promotions where active and archived_at is null and ends_at between now() and now() + interval '48 hours'),
      'low_batches', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'label', b.label, 'available', x.avail)), '[]')
                      from public.offer_code_batches b
                      cross join lateral (select count(*) filter (where status = 'available') avail, count(*) total
                                          from public.offer_codes c where c.batch_id = b.id) x
                      where b.archived_at is null and b.kind = 'one_time' and x.total > 0 and x.avail < greatest(x.total / 10, 5)))
  ) into v;
  return v;
end $$;

create function public.admin_audit_list(p_actor uuid, p_filters jsonb, p_cursor bigint, p_limit int default 50)
returns setof public.admin_audit_log
language plpgsql stable security definer set search_path = '' as $$
declare v_role public.admin_role := public._require(p_actor, 'audit.view_user');
        v_all boolean := public._role_can(v_role, 'audit.view');
begin
  return query
  select * from public.admin_audit_log l
   where (v_all or l.target_type = 'user')
     and (p_filters->>'actor_id' is null or l.actor_id = (p_filters->>'actor_id')::uuid)
     and (p_filters->>'action' is null or l.action = p_filters->>'action')
     and (p_filters->>'target_type' is null or l.target_type = p_filters->>'target_type')
     and (p_filters->>'target_id' is null or l.target_id = p_filters->>'target_id')
     and (p_filters->>'from' is null or l.at >= (p_filters->>'from')::timestamptz)
     and (p_filters->>'to' is null or l.at < (p_filters->>'to')::timestamptz)
     and (p_cursor is null or l.id < p_cursor)
   order by l.id desc limit least(greatest(p_limit, 1), 200);
end $$;

-- ═══════════════ 19b. List reads for the console screens (permission re-checked)
create function public.admin_list_promotions(p_actor uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  perform public._require(p_actor, 'promotions.view');
  select coalesce(jsonb_agg(to_jsonb(p) || jsonb_build_object(
      'impressions', (select coalesce(sum(e.count), 0) from public.promotion_events e where e.promotion_id = p.id and e.kind = 'impression'),
      'clicks',      (select coalesce(sum(e.count), 0) from public.promotion_events e where e.promotion_id = p.id and e.kind = 'click'),
      'dismissals',  (select coalesce(sum(e.count), 0) from public.promotion_events e where e.promotion_id = p.id and e.kind = 'dismiss'),
      'target_count', (select count(*) from public.promotion_targets t where t.promotion_id = p.id))
    order by p.archived_at nulls first, p.priority desc, p.starts_at desc), '[]')
  into v from public.promotions p;
  return v;
end $$;

create function public.admin_get_promotion(p_actor uuid, p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  perform public._require(p_actor, 'promotions.view');
  select to_jsonb(p) || jsonb_build_object('targets', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'email', u.email))
           from public.promotion_targets t join auth.users u on u.id = t.user_id where t.promotion_id = p.id), '[]'))
  into v from public.promotions p where p.id = p_id;
  if v is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  return v;
end $$;

create function public.admin_list_offer_batches(p_actor uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  perform public._require(p_actor, 'codes.view');
  select coalesce(jsonb_agg(to_jsonb(b) || jsonb_build_object(
      'total', x.total, 'available', x.available, 'assigned', x.assigned, 'exported', x.exported,
      'redeemed', x.redeemed, 'void', x.void_n,
      'open_assignments', (select count(*) from public.offer_code_assignments a where a.batch_id = b.id and a.status in ('assigned','revealed')))
    order by b.archived_at nulls first, b.created_at desc), '[]')
  into v
  from public.offer_code_batches b
  cross join lateral (select count(*) total,
      count(*) filter (where c.status = 'available') available, count(*) filter (where c.status = 'assigned') assigned,
      count(*) filter (where c.status = 'exported') exported, count(*) filter (where c.status = 'redeemed') redeemed,
      count(*) filter (where c.status = 'void') as void_n
    from public.offer_codes c where c.batch_id = b.id) x;
  return v;
end $$;

-- 'counts' covers the whole batch; 'codes' is only a page for display (optionally one status).
create function public.admin_get_offer_batch(p_actor uuid, p_batch uuid, p_limit int default 200,
                                             p_status public.code_status default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  perform public._require(p_actor, 'codes.view');
  select to_jsonb(b) || jsonb_build_object(
    'counts', (select jsonb_build_object('total', count(*),
               'available', count(*) filter (where c.status = 'available'), 'assigned', count(*) filter (where c.status = 'assigned'),
               'exported', count(*) filter (where c.status = 'exported'), 'redeemed', count(*) filter (where c.status = 'redeemed'),
               'void', count(*) filter (where c.status = 'void'))
               from public.offer_codes c where c.batch_id = b.id),
    'codes', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'status', c.status, 'imported_at', c.imported_at,
               'exported_at', c.exported_at, 'redeemed_at', c.redeemed_at,
               'code_masked', left(c.code, 4) || repeat('•', greatest(char_length(c.code) - 4, 0))) order by c.imported_at, c.id)
             from (select * from public.offer_codes where batch_id = b.id and (p_status is null or status = p_status)
                   order by imported_at, id limit least(greatest(p_limit, 1), 1000)) c), '[]'),
    'assignments', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'user_id', a.user_id, 'email', u.email,
               'status', a.status, 'assigned_at', a.assigned_at, 'revealed_at', a.revealed_at, 'redeemed_at', a.redeemed_at,
               'revoked_at', a.revoked_at, 'note', a.note, 'code_id', a.code_id) order by a.assigned_at desc)
             from public.offer_code_assignments a left join auth.users u on u.id = a.user_id where a.batch_id = b.id), '[]'))
  into v from public.offer_code_batches b where b.id = p_batch;
  if v is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  return v;
end $$;

create function public.admin_list_promo_offers(p_actor uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  perform public._require(p_actor, 'promo_offers.view');
  select coalesce(jsonb_agg(to_jsonb(o) || jsonb_build_object(
      'grants_active', (select count(*) from public.promo_offer_grants g where g.promo_offer_id = o.id and g.revoked_at is null and g.expires_at > now()),
      'signatures', (select count(*) from public.promo_offer_signatures s where s.promo_offer_id = o.id),
      'redeemed', (select count(*) from public.promo_offer_signatures s where s.promo_offer_id = o.id and s.redeemed_at is not null))
    order by o.active desc, o.created_at desc), '[]')
  into v from public.promo_offers o;
  return v;
end $$;

create function public.admin_get_promo_offer(p_actor uuid, p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  perform public._require(p_actor, 'promo_offers.view');
  select to_jsonb(o) || jsonb_build_object('grants', coalesce((select jsonb_agg(to_jsonb(g) || jsonb_build_object('email', u.email,
             'redeemed', (select count(*) from public.promo_offer_signatures s where s.grant_id = g.id and s.redeemed_at is not null))
           order by g.created_at desc)
         from public.promo_offer_grants g left join auth.users u on u.id = g.user_id where g.promo_offer_id = o.id), '[]'))
  into v from public.promo_offers o where o.id = p_id;
  if v is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  return v;
end $$;

create function public.admin_subscriptions_overview(p_actor uuid, p_env text, p_type text, p_cursor bigint, p_limit int default 50)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  perform public._require(p_actor, 'users.view');
  select jsonb_build_object(
    'health', jsonb_build_object(
      -- Only what Apple delivered to the webhook: a manual sync or replay must not hide a broken webhook.
      'last_notification_at', (select max(received_at) from public.apple_notifications where source = 'webhook'),
      'last_test_at', (select max(received_at) from public.apple_notifications where notification_type = 'TEST'),
      'failed_24h', (select count(*) from public.apple_notifications where processed_at is null and received_at > now() - interval '24 hours'),
      'received_24h', (select count(*) from public.apple_notifications where received_at > now() - interval '24 hours'),
      'recent_failures', coalesce((select jsonb_agg(to_jsonb(n) order by n.received_at desc) from (
          select * from public.apple_notifications where processed_at is null order by received_at desc limit 10) n), '[]')),
    'events', coalesce((select jsonb_agg(to_jsonb(e) - 'payload' || jsonb_build_object('email', u.email) order by e.id desc)
        from (select * from public.subscription_events e
              where (p_env is null or e.environment = p_env) and (p_type is null or e.type = p_type)
                and (p_cursor is null or e.id < p_cursor)
              order by e.id desc limit least(greatest(p_limit, 1), 200)) e
        left join auth.users u on u.id = e.user_id), '[]'),
    'conflicts', coalesce((select jsonb_agg(jsonb_build_object('environment', s.environment,
        'original_transaction_id', s.original_transaction_id, 'product_id', s.product_id, 'state', s.state,
        'user_id', s.user_id, 'user_email', u1.email, 'conflict_user_id', s.link_conflict_user_id, 'conflict_email', u2.email,
        'updated_at', s.updated_at) order by s.updated_at desc)
        from public.subscriptions s left join auth.users u1 on u1.id = s.user_id left join auth.users u2 on u2.id = s.link_conflict_user_id
        where s.link_conflict_user_id is not null), '[]'),
    'unmatched', coalesce((select jsonb_agg(to_jsonb(r) || jsonb_build_object('email', u.email) order by r.received_at desc)
        from (select * from public.offer_redemptions_unmatched order by received_at desc limit 100) r
        left join auth.users u on u.id = r.user_id), '[]'))
  into v;
  return v;
end $$;

create function public.admin_list_admins(p_actor uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  perform public._require(p_actor, 'users.view');
  select coalesce(jsonb_agg(jsonb_build_object('user_id', a.user_id, 'email', u.email, 'role', a.role,
           'display_name', a.display_name, 'created_at', a.created_at, 'disabled_at', a.disabled_at,
           'last_sign_in_at', u.last_sign_in_at, 'confirmed', u.email_confirmed_at is not null) order by a.disabled_at nulls first, a.role desc, a.created_at), '[]')
  into v from public.admins a join auth.users u on u.id = a.user_id;
  return v;
end $$;

create function public.admin_get_settings(p_actor uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  perform public._require(p_actor, 'settings.view');
  select coalesce(jsonb_object_agg(s.key, jsonb_build_object('value', s.value, 'updated_at', s.updated_at,
           'updated_by', (select email from auth.users where id = s.updated_by))), '{}')
  into v from public.app_settings s;
  return v;
end $$;

-- Exact (case-insensitive) email lookup for "add admin" and other pickers.
create function public.admin_find_user_by_email(p_actor uuid, p_email text) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v uuid;
begin
  perform public._require(p_actor, 'users.view');
  select id into v from auth.users where lower(email) = lower(btrim(p_email)) limit 1;
  return v;
end $$;

-- Audit row for actions whose effect lives outside this database (Apple API calls, test
-- notifications). Re-checks the permission first.
create function public.admin_log_action(p_actor uuid, p_perm text, p_action text, p_target_type text, p_target_id text,
                                        p_after jsonb, p_ctx jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public._require(p_actor, p_perm);
  if p_action !~ '^[a-z_]+\.[a-z_]+$' then raise exception 'invalid_action' using errcode = '22023'; end if;
  perform public._audit(p_actor, p_action, p_target_type, p_target_id, null, p_after, null, p_ctx);
end $$;

-- ═══════════════ 20. Lockdown
do $$ declare t text; begin
  foreach t in array array['admins','admin_user_notes','admin_audit_log','account_status','app_settings','rate_limits',
    'subscriptions','subscription_events','apple_notifications','promo_offers','promo_offer_grants','promo_offer_signatures',
    'offer_code_batches','offer_codes','offer_code_assignments','offer_redemptions_unmatched','offer_attributions',
    'promotions','promotion_targets','promotion_events'] loop
    execute format('alter table public.%I enable row level security', t);   -- no policies on purpose
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
revoke update, delete, truncate on public.admin_audit_log from service_role;

do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and (p.proname ~ '^(_|admin_|apple_|app_|system_)'
             or p.proname in ('handle_new_auth_user','account_state_of','hit_rate_limit','user_sub_flags',
                              'user_in_audience','promo_offer_eligibility','promotions_for_user',
                              'account_can_read','account_can_write','my_account_status')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
grant execute on function public.account_can_read(), public.account_can_write(), public.my_account_status() to authenticated;
