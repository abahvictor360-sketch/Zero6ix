-- Run once in the leadloop Supabase project: SQL Editor > New query > paste > Run.
-- Safe to run again. Sets up the checkout items and the checkout admin tables.
-- Items sold on webpurchase.app/checkout (edit them at /checkout-admin). Prices in Naira.
create table if not exists public.payfx_products (
  id text primary key check (id ~ '^[a-z0-9-]{2,60}$'),
  name text not null,
  subtitle text,
  period text not null,
  purpose text not null,
  amount_ngn numeric(14, 2) not null check (amount_ngn > 0),
  logo text not null default 'other' check (logo ~ '^[a-z0-9-]{2,40}$'),
  is_test boolean not null default false,
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists payfx_products_sort_idx on public.payfx_products (sort_order);

alter table public.payfx_products enable row level security;
-- Active products are public (they are listed on the page); only the owner can change them.
drop policy if exists payfx_products_public_read on public.payfx_products;
create policy payfx_products_public_read on public.payfx_products
  for select to anon, authenticated using (active);
revoke insert, update, delete on public.payfx_products from anon, authenticated;

insert into public.payfx_products (id, name, subtitle, period, purpose, amount_ngn, logo, is_test, sort_order) values
  ('anthropic-api-claude', 'Anthropic API key', null, '12 months', 'API key for Ask Xtend, Staff Assistant and X Metrics.', 682500, 'anthropic', false, 10),
  ('google-maps-api', 'Google Maps API', null, '12 months', 'Location service that confirms which shop staff clock in from and looks up stores during bulk uploads.', 641550, 'googlemaps', false, 20),
  ('apple-developer', 'Apple Developer account', null, '12 months', 'Yearly membership that lets Xtend be listed on the App Store for iPhone users.', 155000, 'apple', false, 30),
  ('supabase-addon', 'Supabase add-on', null, '12 months', 'Extra database capacity for X Metrics records: supply, stock, sales, expiry dates and photos.', 163800, 'supabase', false, 60),
  ('vps-upgrade', 'VPS upgrade', 'Hostinger', '24 months', 'More memory and disk space on the server to handle X Metrics reports and data exports.', 163800, 'hostinger', false, 70),
  ('daily-backup', 'Hostinger', 'Daily backup', '12 months', 'Automatic daily backups of the server and all company data with Hostinger, for quick recovery if anything goes wrong.', 123800, 'hostinger', false, 80),
  ('monitoring', 'Sentry', 'Error and uptime monitoring', '6 months', '24/7 error tracking and uptime checks on every app with Sentry, with instant alerts to the admin when something fails or goes down.', 110150, 'sentry', false, 90)
-- Seed only: never overwrite edits made in the admin.
on conflict (id) do nothing;

-- Test items are not offered.
delete from public.payfx_products where is_test;

-- ---------------------------------------------------------------------------
-- Checkout admin (/checkout-admin). Server-only tables: RLS on, no public
-- policies, so only the service-role key used by the website can read/write.
-- ---------------------------------------------------------------------------

-- Settings edited in the admin (e.g. usd_rate).
create table if not exists public.payfx_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by text
);
alter table public.payfx_settings enable row level security;
revoke all on public.payfx_settings from anon, authenticated;

-- Who did what in the admin.
create table if not exists public.payfx_admin_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  admin_email text not null,
  action text not null,
  target text,
  details jsonb not null default '{}'::jsonb
);
create index if not exists payfx_admin_log_at_idx on public.payfx_admin_log (at desc);
alter table public.payfx_admin_log enable row level security;
revoke all on public.payfx_admin_log from anon, authenticated;

-- Contact form messages from webpurchase.app/contact.
create table if not exists public.payfx_contact_messages (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null,
  email text not null,
  phone text,
  country text,
  enquiry text,
  subject text not null,
  message text not null,
  status text not null default 'new' check (status in ('new', 'read', 'replied', 'archived')),
  notes text
);
create index if not exists payfx_contact_messages_created_idx on public.payfx_contact_messages (created_at desc);
alter table public.payfx_contact_messages enable row level security;
revoke all on public.payfx_contact_messages from anon, authenticated;

-- Private bucket for bank-transfer receipts (the website also creates it automatically on first upload).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payfx-receipts', 'payfx-receipts', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;
