'use strict';

const { getLimits, hashIdentifier } = require('./env');
const { keys } = require('./keys');
const { setJson, getJson, cmd } = require('./redis');
const {
  sendTelegramMessage,
  sendTelegramDocument,
  answerCallbackQuery,
  getTelegramFile,
  downloadTelegramFile
} = require('./telegram');
const {
  validateApiKey
} = require('./licenses');
const {
  linkTelegram,
  unlinkTelegram,
  getTelegramUser
} = require('./users');
const { processTool, languageFromFilename, extensionForLanguage } = require('./tools');
const { createPaste } = require('./pastes');
const { logEvent, trackTool } = require('./logs');
const { enforceRateLimit } = require('./rate-limit');
const { HttpError } = require('./errors');
const { safeFilename } = require('./storage');

const HELP_TEXT = `NEXUS CODE HUB — bot toolkit

Kirim file kode (.js/.html/.py/.css/.json) lalu pilih:
• Obfuscate — proteksi kode
• Minify — perkecil ukuran
• Hosting — dapatkan link + QR

Perintah:
/start — mulai
/help — bantuan
/id — lihat chat ID
/link <api-key> — hubungkan akun & lisensi
/unlink — putuskan akun
/status — status akun
/cancel — batalkan file tertunda

Batas file: 256 KB untuk obfuscate/minify, 2 MB untuk hosting.
Gunakan chat pribadi. Jangan pernah bagikan API key ke orang lain.`;

function parseCommand(text) {
  const value = String(text || '').trim();
  if (!value.startsWith('/')) return null;
  const match = /^\/([A-Za-z0-9_]+)(?:@[A-Za-z0-9_]+)?(?:\s+([\s\S]*))?$/.exec(value);
  if (!match) return null;
  return { command: match[1].toLowerCase(), args: (match[2] || '').trim() };
}

function isPrivate(message) {
  return Boolean(message && message.chat && message.chat.type === 'private');
}

function displayName(from) {
  if (!from) return 'pengguna';
  return [from.first_name, from.last_name].filter(Boolean).join(' ') || from.username || String(from.id);
}

function extractFile(message) {
  if (message.document) {
    return {
      fileId: message.document.file_id,
      filename: message.document.file_name || 'telegram-file.bin',
      mimeType: message.document.mime_type || 'application/octet-stream',
      fileSize: Number(message.document.file_size) || 0
    };
  }
  if (Array.isArray(message.photo) && message.photo.length) {
    const photo = message.photo[message.photo.length - 1];
    return {
      fileId: photo.file_id,
      filename: 'photo.jpg',
      mimeType: 'image/jpeg',
      fileSize: Number(photo.file_size) || 0
    };
  }
  return null;
}

function keyboardForFile(file) {
  const language = languageFromFilename(file.filename);
  const rows = [];
  if (['javascript', 'html', 'python'].includes(language)) {
    rows.push([
      { text: '🔒 Obfuscate', callback_data: 'nx:obfuscate' },
      { text: '✂️ Minify', callback_data: 'nx:minify' }
    ]);
  }
  rows.push([{ text: '🔗 Hosting + QR', callback_data: 'nx:host' }]);
  return { inline_keyboard: rows };
}

async function safeReply(chatId, text, extra) {
  try {
    await sendTelegramMessage(chatId, text, extra);
  } catch (error) {
    console.warn('[nexus] gagal membalas Telegram:', error.message);
  }
}

async function rateLimitChat(chatId) {
  try {
    await enforceRateLimit({
      bucket: 'telegram-chat',
      identifier: String(chatId),
      limit: 20,
      windowSeconds: 60
    });
    return true;
  } catch (error) {
    if (error instanceof HttpError && error.status === 429) {
      await safeReply(chatId, 'Terlalu banyak permintaan. Tunggu sebentar lalu coba lagi.');
      return false;
    }
    throw error;
  }
}

