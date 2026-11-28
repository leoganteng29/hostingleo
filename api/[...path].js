'use strict';

const { apiHandler } = require('../lib/http');
const { notFound } = require('../lib/errors');

const routes = [
  ['/api/admin/broadcast', require('../server/admin/broadcast.js')],
  ['/api/admin/licenses/:id', require('../server/admin/licenses/[id].js')],
  ['/api/admin/licenses', require('../server/admin/licenses/index.js')],
  ['/api/admin/logs', require('../server/admin/logs.js')],
  ['/api/admin/stats', require('../server/admin/stats.js')],
  ['/api/admin/telegram', require('../server/admin/telegram.js')],
  ['/api/admin/users/:id', require('../server/admin/users/[id].js')],
  ['/api/admin/users', require('../server/admin/users/index.js')],
  ['/api/auth/login', require('../server/auth/login.js')],
  ['/api/auth/logout', require('../server/auth/logout.js')],
  ['/api/auth/session', require('../server/auth/session.js')],
  ['/api/blob/:token', require('../server/blob/[token].js')],
  ['/api/cron/broadcast', require('../server/cron/broadcast.js')],
  ['/api/cron/cleanup', require('../server/cron/cleanup.js')],
  ['/api/docs', require('../server/docs.js')],
  ['/api/health', require('../server/health.js')],
  ['/api/paste/:id', require('../server/paste/[id].js')],
  ['/api/paste', require('../server/paste/index.js')],
  ['/api/qr', require('../server/qr.js')],
  ['/api/telegram/webhook', require('../server/telegram/webhook.js')],
  ['/api/tools/process', require('../server/tools/process.js')],
  ['/api/v1/encrypt', require('../server/v1/encrypt.js')],
  ['/api/v1/hash', require('../server/v1/hash.js')],
  ['/api/v1/minify', require('../server/v1/minify.js')],
  ['/api/v1/obfuscate', require('../server/v1/obfuscate.js')],
  ['/api/v1/paste', require('../server/v1/paste.js')],
  ['/api/wa/incoming', require('../server/wa/incoming.js')]
].map(([pattern, handler]) => {
  const names = [];
  const source = pattern
    .split('/')
    .map((part) => {
      if (part.startsWith(':')) {
        names.push(part.slice(1));
        return '([^/]+)';
      }
      return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('/');
  return { regex: new RegExp(`^${source}/?$`), names, handler };
});

const fallback = apiHandler(
  async () => {
    throw notFound('Endpoint API tidak ditemukan.');
  },
  {
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'PUT'],
    cors: 'public',
    trackStats: false,
    logRequest: false
  }
);

module.exports = function router(req, res) {
  const pathname = String(req.url || '/').split('?')[0];
  for (const route of routes) {
    const match = route.regex.exec(pathname);
    if (!match) continue;
    const query = req.query && typeof req.query === 'object' ? { ...req.query } : {};
    route.names.forEach((name, i) => {
      try {
        query[name] = decodeURIComponent(match[i + 1]);
      } catch (error) {
        query[name] = match[i + 1];
      }
    });
    req.query = query;
    return route.handler(req, res);
  }
  return fallback(req, res);
};
