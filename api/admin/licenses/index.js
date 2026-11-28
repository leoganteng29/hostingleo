'use strict';

const { apiHandler } = require('../../../lib/http');
const { requireSession, canManageUser } = require('../../../lib/auth');
const { listLicenses, createLicense, publicLicense } = require('../../../lib/licenses');
const { getUserById } = require('../../../lib/users');
const { badRequest, forbidden, notFound } = require('../../../lib/errors');
const { logEvent } = require('../../../lib/logs');
const { hashIdentifier } = require('../../../lib/env');

module.exports = apiHandler(
  async (req, res, ctx) => {
    const actor = await requireSession(req, ['owner', 'admin']);

    if (req.method === 'GET') {
      const licenses = await listLicenses({
        q: req.query.q || '',
        status: req.query.status || '',
        limit: req.query.limit || 200
      });
      ctx.success({ licenses });
      return;
    }

    const body = await ctx.readJson(65536);
    const userId = String(body.userId || '');
    if (!userId) throw badRequest('Pilih user pemilik lisensi.');
    const owner = await getUserById(userId);
    if (!owner) throw notFound('User tidak ditemukan.');
    if (!canManageUser(actor, owner)) {
      throw forbidden('Anda tidak boleh membuat lisensi untuk user ini.');
    }
    const result = await createLicense({
      userId,
      name: body.name,
      expiresInDays: body.expiresInDays,
      dailyLimit: body.dailyLimit,
      maxFileSize: body.maxFileSize,
      plan: body.plan,
      createdBy: actor.id
    });
    await logEvent({
      level: 'info',
      event: 'admin.license.create',
      message: `Lisensi dibuat untuk ${owner.username}`,
      actor,
      ipHash: hashIdentifier(ctx.ip),
      requestId: ctx.reqId,
      meta: {
        licenseId: result.license.id,
        userId,
        dailyLimit: result.license.dailyLimit,
        maxFileSize: result.license.maxFileSize,
        expiresAt: result.license.expiresAt
      }
    });
    ctx.success(
      {
        license: publicLicense(result.license),
        apiKey: result.apiKey
      },
      201
    );
  },
  {
    methods: ['GET', 'POST'],
    cors: 'admin',
    csrf: true,
    rateLimit: { bucket: 'admin-licenses', limit: 90, windowSeconds: 60 }
  }
);