async function handleLink(chatId, message, apiKey) {
  if (!apiKey) {
    await safeReply(chatId, 'Format: /link <api-key>\nAPI key dibuat dari Dashboard → Licenses.');
    return;
  }
  try {
    const { license, user } = await validateApiKey(apiKey);
    await linkTelegram(user.id, chatId);
    await safeReply(
      chatId,
      `✅ Akun terhubung.\nUser: ${user.username}\nLisensi: ${license.name}\nBatas harian: ${license.dailyLimit} request\n\nBroadcast admin sekarang dapat dikirim ke chat ini.`
    );
    await logEvent({
      level: 'info',
      event: 'telegram.link',
      message: `Telegram terhubung ke ${user.username}`,
      actor: user,
      meta: { chatId: String(chatId), licenseId: license.id }
    });
  } catch (error) {
    await safeReply(
      chatId,
      '❌ API key tidak valid, sudah kedaluwarsa, atau akun diblokir. Periksa kembali key dari dashboard.'
    );
    await logEvent({
      level: 'warn',
      event: 'telegram.link.failed',
      message: 'Percobaan link Telegram gagal.',
      meta: { chatId: String(chatId) }
    });
  }
}

async function handleStatus(chatId) {
  const user = await getTelegramUser(chatId);
  if (!user) {
    await safeReply(chatId, 'Chat ini belum terhubung ke akun. Gunakan /link <api-key>.');
    return;
  }
  await safeReply(
    chatId,
    `👤 User: ${user.username}\nRole: ${user.role}\nChat ID: ${chatId}\nStatus: ${user.banned ? 'diblokir' : 'aktif'}\n\nGunakan /unlink untuk memutuskan koneksi.`
  );
}

async function processPendingFile({ chatId, from, file, action, req }) {
  const limits = getLimits();
  const maxSize =
    action === 'host' ? Math.min(limits.pasteSize, 4 * 1024 * 1024) : limits.toolInput;
  if (file.fileSize && file.fileSize > maxSize) {
    await safeReply(
      chatId,
      `File terlalu besar. Batas untuk aksi ini adalah ${Math.round(maxSize / 1024)} KB.`
    );
    return;
  }
  await safeReply(chatId, '⏳ Memproses file…');
  let buffer;
  try {
    const info = await getTelegramFile(file.fileId);
    if (!info || !info.file_path) throw new Error('file_path tidak tersedia.');
    buffer = await downloadTelegramFile(info.file_path);
  } catch (error) {
    await safeReply(chatId, `Gagal mengunduh file dari Telegram: ${error.message}`);
    return;
  }
  if (buffer.length > maxSize) {
    await safeReply(
      chatId,
      `File terlalu besar (${Math.round(buffer.length / 1024)} KB). Batas ${Math.round(maxSize / 1024)} KB.`
    );
    return;
  }

  const linkedUser = await getTelegramUser(chatId).catch(() => null);
  const actor = linkedUser || {
    id: String(chatId),
    username: from && from.username ? from.username : displayName(from),
    role: 'telegram'
  };
  const language = languageFromFilename(file.filename);

  try {
    if (action === 'host') {
      const result = await createPaste({
        buffer,
        filename: file.filename,
        language,
        contentType: file.mimeType,
        expiry: '7d',
        source: 'telegram',
        createdBy: linkedUser ? linkedUser.id : null,
        req
      });
      await safeReply(
        chatId,
        `🔗 Link hosting dibuat.\n\n${result.public.url}\n\nRaw: ${result.public.rawUrl}\nBerlaku: ${result.public.expiryLabel}\nQR: ${result.public.qrUrl}`
      );
      await trackTool('paste').catch(() => {});
      await logEvent({
        level: 'info',
        event: 'telegram.host',
        message: `Hosting dari Telegram: ${result.public.id}`,
        actor,
        meta: { chatId: String(chatId), pasteId: result.public.id, bytes: buffer.length }
      });
      return;
    }

    if (!['javascript', 'html', 'python'].includes(language)) {
      await safeReply(
        chatId,
        'Format file belum didukung untuk aksi ini. Gunakan .js, .html, atau .py.'
      );
      return;
    }
    if (action === 'obfuscate') {
      const result = await processTool({
        action: 'obfuscate',
        language,
        code: buffer.toString('utf8'),
        level: 'medium',
        options: { packer: false, antiCopy: false, layers: 2 }
      });
      const ext = extensionForLanguage(language);
      const outputName = `${safeFilename(file.filename).replace(/\.[^.]+$/, '')}.protected.${ext}`;
      await sendTelegramDocument(
        chatId,
        Buffer.from(result.code, 'utf8'),
        outputName,
        `🔒 Obfuscate selesai — ${Math.round(result.outputBytes / 1024)} KB`
      );
      await trackTool(language === 'javascript' ? 'obfuscate-js' : `obfuscate-${language}`).catch(() => {});
      await logEvent({
        level: 'info',
        event: 'telegram.obfuscate',
        message: `Obfuscate dari Telegram (${language})`,
        actor,
        meta: { chatId: String(chatId), bytes: buffer.length, outputBytes: result.outputBytes }
      });
      return;
    }

    if (action === 'minify') {
      if (!['javascript', 'html', 'python'].includes(language)) {
        await safeReply(chatId, 'Minify bot mendukung .js, .html, dan .py.');
        return;
      }
      const result = await processTool({
        action: 'minify',
        language,
        code: buffer.toString('utf8')
      });
      const ext = extensionForLanguage(language);
      const outputName = `${safeFilename(file.filename).replace(/\.[^.]+$/, '')}.min.${ext}`;
      await sendTelegramDocument(
        chatId,
        Buffer.from(result.code, 'utf8'),
        outputName,
        `✂️ Minify selesai — ${result.inputBytes}B → ${result.outputBytes}B`
      );
      await trackTool('minify').catch(() => {});
      await logEvent({
        level: 'info',
        event: 'telegram.minify',
        message: `Minify dari Telegram (${language})`,
        actor,
        meta: { chatId: String(chatId), bytes: buffer.length, outputBytes: result.outputBytes }
      });
    }
  } catch (error) {
    const message =
      error instanceof HttpError ? error.message : 'Terjadi kesalahan saat memproses file.';
    await safeReply(chatId, `❌ ${message}`);
    await logEvent({
      level: 'error',
      event: 'telegram.process.error',
      message: `Bot gagal memproses file: ${error.message}`,
      actor,
      meta: { chatId: String(chatId), action, filename: file.filename }
    });
    if (!(error instanceof HttpError)) console.error('[nexus] bot process error:', error);
  }
}

