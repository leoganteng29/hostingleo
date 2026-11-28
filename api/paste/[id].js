'use strict';

const { apiHandler } = require('../../lib/http');
const { getPasteById, getPasteContent, publicPaste, verifyPastePassword } = require('../../lib/pastes');
const { enforceRateLimit, rateLimitHeaders } = require('../../lib/rate-limit');
const { getClientIp } = require('../../lib/env');
const { HttpError, notFound, badRequest } = require('../../lib/errors');

function isTextType(contentType) {
  return (
    /^text\//i.test(contentType || '') ||
    /^(application\/(json|javascript|xml|x-httpd-php)|image\/svg\+xml)/i.test(contentType || '')
  );
}

function checkPassword(req, meta, bodyPassword) {
  if (!meta.passwordHash) return true;
  const provided =
    (bodyPassword !== undefined && String(bodyPassword)) ||
    String(req.headers['x-paste-password'] || '');
  if (!provided) {
    throw new HttpError(401, 'PASSWORD_REQUIRED', 'Paste ini dilindungi password.');
  }
  if (!verifyPastePassword(meta, provided)) {
    throw new HttpError(401, 'INVALID_PASSWORD', 'Password paste salah.');
  }
  return true;
}

module.exports = apiHandler(
  async (req, res, ctx) => {
    const id = String(req.query.id || '');
    if (!id) throw badRequest('ID paste wajib diisi.');
    const meta = await getPasteById(id);
    if (!meta) throw notFound('Paste tidak ditemukan atau sudah kedaluwarsa.');

    if (req.method === 'GET') {
      if (req.query.raw === '1' || req.query.raw === 'true') {
        checkPassword(req, meta);
        let content;
        try {
          content = await getPasteContent(meta);
        } catch {
          throw new HttpError(
            410,
            'PASTE_CONTENT_UNAVAILABLE',
            'Konten paste sudah tidak tersedia di storage.'
          );
        }
        const text = isTextType(meta.contentType);
        const download = req.query.download === '1';
        res.statusCode = 200;
        res.setHeader(
          'Content-Type',
          text ? 'text/plain; charset=utf-8' : 'application/octet-stream'
        );
        res.setHeader(
          'Content-Disposition',
          `${download || !text ? 'attachment' : 'inline'}; filename="${meta.filename.replace(/["\\]/g, '')}"`
        );
        res.setHeader('Content-Length', String(content.buffer.length));
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
        res.setHeader('Cache-Control', 'private, no-store, max-age=0');
        res.end(content.buffer);
        return;
      }
      ctx.success({ paste: publicPaste(meta, req) });
      return;
    }

    const unlockRate = await enforceRateLimit({
      bucket: 'paste-unlock',
      identifier: getClientIp(req),
      limit: 20,
      windowSeconds: 60
    });
    for (const [name, value] of Object.entries(rateLimitHeaders(unlockRate))) {
      res.setHeader(name, value);
    }
    const body = await ctx.readJson(65536);
    checkPassword(req, meta, body.password);
    let content;
    try {
      content = await getPasteContent(meta);
    } catch (error) {
      throw new HttpError(
        410,
        'PASTE_CONTENT_UNAVAILABLE',
        'Konten paste sudah tidak tersedia di storage.'
      );
    }
    const text = isTextType(meta.contentType);
    ctx.success({
      paste: publicPaste(meta, req),
      encoding: text ? 'utf8' : 'binary',
      content: text ? content.buffer.toString('utf8') : null,
      contentBase64: text ? null : content.buffer.toString('base64'),
      downloadUrl: `${ctx.baseUrl}/api/paste/${meta.id}?raw=1&download=1`
    });
  },
  {
    methods: ['GET', 'POST'],
    cors: 'none',
    rateLimit: { bucket: 'paste-read', limit: 90, windowSeconds: 60 }
  }
);
