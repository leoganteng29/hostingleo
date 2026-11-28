'use strict';

const { apiHandler } = require('../../lib/http');
const { createPaste } = require('../../lib/pastes');
const { getLimits, hashIdentifier } = require('../../lib/env');
const { badRequest, tooLarge } = require('../../lib/errors');
const { trackTool, logEvent } = require('../../lib/logs');

function decodeBase64(value) {
  const raw = String(value || '').trim();
  if (!raw) return null;
  if (!/^[A-Za-z0-9+/=\s]+$/.test(raw)) throw badRequest('Konten base64 tidak valid.');
  try {
    return Buffer.from(raw.replace(/\s+/g, ''), 'base64');
  } catch {
    throw badRequest('Konten base64 tidak valid.');
  }
}

module.exports = apiHandler(
  async (req, res, ctx) => {
    const body = await ctx.readJson(getLimits().apiBody);
    const limits = getLimits();
    let buffer;
    if (typeof body.content === 'string' && body.content.length > 0) {
      buffer = Buffer.from(body.content, 'utf8');
    } else if (typeof body.contentBase64 === 'string' && body.contentBase64.length > 0) {
      buffer = decodeBase64(body.contentBase64);
    } else {
      throw badRequest('Konten paste wajib diisi.');
    }
    if (!buffer || !buffer.length) throw badRequest('Konten paste kosong.');
    if (buffer.length > limits.pasteSize) {
      throw tooLarge(`Ukuran paste maksimal ${limits.pasteSize} byte.`);
    }
    const result = await createPaste({
      buffer,
      filename: body.filename || 'snippet.txt',
      language: body.language,
      contentType: body.contentType,
      expiry: body.expiry || '7d',
      password: body.password || '',
      source: 'web',
      req
    });
    await trackTool('paste').catch(() => {});
    await logEvent({
      level: 'info',
      event: 'paste.create',
      message: `Paste dibuat: ${result.public.id}`,
      ipHash: hashIdentifier(ctx.ip),
      requestId: ctx.reqId,
      meta: {
        pasteId: result.public.id,
        filename: result.public.filename,
        size: result.public.size,
        expiry: result.public.expiryLabel,
        password: result.public.hasPassword
      }
    });
    ctx.success({ paste: result.public }, 201);
  },
  {
    methods: ['POST'],
    cors: 'public',
    rateLimit: {
      bucket: 'paste-public',
      limit: getLimits().publicPasteRate,
      windowSeconds: 60
    }
  }
);
