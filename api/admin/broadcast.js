'use strict';

const { apiHandler } = require('../../lib/http');
const { requireSession } = require('../../lib/auth');
const { countTelegramSubscribers } = require('../../lib/users');
const {
  enqueueBroadcast,
  processBroadcastQueue,
  getBroadcastOverview,
  clearBroadcastQueue
} = require('../../lib/broadcast');
const { getBotStatus } = require('../../lib/telegram');
const { logEvent } = require('../../lib/logs');
const { hashIdentifier } = require('../../lib/env');

module.exports = apiHandler(
  async (req, res, ctx) => {
    const actor = await requireSession(req, ['owner', 'admin']);

    if (req.method === 'GET') {
      const [overview, subscribers, bot] = await Promise.all([
        getBroadcastOverview(),
        countTelegramSubscribers(),
        getBotStatus()
      ]);
      ctx.success({ ...overview, subscribers, bot });
      return;
    }

    if (req.method === 'POST') {
      const body = await ctx.readJson(65536);
      const result = await enqueueBroadcast({ text: body.text, actor });
      let processResult = null;
      if (body.processNow !== false) {
        try {
          processResult = await processBroadcastQueue({ limit: 10 });
        } catch (error) {
          processResult = { error: error.message };
        }
      }
      await logEvent({
        level: 'info',
        event: 'admin.broadcast.enqueue',
        message: `Broadcast masuk antrean (${result.total} penerima)`,
        actor,
        ipHash: hashIdentifier(ctx.ip),
        requestId: ctx.reqId,
        meta: {
          broadcastId: result.id,
          total: result.total,
          processedNow: processResult ? processResult.processed || 0 : 0
        }
      });
      const overview = await getBroadcastOverview();
      ctx.success(
        {
          broadcastId: result.id,
          total: result.total,
          processResult,
          queueLength: overview.queueLength
        },
        201
      );
      return;
    }

    if (req.method === 'DELETE') {
      if (actor.role !== 'owner') {
        const { forbidden } = require('../../lib/errors');
        throw forbidden('Hanya owner yang dapat mengosongkan antrean broadcast.');
      }
      const removed = await clearBroadcastQueue();
      await logEvent({
        level: 'warn',
        event: 'admin.broadcast.clear',
        message: `Antrean broadcast dikosongkan (${removed} pesan)`,
        actor,
        ipHash: hashIdentifier(ctx.ip),
        requestId: ctx.reqId
      });
      ctx.success({ removed });
    }
  },
  {
    methods: ['GET', 'POST', 'DELETE'],
    cors: 'admin',
    csrf: true,
    rateLimit: { bucket: 'admin-broadcast', limit: 30, windowSeconds: 60 }
  }
);
