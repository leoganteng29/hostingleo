'use strict';

const crypto = require('crypto');
const { apiHandler } = require('../../lib/http');
const { startApiOperation } = require('../../lib/api-auth');
const { getLimits, hashIdentifier } = require('../../lib/env');
const { badRequest } = require('../../lib/errors');
const { logEvent } = require('../../lib/logs');
const { safeFilename } = require('../../lib/storage');

const ITERATIONS = 310000;

function decodeInput(body) {
  if (typeof body.text === 'string' && body.text.length > 0) {
    return { data: Buffer.from(body.text, 'utf8'), mode: 'text' };
  }
  if (typeof body.base64 === 'string' && body.base64.length > 0) {
    const raw = body.base64.replace(/\s+/g, '');
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(raw)) throw badRequest('Base64 tidak valid.');
    const data = Buffer.from(raw, 'base64');
    if (!data.length) throw badRequest('Data base64 kosong.');
    return { data, mode: 'base64' };
  }
  throw badRequest('Isi salah satu field text atau base64.');
}

module.exports = apiHandler(
  async (req, res, ctx) => {
    const body = await ctx.readJson(getLimits().apiBody);
    const { data, mode } = decodeInput(body);
    const password = String(body.password || '');
    if (password.length < 8 || password.length > 128) {
      throw badRequest('Password harus 8–128 karakter.');
    }
    const auth = await startApiOperation(req, res, { bytes: data.length });
    const salt = crypto.randomBytes(16);
    const iv = crypto.randomBytes(12);
    const key = crypto.pbkdf2Sync(password, salt, ITERATIONS, 32, 'sha256');
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const ciphertext = Buffer.concat([cipher.update(data), cipher.final()]);
    const tag = cipher.getAuthTag();
    const filename = safeFilename(body.filename || (mode === 'text' ? 'nexus-text.txt' : 'nexus-file.bin'));
    await logEvent({
      level: 'info',
      event: 'api.encrypt',
      message: `API encrypt (${data.length}B)`,
      actor: auth.user,
      ipHash: hashIdentifier(ctx.ip),
      requestId: ctx.reqId,
      meta: { licenseId: auth.license.id, bytes: data.length, filename }
    });
    ctx.success({
      algorithm: 'AES-256-GCM',
      kdf: 'PBKDF2-SHA256',
      iterations: ITERATIONS,
      salt: salt.toString('base64'),
      iv: iv.toString('base64'),
      tag: tag.toString('base64'),
      ciphertext: ciphertext.toString('base64'),
      filename,
      bytes: data.length,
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
