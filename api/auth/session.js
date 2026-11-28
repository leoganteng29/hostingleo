'use strict';

const { apiHandler } = require('../../lib/http');
const { getSessionUser, sessionUserResponse } = require('../../lib/auth');
const { unauthorized } = require('../../lib/errors');

module.exports = apiHandler(
  async (req, res, ctx) => {
    const user = await getSessionUser(req);
    if (!user) throw unauthorized('Belum login.');
    ctx.success({
      user: sessionUserResponse(user),
      permissions: {
        manageUsers: user.role === 'owner' || user.role === 'admin',
        manageLicenses: user.role === 'owner' || user.role === 'admin',
        broadcast: user.role === 'owner' || user.role === 'admin',
        viewLogs: user.role === 'owner' || user.role === 'admin',
        clearLogs: user.role === 'owner',
        owner: user.role === 'owner'
      }
    });
  },
  {
    methods: ['GET'],
    cors: 'admin',
    rateLimit: { bucket: 'session', limit: 180, windowSeconds: 60 },
    logRequest: false
  }
);
