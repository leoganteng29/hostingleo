/* ==========================================================================
   NEXUS CODE HUB — vault.js
   AES-256-GCM + PBKDF2-SHA256 sepenuhnya client-side (WebCrypto).
   Menghasilkan satu file .vault.html yang bisa didekripsi dengan password.
   ========================================================================== */
(function () {
  'use strict';

  var ITERATIONS = 310000;
  var MAGIC = 'NEXUSVAULT1';

  function b64(bytes) {
    var arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    var out = '';
    var chunk = 0x8000;
    for (var i = 0; i < arr.length; i += chunk) {
      out += String.fromCharCode.apply(null, arr.subarray(i, Math.min(i + chunk, arr.length)));
    }
    return btoa(out);
  }

  function unb64(value) {
    var bin = atob(String(value));
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function utf8(text) { return new TextEncoder().encode(String(text)); }
  function fromUtf8(bytes) { return new TextDecoder('utf-8', { fatal: false }).decode(bytes); }

  async function deriveKey(password, salt, iterations) {
    var material = await crypto.subtle.importKey('raw', utf8(password), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: salt, iterations: iterations || ITERATIONS, hash: 'SHA-256' },
      material,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  async function encryptBytes(password, bytes, filename) {
    var salt = crypto.getRandomValues(new Uint8Array(16));
    var iv = crypto.getRandomValues(new Uint8Array(12));
    var key = await deriveKey(password, salt, ITERATIONS);
    var cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv, tagLength: 128 }, key, bytes);
    var raw = new Uint8Array(cipher);
    var tag = raw.slice(raw.length - 16);
    var body = raw.slice(0, raw.length - 16);
    return {
      v: 1,
      magic: MAGIC,
      algorithm: 'AES-256-GCM',
      kdf: 'PBKDF2-SHA256',
      iterations: ITERATIONS,
      filename: String(filename || 'vault.bin').slice(0, 180),
      size: bytes.length,
      salt: b64(salt),
      iv: b64(iv),
      tag: b64(tag),
      ciphertext: b64(body),
      createdAt: new Date().toISOString()
    };
  }

  async function decryptPayload(payload, password) {
    if (!payload || payload.magic !== MAGIC || payload.v !== 1) throw new Error('Format vault tidak dikenal.');
    var key = await deriveKey(password, unb64(payload.salt), payload.iterations || ITERATIONS);
    var body = unb64(payload.ciphertext);
    var tag = unb64(payload.tag);
    var combined = new Uint8Array(body.length + tag.length);
    combined.set(body, 0);
    combined.set(tag, body.length);
    var plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: unb64(payload.iv), tagLength: 128 },
      key,
      combined
    );
    return new Uint8Array(plain);
  }

  function escapeForHtml(value) {
    return String(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
  }

  /* File HTML mandiri: hanya ciphertext, tidak ada plaintext di dalamnya. */
  function buildVaultHtml(payload) {
    var data = escapeForHtml(JSON.stringify(payload));
    return '<!DOCTYPE html>\n<html lang="id">\n<head>\n' +
      '<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n' +
      '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data: blob:">\n' +
      '<title>NEXUS Vault — ' + escapeForHtml(payload.filename) + '</title>\n' +
      '<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:radial-gradient(circle at 20% 10%,#1c2458,#050817 65%);color:#fff;font-family:system-ui,-apple-system,Segoe UI,sans-serif;padding:20px}' +
      '.box{width:min(440px,100%);padding:30px;border-radius:28px;background:rgba(255,255,255,.09);border:1px solid rgba(255,255,255,.22);backdrop-filter:blur(24px);box-shadow:0 30px 70px rgba(0,0,0,.4)}' +
      'h1{font-size:22px;margin:0 0 6px}p{color:#c8cbe6;font-size:13px;line-height:1.6}input,button{width:100%;box-sizing:border-box;min-height:44px;margin-top:12px;padding:10px 14px;border-radius:14px;border:1px solid rgba(255,255,255,.25)}' +
      'input{background:rgba(0,0,0,.25);color:#fff}button{background:linear-gradient(135deg,#8a63ff,#18bfc4);color:#fff;font-weight:700;border:0;cursor:pointer}.meta{font-size:11px;color:#989cc0}.err{color:#ff97ab}</style>\n' +
      '</head>\n<body>\n<main class="box">\n<h1><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-4px;margin-right:4px"><rect x="4.5" y="10" width="15" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg> NEXUS Vault</h1>\n<p>File terenkripsi: <b>' + escapeForHtml(payload.filename) + '</b><br><span class="meta">' + payload.size + ' byte • AES-256-GCM • PBKDF2 ' + payload.iterations + ' iterasi</span></p>\n' +
      '<input id="pw" type="password" autocomplete="current-password" placeholder="Masukkan password" aria-label="Password">\n' +
      '<button id="go" type="button">Dekripsi &amp; Unduh</button>\n<p class="err" id="err" role="alert"></p>\n</main>\n' +
      '<script type="application/json" id="vault-payload">' + data + '<\/script>\n' +
      '<script>\n(function(){\n' +
      'var p=JSON.parse(document.getElementById("vault-payload").textContent);\n' +
      'function u8(v){var s=atob(v),a=new Uint8Array(s.length);for(var i=0;i<s.length;i++)a[i]=s.charCodeAt(i);return a}\n' +
      'function b64(b){return btoa(String.fromCharCode.apply(null,new Uint8Array(b)))}\n' +
      'async function key(pw,salt,it){var m=await crypto.subtle.importKey("raw",new TextEncoder().encode(pw),"PBKDF2",false,["deriveKey"]);return crypto.subtle.deriveKey({name:"PBKDF2",salt:salt,iterations:it,hash:"SHA-256"},m,{name:"AES-GCM",length:256},false,["decrypt"])}\n' +
      'document.getElementById("go").addEventListener("click",async function(){\n' +
      'var err=document.getElementById("err");err.textContent="";var pw=document.getElementById("pw").value;\n' +
      'if(pw.length<8){err.textContent="Password minimal 8 karakter";return}\n' +
      'try{\n' +
      'var k=await key(pw,u8(p.salt),p.iterations);var b=u8(p.ciphertext),t=u8(p.tag),all=new Uint8Array(b.length+t.length);all.set(b,0);all.set(t,b.length);\n' +
      'var plain=new Uint8Array(await crypto.subtle.decrypt({name:"AES-GCM",iv:u8(p.iv),tagLength:128},k,all));\n' +
      'var blob=new Blob([plain],{type:"application/octet-stream"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=p.filename;document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(url)},2000);\n' +
      'document.getElementById("go").textContent="Berhasil — file diunduh";\n' +
      '}catch(e){err.textContent="Password salah atau file rusak."}\n' +
      '});\n})();\n<\/script>\n</body>\n</html>\n';
  }

  /* ------------------------------- UI toolkit ------------------------------ */
  async function fileBytes() {
    var input = document.getElementById('vault-file');
    var file = input && input.files && input.files[0];
    if (file) {
      if (file.size > 8 * 1024 * 1024) throw new Error('File terlalu besar (maks 8 MB).');
      return { bytes: new Uint8Array(await file.arrayBuffer()), filename: file.name };
    }
    var text = (document.getElementById('vault-text') || {}).value || '';
    if (!text.trim()) throw new Error('Pilih file atau isi teks terlebih dahulu.');
    return { bytes: utf8(text), filename: 'rahasia.txt' };
  }

  async function initUi() {
    var fileInput = document.getElementById('vault-file');
    if (!fileInput) return;
    var drop = document.getElementById('vault-drop');
    if (drop) {
      drop.addEventListener('click', function () { fileInput.click(); });
      drop.addEventListener('dragover', function (e) { e.preventDefault(); drop.classList.add('over'); });
      drop.addEventListener('dragleave', function () { drop.classList.remove('over'); });
      drop.addEventListener('drop', function (e) {
        e.preventDefault();
        drop.classList.remove('over');
        if (e.dataTransfer.files && e.dataTransfer.files[0]) {
          fileInput.files = e.dataTransfer.files;
          fileInput.dispatchEvent(new Event('change'));
        }
      });
      fileInput.addEventListener('change', function () {
        var label = document.getElementById('vault-file-name');
        if (label) label.textContent = fileInput.files[0] ? fileInput.files[0].name + ' (' + NEXUS.formatBytes(fileInput.files[0].size) + ')' : 'Maks 8 MB';
      });
    }

    var create = document.getElementById('vault-create');
    if (create) create.addEventListener('click', async function () {
      var password = (document.getElementById('vault-password') || {}).value || '';
      if (password.length < 8) { NEXUS.toastErr('Password minimal 8 karakter.'); return; }
      create.disabled = true;
      create.textContent = 'Mengenkripsi...';
      try {
        var item = await fileBytes();
        var payload = await encryptBytes(password, item.bytes, item.filename);
        var html = buildVaultHtml(payload);
        NEXUS.downloadText(item.filename.replace(/\.[^.]+$/, '') + '.vault.html', html, 'text/html;charset=utf-8');
        NEXUS.toastOk('Vault berhasil dibuat. Simpan file dan password Anda!');
      } catch (e) {
        NEXUS.toastErr(NEXUS.apiErrorMessage(e));
      } finally {
        create.disabled = false;
        create.textContent = 'Enkripsi & Download .vault.html';
      }
    });

    var decrypt = document.getElementById('vault-decrypt');
    var lastResult = null;
    if (decrypt) decrypt.addEventListener('click', async function () {
      var input = document.getElementById('vault-open');
      var password = (document.getElementById('vault-open-password') || {}).value || '';
      var file = input && input.files && input.files[0];
      if (!file) { NEXUS.toastErr('Pilih file .vault.html terlebih dahulu.'); return; }
      if (password.length < 8) { NEXUS.toastErr('Password minimal 8 karakter.'); return; }
      decrypt.disabled = true;
      decrypt.textContent = 'Mendekripsi...';
      try {
        var html = await file.text();
        var match = html.match(/<script type="application\/json" id="vault-payload">([\s\S]*?)<\/script>/i);
        if (!match) throw new Error('File bukan vault NEXUS yang valid.');
        var payload = JSON.parse(match[1].replace(/\\u003c/g, '<').replace(/\\u003e/g, '>').replace(/\\u0026/g, '&'));
        var bytes = await decryptPayload(payload, password);
        lastResult = { bytes: bytes, filename: payload.filename };
        var isText = /\.(txt|js|html|py|json|css|md|csv|xml)$/i.test(payload.filename);
        var output = document.getElementById('vault-open-output');
        var meta = document.getElementById('vault-open-meta');
        if (isText) {
          output.textContent = fromUtf8(bytes);
          if (meta) meta.textContent = payload.filename + ' • ' + NEXUS.formatBytes(bytes.length);
        } else {
          output.textContent = 'File biner ' + payload.filename + ' (' + NEXUS.formatBytes(bytes.length) + ') siap disimpan.';
          if (meta) meta.textContent = payload.filename;
        }
        NEXUS.toastOk('Dekripsi berhasil.');
      } catch (e) {
        NEXUS.toastErr('Gagal: password salah atau file rusak.');
        outputError();
      } finally {
        decrypt.disabled = false;
        decrypt.textContent = 'Dekripsi';
      }
      function outputError() {
        var output = document.getElementById('vault-open-output');
        if (output) output.textContent = '—';
        var meta = document.getElementById('vault-open-meta');
        if (meta) meta.textContent = 'Hasil dekripsi';
      }
    });

    var save = document.getElementById('vault-save');
    if (save) save.addEventListener('click', function () {
      if (!lastResult) { NEXUS.toastErr('Belum ada hasil dekripsi.'); return; }
      NEXUS.downloadText(lastResult.filename, lastResult.bytes, 'application/octet-stream');
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initUi);
  else initUi();

  window.NEXUS_VAULT = { encryptBytes: encryptBytes, decryptPayload: decryptPayload, buildVaultHtml: buildVaultHtml, ITERATIONS: ITERATIONS };
})();
