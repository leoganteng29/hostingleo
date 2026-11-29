'use strict';

const { apiHandler } = require('../../lib/http');
const { processTool, normalizeLanguage } = require('../../lib/tools');
const { trackTool, logEvent } = require('../../lib/logs');
const { getLimits, hashIdentifier } = require('../../lib/env');
const { badRequest } = require('../../lib/errors');

module.exports = apiHandler(
  async (req, res, ctx) => {
    const body = await ctx.readJson(getLimits().apiBody);
    const action = String(body.action || '').toLowerCase();
    if (!['obfuscate', 'minify', 'beautify'].includes(action)) {
      throw badRequest('Aksi tidak valid. Gunakan obfuscate, minify, atau beautify.');
    }
    const language = normalizeLanguage(body.language || 'javascript');
    const code = typeof body.code === 'string' ? body.code : '';
    if (!code) throw badRequest('Kode wajib diisi.');

    const result = await processTool({
      action,
      language,
      code,
      level: body.level || 'medium',
      options: body.options && typeof body.options === 'object' ? body.options : {}
    });

    let toolName = action;
    if (action === 'obfuscate') {
      toolName = `obfuscate-${language === 'javascript' ? 'js' : language}`;
    }
    await trackTool(toolName).catch(() => {});
    await logEvent({
      level: 'info',
      event: 'tool.run',
      message: `${action} ${language} (${result.inputBytes}B -> ${result.outputBytes}B)`,
      ipHash: hashIdentifier(ctx.ip),
      requestId: ctx.reqId,
      meta: {
        action,
        language,
        level: body.level || undefined,
        inputBytes: result.inputBytes,
        outputBytes: result.outputBytes,
        durationMs: result.durationMs
      }
    });

    ctx.success(result);
  },
  {
    methods: ['POST'],
    cors: 'public',
    rateLimit: {
      bucket: 'tools-public',
      limit: getLimits().publicToolRate,
      windowSeconds: 60
    }
  }
);
