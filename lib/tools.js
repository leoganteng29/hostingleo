'use strict';

const { Worker } = require('worker_threads');
const JavaScriptObfuscator = require('javascript-obfuscator');
const { minify: minifyJs } = require('terser');
const { minify: minifyHtml } = require('html-minifier-terser');
const CleanCSS = require('clean-css');
const { getToolTimeoutMs, getLimits } = require('./env');
const { HttpError, badRequest, unprocessable, tooLarge } = require('./errors');

const LANGUAGES = new Set(['javascript', 'html', 'css', 'json', 'python']);
const OBFUSCATE_LANGUAGES = new Set(['javascript', 'html', 'python']);

function normalizeLanguage(value) {
  const raw = String(value || 'javascript').toLowerCase().trim();
  const map = {
    js: 'javascript',
    javascript: 'javascript',
    node: 'javascript',
    html: 'html',
    htm: 'html',
    css: 'css',
    json: 'json',
    py: 'python',
    python: 'python'
  };
  return map[raw] || raw;
}

function byteLength(value) {
  return Buffer.byteLength(String(value || ''), 'utf8');
}

function assertInput(code, maxBytes = getLimits().toolInput) {
  if (typeof code !== 'string') throw badRequest('Kode wajib berupa teks.');
  if (!code.trim()) throw badRequest('Kode tidak boleh kosong.');
  const size = byteLength(code);
  if (size > maxBytes) {
    throw tooLarge(`Ukuran input melebihi batas ${maxBytes} byte.`);
  }
  return size;
}

function assertOutput(code, maxBytes = 4 * 1024 * 1024) {
  const size = byteLength(code);
  if (size > maxBytes) {
    throw unprocessable(`Ukuran output melebihi batas ${maxBytes} byte.`);
  }
  return size;
}

function withTimeout(promise, ms, message) {
  let timer;
  return Promise.race([
    Promise.resolve(promise),
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(unprocessable(message)), ms);
    })
  ]).finally(() => clearTimeout(timer));
}

function obfuscatorOptions(level, target) {
  const safeLevel = ['low', 'medium', 'high'].includes(level) ? level : 'medium';
  const safeTarget = target === 'node' ? 'node' : 'browser';
  const base = {
    compact: true,
    identifierNamesGenerator: 'hexadecimal',
    identifiersPrefix: 'nx_',
    log: false,
    renameGlobals: false,
    selfDefending: false,
    simplify: true,
    stringArray: false,
    target: safeTarget,
    sourceMap: false,
    unicodeEscapeSequence: false
  };

  if (safeLevel === 'low') {
    return {
      ...base,
      controlFlowFlattening: false,
      deadCodeInjection: false,
      numbersToExpressions: false,
      splitStrings: false,
      stringArray: false
    };
  }

  if (safeLevel === 'medium') {
    return {
      ...base,
      controlFlowFlattening: true,
      controlFlowFlatteningThreshold: 0.25,
      deadCodeInjection: false,
      numbersToExpressions: true,
      splitStrings: true,
      splitStringsChunkLength: 12,
      stringArray: true,
      stringArrayCallsTransform: true,
      stringArrayEncoding: ['base64'],
      stringArrayIndexShift: true,
      stringArrayRotate: true,
      stringArrayShuffle: true,
      stringArrayThreshold: 0.75,
      stringArrayWrappersCount: 2,
      stringArrayWrappersType: 'function'
    };
  }

  return {
    ...base,
    controlFlowFlattening: true,
    controlFlowFlatteningThreshold: 0.55,
    deadCodeInjection: true,
    deadCodeInjectionThreshold: 0.12,
    numbersToExpressions: true,
    selfDefending: true,
    splitStrings: true,
    splitStringsChunkLength: 8,
    stringArray: true,
    stringArrayCallsTransform: true,
    stringArrayEncoding: ['rc4'],
    stringArrayIndexShift: true,
    stringArrayRotate: true,
    stringArrayShuffle: true,
    stringArrayThreshold: 0.9,
    stringArrayWrappersCount: 3,
    stringArrayWrappersType: 'function'
  };
}

function directObfuscate(code, options) {
  const result = JavaScriptObfuscator.obfuscate(code, options);
  return result.getObfuscatedCode();
}

