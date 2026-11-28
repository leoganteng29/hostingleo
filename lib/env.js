'use strict';

const crypto = require('crypto');

class ConfigError extends Error {
  constructor(message, variable) {
    super(message);
    this.name = 'ConfigError';
    this.code = 'CONFIG_ERROR';
    this.variable = variable;
    this.status = 503;
  }
}

function read(name, fallback = '') {
  const value = process.env[name];
  if (value === undefined || value === null) return fallback;
  return String(value).trim();
}

function readInt(name, fallback, min, max) {
  const raw = read(name);
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value)) return fallback;
  if (typeof min === 'number' && value < min) return min;
  if (typeof max === 'number' && value > max) return max;
  return value;
}

function requireValue(name, options = {}) {
  const value = read(name);
  if (!value) {
    throw new ConfigError(`Environment variable ${name} belum diisi.`, name);
  }
  if (options.min && value.length < options.min) {
    throw new ConfigError(
      `Environment variable ${name} minimal ${options.min} karakter.`,
      name
    );
  }
  return value;
}

function getJwtSecret() {
  return requireValue('JWT_SECRET', { min: 32 });
}

function getSessionTtlHours() {
  return readInt('SESSION_TTL_HOURS', 12, 1, 168);
}

function getRedisConfig() {
  const url = read('UPSTASH_REDIS_REST_URL');
  const token = read('UPSTASH_REDIS_REST_TOKEN');
  if (!url && !token) return null;
  if (!url || !token) {
    throw new ConfigError(
      'UPSTASH_REDIS_REST_URL dan UPSTASH_REDIS_REST_TOKEN harus diisi berpasangan.'
    );
  }
  if (!/^https:\/\//i.test(url) && !/^http:\/\/localhost/i.test(url)) {
    throw new ConfigError('UPSTASH_REDIS_REST_URL harus menggunakan HTTPS.');
  }
  return { url: url.replace(/\/+$/, ''), token };
}

function useMemoryStore() {
  if (read('NEXUS_MEMORY_STORE') === '1') return true;
  if (read('NEXUS_MEMORY_STORE') === '0') return false;
  try {
    const redis = getRedisConfig();
    if (redis) return false;
  } catch {
    return false;
  }
  return process.env.NODE_ENV !== 'production';
}

function getBlobToken() {
  return read('BLOB_READ_WRITE_TOKEN');
}

function getBlobApiUrl() {
  return read('VERCEL_BLOB_API_URL', 'https://vercel.com/api/blob');
}

function isBlobConfigured() {
  return Boolean(getBlobToken());
}

function getBaseUrl(req) {
  const explicit = read('PUBLIC_BASE_URL');
  if (explicit) return explicit.replace(/\/+$/, '');

  const vercelHost =
    read('VERCEL_PROJECT_PRODUCTION_URL') || read('VERCEL_URL');
  if (vercelHost) {
    const normalized = vercelHost.startsWith('http')
      ? vercelHost
      : `https://${vercelHost}`;
    return normalized.replace(/\/+$/, '');
  }

  if (req && req.headers) {
    const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
      .split(',')[0]
      .trim();
    const host = String(
      req.headers['x-forwarded-host'] || req.headers.host || ''
    )
      .split(',')[0]
      .trim();
    if (host) {
      const proto =
        forwardedProto || (/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host) ? 'http' : 'https');
      return `${proto}://${host}`.replace(/\/+$/, '');
    }
  }

  return 'http://localhost:3000';
}

