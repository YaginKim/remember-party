-- =========================================================
-- 이멤버 리멤버 — Supabase 설정
-- Supabase 대시보드 → SQL Editor → New query 에 이 파일 전체를 붙여 넣고 Run 을 누르세요.
-- 한 번만 실행하면 됩니다.
-- =========================================================

-- 1. 회원 (이름 + 승인 상태) ----------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null unique check (char_length(name) between 1 and 20),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

create or replace function public.is_approved() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and status = 'approved');
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and status = 'approved' and is_admin);
$$;

drop policy if exists "profiles read" on public.profiles;
create policy "profiles read" on public.profiles
  for select using (id = auth.uid() or public.is_admin());
drop policy if exists "profiles admin update" on public.profiles;
create policy "profiles admin update" on public.profiles
  for update using (public.is_admin()) with check (public.is_admin());

-- 가입하면 '승인 대기' 회원이 자동으로 만들어집니다.
-- 단, 관리자가 아직 없을 때 '관리자'라는 이름으로 가입하면 바로 관리자가 됩니다.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  n text := btrim(coalesce(new.raw_user_meta_data ->> 'name', ''));
begin
  if n = '' then
    raise exception 'name required';
  end if;
  if n = '관리자' and not exists (select 1 from public.profiles where is_admin) then
    insert into public.profiles (id, name, status, is_admin) values (new.id, n, 'approved', true);
  else
    insert into public.profiles (id, name) values (new.id, n);
  end if;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 글쓴이 이름을 회원 정보에서 자동으로 채움
create or replace function public.set_author() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.user_id := auth.uid();
  end if;
  new.name := coalesce((select name from public.profiles where id = new.user_id), '');
  return new;
end $$;

-- 2. 사이트 내용 (누가·어디서·언제·무엇을·왜·어떻게) -------------
create table if not exists public.content (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.content enable row level security;

drop policy if exists "content read" on public.content;
create policy "content read" on public.content for select using (true);
drop policy if exists "content admin insert" on public.content;
create policy "content admin insert" on public.content for insert with check (public.is_admin());
drop policy if exists "content admin update" on public.content;
create policy "content admin update" on public.content for update using (public.is_admin()) with check (public.is_admin());

-- 3. 한마디 (댓글) -------------------------------------------
create table if not exists public.notes (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  name text not null default '',
  body text not null check (char_length(body) between 1 and 300),
  edited boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.notes enable row level security;

drop trigger if exists notes_author on public.notes;
create trigger notes_author before insert or update on public.notes
  for each row execute function public.set_author();

drop policy if exists "notes read" on public.notes;
create policy "notes read" on public.notes for select using (true);
drop policy if exists "notes member insert" on public.notes;
create policy "notes member insert" on public.notes for insert with check (public.is_approved());
drop policy if exists "notes admin update" on public.notes;
create policy "notes admin update" on public.notes for update using (public.is_admin()) with check (public.is_admin());
drop policy if exists "notes delete" on public.notes;
create policy "notes delete" on public.notes for delete using (user_id = auth.uid() or public.is_admin());

-- 4. 갤러리 (사진·동영상 목록) --------------------------------
create table if not exists public.media (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  name text not null default '',
  year int not null check (year between 2025 and 2100),
  path text not null unique,
  kind text not null check (kind in ('image', 'video')),
  file_name text not null default '',
  created_at timestamptz not null default now()
);
alter table public.media enable row level security;

drop trigger if exists media_author on public.media;
create trigger media_author before insert on public.media
  for each row execute function public.set_author();

drop policy if exists "media member read" on public.media;
create policy "media member read" on public.media for select using (public.is_approved());
drop policy if exists "media member insert" on public.media;
create policy "media member insert" on public.media
  for insert with check (public.is_approved() and split_part(path, '/', 2) = auth.uid()::text);
drop policy if exists "media delete" on public.media;
create policy "media delete" on public.media for delete using (user_id = auth.uid() or public.is_admin());

-- 5. 사이트가 표에 접근할 수 있게 허용 (실제로 누가 무엇을 하는지는 위의 규칙이 정함)
grant usage on schema public to anon, authenticated;
grant execute on function public.is_approved(), public.is_admin() to anon, authenticated;
grant select on public.content, public.notes to anon, authenticated;
grant insert, update on public.content to authenticated;
grant insert, update, delete on public.notes to authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, delete on public.media to authenticated;

-- 6. 파일 보관함 (비공개: 승인된 사람과 관리자만 보고 내려받음) --------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gallery', 'gallery', false, 52428800, array['image/*', 'video/*'])
on conflict (id) do nothing;

drop policy if exists "gallery member read" on storage.objects;
create policy "gallery member read" on storage.objects
  for select using (bucket_id = 'gallery' and public.is_approved());
drop policy if exists "gallery member upload" on storage.objects;
create policy "gallery member upload" on storage.objects
  for insert with check (bucket_id = 'gallery' and public.is_approved() and (storage.foldername(name))[2] = auth.uid()::text);
drop policy if exists "gallery delete" on storage.objects;
create policy "gallery delete" on storage.objects
  for delete using (bucket_id = 'gallery' and ((storage.foldername(name))[2] = auth.uid()::text or public.is_admin()));
