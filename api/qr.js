'use strict';

const QRCode = require('qrcode');
const { apiHandler } = require('../lib/http');
const { badRequest } = require('../lib/errors');

module.exports = apiHandler(
  async (req, res, ctx) => {
    const data = String(req.query.data || '').trim();
    if (!data) throw badRequest('Parameter data wajib diisi.');
    if (data.length > 2048) throw badRequest('Data QR terlalu panjang (maks 2048 karakter).');
    const buffer = await QRCode.toBuffer(data, {
      type: 'png',
      width: 360,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#07080cff',
        light: '#e8f3ecff'
      }
    });
    res.statusCode = 200;
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Length', String(buffer.length));
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(buffer);
  },
  {
    methods: ['GET'],
    cors: 'public',
    rateLimit: { bucket: 'qr', limit: 60, windowSeconds: 60 },
    trackStats: false,
    logRequest: false
  }
);
