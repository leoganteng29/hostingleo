'use strict';

const crypto = require('crypto');
const { apiHandler } = require('../../lib/http');
const { getCronSecret } = require('../../lib/env');
const { processBroadcastQueue } = require('../../lib/broadcast');
const { isTelegramConfigured } = require('../../lib/telegram');
const { HttpError } = require('../../lib/errors');

function secretMatches(provided, expected) {
  if (!provided || !expected) return false;
  const a = Buffer.from(String(provided));
  const b = Buffer.from(String(expected));
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function providedSecret(req) {
  const direct = req.headers['x-cron-secret'];
  if (direct) return String(direct);
  const auth = String(req.headers.authorization || '');
  if (/^Bearer\s+/i.test(auth)) return auth.replace(/^Bearer\s+/i, '').trim();
  return '';
}

module.exports = apiHandler(
  async (req, res, ctx) => {
    const expected = getCronSecret();
    if (!secretMatches(providedSecret(req), expected)) {
      throw new HttpError(401, 'INVALID_CRON_SECRET', 'Secret cron tidak valid.');
    }
    if (!isTelegramConfigured()) {
      ctx.success({
        skipped: true,
        reason: 'Telegram belum dikonfigurasi.',
        ranAt: new Date().toISOString()
      });
      return;
    }
    const result = await processBroadcastQueue({ limit: 40 });
    ctx.success({ ...result, ranAt: new Date().toISOString() });
  },
  {
    methods: ['GET', 'POST'],
    cors: 'none',
    rateLimit: { bucket: 'cron-broadcast', limit: 12, windowSeconds: 60 },
    trackStats: false,
    logRequest: true
  }
);
