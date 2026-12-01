import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import tls from 'node:tls';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import {
  PROFILES,
  DEFAULT_DEVICES,
  createDefaultConfig,
  pruneSparseOverrides,
  countManualOverrides,
  generateStaticCss,
} from '../core/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const UI_DIR = path.resolve(__dirname, 'ui');
const DEMO_DIR = path.resolve(REPO_ROOT, 'examples', 'demo-app');
const RUNTIME_DIST_PATH = path.resolve(REPO_ROOT, 'dist', 'adaptlayout-runtime.js');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
};

const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);

const STRIP_RESPONSE_HEADERS = new Set([
  'x-frame-options',
  'content-security-policy',
  'content-security-policy-report-only',
]);

function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_TYPES[ext] || 'application/octet-stream';
}

function safeCountManualOverrides(config) {
  try {
    const val = countManualOverrides(config);
    if (typeof val === 'number' && Number.isFinite(val)) return val;
  } catch (_) {}
  try {
    const val = countManualOverrides(config?.overrides || {});
    if (typeof val === 'number' && Number.isFinite(val)) return val;
  } catch (_) {}
  return 0;
}

function ensureOverridesShape(overrides) {
  const base = overrides && typeof overrides === 'object' ? overrides : {};
  let pruned = base;
  try {
    const res = pruneSparseOverrides(base);
    if (res && typeof res === 'object') pruned = res;
  } catch (_) {}
  return {
    global: pruned.global && typeof pruned.global === 'object' ? pruned.global : {},
    archetypes: pruned.archetypes && typeof pruned.archetypes === 'object' ? pruned.archetypes : {},
    pages: pruned.pages && typeof pruned.pages === 'object' ? pruned.pages : {},
    devices: pruned.devices && typeof pruned.devices === 'object' ? pruned.devices : {},
  };
}

