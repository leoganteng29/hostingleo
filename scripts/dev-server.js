'use strict';

/**
 * Local development server yang meniru routing Vercel.
 * - Menyajikan folder public/ dengan clean URL.
 * - Menjalankan handler di api/ termasuk dynamic segment [id] dan catch-all.
 * - Memuat .env / .env.local secara sederhana tanpa dependency tambahan.
 *
 * Jalankan: npm run dev
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { URL } = require('url');

const ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const API_DIR = path.join(ROOT, 'server');
let PORT = Number(process.env.PORT || 3000);
let HOST = process.env.HOST || '0.0.0.0';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8'
};

const STATIC_REWRITES = [
  [/^\/$/, '/index.html'],
  [/^\/tools\/?$/, '/tools.html'],
  [/^\/hosting\/?$/, '/hosting.html'],
  [/^\/docs\/?$/, '/docs.html'],
  [/^\/login\/?$/, '/login.html'],
  [/^\/admin\/?$/, '/admin/index.html'],
  [/^\/admin\/users\/?$/, '/users.html'],
  [/^\/admin\/licenses\/?$/, '/licenses.html'],
  [/^\/admin\/broadcast\/?$/, '/broadcast.html'],
  [/^\/admin\/logs\/?$/, '/logs.html'],
  [/^\/admin\/[^.]*$/, '/admin/index.html'],
  [/^\/p\/[^/]+\/?$/, '/paste.html'],
  [/^\/p\/?$/, '/paste.html'],
  [/^\/404\/?$/, '/404.html']
];

function loadEnvFile(filename) {
  const full = path.join(ROOT, filename);
  if (!fs.existsSync(full)) return false;
  const content = fs.readFileSync(full, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;
    const [, name, rawValue] = match;
    if (process.env[name] !== undefined) continue;
    let value = rawValue;
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    } else {
      const hash = value.indexOf(' #');
      if (hash >= 0) value = value.slice(0, hash);
    }
    process.env[name] = value.replace(/\\n/g, '\n');
  }
  return true;
}

function prepareEnvironment() {
  loadEnvFile('.env.local');
  loadEnvFile('.env');
  PORT = Number(process.env.PORT || 3000);
  HOST = process.env.HOST || '0.0.0.0';
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    process.env.JWT_SECRET = crypto.randomBytes(48).toString('hex');
    console.warn('[dev] JWT_SECRET belum diisi — memakai secret sementara. Sesi hilang saat restart.');
  }
  if (!process.env.ADMIN_PASSWORD_HASH) {
    const password = `nexus-${crypto.randomBytes(6).toString('hex')}`;
    const salt = crypto.randomBytes(16).toString('base64');
    const digest = crypto.scryptSync(password, Buffer.from(salt, 'base64'), 32, {
      N: 16384, r: 8, p: 1, maxmem: 96 * 1024 * 1024
    }).toString('base64');
    process.env.ADMIN_PASSWORD_HASH = `scrypt$16384$8$1$${salt}$${digest}`;
    process.env.ADMIN_USERNAME = process.env.ADMIN_USERNAME || 'owner';
    console.warn(
      `[dev] ADMIN_PASSWORD_HASH belum diisi. Login sementara: ${process.env.ADMIN_USERNAME} / ${password}`
    );
  }
  if (!process.env.PUBLIC_BASE_URL) {
    process.env.PUBLIC_BASE_URL = `http://localhost:${PORT}`;
  }
  if (process.env.NODE_ENV === undefined) process.env.NODE_ENV = 'development';
}

function walkApiRoutes(dir, prefix = '') {
  const routes = [];
  if (!fs.existsSync(dir)) return routes;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      routes.push(...walkApiRoutes(full, `${prefix}/${entry.name}`));
      continue;
    }
    if (!entry.name.endsWith('.js')) continue;
    const base = entry.name.slice(0, -3);
    const segments = `${prefix}/${base}`.split('/').filter(Boolean);
    if (segments[segments.length - 1] === 'index') segments.pop();
    const params = [];
    let catchAll = null;
    let pattern = '^';
    for (const segment of segments) {
      const dynamic = /^\[([A-Za-z0-9_]+)\]$/.exec(segment);
      const rest = /^\[\.\.\.([A-Za-z0-9_]+)\]$/.exec(segment);
      if (rest) {
        catchAll = rest[1];
        pattern += '(?:/(.*))?';
        continue;
      }
      if (dynamic) {
        params.push(dynamic[1]);
        pattern += '/([^/]+)';
        continue;
      }
      pattern += `/${segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`;
    }
    pattern += '/?$';
    routes.push({
      file: full,
      regex: new RegExp(pattern),
      params,
      catchAll,
      segments: segments.length,
      isCatchAll: Boolean(catchAll)
    });
  }
  return routes;
}

const API_ROUTES = walkApiRoutes(API_DIR, '/api').sort((a, b) => {
  if (a.isCatchAll !== b.isCatchAll) return a.isCatchAll ? 1 : -1;
  return b.segments - a.segments;
});

function parseQuery(url) {
  const query = {};
  for (const [key, value] of url.searchParams.entries()) {
    if (query[key] === undefined) query[key] = value;
    else if (Array.isArray(query[key])) query[key].push(value);
    else query[key] = [query[key], value];
  }
  return query;
}

function matchApi(pathname) {
  for (const route of API_ROUTES) {
    const match = route.regex.exec(pathname);
    if (!match) continue;
    const query = {};
    route.params.forEach((name, index) => {
      query[name] = decodeURIComponent(match[index + 1] || '');
    });
    if (route.catchAll) {
      query[route.catchAll] = String(match[match.length - 1] || '')
        .split('/')
        .filter(Boolean)
        .map(decodeURIComponent);
    }
    return { route, query };
  }
  return null;
}

function securityHeaders(res, isApi) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  if (!isApi) {
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        "base-uri 'self'",
        "object-src 'none'",
        "frame-ancestors 'none'",
        "form-action 'self'",
        "script-src 'self' https://cdn.jsdelivr.net",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' https://fonts.gstatic.com data:",
        "img-src 'self' data: blob:",
        "connect-src 'self' https://cdn.jsdelivr.net",
        "worker-src 'self' blob:"
      ].join('; ')
    );
  }
}

function resolveStatic(pathname) {
  let pathnameDecoded;
  try {
    pathnameDecoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (pathnameDecoded.includes('\0')) return null;
  for (const [pattern, target] of STATIC_REWRITES) {
    if (pattern.test(pathnameDecoded)) {
      return path.join(PUBLIC_DIR, target.replace(/^\//, ''));
    }
  }
  let relative = pathnameDecoded.replace(/^\/+/, '');
  if (!relative) relative = 'index.html';
  const full = path.join(PUBLIC_DIR, relative);
  if (!full.startsWith(PUBLIC_DIR + path.sep) && full !== PUBLIC_DIR) return null;
  if (fs.existsSync(full) && fs.statSync(full).isDirectory()) {
    return path.join(full, 'index.html');
  }
  return full;
}

function sendFile(req, res, filePath) {
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    const notFound = path.join(PUBLIC_DIR, '404.html');
    if (fs.existsSync(notFound)) {
      res.statusCode = 404;
      res.setHeader('Content-Type', MIME['.html']);
      securityHeaders(res, false);
      res.end(fs.readFileSync(notFound));
    } else {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('404 — Not Found');
    }
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  const stats = fs.statSync(filePath);
  res.statusCode = 200;
  res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
  res.setHeader('Content-Length', String(stats.size));
  res.setHeader(
    'Cache-Control',
    filePath.startsWith(path.join(PUBLIC_DIR, 'assets'))
      ? 'public, max-age=3600'
      : 'no-cache, max-age=0'
  );
  securityHeaders(res, false);
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  const stream = fs.createReadStream(filePath);
  stream.on('error', () => { if (!res.headersSent) res.end('Gagal membaca file.'); else res.destroy(); });
  stream.pipe(res);
}

async function handleApi(req, res, url) {
  const matched = matchApi(url.pathname);
  if (!matched) {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(
      JSON.stringify({
        ok: false,
        data: null,
        error: { code: 'NOT_FOUND', message: 'Endpoint API tidak ditemukan.' }
      })
    );
    return;
  }
  req.query = { ...parseQuery(url), ...matched.query };
  securityHeaders(res, true);
  let handler;
  try {
    handler = require(matched.route.file);
  } catch (error) {
    console.error('[dev] gagal memuat route', matched.route.file, error);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(
      JSON.stringify({
        ok: false,
        data: null,
        error: { code: 'ROUTE_LOAD_ERROR', message: error.message }
      })
    );
    return;
  }
  try {
    await handler(req, res);
  } catch (error) {
    console.error('[dev] unhandled route error:', error);
    if (!res.writableEnded) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          ok: false,
          data: null,
          error: { code: 'INTERNAL_ERROR', message: error.message }
        })
      );
    }
  }
}

function createServer() {
  return http.createServer(async (req, res) => {
    const started = Date.now();
    let url;
    try {
      url = new URL(req.url || '/', `http://${req.headers.host || `localhost:${PORT}`}`);
    } catch {
      res.statusCode = 400;
      res.end('Bad Request');
      return;
    }
    try {
      if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
        await handleApi(req, res, url);
      } else if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.statusCode = 405;
        res.setHeader('Allow', 'GET, HEAD');
        res.end('Method Not Allowed');
      } else {
        const file = resolveStatic(url.pathname);
        if (!file) {
          res.statusCode = 400;
          res.end('Bad Request');
          return;
        }
        sendFile(req, res, file);
      }
    } catch (error) {
      console.error('[dev] request error:', error);
      if (!res.writableEnded) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.end('Internal Server Error');
      }
    } finally {
      if (process.env.NEXUS_DEV_LOG === '1') {
        console.log(`${req.method} ${url.pathname} → ${res.statusCode} (${Date.now() - started}ms)`);
      }
    }
  });
}

function start() {
  prepareEnvironment();
  const server = createServer();
  server.listen(PORT, HOST, () => {
    console.log(`NEXUS dev server: http://localhost:${PORT}`);
    console.log(`Routes: ${API_ROUTES.length} API handlers, public dir: ${PUBLIC_DIR}`);
    console.log('READY');
  });
  const shutdown = () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  return server;
}

if (require.main === module) start();

module.exports = { createServer, prepareEnvironment, loadEnvFile, API_ROUTES, matchApi };
