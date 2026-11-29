'use strict';

const crypto = require('crypto');
const { apiHandler } = require('../../lib/http');
const { getWhatsAppSecret, getLimits, getClientIp, hashIdentifier } = require('../../lib/env');
const { enforceRateLimit, rateLimitHeaders } = require('../../lib/rate-limit');
const { processTool, normalizeLanguage, languageFromFilename, extensionForLanguage } = require('../../lib/tools');
const { createPaste } = require('../../lib/pastes');
const { badRequest, HttpError } = require('../../lib/errors');
const { logEvent, trackTool } = require('../../lib/logs');

function secretMatches(provided, expected) {
  if (!provided || !expected) return false;
  const a = Buffer.from(String(provided));
  const b = Buffer.from(String(expected));
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function providedSecret(req) {
  const direct = req.headers['x-wa-secret'] || req.headers['x-webhook-secret'];
  if (direct) return String(direct);
  const auth = String(req.headers.authorization || '');
  if (/^Bearer\s+/i.test(auth)) return auth.replace(/^Bearer\s+/i, '').trim();
  return '';
}

function unwrapPayload(body) {
  if (Array.isArray(body.messages) && body.messages.length) {
    const item = body.messages[0];
    const message = item.message || {};
    const text =
      message.conversation ||
      (message.extendedTextMessage && message.extendedTextMessage.text) ||
      (message.imageMessage && message.imageMessage.caption) ||
      (message.documentMessage && message.documentMessage.caption) ||
      '';
    return {
      from: item.key && item.key.remoteJid ? item.key.remoteJid : '',
      text: String(text || ''),
      action: '',
      filename:
        (message.documentMessage && message.documentMessage.fileName) || 'whatsapp-file.bin',
      mimeType:
        (message.documentMessage && message.documentMessage.mimetype) ||
        'application/octet-stream',
      base64: ''
    };
  }
  const payload = body.data && typeof body.data === 'object' ? body.data : body;
  const rawText =
    payload.text ||
    payload.message ||
    (payload.message && typeof payload.message === 'object' ? payload.message.conversation : '') ||
    '';
  return {
    from: String(payload.from || payload.sender || payload.chatId || payload.jid || ''),
    text: typeof rawText === 'object' ? JSON.stringify(rawText) : String(rawText),
    action: String(payload.action || '').toLowerCase(),
    filename: String(payload.filename || payload.fileName || 'whatsapp-file.txt'),
    mimeType: String(payload.mimeType || payload.mimetype || 'application/octet-stream'),
    base64: String(payload.base64 || (payload.document && payload.document.base64) || '')
  };
}

function replyHelp() {
  return `NEXUS WA GATEWAY
Perintah:
/help — bantuan
/id — ID pengirim
/hash <teks> — hash SHA-256
/b64 <teks> — encode base64
/unb64 <teks> — decode base64

Kirim JSON dengan field action (obfuscate|minify|host), text atau base64, dan filename untuk memproses file.`;
}

function decodeBase64(value) {
  const raw = String(value || '').replace(/\s+/g, '');
  if (!raw) return null;
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(raw)) throw badRequest('Base64 tidak valid.');
  return Buffer.from(raw, 'base64');
}