function normalizeConfig(raw, fallbackTargetUrl = '') {
  const fallback = createDefaultConfig({ targetUrl: fallbackTargetUrl || undefined });
  const merged = {
    ...fallback,
    ...(raw && typeof raw === 'object' ? raw : {}),
  };
  if (!Array.isArray(merged.pages) || merged.pages.length === 0) {
    merged.pages = Array.isArray(fallback.pages) && fallback.pages.length > 0
      ? fallback.pages
      : [{ id: 'home', name: 'Home', path: '/' }];
  }
  if (!Array.isArray(merged.devices) || merged.devices.length === 0) {
    merged.devices = Array.isArray(DEFAULT_DEVICES) ? DEFAULT_DEVICES.map((d) => ({ ...d })) : [];
  }
  if (!Array.isArray(merged.triageCatalog)) {
    merged.triageCatalog = Array.isArray(fallback.triageCatalog) ? fallback.triageCatalog : [];
  }
  merged.overrides = ensureOverridesShape(merged.overrides);
  return merged;
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function sendText(res, statusCode, text, contentType = 'text/plain; charset=utf-8', extraHeaders = {}) {
  const body = String(text ?? '');
  res.writeHead(statusCode, {
    'Content-Type': contentType,
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
    ...extraHeaders,
  });
  res.end(body);
}

function readRequestBody(req, maxBytes = 5 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Request body exceeds maximum allowed size'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function buildStudioInjection(html, config) {
  const safeJson = JSON.stringify(config).replace(/</g, '\\u003c');
  const alreadyHasRuntime =
    /adaptlayout-runtime\.js/i.test(html) || /\/__adaptlayout__\/runtime\.js/i.test(html);

  const preludeScript = [
    '<script data-adaptlayout-studio-prelude="1">',
    '(function(){',
    '  window.__ADAPTLAYOUT_STUDIO_FRAME__ = true;',
    `  window.__ADAPTLAYOUT_CONFIG__ = ${safeJson};`,
    '  try {',
    '    if (typeof navigator !== "undefined" && navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {',
    '      navigator.serviceWorker.getRegistrations().then(function(regs){',
    '        for (var i = 0; i < regs.length; i++) { try { regs[i].unregister(); } catch(_) {} }',
    '      }).catch(function(){});',
    '    }',
    '  } catch (_) {}',
    '})();',
    '</script>',
  ].join('\n');

  const runtimeTag = alreadyHasRuntime
    ? ''
    : '\n<script src="/__adaptlayout__/runtime.js" data-adaptlayout-studio-runtime="1"></script>';

  const snippet = `${preludeScript}${runtimeTag}\n`;

  if (/<\/head>/i.test(html)) {
    return html.replace(/<\/head>/i, `${snippet}</head>`);
  }
  if (/<\/body>/i.test(html)) {
    return html.replace(/<\/body>/i, `${snippet}</body>`);
  }
  return `${html}\n${snippet}`;
}

function decompressBuffer(buf, encoding) {
  const enc = String(encoding || '').toLowerCase().trim();
  if (!enc || enc === 'identity') return buf;
  try {
    if (enc.includes('gzip')) return zlib.gunzipSync(buf);
    if (enc.includes('br')) return zlib.brotliDecompressSync(buf);
    if (enc.includes('deflate')) return zlib.inflateSync(buf);
  } catch (_) {
    return buf;
  }
  return buf;
}

function serveStaticFile(res, filePath, { injectHtmlConfig = null } = {}) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      if (err.code === 'ENOENT' || err.code === 'EISDIR') {
        sendText(res, 404, 'Not Found');
      } else {
        sendText(res, 500, `Failed to read asset: ${err.message}`);
      }
      return;
    }

    const mime = getMimeType(filePath);
    if (injectHtmlConfig && mime.startsWith('text/html')) {
      const injected = buildStudioInjection(data.toString('utf8'), injectHtmlConfig);
      sendText(res, 200, injected, mime);
      return;
    }

    res.writeHead(200, {
      'Content-Type': mime,
      'Cache-Control': 'no-store',
      'Content-Length': data.length,
    });
    res.end(data);
  });
}

function resolveSafeStaticPath(rootDir, pathname) {
  let decoded = pathname;
  try {
    decoded = decodeURIComponent(pathname);
  } catch (_) {
    return null;
  }
  const rel = decoded.replace(/^\/+/, '');
  const candidate = path.resolve(rootDir, rel || 'index.html');
  const normalizedRoot = path.resolve(rootDir);
  if (candidate !== normalizedRoot && !candidate.startsWith(normalizedRoot + path.sep)) {
    return null;
  }
  if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
    const idx = path.join(candidate, 'index.html');
    return fs.existsSync(idx) ? idx : null;
  }
  if (fs.existsSync(candidate)) return candidate;
  if (!path.extname(candidate) && fs.existsSync(`${candidate}.html`)) {
    return `${candidate}.html`;
  }
  return null;
}

function buildProxyRequestHeaders(req, targetUrlObj) {
  const headers = {};
  for (const [k, v] of Object.entries(req.headers)) {
    if (v === undefined) continue;
    const lower = k.toLowerCase();
    if (HOP_BY_HOP_HEADERS.has(lower)) continue;
    headers[lower] = v;
  }
  headers.host = targetUrlObj.host;
  if (headers.origin) {
    headers.origin = targetUrlObj.origin;
  }
  if (headers.referer) {
    try {
      const refUrl = new URL(headers.referer);
      headers.referer = `${targetUrlObj.origin}${refUrl.pathname}${refUrl.search}`;
    } catch (_) {
      delete headers.referer;
    }
  }
  const accept = String(req.headers.accept || '');
  const reqPath = (req.url || '/').split('?')[0];
  const mightBeHtml =
    accept.includes('text/html') ||
    reqPath === '/' ||
    reqPath.endsWith('/') ||
    /\.html?$/i.test(reqPath);
  if (mightBeHtml) {
    headers['accept-encoding'] = 'identity';
  }
  return headers;
}

