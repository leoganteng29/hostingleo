/* ==========================================================================
   NEXUS CODE HUB — users.js
   Manajemen user: tambah, role, ban/unban, ubah password, hapus.
   ========================================================================== */
(function () {
  'use strict';
  var N = window.NEXUS;
  if (!N) return;
  var $ = function (id) { return document.getElementById(id); };
  var currentUser = null;

  function query() {
    var params = new URLSearchParams();
    var q = $('user-q').value.trim();
    var role = $('user-role').value;
    var status = $('user-status').value;
    if (q) params.set('q', q);
    if (role) params.set('role', role);
    if (status) params.set('status', status);
    params.set('limit', '200');
    return params.toString();
  }

  async function load() {
    var rows = $('user-rows');
    rows.innerHTML = '<tr><td colspan="6">Memuat...</td></tr>';
    try {
      var data = await N.apiFetch('/api/admin/users?' + query());
      if (!data.users || !data.users.length) {
        rows.innerHTML = '<tr><td colspan="6" class="muted">Tidak ada user yang cocok.</td></tr>';
        return;
      }
      rows.innerHTML = '';
      data.users.forEach(function (user) {
        var tr = document.createElement('tr');
        tr.innerHTML =
          '<td><b>' + N.escapeHtml(user.username) + '</b><br><span class="small muted">' + N.escapeHtml(user.id) + '</span></td>' +
          '<td><span class="badge ' + (user.role === 'owner' ? 'warn' : user.role === 'admin' ? 'info' : '') + '">' + N.escapeHtml(user.role) + '</span></td>' +
          '<td><span class="dot ' + (user.banned ? 'danger' : 'ok') + '"></span> ' + (user.banned ? 'Diblokir' : 'Aktif') + '</td>' +
          '<td class="mono">' + N.escapeHtml(user.telegramId || '—') + '</td>' +
          '<td class="small">' + N.escapeHtml(N.timeAgo(user.lastLoginAt)) + '</td>' +
          '<td class="right"></td>';
        var cell = tr.lastElementChild;
        var edit = button('Edit', function () { editUser(user); });
        var ban = button(user.banned ? 'Unban' : 'Ban', function () { mutate(user.id, { banned: !user.banned }); }, user.banned ? '' : 'btn-danger');
        var del = button('Hapus', function () { remove(user); }, 'btn-danger');
        cell.appendChild(edit); cell.appendChild(ban); cell.appendChild(del);
        rows.appendChild(tr);
      });
    } catch (e) { N.toastErr(N.apiErrorMessage(e)); }
  }

  function button(label, handler, cls) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn btn-sm ' + (cls || '');
    b.textContent = label;
    b.addEventListener('click', handler);
    return b;
  }

  async function mutate(id, patch) {
    try {
      await N.apiFetch('/api/admin/users/' + encodeURIComponent(id), { method: 'PATCH', body: patch });
      N.toastOk('Perubahan disimpan.');
      load();
    } catch (e) { N.toastErr(N.apiErrorMessage(e)); }
  }

  function remove(user) {
    var body = document.createElement('div');
    body.innerHTML = '<p>Hapus user <b></b>? Lisensi milik user ini ikut terhapus.</p>';
    body.querySelector('b').textContent = user.username;
    var footer = document.createElement('div');
    var cancel = document.createElement('button');
    cancel.type = 'button'; cancel.className = 'btn btn-sm'; cancel.textContent = 'Batal';
    var confirm = document.createElement('button');
    confirm.type = 'button'; confirm.className = 'btn btn-danger btn-sm'; confirm.textContent = 'Hapus';
    footer.appendChild(cancel); footer.appendChild(confirm);
    var modal = N.openModal({ title: 'Hapus user', body: body, footer: footer });
    cancel.addEventListener('click', modal.close);
    confirm.addEventListener('click', async function () {
      try {
        await N.apiFetch('/api/admin/users/' + encodeURIComponent(user.id), { method: 'DELETE' });
        modal.close(); N.toastOk('User dihapus.'); load();
      } catch (e) { N.toastErr(N.apiErrorMessage(e)); }
    });
  }

  function editUser(user) {
    var body = document.createElement('div');
    body.innerHTML =
      '<div class="field"><label class="label" for="eu-role">Role</label><select class="select" id="eu-role"><option value="user">user</option><option value="admin">admin</option><option value="owner">owner</option></select></div>' +
      '<div class="field"><label class="label" for="eu-pass">Password baru (kosongkan jika tidak diubah)</label><input class="input" id="eu-pass" type="password" minlength="8"></div>' +
      '<label class="checkline"><input type="checkbox" id="eu-ban"> Blokir user ini</label>';
    body.querySelector('#eu-role').value = user.role;
    body.querySelector('#eu-ban').checked = !!user.banned;
    var footer = document.createElement('div');
    var cancel = document.createElement('button');
    cancel.type = 'button'; cancel.className = 'btn btn-sm'; cancel.textContent = 'Batal';
    var save = document.createElement('button');
    save.type = 'button'; save.className = 'btn btn-primary btn-sm'; save.textContent = 'Simpan';
    footer.appendChild(cancel); footer.appendChild(save);
    var modal = N.openModal({ title: 'Edit ' + user.username, body: body, footer: footer });
    cancel.addEventListener('click', modal.close);
    save.addEventListener('click', async function () {
      var patch = { role: body.querySelector('#eu-role').value, banned: body.querySelector('#eu-ban').checked };
      var pass = body.querySelector('#eu-pass').value;
      if (pass) patch.password = pass;
      try {
        await N.apiFetch('/api/admin/users/' + encodeURIComponent(user.id), { method: 'PATCH', body: patch });
        modal.close(); N.toastOk('User diperbarui.'); load();
      } catch (e) { N.toastErr(N.apiErrorMessage(e)); }
    });
  }

  function addUser() {
    var body = document.createElement('div');
    body.innerHTML =
      '<div class="field"><label class="label" for="au-name">Username</label><input class="input" id="au-name" maxlength="64" autocomplete="off"></div>' +
      '<div class="field"><label class="label" for="au-pass">Password (min. 8)</label><input class="input" id="au-pass" type="password" minlength="8" autocomplete="new-password"></div>' +
      '<div class="field"><label class="label" for="au-role">Role</label><select class="select" id="au-role"><option value="user">user</option><option value="admin">admin</option></select></div>';
    var footer = document.createElement('div');
    var cancel = document.createElement('button');
    cancel.type = 'button'; cancel.className = 'btn btn-sm'; cancel.textContent = 'Batal';
    var save = document.createElement('button');
    save.type = 'button'; save.className = 'btn btn-primary btn-sm'; save.textContent = 'Tambah';
    footer.appendChild(cancel); footer.appendChild(save);
    var modal = N.openModal({ title: 'Tambah user', body: body, footer: footer });
    cancel.addEventListener('click', modal.close);
    save.addEventListener('click', async function () {
      var username = body.querySelector('#au-name').value.trim();
      var password = body.querySelector('#au-pass').value;
      if (!username || password.length < 8) { N.toastErr('Username wajib dan password minimal 8 karakter.'); return; }
      try {
        await N.apiFetch('/api/admin/users', { method: 'POST', body: { username: username, password: password, role: body.querySelector('#au-role').value } });
        modal.close(); N.toastOk('User dibuat.'); load();
      } catch (e) { N.toastErr(N.apiErrorMessage(e)); }
    });
  }

  async function boot() {
    var session = await N.getSession(true);
    if (!session) { window.location.replace('/login?next=/admin/users'); return; }
    currentUser = session.user;
    $('user-add').addEventListener('click', addUser);
    $('user-refresh').addEventListener('click', load);
    ['user-q', 'user-role', 'user-status'].forEach(function (id) {
      var timer;
      $(id).addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(load, 240); });
      $(id).addEventListener('change', load);
    });
    load();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
