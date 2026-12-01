#!/usr/bin/env node
/**
 * Zero-dependency build script for AdaptLayout.
 * Produces:
 *   - dist/adaptlayout-core.mjs
 *   - dist/adaptlayout-core.cjs
 *   - dist/adaptlayout-runtime.js (single-file browser IIFE/UMD, < 30 KB)
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

const CORE_FILES = [
  'src/core/readability.js',
  'src/core/matcher.js',
  'src/core/autofit.js'
];
const RUNTIME_FILE = 'src/runtime/browser_runtime.js';

const CORE_EXPORTS = [
  'VERSION',
  'GSTD_VERSION',
  'PROFILES',
  'DEFAULT_DEVICES',
  'computeReadability',
  'detectArchetype',
  'enforceGstdFloor',
  'computeAutoTokens',
  'DEFAULT_MACROS',
  'deviceKey',
  'createDefaultConfig',
  'findNearestDeviceOverride',
  'matchBestLayout',
  'pruneSparseOverrides',
  'countManualOverrides',
  'setScopeOverride',
  'generateStaticCss',
  'computeAutoFitPatch'
];

function stripImports(code) {
  return code.replace(/^import\s+[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '').trim();
}

function stripExportKeywords(code) {
  return code.replace(/^export\s+(?=(?:const|let|var|function|class)\b)/gm, '');
}

/**
 * Safe zero-dependency JS compactor (strips comments & excess indentation
 * while preserving strings, template literals, and regex literals).
 */
function compactJs(src) {
  let out = '';
  const n = src.length;
  let i = 0;
  let prevSig = '';

  const regexStarters = new Set(['(', ',', '=', '[', '!', '&', '|', '?', ':', ';', '{', '}', '\n', '']);

  while (i < n) {
    const ch = src[i];
    const next = src[i + 1];

    // Single or double quoted string
    if (ch === "'" || ch === '"') {
      const quote = ch;
      out += ch;
      i += 1;
      while (i < n) {
        const c = src[i];
        out += c;
        i += 1;
        if (c === '\\' && i < n) {
          out += src[i];
          i += 1;
        } else if (c === quote) {
          break;
        }
      }
      prevSig = quote;
      continue;
    }

    // Template literal
    if (ch === '`') {
      out += ch;
      i += 1;
      while (i < n) {
        const c = src[i];
        out += c;
        i += 1;
        if (c === '\\' && i < n) {
          out += src[i];
          i += 1;
        } else if (c === '`') {
          break;
        }
      }
      prevSig = '`';
      continue;
    }

    // Line comment
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < n && src[i] !== '\n') i += 1;
      continue;
    }

    // Block comment
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) i += 1;
      i += 2;
      continue;
    }

    // Regex literal
    if (ch === '/' && regexStarters.has(prevSig)) {
      out += ch;
      i += 1;
      let inClass = false;
      while (i < n) {
        const c = src[i];
        out += c;
        i += 1;
        if (c === '\\' && i < n) {
          out += src[i];
          i += 1;
        } else if (c === '[') {
          inClass = true;
        } else if (c === ']') {
          inClass = false;
        } else if (c === '/' && !inClass) {
          break;
        }
      }
      prevSig = '/';
      continue;
    }

    // Whitespace normalization
    if (ch === '\r') {
      i += 1;
      continue;
    }
    if (ch === '\n') {
      if (out.length > 0 && out[out.length - 1] !== '\n') {
        out += '\n';
      }
      i += 1;
      while (i < n && (src[i] === ' ' || src[i] === '\t' || src[i] === '\r' || src[i] === '\n')) i += 1;
      prevSig = '\n';
      continue;
    }
    if (ch === ' ' || ch === '\t') {
      if (out.length > 0 && out[out.length - 1] !== ' ' && out[out.length - 1] !== '\n') {
        out += ' ';
      }
      i += 1;
      continue;
    }

    out += ch;
    prevSig = ch;
    i += 1;
  }

  return out.trim() + '\n';
}

