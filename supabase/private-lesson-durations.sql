-- Legacy rows retain unknown duration; new bookings use an explicit duration.
alter table public.private_lesson_bookings add column duration_minutes smallint;
alter table public.private_lesson_bookings add constraint private_lesson_duration_check
  check (duration_minutes is null or duration_minutes between 1 and 120);

create function public.book_private_lesson(
  p_athlete_id uuid, p_booking_date date, p_booking_time time,
  p_duration_minutes integer, p_activity text, p_note text default null
) returns bigint language plpgsql security invoker set search_path = '' as $function$
declare v_id bigint; v_start integer; v_end integer;
begin
  if p_booking_date is null or p_booking_date < date '2027-01-01'
     or extract(isodow from p_booking_date) not between 1 and 5 then
    raise exception 'Le lezioni private sono disponibili da gennaio 2027, dal lunedì al venerdì';
  end if;
  if p_duration_minutes is null or p_duration_minutes not in (30,60,90,120) then
    raise exception 'Scegli una durata di 30, 60, 90 o 120 minuti';
  end if;
  if p_booking_time is null or extract(second from p_booking_time)<>0 then
    raise exception 'Orario non valido';
  end if;
  v_start:=extract(hour from p_booking_time)::integer*60+extract(minute from p_booking_time)::integer;
  v_end:=v_start+p_duration_minutes;
  if v_start<600 or v_end>720 or v_start%30<>0 then
    raise exception 'La lezione deve iniziare e terminare tra le 10:00 e le 12:00';
  end if;
  if p_booking_date + p_booking_time <= timezone('Europe/Rome',now()) then
    raise exception 'Scegli una data e un orario futuri';
  end if;
  if not exists(select 1 from public.athletes a where a.id=p_athlete_id and a.active=true
    and exists(select 1 from regexp_split_to_table(a.activity,',') course
      where lower(btrim(course))=lower(btrim(p_activity)))) then
    raise exception 'Atleta o attività non valida';
  end if;
  perform pg_advisory_xact_lock(hashtext('private-lesson:'||p_booking_date::text));
  if exists(select 1 from public.private_lesson_bookings b
      where b.booking_date=p_booking_date
      and b.booking_time < p_booking_time + make_interval(mins=>p_duration_minutes)
      and b.booking_time + make_interval(mins=>coalesce(b.duration_minutes,120)) > p_booking_time) then
    raise exception 'Orario già occupato da una lezione privata';
  end if;
  insert into public.private_lesson_bookings(athlete_id,booking_date,booking_time,duration_minutes,activity,note)
    values(p_athlete_id,p_booking_date,p_booking_time,p_duration_minutes,btrim(p_activity),nullif(btrim(p_note),''))
    returning id into v_id;
  return v_id;
end $function$;
revoke all on function public.book_private_lesson(uuid,date,time,integer,text,text) from public,anon,authenticated;
grant execute on function public.book_private_lesson(uuid,date,time,integer,text,text) to service_role;
