'use strict';

const { apiHandler } = require('../../lib/http');
const { getLocalBlobRecord } = require('../../lib/storage');
const { notFound, badRequest } = require('../../lib/errors');

module.exports = apiHandler(
  async (req, res, ctx) => {
    const token = String(req.query.token || '');
    if (!/^[A-Za-z0-9_-]{20,80}$/.test(token)) throw badRequest('Token file tidak valid.');
    const record = await getLocalBlobRecord(token);
    if (!record || !record.bufferBase64) throw notFound('File tidak ditemukan.');
    const buffer = Buffer.from(record.bufferBase64, 'base64');
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Length', String(buffer.length));
    res.setHeader('Content-Disposition', `attachment; filename="${String(record.filename || 'nexus-file').replace(/["\\]/g, '')}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.end(buffer);
  },
  {
    methods: ['GET'],
    cors: 'none',
    rateLimit: { bucket: 'local-blob', limit: 60, windowSeconds: 60 },
    trackStats: false,
    logRequest: false
  }
);
