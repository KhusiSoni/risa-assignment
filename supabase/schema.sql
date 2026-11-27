-- CampusFest Growth Center — schema
-- Run this in the Supabase SQL editor (or via `psql`) BEFORE seed.sql.
-- Challenge A (Attendee Growth). Historical data is from the fictional
-- CampusFest 2025 dataset; Mumbai / 2026 are strategic assumptions.

create extension if not exists vector;

-- ---------- operational tables (live, editable) ----------
create table if not exists campaigns (
  id            text primary key,
  name          text not null,
  channel       text not null,
  owner         text not null default 'Unassigned',
  status        text not null default 'planned' check (status in ('active','paused','planned')),
  budget_inr    integer not null default 0,
  spend_inr     integer not null default 0,
  registrations integer not null default 0,
  attendees     integer not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table if not exists tasks (
  id         text primary key,
  title      text not null,
  owner      text not null default 'Unassigned',
  due_date   date,
  priority   text not null default 'med' check (priority in ('high','med','low')),
  status     text not null default 'todo' check (status in ('todo','doing','done')),
  source     text not null default 'manual',        -- 'manual' | 'analyst'
  created_at timestamptz not null default now()
);

-- ---------- reference facts (historical, read-mostly) ----------
create table if not exists targets (
  scenario       text primary key,                   -- 'historical' | 'base' | 'stretch'
  attendees      integer not null,
  budget_inr     integer not null,
  blended_cac    integer not null,
  note           text
);

create table if not exists funnel_stages (
  stage_order int primary key,
  stage       text not null,
  value       bigint not null
);

create table if not exists reg_status (
  status text primary key,
  count  integer not null
);

create table if not exists daily_metrics (
  day           date primary key,
  impressions   integer not null default 0,
  spend_inr     integer not null default 0,
  reg_starts    integer not null default 0,
  registrations integer not null default 0,
  checkins      integer not null default 0
);

-- ---------- RAG knowledge base ----------
create table if not exists documents (
  id         bigserial primary key,
  content    text not null,
  metadata   jsonb not null default '{}'::jsonb,
  embedding  vector(768)                            -- Gemini text-embedding-004
);

create index if not exists documents_embedding_idx
  on documents using ivfflat (embedding vector_cosine_ops) with (lists = 100);

-- ---------- RPC: semantic retrieval for the RAG tool ----------
create or replace function match_documents (
  query_embedding vector(768),
  match_count     int default 5,
  filter          jsonb default '{}'::jsonb
)
returns table (id bigint, content text, metadata jsonb, similarity float)
language plpgsql
as $$
begin
  return query
  select d.id, d.content, d.metadata,
         1 - (d.embedding <=> query_embedding) as similarity
  from documents d
  where d.metadata @> filter
  order by d.embedding <=> query_embedding
  limit match_count;
end;
$$;

-- ---------- RPC: read-only SQL tool for the analyst ----------
-- Guards against anything but a single SELECT. Returns rows as JSON.
-- Intended for the trusted server (service role) only; the analyst's
-- generated SQL is validated here as defence in depth.
create or replace function run_read_query (q text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  result jsonb;
  cleaned text := btrim(regexp_replace(q, ';+\s*$', ''));
begin
  if cleaned !~* '^\s*select\s' then
    raise exception 'Only single SELECT statements are allowed';
  end if;
  if cleaned ~* '(;|insert\s|update\s|delete\s|drop\s|alter\s|create\s|grant\s|revoke\s|truncate\s|copy\s)' then
    raise exception 'Query contains a forbidden keyword or multiple statements';
  end if;
  execute 'select coalesce(jsonb_agg(t), ''[]''::jsonb) from (' || cleaned || ' limit 500) t' into result;
  return result;
end;
$$;
