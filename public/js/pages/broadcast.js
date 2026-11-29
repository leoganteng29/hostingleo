/* ==========================================================================
   NEXUS CODE HUB — broadcast.js
   Antrean broadcast Telegram + pengaturan webhook bot.
   ========================================================================== */
(function () {
  'use strict';
  var N = window.NEXUS;
  if (!N) return;
  var $ = function (id) { return document.getElementById(id); };

  function renderHistory(items) {
    var box = $('bc-history');
    if (!items || !items.length) { box.innerHTML = '<div class="empty"><div class="empty-icon">' + N.icon('history', 'ui-ico') + '</div>Belum ada riwayat broadcast.</div>'; return; }
    box.innerHTML = '';
    items.slice(0, 20).forEach(function (item) {
      var row = document.createElement('div');
      row.className = 'paste-item';
      row.innerHTML = '<span class="pi-icon">' + N.icon('send', 'ui-ico') + '</span><span class="pi-main"><b></b><span></span></span>';
      row.querySelector('b').textContent = item.textPreview || '(tanpa teks)';
      row.querySelector('span span').textContent = 'Terkirim ' + item.sent + ' / ' + item.total + ' • gagal ' + item.failed + ' • ' + N.formatDate(item.createdAt);
      var badge = document.createElement('span');
      badge.className = 'badge ' + (item.status === 'done' ? 'ok' : item.status === 'failed' ? 'danger' : 'warn');
      badge.textContent = item.status;
      row.appendChild(badge);
      box.appendChild(row);
    });
  }

  function renderBot(info) {
    var chip = $('tg-status');
    if (chip) {
      chip.textContent = info && info.online ? 'Online' : info && info.configured ? 'Terhubung' : 'Belum dikonfigurasi';
      chip.className = 'badge ' + (info && info.online ? 'ok' : info && info.configured ? 'warn' : 'danger');
    }
    $('tg-url').textContent = info && info.webhookUrl ? 'Webhook: ' + info.webhookUrl : (info && info.expectedWebhookUrl ? 'Expected: ' + info.expectedWebhookUrl : 'Token bot belum diisi.');
  }

  async function load() {
    try {
      var data = await N.apiFetch('/api/admin/broadcast');
      $('bc-sent').textContent = String(data.sent || 0);
      $('bc-queue').textContent = String(data.queueLength || 0);
      $('bc-failed').textContent = String(data.failed || 0);
      renderHistory(data.history || []);
      if (data.bot) renderBot(data.bot);
    } catch (e) { N.toastErr(N.apiErrorMessage(e)); }
    try {
      var info = await N.apiFetch('/api/admin/telegram');
      renderBot(info);
    } catch (e) { /* token mungkin belum ada */ }
  }

  async function telegramAction(action, extra) {
    try {
      var body = Object.assign({ action: action }, extra || {});
      var data = await N.apiFetch('/api/admin/telegram', { method: 'POST', body: body });
      N.toastOk(action === 'set' ? 'Webhook Telegram dipasang.' : action === 'delete' ? 'Webhook dihapus.' : 'Pesan tes terkirim.');
      load();
      return data;
    } catch (e) { N.toastErr(N.apiErrorMessage(e)); return null; }
  }

  function boot() {
    N.getSession(true).then(function (session) {
      if (!session) { window.location.replace('/login?next=/admin/broadcast'); return; }
      load();
      $('broadcast-refresh').addEventListener('click', load);
      $('broadcast-send').addEventListener('click', async function () {
        var text = $('broadcast-text').value.trim();
        if (!text) { N.toastErr('Pesan tidak boleh kosong.'); return; }
        try {
          await N.apiFetch('/api/admin/broadcast', { method: 'POST', body: { text: text, processNow: $('broadcast-now').checked } });
          $('broadcast-text').value = '';
          N.toastOk('Broadcast masuk antrean.');
          load();
        } catch (e) { N.toastErr(N.apiErrorMessage(e)); }
      });
      $('broadcast-clear').addEventListener('click', async function () {
        try {
          var data = await N.apiFetch('/api/admin/broadcast', { method: 'DELETE' });
          N.toastOk(data.removed + ' item dihapus dari antrean.');
          load();
        } catch (e) { N.toastErr(N.apiErrorMessage(e)); }
      });
      $('tg-set').addEventListener('click', function () { telegramAction('set', { dropPendingUpdates: false }); });
      $('tg-delete').addEventListener('click', function () { telegramAction('delete'); });
      $('tg-test').addEventListener('click', function () { telegramAction('test'); });
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
