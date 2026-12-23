create table if not exists comment_likes (
  user_id text not null references profiles (user_id) on delete cascade,
  comment_id text not null references comments (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, comment_id)
);
