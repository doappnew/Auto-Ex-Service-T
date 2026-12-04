-- Tests Testnet : envoi A2U à 5 pionniers maximum + réglages + notification unique.
create type payout_status as enum ('PENDING', 'COMPLETED', 'FAILED');

create table testnet_payouts (
  user_id uuid primary key references users(id) on delete cascade,
  amount_units bigint not null check (amount_units > 0 and amount_units <= 10000000), -- jamais plus de 1 Pi
  pi_payment_id text,
  txid text,
  status payout_status not null default 'PENDING',
  created_at timestamptz not null default now()
);

create table app_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

alter table users add column if not exists testnet_notified boolean not null default false;

alter table testnet_payouts enable row level security;
alter table app_settings enable row level security;

-- Réservation atomique : un seul envoi par compte, 5 comptes maximum (statut <> FAILED).
-- Verrou consultatif : deux requêtes simultanées ne peuvent pas dépasser le plafond.
create or replace function claim_testnet_payout(p_user uuid, p_amount bigint, p_max int)
returns text language plpgsql security definer set search_path = public as $$
declare existing testnet_payouts%rowtype; had boolean; n int;
begin
  perform pg_advisory_xact_lock(7305001);
  select * into existing from testnet_payouts where user_id = p_user;
  had := found;  -- à lire tout de suite : le select suivant écraserait FOUND
  if had and existing.status <> 'FAILED' then return 'exists'; end if;
  select count(*) into n from testnet_payouts where status <> 'FAILED' and user_id <> p_user;
  if n >= p_max then return 'full'; end if;
  if had then
    update testnet_payouts set status = 'PENDING', amount_units = p_amount, pi_payment_id = null, txid = null, created_at = now()
    where user_id = p_user;
  else
    insert into testnet_payouts (user_id, amount_units) values (p_user, p_amount);
  end if;
  return 'ok';
end $$;
revoke all on function claim_testnet_payout(uuid, bigint, int) from public, anon, authenticated;
