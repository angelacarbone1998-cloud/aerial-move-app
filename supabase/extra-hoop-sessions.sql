-- Extra hoop sessions are explicitly scheduled, unlimited, and independent of Pilates/Bungee packages.
alter table public.pilates_sessions alter column capacity drop not null;
alter table public.pilates_sessions drop constraint pilates_sessions_activity_check;
alter table public.pilates_sessions add constraint pilates_sessions_activity_check check (activity in ('Pilates','Pilates Reformer','Bungee Fitness','Cerchio aereo agonista'));
alter table public.pilates_sessions add constraint pilates_sessions_unlimited_hoop_only check (capacity is not null or activity='Cerchio aereo agonista');

CREATE OR REPLACE FUNCTION public.book_pilates_slot(p_athlete_id uuid, p_booking_date date, p_time_slot text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_session public.pilates_sessions%rowtype;
  v_slot_start timestamp without time zone;
  v_group text;
  v_previous record;
begin
  select * into v_session
    from public.pilates_sessions
    where session_date=p_booking_date and time_slot=p_time_slot and published_at is not null;
  if v_session.id is null then raise exception 'Turno non disponibile'; end if;
  if v_session.activity='Cerchio aereo agonista' and not exists (
    select 1 from public.athletes a where a.id=p_athlete_id and a.active=true
      and exists (select 1 from regexp_split_to_table(a.activity, ',') as activity_name
        where lower(btrim(activity_name)) in ('cerchio aereo agonista','cerchio aereo agonista + move lab'))
  ) then raise exception 'Atleta non iscritta a Cerchio aereo agonista'; end if;
  if p_booking_date < timezone('Europe/Rome',now())::date then
    raise exception 'Non è possibile prenotare una data passata';
  end if;
  v_slot_start:=p_booking_date::timestamp+v_session.start_time;
  if timezone('Europe/Rome',now()) >= v_slot_start-interval '2 hours' then
    raise exception 'Le prenotazioni chiudono due ore prima del turno';
  end if;
  v_group:=case when v_session.activity='Cerchio aereo agonista' then 'hoop' when lower(coalesce(v_session.activity,'')) in ('bungee fitness','bungee fly') then 'bungee' else 'pilates' end;

  -- Serializza i cambi della stessa persona/data, oltre alla capienza del turno.
  perform pg_advisory_xact_lock(hashtext('athlete:'||p_athlete_id::text||':'||p_booking_date::text));
  perform pg_advisory_xact_lock(hashtext(p_booking_date::text||':'||p_time_slot));

  if exists(select 1 from public.pilates_bookings where athlete_id=p_athlete_id and booking_date=p_booking_date and time_slot=p_time_slot) then
    raise exception 'Prenotazione già presente';
  end if;
  for v_previous in
    select b.id, s.start_time
    from public.pilates_bookings b
    left join public.pilates_sessions s on s.session_date=b.booking_date and s.time_slot=b.time_slot
    where b.athlete_id=p_athlete_id and b.booking_date=p_booking_date
      and (case when s.activity='Cerchio aereo agonista' then 'hoop' when lower(coalesce(s.activity,'')) in ('bungee fitness','bungee fly') then 'bungee' else 'pilates' end)=v_group
    for update of b
  loop
    if v_previous.start_time is not null
       and timezone('Europe/Rome',now()) >= p_booking_date::timestamp+v_previous.start_time-interval '3 hours' then
      raise exception 'Il turno precedente non può più essere modificato: mancano meno di tre ore';
    end if;
  end loop;
  if v_session.capacity is not null and ((select count(*) from public.pilates_bookings where booking_date=p_booking_date and time_slot=p_time_slot)
      +(select count(*) from public.guest_pilates_bookings where session_id=v_session.id)) >= v_session.capacity then
    raise exception 'Turno completo';
  end if;

  insert into public.pilates_bookings(athlete_id,booking_date,time_slot)
    values(p_athlete_id,p_booking_date,p_time_slot);

  delete from public.pilates_bookings b using public.pilates_sessions s
    where b.athlete_id=p_athlete_id and b.booking_date=p_booking_date and b.time_slot<>p_time_slot
      and s.session_date=b.booking_date and s.time_slot=b.time_slot
      and (case when s.activity='Cerchio aereo agonista' then 'hoop' when lower(coalesce(s.activity,'')) in ('bungee fitness','bungee fly') then 'bungee' else 'pilates' end)=v_group;
  -- Eventuali prenotazioni legacy senza turno associato appartengono al Pilates.
  if v_group='pilates' then
    delete from public.pilates_bookings b where b.athlete_id=p_athlete_id and b.booking_date=p_booking_date and b.time_slot<>p_time_slot
      and not exists(select 1 from public.pilates_sessions s where s.session_date=b.booking_date and s.time_slot=b.time_slot);
  end if;
end;
$function$