async function handleMessage(message, req) {
  if (!isPrivate(message)) {
    await safeReply(message.chat.id, 'Bot ini hanya menerima perintah di chat pribadi.');
    return;
  }
  const chatId = message.chat.id;
  if (!(await rateLimitChat(chatId))) return;
  const text = message.text || message.caption || '';
  const command = parseCommand(text);
  const from = message.from || {};

  if (command) {
    const cmdName = command.command;
    if (cmdName === 'start') {
      await safeReply(
        chatId,
        `Halo ${displayName(from)} 👋\n\n${HELP_TEXT}`
      );
      return;
    }
    if (cmdName === 'help') {
      await safeReply(chatId, HELP_TEXT);
      return;
    }
    if (cmdName === 'id') {
      await safeReply(chatId, `Chat ID: ${chatId}\nUser ID: ${from.id || '-'}`);
      return;
    }
    if (cmdName === 'link') {
      await handleLink(chatId, message, command.args);
      return;
    }
    if (cmdName === 'unlink') {
      const user = await getTelegramUser(chatId);
      if (!user) {
        await safeReply(chatId, 'Chat ini belum terhubung ke akun.');
        return;
      }
      await unlinkTelegram(user.id);
      await safeReply(chatId, '🔓 Akun diputuskan dari chat ini.');
      await logEvent({
        level: 'warn',
        event: 'telegram.unlink',
        message: `Telegram diputuskan dari ${user.username}`,
        actor: user,
        meta: { chatId: String(chatId) }
      });
      return;
    }
    if (cmdName === 'status') {
      await handleStatus(chatId);
      return;
    }
    if (cmdName === 'cancel') {
      await cmd('DEL', keys.telegramPending(chatId));
      await safeReply(chatId, 'File tertunda dibatalkan.');
      return;
    }
    if (['obfuscate', 'minify', 'host'].includes(cmdName)) {
      await safeReply(
        chatId,
        `Kirim file lalu tambahkan caption /${cmdName}, atau kirim file tanpa caption lalu pilih tombol aksi.`
      );
      return;
    }
    await safeReply(chatId, `Perintah /${cmdName} tidak dikenal.\n\n${HELP_TEXT}`);
    return;
  }

  const file = extractFile(message);
  if (!file) {
    await safeReply(chatId, `Kirim file kode untuk memulai, atau ketik /help.\n\n${HELP_TEXT}`);
    return;
  }

  const captionCommand = parseCommand(message.caption || '');
  if (captionCommand && ['obfuscate', 'minify', 'host'].includes(captionCommand.command)) {
    await processPendingFile({
      chatId,
      from,
      file,
      action: captionCommand.command,
      req
    });
    return;
  }

  const pending = {
    ...file,
    chatId: String(chatId),
    userId: String(from.id || ''),
    username: from.username || null,
    createdAt: Date.now()
  };
  await setJson(keys.telegramPending(chatId), pending, 900);
  await safeReply(
    chatId,
    `📎 File diterima: ${file.filename}\nUkuran: ${file.fileSize ? Math.round(file.fileSize / 1024) : '?'} KB\n\nPilih aksi:`,
    { reply_markup: keyboardForFile(file) }
  );
}

