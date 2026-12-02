-- =====================================================================
-- El Cutz · base de datos de citas (Supabase)
-- Cómo usarlo: Supabase → SQL Editor → New query → pega TODO esto → Run.
-- Se puede volver a correr sin romper nada.
-- =====================================================================

-- ---------- Tablas ----------

create table if not exists public.appointments (
  id           uuid primary key default gen_random_uuid(),
  code         text not null unique,                 -- código que recibe el cliente
  service      text not null,
  price        int  not null check (price between 0 and 100000),
  minutes      int  not null check (minutes between 10 and 480),
  day          date not null,
  start_time   time not null,
  end_time     time not null,
  client_name  text not null check (char_length(client_name) between 2 and 80),
  client_phone text not null check (client_phone ~ '^[0-9]{10,15}$'),
  notes        text check (char_length(notes) <= 300),
  status       text not null default 'confirmada'
               check (status in ('confirmada', 'completada', 'no_asistio', 'cancelada')),
  source       text not null default 'web' check (source in ('web', 'manual')),
  created_at   timestamptz not null default now(),
  check (end_time > start_time)
);

-- Dos citas activas nunca se pueden encimar (aunque dos personas reserven al mismo segundo).
do $$ begin
  alter table public.appointments add constraint appointments_no_overlap
    exclude using gist (tsrange(day + start_time, day + end_time) with &&)
    where (status in ('confirmada', 'completada'));
exception when duplicate_object or duplicate_table then null; end $$;

create index if not exists appointments_day_idx on public.appointments (day);
create index if not exists appointments_phone_idx on public.appointments (client_phone);

-- Horas o días bloqueados (descanso, día libre, vacaciones).
create table if not exists public.blocks (
  id         uuid primary key default gen_random_uuid(),
  day        date not null,
  start_time time,            -- vacío = todo el día
  end_time   time,
  reason     text check (char_length(reason) <= 120),
  created_at timestamptz not null default now(),
  check ((start_time is null and end_time is null) or (start_time is not null and end_time > start_time))
);
create index if not exists blocks_day_idx on public.blocks (day);

-- Quién puede entrar al panel. Solo los usuarios que estén aquí ven los datos de clientes.
create table if not exists public.staff (
  user_id uuid primary key references auth.users (id) on delete cascade
);

-- Ficha de cada cliente (por teléfono): notas del barbero y marca para clientes que faltan.
create table if not exists public.clients (
  phone      text primary key check (phone ~ '^[0-9]{10,15}$'),
  notes      text check (char_length(notes) <= 1000),
  flag       text not null default 'ninguno' check (flag in ('ninguno', 'pedir_deposito', 'no_reservar')),
  updated_at timestamptz not null default now()
);

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.staff where user_id = auth.uid());
$$;

-- ---------- Seguridad: el público NO puede leer la tabla de citas ----------

alter table public.appointments enable row level security;
alter table public.blocks       enable row level security;
alter table public.staff        enable row level security;
alter table public.clients      enable row level security;

drop policy if exists staff_all on public.clients;
create policy staff_all on public.clients for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

drop policy if exists staff_all on public.appointments;
create policy staff_all on public.appointments for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

drop policy if exists staff_all on public.blocks;
create policy staff_all on public.blocks for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

drop policy if exists staff_self on public.staff;
create policy staff_self on public.staff for select to authenticated
  using (user_id = auth.uid());

-- ---------- Ajustes del barbero (pestaña "Ajustes" del panel) ----------
-- Una sola fila con horario, servicios, políticas, reglas de la agenda y contacto.
-- No tiene datos privados: la página pública la lee para mostrar precios y horario.

