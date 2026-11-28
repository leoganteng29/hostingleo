'use strict';

const crypto = require('crypto');
const { getLimits, getLogAlertChatId } = require('./env');
const { cmd, getJson, setJson, mgetJson, incrementWithTtl, pipeline } = require('./redis');
const { keys } = require('./keys');

const LEVELS = new Set(['debug', 'info', 'warn', 'error']);
const TOOL_NAMES = [
  'obfuscate-js',
  'obfuscate-html',
  'obfuscate-python',
  'minify',
  'beautify',
  'encrypt',
  'paste',
  'hash'
];

function utcDate(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function newLogId() {
  return `log_${Date.now().toString(36)}_${crypto.randomBytes(6).toString('hex')}`;
}

function truncate(value, max = 500) {
  const text = String(value === undefined || value === null ? '' : value);
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function sanitizeMeta(value, depth = 0) {
  if (depth > 4) return '[depth-limit]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return truncate(value, 800);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) return value.slice(0, 30).map((item) => sanitizeMeta(item, depth + 1));
  if (typeof value === 'object') {
    const output = {};
    for (const [key, item] of Object.entries(value).slice(0, 40)) {
      if (/password|secret|token|authorization|api[-_]?key|hash/i.test(key)) {
        output[key] = '[redacted]';
      } else {
        output[key] = sanitizeMeta(item, depth + 1);
      }
    }
    return output;
  }
  return String(value);
}

async function maybeAlert({ level, event, message, meta }) {
  if (level !== 'error') return;
  const limits = getLimits();
  const chatId = getLogAlertChatId();
  if (!chatId) return;
  const windowMs = limits.alertWindowSeconds * 1000;
  const bucket = Math.floor(Date.now() / windowMs);
  const errorKey = keys.alertErrors(bucket);
  const count = Number(await cmd('INCR', errorKey));
  if (count === 1) await cmd('EXPIRE', errorKey, limits.alertWindowSeconds * 2);
  if (count < limits.alertThreshold) return;
  const sentKey = keys.alertSent(bucket);
  const firstAlert = await cmd('SET', sentKey, '1', 'NX', 'EX', limits.alertWindowSeconds * 2);
  if (!firstAlert) return;
  try {
    const { sendTelegramMessage } = require('./telegram');
    await sendTelegramMessage(
      chatId,
      [
        '🚨 NEXUS ALERT',
        `${count} error dalam ${Math.round(limits.alertWindowSeconds / 60)} menit.`,
        `Event: ${truncate(event, 120)}`,
        `Pesan: ${truncate(message, 500)}`,
        meta && meta.path ? `Path: ${truncate(meta.path, 160)}` : '',
        `Waktu: ${new Date().toISOString()}`
      ]
        .filter(Boolean)
        .join('\n')
    );
  } catch (error) {
    console.warn('[nexus] gagal mengirim alert Telegram:', error.message);
  }
}

async function logEvent({
  level = 'info',
  event = 'event',
  message = '',
  actor = null,
  ipHash = null,
  requestId = null,
  meta = null
}) {
  const safeLevel = LEVELS.has(level) ? level : 'info';
  const id = newLogId();
  const createdAt = Date.now();
  const entry = {
    id,
    level: safeLevel,
    event: truncate(event, 100),
    message: truncate(message, 700),
    actor: actor
      ? typeof actor === 'string'
        ? truncate(actor, 120)
        : {
            id: truncate(actor.id || '', 80),
            username: truncate(actor.username || '', 80),
            role: truncate(actor.role || '', 20)
          }
      : null,
    ipHash: ipHash ? truncate(ipHash, 64) : null,
    requestId: requestId ? truncate(requestId, 80) : null,
    meta: meta ? sanitizeMeta(meta) : null,
    createdAt
  };

  try {
    const ttl = getLimits().logRetentionDays * 86400;
    await setJson(keys.log(id), entry, ttl);
    await cmd('ZADD', keys.logsIndex(), createdAt, id);
    await cmd('ZREMRANGEBYRANK', keys.logsIndex(), 0, -(getLimits().logMaxEntries + 1));
    await maybeAlert({ level: safeLevel, event: entry.event, message: entry.message, meta: entry.meta });
    return entry;
  } catch (error) {
    console.warn('[nexus] log gagal disimpan:', error.message);
    return null;
  }
}

async function logRequest({
  method,
  path,
  status,
  durationMs,
  ipHash,
  requestId,
  errorCode,
  errorMessage
}) {
  const level = status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info';
  return logEvent({
    level,
    event: 'http.request',
    message: `${method || 'GET'} ${path || '/'} → ${status || 500}`,
    ipHash,
    requestId,
    meta: {
      method,
      path,
      status,
      durationMs,
      errorCode: errorCode || undefined,
      errorMessage: errorMessage || undefined
    }
  });
}

async function trackRequest() {
  const ttl = 40 * 86400;
  return incrementWithTtl(keys.requestStats(utcDate()), ttl);
}

async function trackTool(tool) {
  if (!TOOL_NAMES.includes(tool)) return null;
  return cmd('HINCRBY', keys.toolStats(), tool, 1);
}

async function getToolUsage() {
  const values = await pipeline(TOOL_NAMES.map((tool) => ['HGET', keys.toolStats(), tool]));
  return TOOL_NAMES.map((tool, index) => ({
    tool,
    count: Number(values[index] || 0)
  }));
}

async function getRequestSeries(days = 7) {
  const safeDays = Math.max(1, Math.min(31, Number(days) || 7));
  const dates = [];
  for (let i = safeDays - 1; i >= 0; i -= 1) {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() - i);
    dates.push(utcDate(date));
  }
  const values = await pipeline(dates.map((date) => ['GET', keys.requestStats(date)]));
  return dates.map((date, index) => ({
    date,
    requests: Number(values[index] || 0)
  }));
}

async function getRequestsToday() {
  return Number((await cmd('GET', keys.requestStats(utcDate()))) || 0);
}

async function listLogs({ level = '', search = '', limit = 100 } = {}) {
  const safeLimit = Math.max(1, Math.min(200, Number(limit) || 100));
  const ids = await cmd('ZREVRANGE', keys.logsIndex(), 0, Math.max(199, safeLimit * 2 - 1));
  const entries = await mgetJson((ids || []).map((id) => keys.log(id)));
  const searchText = String(search || '').trim().toLowerCase();
  return entries
    .filter(Boolean)
    .filter((entry) => {
      if (level && entry.level !== level) return false;
      if (!searchText) return true;
      return (
        String(entry.message || '').toLowerCase().includes(searchText) ||
        String(entry.event || '').toLowerCase().includes(searchText) ||
        String(entry.actor && entry.actor.username ? entry.actor.username : '')
          .toLowerCase()
          .includes(searchText) ||
        String(entry.requestId || '').toLowerCase().includes(searchText)
      );
    })
    .slice(0, safeLimit);
}

async function getLogById(id) {
  return getJson(keys.log(String(id)));
}

async function clearLogs() {
  const ids = await cmd('ZRANGE', keys.logsIndex(), 0, -1);
  if (ids && ids.length) {
    await cmd('DEL', ...ids.map((id) => keys.log(id)));
  }
  await cmd('DEL', keys.logsIndex());
  return Array.isArray(ids) ? ids.length : 0;
}

async function cleanupLogs(maxAgeDays) {
  const days = Math.max(1, Number(maxAgeDays) || getLimits().logRetentionDays);
  const cutoff = Date.now() - days * 86400000;
  const ids = await cmd('ZRANGEBYSCORE', keys.logsIndex(), '-inf', cutoff, 'LIMIT', 0, 300);
  if (ids && ids.length) {
    await cmd('DEL', ...ids.map((id) => keys.log(id)));
    await cmd('ZREM', keys.logsIndex(), ...ids);
  }
  return ids ? ids.length : 0;
}

async function logCount() {
  return Number(await cmd('ZCARD', keys.logsIndex())) || 0;
}

module.exports = {
  utcDate,
  logEvent,
  logRequest,
  trackRequest,
  trackTool,
  getToolUsage,
  getRequestSeries,
  getRequestsToday,
  listLogs,
  getLogById,
  clearLogs,
  cleanupLogs,
  logCount,
  TOOL_NAMES
};
