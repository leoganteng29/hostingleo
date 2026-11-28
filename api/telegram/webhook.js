'use strict';

const crypto = require('crypto');
const { apiHandler } = require('../../lib/http');
const { getTelegramConfig, ConfigError } = require('../../lib/env');
const { handleTelegramUpdate } = require('../../lib/telegram-bot');
const { HttpError } = require('../../lib/errors');

function secretMatches(provided, expected) {
  if (!provided || !expected) return false;
  const a = Buffer.from(String(provided));
  const b = Buffer.from(String(expected));
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

module.exports = apiHandler(
  async (req, res, ctx) => {
    const cfg = getTelegramConfig();
    if (!cfg.webhookSecret) {
      throw new ConfigError('TELEGRAM_WEBHOOK_SECRET belum diisi.', 'TELEGRAM_WEBHOOK_SECRET');
    }
    const provided = req.headers['x-telegram-bot-api-secret-token'];
    if (!secretMatches(provided, cfg.webhookSecret)) {
      throw new HttpError(401, 'INVALID_WEBHOOK_SECRET', 'Secret webhook Telegram tidak valid.');
    }
    const update = await ctx.readJson(2 * 1024 * 1024);
    const result = await handleTelegramUpdate(update, req);
    ctx.success(result);
  },
  {
    methods: ['POST'],
    cors: 'none',
    csrf: false,
    trackStats: false,
    logRequest: false
  }
);
