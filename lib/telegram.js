'use strict';

const { getTelegramConfig, getBaseUrl, ConfigError } = require('./env');
const { getJson, setJson, cmd } = require('./redis');
const { keys } = require('./keys');

function config() {
  const value = getTelegramConfig();
  return value;
}

function isTelegramConfigured() {
  const cfg = config();
  return Boolean(cfg.token && cfg.webhookSecret);
}

function ensureToken() {
  const cfg = config();
  if (!cfg.token) {
    throw new ConfigError('TELEGRAM_BOT_TOKEN belum diisi.', 'TELEGRAM_BOT_TOKEN');
  }
  return cfg;
}

async function telegramRequest(method, payload = {}, options = {}) {
  const cfg = ensureToken();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs || 12000);
  try {
    let body;
    const headers = {};
    if (options.form) {
      body = payload;
    } else {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(payload);
    }
    const response = await fetch(`${cfg.apiBase}/bot${cfg.token}/${method}`, {
      method: 'POST',
      headers,
      body,
      signal: controller.signal
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data || data.ok !== true) {
      const description =
        data && data.description ? String(data.description).slice(0, 300) : `HTTP ${response.status}`;
      throw new Error(`Telegram API: ${description}`);
    }
    return data.result;
  } finally {
    clearTimeout(timer);
  }
}

function splitMessage(text, max = 3900) {
  const value = String(text || '');
  if (value.length <= max) return [value];
  const chunks = [];
  let rest = value;
  while (rest.length > max) {
    let cut = rest.lastIndexOf('\n', max);
    if (cut < max * 0.5) cut = rest.lastIndexOf(' ', max);
    if (cut < max * 0.5) cut = max;
    chunks.push(rest.slice(0, cut));
    rest = rest.slice(cut).trimStart();
  }
  if (rest) chunks.push(rest);
  return chunks;
}

async function sendTelegramMessage(chatId, text, extra = {}) {
  if (!chatId) return null;
  const chunks = splitMessage(text);
  let last = null;
  for (const chunk of chunks) {
    last = await telegramRequest('sendMessage', {
      chat_id: String(chatId),
      text: chunk,
      disable_web_page_preview: true,
      ...extra
    });
  }
  return last;
}

async function sendTelegramDocument(chatId, buffer, filename, caption = '') {
  const cfg = ensureToken();
  if (!buffer || !buffer.length) throw new Error('File kosong.');
  if (typeof FormData !== 'function' || typeof Blob !== 'function') {
    throw new Error('Runtime ini tidak mendukung upload FormData.');
  }
  const form = new FormData();
  form.append('chat_id', String(chatId));
  form.append(
    'document',
    new Blob([buffer], { type: 'application/octet-stream' }),
    String(filename || 'nexus-output.bin').slice(0, 120)
  );
  if (caption) form.append('caption', String(caption).slice(0, 1000));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    const response = await fetch(`${cfg.apiBase}/bot${cfg.token}/sendDocument`, {
      method: 'POST',
      body: form,
      signal: controller.signal
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data || data.ok !== true) {
      const description =
        data && data.description ? String(data.description).slice(0, 300) : `HTTP ${response.status}`;
      throw new Error(`Telegram API: ${description}`);
    }
    return data.result;
  } finally {
    clearTimeout(timer);
  }
}

async function answerCallbackQuery(callbackQueryId, text = '') {
  return telegramRequest('answerCallbackQuery', {
    callback_query_id: callbackQueryId,
    text: String(text).slice(0, 200),
    show_alert: false
  });
}

async function getTelegramFile(fileId) {
  return telegramRequest('getFile', { file_id: fileId });
}