create table if not exists public.settings (
  id         int primary key default 1 check (id = 1),
  data       jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.settings enable row level security;

drop policy if exists public_read on public.settings;
create policy public_read on public.settings for select to anon, authenticated using (true);
drop policy if exists staff_write on public.settings;
create policy staff_write on public.settings for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

-- Valores iniciales (los mismos de src/data/elcutz.js). Si ya hay Ajustes guardados, no se tocan.
insert into public.settings (id, data) values (1, $json$
{
  "weeklyHours": [
    {"day": 1, "open": "10:00", "close": "19:00"},
    {"day": 2, "open": "10:00", "close": "19:00"},
    {"day": 3, "open": "10:00", "close": "19:00"},
    {"day": 4, "open": "10:00", "close": "19:00"},
    {"day": 5, "open": "10:00", "close": "19:00"},
    {"day": 6, "open": "10:00", "close": "19:00"}
  ],
  "services": [
    {"name": "Corte", "price": 200, "minutes": 60, "description": "Fade, taper o el estilo que traigas en mente."},
    {"name": "Corte y barba", "price": 350, "minutes": 60, "description": "El combo completo: corte más barba perfilada."},
    {"name": "Corte y ceja", "price": 250, "minutes": 60, "description": "Corte con ceja limpia y definida."},
    {"name": "Corte y diseño", "price": 250, "minutes": 60, "description": "Corte con líneas o diseño a mano alzada."}
  ],
  "policies": [
    "Depósito de $100 para apartar, se descuenta del total.",
    "Cancela o cambia sin costo hasta 24 h antes.",
    "Tolerancia de 10 min; después se reagenda."
  ],
  "booking": {"slotMinutes": 60, "daysAhead": 21, "minNoticeMinutes": 60},
  "contact": {"whatsapp": "", "phone": ""}
}
$json$::jsonb)
on conflict (id) do nothing;

-- Revisa que una cita pedida desde la página respete los Ajustes: día abierto, dentro del horario,
-- con la anticipación mínima y no más allá de los días permitidos. (Las citas a mano del barbero no pasan por aquí.)
create or replace function public.check_booking_rules(p_day date, p_start time, p_end time)
returns void
language plpgsql stable security definer set search_path = public as $$
declare
  v_data  jsonb := (select data from settings where id = 1);
  v_now   timestamp := now() at time zone 'America/Tijuana';
  v_hours jsonb;
begin
  if v_data is null then return; end if; -- sin Ajustes guardados: no hay reglas extra

  select h.item into v_hours from jsonb_array_elements(v_data->'weeklyHours') as h(item)
   where (h.item->>'day')::int = extract(dow from p_day)::int;
  if v_hours is null then
    raise exception 'Ese día está cerrado. Elige otro.';
  end if;
  if p_start < (v_hours->>'open')::time or p_end > (v_hours->>'close')::time then
    raise exception 'Esa hora está fuera del horario. Elige otra.';
  end if;
  if p_day + p_start < v_now + make_interval(mins => coalesce((v_data->'booking'->>'minNoticeMinutes')::int, 0)) then
    raise exception 'Esa hora ya no se puede reservar. Elige otra.';
  end if;
  if p_day > v_now::date + coalesce((v_data->'booking'->>'daysAhead')::int, 90) - 1 then
    raise exception 'Todavía no se puede reservar ese día.';
  end if;
end $$;
revoke all on function public.check_booking_rules(date, time, time) from public, anon, authenticated;

-- ---------- Funciones públicas (lo único que puede usar la página) ----------

-- Horas ocupadas entre dos fechas. No regresa nombres ni teléfonos.
create or replace function public.get_busy(p_from date, p_to date)
returns table (day date, start_time time, end_time time)
language sql stable security definer set search_path = public as $$
  select a.day, a.start_time, a.end_time from appointments a
   where a.day between p_from and p_to and a.status in ('confirmada', 'completada')
  union all
  select b.day, coalesce(b.start_time, '00:00'), coalesce(b.end_time, '23:59:59') from blocks b
   where b.day between p_from and p_to;
$$;

-- Reservar desde la página.
create or replace function public.book_appointment(
  p_service text, p_price int, p_minutes int, p_day date, p_start time,
  p_name text, p_phone text, p_notes text default null
) returns table (code text, day date, start_time time, end_time time, service text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_now   timestamp := now() at time zone 'America/Tijuana';
  v_phone text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_end   time := p_start + make_interval(mins => p_minutes);
  v_code  text;
  v_price int;
  v_minutes int;
begin
  -- Clientes marcados por el barbero como "No puede reservar en línea" (no se les dice que están bloqueados).
  if exists (select 1 from clients c where c.phone = v_phone and c.flag = 'no_reservar') then
    raise exception 'Para reservar, escríbenos por WhatsApp.';
  end if;

  -- Precio y duración salen de los Ajustes del barbero, no de lo que mande el navegador.
  select (sv.item->>'price')::int, (sv.item->>'minutes')::int into v_price, v_minutes
    from settings st, jsonb_array_elements(st.data->'services') as sv(item)
   where st.id = 1 and sv.item->>'name' = trim(p_service);
  if v_price is null then
    if exists (select 1 from settings where id = 1) then
      raise exception 'Ese servicio ya no está disponible. Recarga la página.';
    end if;
    v_price := p_price; v_minutes := p_minutes; -- sin Ajustes guardados todavía
  end if;
  v_end := p_start + make_interval(mins => v_minutes);
  if p_day + p_start < v_now then
    raise exception 'Esa hora ya pasó. Elige otra.';
  end if;
  if p_day > (v_now::date + 90) then
    raise exception 'Solo se puede reservar con hasta 90 días de anticipación.';
  end if;
  if v_end <= p_start then
    raise exception 'El servicio no cabe en ese horario.';
  end if;
  if (select count(*) from appointments a
       where a.client_phone = v_phone and a.status = 'confirmada' and a.day + a.start_time >= v_now) >= 2 then
    raise exception 'Ya tienes 2 citas pendientes con este teléfono. Cancela una o contáctanos.';
  end if;
  perform check_booking_rules(p_day, p_start, v_end);
  if exists (select 1 from blocks b where b.day = p_day
              and coalesce(b.start_time, '00:00') < v_end
              and coalesce(b.end_time, '23:59:59') > p_start) then
    raise exception 'Ese horario no está disponible. Elige otro.';
  end if;

  v_code := upper(substr(md5(gen_random_uuid()::text), 1, 6));

  begin
    insert into appointments (code, service, price, minutes, day, start_time, end_time,
                              client_name, client_phone, notes, source)
    values (v_code, trim(p_service), v_price, v_minutes, p_day, p_start, v_end,
            trim(p_name), v_phone, nullif(trim(p_notes), ''), 'web');
  exception when exclusion_violation then
    raise exception 'Alguien acaba de apartar esa hora. Elige otra.';
  end;

  return query select v_code, p_day, p_start, v_end, trim(p_service);
end $$;

-- Buscar mi cita (código + teléfono).
create or replace function public.find_appointment(p_code text, p_phone text)
returns table (code text, service text, price int, day date, start_time time, end_time time, client_name text, status text)
language sql stable security definer set search_path = public as $$
  select a.code, a.service, a.price, a.day, a.start_time, a.end_time, a.client_name, a.status
    from appointments a
   where a.code = upper(trim(p_code))
     and a.client_phone = regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
$$;

-- Cancelar mi cita (sin costo hasta 24 h antes).
create or replace function public.cancel_appointment(p_code text, p_phone text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_row appointments;
  v_now timestamp := now() at time zone 'America/Tijuana';
begin
  select * into v_row from appointments
   where code = upper(trim(p_code))
     and client_phone = regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  if not found then raise exception 'No encontramos esa cita. Revisa el código y el teléfono.'; end if;
  if v_row.status <> 'confirmada' then raise exception 'Esta cita ya no está activa.'; end if;
  if v_row.day + v_row.start_time - interval '24 hours' < v_now then
    raise exception 'Faltan menos de 24 h para tu cita. Escríbenos para cambiarla.';
  end if;
  update appointments set status = 'cancelada' where id = v_row.id;
end $$;

-- Cambiar el día u hora de mi cita (misma regla de 24 h que cancelar; mismas validaciones que reservar).
create or replace function public.reschedule_appointment(p_code text, p_phone text, p_day date, p_start time)
returns table (code text, service text, price int, day date, start_time time, end_time time, client_name text, status text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_row appointments;
  v_now timestamp := now() at time zone 'America/Tijuana';
  v_end time;
begin
  select * into v_row from appointments
   where code = upper(trim(p_code))
     and client_phone = regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')
   for update;
  if not found then raise exception 'No encontramos esa cita. Revisa el código y el teléfono.'; end if;
  if v_row.status <> 'confirmada' then raise exception 'Esta cita ya no está activa.'; end if;
  if v_row.day + v_row.start_time - interval '24 hours' < v_now then
    raise exception 'Faltan menos de 24 h para tu cita. Escríbenos para cambiarla.';
  end if;
  if exists (select 1 from clients c where c.phone = v_row.client_phone and c.flag = 'no_reservar') then
    raise exception 'Para cambiar tu cita, escríbenos por WhatsApp.';
  end if;

  v_end := p_start + make_interval(mins => v_row.minutes);
  if p_day + p_start < v_now then
    raise exception 'Esa hora ya pasó. Elige otra.';
  end if;
  if p_day > (v_now::date + 90) then
    raise exception 'Solo se puede reservar con hasta 90 días de anticipación.';
  end if;
  if v_end <= p_start then
    raise exception 'El servicio no cabe en ese horario.';
  end if;
  perform check_booking_rules(p_day, p_start, v_end);
  if exists (select 1 from blocks b where b.day = p_day
              and coalesce(b.start_time, '00:00') < v_end
              and coalesce(b.end_time, '23:59:59') > p_start) then
    raise exception 'Ese horario no está disponible. Elige otro.';
  end if;

  begin
    update appointments set day = p_day, start_time = p_start, end_time = v_end where id = v_row.id;
  exception when exclusion_violation then
    raise exception 'Alguien acaba de apartar esa hora. Elige otra.';
  end;

  return query select v_row.code, v_row.service, v_row.price, p_day, p_start, v_end, v_row.client_name, v_row.status;
end $$;

revoke all on function public.get_busy(date, date) from public;
revoke all on function public.book_appointment(text, int, int, date, time, text, text, text) from public;
revoke all on function public.find_appointment(text, text) from public;
revoke all on function public.cancel_appointment(text, text) from public;
revoke all on function public.reschedule_appointment(text, text, date, time) from public;
grant execute on function public.get_busy(date, date) to anon, authenticated;
grant execute on function public.book_appointment(text, int, int, date, time, text, text, text) to anon, authenticated;
grant execute on function public.find_appointment(text, text) to anon, authenticated;
grant execute on function public.cancel_appointment(text, text) to anon, authenticated;
grant execute on function public.reschedule_appointment(text, text, date, time) to anon, authenticated;

-- =====================================================================
-- ÚLTIMO PASO (después de crear tu usuario en Authentication → Users):
-- cambia el correo y corre solo esta línea para darte acceso al panel.
--
--   insert into public.staff (user_id) select id from auth.users where email = 'TU_CORREO@ejemplo.com';
-- =====================================================================
