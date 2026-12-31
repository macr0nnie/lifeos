import type { NextConfig } from 'next';

const api = process.env.API_URL ?? 'http://localhost:4000';

const config: NextConfig = {
  output: 'standalone',
  agentRules: false, // `next dev` would add an AGENTS.md to every branch
  // Zod brings its error messages in 50 languages to every page; only English is used, and that one is loaded by itself.
  turbopack: { resolveAlias: { '../locales/index.cjs': './lib/no-locales.ts' } },
  // An upload on its way to Google Drive can take longer than the usual 30 seconds.
  experimental: { proxyTimeout: 150_000, agentUpgrade: false },
  // The browser only ever talks to this site; /api/v1 is forwarded to the API server.
  // Forms may also post to GitHub: that is how it makes the app for Settings → Connections.
  // Pages only; the API sets its own headers (helmet), and file previews their own CSP.
  async headers() {
    return [{
      source: '/((?!api/).*)',
      headers: [
        { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self' https://github.com; object-src 'none'" },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'no-referrer' },
      ],
    }];
  },
  async rewrites() {
    return [{ source: '/api/v1/:path*', destination: `${api}/api/v1/:path*` }];
  },
};

export default config;
