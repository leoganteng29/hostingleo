/* ==========================================================================
   NEXUS CODE HUB — paste-view.js
   Buka metadata + konten paste, proteksi password, highlight aman.
   ========================================================================== */
(function () {
  'use strict';
  var N = window.NEXUS;
  if (!N) return;
  var $ = function (id) { return document.getElementById(id); };
  var pasteId = '';
  var meta = null;

  function getId() {
    var parts = window.location.pathname.split('/').filter(Boolean);
    var idx = parts.indexOf('p');
    if (idx !== -1 && parts[idx + 1]) return parts[idx + 1];
    return new URLSearchParams(window.location.search).get('id') || '';
  }

  function render(paste, content, encoding, password) {
    var box = $('paste-view');
    var lang = paste.language || 'text';
    var body;
    if (encoding === 'base64' || paste.contentBase64) {
      body = '<div class="empty"><div class="empty-icon">' + N.icon('fileText', 'ui-ico') + '</div>File biner tidak dapat dirender sebagai teks.<br>' +
        '<a class="btn btn-primary btn-sm" style="margin-top:12px" href="' + N.escapeHtml(paste.rawUrl || ('/api/paste/' + pasteId + '?raw=1&download=1')) + '">Unduh file</a></div>';
    } else {
      body = '<div class="code-view"><div class="code-view-head"><span>' + N.escapeHtml(paste.filename || 'snippet') + ' • ' + N.escapeHtml(lang) + '</span><div class="spacer"></div>' +
        '<span class="badge">' + N.formatBytes(paste.size) + '</span></div>' +
        '<table class="diff-table" style="background:#10122a"><tbody>' + N.highlightLines(content || '', lang) + '</tbody></table>' +
        '<div class="code-actions"><button class="btn btn-sm" type="button" id="pv-copy">Copy konten</button>' +
        '<a class="btn btn-sm btn-secondary" id="pv-download" href="' + N.escapeHtml(paste.rawUrl || ('/api/paste/' + pasteId + '?raw=1')) + '" download>Download</a>' +
        (password ? '<span class="small muted">Raw link memerlukan header x-paste-password</span>' : '') + '</div></div>';
    }
    box.innerHTML = body;
    var copy = $('pv-copy');
    if (copy) copy.addEventListener('click', async function () {
      var ok = await N.copyText(content || '');
      N.toast(ok ? 'Konten disalin.' : 'Gagal menyalin.', ok ? 'ok' : 'err');
    });
    var qr = document.createElement('div');
    qr.className = 'card';
    qr.style.marginTop = '16px';
    qr.innerHTML = '<div class="row"><img alt="QR paste" src="' + N.escapeHtml(paste.qrUrl || '') + '" style="width:110px;height:110px;border-radius:14px;background:#fff;padding:5px">' +
      '<div><b>' + N.escapeHtml(paste.filename || 'snippet') + '</b><p class="small muted">Dibuat ' + N.escapeHtml(N.formatDate(paste.createdAt)) + ' • ' + N.escapeHtml(paste.expiryLabel || '7 hari') + '</p></div></div>';
    box.appendChild(qr);
  }

  function unlock(password) {
    N.apiFetch('/api/paste/' + encodeURIComponent(pasteId), {
      method: 'POST',
      body: { password: password || undefined }
    }).then(function (data) {
      var paste = data.paste || {};
      render(paste, data.content || '', data.encoding, !!password);
    }).catch(function (e) { N.toastErr(N.apiErrorMessage(e)); });
  }

  async function boot() {
    pasteId = getId();
    if (!pasteId) {
      $('paste-title').textContent = 'ID paste tidak ditemukan';
      $('paste-sub').textContent = 'Periksa kembali link yang Anda buka.';
      return;
    }
    try {
      var data = await N.apiFetch('/api/paste/' + encodeURIComponent(pasteId));
      meta = data.paste || {};
      document.title = (meta.filename || 'Paste') + ' — NEXUS CODE HUB';
      $('paste-title').textContent = meta.filename || 'Paste';
      $('paste-sub').textContent = 'Dibuat ' + N.formatDate(meta.createdAt) + ' • ' + (meta.expiryLabel || '—') + ' • ' + N.formatBytes(meta.size);
      if (meta.hasPassword) {
        $('paste-lock').hidden = false;
        $('paste-view').innerHTML = '<div class="card"><div class="empty"><div class="empty-icon">' + N.icon('lock', 'ui-ico') + '</div>Paste ini dilindungi password.</div></div>';
        $('paste-unlock').addEventListener('click', function () { unlock($('paste-unlock-password').value); });
      } else {
        unlock('');
      }
    } catch (e) {
      $('paste-title').textContent = 'Paste tidak tersedia';
      $('paste-sub').textContent = N.apiErrorMessage(e);
      $('paste-view').innerHTML = '<div class="card"><div class="empty"><div class="empty-icon">' + N.icon('alert', 'ui-ico') + '</div>Link mungkin salah, sudah kedaluwarsa, atau dihapus.</div></div>';
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
