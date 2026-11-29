/* ==========================================================================
   NEXUS CODE HUB — hosting.js
   Buat paste publik, tampilkan link/QR, dan simpan riwayat lokal.
   ========================================================================== */
(function () {
  'use strict';
  var N = window.NEXUS;
  if (!N) return;
  var $ = function (id) { return document.getElementById(id); };
  var KEY = 'nexus-paste-history';
  var pending = null;

  function readHistory() {
    try { return JSON.parse(localStorage.getItem(KEY) || '[]'); }
    catch (e) { return []; }
  }
  function writeHistory(items) {
    try { localStorage.setItem(KEY, JSON.stringify(items.slice(0, 12))); }
    catch (e) { /* storage penuh */ }
  }

  function renderHistory() {
    var box = $('paste-history');
    var items = readHistory();
    if (!items.length) {
      box.innerHTML = '<div class="empty"><div class="empty-icon">' + N.icon('history', 'ui-ico') + '</div>Riwayat kosong.</div>';
      return;
    }
    box.innerHTML = '';
    items.forEach(function (item) {
      var row = document.createElement('div');
      row.className = 'paste-item';
      row.innerHTML = '<span class="pi-icon">' + N.icon('fileText', 'ui-ico') + '</span><span class="pi-main"><b></b><span></span></span>';
      row.querySelector('b').textContent = item.filename || 'snippet.txt';
      row.querySelector('span span').textContent = N.formatDate(item.createdAt) + ' • ' + (item.expiryLabel || item.expiry);
      var open = document.createElement('a');
      open.className = 'btn btn-sm';
      open.href = item.url;
      open.target = '_blank';
      open.rel = 'noopener';
      open.textContent = 'Buka';
      var copy = document.createElement('button');
      copy.type = 'button';
      copy.className = 'btn btn-sm btn-primary';
      copy.textContent = 'Copy';
      copy.addEventListener('click', async function () {
        var ok = await N.copyText(item.url);
        N.toast(ok ? 'Link disalin.' : 'Gagal menyalin.', ok ? 'ok' : 'err');
      });
      row.appendChild(open);
      row.appendChild(copy);
      box.appendChild(row);
    });
  }

  function renderResult(paste) {
    var box = $('paste-result');
    box.innerHTML =
      '<div class="stack">' +
        '<div><span class="label">Link paste</span><div class="input-wrap"><input class="input" id="result-url" readonly value=""><button class="btn btn-sm btn-primary" type="button" data-copy="result-url" style="position:absolute;right:6px;top:5px">Copy</button></div></div>' +
        '<div><span class="label">Raw link</span><div class="input-wrap"><input class="input" id="result-raw" readonly value=""><button class="btn btn-sm" type="button" data-copy="result-raw" style="position:absolute;right:6px;top:5px">Copy</button></div></div>' +
        '<div class="row-gap"><a class="btn btn-sm btn-secondary" id="result-open" target="_blank" rel="noopener" href="#">Buka halaman</a>' +
        '<span class="badge ' + (paste.hasPassword ? 'warn' : 'ok') + '">' + (paste.hasPassword ? 'Dilindungi password' : 'Publik') + '</span>' +
        '<span class="badge info">' + (paste.expiryLabel || paste.expiry || '7 hari') + '</span>' +
        '<span class="badge">' + N.formatBytes(paste.size) + '</span></div>' +
        '<div class="row"><img id="result-qr" alt="QR code link paste" style="width:132px;height:132px;border-radius:16px;background:#fff;padding:6px;border:1px solid #e9e6dc" src="">' +
        '<div class="small muted">Pindai QR untuk membuka paste di perangkat lain. Raw link mengembalikan konten tanpa HTML.</div></div>' +
      '</div>';
    $('result-url').value = paste.url;
    $('result-raw').value = paste.rawUrl;
    $('result-open').href = paste.url;
    $('result-qr').src = paste.qrUrl;
    N.toastOk('Paste berhasil dibuat.');
  }

  function guessLanguage(name) {
    var ext = (name.split('.').pop() || '').toLowerCase();
    var map = { js: 'javascript', jsx: 'javascript', mjs: 'javascript', html: 'html', htm: 'html', css: 'css', py: 'python', json: 'json', md: 'text', txt: 'text' };
    return map[ext] || 'text';
  }

  function setPreview(text) {
    var preview = $('paste-preview');
    var meta = $('paste-preview-meta');
    if (preview) preview.textContent = String(text || '').slice(0, 4000) || '(file kosong)';
    if (meta) meta.textContent = N.formatBytes(new TextEncoder().encode(String(text || '')).length) + ' • pratinjau';
  }

  function bindDrop() {
    var drop = $('paste-drop');
    var input = $('paste-file');
    if (!drop || !input) return;
    drop.addEventListener('click', function () { input.click(); });
    drop.addEventListener('dragover', function (e) { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', function () { drop.classList.remove('over'); });
    drop.addEventListener('drop', function (e) {
      e.preventDefault(); drop.classList.remove('over');
      if (e.dataTransfer.files[0]) { input.files = e.dataTransfer.files; input.dispatchEvent(new Event('change')); }
    });
    input.addEventListener('change', function () {
      var file = input.files[0];
      if (!file) return;
      if (file.size > 2 * 1024 * 1024) { N.toastErr('File terlalu besar (maks 2 MB).'); input.value = ''; return; }
      $('paste-filename').value = file.name;
      $('paste-language').value = guessLanguage(file.name);
      $('paste-file-name').textContent = file.name + ' (' + N.formatBytes(file.size) + ')';
      if (/\.(zip|png|jpg|jpeg|gif|pdf|bin|woff2?)$/i.test(file.name)) {
        var reader = new FileReader();
        reader.onload = function () {
          pending = { contentBase64: String(reader.result).split(',')[1] };
          $('paste-content').value = '[file biner ' + file.name + ' — ' + N.formatBytes(file.size) + ']';
          setPreview($('paste-content').value);
          N.toastInfo('File biner siap diunggah sebagai base64.');
        };
        reader.readAsDataURL(file);
      } else {
        pending = null;
        file.text().then(function (text) { $('paste-content').value = text; setPreview(text); });
      }
    });
  }

  function boot() {
    if (!$('paste-create')) return;
    bindDrop();
    renderHistory();
    $('paste-clear').addEventListener('click', function () {
      writeHistory([]);
      renderHistory();
      N.toastInfo('Riwayat dihapus.');
    });
    $('paste-create').addEventListener('click', async function () {
      var button = $('paste-create');
      var content = $('paste-content').value;
      var body = {
        filename: $('paste-filename').value || 'snippet.txt',
        language: $('paste-language').value,
        expiry: $('paste-expiry').value,
        password: $('paste-password').value || undefined
      };
      if (pending && pending.contentBase64) body.contentBase64 = pending.contentBase64;
      else body.content = content;
      if (!body.content && !body.contentBase64) { N.toastErr('Konten tidak boleh kosong.'); return; }
      button.disabled = true;
      button.textContent = 'Membuat...';
      try {
        var data = await N.apiFetch('/api/paste', { method: 'POST', body: body });
        var paste = data.paste || data;
        renderResult(paste);
        var history = readHistory();
        history.unshift(paste);
        writeHistory(history);
        renderHistory();
      } catch (e) {
        N.toastErr(N.apiErrorMessage(e));
      } finally {
        button.disabled = false;
        button.textContent = 'Buat Link Paste';
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
