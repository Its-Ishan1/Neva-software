/** @type {import('next').NextConfig} */
// Content-Security-Policy: blocks foreign scripts, framing, plugins and form posts to other sites.
// 'unsafe-inline' is required by Next.js's own inline bootstrap scripts; 'unsafe-eval' only in dev.
const isProd = process.env.NODE_ENV === 'production';
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isProd ? '' : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'" + (isProd ? '' : ' ws: http:'),
  "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ');
const securityHeaders = [
  { key: 'Content-Security-Policy', value: csp },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
];
export default {
  poweredByHeader: false,
  // staleTimes: reuse already-visited pages for 30s so back/forward and repeat clicks feel instant (actions still refresh immediately).
  experimental: { serverActions: { bodySizeLimit: '11mb' }, staleTimes: { dynamic: 30, static: 180 } },
  async headers() { return [{ source: '/:path*', headers: securityHeaders }]; },
};