function getAllowedOrigins() {
  const raw = read('ALLOWED_ORIGINS');
  if (!raw) return [];
  return raw
    .split(',')
    .map((value) => value.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

function getToolTimeoutMs() {
  return readInt('TOOL_TIMEOUT_MS', 15000, 1000, 25000);
}

function getLimits() {
  return {
    toolInput: readInt('MAX_TOOL_INPUT_BYTES', 262144, 1024, 1048576),
    pasteSize: readInt('MAX_PASTE_SIZE_BYTES', 2097152, 1024, 4194304),
    apiBody: readInt('MAX_API_BODY_BYTES', 4718592, 1024, 4718592),
    loginAttempts: readInt('LOGIN_MAX_ATTEMPTS', 5, 3, 20),
    loginWindowSeconds: readInt('LOGIN_WINDOW_SECONDS', 900, 60, 86400),
    publicToolRate: readInt('PUBLIC_TOOL_RATE_PER_MIN', 40, 5, 500),
    publicPasteRate: readInt('PUBLIC_PASTE_RATE_PER_MIN', 12, 2, 200),
    apiKeyRate: readInt('API_KEY_RATE_PER_MIN', 90, 5, 1000),
    pastePasswordMin: 4,
    pastePasswordMax: 128,
    licenseDailyLimit: readInt('LICENSE_DEFAULT_DAILY_LIMIT', 250, 1, 100000),
    licenseMaxFileSize: readInt('LICENSE_DEFAULT_MAX_FILE_SIZE', 1048576, 1024, 4194304),
    logRetentionDays: readInt('LOG_RETENTION_DAYS', 30, 1, 365),
    logMaxEntries: readInt('LOG_MAX_ENTRIES', 1200, 100, 10000),
    alertThreshold: readInt('ALERT_ERROR_THRESHOLD', 5, 1, 100),
    alertWindowSeconds: readInt('ALERT_WINDOW_SECONDS', 600, 60, 86400)
  };
}

function getTelegramConfig() {
  return {
    token: read('TELEGRAM_BOT_TOKEN'),
    webhookSecret: read('TELEGRAM_WEBHOOK_SECRET'),
    adminChatId: read('TELEGRAM_ADMIN_CHAT_ID'),
    apiBase: read('TELEGRAM_API_BASE', 'https://api.telegram.org').replace(/\/+$/, '')
  };
}

function getWhatsAppSecret() {
  return requireValue('WA_WEBHOOK_SECRET', { min: 16 });
}

function getCronSecret() {
  return requireValue('CRON_SECRET', { min: 16 });
}

function getAdminBootstrap() {
  return {
    username: read('ADMIN_USERNAME', 'owner').toLowerCase(),
    passwordHash: read('ADMIN_PASSWORD_HASH')
  };
}

function getKeyPrefix() {
  const raw = read('NEXUS_KEY_PREFIX', 'nexus');
  const safe = raw.replace(/[^a-zA-Z0-9:_-]/g, '').slice(0, 40);
  return safe || 'nexus';
}

function getLogAlertChatId() {
  return read('TELEGRAM_ADMIN_CHAT_ID');
}

function getEnvHealth() {
  return {
    redis: Boolean(read('UPSTASH_REDIS_REST_URL') && read('UPSTASH_REDIS_REST_TOKEN')),
    blob: Boolean(getBlobToken()),
    jwt: Boolean(read('JWT_SECRET') && read('JWT_SECRET').length >= 32),
    admin: Boolean(read('ADMIN_USERNAME') && read('ADMIN_PASSWORD_HASH')),
    telegram: Boolean(read('TELEGRAM_BOT_TOKEN') && read('TELEGRAM_WEBHOOK_SECRET')),
    telegramAdmin: Boolean(read('TELEGRAM_ADMIN_CHAT_ID')),
    whatsapp: Boolean(read('WA_WEBHOOK_SECRET')),
    cron: Boolean(read('CRON_SECRET')),
    memoryMode: useMemoryStore()
  };
}

function hashIdentifier(value) {
  return crypto
    .createHash('sha256')
    .update(String(value || 'unknown'))
    .digest('hex')
    .slice(0, 24);
}

function getClientIp(req) {
  if (!req) return '0.0.0.0';
  const forwarded = String(req.headers['x-forwarded-for'] || '')
    .split(',')[0]
    .trim();
  const real = String(req.headers['x-real-ip'] || '').trim();
  const socket = req.socket && req.socket.remoteAddress ? req.socket.remoteAddress : '';
  const ip = forwarded || real || socket || '0.0.0.0';
  return ip.replace(/^::ffff:/, '').slice(0, 64);
}

module.exports = {
  ConfigError,
  read,
  readInt,
  requireValue,
  getJwtSecret,
  getSessionTtlHours,
  getRedisConfig,
  useMemoryStore,
  getBlobToken,
  getBlobApiUrl,
  isBlobConfigured,
  getBaseUrl,
  getAllowedOrigins,
  getToolTimeoutMs,
  getLimits,
  getTelegramConfig,
  getWhatsAppSecret,
  getCronSecret,
  getAdminBootstrap,
  getKeyPrefix,
  getLogAlertChatId,
  getEnvHealth,
  hashIdentifier,
  getClientIp
};
