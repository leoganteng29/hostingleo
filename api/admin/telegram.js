'use strict';

const { apiHandler } = require('../../lib/http');
const { requireSession } = require('../../lib/auth');
const {
  getBotStatus,
  setWebhook,
  deleteWebhook,
  sendAdminTest,
  isTelegramConfigured
} = require('../../lib/telegram');
const { getBaseUrl } = require('../../lib/env');
const { badRequest } = require('../../lib/errors');
const { logEvent } = require('../../lib/logs');
const { hashIdentifier } = require('../../lib/env');

module.exports = apiHandler(
  async (req, res, ctx) => {
    const actor = await requireSession(req, ['owner', 'admin']);

    if (req.method === 'GET') {
      const status = await getBotStatus({ force: req.query.force === '1' });
      ctx.success({
        ...status,
        configured: isTelegramConfigured() || status.configured,
        expectedWebhookUrl: `${getBaseUrl(req)}/api/telegram/webhook`
      });
      return;
    }

    const body = await ctx.readJson(32768);
    const action = String(body.action || '').toLowerCase();
    if (!['set', 'delete', 'test', 'status'].includes(action)) {
      throw badRequest('Aksi Telegram tidak valid.');
    }

    if (action === 'set') {
      const result = await setWebhook(req, {
        dropPendingUpdates: Boolean(body.dropPendingUpdates)
      });
      await logEvent({
        level: 'info',
        event: 'admin.telegram.webhook.set',
        message: 'Webhook Telegram dipasang.',
        actor,
        ipHash: hashIdentifier(ctx.ip),
        requestId: ctx.reqId,
        meta: { url: result.url }
      });
      ctx.success({ webhookUrl: result.url, telegram: result.result });
      return;
    }

    if (action === 'delete') {
      const result = await deleteWebhook(req);
      await logEvent({
        level: 'warn',
        event: 'admin.telegram.webhook.delete',
        message: 'Webhook Telegram dihapus.',
        actor,
        ipHash: hashIdentifier(ctx.ip),
        requestId: ctx.reqId
      });
      ctx.success({ telegram: result });
      return;
    }

    if (action === 'test') {
      const result = await sendAdminTest(body.chatId);
      await logEvent({
        level: 'info',
        event: 'admin.telegram.test',
        message: 'Pesan uji Telegram dikirim.',
        actor,
        ipHash: hashIdentifier(ctx.ip),
        requestId: ctx.reqId
      });
      ctx.success({ sent: true, messageId: result && result.message_id });
      return;
    }

    ctx.success(await getBotStatus({ force: true }));
  },
  {
    methods: ['GET', 'POST'],
    cors: 'admin',
    csrf: true,
    rateLimit: { bucket: 'admin-telegram', limit: 30, windowSeconds: 60 }
  }
);