function obfuscateWithWorker(code, options) {
  const timeout = getToolTimeoutMs();
  return new Promise((resolve, reject) => {
    let worker;
    let settled = false;
    let timer;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (worker) worker.terminate().catch(() => {});
      fn(value);
    };
    try {
      worker = new Worker(require.resolve('./obfuscator-worker.js'), {
        workerData: { code, options }
      });
    } catch {
      try {
        finish(resolve, directObfuscate(code, options));
      } catch (error) {
        finish(reject, toolError(error, 'Obfuscator gagal memproses kode.'));
      }
      return;
    }
    timer = setTimeout(() => {
      finish(
        reject,
        unprocessable('Proses obfuscate melebihi batas waktu. Gunakan level lebih rendah atau file lebih kecil.')
      );
    }, timeout);
    worker.once('message', (message) => {
      if (!message || message.ok !== true) {
        finish(
          reject,
          unprocessable(message && message.error ? message.error : 'Obfuscator gagal memproses kode.')
        );
        return;
      }
      finish(resolve, String(message.code || ''));
    });
    worker.once('error', (error) => {
      if (settled) return;
      try {
        finish(resolve, directObfuscate(code, options));
      } catch (directError) {
        finish(reject, toolError(directError, error.message || 'Worker obfuscator gagal.'));
      }
    });
    worker.once('exit', (code) => {
      if (!settled) {
        finish(
          reject,
          unprocessable(
            code === 0
              ? 'Worker obfuscator selesai tanpa output.'
              : 'Worker obfuscator berhenti sebelum selesai.'
          )
        );
      }
    });
  });
}

function toolError(error, fallback = 'Data tidak dapat diproses.') {
  if (error instanceof HttpError) return error;
  const message = error && error.message ? String(error.message) : fallback;
  const location = error && (error.line || error.col)
    ? { line: error.line || null, column: error.col || null }
    : undefined;
  return unprocessable(`${fallback} ${message}`.trim(), location);
}

function packJs(code) {
  const encoded = Buffer.from(code, 'utf8').toString('base64');
  const chunks = encoded.match(/.{1,160}/g) || [encoded];
  const literal = chunks.map((chunk) => `'${chunk}'`).join('+\n');
  return `/* NEXUS JS PACKER v1 — output eval */\n(function(){\n  var _s = ${literal};\n  var _b = atob(_s);\n  var _a = new Uint8Array(_b.length);\n  for (var _i = 0; _i < _b.length; _i++) _a[_i] = _b.charCodeAt(_i);\n  (0, eval)(new TextDecoder('utf-8').decode(_a));\n})();\n`;
}

function antiCopySnippet() {
  return `<script>
(function(){
  document.addEventListener('contextmenu', function(e){ e.preventDefault(); }, { passive: false });
  document.addEventListener('selectstart', function(e){ e.preventDefault(); }, { passive: false });
  document.addEventListener('copy', function(e){ e.preventDefault(); }, { passive: false });
  document.addEventListener('dragstart', function(e){ e.preventDefault(); }, { passive: false });
})();
</script>
<style>body{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}</style>`;
}

function obfuscateHtml(code, options = {}) {
  let original = String(code);
  if (options.antiCopy) {
    const snippet = antiCopySnippet();
    if (/<\/body\s*>/i.test(original)) {
      original = original.replace(/<\/body\s*>/i, `${snippet}\n</body>`);
    } else {
      original = `${original}\n${snippet}`;
    }
  }
  const encoded = Buffer.from(original, 'utf8').toString('base64');
  const chunks = encoded.match(/.{1,160}/g) || [encoded];
  const literal = chunks.map((chunk) => `'${chunk}'`).join('+\n');
  return `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>NEXUS Protected HTML</title>
<style>html,body{margin:0;min-height:100%;background:#07080c;color:#c8ff4d;font:14px/1.6 ui-monospace,SFMono-Regular,Menlo,monospace}body{display:grid;place-items:center;padding:24px}.nx{max-width:560px;border:1px solid rgba(200,255,77,.2);padding:24px;border-radius:16px;background:rgba(255,255,255,.03)}code{color:#8b9a95}</style>
</head>
<body>
<noscript>JavaScript diperlukan untuk membuka halaman ini.</noscript>
<div class="nx"><strong>NEXUS / PROTECTED DOCUMENT</strong><br><code>Membuka dokumen terenkode…</code></div>
<script>
(function(){
  var _s = ${literal};
  var _b = atob(_s);
  var _a = new Uint8Array(_b.length);
  for (var _i = 0; _i < _b.length; _i++) _a[_i] = _b.charCodeAt(_i);
  document.open();
  document.write(new TextDecoder('utf-8').decode(_a));
  document.close();
})();
</script>
</body>
</html>
`;
}

