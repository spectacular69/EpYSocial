alter table profiles add column if not exists role text not null default 'member';
alter table profiles add column if not exists badge text not null default 'none';

create table if not exists verification_requests (
  id text primary key,
  user_id text not null references profiles (user_id) on delete cascade,
  kind text not null,
  legal_name text not null,
  website text not null default '',
  explanation text not null default '',
  status text not null default 'pending',
  decision_note text not null default '',
  decided_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists verification_user_idx on verification_requests (user_id, created_at desc);
create index if not exists verification_status_idx on verification_requests (status);

create table if not exists admin_log (
  id text primary key,
  actor_id text not null references profiles (user_id) on delete cascade,
  action text not null,
  target_id text not null default '',
  note text not null default '',
  created_at timestamptz not null default now()
);
