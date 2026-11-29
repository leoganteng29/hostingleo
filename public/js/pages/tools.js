/* ==========================================================================
   NEXUS CODE HUB — tools.js
   Binding UI untuk semua Code Tools. Semua kode user dirender sebagai teks.
   ========================================================================== */
(function () {
  'use strict';
  var N = window.NEXUS;
  if (!N) return;
  var $ = function (id) { return document.getElementById(id); };

  /* ---------------------------- obfuscate / format -------------------------- */
  function sampleCode(lang) {
    if (lang === 'html') return '<!DOCTYPE html>\n<html>\n<head><title>Contoh</title></head>\n<body>\n  <h1 id="judul">Halo NEXUS</h1>\n  <script>console.log("Halo dari HTML");<\/script>\n</body>\n</html>';
    if (lang === 'python') return 'def sapa(nama):\n    pesan = "Halo " + nama\n    print(pesan)\n    return pesan\n\nsapa("NEXUS")';
    return 'function sapa(nama) {\n  const pesan = "Halo " + nama;\n  console.log(pesan);\n  return pesan;\n}\nsapa("NEXUS");';
  }

  /* ------------------ upload file jadi input (tanpa tempel kode) ------------- */
  function setFileChip(chip, file) {
    if (!chip) return;
    chip.hidden = false;
    chip.innerHTML = '';
    var dot = document.createElement('span');
    dot.className = 'dot';
    var name = document.createElement('span');
    name.textContent = file.name;
    var meta = document.createElement('span');
    meta.className = 'meta';
    meta.textContent = N.formatBytes(file.size);
    chip.appendChild(dot);
    chip.appendChild(name);
    chip.appendChild(meta);
  }

  function showPreview(preview, text) {
    if (!preview) return;
    preview.textContent = text ? text.slice(0, 4000) : '(file kosong)';
  }

  function bindUploads() {
    document.querySelectorAll('.js-upload').forEach(function (zone) {
      var targetId = zone.getAttribute('data-target');
      var target = $(targetId);
      var picker = zone.querySelector('input[type="file"]');
      if (!target || !picker) return;
      var chip = $(zone.getAttribute('data-chip') || '');
      var preview = $(zone.getAttribute('data-preview') || '');
      var maxMb = Number(zone.getAttribute('data-limit') || 4);

      function load(file) {
        if (!file) return;
        if (file.size > maxMb * 1024 * 1024) {
          N.toastErr('File terlalu besar. Maksimal ' + maxMb + ' MB.');
          return;
        }
        var reader = new FileReader();
        reader.onload = function () {
          var text = String(reader.result == null ? '' : reader.result);
          N.setEditorValue(targetId, text);
          showPreview(preview, text);
          setFileChip(chip, file);
          N.toastOk('File dimuat: ' + file.name);
          target.dispatchEvent(new Event('input', { bubbles: true }));
        };
        reader.onerror = function () { N.toastErr('Gagal membaca file.'); };
        reader.readAsText(file);
      }

      picker.addEventListener('change', function () { load(picker.files && picker.files[0]); });
      zone.addEventListener('click', function (event) {
        if (event.target !== picker) picker.click();
      });
      ['dragenter', 'dragover'].forEach(function (type) {
        zone.addEventListener(type, function (event) {
          event.preventDefault();
          event.stopPropagation();
          zone.classList.add('over');
        });
      });
      ['dragleave', 'dragend', 'drop'].forEach(function (type) {
        zone.addEventListener(type, function (event) {
          event.preventDefault();
          event.stopPropagation();
          zone.classList.remove('over');
        });
      });
      zone.addEventListener('drop', function (event) {
        load(event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0]);
      });
    });
  }

  function loadSample(targetId, previewId, chipId, lang) {
    var code = sampleCode(lang);
    N.setEditorValue(targetId, code);
    showPreview($(previewId), code);
    var chip = $(chipId);
    if (chip) chip.hidden = true;
  }

  async function runTool(action, prefix) {
    var lang = $(prefix + '-language').value;
    var code = $(prefix + '-input').value;
    var level = action === 'obfuscate' ? ($('obf-level') || {}).value || 'medium' : undefined;
    var options = {};
    if (action === 'obfuscate') {
      options.packer = !!($('obf-packer') && $('obf-packer').checked);
      options.antiCopy = !!($('obf-anticopy') && $('obf-anticopy').checked);
      options.layers = Math.min(5, Math.max(1, parseInt(($('obf-layers') || {}).value, 10) || 2));
      options.target = 'browser';
    }
    if (!code.trim()) { N.toastErr('Kode sumber tidak boleh kosong.'); return; }
    var button = $(prefix + '-run');
    var status = $(prefix + '-status');
    if (button) { button.disabled = true; button.textContent = 'Memproses...'; }
    if (status) status.textContent = 'Memproses...';
    try {
      var body = { action: action, language: lang, code: code };
      if (level) body.level = level;
      if (action === 'obfuscate') body.options = options;
      var data = await N.apiFetch('/api/tools/process', { method: 'POST', body: body });
      var out = $(prefix + '-output');
      out.textContent = data.code || '';
      var meta = $(prefix + '-meta');
      if (meta) meta.textContent = lang + ' • ' + N.formatBytes(data.inputBytes) + ' / ' + N.formatBytes(data.outputBytes) + ' • ' + data.durationMs + ' ms';
      if (status) status.textContent = 'Selesai';
      N.toastOk('Proses selesai dalam ' + data.durationMs + ' ms.');
    } catch (e) {
      if (status) status.textContent = 'Gagal';
      N.toastErr(N.apiErrorMessage(e));
    } finally {
      if (button) { button.disabled = false; button.textContent = action === 'obfuscate' ? 'Obfuscate' : 'Proses'; }
    }
  }

  function initFormatMode() {
    var group = document.querySelector('.pill-tabs');
    if (!group) return;
    group.querySelectorAll('button').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var meta = $('fmt-meta');
        if (meta) meta.textContent = 'Mode: ' + btn.textContent + ' • ' + btn.getAttribute('data-mode');
      });
    });
  }

  window.NEXUS_PAGES.formatNow = function () {
    var active = document.querySelector('.pill-tabs button.active');
    var mode = active ? active.getAttribute('data-mode') : 'minify';
    var lang = $('fmt-language').value;
    var code = $('fmt-input').value;
    if (!code.trim()) { N.toastErr('Input tidak boleh kosong.'); return; }
    N.apiFetch('/api/tools/process', { method: 'POST', body: { action: mode, language: lang, code: code } })
      .then(function (data) {
        $('fmt-output').textContent = data.code || '';
        $('fmt-meta').textContent = lang + ' • ' + mode + ' • ' + N.formatBytes(data.inputBytes) + ' / ' + N.formatBytes(data.outputBytes);
        N.toastOk('Selesai.');
      })
      .catch(function (e) { N.toastErr(N.apiErrorMessage(e)); });
  };

  /* ----------------------------- encode / hash ------------------------------ */
  function bytesToUtf8(bytes) { return new TextDecoder('utf-8', { fatal: false }).decode(bytes); }

  function initEncode() {
    var out = $('enc-output');
    var text = $('enc-text');
    function set(value) { out.value = value; }
    function safeB64decode(value) {
      try {
        var bin = atob(value.replace(/\s/g, ''));
        var arr = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        return bytesToUtf8(arr);
      } catch (e) { throw new Error('Base64 tidak valid.'); }
    }
    $('enc-b64').addEventListener('click', function () { set(btoa(unescape(encodeURIComponent(text.value)))); });
    $('dec-b64').addEventListener('click', function () { try { set(safeB64decode(out.value || text.value)); } catch (e) { N.toastErr(e.message); } });
    $('enc-hex').addEventListener('click', function () {
      var bytes = new TextEncoder().encode(text.value);
      set(Array.prototype.map.call(bytes, function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''));
    });
    $('dec-hex').addEventListener('click', function () {
      try {
        var src = (out.value || text.value).replace(/0x/g, '').replace(/\s/g, '');
        if (src.length % 2) throw new Error('Hex tidak valid.');
        var arr = new Uint8Array(src.length / 2);
        for (var i = 0; i < arr.length; i++) arr[i] = parseInt(src.substr(i * 2, 2), 16);
        set(bytesToUtf8(arr));
      } catch (e) { N.toastErr('Hex tidak valid.'); }
    });
    $('enc-url').addEventListener('click', function () { set(encodeURIComponent(text.value)); });
    $('dec-url').addEventListener('click', function () { try { set(decodeURIComponent(out.value || text.value)); } catch (e) { N.toastErr('URL encode tidak valid.'); } });
  }

  /* MD5 ringan,Used untuk kompatibilitas (SHA via WebCrypto). */
  function md5Hex(input) {
    function u(s) {
      var b = new TextEncoder().encode(s), l = b.length;
      b = new Uint8Array(((l + 8) >> 6) * 64 + 64);
      b.set(new TextEncoder().encode(s));
      b[l] = 0x80;
      var bit = l * 8;
      var dv = new DataView(b.buffer);
      dv.setUint32(b.length - 8, bit >>> 0, true);
      dv.setUint32(b.length - 4, Math.floor(bit / 4294967296), true);
      return b;
    }
    function rol(x, n) { return (x << n) | (x >>> (32 - n)); }
    var S = [7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21];
    var K = new Uint32Array(64);
    for (var i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0;
    var buf = u(input), dv = new DataView(buf.buffer);
    var a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    for (var off = 0; off < buf.length; off += 64) {
      var M = new Uint32Array(16);
      for (var j = 0; j < 16; j++) M[j] = dv.getUint32(off + j * 4, true);
      var A = a0, B = b0, C = c0, D = d0;
      for (var k = 0; k < 64; k++) {
        var F, g;
        if (k < 16) { F = (B & C) | (~B & D); g = k; }
        else if (k < 32) { F = (D & B) | (~D & C); g = (5 * k + 1) % 16; }
        else if (k < 48) { F = B ^ C ^ D; g = (3 * k + 5) % 16; }
        else { F = C ^ (B | ~D); g = (7 * k) % 16; }
        var tmp = D; D = C; C = B;
        B = (B + rol((A + F + K[k] + M[g]) >>> 0, S[k])) >>> 0;
        A = tmp;
      }
      a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
    }
    var out = '';
    [a0, b0, c0, d0].forEach(function (v) {
      var d = new DataView(new ArrayBuffer(4));
      d.setUint32(0, v, true);
      for (var q = 0; q < 4; q++) out += ('0' + d.getUint8(q).toString(16)).slice(-2);
    });
    return out;
  }

  function initHash() {
    var target = $('hash-output');
    if (!target) return;
    document.querySelectorAll('[data-hash]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        var alg = btn.getAttribute('data-hash');
        var value = $('hash-text').value;
        target.textContent = 'Menghitung...';
        try {
          if (alg === 'MD5') target.textContent = md5Hex(value);
          else {
            var data = await crypto.subtle.digest(alg, new TextEncoder().encode(value));
            var bytes = new Uint8Array(data);
            target.textContent = Array.prototype.map.call(bytes, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
          }
        } catch (e) { target.textContent = 'Error: ' + e.message; }
      });
    });
    var jwt = $('jwt-decode');
    if (jwt) jwt.addEventListener('click', function () {
      try {
        var token = ($('jwt-input').value || '').trim();
        var parts = token.split('.');
        if (parts.length !== 3) throw new Error('JWT harus memiliki 3 bagian.');
        function decode(part) {
          var s = part.replace(/-/g, '+').replace(/_/g, '/');
          while (s.length % 4) s += '=';
          return JSON.parse(bytesToUtf8(new Uint8Array(Array.prototype.map.call(atob(s), function (c) { return c.charCodeAt(0); }))));
        }
        var result = { header: decode(parts[0]), payload: decode(parts[1]), signatureLength: parts[2].length };
        $('jwt-output').textContent = JSON.stringify(result, null, 2);
      } catch (e) { $('jwt-output').textContent = 'Error: ' + e.message; }
    });
  }

  /* --------------------------- file / base64 / ZIP --------------------------- */
  var CRC_TABLE = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    var c = 0xffffffff;
    for (var i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  function dosTime(date) {
    var time = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
    var day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
    return { time: time, date: day };
  }

  async function createZip(files) {
    var chunks = [];
    var central = [];
    var offset = 0;
    var now = dosTime(new Date());
    for (var i = 0; i < files.length; i++) {
      var file = files[i];
      var nameBytes = new TextEncoder().encode(file.name.replace(/\\/g, '/').slice(0, 200));
      var data = new Uint8Array(await file.arrayBuffer());
      var crc = crc32(data);
      var local = new Uint8Array(30 + nameBytes.length);
      var lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, 0, true);
      lv.setUint16(10, now.time, true);
      lv.setUint16(12, now.date, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, data.length, true);
      lv.setUint32(22, data.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      local.set(nameBytes, 30);
      chunks.push(local, data);

      var cd = new Uint8Array(46 + nameBytes.length);
      var cv = new DataView(cd.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, now.time, true);
      cv.setUint16(14, now.date, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint32(42, offset, true);
      cd.set(nameBytes, 46);
      central.push(cd);
      offset += local.length + data.length;
    }
    var centralSize = central.reduce(function (a, b) { return a + b.length; }, 0);
    var end = new Uint8Array(22);
    var ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    return new Blob(chunks.concat(central, [end]), { type: 'application/zip' });
  }

  async function inflateRaw(bytes) {
    if (typeof DecompressionStream === 'undefined') throw new Error('Browser tidak mendukung ZIP terkompresi. Gunakan Chrome/Edge terbaru.');
    var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  async function extractZip(arrayBuffer) {
    var bytes = new Uint8Array(arrayBuffer);
    var dv = new DataView(arrayBuffer);
    var eocd = -1;
    for (var i = bytes.length - 22; i >= Math.max(0, bytes.length - 66000); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('Arsip ZIP tidak valid.');
    var count = dv.getUint16(eocd + 10, true);
    var pos = dv.getUint32(eocd + 16, true);
    var results = [];
    for (var n = 0; n < count; n++) {
      if (dv.getUint32(pos, true) !== 0x02014b50) break;
      var method = dv.getUint16(pos + 10, true);
      var compSize = dv.getUint32(pos + 20, true);
      var nameLen = dv.getUint16(pos + 28, true);
      var extraLen = dv.getUint16(pos + 30, true);
      var commentLen = dv.getUint16(pos + 32, true);
      var localOff = dv.getUint32(pos + 42, true);
      var name = new TextDecoder().decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
      var lNameLen = dv.getUint16(localOff + 26, true);
      var lExtraLen = dv.getUint16(localOff + 28, true);
      var start = localOff + 30 + lNameLen + lExtraLen;
      var compressed = bytes.subarray(start, start + compSize);
      var data = method === 0 ? compressed : await inflateRaw(compressed);
      results.push({ name: name, bytes: data });
      pos += 46 + nameLen + extraLen + commentLen;
    }
    return results;
  }

  function initConvert() {
    var toB64 = $('file-to-b64');
    if (toB64) toB64.addEventListener('click', function () {
      var file = $('b64-file').files[0];
      if (!file) { N.toastErr('Pilih file terlebih dahulu.'); return; }
      if (file.size > 6 * 1024 * 1024) { N.toastErr('Maks 6 MB untuk konversi base64.'); return; }
      var reader = new FileReader();
      reader.onload = function () { $('file-b64').value = String(reader.result); N.toastOk('File dikonversi ke base64.'); };
      reader.onerror = function () { N.toastErr('Gagal membaca file.'); };
      reader.readAsDataURL(file);
    });
    var toFile = $('b64-to-file');
    if (toFile) toFile.addEventListener('click', function () {
      var value = ($('file-b64').value || '').trim();
      if (!value) { N.toastErr('Tempel base64 terlebih dahulu.'); return; }
      try {
        var mime = 'application/octet-stream';
        var data = value;
        if (value.indexOf(',') !== -1 && /^data:/.test(value)) {
          mime = value.slice(5, value.indexOf(';')) || mime;
          data = value.slice(value.indexOf(',') + 1);
        }
        var bin = atob(data);
        var arr = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        var name = $('b64-filename').value || 'file.bin';
        N.downloadText(name, arr, mime);
        N.toastOk('File siap diunduh.');
      } catch (e) { N.toastErr('Base64 tidak valid.'); }
    });
    var zipCreate = $('zip-create');
    if (zipCreate) zipCreate.addEventListener('click', async function () {
      var files = Array.prototype.slice.call($('zip-files').files || []);
      if (!files.length) { N.toastErr('Pilih minimal satu file.'); return; }
      zipCreate.disabled = true;
      try {
        var blob = await createZip(files);
        N.downloadText('nexus-archive.zip', new Uint8Array(await blob.arrayBuffer()), 'application/zip');
        $('zip-list').textContent = files.length + ' file dibungkus (' + N.formatBytes(blob.size) + ').';
        N.toastOk('ZIP dibuat.');
      } catch (e) { N.toastErr(e.message); }
      finally { zipCreate.disabled = false; }
    });
    var zipExtract = $('zip-extract');
    if (zipExtract) zipExtract.addEventListener('click', async function () {
      var file = $('zip-open').files[0];
      if (!file) { N.toastErr('Pilih file .zip.'); return; }
      zipExtract.disabled = true;
      try {
        var items = await extractZip(await file.arrayBuffer());
        var list = $('zip-list');
        list.innerHTML = '';
        items.slice(0, 60).forEach(function (item) {
          var row = document.createElement('div');
          row.className = 'paste-item';
          row.innerHTML = '<span class="pi-icon">' + N.icon('fileText', 'ui-ico') + '</span><span class="pi-main"><b></b><span>' + N.formatBytes(item.bytes.length) + '</span></span>';
          row.querySelector('b').textContent = item.name;
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'btn btn-sm';
          btn.textContent = 'Simpan';
          btn.addEventListener('click', function () { N.downloadText(item.name.split('/').pop(), item.bytes, 'application/octet-stream'); });
          row.appendChild(btn);
          list.appendChild(row);
        });
        N.toastOk(items.length + ' file diekstrak.');
      } catch (e) { N.toastErr(e.message); }
      finally { zipExtract.disabled = false; }
    });
  }

  /* --------------------------------- diff ---------------------------------- */
  function diffRows(a, b) {
    var A = a.replace(/\r\n?/g, '\n').split('\n');
    var B = b.replace(/\r\n?/g, '\n').split('\n');
    if (A.length > 320 || B.length > 320) return '<tr><td class="ln">!</td><td>Batas 320 baris per sisi untuk perbandingan.</td></tr>';
    var n = A.length, m = B.length;
    var dp = [];
    for (var i = 0; i <= n; i++) dp.push(new Uint16Array(m + 1));
    for (var x = n - 1; x >= 0; x--) {
      for (var y = m - 1; y >= 0; y--) {
        dp[x][y] = A[x] === B[y] ? dp[x + 1][y + 1] + 1 : Math.max(dp[x + 1][y], dp[x][y + 1]);
      }
    }
    var rows = '';
    var i2 = 0, j2 = 0;
    while (i2 < n && j2 < m) {
      if (A[i2] === B[j2]) { rows += row('', N.escapeHtml(A[i2]), i2 + 1, j2 + 1); i2++; j2++; }
      else if (dp[i2 + 1][j2] >= dp[i2][j2 + 1]) { rows += row('del', '- ' + N.escapeHtml(A[i2]), i2 + 1, ''); i2++; }
      else { rows += row('add', '+ ' + N.escapeHtml(B[j2]), '', j2 + 1); j2++; }
    }
    while (i2 < n) { rows += row('del', '- ' + N.escapeHtml(A[i2]), i2 + 1, ''); i2++; }
    while (j2 < m) { rows += row('add', '+ ' + N.escapeHtml(B[j2]), '', j2 + 1); j2++; }
    return rows || '<tr><td class="ln">' + (N.icon ? N.icon('check', 'ui-ico') : '') + '</td><td>Kedua versi identik.</td></tr>';
    function row(cls, text, lnA, lnB) {
      return '<tr class="' + cls + '"><td class="ln">' + (lnA || lnB || '·') + '</td><td>' + text + '</td></tr>';
    }
  }

  function analyze() {
    var code = $('analyze-input').value;
    $('an-bytes').textContent = N.formatBytes(new TextEncoder().encode(code).length);
    $('an-lines').textContent = String(code.split('\n').length);
    $('an-chars').textContent = String(code.length);
    var status = $('an-status');
    var ok = false;
    var message = '';
    try {
      var trimmed = code.trim();
      if (!trimmed) throw new Error('Kosong');
      if (trimmed[0] === '{' || trimmed[0] === '[') { JSON.parse(trimmed); ok = true; message = 'JSON valid'; }
      else if (/<\/?[a-zA-Z][\w-]*[\s>/]/.test(trimmed)) {
        var stack = [];
        var re = /<\/?([a-zA-Z][\w-]*)\b[^>]*?(\/?)>/g;
        var m;
        while ((m = re.exec(trimmed)) !== null) {
          if (/^(br|img|input|meta|link|hr)$/i.test(m[1]) || m[2] === '/') continue;
          if (m[0][1] === '/') stack.pop(); else stack.push(m[1]);
        }
        ok = stack.length === 0;
        message = ok ? 'HTML seimbang' : 'Tag belum tutup';
      } else { new Function(code); ok = true; message = 'JS valid'; }
    } catch (e) { message = e.message.slice(0, 24) || 'Error syntax'; }
    status.textContent = message;
    status.style.fontSize = '15px';
    status.className = 'stat-value ' + (ok ? '' : 'muted');
  }

  /* ---------------------------------- boot ---------------------------------- */
  function boot() {
    var obfRun = $('obf-run');
    if (!obfRun) return;
    bindUploads();
    obfRun.addEventListener('click', function () { runTool('obfuscate', 'obf'); });
    $('fmt-run').addEventListener('click', window.NEXUS_PAGES.formatNow);
    $('obf-sample').addEventListener('click', function () {
      loadSample('obf-input', 'obf-preview', 'obf-file-chip', $('obf-language').value);
      N.toastInfo('Contoh dimuat.');
    });
    $('obf-language').addEventListener('change', function () {
      var lang = $('obf-language').value;
      var accept = { javascript: '.js,.mjs,.txt', html: '.html,.htm,.txt', python: '.py,.txt' };
      var picker = $('obf-file');
      if (picker) picker.accept = accept[lang] || '.js,.html,.py,.txt';
    });
    $('fmt-language').addEventListener('change', function () {
      var lang = $('fmt-language').value;
      var accept = { javascript: '.js,.mjs,.txt', html: '.html,.htm,.txt', css: '.css,.txt', json: '.json,.txt', python: '.py,.txt' };
      var picker = $('fmt-file');
      if (picker) picker.accept = accept[lang] || '.js,.html,.css,.json,.py,.txt';
    });
    $('obf-download').addEventListener('click', function () {
      var lang = $('obf-language').value;
      var ext = lang === 'python' ? 'py' : lang === 'html' ? 'html' : 'js';
      N.downloadText('nexus-obfuscated.' + ext, $('obf-output').textContent, 'text/plain;charset=utf-8');
    });
    loadSample('obf-input', 'obf-preview', 'obf-file-chip', 'javascript');
    initFormatMode();
    initEncode();
    initHash();
    initConvert();
    $('diff-run').addEventListener('click', function () {
      var a = $('diff-left').value, b = $('diff-right').value;
      $('diff-table').tBodies[0].innerHTML = diffRows(a, b);
      $('diff-meta').textContent = a.split('\n').length + ' baris vs ' + b.split('\n').length + ' baris';
    });
    $('analyze-run').addEventListener('click', analyze);
    loadSample('analyze-input', 'analyze-preview', 'analyze-file-chip', 'javascript');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
