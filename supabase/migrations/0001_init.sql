-- FITFLOW schema. Every table is private to its owner through Row Level Security.
-- Column names match src/lib/types.ts so rows move between the app and the database unchanged.

create extension if not exists pgcrypto;

-- ───────────── Profile

create table public.users_profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  age int check (age between 10 and 120),
  height_cm numeric(5,1) check (height_cm between 80 and 260),
  current_weight_kg numeric(5,1) check (current_weight_kg between 20 and 400),
  target_weight_kg numeric(5,1) check (target_weight_kg between 20 and 400),
  goal text check (goal in ('fat_loss','muscle_gain','recomp','strength','endurance')),
  activity_level text check (activity_level in ('sedentary','light','moderate','active','very_active')),
  experience text check (experience in ('beginner','intermediate','advanced')),
  diet_prefs text[] not null default '{}',
  equipment text[] not null default '{}',
  limitations text[] not null default '{}',
  units text not null default 'metric' check (units in ('metric','imperial')),
  timezone text not null default 'Asia/Jerusalem',
  calorie_target int check (calorie_target between 0 and 10000),
  protein_target_g int,
  carbs_target_g int,
  fat_target_g int,
  water_goal_ml int not null default 2500,
  habit_targets jsonb not null default '{}',
  reminder_prefs jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ───────────── Nutrition

create table public.nutrition_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  is_active boolean not null default false,
  source text not null default 'manual' check (source in ('manual','text','pdf','image','ai')),
  source_text text,
  created_at timestamptz not null default now()
);

create table public.meals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  plan_id uuid not null references public.nutrition_plans (id) on delete cascade,
  name text not null,
  time text not null check (time ~ '^\d{2}:\d{2}$'),
  days int[] not null default '{}',
  sort int not null default 0,
  notes text
);

create table public.food_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  meal_id uuid not null references public.meals (id) on delete cascade,
  name text not null,
  quantity numeric not null,
  unit text not null,
  grams numeric,
  calories numeric not null default 0,
  protein_g numeric not null default 0,
  carbs_g numeric not null default 0,
  fat_g numeric not null default 0,
  source text not null default 'user' check (source in ('user','label','usda','openfoodfacts','ai_estimate','missing')),
  sort int not null default 0
);

-- Personal food catalog, values per 100 g.
create table public.food_catalog (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  brand text,
  barcode text,
  kcal_100g numeric not null,
  protein_100g numeric not null,
  carbs_100g numeric not null,
  fat_100g numeric not null,
  unit_grams numeric,
  source text not null check (source in ('user','label','usda','openfoodfacts','ai_estimate','missing')),
  source_ref text
);

-- What was actually eaten. Kept apart from the plan on purpose.
create table public.nutrition_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date date not null,
  meal_id uuid references public.meals (id) on delete set null,
  status text not null check (status in ('eaten','skipped','snoozed')),
  snoozed_until timestamptz,
  items jsonb not null default '[]',
  notes text,
  logged_at timestamptz not null default now()
);

-- ───────────── Training

-- Custom exercises only; the built-in library ships with the app (text ids like 'bench_press').
create table public.exercises (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name_he text not null,
  name_en text not null default '',
  category text not null,
  "primary" text[] not null default '{}',
  secondary text[] not null default '{}',
  equipment text[] not null default '{}',
  difficulty text not null default 'intermediate',
  movement text not null default 'isolation',
  instructions text[] not null default '{}',
  breathing text not null default '',
  mistakes text[] not null default '{}',
  tips text[] not null default '{}',
  range_of_motion text not null default '',
  safety text[] not null default '{}',
  stresses text[] not null default '{}',
  rig text
);

create table public.exercise_media (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  exercise_id text not null,
  kind text not null check (kind in ('svg_rig','image','video','lottie')),
  ref text not null,
  verified boolean not null default false,
  notes text
);

create table public.workout_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  is_active boolean not null default false,
  is_template boolean not null default false,
  source_text text,
  created_at timestamptz not null default now()
);

create table public.workout_days (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  plan_id uuid not null references public.workout_plans (id) on delete cascade,
  weekday int check (weekday between 0 and 6),
  name text not null,
  muscle_groups text[] not null default '{}',
  est_minutes int not null default 0,
  time text check (time is null or time ~ '^\d{2}:\d{2}$'),
  is_rest boolean not null default false,
  sort int not null default 0
);

