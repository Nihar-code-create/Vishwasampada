-- Donations: the tables and the payment_orders category added for the
-- Donate page. Carved out of aws/schema.sql (which stays the full
-- picture) so this can be applied to a live database on its own.
-- Every statement is idempotent, so re-running it is harmless.

create table if not exists donations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  donor_name text not null,
  phone text not null,
  amount numeric(10, 2) not null check (amount > 0),
  razorpay_order_id text not null unique,
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed')),
  created_at timestamptz not null default now()
);

create index if not exists idx_donations_paid on donations(status, created_at desc);

do $$
begin
  alter table payment_orders drop constraint if exists payment_orders_category_check;
  alter table payment_orders add constraint payment_orders_category_check
    check (category in ('book_purchase', 'book_download', 'video_purchase',
                        'career_credits', 'bundle_purchase', 'bundle_download',
                        'donation'));
end $$;

create table if not exists donation_settings (
  id boolean primary key default true check (id),
  total_override numeric(12, 2) check (total_override is null or total_override >= 0),
  donors_public boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references users(id) on delete set null
);

insert into donation_settings (id) values (true) on conflict (id) do nothing;
