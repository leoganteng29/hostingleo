'use strict';

const { apiHandler } = require('../../../lib/http');
const { requireSession, canAssignRole, assertPassword, hashPassword } = require('../../../lib/auth');
const { createUser, listUsers, countUsers, publicUser, normalizeRole } = require('../../../lib/users');
const { badRequest, forbidden } = require('../../../lib/errors');
const { logEvent } = require('../../../lib/logs');
const { hashIdentifier } = require('../../../lib/env');

module.exports = apiHandler(
  async (req, res, ctx) => {
    const actor = await requireSession(req, ['owner', 'admin']);

    if (req.method === 'GET') {
      const users = await listUsers({
        q: req.query.q || '',
        role: req.query.role || '',
        status: req.query.status || '',
        limit: req.query.limit || 200
      });
      const total = await countUsers();
      ctx.success({ users, total, roles: ['owner', 'admin', 'user'] });
      return;
    }

    const body = await ctx.readJson(32768);
    const role = normalizeRole(body.role || 'user');
    if (!canAssignRole(actor, role)) {
      throw forbidden('Anda tidak boleh membuat user dengan role tersebut.');
    }
    const password = String(body.password || '');
    assertPassword(password, 'Password');
    if (password.length > 128) throw badRequest('Password terlalu panjang.');
    const passwordHash = await hashPassword(password, 10);
    const user = await createUser({
      username: body.username,
      passwordHash,
      role,
      createdBy: actor.id
    });
    await logEvent({
      level: 'info',
      event: 'admin.user.create',
      message: `User dibuat: ${user.username} (${user.role})`,
      actor,
      ipHash: hashIdentifier(ctx.ip),
      requestId: ctx.reqId,
      meta: { userId: user.id, role: user.role }
    });
    ctx.success({ user: publicUser(user) }, 201);
  },
  {
    methods: ['GET', 'POST'],
    cors: 'admin',
    csrf: true,
    rateLimit: { bucket: 'admin-users', limit: 90, windowSeconds: 60 }
  }
);
