create table if not exists blocks (
  blocker_id text not null references profiles (user_id) on delete cascade,
  blocked_id text not null references profiles (user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create index if not exists blocks_blocked_idx on blocks (blocked_id);