function obfuscatePython(code, options = {}) {
  const layers = Math.max(1, Math.min(5, Number(options.layers) || 1));
  let payload = Buffer.from(String(code), 'utf8');
  for (let i = 0; i < layers; i += 1) {
    payload = Buffer.from(zlibDeflate(payload));
    payload = Buffer.from(payload.toString('base64'), 'ascii');
  }
  const encoded = payload.toString('ascii');
  const chunks = encoded.match(/.{1,120}/g) || [encoded];
  const literal = chunks.map((chunk) => `    b'${chunk}'`).join('\n');
  return `# NEXUS PYTHON SHIELD — ${layers} layer (base64 + zlib + marshal)
import base64 as _nx_b64, zlib as _nx_zlib, marshal as _nx_marshal
_nx_payload = (
${literal}
)
for _nx_i in range(${layers}):
    _nx_payload = _nx_zlib.decompress(_nx_b64.b64decode(_nx_payload))
_nx_source = _nx_payload.decode("utf-8")
_nx_code = _nx_marshal.loads(_nx_marshal.dumps(compile(_nx_source, "<nexus-protected>", "exec")))
exec(_nx_code, {"__name__": "__main__", "__file__": "<nexus-protected>"})
`;
}

function zlibDeflate(buffer) {
  const zlib = require('zlib');
  return zlib.deflateSync(buffer, { level: 9 });
}

function stripPythonCommentsOutsideStrings(code) {
  const lines = String(code).replace(/\r\n?/g, '\n').split('\n');
  const output = [];
  let triple = null;
  for (const line of lines) {
    const wasInString = Boolean(triple);
    const trimmed = line.trimStart();
    if (!wasInString && (!trimmed || trimmed.startsWith('#'))) {
      continue;
    }
    if (wasInString) {
      output.push(line);
    } else {
      output.push(line.replace(/[ \t]+$/g, ''));
    }
    const singles = line.split("'''").length - 1;
    const doubles = line.split('"""').length - 1;
    for (let i = 0; i < singles; i += 1) triple = triple === "'''" ? null : triple || "'''";
    for (let i = 0; i < doubles; i += 1) triple = triple === '"""' ? null : triple || '"""';
  }
  while (output.length && !output[0].trim()) output.shift();
  while (output.length && !output[output.length - 1].trim()) output.pop();
  return `${output.join('\n')}\n`;
}

async function beautifyPython(code) {
  try {
    const { format } = await import('@wasm-fmt/ruff_fmt');
    return format(String(code), { lineWidth: 100 });
  } catch (error) {
    throw unprocessable(`Python tidak valid: ${error.message || 'format gagal'}`);
  }
}

async function beautify(code, language) {
  const prettier = await import('prettier');
  const parsers = {
    javascript: 'babel',
    html: 'html',
    css: 'css',
    json: 'json',
    python: null
  };
  if (language === 'python') return beautifyPython(code);
  const parser = parsers[language];
  if (!parser) throw badRequest('Bahasa tidak didukung untuk beautify.');
  try {
    return await prettier.format(String(code), {
      parser,
      printWidth: 100,
      tabWidth: 2,
      useTabs: false,
      semi: true,
      singleQuote: true,
      trailingComma: 'es5'
    });
  } catch (error) {
    throw toolError(error, 'Kode tidak valid:');
  }
}

