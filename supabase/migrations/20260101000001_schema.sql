-- =============================================================================
-- Agenda digitale condivisa della classe — Schema principale
-- -----------------------------------------------------------------------------
-- Una sola classe: nessuna tabella "classes"/"schools". L'appartenenza alla
-- classe coincide con l'avere un profilo APPROVATO (profiles.status = 'approved').
-- Tutti gli orari sono salvati in UTC (timestamptz) e mostrati in Europe/Rome.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Tipi enumerati
-- ---------------------------------------------------------------------------
create type public.user_role as enum ('student', 'representative', 'admin');
create type public.account_status as enum ('pending', 'approved', 'rejected', 'suspended');
create type public.assignment_kind as enum ('homework', 'test', 'oral');
create type public.event_kind as enum ('event', 'deadline');
create type public.priority_level as enum ('low', 'normal', 'high');
create type public.announcement_priority as enum ('normal', 'important', 'urgent');
create type public.file_category as enum ('notes', 'exercises', 'slides', 'tests', 'other');
create type public.delivery_status as enum ('queued', 'sent', 'failed', 'skipped');

-- ---------------------------------------------------------------------------
-- Profili utente (1:1 con auth.users)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id                uuid primary key references auth.users (id) on delete cascade,
  email             text not null default '',
  full_name         text not null check (char_length(full_name) between 2 and 100),
  role              public.user_role not null default 'student',
  status            public.account_status not null default 'pending',
  email_verified    boolean not null default false,
  status_reason     text check (char_length(status_reason) <= 500),
  status_changed_at timestamptz,
  status_changed_by uuid references public.profiles (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index profiles_status_idx on public.profiles (status);
create index profiles_role_idx on public.profiles (role) where status = 'approved';

-- ---------------------------------------------------------------------------
-- Impostazioni globali (riga singola)
-- ---------------------------------------------------------------------------
create table public.class_settings (
  id                          boolean primary key default true check (id),
  app_name                    text not null default 'Agenda di Classe'
                                check (char_length(btrim(app_name)) between 1 and 60),
  class_name                  text not null default 'La mia classe'
                                check (char_length(btrim(class_name)) between 1 and 60),
  school_name                 text check (char_length(school_name) <= 120),
  school_year                 text check (char_length(school_year) <= 20),
  registrations_open          boolean not null default true,
  email_notifications_enabled boolean not null default false,
  max_upload_mb               integer not null default 20 check (max_upload_mb between 1 and 50),
  updated_at                  timestamptz not null default now(),
  updated_by                  uuid references public.profiles (id) on delete set null
);
insert into public.class_settings (id) values (true);

-- ---------------------------------------------------------------------------
-- Materie (configurabili dai rappresentanti)
-- ---------------------------------------------------------------------------
create table public.subjects (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(btrim(name)) between 1 and 60),
  color      text not null default '#6366f1' check (color ~ '^#[0-9a-fA-F]{6}$'),
  sort_order integer not null default 0,
  archived   boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index subjects_name_unique on public.subjects (lower(btrim(name)));

-- ---------------------------------------------------------------------------
-- Compiti, verifiche, interrogazioni
-- ---------------------------------------------------------------------------
create table public.assignments (
  id          uuid primary key default gen_random_uuid(),
  kind        public.assignment_kind not null default 'homework',
  title       text not null check (char_length(btrim(title)) between 1 and 200),
  description text not null default '' check (char_length(description) <= 10000),
  subject_id  uuid references public.subjects (id) on delete set null,
  assigned_on date not null default ((now() at time zone 'Europe/Rome')::date),
  due_at      timestamptz not null,
  all_day     boolean not null default true,
  priority    public.priority_level not null default 'normal',
  created_by  uuid references public.profiles (id) on delete set null,
  updated_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint assignments_dates_check
    check (assigned_on <= (due_at at time zone 'Europe/Rome')::date)
);
create index assignments_due_idx on public.assignments (due_at);
create index assignments_subject_idx on public.assignments (subject_id);
create index assignments_kind_due_idx on public.assignments (kind, due_at);

-- Stato di completamento PRIVATO, per singolo studente
create table public.assignment_completions (
  assignment_id uuid not null references public.assignments (id) on delete cascade,
  user_id       uuid not null references public.profiles (id) on delete cascade,
  completed_at  timestamptz not null default now(),
  primary key (assignment_id, user_id)
);
create index assignment_completions_user_idx on public.assignment_completions (user_id);

-- ---------------------------------------------------------------------------
-- Eventi e scadenze
-- ---------------------------------------------------------------------------
create table public.events (
  id          uuid primary key default gen_random_uuid(),
  kind        public.event_kind not null default 'event',
  title       text not null check (char_length(btrim(title)) between 1 and 200),
  description text not null default '' check (char_length(description) <= 10000),
  subject_id  uuid references public.subjects (id) on delete set null,
  starts_at   timestamptz not null,
  ends_at     timestamptz,
  all_day     boolean not null default false,
  location    text check (char_length(location) <= 200),
  priority    public.priority_level not null default 'normal',
  created_by  uuid references public.profiles (id) on delete set null,
  updated_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint events_range_check check (ends_at is null or ends_at >= starts_at)
);
create index events_starts_idx on public.events (starts_at);
create index events_subject_idx on public.events (subject_id);

-- ---------------------------------------------------------------------------
-- Comunicazioni
-- ---------------------------------------------------------------------------
create table public.announcements (
  id         uuid primary key default gen_random_uuid(),
  title      text not null check (char_length(btrim(title)) between 1 and 200),
  body       text not null check (char_length(btrim(body)) between 1 and 20000),
  priority   public.announcement_priority not null default 'normal',
  event_date date,
  created_by uuid references public.profiles (id) on delete set null,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index announcements_created_idx on public.announcements (created_at desc);
create index announcements_event_date_idx on public.announcements (event_date) where event_date is not null;
create index announcements_urgent_idx on public.announcements (created_at desc) where priority = 'urgent';

create table public.announcement_reads (
  announcement_id uuid not null references public.announcements (id) on delete cascade,
  user_id         uuid not null references public.profiles (id) on delete cascade,
  read_at         timestamptz not null default now(),
  primary key (announcement_id, user_id)
);
create index announcement_reads_user_idx on public.announcement_reads (user_id);

-- ---------------------------------------------------------------------------
-- Sondaggi
-- ---------------------------------------------------------------------------
create table public.polls (
  id             uuid primary key default gen_random_uuid(),
  title          text not null check (char_length(btrim(title)) between 1 and 200),
  description    text not null default '' check (char_length(description) <= 5000),
  allow_multiple boolean not null default false,
  max_choices    integer check (max_choices is null or max_choices >= 1),
  anonymous      boolean not null default false,
  closes_at      timestamptz,
  voters_count   integer not null default 0 check (voters_count >= 0),
  created_by     uuid references public.profiles (id) on delete set null,
  updated_by     uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint polls_multiple_check check (allow_multiple or max_choices is null)
);
create index polls_created_idx on public.polls (created_at desc);

create table public.poll_options (
  id         uuid primary key default gen_random_uuid(),
  poll_id    uuid not null references public.polls (id) on delete cascade,
  label      text not null check (char_length(btrim(label)) between 1 and 200),
  position   integer not null default 0,
  vote_count integer not null default 0 check (vote_count >= 0),
  constraint poll_options_poll_id_id_key unique (poll_id, id)
);
create index poll_options_poll_idx on public.poll_options (poll_id, position);

create table public.poll_votes (
  id         uuid primary key default gen_random_uuid(),
  poll_id    uuid not null references public.polls (id) on delete cascade,
  option_id  uuid not null,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint poll_votes_option_fk foreign key (poll_id, option_id)
    references public.poll_options (poll_id, id) on delete cascade,
  constraint poll_votes_unique unique (option_id, user_id)
);
create index poll_votes_poll_user_idx on public.poll_votes (poll_id, user_id);

-- ---------------------------------------------------------------------------
-- File condivisi (materiali e allegati)
-- ---------------------------------------------------------------------------
create table public.files (
  id              uuid primary key default gen_random_uuid(),
  name            text not null check (char_length(btrim(name)) between 1 and 200),
  description     text not null default '' check (char_length(description) <= 2000),
  subject_id      uuid references public.subjects (id) on delete set null,
  category        public.file_category not null default 'other',
  storage_path    text not null unique
                    check (storage_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,150}$'),
  mime_type       text not null,
  size_bytes      bigint not null check (size_bytes > 0),
  assignment_id   uuid references public.assignments (id) on delete set null,
  event_id        uuid references public.events (id) on delete set null,
  announcement_id uuid references public.announcements (id) on delete set null,
  uploaded_by     uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  constraint files_single_parent check (num_nonnulls(assignment_id, event_id, announcement_id) <= 1)
);
create index files_created_idx on public.files (created_at desc);
create index files_subject_idx on public.files (subject_id);
create index files_assignment_idx on public.files (assignment_id) where assignment_id is not null;
create index files_event_idx on public.files (event_id) where event_id is not null;
create index files_announcement_idx on public.files (announcement_id) where announcement_id is not null;

-- ---------------------------------------------------------------------------
-- Notifiche
-- ---------------------------------------------------------------------------
create table public.notification_preferences (
  user_id              uuid primary key references public.profiles (id) on delete cascade,
  -- Canali
  in_app_enabled       boolean not null default true,
  push_enabled         boolean not null default false,
  email_enabled        boolean not null default false,
  -- Categorie
  notify_homework      boolean not null default true,
  notify_tests         boolean not null default true,
  notify_orals         boolean not null default true,
  notify_events        boolean not null default true,
  notify_deadlines     boolean not null default true,
  notify_announcements boolean not null default true,
  notify_polls         boolean not null default true,
  -- Comportamento
  notify_immediately   boolean not null default true,  -- avviso alla creazione
  notify_changes       boolean not null default true,  -- modifiche e cancellazioni
  reminder_offsets     integer[] not null default '{1440}'
                         check (reminder_offsets <@ array[15, 60, 1440, 2880, 10080]
                                and cardinality(reminder_offsets) <= 5),
  -- Fascia oraria (Europe/Rome) in cui ricevere push/email. Inizio = fine: sempre.
  window_start         time not null default '07:00',
  window_end           time not null default '22:00',
  updated_at           timestamptz not null default now()
);

create table public.notifications (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  kind          text not null check (kind in (
                  'new_item', 'item_updated', 'item_deleted', 'reminder',
                  'announcement', 'urgent_announcement', 'poll',
                  'registration_request', 'account_status', 'test')),
  category      text,
  title         text not null check (char_length(title) <= 300),
  body          text not null default '' check (char_length(body) <= 1000),
  url           text check (url is null or url ~ '^/[A-Za-z0-9/_?=&.-]*$'),
  priority      text not null default 'normal' check (priority in ('normal', 'high', 'urgent')),
  entity_type   text,
  entity_id     uuid,
  in_app        boolean not null default true,
  read_at       timestamptz,
  deliver_after timestamptz not null default now(),
  push_status   public.delivery_status not null default 'skipped',
  push_attempts integer not null default 0,
  push_sent_at  timestamptz,
  push_error    text,
  email_status  public.delivery_status not null default 'skipped',
  email_sent_at timestamptz,
  email_error   text,
  locked_until  timestamptz,
  dedupe_key    text unique,
  created_at    timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc) where in_app;
create index notifications_unread_idx on public.notifications (user_id) where in_app and read_at is null;
create index notifications_queue_idx on public.notifications (deliver_after)
  where push_status = 'queued' or email_status = 'queued';
create index notifications_entity_idx on public.notifications (entity_id) where entity_id is not null;

create table public.push_subscriptions (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  endpoint      text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  p256dh        text not null check (char_length(p256dh) <= 200),
  auth          text not null check (char_length(auth) <= 100),
  user_agent    text check (char_length(user_agent) <= 300),
  failure_count integer not null default 0,
  last_used_at  timestamptz,
  created_at    timestamptz not null default now()
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

-- ---------------------------------------------------------------------------
-- Registro delle attività amministrative
-- ---------------------------------------------------------------------------
create table public.audit_logs (
  id          bigint generated always as identity primary key,
  actor_id    uuid references public.profiles (id) on delete set null,
  action      text not null,
  entity_type text not null,
  entity_id   text,
  summary     text,
  details     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index audit_logs_created_idx on public.audit_logs (created_at desc);
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id);
