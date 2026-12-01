#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as core from '../src/core/index.js';
import { startStudioServer } from '../src/studio/server.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

function readPackageVersion() {
  try {
    const pkgPath = path.join(REPO_ROOT, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    return pkg.version || '0.1.0';
  } catch (_) {
    return '0.1.0';
  }
}

function parseArgs(argv) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--') {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (token.startsWith('--')) {
      const eqIdx = token.indexOf('=');
      if (eqIdx !== -1) {
        flags[token.slice(2, eqIdx)] = token.slice(eqIdx + 1);
      } else {
        const key = token.slice(2);
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith('-')) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else if (token === '-h') {
      flags.help = true;
    } else if (token === '-v') {
      flags.version = true;
    } else {
      positionals.push(token);
    }
  }
  return { command: positionals[0] || '', positionals, flags };
}

function printHelp() {
  const version = readPackageVersion();
  console.log(`AdaptLayout v${version} — Zero-dependency G-STD Multi-Phone Adaptive Layout Studio & CLI

Usage:
  adaptlayout studio [--config <path>] [--target <url>] [--port <4173>] [--host <127.0.0.1>] [--demo]
      Launch the Interactive Multi-Phone Preview & Minimal-Edit Studio.

  adaptlayout init [--dir <path>] [--target <url>] [--force]
      Create a starter adaptlayout.config.json in the target directory.

  adaptlayout solve [--config <path>] [--page <id>] [--json]
      Solve G-STD readability floors and layout tokens for all configured devices.

  adaptlayout help | --version
      Show this help message or print CLI version.

Examples:
  adaptlayout studio --demo
  adaptlayout studio --target http://127.0.0.1:8080 --config ./adaptlayout.config.json --port 4173
  adaptlayout init --dir . --target http://127.0.0.1:3000
  adaptlayout solve --config ./adaptlayout.config.json --page stress
`);
}

function formatTable(headers, rows) {
  const widths = headers.map((h, col) =>
    Math.max(String(h).length, ...rows.map((r) => String(r[col] ?? '').length)),
  );
  const sep = widths.map((w) => '-'.repeat(w)).join('  ');
  const line = (cells) => cells.map((c, i) => String(c ?? '').padEnd(widths[i])).join('  ');
  return [line(headers), sep, ...rows.map(line)].join('\n');
}

function resolveTokensForDevice(device, config, pageId) {
  const vw = Number(device.width) || 390;
  const vh = Number(device.height) || 844;
  const solved = core.matchBestLayout(vw, vh, config, pageId || '');
  return {
    id: device.id,
    name: device.name || device.id,
    width: vw,
    height: vh,
    archetype: solved.profile,
    gstd: solved.gstd,
    tokens: solved.resolvedTokens,
  };
}

async function cmdStudio(flags) {
  const port = flags.port !== undefined ? Number(flags.port) : 4173;
  if (!Number.isFinite(port) || port < 0 || port > 65535) {
    console.error(`Invalid --port value: ${flags.port}`);
    process.exit(1);
  }
  const host = typeof flags.host === 'string' ? flags.host : '127.0.0.1';
  const targetUrl = typeof flags.target === 'string' ? flags.target : '';
  const configPath = typeof flags.config === 'string' ? flags.config : undefined;
  const demo = Boolean(flags.demo) || !targetUrl;

  const studio = await startStudioServer({
    configPath,
    targetUrl: targetUrl || undefined,
    port,
    host,
    demo,
  });

  console.log(`\nAdaptLayout Studio ready:`);
  console.log(`  Studio URL : ${studio.url}`);
  console.log(`  Mode       : ${targetUrl ? `Proxy -> ${targetUrl}` : 'Built-in Demo App (--demo)'}`);
  console.log(`  Config     : ${studio.configPath}`);
  console.log(`  Press Ctrl+C to stop.\n`);

  const shutdown = async () => {
    await studio.close();
    process.exit(0);
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

function cmdInit(flags) {
  const dir = path.resolve(typeof flags.dir === 'string' ? flags.dir : process.cwd());
  const targetUrl = typeof flags.target === 'string' ? flags.target : undefined;
  const outPath = path.join(dir, 'adaptlayout.config.json');

  if (fs.existsSync(outPath) && !flags.force) {
    console.log(`Config already exists: ${outPath} (pass --force to overwrite)`);
    return;
  }

  const config = core.createDefaultConfig({ targetUrl });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(config, null, 2)}\n`, 'utf8');
  console.log(`Created ${outPath}`);
}

function cmdSolve(flags) {
  const configPath = typeof flags.config === 'string'
    ? path.resolve(flags.config)
    : path.resolve(process.cwd(), 'adaptlayout.config.json');
  const pageId = typeof flags.page === 'string' ? flags.page : '';

  let config;
  if (fs.existsSync(configPath)) {
    config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  } else {
    config = core.createDefaultConfig();
  }

  const devices = Array.isArray(config.devices) && config.devices.length > 0
    ? config.devices
    : Array.isArray(core.DEFAULT_DEVICES)
      ? core.DEFAULT_DEVICES
      : [];

  const results = devices.map((d) => resolveTokensForDevice(d, config, pageId));

  if (flags.json) {
    console.log(
      JSON.stringify(
        {
          configPath: fs.existsSync(configPath) ? configPath : null,
          pageId: pageId || null,
          devices: results,
        },
        null,
        2,
      ),
    );
    return;
  }

  const headers = ['Device', 'Viewport', 'Archetype', 'dv', 'TextMin', 'BodyMin', 'BtnMin', 'CtaMin', 'Visual'];
  const rows = results.map((r) => {
    const g = r.gstd || {};
    const t = r.tokens || {};
    const dv = g.dv !== undefined ? Number(g.dv).toFixed(2) : '-';
    const textMin = t.fontMin ?? g.minTextPx ?? '-';
    const bodyMin = t.fontPrimary ?? g.minPrimaryTextPx ?? '-';
    const btnMin = t.hudBtnH ?? g.minBtnH ?? '-';
    const ctaMin = t.ctaH ?? g.minCtaH ?? '-';
    const visual = t.avatarSize ?? g.minAvatarPx ?? '-';
    return [
      `${r.name} (${r.id})`,
      `${r.width}x${r.height}`,
      r.archetype,
      dv,
      typeof textMin === 'number' ? `${textMin.toFixed(1)}px` : String(textMin),
      typeof bodyMin === 'number' ? `${bodyMin.toFixed(1)}px` : String(bodyMin),
      typeof btnMin === 'number' ? `${btnMin.toFixed(1)}px` : String(btnMin),
      typeof ctaMin === 'number' ? `${ctaMin.toFixed(1)}px` : String(ctaMin),
      typeof visual === 'number' ? `${visual.toFixed(1)}px` : String(visual),
    ];
  });

  console.log(`\nAdaptLayout G-STD Solve${pageId ? ` (page: ${pageId})` : ''}\n`);
  console.log(formatTable(headers, rows));
  console.log('');
}

async function main() {
  const { command, flags } = parseArgs(process.argv.slice(2));

  if (flags.version || command === 'version') {
    console.log(readPackageVersion());
    return;
  }

  if (flags.help || !command || command === 'help') {
    printHelp();
    return;
  }

  if (command === 'studio') {
    await cmdStudio(flags);
    return;
  }

  if (command === 'init') {
    cmdInit(flags);
    return;
  }

  if (command === 'solve') {
    cmdSolve(flags);
    return;
  }

  console.error(`Unknown command: ${command}\n`);
  printHelp();
  process.exit(1);
}

main().catch((err) => {
  console.error(err?.stack || err?.message || String(err));
  process.exit(1);
});
