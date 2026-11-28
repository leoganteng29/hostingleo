/* ==========================================================================
   NEXUS CODE HUB — login.js
   Login admin via cookie JWT httpOnly + rate limit anti brute-force.
   ========================================================================== */
(function () {
  'use strict';
  var N = window.NEXUS;
  if (!N) return;
  var $ = function (id) { return document.getElementById(id); };

  function nextPath() {
    var next = new URLSearchParams(window.location.search).get('next');
    return next && /^\/[a-zA-Z0-9/_?=&-]*$/.test(next) ? next : '/admin';
  }

  async function boot() {
    var session = await N.getSession(true);
    if (session) { window.location.replace(nextPath()); return; }

    $('login-show').addEventListener('change', function () {
      $('login-password').type = this.checked ? 'text' : 'password';
    });

    $('login-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      var button = $('login-submit');
      var username = $('login-username').value.trim();
      var password = $('login-password').value;
      if (!username || !password) { N.toastErr('Username dan password wajib diisi.'); return; }
      button.disabled = true;
      button.textContent = 'Memeriksa...';
      try {
        var data = await N.apiFetch('/api/auth/login', { method: 'POST', body: { username: username, password: password } });
        N.toastOk('Selamat datang, ' + (data.user && data.user.username ? data.user.username : 'admin') + '.');
        window.location.replace(data.redirect || nextPath());
      } catch (err) {
        N.toastErr(N.apiErrorMessage(err));
      } finally {
        button.disabled = false;
        button.textContent = 'Masuk';
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
