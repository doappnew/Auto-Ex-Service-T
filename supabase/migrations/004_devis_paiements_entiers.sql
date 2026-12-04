-- Tous les montants sont des ENTIERS : 1 Pi = 10 000 000 unités. Aucune valeur décimale.

-- ───── Demandes : frais de devis ─────
alter table service_requests alter column status set default 'awaiting_payment';
alter table service_requests add column fee_units bigint not null default 0 check (fee_units >= 0);
alter table service_requests add column fee_paid boolean not null default false;

-- ───── Devis ─────
alter table quotes drop column total_pi;
alter table quotes add column total_units bigint not null default 0 check (total_units >= 0);
alter table quotes add column paid_units bigint not null default 0 check (paid_units >= 0);
alter table quotes add column payment_mode text check (payment_mode in ('deposit', 'full'));
alter table quotes add column deposit_units bigint check (deposit_units > 0);
alter table quotes add constraint quotes_paid_le_total check (paid_units <= total_units);

alter table quote_items drop column unit_price_pi;
alter table quote_items drop column quantity;
alter table quote_items add column quantity integer not null default 1 check (quantity > 0);
alter table quote_items add column unit text not null default 'unité';
alter table quote_items add column position int not null default 0;
alter table quote_items add column unit_price_units bigint not null default 0 check (unit_price_units >= 0);

-- ───── Paiements ─────
drop index if exists payments_one_live_per_quote;
alter table payments drop column amount_pi;
alter table payments add column amount_units bigint not null default 1 check (amount_units > 0);
alter table payments alter column amount_units drop default;
alter table payments alter column quote_id drop not null;
alter table payments add column request_id uuid references service_requests(id);
alter table payments add column kind payment_kind not null default 'service';
alter table payments add constraint payments_target check (
  (kind = 'quote_fee' and request_id is not null) or (kind = 'service' and quote_id is not null)
);
-- Un seul paiement de frais (en cours ou confirmé) par demande
create unique index payments_one_fee_per_request on payments(request_id)
  where kind = 'quote_fee' and status in ('created', 'approved', 'completed');
-- Un seul paiement de prestation en cours à la fois par devis
create unique index payments_one_open_service_per_quote on payments(quote_id)
  where kind = 'service' and status in ('created', 'approved');

-- ───── Factures : une par devis, les paiements y sont listés ─────
alter table invoices drop column payment_id;
alter table invoices drop column total_pi;
alter table invoices add column total_units bigint not null default 0 check (total_units >= 0);

-- ───── Confirmation atomique et idempotente d'un paiement ─────
create or replace function confirm_payment(p_pi_payment_id text, p_txid text)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  pay payments%rowtype;
  q quotes%rowtype;
  inv uuid;
  new_paid bigint;
begin
  select * into pay from payments where pi_payment_id = p_pi_payment_id for update;
  if not found then raise exception 'payment_not_found'; end if;

  if pay.status = 'completed' then
    return jsonb_build_object('already', true, 'kind', pay.kind, 'user_id', pay.user_id,
      'request_id', pay.request_id, 'quote_id', pay.quote_id, 'amount_units', pay.amount_units);
  end if;
  if pay.status <> 'approved' then raise exception 'payment_not_approved'; end if;

  update payments set status = 'completed', txid = p_txid, completed_at = now() where id = pay.id;

  if pay.kind = 'quote_fee' then
    update service_requests set fee_paid = true, status = 'new', updated_at = now()
      where id = pay.request_id and status = 'awaiting_payment';
    return jsonb_build_object('already', false, 'kind', pay.kind, 'user_id', pay.user_id,
      'request_id', pay.request_id, 'amount_units', pay.amount_units);
  end if;

  select * into q from quotes where id = pay.quote_id for update;
  new_paid := q.paid_units + pay.amount_units;
  -- la contrainte quotes_paid_le_total interdit tout trop-perçu
  update quotes set paid_units = new_paid,
      status = case when new_paid >= total_units then 'paid'::quote_status else 'partially_paid'::quote_status end
    where id = q.id;
  update service_requests set status = 'payment_confirmed', updated_at = now()
    where id = q.request_id and status in ('quote_accepted', 'payment_pending');
  insert into invoices (quote_id, customer_id, total_units) values (q.id, q.customer_id, q.total_units)
    on conflict (quote_id) do nothing;
  select id into inv from invoices where quote_id = q.id;

  return jsonb_build_object('already', false, 'kind', pay.kind, 'user_id', pay.user_id,
    'request_id', q.request_id, 'quote_id', q.id, 'amount_units', pay.amount_units,
    'paid_units', new_paid, 'total_units', q.total_units, 'invoice_id', inv);
end $$;

revoke all on function confirm_payment(text, text) from public, anon, authenticated;
