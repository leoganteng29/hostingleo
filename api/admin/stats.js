'use strict';

const { apiHandler } = require('../../lib/http');
const { requireSession } = require('../../lib/auth');
const { getDashboardStats } = require('../../lib/stats');

module.exports = apiHandler(
  async (req, res, ctx) => {
    await requireSession(req, ['owner', 'admin']);
    const stats = await getDashboardStats();
    ctx.success(stats);
  },
  {
    methods: ['GET'],
    cors: 'admin',
    rateLimit: { bucket: 'admin-stats', limit: 120, windowSeconds: 60 }
  }
);
