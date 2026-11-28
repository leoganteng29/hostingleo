'use strict';

const { countUsers, countTelegramSubscribers } = require('./users');
const { countLicenses } = require('./licenses');
const { countActivePastes } = require('./pastes');
const { getRequestsToday, getRequestSeries, getToolUsage, listLogs } = require('./logs');
const { getBotStatus } = require('./telegram');
const { getBroadcastOverview } = require('./broadcast');

async function getDashboardStats() {
  const [
    users,
    requestsToday,
    activePastes,
    licenses,
    telegramSubscribers,
    bot,
    requestSeries,
    toolUsage,
    recentLogs,
    broadcast
  ] = await Promise.all([
    countUsers(),
    getRequestsToday(),
    countActivePastes(),
    countLicenses(),
    countTelegramSubscribers(),
    getBotStatus(),
    getRequestSeries(7),
    getToolUsage(),
    listLogs({ limit: 8 }),
    getBroadcastOverview()
  ]);

  return {
    users,
    requestsToday,
    activePastes,
    licenses,
    telegramSubscribers,
    bot,
    requestSeries,
    toolUsage,
    recentLogs,
    broadcast: {
      queueLength: broadcast.queueLength,
      sent: broadcast.sent,
      failed: broadcast.failed
    },
    generatedAt: Date.now()
  };
}

module.exports = { getDashboardStats };
