'use strict';

const { apiHandler } = require('../../lib/http');
const { startApiOperation } = require('../../lib/api-auth');
const { processTool, normalizeLanguage } = require('../../lib/tools');
const { getLimits, hashIdentifier } = require('../../lib/env');
const { badRequest } = require('../../lib/errors');
const { logEvent, trackTool } = require('../../lib/logs');

module.exports = apiHandler(
  async (req, res, ctx) => {
    const body = await ctx.readJson(getLimits().apiBody);
    const code = typeof body.code === 'string' ? body.code : '';
    if (!code.trim()) throw badRequest('Field code wajib diisi.');
    const language = normalizeLanguage(body.language || 'javascript');
    if (!['javascript', 'html', 'python'].includes(language)) {
      throw badRequest('Language harus javascript, html, atau python.');
    }
    const bytes = Buffer.byteLength(code, 'utf8');
    const auth = await startApiOperation(req, res, { bytes });
    const level = ['low', 'medium', 'high'].includes(body.level) ? body.level : 'medium';
    const options = body.options && typeof body.options === 'object' ? body.options : {};
    const result = await processTool({
      action: 'obfuscate',
      language,
      code,
      level,
      options: {
        packer: Boolean(options.packer),
        antiCopy: Boolean(options.antiCopy),
        layers: Number(options.layers) || 1,
        target: options.target === 'node' ? 'node' : 'browser'
      }
    });
    const toolName =
      language === 'javascript' ? 'obfuscate-js' : language === 'html' ? 'obfuscate-html' : 'obfuscate-python';
    await trackTool(toolName).catch(() => {});
    await logEvent({
      level: 'info',
      event: 'api.obfuscate',
      message: `API obfuscate ${language} (${result.inputBytes}B -> ${result.outputBytes}B)`,
      actor: auth.user,
      ipHash: hashIdentifier(ctx.ip),
      requestId: ctx.reqId,
      meta: {
        licenseId: auth.license.id,
        language,
        level,
        inputBytes: result.inputBytes,
        outputBytes: result.outputBytes
      }
    });
    ctx.success({
      ...result,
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
