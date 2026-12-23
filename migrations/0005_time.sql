create table if not exists time_prefs (
  user_id text primary key references profiles (user_id) on delete cascade,
  limit_min integer not null default 0,
  break_every_min integer not null default 0,
  break_for_min integer not null default 10,
  sleep_on boolean not null default false,
  sleep_start text not null default '22:00',
  sleep_end text not null default '07:00',
  updated_at timestamptz not null default now()
);

create table if not exists time_days (
  user_id text not null references profiles (user_id) on delete cascade,
  day date not null,
  feed_sec integer not null default 0,
  reels_sec integer not null default 0,
  messages_sec integer not null default 0,
  explore_sec integer not null default 0,
  communities_sec integer not null default 0,
  other_sec integer not null default 0,
  primary key (user_id, day)
);
