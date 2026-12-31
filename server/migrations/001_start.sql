create type role as enum ('ADMIN', 'STAFF', 'VIEWER');
create type order_status as enum ('NEW', 'CONFIRMED', 'PROCESSING', 'READY', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'RETURNED');
create type movement_kind as enum ('RECEIVED', 'RESERVED', 'RELEASED', 'SOLD', 'RETURNED', 'ADJUSTED');

create table workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 80),
  -- Reserves the stock as soon as an order comes in, without a person.
  auto_confirm boolean not null default true,
  -- For how many days a purchase should last.
  cover_days integer not null default 30 check (cover_days between 1 and 365),
  next_order integer not null default 1001, next_purchase integer not null default 101,
  is_demo boolean not null default false, is_waiting boolean not null default false,
  expires_at timestamptz, created_at timestamptz not null default now()
);
create table users (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces on delete cascade,
  email text not null, name text not null, password_hash text,
  role role not null default 'STAFF',
  verified_at timestamptz, created_at timestamptz not null default now()
);
create unique index users_email on users (lower(email)); create index users_workspace on users (workspace_id);
create table sessions (token_hash text primary key, user_id uuid not null references users on delete cascade, expires_at timestamptz not null, created_at timestamptz not null default now());
create index sessions_user on sessions (user_id);
create table links (
  token_hash text primary key, kind text not null check (kind in ('RESET', 'VERIFY', 'INVITE')),
  user_id uuid references users on delete cascade, workspace_id uuid references workspaces on delete cascade,
  email text, role role, expires_at timestamptz not null, used_at timestamptz, created_at timestamptz not null default now()
);
create index links_user on links (user_id); create index links_workspace on links (workspace_id);
create table api_keys (
  id uuid primary key default gen_random_uuid(), workspace_id uuid not null references workspaces on delete cascade, user_id uuid not null references users on delete cascade,
  name text not null, key_hash text not null unique, start text not null, last_used_at timestamptz, created_at timestamptz not null default now()
);
create index api_keys_workspace on api_keys (workspace_id); create index api_keys_user on api_keys (user_id);

create table suppliers (
  id uuid primary key default gen_random_uuid(), workspace_id uuid not null references workspaces on delete cascade,
  name text not null, email text, phone text, lead_days integer not null default 7 check (lead_days between 0 and 365), note text,
  created_at timestamptz not null default now(), unique (workspace_id, name)
);
create table products (
  id uuid primary key default gen_random_uuid(), workspace_id uuid not null references workspaces on delete cascade,
  sku text not null, barcode text, name text not null, category text, description text, place text,
  minimum integer not null default 0 check (minimum >= 0),
  purchase_price numeric(12, 2) not null default 0 check (purchase_price >= 0), sale_price numeric(12, 2) not null default 0 check (sale_price >= 0),
  supplier_id uuid references suppliers on delete set null,
  -- Both are sums of the movements. Only the trigger below may change them, and the checks make overselling impossible.
  on_hand integer not null default 0, reserved integer not null default 0,
  archived_at timestamptz, created_at timestamptz not null default now(),
  constraint stock_exists check (on_hand >= 0), constraint reserved_exists check (reserved >= 0 and reserved <= on_hand),
  unique (workspace_id, sku)
);
create unique index products_barcode on products (workspace_id, barcode); create index products_supplier on products (supplier_id);
create table customers (
  id uuid primary key default gen_random_uuid(), workspace_id uuid not null references workspaces on delete cascade,
  name text not null, email text, phone text, street text, city text, country text, note text, created_at timestamptz not null default now()
);
create unique index customers_email on customers (workspace_id, lower(email)); create index customers_name on customers (workspace_id, name);

create table orders (
  id uuid primary key default gen_random_uuid(), workspace_id uuid not null references workspaces on delete cascade,
  number integer not null, customer_id uuid not null references customers deferrable initially deferred,
  status order_status not null default 'NEW', payment text not null default 'UNPAID' check (payment in ('UNPAID', 'PAID', 'REFUNDED')),
  origin text not null default 'PERSON' check (origin in ('PERSON', 'FILE', 'API')),
  -- The number in the other program. The same order can be sent twice, but exists once.
  external_id text,
  ship_to text, note text, tracking text, total numeric(12, 2) not null, cancel_reason text,
  created_at timestamptz not null default now(), changed_at timestamptz not null default now(), shipped_at timestamptz, version integer not null default 1,
  unique (workspace_id, number), unique (workspace_id, external_id)
);
create index orders_list on orders (workspace_id, created_at desc); create index orders_status on orders (workspace_id, status); create index orders_customer on orders (customer_id);
create table order_items (
  order_id uuid not null references orders on delete cascade, position integer not null, product_id uuid not null references products deferrable initially deferred,
  sku text not null, name text not null, quantity integer not null check (quantity > 0), price numeric(12, 2) not null check (price >= 0), cost numeric(12, 2) not null default 0,
  returned integer not null default 0 check (returned between 0 and quantity),
  primary key (order_id, position), unique (order_id, product_id)
);
create index order_items_product on order_items (product_id);

