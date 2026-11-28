/* ==========================================================================
   NEXUS CODE HUB — licenses.js
   Buat API key, perpanjang, rotasi, cabut/pulihkan, hapus lisensi.
   ========================================================================== */
(function () {
  'use strict';
  var N = window.NEXUS;
  if (!N) return;
  var $ = function (id) { return document.getElementById(id); };

  function showKey(key) {
    var body = document.createElement('div');
    body.innerHTML = '<p>API key hanya ditampilkan sekali. Salin sekarang dan simpan di environment aman.</p>' +
      '<div class="input-wrap"><input class="input" id="new-key" readonly><button class="btn btn-sm btn-primary" type="button" data-copy="new-key" style="position:absolute;right:6px;top:5px">Copy</button></div>';
    body.querySelector('#new-key').value = key;
    N.openModal({ title: 'API key baru', body: body });
  }

  function status(license) {
    var cls = license.status === 'active' ? 'ok' : license.status === 'revoked' ? 'danger' : 'warn';
    return '<span class="badge ' + cls + '">' + N.escapeHtml(license.status) + '</span>';
  }

  async function load() {
    var rows = $('license-rows');
    rows.innerHTML = '<tr><td colspan="7">Memuat...</td></tr>';
    var params = new URLSearchParams();
    var q = $('license-q').value.trim();
    var statusFilter = $('license-status').value;
    if (q) params.set('q', q);
    if (statusFilter) params.set('status', statusFilter);
    params.set('limit', '200');
    try {
      var data = await N.apiFetch('/api/admin/licenses?' + params.toString());
      if (!data.licenses || !data.licenses.length) {
        rows.innerHTML = '<tr><td colspan="7" class="muted">Belum ada lisensi.</td></tr>';
        return;
      }
      rows.innerHTML = '';
      data.licenses.forEach(function (lic) {
        var tr = document.createElement('tr');
        tr.innerHTML =
          '<td><b>' + N.escapeHtml(lic.name || 'License') + '</b><br><span class="small muted">' + N.escapeHtml(lic.username || '—') + '</span></td>' +
          '<td class="mono">' + N.escapeHtml(lic.keyPreview || '—') + '</td>' +
          '<td><span class="badge info">' + N.escapeHtml(lic.plan || 'free') + '</span></td>' +
          '<td>' + status(lic) + '</td>' +
          '<td class="mono">' + (lic.usageToday || 0) + ' / ' + (lic.dailyLimit || 0) + '</td>' +
          '<td class="small">' + N.escapeHtml(lic.expiresAt ? N.formatDate(lic.expiresAt) : 'Permanen') + '</td>' +
          '<td class="right"></td>';
        var cell = tr.lastElementChild;
        cell.appendChild(action('Extend', function () { patch(lic.id, { action: 'extend', days: 30 }); }));
        cell.appendChild(action('Rotate', function () { patch(lic.id, { action: 'rotate' }); }, 'btn-secondary'));
        cell.appendChild(action(lic.revokedAt ? 'Restore' : 'Cabut', function () { patch(lic.id, { action: lic.revokedAt ? 'restore' : 'revoke' }); }, 'btn-danger'));
        cell.appendChild(action('Hapus', function () { remove(lic); }, 'btn-danger'));
        rows.appendChild(tr);
      });
    } catch (e) { N.toastErr(N.apiErrorMessage(e)); }
  }

  function action(label, handler, cls) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn btn-sm ' + (cls || '');
    b.textContent = label;
    b.style.marginLeft = '5px';
    b.addEventListener('click', handler);
    return b;
  }

  async function patch(id, body) {
    try {
      var data = await N.apiFetch('/api/admin/licenses/' + encodeURIComponent(id), { method: 'PATCH', body: body });
      if (data.apiKey) showKey(data.apiKey);
      else N.toastOk('Lisensi diperbarui.');
      load();
    } catch (e) { N.toastErr(N.apiErrorMessage(e)); }
  }

  function remove(lic) {
    var body = document.createElement('div');
    body.innerHTML = '<p>Hapus lisensi <b></b> secara permanen?</p>';
    body.querySelector('b').textContent = lic.name || lic.id;
    var footer = document.createElement('div');
    var cancel = document.createElement('button');
    cancel.type = 'button'; cancel.className = 'btn btn-sm'; cancel.textContent = 'Batal';
    var confirm = document.createElement('button');
    confirm.type = 'button'; confirm.className = 'btn btn-danger btn-sm'; confirm.textContent = 'Hapus';
    footer.appendChild(cancel); footer.appendChild(confirm);
    var modal = N.openModal({ title: 'Hapus lisensi', body: body, footer: footer });
    cancel.addEventListener('click', modal.close);
    confirm.addEventListener('click', async function () {
      try {
        await N.apiFetch('/api/admin/licenses/' + encodeURIComponent(lic.id), { method: 'DELETE' });
        modal.close(); N.toastOk('Lisensi dihapus.'); load();
      } catch (e) { N.toastErr(N.apiErrorMessage(e)); }
    });
  }

  function addLicense() {
    var body = document.createElement('div');
    body.innerHTML =
      '<div class="field"><label class="label" for="al-user">ID user pemilik</label><input class="input" id="al-user" placeholder="UID dari tabel User" maxlength="64"></div>' +
      '<div class="field"><label class="label" for="al-name">Nama lisensi</label><input class="input" id="al-name" value="API Key" maxlength="80"></div>' +
      '<div class="grid grid-2"><div class="field"><label class="label" for="al-days">Masa aktif (hari)</label><input class="input" id="al-days" type="number" min="1" max="3650" value="30"></div>' +
      '<div class="field"><label class="label" for="al-plan">Plan</label><select class="select" id="al-plan"><option value="free">free</option><option value="pro">pro</option><option value="enterprise">enterprise</option></select></div></div>' +
      '<div class="grid grid-2"><div class="field"><label class="label" for="al-limit">Limit harian</label><input class="input" id="al-limit" type="number" min="1" value="250"></div>' +
      '<div class="field"><label class="label" for="al-size">Max file (byte)</label><input class="input" id="al-size" type="number" min="1024" value="1048576"></div></div>';
    var footer = document.createElement('div');
    var cancel = document.createElement('button');
    cancel.type = 'button'; cancel.className = 'btn btn-sm'; cancel.textContent = 'Batal';
    var save = document.createElement('button');
    save.type = 'button'; save.className = 'btn btn-primary btn-sm'; save.textContent = 'Buat key';
    footer.appendChild(cancel); footer.appendChild(save);
    var modal = N.openModal({ title: 'Buat API key', body: body, footer: footer });
    cancel.addEventListener('click', modal.close);
    save.addEventListener('click', async function () {
      var payload = {
        userId: body.querySelector('#al-user').value.trim(),
        name: body.querySelector('#al-name').value.trim() || 'API Key',
        expiresInDays: Number(body.querySelector('#al-days').value) || 30,
        dailyLimit: Number(body.querySelector('#al-limit').value) || 250,
        maxFileSize: Number(body.querySelector('#al-size').value) || 1048576,
        plan: body.querySelector('#al-plan').value
      };
      if (!payload.userId) { N.toastErr('ID user wajib diisi.'); return; }
      try {
        var data = await N.apiFetch('/api/admin/licenses', { method: 'POST', body: payload });
        modal.close();
        showKey(data.apiKey || '');
        load();
      } catch (e) { N.toastErr(N.apiErrorMessage(e)); }
    });
  }

  async function boot() {
    var session = await N.getSession(true);
    if (!session) { window.location.replace('/login?next=/admin/licenses'); return; }
    $('license-add').addEventListener('click', addLicense);
    $('license-refresh').addEventListener('click', load);
    $('license-q').addEventListener('input', function () { clearTimeout(this._t); this._t = setTimeout(load, 240); });
    $('license-status').addEventListener('change', load);
    load();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
