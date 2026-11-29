'use strict';

const { apiHandler } = require('../lib/http');
const { notFound } = require('../lib/errors');

module.exports = apiHandler(
  async () => {
    throw notFound('Endpoint API tidak ditemukan.');
  },
  {
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'PUT'],
    cors: 'public',
    trackStats: false,
    logRequest: false
  }
);