async function handleCallback(callbackQuery, req) {
  const message = callbackQuery.message;
  if (!message || !message.chat) return;
  const chatId = message.chat.id;
  if (!(await rateLimitChat(chatId))) {
    await answerCallbackQuery(callbackQuery.id, 'Terlalu banyak permintaan.').catch(() => {});
    return;
  }
  await answerCallbackQuery(callbackQuery.id, 'Memproses…').catch(() => {});
  const data = String(callbackQuery.data || '');
  if (!data.startsWith('nx:')) {
    await safeReply(chatId, 'Aksi tidak dikenal.');
    return;
  }
  const action = data.slice(3);
  if (!['obfuscate', 'minify', 'host'].includes(action)) {
    await safeReply(chatId, 'Aksi tidak dikenal.');
    return;
  }
  const pending = await getJson(keys.telegramPending(chatId));
  if (!pending || !pending.fileId) {
    await safeReply(chatId, 'File sudah kedaluwarsa. Kirim ulang file.');
    return;
  }
  if (pending.userId && callbackQuery.from && String(callbackQuery.from.id) !== pending.userId) {
    await safeReply(chatId, 'File ini bukan milik Anda.');
    return;
  }
  await cmd('DEL', keys.telegramPending(chatId));
  await processPendingFile({
    chatId,
    from: callbackQuery.from || {},
    file: pending,
    action,
    req
  });
}

async function handleTelegramUpdate(update, req) {
  try {
    if (update && update.callback_query) {
      await handleCallback(update.callback_query, req);
      return { handled: true, type: 'callback_query' };
    }
    if (update && update.message) {
      await handleMessage(update.message, req);
      return { handled: true, type: 'message' };
    }
    return { handled: false, type: 'ignored' };
  } catch (error) {
    console.error('[nexus] telegram update error:', error);
    await logEvent({
      level: 'error',
      event: 'telegram.update.error',
      message: `Error webhook Telegram: ${error.message}`,
      meta: { updateType: update && update.update_id ? 'update' : 'unknown' }
    });
    const chatId =
      (update && update.message && update.message.chat && update.message.chat.id) ||
      (update &&
        update.callback_query &&
        update.callback_query.message &&
        update.callback_query.message.chat &&
        update.callback_query.message.chat.id);
    if (chatId) await safeReply(chatId, '❌ Terjadi kesalahan internal. Coba lagi nanti.');
    return { handled: false, type: 'error' };
  }
}

module.exports = {
  handleTelegramUpdate,
  HELP_TEXT,
  parseCommand,
  extractFile
};
