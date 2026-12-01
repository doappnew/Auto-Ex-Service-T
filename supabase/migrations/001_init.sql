-- AUTO EXPERT SERVICES — schéma initial (Supabase / PostgreSQL)
-- Accès uniquement via le backend (clé service). RLS activé, aucune policy.

create extension if not exists pgcrypto;

-- ───────── Types ─────────
create type user_role as enum ('customer', 'technician', 'admin');
create type request_status as enum (
  'received', 'analysis', 'quote_sent', 'quote_accepted', 'payment_pending',
  'payment_confirmed', 'scheduled', 'in_progress', 'done', 'closed',
  'refused', 'cancelled'
);
create type quote_status as enum ('draft', 'sent', 'accepted', 'refused', 'expired', 'paid');
create type payment_status as enum ('created', 'approved', 'completed', 'cancelled', 'failed');
create type intervention_type as enum ('workshop', 'onsite');
create type urgency_level as enum ('normal', 'urgent', 'emergency');
create type appointment_status as enum ('requested', 'confirmed', 'cancelled', 'done');
create type ticket_status as enum ('open', 'in_progress', 'closed');

-- ───────── Utilisateurs ─────────
create table users (
  id uuid primary key default gen_random_uuid(),
  pi_uid text not null unique,
  pi_username text not null,
  role user_role not null default 'customer',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  last_login_at timestamptz
);

create table customers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references users(id) on delete cascade,
  display_name text,
  consent_location boolean not null default false,
  created_at timestamptz not null default now()
);

create table technicians (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references users(id) on delete cascade,
  display_name text not null,
  specialties text[] not null default '{}',
  is_available boolean not null default true,
  created_at timestamptz not null default now()
);

create table vehicles (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references customers(id) on delete cascade,
  brand text not null,
  model text not null,
  year int check (year between 1950 and 2100),
  plate text,
  vin text,
  created_at timestamptz not null default now()
);
create index on vehicles(customer_id);

-- ───────── Catalogue ─────────
create table service_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  icon text,
  position int not null default 0,
  is_active boolean not null default true
);

