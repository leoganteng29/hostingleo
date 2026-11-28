'use strict';

const { getKeyPrefix } = require('./env');

const PERMANENT_EXPIRY = 253402300799000; // 9999-12-31T23:59:59.999Z

function key(...parts) {
  return [getKeyPrefix(), ...parts.map((part) => String(part))].join(':');
}

const keys = {
  user: (id) => key('user', id),
  username: (username) => key('username', String(username).toLowerCase()),
  usersIndex: () => key('users', 'index'),
  license: (id) => key('license', id),
  apiKey: (hash) => key('apikey', hash),
  licensesIndex: () => key('licenses', 'index'),
  paste: (id) => key('paste', id),
  pastesIndex: () => key('pastes', 'index'),
  log: (id) => key('log', id),
  logsIndex: () => key('logs', 'index'),
  requestStats: (date) => key('stats', 'requests', date),
  toolStats: () => key('stats', 'tools'),
  licenseUsage: (licenseId, date) => key('usage', licenseId, date),
  rateLimit: (bucket, identifier) => key('rl', bucket, identifier),
  loginRateIp: (hash) => key('login', 'ip', hash),
  loginRateUser: (hash) => key('login', 'user', hash),
  broadcastQueue: () => key('broadcast', 'queue'),
  broadcastHistory: () => key('broadcast', 'history'),
  broadcastRecord: (id) => key('broadcast', 'record', id),
  broadcastSent: () => key('broadcast', 'sent'),
  broadcastFailed: () => key('broadcast', 'failed'),
  telegramSubscribers: () => key('tg', 'subscribers'),
  telegramUser: (chatId) => key('tg', 'user', chatId),
  telegramPending: (chatId) => key('tg', 'pending', chatId),
  botStatusCache: () => key('cache', 'bot-status'),
  localBlob: (token) => key('localblob', token),
  bootstrapLock: () => key('bootstrap', 'lock'),
  alertErrors: (bucket) => key('alert', 'errors', bucket),
  alertSent: (bucket) => key('alert', 'sent', bucket),
  waRate: (hash) => key('wa', 'rate', hash)
};

module.exports = { key, keys, PERMANENT_EXPIRY };
