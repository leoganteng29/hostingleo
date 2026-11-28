'use strict';

const { apiHandler } = require('../../lib/http');
const { getSessionUser, clearSessionCookieOnResponse } = require('../../lib/auth');
const { logEvent } = require('../../lib/logs');
const { hashIdentifier } = require('../../lib/env');

module.exports = apiHandler(
  async (req, res, ctx) => {
    const user = await getSessionUser(req).catch(() => null);
    clearSessionCookieOnResponse(req, res);
    if (user) {
      await logEvent({
        level: 'info',
        event: 'auth.logout',
        message: `Logout: ${user.username}`,
        actor: user,
        ipHash: hashIdentifier(ctx.ip),
        requestId: ctx.reqId
      });
    }
    ctx.success({ loggedOut: true });
  },
  {
    methods: ['POST'],
    cors: 'admin',
    csrf: true,
    rateLimit: { bucket: 'logout', limit: 30, windowSeconds: 60 },
    trackStats: true
  }
);
