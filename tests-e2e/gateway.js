// LOCAL TEST ONLY: mimics Supabase's /auth/v1 (password login, user lookup) and proxies /rest/v1 to PostgREST.
const http = require('http'), crypto = require('crypto');
const SECRET = 'super-secret-jwt-key-for-local-e2e-only-0123456789';
const USERS = { 'owner@example.test': 'a0000000-0000-0000-0000-000000000001', 'manager@example.test': 'a0000000-0000-0000-0000-000000000002', 'staff@example.test': 'a0000000-0000-0000-0000-000000000003', 'other@example.test': 'a0000000-0000-0000-0000-000000000004' };
const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
const sign = (p) => { const h = b64({ alg: 'HS256', typ: 'JWT' }), b = b64(p); return `${h}.${b}.${crypto.createHmac('sha256', SECRET).update(`${h}.${b}`).digest('base64url')}`; };
const verify = (t) => { try { const [h, b, s] = t.split('.'); if (crypto.createHmac('sha256', SECRET).update(`${h}.${b}`).digest('base64url') !== s) return null; const p = JSON.parse(Buffer.from(b, 'base64url')); return p.exp > Date.now() / 1000 ? p : null; } catch { return null; } };
const userObj = (id, email) => ({ id, aud: 'authenticated', role: 'authenticated', email, app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' });
const json = (res, code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/auth/v1/token') { let d = ''; req.on('data', (c) => d += c); req.on('end', () => {
    const { email, password } = JSON.parse(d || '{}'); const id = USERS[email];
    if (!id || password !== 'pw') return json(res, 400, { error: 'invalid_grant', error_description: 'Invalid login credentials' });
    const now = Math.floor(Date.now() / 1000), tok = sign({ sub: id, role: 'authenticated', aud: 'authenticated', email, iat: now, exp: now + 3600 });
    json(res, 200, { access_token: tok, token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: 'rt-' + id, user: userObj(id, email) }); }); return; }
  if (u.pathname === '/auth/v1/user') { const p = verify((req.headers.authorization || '').slice(7)); return p ? json(res, 200, userObj(p.sub, p.email)) : json(res, 401, { message: 'invalid' }); }
  if (u.pathname === '/auth/v1/logout') { res.writeHead(204); return res.end(); }
  if (u.pathname.startsWith('/rest/v1/')) {
    const headers = { ...req.headers, host: '127.0.0.1:3001' }; delete headers.apikey;
    const p = http.request({ host: '127.0.0.1', port: 3001, path: req.url.replace('/rest/v1', ''), method: req.method, headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
    p.on('error', () => json(res, 502, {})); return req.pipe(p); }
  json(res, 404, { error: 'not mocked: ' + u.pathname });
}).listen(54321, () => console.log('gateway up'));
