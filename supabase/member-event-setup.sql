-- Review-only schema setup for the member portal and event system.
-- This file is intentionally NOT applied automatically. Review it before running
-- it in the Supabase SQL editor. It adds member-linked access and RLS policies
-- without changing existing website content or deleting existing rows.

begin;

-- Existing membership applications remain pending until staff review them.
alter table public.memberships
  add column if not exists auth_user_id uuid references auth.users(id) on delete set null,
  add column if not exists application_status text,
  add column if not exists membership_status text,
  add column if not exists member_no text,
  add column if not exists designation text,
  add column if not exists membership_type text,
  add column if not exists academic_session text,
  add column if not exists research_interests text,
  add column if not exists social_links jsonb not null default '{}'::jsonb,
  add column if not exists admin_notes text,
  add column if not exists issued_at timestamptz,
  add column if not exists expires_at timestamptz,
  add column if not exists verification_token uuid default gen_random_uuid();

update public.memberships
set application_status = coalesce(application_status, 'pending'),
    membership_status = coalesce(membership_status, 'pending'),
    member_no = coalesce(member_no, 'PBC-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
    verification_token = coalesce(verification_token, gen_random_uuid())
where application_status is null
   or membership_status is null
   or member_no is null
   or verification_token is null;

alter table public.memberships
  alter column application_status set default 'pending',
  alter column application_status set not null,
  alter column membership_status set default 'pending',
  alter column membership_status set not null,
  alter column member_no set not null,
  alter column member_no set default ('PBC-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  alter column verification_token set not null;

grant usage, select on sequence public.memberships_id_seq to anon, authenticated;
grant usage, select on sequence public.events_id_seq to authenticated;

do $$ begin
  alter table public.memberships add constraint memberships_application_status_check
    check (application_status in ('pending', 'approved', 'rejected'));
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.memberships add constraint memberships_membership_status_check
    check (membership_status in ('pending', 'active', 'suspended', 'expired', 'revoked'));
exception when duplicate_object then null; end $$;

create unique index if not exists memberships_auth_user_id_unique
  on public.memberships(auth_user_id) where auth_user_id is not null;
create unique index if not exists memberships_member_no_unique on public.memberships(member_no);
create unique index if not exists memberships_verification_token_unique on public.memberships(verification_token);
create index if not exists memberships_application_status_idx on public.memberships(application_status, created_at desc);

-- Add structured event fields while preserving the existing date/location fields
-- used by the public site. Existing events are published; newly created events
-- default to drafts so an incomplete event is never exposed accidentally.
alter table public.events
  add column if not exists slug text,
  add column if not exists event_type text,
  add column if not exists event_status text,
  add column if not exists starts_at timestamptz,
  add column if not exists ends_at timestamptz,
  add column if not exists registration_closes_at timestamptz,
  add column if not exists registration_open boolean not null default false,
  add column if not exists max_attendees integer,
  add column if not exists is_published boolean,
  add column if not exists cover_image_url text,
  add column if not exists organizer text,
  add column if not exists speakers jsonb not null default '[]'::jsonb,
  add column if not exists prerequisites text,
  add column if not exists certificate_enabled boolean not null default false,
  add column if not exists updated_at timestamptz not null default now();

update public.events
set slug = coalesce(nullif(slug, ''), 'event-' || id::text),
    event_status = coalesce(event_status, 'upcoming'),
    is_published = coalesce(is_published, true)
where slug is null or event_status is null or is_published is null;

alter table public.events
  alter column slug set not null,
  alter column event_status set default 'upcoming',
  alter column event_status set not null,
  alter column is_published set default false,
  alter column is_published set not null;

do $$ begin
  alter table public.events add constraint events_status_check
    check (event_status in ('upcoming', 'registration_open', 'registration_closed', 'ongoing', 'completed', 'cancelled'));
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.events add constraint events_max_attendees_positive
    check (max_attendees is null or max_attendees > 0);
exception when duplicate_object then null; end $$;
create unique index if not exists events_slug_unique on public.events(slug);
create index if not exists events_public_start_idx on public.events(is_published, starts_at);

create or replace function public.notify_members_on_event_publish()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  was_published boolean := false;
begin
  if tg_op = 'UPDATE' then
    was_published := old.is_published;
  end if;
  if new.is_published and not was_published then
    insert into public.member_notifications(membership_id, notification_type, title, message, link, dedupe_key)
    select m.id, 'event', 'New club event', new.title, '/events/' || new.slug,
      'event:' || new.id::text || ':' || m.id::text
    from public.memberships m
    where m.membership_status = 'active' and m.application_status = 'approved'
    on conflict (dedupe_key) do nothing;
  end if;
  return new;
end;
$$;
revoke all on function public.notify_members_on_event_publish() from public, anon, authenticated;
drop trigger if exists notify_members_on_event_insert on public.events;
drop trigger if exists notify_members_on_event_publish on public.events;
create trigger notify_members_on_event_insert after insert on public.events
  for each row execute function public.notify_members_on_event_publish();
create trigger notify_members_on_event_publish after update of is_published on public.events
  for each row execute function public.notify_members_on_event_publish();

create table if not exists public.event_registrations (
  id uuid primary key default gen_random_uuid(),
  event_id bigint not null references public.events(id) on delete cascade,
  membership_id bigint not null references public.memberships(id) on delete cascade,
  registration_status text not null default 'registered'
    check (registration_status in ('registered', 'waitlisted', 'cancelled', 'rejected')),
  registered_at timestamptz not null default now(),
  cancelled_at timestamptz,
  check ((registration_status = 'cancelled') = (cancelled_at is not null)),
  unique (event_id, membership_id)
);
create index if not exists event_registrations_event_idx on public.event_registrations(event_id, registration_status);
create index if not exists event_registrations_member_idx on public.event_registrations(membership_id, registered_at desc);

create table if not exists public.event_attendance (
  id uuid primary key default gen_random_uuid(),
  registration_id uuid not null unique references public.event_registrations(id) on delete cascade,
  attended boolean not null default false,
  checked_in_at timestamptz,
  checked_in_by uuid references auth.users(id) on delete set null,
  notes text,
  updated_at timestamptz not null default now(),
  check ((attended = true) = (checked_in_at is not null))
);

create table if not exists public.member_certificates (
  id uuid primary key default gen_random_uuid(),
  membership_id bigint not null references public.memberships(id) on delete cascade,
  event_id bigint not null references public.events(id) on delete cascade,
  certificate_no text not null unique,
  verification_token uuid not null unique default gen_random_uuid(),
  issued_at timestamptz not null default now(),
  issued_by uuid references auth.users(id) on delete set null,
  revoked_at timestamptz,
  unique (membership_id, event_id)
);
create index if not exists member_certificates_member_idx on public.member_certificates(membership_id, issued_at desc);

create or replace function public.require_attendance_for_certificate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.revoked_at is null and not exists (
    select 1
    from public.event_registrations r
    join public.event_attendance a on a.registration_id = r.id and a.attended = true
    where r.event_id = new.event_id and r.membership_id = new.membership_id
  ) then
    raise exception 'Certificate requires confirmed event attendance';
  end if;
  return new;
end;
$$;
revoke all on function public.require_attendance_for_certificate() from public, anon, authenticated;
drop trigger if exists require_attendance_for_certificate on public.member_certificates;
create trigger require_attendance_for_certificate before insert or update on public.member_certificates
  for each row execute function public.require_attendance_for_certificate();

create table if not exists public.member_notifications (
  id uuid primary key default gen_random_uuid(),
  membership_id bigint not null references public.memberships(id) on delete cascade,
  notification_type text not null check (notification_type in ('membership', 'event', 'registration', 'attendance', 'certificate', 'announcement', 'system')),
  title text not null,
  message text not null,
  link text,
  dedupe_key text unique,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.member_notifications add column if not exists dedupe_key text;
create unique index if not exists member_notifications_dedupe_key_unique on public.member_notifications(dedupe_key);
create index if not exists member_notifications_member_idx on public.member_notifications(membership_id, created_at desc);

create table if not exists public.membership_status_audit (
  id uuid primary key default gen_random_uuid(),
  membership_id bigint not null references public.memberships(id) on delete cascade,
  changed_by uuid references auth.users(id) on delete set null,
  previous_status text,
  new_status text not null,
  reason text,
  created_at timestamptz not null default now()
);

create or replace function public.is_club_staff(p_admin_only boolean default false)
returns boolean
language sql
stable
set search_path = ''
as $$
  select case when p_admin_only then
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'bioinformaticsclubpstu@gmail.com'
  else
    (auth.jwt() -> 'app_metadata' ->> 'role') in ('admin', 'moderator')
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'bioinformaticsclubpstu@gmail.com'
  end
$$;
revoke all on function public.is_club_staff(boolean) from public;
grant execute on function public.is_club_staff(boolean) to anon, authenticated;

-- Remove any older permissive policies before installing the least-privilege set below.
do $$
declare p record;
begin
  for p in select schemaname, tablename, policyname from pg_policies
    where schemaname = 'public' and tablename in (
      'events', 'memberships', 'contact_messages', 'event_registrations',
      'event_attendance', 'member_certificates', 'member_notifications', 'membership_status_audit'
    )
  loop
    execute format('drop policy %I on %I.%I', p.policyname, p.schemaname, p.tablename);
  end loop;
end $$;

-- Contact submissions stay write-only for visitors and administrator-only for reads.
alter table public.contact_messages enable row level security;
revoke all on public.contact_messages from anon, authenticated;
grant insert (name, email, student_id, message) on public.contact_messages to anon, authenticated;
grant select, update, delete on public.contact_messages to authenticated;
grant usage, select on sequence public.contact_messages_id_seq to anon, authenticated;
drop policy if exists contact_messages_public_insert on public.contact_messages;
create policy contact_messages_public_insert on public.contact_messages for insert to anon, authenticated with check (true);
drop policy if exists contact_messages_admin_read on public.contact_messages;
create policy contact_messages_admin_read on public.contact_messages for select to authenticated using (public.is_club_staff(true));
drop policy if exists contact_messages_admin_update on public.contact_messages;
create policy contact_messages_admin_update on public.contact_messages for update to authenticated using (public.is_club_staff(true)) with check (public.is_club_staff(true));
drop policy if exists contact_messages_admin_delete on public.contact_messages;
create policy contact_messages_admin_delete on public.contact_messages for delete to authenticated using (public.is_club_staff(true));

create or replace function public.audit_membership_status_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.membership_status is distinct from old.membership_status then
    insert into public.membership_status_audit(membership_id, changed_by, previous_status, new_status)
    values (new.id, auth.uid(), old.membership_status, new.membership_status);

    insert into public.member_notifications(membership_id, notification_type, title, message, link)
    values (new.id, 'membership', 'Membership status updated',
      case when new.membership_status = 'active' then 'Your membership is now active.'
           else 'Your membership status changed to ' || new.membership_status || '.' end,
      '/member');
  end if;
  return new;
end;
$$;
revoke all on function public.audit_membership_status_change() from public, anon, authenticated;
drop trigger if exists audit_membership_status_change on public.memberships;
create trigger audit_membership_status_change after update of membership_status on public.memberships
  for each row execute function public.audit_membership_status_change();

-- Membership application submissions may only create a pending request.
alter table public.memberships enable row level security;
revoke all on public.memberships from anon;
revoke all on public.memberships from authenticated;
grant insert (name, email, student_id, department, year, phone, bio, skills, photo_url)
  on public.memberships to anon, authenticated;
grant select, update, delete on public.memberships to authenticated;

drop policy if exists memberships_apply on public.memberships;
create policy memberships_apply on public.memberships for insert to anon, authenticated
  with check (
    application_status = 'pending'
    and membership_status = 'pending'
    and auth_user_id is null
    and admin_notes is null
  );
drop policy if exists memberships_select_staff on public.memberships;
create policy memberships_select_staff on public.memberships for select to authenticated
  using public.is_club_staff(true);
drop policy if exists memberships_update_staff on public.memberships;
create policy memberships_update_staff on public.memberships for update to authenticated
  using public.is_club_staff(true)
  with check public.is_club_staff(true);
drop policy if exists memberships_delete_admin on public.memberships;
create policy memberships_delete_admin on public.memberships for delete to authenticated
  using public.is_club_staff(true);
drop policy if exists memberships_select_self on public.memberships;
create policy memberships_select_self on public.memberships for select to authenticated
  using (auth.uid() = auth_user_id);
drop policy if exists memberships_update_self on public.memberships;
create policy memberships_update_self on public.memberships for update to authenticated
  using (auth.uid() = auth_user_id and membership_status = 'active')
  with check (auth.uid() = auth_user_id and membership_status = 'active');

create or replace function public.guard_member_profile_edits()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() = old.auth_user_id
     and not public.is_club_staff(false) then
    if new.id is distinct from old.id
       or new.auth_user_id is distinct from old.auth_user_id
       or new.name is distinct from old.name
       or new.email is distinct from old.email
       or new.application_status is distinct from old.application_status
       or new.membership_status is distinct from old.membership_status
       or new.member_no is distinct from old.member_no
       or new.designation is distinct from old.designation
       or new.membership_type is distinct from old.membership_type
       or new.student_id is distinct from old.student_id
       or new.department is distinct from old.department
       or new.year is distinct from old.year
       or new.admin_notes is distinct from old.admin_notes
       or new.issued_at is distinct from old.issued_at
       or new.expires_at is distinct from old.expires_at
       or new.verification_token is distinct from old.verification_token then
      raise exception 'Members cannot change verified or staff-controlled fields';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists guard_member_profile_edits on public.memberships;
create trigger guard_member_profile_edits before update on public.memberships
  for each row execute function public.guard_member_profile_edits();

-- Event visibility is public only for published records. Staff mutation uses
-- app_metadata, which cannot be edited by an ordinary member from the browser.
alter table public.events enable row level security;
revoke all on public.events from anon, authenticated;
grant select on public.events to anon, authenticated;
grant insert, update, delete on public.events to authenticated;
drop policy if exists events_public_read_published on public.events;
create policy events_public_read_published on public.events for select to anon, authenticated
  using (is_published = true or public.is_club_staff(false));
drop policy if exists events_staff_insert on public.events;
create policy events_staff_insert on public.events for insert to authenticated
  with check public.is_club_staff(false);
drop policy if exists events_staff_update on public.events;
create policy events_staff_update on public.events for update to authenticated
  using public.is_club_staff(false)
  with check public.is_club_staff(false);
drop policy if exists events_staff_delete on public.events;
create policy events_staff_delete on public.events for delete to authenticated
  using public.is_club_staff(false);

alter table public.event_registrations enable row level security;
revoke all on public.event_registrations from anon, authenticated;
grant select on public.event_registrations to authenticated;
grant update (registration_status, cancelled_at) on public.event_registrations to authenticated;
drop policy if exists event_registrations_member_select on public.event_registrations;
create policy event_registrations_member_select on public.event_registrations for select to authenticated
  using (exists (select 1 from public.memberships m where m.id = membership_id and m.auth_user_id = auth.uid()));
drop policy if exists event_registrations_staff_select on public.event_registrations;
create policy event_registrations_staff_select on public.event_registrations for select to authenticated
  using public.is_club_staff(false);
drop policy if exists event_registrations_member_update on public.event_registrations;
create policy event_registrations_member_update on public.event_registrations for update to authenticated
  using (exists (select 1 from public.memberships m where m.id = membership_id and m.auth_user_id = auth.uid()))
  with check (
    registration_status = 'cancelled'
    and cancelled_at is not null
    and exists (select 1 from public.memberships m where m.id = membership_id and m.auth_user_id = auth.uid())
  );
drop policy if exists event_registrations_staff_update on public.event_registrations;
create policy event_registrations_staff_update on public.event_registrations for update to authenticated
  using public.is_club_staff(false)
  with check public.is_club_staff(false);

create or replace function public.register_member_event(p_event_id bigint)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_membership_id bigint;
  v_event public.events%rowtype;
  v_registered_count integer;
  v_registration_id uuid;
  v_status text;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select m.id into v_membership_id from public.memberships m
    where m.auth_user_id = auth.uid()
      and m.application_status = 'approved'
      and m.membership_status = 'active'
    limit 1;
  if v_membership_id is null then raise exception 'Active membership required'; end if;
  select e.* into v_event from public.events e where e.id = p_event_id and e.is_published = true for update;
  if not found then raise exception 'Event not found'; end if;
  if not v_event.registration_open or v_event.event_status in ('registration_closed', 'completed', 'cancelled') then raise exception 'Registration is closed'; end if;
  if v_event.registration_closes_at is not null and v_event.registration_closes_at <= now() then raise exception 'Registration deadline has passed'; end if;
  if v_event.starts_at is not null and v_event.starts_at <= now() then raise exception 'Event registration has ended'; end if;
  if exists (select 1 from public.event_registrations r where r.event_id = p_event_id and r.membership_id = v_membership_id and r.registration_status <> 'cancelled') then
    raise exception 'Already registered';
  end if;
  select count(*)::integer into v_registered_count from public.event_registrations r
    where r.event_id = p_event_id and r.registration_status = 'registered';
  v_status := case when v_event.max_attendees is not null and v_registered_count >= v_event.max_attendees then 'waitlisted' else 'registered' end;
  insert into public.event_registrations(event_id, membership_id, registration_status, cancelled_at)
    values (p_event_id, v_membership_id, v_status, null)
    on conflict (event_id, membership_id) do update
      set registration_status = excluded.registration_status, registered_at = now(), cancelled_at = null
    returning id into v_registration_id;
  insert into public.member_notifications(membership_id, notification_type, title, message, link)
    values (v_membership_id, 'registration', 'Event registration ' || v_status,
      case when v_status = 'registered' then 'Your place is confirmed.' else 'The event is full; you are on the waitlist.' end,
      '/member/events');
  return v_registration_id;
end;
$$;
revoke all on function public.register_member_event(bigint) from public, anon;
grant execute on function public.register_member_event(bigint) to authenticated;

alter table public.event_attendance enable row level security;
revoke all on public.event_attendance from anon, authenticated;
grant select on public.event_attendance to authenticated;
drop policy if exists event_attendance_member_select on public.event_attendance;
create policy event_attendance_member_select on public.event_attendance for select to authenticated
  using (exists (select 1 from public.event_registrations r join public.memberships m on m.id = r.membership_id where r.id = registration_id and m.auth_user_id = auth.uid()));
drop policy if exists event_attendance_staff_manage on public.event_attendance;

alter table public.member_certificates enable row level security;
revoke all on public.member_certificates from anon, authenticated;
grant select on public.member_certificates to authenticated;
drop policy if exists member_certificates_member_select on public.member_certificates;
create policy member_certificates_member_select on public.member_certificates for select to authenticated
  using (revoked_at is null and exists (select 1 from public.memberships m where m.id = membership_id and m.auth_user_id = auth.uid()));
drop policy if exists member_certificates_staff_manage on public.member_certificates;

alter table public.member_notifications enable row level security;
revoke all on public.member_notifications from anon, authenticated;
grant select on public.member_notifications to authenticated;
drop policy if exists member_notifications_member_select on public.member_notifications;
create policy member_notifications_member_select on public.member_notifications for select to authenticated
  using (exists (select 1 from public.memberships m where m.id = membership_id and m.auth_user_id = auth.uid()));
drop policy if exists member_notifications_member_update on public.member_notifications;
create policy member_notifications_member_update on public.member_notifications for update to authenticated
  using (exists (select 1 from public.memberships m where m.id = membership_id and m.auth_user_id = auth.uid()))
  with check (exists (select 1 from public.memberships m where m.id = membership_id and m.auth_user_id = auth.uid()));
grant update (read_at) on public.member_notifications to authenticated;
drop policy if exists member_notifications_staff_read on public.member_notifications;
drop policy if exists member_notifications_staff_insert on public.member_notifications;

alter table public.membership_status_audit enable row level security;
revoke all on public.membership_status_audit from anon, authenticated;
grant select on public.membership_status_audit to authenticated;
drop policy if exists membership_audit_staff_read on public.membership_status_audit;
create policy membership_audit_staff_read on public.membership_status_audit for select to authenticated
  using public.is_club_staff(true);
drop policy if exists membership_audit_staff_insert on public.membership_status_audit;

-- Check-in and its notification are one atomic, idempotent staff operation.
create or replace function public.set_event_attendance(p_registration_id uuid, p_attended boolean)
returns table(attended boolean, checked_in_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_registration public.event_registrations%rowtype;
  v_checked_in_at timestamptz;
begin
  if not public.is_club_staff(false) then raise exception 'Staff access required'; end if;
  select * into v_registration from public.event_registrations where id = p_registration_id;
  if not found or v_registration.registration_status <> 'registered' then raise exception 'A confirmed registration is required'; end if;
  v_checked_in_at := case when p_attended then now() else null end;
  insert into public.event_attendance(registration_id, attended, checked_in_at, checked_in_by)
    values (p_registration_id, p_attended, v_checked_in_at, case when p_attended then auth.uid() else null end)
    on conflict (registration_id) do update set
      attended = excluded.attended,
      checked_in_at = excluded.checked_in_at,
      checked_in_by = excluded.checked_in_by;
  if p_attended then
    insert into public.member_notifications(membership_id, notification_type, title, message, link, dedupe_key)
      select v_registration.membership_id, 'attendance', 'Attendance recorded',
        'Your attendance for ' || e.title || ' has been recorded.', '/member/events',
        'attendance:' || p_registration_id::text
      from public.events e where e.id = v_registration.event_id
      on conflict (dedupe_key) do nothing;
  end if;
  return query select p_attended, v_checked_in_at;
end;
$$;
revoke all on function public.set_event_attendance(uuid, boolean) from public, anon;
grant execute on function public.set_event_attendance(uuid, boolean) to authenticated;

-- Certificate issuance is staff-only, attendance-gated, and idempotent. A retry
-- returns the original certificate and does not issue a second notification.
create or replace function public.issue_event_certificate(p_registration_id uuid)
returns table(certificate_id uuid, certificate_no text, issued_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_registration public.event_registrations%rowtype;
  v_existing public.member_certificates%rowtype;
  v_certificate_no text;
begin
  if not public.is_club_staff(false) then raise exception 'Staff access required'; end if;
  select * into v_registration from public.event_registrations where id = p_registration_id;
  if not found or v_registration.registration_status <> 'registered' then raise exception 'A confirmed registration is required'; end if;
  if not exists (select 1 from public.event_attendance a where a.registration_id = p_registration_id and a.attended = true) then
    raise exception 'Confirmed event attendance is required';
  end if;
  if not exists (select 1 from public.events e where e.id = v_registration.event_id and e.certificate_enabled = true) then
    raise exception 'Certificates are not enabled for this event';
  end if;
  if not exists (select 1 from public.memberships m where m.id = v_registration.membership_id and m.application_status = 'approved' and m.membership_status = 'active') then
    raise exception 'Active approved membership is required';
  end if;

  select * into v_existing from public.member_certificates c
    where c.membership_id = v_registration.membership_id and c.event_id = v_registration.event_id;
  if found then
    if v_existing.revoked_at is not null then raise exception 'The existing certificate has been revoked'; end if;
    return query select v_existing.id, v_existing.certificate_no, v_existing.issued_at;
    return;
  end if;

  v_certificate_no := 'PBC-' || to_char(now(), 'YYYY') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
  insert into public.member_certificates(membership_id, event_id, certificate_no, issued_by)
    values (v_registration.membership_id, v_registration.event_id, v_certificate_no, auth.uid())
    on conflict (membership_id, event_id) do nothing;
  select * into v_existing from public.member_certificates c
    where c.membership_id = v_registration.membership_id and c.event_id = v_registration.event_id;
  if not found or v_existing.revoked_at is not null then raise exception 'Certificate issuance could not be completed'; end if;

  insert into public.member_notifications(membership_id, notification_type, title, message, link, dedupe_key)
    select v_registration.membership_id, 'certificate', 'Certificate issued',
      'A certificate for ' || e.title || ' is available in your portal.',
      '/member/certificates', 'certificate:' || v_existing.id::text
    from public.events e where e.id = v_registration.event_id
    on conflict (dedupe_key) do nothing;
  return query select v_existing.id, v_existing.certificate_no, v_existing.issued_at;
end;
$$;
revoke all on function public.issue_event_certificate(uuid) from public, anon;
grant execute on function public.issue_event_certificate(uuid) to authenticated;

-- Staff roster exposes only event-scoped member identifiers and attendance state,
-- not email, phone, student ID, account IDs, or profile details.
create or replace function public.admin_event_registration_roster()
returns table(
  id uuid, event_id bigint, membership_id bigint, registration_status text,
  registered_at timestamptz, event_title text, event_date text, event_location text,
  member_name text, member_no text, attended boolean, checked_in_at timestamptz,
  certificate_no text, certificate_revoked_at timestamptz, certificate_enabled boolean
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_club_staff(false) then raise exception 'Staff access required'; end if;
  return query
    select r.id, r.event_id, r.membership_id, r.registration_status, r.registered_at,
      e.title, e.date, e.location, m.name, m.member_no, coalesce(a.attended, false),
      a.checked_in_at, c.certificate_no, c.revoked_at, e.certificate_enabled
    from public.event_registrations r
    join public.events e on e.id = r.event_id
    join public.memberships m on m.id = r.membership_id
    left join public.event_attendance a on a.registration_id = r.id
    left join public.member_certificates c on c.membership_id = r.membership_id and c.event_id = r.event_id
    order by r.registered_at desc
    limit 500;
end;
$$;
revoke all on function public.admin_event_registration_roster() from public, anon;
grant execute on function public.admin_event_registration_roster() to authenticated;

-- Public, token-based checks return only display-approved fields. Never return
-- email, phone, student ID, admin notes, or social links from these functions.
create or replace function public.verify_member_public(p_token uuid)
returns table(member_no text, name text, designation text, department text, membership_type text, membership_status text, issued_at timestamptz, expires_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select m.member_no, m.name, m.designation, m.department, m.membership_type,
         m.membership_status, m.issued_at, m.expires_at
  from public.memberships m
  where m.verification_token = p_token
$$;
revoke all on function public.verify_member_public(uuid) from public;
grant execute on function public.verify_member_public(uuid) to anon, authenticated;

create or replace function public.verify_certificate_public(p_token uuid)
returns table(certificate_no text, member_name text, member_no text, event_title text, issued_at timestamptz, is_valid boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select c.certificate_no, m.name, m.member_no, e.title, c.issued_at,
         (c.revoked_at is null and m.membership_status = 'active') as is_valid
  from public.member_certificates c
  join public.memberships m on m.id = c.membership_id
  join public.events e on e.id = c.event_id
  where c.verification_token = p_token
$$;
revoke all on function public.verify_certificate_public(uuid) from public;
grant execute on function public.verify_certificate_public(uuid) to anon, authenticated;

commit;
