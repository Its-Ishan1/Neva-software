service postgresql start >/dev/null 2>&1; sleep 3
su postgres -c "psql -q -c 'drop database if exists e2e' -c 'create database e2e'" 2>&1 | grep -v NOTICE
for f in tests/00_supabase_stub.sql migrations/0001_schema.sql migrations/0002_security.sql; do su postgres -c "psql -q -v ON_ERROR_STOP=1 -d e2e -f /tmp/sb/$f" || echo FAIL $f; done
su postgres -c "psql -q -d e2e" <<'SQL'
do $$ begin if not exists (select 1 from pg_roles where rolname='authenticator') then create role authenticator noinherit login password 'authpw'; end if; end $$;
grant anon, authenticated to authenticator;
insert into auth.users(id,email,raw_user_meta_data) values
 ('a0000000-0000-0000-0000-000000000001','owner@example.test','{"full_name":"Olivia Owner"}'),
 ('a0000000-0000-0000-0000-000000000002','manager@example.test','{"full_name":"Mona Manager"}'),
 ('a0000000-0000-0000-0000-000000000003','staff@example.test','{"full_name":"Sam Staff"}'),
 ('a0000000-0000-0000-0000-000000000004','other@example.test','{"full_name":"Oscar Other"}');
update profiles set is_active=true, role='admin' where email='owner@example.test';
update profiles set is_active=true, role='manager' where email='manager@example.test';
update profiles set is_active=true where email in ('staff@example.test','other@example.test');
SQL
su postgres -c "psql -q -d e2e -f /tmp/seed.sql"
