'use strict';

const crypto = require('crypto');
const { cmd, getJson, setJson, mgetJson } = require('./redis');
const { keys } = require('./keys');
const { listTelegramSubscribers } = require('./users');
const { sendTelegramMessage, isTelegramConfigured } = require('./telegram');
const { badRequest, HttpError } = require('./errors');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function newBroadcastId() {
  return `bc_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
}

function normalizeText(text) {
  const value = String(text || '').trim();
  if (value.length < 1) throw badRequest('Pesan broadcast tidak boleh kosong.');
  if (value.length > 3900) throw badRequest('Pesan broadcast maksimal 3900 karakter.');
  return value;
}

async function updateRecord(id, patch) {
  const record = await getJson(keys.broadcastRecord(id));
  if (!record) return null;
  const next = { ...record, ...patch, updatedAt: Date.now() };
  await setJson(keys.broadcastRecord(id), next, 30 * 86400);
  return next;
}

async function enqueueBroadcast({ text, actor = null }) {
  if (!isTelegramConfigured()) {
    throw new HttpError(
      503,
      'TELEGRAM_NOT_CONFIGURED',
      'Telegram belum dikonfigurasi. Isi TELEGRAM_BOT_TOKEN dan TELEGRAM_WEBHOOK_SECRET.'
    );
  }
  const message = normalizeText(text);
  const subscribers = await listTelegramSubscribers(2000);
  if (!subscribers.length) {
    throw badRequest('Belum ada user Telegram yang terhubung. Minta user mengirim /link <api-key> ke bot.');
  }
  const id = newBroadcastId();
  const createdAt = Date.now();
  const record = {
    id,
    textPreview: message.slice(0, 180),
    total: subscribers.length,
    sent: 0,
    failed: 0,
    status: 'queued',
    createdAt,
    updatedAt: createdAt,
    actor: actor ? { id: actor.id, username: actor.username } : null
  };
  await setJson(keys.broadcastRecord(id), record, 30 * 86400);
  await cmd('LPUSH', keys.broadcastHistory(), id);
  await cmd('LTRIM', keys.broadcastHistory(), 0, 49);

  const jobs = subscribers.map((subscriber) =>
    JSON.stringify({
      broadcastId: id,
      chatId: subscriber.chatId,
      userId: subscriber.userId,
      username: subscriber.username,
      text: message,
      createdAt
    })
  );
  for (let i = 0; i < jobs.length; i += 50) {
    const chunk = jobs.slice(i, i + 50);
    await cmd('RPUSH', keys.broadcastQueue(), ...chunk);
  }
  return { id, total: subscribers.length, record };
}

async function processBroadcastQueue({ limit = 20 } = {}) {
  const safeLimit = Math.max(1, Math.min(50, Number(limit) || 20));
  if (!isTelegramConfigured()) {
    throw new HttpError(503, 'TELEGRAM_NOT_CONFIGURED', 'Telegram belum dikonfigurasi.');
  }
  const counts = new Map();
  let processed = 0;
  let sent = 0;
  let failed = 0;
  const failures = [];

  for (let i = 0; i < safeLimit; i += 1) {
    const raw = await cmd('RPOP', keys.broadcastQueue());
    if (!raw) break;
    let job;
    try {
      job = JSON.parse(raw);
    } catch {
      failed += 1;
      continue;
    }
    processed += 1;
    const stat = counts.get(job.broadcastId) || { sent: 0, failed: 0 };
    try {
      await sendTelegramMessage(job.chatId, job.text);
      await cmd('INCR', keys.broadcastSent());
      sent += 1;
      stat.sent += 1;
    } catch (error) {
      await cmd('INCR', keys.broadcastFailed());
      failed += 1;
      stat.failed += 1;
      if (failures.length < 10) {
        failures.push({ chatId: job.chatId, error: String(error.message || error).slice(0, 200) });
      }
    }
    counts.set(job.broadcastId, stat);
    await sleep(35);
  }

  for (const [broadcastId, stat] of counts.entries()) {
    const record = await getJson(keys.broadcastRecord(broadcastId));
    if (!record) continue;
    const nextSent = Number(record.sent || 0) + stat.sent;
    const nextFailed = Number(record.failed || 0) + stat.failed;
    const done = nextSent + nextFailed >= record.total;
    await updateRecord(broadcastId, {
      sent: nextSent,
      failed: nextFailed,
      status: done ? (nextFailed > 0 ? 'partial' : 'completed') : 'sending'
    });
  }

  const remaining = Number(await cmd('LLEN', keys.broadcastQueue())) || 0;
  return { processed, sent, failed, remaining, failures };
}

async function getBroadcastOverview() {
  const [queueLength, sent, failed, ids] = await Promise.all([
    cmd('LLEN', keys.broadcastQueue()),
    cmd('GET', keys.broadcastSent()),
    cmd('GET', keys.broadcastFailed()),
    cmd('LRANGE', keys.broadcastHistory(), 0, 29)
  ]);
  const records = await mgetJson((ids || []).map((id) => keys.broadcastRecord(id)));
  return {
    queueLength: Number(queueLength) || 0,
    sent: Number(sent) || 0,
    failed: Number(failed) || 0,
    history: records.filter(Boolean)
  };
}

async function clearBroadcastQueue() {
  const length = Number(await cmd('LLEN', keys.broadcastQueue())) || 0;
  await cmd('DEL', keys.broadcastQueue());
  return length;
}

module.exports = {
  enqueueBroadcast,
  processBroadcastQueue,
  getBroadcastOverview,
  clearBroadcastQueue,
  normalizeText
};