create table public.workout_day_exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  workout_day_id uuid not null references public.workout_days (id) on delete cascade,
  exercise_id text not null,
  sets int not null check (sets between 1 and 50),
  reps text not null,
  weight_kg numeric,
  rest_sec int not null default 90,
  sort int not null default 0,
  notes text
);

create table public.workout_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  workout_day_id uuid references public.workout_days (id) on delete set null,
  name text not null,
  date date not null,
  started_at timestamptz not null,
  ended_at timestamptz,
  status text not null check (status in ('in_progress','completed','abandoned')),
  notes text
);

create table public.workout_sets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  session_id uuid not null references public.workout_sessions (id) on delete cascade,
  exercise_id text not null,
  set_index int not null,
  reps int not null check (reps >= 0),
  weight_kg numeric not null default 0 check (weight_kg >= 0),
  completed_at timestamptz not null default now(),
  is_pr boolean not null default false
);

create table public.personal_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  exercise_id text not null,
  kind text not null check (kind in ('weight','e1rm','reps_at_weight','volume')),
  value numeric not null,
  weight_kg numeric not null,
  reps int not null,
  date date not null,
  set_id uuid references public.workout_sets (id) on delete cascade
);

-- ───────────── Body, habits, reminders

create table public.body_measurements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date date not null,
  weight_kg numeric(5,1),
  body_fat_pct numeric(4,1),
  waist_cm numeric(5,1),
  chest_cm numeric(5,1),
  arm_cm numeric(5,1),
  thigh_cm numeric(5,1),
  notes text,
  unique (user_id, date)
);

create table public.progress_photos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date date not null,
  storage_path text not null,
  pose text not null check (pose in ('front','side','back')),
  notes text
);

create table public.water_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date date not null,
  amount_ml int not null check (amount_ml > 0 and amount_ml <= 5000),
  logged_at timestamptz not null default now()
);

create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  type text not null check (type in ('meal','workout','water','rest','weigh_in','photo')),
  title text not null,
  time text not null check (time ~ '^\d{2}:\d{2}$'),
  days int[] not null default '{}',
  enabled boolean not null default true
);

create table public.daily_habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date date not null,
  habit text not null,
  value numeric not null,
  source text not null default 'manual' check (source in ('manual','apple_health')),
  unique (user_id, date, habit)
);

create table public.schedule_overrides (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date date not null,
  item_key text not null,
  new_time text not null check (new_time ~ '^\d{2}:\d{2}$'),
  unique (user_id, date, item_key)
);

-- ───────────── Indexes for the per-user loads and date lookups

create index on public.nutrition_plans (user_id);
create index on public.meals (user_id);
create index on public.meals (plan_id);
create index on public.food_items (user_id);
create index on public.food_items (meal_id);
create index on public.food_catalog (user_id);
create index on public.nutrition_logs (user_id, date);
create index on public.nutrition_logs (meal_id);
create index on public.exercises (user_id);
create index on public.exercise_media (user_id);
create index on public.workout_plans (user_id);
create index on public.workout_days (user_id);
create index on public.workout_days (plan_id);
create index on public.workout_day_exercises (user_id);
create index on public.workout_day_exercises (workout_day_id);
create index on public.workout_sessions (user_id, date);
create index on public.workout_sessions (workout_day_id);
create index on public.workout_sets (user_id);
create index on public.workout_sets (session_id);
create index on public.personal_records (user_id);
create index on public.personal_records (set_id);
create index on public.progress_photos (user_id, date);
create index on public.water_logs (user_id, date);
create index on public.reminders (user_id);

-- ───────────── Row Level Security: each user sees and changes only their own rows

alter table public.users_profiles enable row level security;
create policy "own profile" on public.users_profiles
  for all using (id = (select auth.uid())) with check (id = (select auth.uid()));

do $$
declare t text;
begin
  foreach t in array array[
    'nutrition_plans','meals','food_items','food_catalog','nutrition_logs','exercises','exercise_media',
    'workout_plans','workout_days','workout_day_exercises','workout_sessions','workout_sets','personal_records',
    'body_measurements','progress_photos','water_logs','reminders','daily_habits','schedule_overrides'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "own rows" on public.%I for all using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
      t
    );
  end loop;
end $$;

-- ───────────── Private storage for progress photos: <user id>/<file>

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('progress-photos', 'progress-photos', false, 10485760, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create policy "read own photos" on storage.objects for select
  using (bucket_id = 'progress-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "upload own photos" on storage.objects for insert
  with check (bucket_id = 'progress-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "delete own photos" on storage.objects for delete
  using (bucket_id = 'progress-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