function proxyHttpRequest(req, res, targetUrlObj, getConfig) {
  const isHttps = targetUrlObj.protocol === 'https:';
  const transport = isHttps ? https : http;
  const reqHeaders = buildProxyRequestHeaders(req, targetUrlObj);

  const proxyReq = transport.request(
    {
      protocol: targetUrlObj.protocol,
      hostname: targetUrlObj.hostname,
      port: targetUrlObj.port || (isHttps ? 443 : 80),
      method: req.method,
      path: req.url || '/',
      headers: reqHeaders,
      rejectUnauthorized: false,
    },
    (proxyRes) => {
      const statusCode = proxyRes.statusCode || 502;
      const outHeaders = {};
      for (const [k, v] of Object.entries(proxyRes.headers)) {
        if (v === undefined) continue;
        const lower = k.toLowerCase();
        if (HOP_BY_HOP_HEADERS.has(lower) || STRIP_RESPONSE_HEADERS.has(lower)) continue;
        outHeaders[lower] = v;
      }

      if (typeof outHeaders.location === 'string' && outHeaders.location.startsWith(targetUrlObj.origin)) {
        outHeaders.location = outHeaders.location.slice(targetUrlObj.origin.length) || '/';
      }

      const contentType = String(outHeaders['content-type'] || '').toLowerCase();
      const isHtml = contentType.includes('text/html');

      if (!isHtml) {
        res.writeHead(statusCode, outHeaders);
        proxyRes.pipe(res);
        return;
      }

      const chunks = [];
      proxyRes.on('data', (chunk) => chunks.push(chunk));
      proxyRes.on('end', () => {
        const rawBuf = Buffer.concat(chunks);
        const decodedBuf = decompressBuffer(rawBuf, outHeaders['content-encoding']);
        const injectedHtml = buildStudioInjection(decodedBuf.toString('utf8'), getConfig());
        const finalBuf = Buffer.from(injectedHtml, 'utf8');

        delete outHeaders['content-encoding'];
        delete outHeaders['transfer-encoding'];
        outHeaders['content-length'] = String(finalBuf.length);
        outHeaders['cache-control'] = 'no-store';

        res.writeHead(statusCode, outHeaders);
        res.end(finalBuf);
      });
      proxyRes.on('error', (err) => {
        if (!res.headersSent) {
          sendText(res, 502, `Upstream read error: ${err.message}`);
        } else {
          res.end();
        }
      });
    },
  );

  proxyReq.on('error', (err) => {
    if (!res.headersSent) {
      sendText(
        res,
        502,
        `AdaptLayout Studio proxy could not reach ${targetUrlObj.origin}: ${err.message}`,
      );
    } else {
      res.end();
    }
  });

  req.pipe(proxyReq);
}

function proxyWebSocketUpgrade(req, clientSocket, head, targetUrlObj) {
  const isHttps = targetUrlObj.protocol === 'https:';
  const port = Number(targetUrlObj.port) || (isHttps ? 443 : 80);

  const upstreamSocket = isHttps
    ? tls.connect({ host: targetUrlObj.hostname, port, servername: targetUrlObj.hostname, rejectUnauthorized: false })
    : net.connect({ host: targetUrlObj.hostname, port });

  const cleanup = () => {
    if (!clientSocket.destroyed) clientSocket.destroy();
    if (!upstreamSocket.destroyed) upstreamSocket.destroy();
  };

  upstreamSocket.on('error', cleanup);
  clientSocket.on('error', cleanup);
  upstreamSocket.on('close', () => {
    if (!clientSocket.destroyed) clientSocket.end();
  });
  clientSocket.on('close', () => {
    if (!upstreamSocket.destroyed) upstreamSocket.end();
  });

  upstreamSocket.on('connect', () => {
    const lines = [`${req.method || 'GET'} ${req.url || '/'} HTTP/${req.httpVersion || '1.1'}`];
    const rawHeaders = req.rawHeaders || [];
    let sawHost = false;
    for (let i = 0; i < rawHeaders.length; i += 2) {
      const name = rawHeaders[i];
      const value = rawHeaders[i + 1];
      if (!name) continue;
      if (name.toLowerCase() === 'host') {
        lines.push(`Host: ${targetUrlObj.host}`);
        sawHost = true;
      } else {
        lines.push(`${name}: ${value}`);
      }
    }
    if (!sawHost) {
      lines.push(`Host: ${targetUrlObj.host}`);
    }
    lines.push('', '');
    upstreamSocket.write(lines.join('\r\n'));
    if (head && head.length > 0) {
      upstreamSocket.write(head);
    }
    upstreamSocket.pipe(clientSocket);
    clientSocket.pipe(upstreamSocket);
  });
}

