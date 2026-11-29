'use strict';

const { apiHandler } = require('../../lib/http');
const { startApiOperation } = require('../../lib/api-auth');
const { processTool, normalizeLanguage, LANGUAGES } = require('../../lib/tools');
const { getLimits, hashIdentifier } = require('../../lib/env');
const { badRequest } = require('../../lib/errors');
const { logEvent, trackTool } = require('../../lib/logs');

module.exports = apiHandler(
  async (req, res, ctx) => {
    const body = await ctx.readJson(getLimits().apiBody);
    const code = typeof body.code === 'string' ? body.code : '';
    if (!code.trim()) throw badRequest('Field code wajib diisi.');
    const language = normalizeLanguage(body.language || 'javascript');
    if (!LANGUAGES.has(language)) {
      throw badRequest('Language harus javascript, html, css, json, atau python.');
    }
    const mode = String(body.mode || 'minify').toLowerCase();
    if (!['minify', 'beautify'].includes(mode)) {
      throw badRequest('Mode harus minify atau beautify.');
    }
    const bytes = Buffer.byteLength(code, 'utf8');
    const auth = await startApiOperation(req, res, { bytes });
    const result = await processTool({
      action: mode,
      language,
      code
    });
    await trackTool(mode).catch(() => {});
    await logEvent({
      level: 'info',
      event: `api.${mode}`,
      message: `API ${mode} ${language} (${result.inputBytes}B -> ${result.outputBytes}B)`,
      actor: auth.user,
      ipHash: hashIdentifier(ctx.ip),
      requestId: ctx.reqId,
      meta: {
        licenseId: auth.license.id,
        language,
        mode,
        inputBytes: result.inputBytes,
        outputBytes: result.outputBytes
      }
    });
    ctx.success({
      ...result,
      mode,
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