create table services (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references service_categories(id),
  slug text not null unique,
  title text not null,
  description text not null default '',
  conditions text,
  image_url text,
  indicative_price_pi numeric(20,7) check (indicative_price_pi >= 0),
  requires_ownership_check boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create index on services(category_id);

-- ───────── Demandes ─────────
create table service_requests (
  id uuid primary key default gen_random_uuid(),
  number text not null unique default ('REQ-' || to_char(now(), 'YYMMDD') || '-' || lpad((floor(random()*100000))::int::text, 5, '0')),
  customer_id uuid not null references customers(id),
  vehicle_id uuid references vehicles(id),
  service_id uuid references services(id),
  description text not null default '',
  intervention_type intervention_type not null default 'workshop',
  urgency urgency_level not null default 'normal',
  desired_date date,
  location_text text,
  latitude double precision,
  longitude double precision,
  ownership_confirmed boolean not null default false,
  status request_status not null default 'received',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on service_requests(customer_id);
create index on service_requests(status);

create table request_images (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references service_requests(id) on delete cascade,
  storage_path text not null,
  created_at timestamptz not null default now()
);

-- ───────── Devis, paiements, factures ─────────
create table quotes (
  id uuid primary key default gen_random_uuid(),
  number text not null unique default ('DEV-' || to_char(now(), 'YYMMDD') || '-' || lpad((floor(random()*100000))::int::text, 5, '0')),
  request_id uuid not null references service_requests(id),
  customer_id uuid not null references customers(id),
  vehicle_id uuid references vehicles(id),
  total_pi numeric(20,7) not null default 0 check (total_pi >= 0),
  status quote_status not null default 'draft',
  conditions text,
  valid_until timestamptz,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  answered_at timestamptz
);
create index on quotes(customer_id);
create index on quotes(request_id);

create table quote_items (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references quotes(id) on delete cascade,
  label text not null,
  quantity numeric(10,2) not null default 1 check (quantity > 0),
  unit_price_pi numeric(20,7) not null check (unit_price_pi >= 0)
);

create table payments (
  id uuid primary key default gen_random_uuid(),
  pi_payment_id text not null unique,
  user_id uuid not null references users(id),
  quote_id uuid not null references quotes(id),
  amount_pi numeric(20,7) not null,
  txid text,
  network text,
  status payment_status not null default 'created',
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index on payments(quote_id);
-- Un seul paiement actif/complété par devis : évite les doubles paiements
create unique index payments_one_live_per_quote on payments(quote_id)
  where status in ('created', 'approved', 'completed');

create table invoices (
  id uuid primary key default gen_random_uuid(),
  number text not null unique default ('FAC-' || to_char(now(), 'YYMMDD') || '-' || lpad((floor(random()*100000))::int::text, 5, '0')),
  quote_id uuid not null unique references quotes(id),
  payment_id uuid not null unique references payments(id),
  customer_id uuid not null references customers(id),
  total_pi numeric(20,7) not null,
  issued_at timestamptz not null default now()
);

-- ───────── Rendez-vous et interventions ─────────
create table appointments (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references service_requests(id),
  technician_id uuid references technicians(id),
  starts_at timestamptz not null,
  ends_at timestamptz,
  place text,
  status appointment_status not null default 'requested',
  created_at timestamptz not null default now()
);

create table interventions (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique references service_requests(id),
  technician_id uuid references technicians(id),
  status text not null default 'scheduled' check (status in ('scheduled','in_progress','done','closed')),
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now()
);

create table intervention_reports (
  id uuid primary key default gen_random_uuid(),
  intervention_id uuid not null references interventions(id) on delete cascade,
  author_id uuid not null references users(id),
  body text not null,
  photo_paths text[] not null default '{}',
  created_at timestamptz not null default now()
);

-- ───────── Divers ─────────
create table reviews (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique references service_requests(id),
  customer_id uuid not null references customers(id),
  rating int not null check (rating between 1 and 5),
  comment text,
  created_at timestamptz not null default now()
);

create table notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  title text not null,
  body text,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);
create index on notifications(user_id, is_read);

create table support_tickets (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references customers(id),
  request_id uuid references service_requests(id),
  subject text not null,
  message text not null,
  status ticket_status not null default 'open',
  created_at timestamptz not null default now()
);

create table audit_logs (
  id bigserial primary key,
  user_id uuid references users(id),
  action text not null,
  entity text,
  entity_id text,
  details jsonb,
  created_at timestamptz not null default now()
);

-- ───────── Sécurité : RLS activé, accès via backend (clé service) uniquement ─────────
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- ───────── Données de départ (catalogue modifiable depuis l'admin) ─────────
insert into service_categories (slug, name, icon, position) values
  ('programmation', 'Programmation automobile', 'key', 1),
  ('serrurerie', 'Serrurerie automobile', 'lock', 2),
  ('diagnostic', 'Diagnostic électronique', 'activity', 3),
  ('assistance', 'Assistance automobile', 'truck', 4),
  ('produits', 'Produits et accessoires', 'shopping-bag', 5);

insert into services (category_id, slug, title, description, conditions, indicative_price_pi, requires_ownership_check)
select c.id, s.slug, s.title, s.description, s.conditions, s.price, s.own
from (values
  ('programmation','programmation-cles','Programmation de clés','Codage et appairage de clés électroniques.','Preuve de propriété du véhicule demandée.',50,true),
  ('serrurerie','reproduction-cles','Reproduction de clés','Fabrication de clés de remplacement.','Preuve de propriété du véhicule demandée.',40,true),
  ('serrurerie','ouverture-vehicule','Ouverture de véhicule','Assistance en cas de clés oubliées ou perdues.','Vérification du droit d''accès avant toute intervention.',30,true),
  ('diagnostic','diagnostic-electronique','Diagnostic électronique','Lecture des codes défauts et analyse des systèmes.',null,60,false),
  ('programmation','antidemarrage','Système antidémarrage','Diagnostic et réparation.','Intervention dans un cadre autorisé uniquement.',70,true)
) as s(cat, slug, title, description, conditions, price, own)
join service_categories c on c.slug = s.cat;
