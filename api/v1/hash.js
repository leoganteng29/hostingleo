'use strict';

const crypto = require('crypto');
const { apiHandler } = require('../../lib/http');
const { startApiOperation } = require('../../lib/api-auth');
const { getLimits, hashIdentifier } = require('../../lib/env');
const { badRequest } = require('../../lib/errors');
const { logEvent } = require('../../lib/logs');

const ALGORITHMS = new Map([
  ['md5', 'md5'],
  ['sha1', 'sha1'],
  ['sha-1', 'sha1'],
  ['sha256', 'sha256'],
  ['sha-256', 'sha256'],
  ['sha512', 'sha512'],
  ['sha-512', 'sha512']
]);

module.exports = apiHandler(
  async (req, res, ctx) => {
    const body = await ctx.readJson(getLimits().apiBody);
    const text = typeof body.text === 'string' ? body.text : '';
    if (!text) throw badRequest('Field text wajib diisi.');
    const algorithm = ALGORITHMS.get(String(body.algorithm || 'sha256').toLowerCase());
    if (!algorithm) throw badRequest('Algorithm harus md5, sha1, sha256, atau sha512.');
    const bytes = Buffer.byteLength(text, 'utf8');
    const auth = await startApiOperation(req, res, { bytes });
    const digest = crypto.createHash(algorithm).update(text, 'utf8').digest();
    await logEvent({
      level: 'info',
      event: 'api.hash',
      message: `API hash ${algorithm}`,
      actor: auth.user,
      ipHash: hashIdentifier(ctx.ip),
      requestId: ctx.reqId,
      meta: { licenseId: auth.license.id, algorithm, bytes }
    });
    ctx.success({
      algorithm,
      hex: digest.toString('hex'),
      base64: digest.toString('base64'),
      bytes,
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
