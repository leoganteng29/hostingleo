'use strict';

const { apiHandler } = require('../lib/http');
const { getApiDocs } = require('../lib/api-docs');
const { getBaseUrl } = require('../lib/env');

module.exports = apiHandler(
  async (req, res, ctx) => {
    ctx.success(getApiDocs(getBaseUrl(req)));
  },
  {
    methods: ['GET'],
    cors: 'public',
    rateLimit: { bucket: 'docs', limit: 120, windowSeconds: 60 },
    trackStats: false
  }
);
