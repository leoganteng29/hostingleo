/* ==========================================================================
   NEXUS CODE HUB — logs.js
   Log & monitoring dengan filter level/pencarian dan hapus (owner).
   ========================================================================== */
(function () {
  'use strict';
  var N = window.NEXUS;
  if (!N) return;
  var $ = function (id) { return document.getElementById(id); };

  async function load() {
    var rows = $('logs-rows');
    rows.innerHTML = '<tr><td colspan="6">Memuat...</td></tr>';
    var params = new URLSearchParams();
    var q = $('logs-q').value.trim();
    var level = $('logs-level').value;
    if (q) params.set('q', q);
    if (level) params.set('level', level);
    params.set('limit', '200');
    try {
      var data = await N.apiFetch('/api/admin/logs?' + params.toString());
      $('logs-count').textContent = data.count + ' entri';
      if (!data.logs || !data.logs.length) {
        rows.innerHTML = '<tr><td colspan="6" class="muted">Tidak ada log.</td></tr>';
        return;
      }
      rows.innerHTML = '';
      data.logs.forEach(function (log) {
        var tr = document.createElement('tr');
        tr.innerHTML =
          '<td class="small">' + N.escapeHtml(N.formatDate(log.createdAt)) + '</td>' +
          '<td><span class="badge ' + (log.level === 'error' ? 'danger' : log.level === 'warn' ? 'warn' : 'info') + '">' + N.escapeHtml(log.level) + '</span></td>' +
          '<td class="mono">' + N.escapeHtml(log.event) + '</td>' +
          '<td>' + N.escapeHtml(log.message || '') + '</td>' +
          '<td class="small">' + N.escapeHtml(log.actor || '—') + '</td>' +
          '<td class="mono small">' + N.escapeHtml(log.requestId || '—') + '</td>';
        rows.appendChild(tr);
      });
    } catch (e) { N.toastErr(N.apiErrorMessage(e)); }
  }

  function boot() {
    N.getSession(true).then(function (session) {
      if (!session) { window.location.replace('/login?next=/admin/logs'); return; }
      $('logs-refresh').addEventListener('click', load);
      $('logs-q').addEventListener('input', function () { clearTimeout(this._t); this._t = setTimeout(load, 260); });
      $('logs-level').addEventListener('change', load);
      $('logs-clear').addEventListener('click', function () {
        var body = document.createElement('div');
        body.textContent = 'Hapus semua log? Tindakan ini tidak dapat dibatalkan.';
        var footer = document.createElement('div');
        var cancel = document.createElement('button');
        cancel.type = 'button'; cancel.className = 'btn btn-sm'; cancel.textContent = 'Batal';
        var confirm = document.createElement('button');
        confirm.type = 'button'; confirm.className = 'btn btn-danger btn-sm'; confirm.textContent = 'Hapus semua';
        footer.appendChild(cancel); footer.appendChild(confirm);
        var modal = N.openModal({ title: 'Hapus log', body: body, footer: footer });
        cancel.addEventListener('click', modal.close);
        confirm.addEventListener('click', async function () {
          try {
            var data = await N.apiFetch('/api/admin/logs', { method: 'DELETE' });
            modal.close(); N.toastOk(data.removed + ' log dihapus.'); load();
          } catch (e) { N.toastErr(N.apiErrorMessage(e)); }
        });
      });
      load();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
