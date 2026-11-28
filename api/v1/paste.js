'use strict';

const { apiHandler } = require('../../lib/http');
const { startApiOperation } = require('../../lib/api-auth');
const { createPaste } = require('../../lib/pastes');
const { getLimits, hashIdentifier } = require('../../lib/env');
const { badRequest } = require('../../lib/errors');
const { logEvent, trackTool } = require('../../lib/logs');

function decodeBase64(value) {
  const raw = String(value || '').replace(/\s+/g, '');
  if (!raw) return null;
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(raw)) throw badRequest('Base64 tidak valid.');
  return Buffer.from(raw, 'base64');
}

module.exports = apiHandler(
  async (req, res, ctx) => {
    const body = await ctx.readJson(getLimits().apiBody);
    let buffer;
    if (typeof body.content === 'string' && body.content.length > 0) {
      buffer = Buffer.from(body.content, 'utf8');
    } else if (typeof body.contentBase64 === 'string' && body.contentBase64.length > 0) {
      buffer = decodeBase64(body.contentBase64);
    } else {
      throw badRequest('Isi content atau contentBase64.');
    }
    if (!buffer || !buffer.length) throw badRequest('Konten paste kosong.');
    const auth = await startApiOperation(req, res, { bytes: buffer.length });
    const result = await createPaste({
      buffer,
      filename: body.filename || 'snippet.txt',
      language: body.language,
      contentType: body.contentType,
      expiry: body.expiry || '7d',
      password: body.password || '',
      createdBy: auth.user.id,
      source: 'api',
      req,
      sizeLimit: Math.min(getLimits().pasteSize, auth.license.maxFileSize)
    });
    await trackTool('paste').catch(() => {});
    await logEvent({
      level: 'info',
      event: 'api.paste',
      message: `API paste dibuat: ${result.public.id}`,
      actor: auth.user,
      ipHash: hashIdentifier(ctx.ip),
      requestId: ctx.reqId,
      meta: {
        licenseId: auth.license.id,
        pasteId: result.public.id,
        bytes: buffer.length,
        expiry: result.public.expiryLabel,
        password: result.public.hasPassword
      }
    });
    ctx.success({
      ...result.public,
      usage: auth.usage,
      license: auth.licenseInfo
    });
  },
  {
    methods: ['POST'],
    cors: 'public',
    rateLimit: { bucket: 'v1-ip', limit: 120, windowSeconds: 60 }
  }
);