module.exports = apiHandler(
  async (req, res, ctx) => {
    const expected = getWhatsAppSecret();
    if (!secretMatches(providedSecret(req), expected)) {
      throw new HttpError(401, 'INVALID_WA_SECRET', 'Secret WhatsApp tidak valid.');
    }

    const body = await ctx.readJson(getLimits().apiBody);
    const incoming = unwrapPayload(body);
    const sender = incoming.from || getClientIp(req);
    const rate = await enforceRateLimit({
      bucket: 'wa-sender',
      identifier: sender,
      limit: 30,
      windowSeconds: 60
    });
    for (const [name, value] of Object.entries(rateLimitHeaders(rate))) {
      res.setHeader(name, value);
    }

    const text = incoming.text.trim();
    let reply = '';
    let document = null;

    try {
      if (/^\/help\b/i.test(text) || !text && !incoming.base64 && !incoming.action) {
        reply = replyHelp();
      } else if (/^\/id\b/i.test(text)) {
        reply = `ID: ${sender}`;
      } else if (/^\/hash\s+/i.test(text)) {
        const value = text.replace(/^\/hash\s+/i, '');
        reply = crypto.createHash('sha256').update(value, 'utf8').digest('hex');
      } else if (/^\/b64\s+/i.test(text)) {
        reply = Buffer.from(text.replace(/^\/b64\s+/i, ''), 'utf8').toString('base64');
      } else if (/^\/unb64\s+/i.test(text)) {
        try {
          reply = Buffer.from(text.replace(/^\/unb64\s+/i, ''), 'base64').toString('utf8');
        } catch {
          throw badRequest('Base64 tidak valid.');
        }
      } else {
        let action = incoming.action;
        let code = text;
        if (/^\/obfuscate\b/i.test(text)) {
          action = 'obfuscate';
          code = text.replace(/^\/obfuscate\s*/i, '');
        } else if (/^\/minify\b/i.test(text)) {
          action = 'minify';
          code = text.replace(/^\/minify\s*/i, '');
        } else if (/^\/host\b/i.test(text)) {
          action = 'host';
          code = text.replace(/^\/host\s*/i, '');
        }

        if (!['obfuscate', 'minify', 'host'].includes(action)) {
          reply = replyHelp();
        } else {
          const filename = incoming.filename || 'whatsapp-code.txt';
          const language = normalizeLanguage(languageFromFilename(filename));
          let buffer = incoming.base64 ? decodeBase64(incoming.base64) : null;
          if (!buffer && code) buffer = Buffer.from(code, 'utf8');
          if (!buffer || !buffer.length) throw badRequest('Kirim text atau base64 untuk diproses.');
          if (buffer.length > (action === 'host' ? getLimits().pasteSize : getLimits().toolInput)) {
            throw badRequest('File melebihi batas ukuran.');
          }

          if (action === 'host') {
            const result = await createPaste({
              buffer,
              filename,
              language,
              contentType: incoming.mimeType,
              expiry: '7d',
              source: 'whatsapp',
              req
            });
            reply = `Link: ${result.public.url}\nRaw: ${result.public.rawUrl}\nBerlaku: ${result.public.expiryLabel}`;
            await trackTool('paste').catch(() => {});
          } else {
            if (!['javascript', 'html', 'python'].includes(language)) {
              throw badRequest('Format file harus .js, .html, atau .py.');
            }
            const result = await processTool({
              action,
              language,
              code: buffer.toString('utf8'),
              level: 'medium',
              options: { packer: false, antiCopy: false, layers: 2 }
            });
            const ext = extensionForLanguage(language);
            document = {
              filename: `${filename.replace(/\.[^.]+$/, '')}.${action === 'minify' ? 'min' : 'protected'}.${ext}`,
              mimeType: 'application/octet-stream',
              base64: Buffer.from(result.code, 'utf8').toString('base64')
            };
            reply = action === 'obfuscate' ? 'Obfuscate selesai.' : 'Minify selesai.';
            await trackTool(action === 'obfuscate' ? `obfuscate-${language === 'javascript' ? 'js' : language}` : 'minify').catch(() => {});
          }
        }
      }
    } catch (error) {
      const message = error instanceof HttpError ? error.message : 'Terjadi kesalahan saat memproses pesan.';
      reply = `[GAGAL] ${message}`;
      await logEvent({
        level: error instanceof HttpError ? 'warn' : 'error',
        event: 'wa.process.error',
        message: String(error.message || error),
        ipHash: hashIdentifier(ctx.ip),
        requestId: ctx.reqId,
        meta: { sender, action: incoming.action || null }
      });
      if (!(error instanceof HttpError)) console.error('[nexus] WA error:', error);
    }

    await logEvent({
      level: 'info',
      event: 'wa.incoming',
      message: `Pesan WhatsApp diproses dari ${sender}`,
      ipHash: hashIdentifier(ctx.ip),
      requestId: ctx.reqId,
      meta: {
        sender,
        action: incoming.action || null,
        hasDocument: Boolean(document),
        textLength: text.length
      }
    });

    ctx.success({
      from: sender,
      reply,
      document,
      gatewayNote: 'Endpoint ini mengembalikan balasan; pengiriman ke WhatsApp dilakukan oleh gateway/Baileys Anda.'
    });
  },
  {
    methods: ['POST'],
    cors: 'none',
    rateLimit: { bucket: 'wa-ip', limit: 120, windowSeconds: 60 }
  }
);
