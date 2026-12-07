LOCAL-ONLY test harness (never deploy). It runs the built app against a throwaway Postgres + PostgREST, with `gateway.js`
standing in for Supabase Auth (password login + user lookup). Real GoTrue, email invites and Storage are NOT exercised.
Needs: postgresql, the PostgREST binary in /tmp/pgrst, python3 + playwright. Scripts assume the paths used when written; adjust as needed.
