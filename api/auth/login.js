'use strict';

const { apiHandler } = require('../../lib/http');
const { getLimits, getClientIp, hashIdentifier } = require('../../lib/env');
const { enforceRateLimit, clearRateLimit, rateLimitHeaders } = require('../../lib/rate-limit');
const {
  authenticateCredentials,
  setSessionCookie,
  sessionUserResponse
} = require('../../lib/auth');
const { badRequest, HttpError } = require('../../lib/errors');
const { logEvent } = require('../../lib/logs');

module.exports = apiHandler(
  async (req, res, ctx) => {
    const body = await ctx.readJson(65536);
    const username = String(body.username || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (!username || username.length > 64) throw badRequest('Username wajib diisi.');
    if (!password || password.length > 128) throw badRequest('Password wajib diisi.');

    const limits = getLimits();
    const ipKey = getClientIp(req);
    const usernameKey = hashIdentifier(username);
    const ipRate = await enforceRateLimit({
      bucket: 'login-ip',
      identifier: ipKey,
      limit: Math.max(20, limits.loginAttempts * 4),
      windowSeconds: limits.loginWindowSeconds
    });
    for (const [name, value] of Object.entries(rateLimitHeaders(ipRate))) {
      res.setHeader(name, value);
    }
    await enforceRateLimit({
      bucket: 'login-user',
      identifier: usernameKey,
      limit: limits.loginAttempts,
      windowSeconds: limits.loginWindowSeconds
    });

    const user = await authenticateCredentials(username, password);
    if (!user) {
      await logEvent({
        level: 'warn',
        event: 'auth.login.failed',
        message: 'Login admin gagal.',
        ipHash: hashIdentifier(ipKey),
        requestId: ctx.reqId,
        meta: { username, path: ctx.path }
      });
      throw new HttpError(401, 'INVALID_CREDENTIALS', 'Username atau password salah.');
    }

    await clearRateLimit({ bucket: 'login-user', identifier: usernameKey });
    await clearRateLimit({ bucket: 'login-ip', identifier: ipKey });
    setSessionCookie(req, res, user);
    await logEvent({
      level: 'info',
      event: 'auth.login.success',
      message: `Login admin: ${user.username}`,
      actor: user,
      ipHash: hashIdentifier(ipKey),
      requestId: ctx.reqId
    });

    ctx.success({
      user: sessionUserResponse(user),
      redirect: '/admin'
    });
  },
  {
    methods: ['POST'],
    cors: 'public',
    csrf: false,
    rateLimit: false,
    trackStats: true
  }
);
