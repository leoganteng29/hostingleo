'use strict';

const { apiHandler } = require('../../../lib/http');
const {
  requireSession,
  canAssignRole,
  canManageUser,
  assertPassword,
  hashPassword
} = require('../../../lib/auth');
const {
  getUserById,
  updateUser,
  deleteUser,
  publicUser,
  normalizeRole
} = require('../../../lib/users');
const { deleteLicensesForUser } = require('../../../lib/licenses');
const { badRequest, forbidden, notFound } = require('../../../lib/errors');
const { logEvent } = require('../../../lib/logs');
const { hashIdentifier } = require('../../../lib/env');

module.exports = apiHandler(
  async (req, res, ctx) => {
    const actor = await requireSession(req, ['owner', 'admin']);
    const id = String(req.query.id || '');
    if (!id) throw badRequest('ID user wajib diisi.');
    const target = await getUserById(id);
    if (!target) throw notFound('User tidak ditemukan.');
    if (!canManageUser(actor, target)) {
      throw forbidden('Anda tidak memiliki izin mengelola user ini.');
    }

    if (req.method === 'GET') {
      ctx.success({ user: publicUser(target) });
      return;
    }

    if (req.method === 'PATCH') {
      const body = await ctx.readJson(32768);
      const patch = {};

      if (body.role !== undefined) {
        const role = normalizeRole(body.role);
        if (actor.id === target.id) throw forbidden('Anda tidak dapat mengubah role akun sendiri.');
        if (!canAssignRole(actor, role)) {
          throw forbidden('Anda tidak boleh memberikan role tersebut.');
        }
        if (target.role === 'owner' && actor.role !== 'owner') {
          throw forbidden('Hanya owner yang dapat mengubah role owner lain.');
        }
        patch.role = role;
      }

      if (body.banned !== undefined) {
        const banned = Boolean(body.banned);
        if (banned && actor.id === target.id) throw forbidden('Anda tidak dapat memblokir akun sendiri.');
        if (banned && target.role === 'owner') throw forbidden('Akun owner tidak dapat diblokir.');
        patch.banned = banned;
      }

      if (body.password !== undefined && String(body.password).length > 0) {
        const password = String(body.password);
        assertPassword(password, 'Password');
        patch.passwordHash = await hashPassword(password, 10);
      }

      if (!Object.keys(patch).length) throw badRequest('Tidak ada perubahan yang dikirim.');
      const updated = await updateUser(id, patch);
      await logEvent({
        level: 'info',
        event: 'admin.user.update',
        message: `User diperbarui: ${updated.username}`,
        actor,
        ipHash: hashIdentifier(ctx.ip),
        requestId: ctx.reqId,
        meta: {
          userId: id,
          role: updated.role,
          banned: Boolean(updated.banned),
          passwordChanged: Boolean(patch.passwordHash)
        }
      });
      ctx.success({ user: publicUser(updated) });
      return;
    }

    if (req.method === 'DELETE') {
      if (actor.id === target.id) throw forbidden('Anda tidak dapat menghapus akun sendiri.');
      if (target.role === 'owner') throw forbidden('Akun owner tidak dapat dihapus.');
      const licensesDeleted = await deleteLicensesForUser(target.id);
      const removed = await deleteUser(target.id);
      await logEvent({
        level: 'warn',
        event: 'admin.user.delete',
        message: `User dihapus: ${target.username}`,
        actor,
        ipHash: hashIdentifier(ctx.ip),
        requestId: ctx.reqId,
        meta: { userId: target.id, licensesDeleted }
      });
      ctx.success({ deleted: Boolean(removed), licensesDeleted });
    }
  },
  {
    methods: ['GET', 'PATCH', 'DELETE'],
    cors: 'admin',
    csrf: true,
    rateLimit: { bucket: 'admin-user-detail', limit: 90, windowSeconds: 60 }
  }
);
