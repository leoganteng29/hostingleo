'use strict';

const crypto = require('crypto');
const { cmd } = require('./redis');
const { keys } = require('./keys');
const { hashIdentifier } = require('./env');
const { rateLimited } = require('./errors');

function safeId(value) {
  return crypto
    .createHash('sha256')
    .update(String(value || 'anonymous'))
    .digest('hex')
    .slice(0, 32);
}

async function enforceRateLimit({ bucket, identifier, limit, windowSeconds }) {
  if (!bucket || !Number.isFinite(limit) || limit <= 0) {
    return { limit: 0, remaining: 0, reset: Math.ceil(Date.now() / 1000) };
  }
  const windowSec = Math.max(1, Number(windowSeconds) || 60);
  const rawKey = keys.rateLimit(bucket, safeId(identifier || hashIdentifier('anonymous')));
  const count = Number(await cmd('INCR', rawKey));
  if (count === 1) {
    await cmd('EXPIRE', rawKey, windowSec);
  }
  let ttl = Number(await cmd('TTL', rawKey));
  if (!Number.isFinite(ttl) || ttl < 0) ttl = windowSec;
  const reset = Math.ceil(Date.now() / 1000) + ttl;
  if (count > limit) {
    throw rateLimited(
      `Terlalu banyak permintaan. Coba lagi dalam ${Math.max(1, ttl)} detik.`,
      ttl
    );
  }
  return {
    limit,
    remaining: Math.max(0, limit - count),
    reset
  };
}

async function clearRateLimit({ bucket, identifier }) {
  if (!bucket) return;
  const rawKey = keys.rateLimit(bucket, safeId(identifier || 'anonymous'));
  await cmd('DEL', rawKey);
}

function rateLimitHeaders(info) {
  if (!info || !info.limit) return {};
  return {
    'X-RateLimit-Limit': String(info.limit),
    'X-RateLimit-Remaining': String(info.remaining),
    'X-RateLimit-Reset': String(info.reset)
  };
}

module.exports = { enforceRateLimit, clearRateLimit, rateLimitHeaders, safeId };
