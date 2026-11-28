'use strict';

const { apiHandler } = require('../../../lib/http');
const { requireSession, canManageUser } = require('../../../lib/auth');
const {
  getLicenseById,
  updateLicense,
  rotateLicenseKey,
  deleteLicense,
  publicLicense
} = require('../../../lib/licenses');
const { getUserById } = require('../../../lib/users');
const { badRequest, forbidden, notFound } = require('../../../lib/errors');
const { logEvent } = require('../../../lib/logs');
const { hashIdentifier } = require('../../../lib/env');

module.exports = apiHandler(
  async (req, res, ctx) => {
    const actor = await requireSession(req, ['owner', 'admin']);
    const id = String(req.query.id || '');
    if (!id) throw badRequest('ID lisensi wajib diisi.');
    const license = await getLicenseById(id);
    if (!license) throw notFound('Lisensi tidak ditemukan.');
    const owner = await getUserById(license.userId);
    if (!owner) throw notFound('Pemilik lisensi tidak ditemukan.');
    if (!canManageUser(actor, owner)) {
      throw forbidden('Anda tidak memiliki izin mengelola lisensi ini.');
    }

    if (req.method === 'GET') {
      ctx.success({ license: publicLicense(license) });
      return;
    }

    if (req.method === 'PATCH') {
      const body = await ctx.readJson(65536);
      let apiKey = null;
      let updated;
      if (body.action === 'rotate') {
        const result = await rotateLicenseKey(id);
        updated = result.license;
        apiKey = result.apiKey;
      } else {
        const patch = {};
        if (body.action === 'revoke') patch.revoke = true;
        if (body.action === 'restore') patch.restore = true;
        if (body.action === 'extend') patch.extendDays = body.days === undefined ? 30 : Number(body.days);
        if (body.name !== undefined) patch.name = body.name;
        if (body.plan !== undefined) patch.plan = body.plan;
        if (body.dailyLimit !== undefined) patch.dailyLimit = body.dailyLimit;
        if (body.maxFileSize !== undefined) patch.maxFileSize = body.maxFileSize;
        if (body.expiresAt !== undefined) patch.expiresAt = body.expiresAt;
        if (body.active !== undefined) patch.active = Boolean(body.active);
        if (!Object.keys(patch).length) throw badRequest('Tidak ada perubahan yang dikirim.');
        updated = await updateLicense(id, patch);
      }
      await logEvent({
        level: body.action === 'revoke' ? 'warn' : 'info',
        event: 'admin.license.update',
        message: `Lisensi ${updated.keyPreview} diperbarui`,
        actor,
        ipHash: hashIdentifier(ctx.ip),
        requestId: ctx.reqId,
        meta: {
          licenseId: id,
          action: body.action || 'update',
          dailyLimit: updated.dailyLimit,
          maxFileSize: updated.maxFileSize,
          active: updated.active,
          expiresAt: updated.expiresAt
        }
      });
      ctx.success({
        license: publicLicense(updated),
        ...(apiKey ? { apiKey } : {})
      });
      return;
    }

    if (req.method === 'DELETE') {
      await deleteLicense(id);
      await logEvent({
        level: 'warn',
        event: 'admin.license.delete',
        message: `Lisensi dihapus: ${license.keyPreview}`,
        actor,
        ipHash: hashIdentifier(ctx.ip),
        requestId: ctx.reqId,
        meta: { licenseId: id, userId: license.userId }
      });
      ctx.success({ deleted: true });
    }
  },
  {
    methods: ['GET', 'PATCH', 'DELETE'],
    cors: 'admin',
    csrf: true,
    rateLimit: { bucket: 'admin-license-detail', limit: 90, windowSeconds: 60 }
  }
);