async function downloadTelegramFile(filePath) {
  const cfg = ensureToken();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    const response = await fetch(
      `${cfg.apiBase}/file/bot${cfg.token}/${String(filePath).replace(/^\/+/, '')}`,
      { signal: controller.signal }
    );
    if (!response.ok) throw new Error(`Download file Telegram gagal (HTTP ${response.status}).`);
    const buffer = Buffer.from(await response.arrayBuffer());
    return buffer;
  } finally {
    clearTimeout(timer);
  }
}

async function getMe() {
  return telegramRequest('getMe');
}

async function getWebhookInfo() {
  return telegramRequest('getWebhookInfo');
}

async function setWebhook(req, options = {}) {
  const cfg = ensureToken();
  if (!cfg.webhookSecret || cfg.webhookSecret.length < 16) {
    throw new ConfigError(
      'TELEGRAM_WEBHOOK_SECRET minimal 16 karakter.',
      'TELEGRAM_WEBHOOK_SECRET'
    );
  }
  const baseUrl = options.baseUrl || getBaseUrl(req);
  const url = `${baseUrl}/api/telegram/webhook`;
  const result = await telegramRequest('setWebhook', {
    url,
    secret_token: cfg.webhookSecret,
    allowed_updates: ['message', 'callback_query'],
    drop_pending_updates: Boolean(options.dropPendingUpdates)
  });
  await cmd('DEL', keys.botStatusCache());
  return { result, url };
}

async function deleteWebhook(req) {
  const result = await telegramRequest('deleteWebhook', {
    drop_pending_updates: Boolean(req && req.query && req.query.drop === '1')
  });
  await cmd('DEL', keys.botStatusCache());
  return result;
}

async function getBotStatus({ force = false } = {}) {
  const cfg = config();
  if (!cfg.token) {
    return {
      configured: false,
      online: false,
      username: null,
      webhookUrl: null,
      pendingUpdates: 0,
      lastError: 'TELEGRAM_BOT_TOKEN belum diisi.',
      checkedAt: Date.now()
    };
  }
  if (!force) {
    const cached = await getJson(keys.botStatusCache()).catch(() => null);
    if (cached && cached.checkedAt && Date.now() - cached.checkedAt < 30000) return cached;
  }
  try {
    const [me, webhook] = await Promise.all([getMe(), getWebhookInfo()]);
    const status = {
      configured: true,
      online: Boolean(me && me.is_bot),
      username: me ? me.username || null : null,
      name: me ? [me.first_name, me.last_name].filter(Boolean).join(' ') : null,
      webhookUrl: webhook && webhook.url ? webhook.url : null,
      pendingUpdates: webhook && webhook.pending_update_count ? webhook.pending_update_count : 0,
      lastError: webhook && webhook.last_error_message ? webhook.last_error_message : null,
      lastErrorAt: webhook && webhook.last_error_date ? webhook.last_error_date * 1000 : null,
      checkedAt: Date.now()
    };
    await setJson(keys.botStatusCache(), status, 60).catch(() => {});
    return status;
  } catch (error) {
    const status = {
      configured: true,
      online: false,
      username: null,
      webhookUrl: null,
      pendingUpdates: 0,
      lastError: error.message,
      checkedAt: Date.now()
    };
    await setJson(keys.botStatusCache(), status, 30).catch(() => {});
    return status;
  }
}

async function sendAdminTest(chatId) {
  const target = chatId || config().adminChatId;
  if (!target) {
    throw new Error('TELEGRAM_ADMIN_CHAT_ID belum diisi.');
  }
  return sendTelegramMessage(
    target,
    `✅ NEXUS CODE HUB aktif.\nWaktu: ${new Date().toISOString()}\nWebhook siap menerima update.`
  );
}

module.exports = {
  isTelegramConfigured,
  telegramRequest,
  sendTelegramMessage,
  sendTelegramDocument,
  answerCallbackQuery,
  getTelegramFile,
  downloadTelegramFile,
  getMe,
  getWebhookInfo,
  setWebhook,
  deleteWebhook,
  getBotStatus,
  sendAdminTest,
  splitMessage
};
