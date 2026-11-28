'use strict';

const { apiHandler } = require('../lib/http');
const { getEnvHealth } = require('../lib/env');
const { redisHealth } = require('../lib/redis');

module.exports = apiHandler(
  async (req, res, ctx) => {
    const env = getEnvHealth();
    let redis = { ok: false, latencyMs: null, error: null };
    try {
      redis = await redisHealth();
    } catch (error) {
      redis.error = error.message;
    }
    const coreReady = redis.ok;
    const status = coreReady ? 'ok' : 'degraded';
    ctx.success(
      {
        status,
        service: 'nexus-code-hub',
        version: '1.0.0',
        time: new Date().toISOString(),
        services: {
          redis,
          blob: env.blob ? 'configured' : env.memoryMode ? 'memory-fallback' : 'missing',
          telegram: env.telegram ? 'configured' : 'optional-missing',
          whatsapp: env.whatsapp ? 'configured' : 'optional-missing',
          memoryMode: env.memoryMode
        }
      },
      coreReady ? 200 : 503
    );
  },
  {
    methods: ['GET'],
    cors: 'public',
    rateLimit: { bucket: 'health', limit: 120, windowSeconds: 60 },
    trackStats: false,
    logRequest: false
  }
);