create table purchases (
  id uuid primary key default gen_random_uuid(), workspace_id uuid not null references workspaces on delete cascade,
  number integer not null, supplier_id uuid not null references suppliers deferrable initially deferred,
  status text not null default 'ORDERED' check (status in ('ORDERED', 'PARTLY', 'RECEIVED', 'CANCELLED')),
  expected date, note text, created_at timestamptz not null default now(), received_at timestamptz, unique (workspace_id, number)
);
create index purchases_supplier on purchases (supplier_id);
create table purchase_items (
  purchase_id uuid not null references purchases on delete cascade, position integer not null, product_id uuid not null references products deferrable initially deferred,
  quantity integer not null check (quantity > 0), received integer not null default 0 check (received >= 0), price numeric(12, 2) not null check (price >= 0),
  primary key (purchase_id, position), unique (purchase_id, product_id)
);
create index purchase_items_product on purchase_items (product_id);

create table movements (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references workspaces on delete cascade, product_id uuid not null references products on delete cascade,
  kind movement_kind not null, on_hand integer not null default 0, reserved integer not null default 0,
  on_hand_after integer not null, reserved_after integer not null,
  order_id uuid references orders on delete cascade, purchase_id uuid references purchases on delete cascade,
  user_id uuid references users on delete set null, actor text not null, reason text, at timestamptz not null default now(),
  constraint something_moves check (on_hand <> 0 or reserved <> 0),
  constraint kind_fits check (case kind
    when 'RECEIVED' then on_hand > 0 and reserved = 0 when 'RESERVED' then on_hand = 0 and reserved > 0 when 'RELEASED' then on_hand = 0 and reserved < 0
    when 'SOLD' then on_hand < 0 and reserved = on_hand when 'RETURNED' then on_hand > 0 and reserved = 0 when 'ADJUSTED' then reserved = 0 end)
);
create index movements_product on movements (product_id, id desc); create index movements_workspace on movements (workspace_id, id desc);
create index movements_order on movements (order_id); create index movements_purchase on movements (purchase_id);

-- A movement is the only way to change stock. It writes down what was there afterwards.
create function apply_movement() returns trigger language plpgsql as $$
begin
  update products set on_hand = products.on_hand + new.on_hand, reserved = products.reserved + new.reserved
    where id = new.product_id and workspace_id = new.workspace_id returning products.on_hand, products.reserved into new.on_hand_after, new.reserved_after;
  if not found then raise exception 'There is no such product in this workspace'; end if;
  return new;
end $$;
create trigger apply_movement before insert on movements for each row execute function apply_movement();
create function guard_stock() returns trigger language plpgsql as $$ begin raise exception 'Stock changes only through a movement'; end $$;
create trigger guard_stock before update of on_hand, reserved on products for each row when (pg_trigger_depth() = 0 and (old.on_hand <> new.on_hand or old.reserved <> new.reserved)) execute function guard_stock();
create trigger guard_first_stock before insert on products for each row when (new.on_hand <> 0 or new.reserved <> 0) execute function guard_stock();
create function guard_history() returns trigger language plpgsql as $$ begin raise exception 'The history of the stock is never changed'; end $$;
create trigger guard_history before update of product_id, kind, on_hand, reserved, on_hand_after, reserved_after, at on movements for each row execute function guard_history();
create trigger guard_history_delete before delete on movements for each row when (pg_trigger_depth() = 0) execute function guard_history();

create table letters (
  id bigint generated always as identity primary key, workspace_id uuid not null references workspaces on delete cascade, order_id uuid not null references orders on delete cascade,
  recipient text, subject text not null, body text not null, sent_at timestamptz, created_at timestamptz not null default now()
);
create index letters_order on letters (order_id); create index letters_workspace on letters (workspace_id);
create table notices (
  id bigint generated always as identity primary key, workspace_id uuid not null references workspaces on delete cascade,
  kind text not null check (kind in ('LOW', 'OUT', 'WAITING', 'FILLED', 'ORDER', 'LATE')), message text not null,
  product_id uuid references products on delete cascade, order_id uuid references orders on delete cascade,
  read_at timestamptz, at timestamptz not null default now()
);
create index notices_workspace on notices (workspace_id, id desc); create index notices_product on notices (product_id); create index notices_order on notices (order_id);
create table events (
  id bigint generated always as identity primary key, workspace_id uuid not null references workspaces on delete cascade,
  order_id uuid references orders on delete cascade, purchase_id uuid references purchases on delete cascade, product_id uuid references products on delete cascade,
  user_id uuid references users on delete set null, actor text not null, kind text not null, message text not null, at timestamptz not null default now()
);
create index events_workspace on events (workspace_id, id desc); create index events_order on events (order_id); create index events_product on events (product_id); create index events_purchase on events (purchase_id);

-- Only for the comparison on the start page: selling the way many small shops do it, by reading first and writing later.
create table naive_stock (id uuid primary key default gen_random_uuid(), stock integer not null, created_at timestamptz not null default now());
