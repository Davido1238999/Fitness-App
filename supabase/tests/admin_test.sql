-- pgTAP checks for 0003_admin.sql. Run locally with `npm run test:db` (supabase test db).
begin;
select plan(24);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@test.local'),
  ('00000000-0000-0000-0000-0000000000a2', 'support@test.local'),
  ('00000000-0000-0000-0000-0000000000a3', 'cust@test.local');
insert into public.admins (user_id, role, display_name) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner', 'O'),
  ('00000000-0000-0000-0000-0000000000a2', 'support', 'S');

select throws_ok(
  $$ select public.admin_set_account_state('00000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-0000000000a3','blocked',null,'spam spam',null,'{}') $$,
  '42501', 'forbidden:users.block', 'support cannot block');

select lives_ok(
  $$ select public.admin_set_account_state('00000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-0000000000a3','suspended',now()+interval '3 days','reason here',null,'{}') $$,
  'support can suspend');

select is((select state::text from public.account_status where user_id = '00000000-0000-0000-0000-0000000000a3'), 'suspended', 'state stored');
select is((select count(*)::int from public.admin_audit_log where action = 'user.suspend'), 1, 'suspension audited');

select throws_ok(
  $$ select public.admin_set_account_state('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000a1','suspended',now()+interval '1 day','reason here',null,'{}') $$,
  '42501', 'cannot_target_self', 'no self-targeting');

select throws_like($$ delete from public.admin_audit_log $$, '%append-only%', 'audit log is append-only');

select throws_like(
  $$ update public.admins set role = 'admin' where user_id = '00000000-0000-0000-0000-0000000000a1' $$,
  '%last_owner%', 'last owner is protected');

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a3';
select throws_like($$ select public.admin_kpis('00000000-0000-0000-0000-0000000000a1') $$, '%permission denied%', 'app users cannot call admin RPCs');
select throws_like($$ select * from public.account_status $$, '%permission denied%', 'app users cannot read account_status');
select is((public.my_account_status())->>'state', 'suspended', 'my_account_status reports suspension');
select throws_like(
  $$ insert into public.users_profiles (id) values ('00000000-0000-0000-0000-0000000000a3') $$,
  '%row-level security%', 'suspended users cannot write');
reset role;

-- URL allowlist: the SQL parser must agree with WHATWG parsers about the host.
update public.app_settings set value = '{"url_allowlist":["allowed.com"]}' where key = 'promotions';
select ok(public._url_allowed('https://www.allowed.com/a?b=1#c'), 'allowlisted host passes');
select ok(not public._url_allowed('https://allowed.com:x@evil.com/'), 'userinfo host trick is rejected');
select ok(not public._url_allowed('https://evil.com\.allowed.com'), 'backslash host trick is rejected');
select ok(not public._url_allowed('https://evilallowed.com/'), 'suffix without a dot is rejected');

-- Admin role only for fresh invited accounts.
update auth.users set encrypted_password = 'x' where id = '00000000-0000-0000-0000-0000000000a3';
select throws_ok(
  $$ select public.admin_upsert_admin('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000a3','admin','X','{}') $$,
  '22023', 'account_exists', 'an existing app account cannot be promoted');

-- Offer attribution: a renewal inside a multi-period offer is not a new redemption.
select ok(public._claim_offer_attribution('Production','900','901',3::smallint,'OFFER_A',true), 'first redemption is claimed');
select ok(not public._claim_offer_attribution('Production','900','902',3::smallint,'OFFER_A',false), 'discounted renewal is not');
select ok(not public._claim_offer_attribution('Production','900','901',3::smallint,'OFFER_A',true), 'same transaction is idempotent');
select ok(public._claim_offer_attribution('Production','900','903',3::smallint,'OFFER_A',true), 'a later OFFER_REDEEMED is a new redemption');

-- Empty import and admin reveal.
insert into public.offer_code_batches (id, label, kind, product_id, offer_reference, benefit)
  values ('00000000-0000-0000-0000-0000000000b1', 'B', 'one_time', 'com.davidfit.fitflow.pro.monthly', 'REF', 'free');
insert into public.offer_codes (id, batch_id, code) values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000b1', 'AAAA1111');
select throws_ok(
  $$ select public.admin_import_offer_codes('00000000-0000-0000-0000-0000000000a1',
       '{"label":"dup","kind":"one_time","product_id":"com.davidfit.fitflow.pro.monthly","offer_reference":"REF","benefit":"free"}', array['AAAA1111'], '{}') $$,
  '22023', 'no_new_codes', 'a file of known codes creates no batch');
select is(public.admin_reveal_offer_code('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000c1','{}'), 'AAAA1111', 'owner can reveal');
select is((select status::text from public.offer_codes where id = '00000000-0000-0000-0000-0000000000c1'), 'exported', 'a revealed available code leaves the pool');

select ok(public._version_ge('1.10', '1.9') and not public._version_ge('1.5.9', '1.6'), 'version compare');

select * from finish();
rollback;
