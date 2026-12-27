-- =========================================================
-- 갤러리에 2027년(과 그 뒤의 연도)을 올릴 수 있게 하기
-- Supabase 대시보드 → SQL Editor → New query 에 붙여 넣고 Run 을 누르세요.
-- 이미 올린 사진과 글은 바뀌지 않고, 여러 번 실행해도 괜찮습니다.
-- =========================================================
begin;
alter table public.media drop constraint if exists media_year_check;
alter table public.media add constraint media_year_check check (year between 2025 and 2100);
commit;
