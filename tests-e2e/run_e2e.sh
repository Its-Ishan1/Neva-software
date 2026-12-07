#!/bin/bash
bash /tmp/reset_db.sh
service postgresql start >/dev/null 2>&1; sleep 3
cd /tmp/pgrst && (./postgrest pgrst.conf > pgrst.log 2>&1 &); (node gateway.js > gw.log 2>&1 &)
su postgres -c "psql -q -d e2e -c \"insert into project_members select id,'a0000000-0000-0000-0000-000000000004' from projects where name='Billing & POS system' on conflict do nothing\""
cd /home/claude/bizops
export NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy NEXT_PUBLIC_SITE_URL=http://localhost:3000 NEXT_TELEMETRY_DISABLED=1
(npx next start -p 3000 > /tmp/next.log 2>&1 &); sleep 6
timeout 200 python3 tests-e2e/e2e.py 2>&1 | grep -vE "^\s+(File|\^)|^Traceback" | tail -${1:-70}
echo "--- next log tail"; tail -8 /tmp/next.log
pkill -f "next start"; pkill -f postgrest; pkill -f gateway.js
