// Postgres connection and schema. Accounts are optional: without DATABASE_URL
// the app still runs, it just keeps everything on the phone.
import pg from 'pg';

export const enabled = !!process.env.DATABASE_URL;

export const pool = enabled ? new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max: Number(process.env.PG_POOL_MAX) || 5,
  // Railway's private network needs no TLS; its public proxy URL does.
  ssl: process.env.PGSSL === '1' ? { rejectUnauthorized: false } : undefined,
  // Without limits, a stuck database leaves every request waiting for ever.
  connectionTimeoutMillis: 5000,
  query_timeout: 10000,
}) : null;
// An idle connection dropping (database restart, network blip) is reported here. With no listener Node
// treats it as a fatal error and the whole server goes down; the pool reconnects by itself on the next query.
if (pool) pool.on('error', e => console.error('Database connection lost:', e.message));

// False until the tables are in place, so accounts wait for the database but scanning doesn't.
export let ready = false;

export const q = (text, params) => pool.query(text, params);

const SCHEMA = `
create table if not exists users (
  id            bigserial primary key,
  email         text not null unique,
  created_at    timestamptz not null default now(),
  last_login_at timestamptz
);

create table if not exists login_tokens (
  token_hash text primary key,
  email      text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at    timestamptz,
  ip         text
);
create index if not exists login_tokens_email_created on login_tokens (email, created_at);
-- 6-digit codes (added Dec 2026): hash of email + code, and wrong guesses so far.
alter table login_tokens add column if not exists code_hash text;
alter table login_tokens add column if not exists attempts integer not null default 0;

create table if not exists sessions (
  id_hash      text primary key,
  user_id      bigint not null references users(id) on delete cascade,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null,
  last_seen_at timestamptz not null default now(),
  user_agent   text
);
create index if not exists sessions_user on sessions (user_id);
-- Backup key the phone keeps in its own storage, for browsers that drop cookies on close (added Dec 2026).
alter table sessions add column if not exists device_hash text;
create index if not exists sessions_device on sessions (device_hash);

create table if not exists block_lists (
  user_id    bigint primary key references users(id) on delete cascade,
  items      jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists saved_products (
  user_id    bigint not null references users(id) on delete cascade,
  code       text not null,
  data       jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, code)
);

-- Products people added for barcodes Open Food Facts doesn't have. Shared with every user.
create table if not exists shared_products (
  code       text primary key,
  name       text not null default '',
  brand      text not null default '',
  text       text not null,
  created_by bigint references users(id) on delete set null,
  updated_by bigint references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  edits      integer not null default 1
);
-- true when the text was read from a photo by the app (so it may be incomplete).
alter table shared_products add column if not exists from_photo boolean not null default false;
`;

export async function migrate() {
  if (!enabled) return;
  await q(SCHEMA);
  ready = true;
}

export async function cleanup() {
  if (!enabled) return;
  await q(`delete from login_tokens where expires_at < now() - interval '1 day'`);
  await q(`delete from sessions where expires_at < now()`);
}
