alter table conversation_members add column if not exists last_seen_at timestamptz;
alter table conversation_members add column if not exists typing_at timestamptz;

alter table messages add column if not exists reply_to text references messages (id) on delete set null;
alter table messages add column if not exists attachment_url text not null default '';
alter table messages add column if not exists attachment_kind text not null default '';
alter table messages add column if not exists attachment_name text not null default '';
alter table messages add column if not exists delivered_at timestamptz;

create table if not exists message_reactions (
  message_id text not null references messages (id) on delete cascade,
  user_id text not null references profiles (user_id) on delete cascade,
  emoji text not null,
  primary key (message_id, user_id, emoji)
);

create table if not exists calls (
  id text primary key,
  conversation_id text not null references conversations (id) on delete cascade,
  caller_id text not null references profiles (user_id) on delete cascade,
  kind text not null,
  status text not null default 'ringing',
  offer text not null default '',
  answer text not null default '',
  created_at timestamptz not null default now(),
  started_at timestamptz,
  ended_at timestamptz
);

create table if not exists call_candidates (
  id text primary key,
  call_id text not null references calls (id) on delete cascade,
  sender_id text not null,
  candidate text not null,
  created_at timestamptz not null default now()
);