function readSource(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

async function build() {
  fs.mkdirSync(DIST, { recursive: true });

  const coreParts = CORE_FILES.map((f) => stripExportKeywords(stripImports(readSource(f))));
  const coreBody = coreParts.join('\n\n');
  const runtimeBody = stripExportKeywords(stripImports(readSource(RUNTIME_FILE)))
    .replace('function createBrowserRuntime(core = coreApi)', 'function createBrowserRuntime(core)');

  const banner = '/* AdaptLayout v1.0.0 | MIT License | https://github.com/yinrong/adaptlayout */\n';

  // 1. ESM Core Bundle
  const esmCore = `${banner}${coreBody}

export {
  ${CORE_EXPORTS.join(',\n  ')}
};

export default {
  ${CORE_EXPORTS.join(',\n  ')}
};
`;

  // 2. CJS Core Bundle
  const cjsCore = `${banner}'use strict';

${coreBody}

module.exports = {
  ${CORE_EXPORTS.join(',\n  ')}
};
`;

  // 3. Browser Runtime IIFE + UMD Bundle (< 30 KB)
  const rawRuntimeBundle = `(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.AdaptLayout = api;
  }
  if (typeof document !== 'undefined' && document.documentElement) {
    api.init();
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
${coreBody}

  var coreBundle = {
    ${CORE_EXPORTS.join(', ')}
  };

${runtimeBody}

  return createBrowserRuntime(coreBundle);
});
`;

  const runtimeBundle = banner + compactJs(rawRuntimeBundle);

  // Syntax-verify runtime bundle before writing
  new Function(runtimeBundle);

  const esmPath = path.join(DIST, 'adaptlayout-core.mjs');
  const cjsPath = path.join(DIST, 'adaptlayout-core.cjs');
  const runtimePath = path.join(DIST, 'adaptlayout-runtime.js');

  fs.writeFileSync(esmPath, esmCore, 'utf8');
  fs.writeFileSync(cjsPath, cjsCore, 'utf8');
  fs.writeFileSync(runtimePath, runtimeBundle, 'utf8');

  // Verify ESM import & CJS require smoke tests
  const esmMod = await import(`${pathToFileURL(esmPath).href}?t=${Date.now()}`);
  const require = createRequire(import.meta.url);
  delete require.cache[cjsPath];
  const cjsMod = require(cjsPath);
  for (const name of CORE_EXPORTS) {
    if (!(name in esmMod)) throw new Error(`Missing ESM export: ${name}`);
    if (!(name in cjsMod)) throw new Error(`Missing CJS export: ${name}`);
  }

  const runtimeBytes = Buffer.byteLength(runtimeBundle, 'utf8');
  const runtimeGzipBytes = zlib.gzipSync(Buffer.from(runtimeBundle, 'utf8')).length;
  const esmBytes = Buffer.byteLength(esmCore, 'utf8');
  const cjsBytes = Buffer.byteLength(cjsCore, 'utf8');

  console.log(`[adaptlayout build] dist/adaptlayout-core.mjs    ${(esmBytes / 1024).toFixed(2)} KB`);
  console.log(`[adaptlayout build] dist/adaptlayout-core.cjs    ${(cjsBytes / 1024).toFixed(2)} KB`);
  console.log(`[adaptlayout build] dist/adaptlayout-runtime.js  ${(runtimeBytes / 1024).toFixed(2)} KB (gzip ${(runtimeGzipBytes / 1024).toFixed(2)} KB)`);

  if (runtimeGzipBytes >= 24 * 1024) {
    throw new Error(`dist/adaptlayout-runtime.js exceeded 24 KB gzip limit (${runtimeGzipBytes} bytes)`);
  }
}

build().catch((err) => {
  console.error('[adaptlayout build] FAILED:', err);
  process.exit(1);
});
