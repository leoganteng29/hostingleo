'use strict';

const { apiHandler } = require('../../lib/http');
const { requireSession } = require('../../lib/auth');
const { listLogs, clearLogs, logCount, logEvent } = require('../../lib/logs');
const { hashIdentifier } = require('../../lib/env');
const { forbidden } = require('../../lib/errors');

module.exports = apiHandler(
  async (req, res, ctx) => {
    const actor = await requireSession(req, ['owner', 'admin']);

    if (req.method === 'GET') {
      const logs = await listLogs({
        level: req.query.level || '',
        search: req.query.q || '',
        limit: req.query.limit || 100
      });
      const count = await logCount();
      ctx.success({ logs, count });
      return;
    }

    if (req.method === 'DELETE') {
      if (actor.role !== 'owner') throw forbidden('Hanya owner yang dapat menghapus log.');
      const removed = await clearLogs();
      await logEvent({
        level: 'warn',
        event: 'admin.logs.clear',
        message: `Log dibersihkan (${removed} entri)`,
        actor,
        ipHash: hashIdentifier(ctx.ip),
        requestId: ctx.reqId
      });
      ctx.success({ removed });
    }
  },
  {
    methods: ['GET', 'DELETE'],
    cors: 'admin',
    csrf: true,
    rateLimit: { bucket: 'admin-logs', limit: 120, windowSeconds: 60 }
  }
);