export async function startStudioServer({
  configPath,
  targetUrl,
  port = 4173,
  host = '127.0.0.1',
  demo = false,
} = {}) {
  const normalizedTarget = targetUrl ? String(targetUrl).trim() : '';
  const targetUrlObj = normalizedTarget ? new URL(normalizedTarget) : null;
  const isDemoMode = Boolean(demo) || !targetUrlObj;

  const resolvedConfigPath = configPath
    ? path.resolve(configPath)
    : isDemoMode && fs.existsSync(path.join(DEMO_DIR, 'adaptlayout.config.json'))
      ? path.join(DEMO_DIR, 'adaptlayout.config.json')
      : path.resolve(process.cwd(), 'adaptlayout.config.json');

  const loadConfigFromDisk = () => {
    if (fs.existsSync(resolvedConfigPath)) {
      try {
        const raw = JSON.parse(fs.readFileSync(resolvedConfigPath, 'utf8'));
        return normalizeConfig(raw, normalizedTarget);
      } catch (_) {
        return normalizeConfig(null, normalizedTarget);
      }
    }
    return normalizeConfig(null, normalizedTarget);
  };

  let currentConfig = loadConfigFromDisk();

  const saveConfigToDisk = (incoming) => {
    const candidate = normalizeConfig(
      {
        ...currentConfig,
        ...(incoming && typeof incoming === 'object' ? incoming : {}),
      },
      normalizedTarget,
    );
    candidate.overrides = ensureOverridesShape(candidate.overrides);
    fs.mkdirSync(path.dirname(resolvedConfigPath), { recursive: true });
    fs.writeFileSync(resolvedConfigPath, `${JSON.stringify(candidate, null, 2)}\n`, 'utf8');
    currentConfig = candidate;
    return currentConfig;
  };

  const server = http.createServer(async (req, res) => {
    try {
      const reqUrl = new URL(req.url || '/', `http://${req.headers.host || `${host}:${port}`}`);
      const pathname = reqUrl.pathname;

      // Studio static & API routes
      if (req.method === 'GET' && (pathname === '/__adaptlayout__' || pathname === '/__adaptlayout__/')) {
        serveStaticFile(res, path.join(UI_DIR, 'index.html'));
        return;
      }

      if (req.method === 'GET' && pathname === '/__adaptlayout__/studio.css') {
        serveStaticFile(res, path.join(UI_DIR, 'studio.css'));
        return;
      }

      if (req.method === 'GET' && pathname === '/__adaptlayout__/studio.js') {
        serveStaticFile(res, path.join(UI_DIR, 'studio.js'));
        return;
      }

      if (req.method === 'GET' && pathname === '/__adaptlayout__/runtime.js') {
        serveStaticFile(res, RUNTIME_DIST_PATH);
        return;
      }

      if (req.method === 'GET' && pathname === '/favicon.ico' && !targetUrlObj) {
        res.writeHead(204, { 'Cache-Control': 'no-store' });
        res.end();
        return;
      }

      if (req.method === 'GET' && pathname === '/__adaptlayout__/api/health') {
        sendJson(res, 200, {
          ok: true,
          service: 'adaptlayout-studio',
          targetUrl: normalizedTarget || null,
          configPath: resolvedConfigPath,
          demo: isDemoMode && !targetUrlObj,
        });
        return;
      }

      if (req.method === 'GET' && pathname === '/__adaptlayout__/api/config') {
        currentConfig = loadConfigFromDisk();
        sendJson(res, 200, {
          ok: true,
          config: currentConfig,
          configPath: resolvedConfigPath,
          targetUrl: normalizedTarget || null,
          manualOverrideCount: safeCountManualOverrides(currentConfig),
          profiles: PROFILES,
          defaultDevices: DEFAULT_DEVICES,
        });
        return;
      }

      if (req.method === 'PUT' && pathname === '/__adaptlayout__/api/config') {
        const rawBody = await readRequestBody(req);
        let parsed;
        try {
          parsed = JSON.parse(rawBody.toString('utf8') || '{}');
        } catch (err) {
          sendJson(res, 400, { ok: false, error: `Invalid JSON payload: ${err.message}` });
          return;
        }
        const payloadConfig =
          parsed && parsed.config && typeof parsed.config === 'object' ? parsed.config : parsed;
        const saved = saveConfigToDisk(payloadConfig);
        sendJson(res, 200, {
          ok: true,
          config: saved,
          configPath: resolvedConfigPath,
          manualOverrideCount: safeCountManualOverrides(saved),
        });
        return;
      }

      if (req.method === 'GET' && pathname === '/__adaptlayout__/api/export/css') {
        const css = generateStaticCss(currentConfig);
        sendText(res, 200, css, 'text/css; charset=utf-8', {
          'Content-Disposition': 'inline; filename="adaptlayout.css"',
        });
        return;
      }

      // Root browser entry -> redirect to Studio UI unless loaded inside a Studio iframe
      if (
        req.method === 'GET' &&
        pathname === '/' &&
        reqUrl.searchParams.get('__adaptlayout_frame') !== '1' &&
        String(req.headers['sec-fetch-dest'] || '').toLowerCase() !== 'iframe'
      ) {
        res.writeHead(302, {
          Location: '/__adaptlayout__/',
          'Cache-Control': 'no-store',
        });
        res.end();
        return;
      }

      // Target app: reverse proxy or built-in demo app
      if (targetUrlObj) {
        proxyHttpRequest(req, res, targetUrlObj, () => currentConfig);
        return;
      }

      // Demo mode static serving from examples/demo-app/
      const targetFile = resolveSafeStaticPath(DEMO_DIR, pathname);
      if (!targetFile) {
        sendText(res, 404, `Demo asset not found: ${pathname}`);
        return;
      }
      serveStaticFile(res, targetFile, { injectHtmlConfig: currentConfig });
    } catch (err) {
      if (!res.headersSent) {
        sendJson(res, 500, { ok: false, error: err?.message || 'Internal Studio server error' });
      } else {
        res.end();
      }
    }
  });

  server.on('upgrade', (req, socket, head) => {
    if (targetUrlObj) {
      proxyWebSocketUpgrade(req, socket, head, targetUrlObj);
      return;
    }
    socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
    socket.destroy();
  });

  await new Promise((resolve, reject) => {
    const onError = (err) => {
      server.off('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      server.off('error', onError);
      resolve();
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, host);
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  const studioUrl = `http://${host}:${actualPort}/__adaptlayout__/`;

  const close = () =>
    new Promise((resolve) => {
      if (typeof server.closeAllConnections === 'function') {
        server.closeAllConnections();
      }
      server.close(() => resolve());
    });

  return {
    server,
    port: actualPort,
    url: studioUrl,
    configPath: resolvedConfigPath,
    close,
  };
}
