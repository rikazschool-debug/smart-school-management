create index if not exists sv_recommendations_remedial_idx on public.sv_recommendations(remedial_id);
create or replace function private._sv3_rec_referred_guard() returns trigger language plpgsql set search_path to 'public' as $f$
begin if old.state='referred' and new.state<>'referred' then raise exception 'التوصية مرتبطة بخطة علاجية وتُتابع هناك'; end if; return new; end $f$;
drop trigger if exists sv_rec_referred_guard on public.sv_recommendations;
create trigger sv_rec_referred_guard before update on public.sv_recommendations for each row execute function private._sv3_rec_referred_guard();