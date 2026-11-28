'use strict';

const { parentPort, workerData } = require('worker_threads');
const JavaScriptObfuscator = require('javascript-obfuscator');

try {
  const result = JavaScriptObfuscator.obfuscate(workerData.code, workerData.options);
  parentPort.postMessage({ ok: true, code: result.getObfuscatedCode() });
} catch (error) {
  parentPort.postMessage({
    ok: false,
    error: error && error.message ? String(error.message) : 'Obfuscator gagal.'
  });
}