async function minifyCode(code, language) {
  if (language === 'json') {
    try {
      return JSON.stringify(JSON.parse(code));
    } catch (error) {
      throw unprocessable(`JSON tidak valid: ${error.message}`);
    }
  }
  if (language === 'python') {
    return stripPythonCommentsOutsideStrings(code);
  }
  if (language === 'javascript') {
    try {
      const result = await minifyJs(String(code), {
        compress: {
          passes: 2,
          drop_debugger: true,
          dead_code: true
        },
        mangle: true,
        format: {
          comments: false,
          ascii_only: false
        }
      });
      if (!result || typeof result.code !== 'string') {
        throw new Error('Terser tidak menghasilkan output.');
      }
      return result.code;
    } catch (error) {
      throw toolError(error, 'JavaScript tidak valid:');
    }
  }
  if (language === 'css') {
    const result = new CleanCSS({ level: 2, sourceMap: false }).minify(String(code));
    if (result.errors && result.errors.length) {
      throw unprocessable(`CSS tidak valid: ${result.errors.join(' ')}`);
    }
    return result.styles || '';
  }
  if (language === 'html') {
    try {
      return await minifyHtml(String(code), {
        collapseWhitespace: true,
        removeComments: true,
        removeRedundantAttributes: true,
        removeEmptyAttributes: false,
        useShortDoctype: true,
        minifyCSS: true,
        minifyJS: true,
        keepClosingSlash: true,
        caseSensitive: true
      });
    } catch (error) {
      throw toolError(error, 'HTML tidak valid:');
    }
  }
  throw badRequest('Bahasa tidak didukung untuk minify.');
}

async function processTool({
  action,
  language,
  code,
  level = 'medium',
  options = {}
}) {
  const started = Date.now();
  const lang = normalizeLanguage(language);
  const safeLevel = ['low', 'medium', 'high'].includes(level) ? level : 'medium';
  const maxBytes = getLimits().toolInput;
  const inputBytes = assertInput(code, maxBytes);

  if (action === 'obfuscate') {
    if (!OBFUSCATE_LANGUAGES.has(lang)) {
      throw badRequest('Obfuscate mendukung JavaScript, HTML, dan Python.');
    }
    let output;
    if (lang === 'javascript') {
      output = await obfuscateWithWorker(code, obfuscatorOptions(safeLevel, options.target));
      if (options.packer) output = packJs(output);
    } else if (lang === 'html') {
      output = obfuscateHtml(code, { antiCopy: Boolean(options.antiCopy) });
    } else {
      output = obfuscatePython(code, { layers: options.layers });
    }
    const outputBytes = assertOutput(output);
    return {
      action,
      language: lang,
      level: lang === 'javascript' ? safeLevel : undefined,
      code: output,
      inputBytes,
      outputBytes,
      durationMs: Date.now() - started
    };
  }

  if (action === 'minify' || action === 'beautify') {
    if (!LANGUAGES.has(lang)) {
      throw badRequest('Operasi ini mendukung JavaScript, HTML, CSS, JSON, dan Python.');
    }
    const output =
      action === 'minify'
        ? await withTimeout(
            minifyCode(code, lang),
            getToolTimeoutMs(),
            'Proses minify melebihi batas waktu.'
          )
        : await withTimeout(
            beautify(code, lang),
            getToolTimeoutMs(),
            'Proses beautify melebihi batas waktu.'
          );
    const outputBytes = assertOutput(output);
    return {
      action,
      language: lang,
      code: output,
      inputBytes,
      outputBytes,
      durationMs: Date.now() - started
    };
  }

  throw badRequest('Aksi tool tidak dikenal.');
}

function languageFromFilename(filename) {
  const ext = String(filename || '').toLowerCase().split('.').pop();
  return (
    {
      js: 'javascript',
      mjs: 'javascript',
      cjs: 'javascript',
      jsx: 'javascript',
      ts: 'javascript',
      tsx: 'javascript',
      html: 'html',
      htm: 'html',
      css: 'css',
      json: 'json',
      py: 'python'
    }[ext] || 'plaintext'
  );
}

function extensionForLanguage(language) {
  return (
    {
      javascript: 'js',
      html: 'html',
      css: 'css',
      json: 'json',
      python: 'py'
    }[normalizeLanguage(language)] || 'txt'
  );
}

module.exports = {
  LANGUAGES,
  OBFUSCATE_LANGUAGES,
  normalizeLanguage,
  processTool,
  minifyCode,
  beautify,
  obfuscateHtml,
  obfuscatePython,
  packJs,
  languageFromFilename,
  extensionForLanguage,
  stripPythonCommentsOutsideStrings,
  byteLength
};
