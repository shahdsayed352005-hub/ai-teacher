-- AI Teacher: جداول المزامنة (انسخ كل الملف والصقه في Supabase ← SQL Editor ← Run)
-- كل مستخدم يرى ويعدّل بياناته فقط (Row Level Security).

-- 1) المحادثات المحفوظة
create table if not exists public.saved_chats (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text,
  messages jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.saved_chats enable row level security;
drop policy if exists "chats_select_own" on public.saved_chats;
drop policy if exists "chats_insert_own" on public.saved_chats;
drop policy if exists "chats_update_own" on public.saved_chats;
drop policy if exists "chats_delete_own" on public.saved_chats;
create policy "chats_select_own" on public.saved_chats for select using (auth.uid() = user_id);
create policy "chats_insert_own" on public.saved_chats for insert with check (auth.uid() = user_id);
create policy "chats_update_own" on public.saved_chats for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "chats_delete_own" on public.saved_chats for delete using (auth.uid() = user_id);

-- 2) بقية البيانات: الدفاتر، دروس التعلّم، المساعدون المخصّصون، تقدّم المختبر، الإعدادات
create table if not exists public.user_data (
  user_id uuid not null references auth.users(id) on delete cascade,
  key text not null,
  value text not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);
alter table public.user_data enable row level security;
drop policy if exists "data_select_own" on public.user_data;
drop policy if exists "data_insert_own" on public.user_data;
drop policy if exists "data_update_own" on public.user_data;
drop policy if exists "data_delete_own" on public.user_data;
create policy "data_select_own" on public.user_data for select using (auth.uid() = user_id);
create policy "data_insert_own" on public.user_data for insert with check (auth.uid() = user_id);
create policy "data_update_own" on public.user_data for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "data_delete_own" on public.user_data for delete using (auth.uid() = user_id);

-- 3) صلاحيات الجداول للدور المسجّل (مع بقاء حماية RLS فعّالة)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.saved_chats to authenticated;
grant select, insert, update, delete on table public.user_data to authenticated;

-- 4) تفعيل المزامنة اللحظية (Realtime) بين الأجهزة
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'saved_chats'
  ) then
    alter publication supabase_realtime add table public.saved_chats;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'user_data'
  ) then
    alter publication supabase_realtime add table public.user_data;
  end if;
end $$;

notify pgrst, 'reload schema';
