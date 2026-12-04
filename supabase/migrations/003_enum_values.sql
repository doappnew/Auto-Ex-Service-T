-- Nouveaux statuts (doivent être validés avant d'être utilisés : migration séparée)
alter type request_status add value if not exists 'awaiting_payment';
alter type request_status add value if not exists 'new';
alter type quote_status add value if not exists 'partially_paid';
create type payment_kind as enum ('quote_fee', 'service');
