import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { startStudioServer } from '../src/studio/server.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

function loadPlaywright() {
  const require = createRequire(import.meta.url);
  const candidates = [
    path.resolve(REPO_ROOT, 'node_modules', 'playwright'),
    path.resolve(REPO_ROOT, '..', '..', 'node_modules', 'playwright'),
    'playwright',
  ];
  for (const cand of candidates) {
    try {
      return require(cand);
    } catch (_) {}
  }
  throw new Error('Playwright not found. Install playwright or set NODE_PATH.');
}

async function run() {
  const { chromium } = loadPlaywright();
  const tmpDir = path.join(REPO_ROOT, '.tmp');
  fs.mkdirSync(tmpDir, { recursive: true });
  const tmpConfigPath = path.join(tmpDir, `e2e_config_${Date.now()}.json`);
  const demoConfigSrc = path.join(REPO_ROOT, 'examples', 'demo-app', 'adaptlayout.config.json');
  fs.copyFileSync(demoConfigSrc, tmpConfigPath);

  const studio = await startStudioServer({
    configPath: tmpConfigPath,
    port: 0,
    demo: true,
  });

  let browser;
  for (const launchOpts of [{ channel: 'chrome', headless: true }, { channel: 'msedge', headless: true }, { headless: true }]) {
    try {
      browser = await chromium.launch(launchOpts);
      break;
    } catch (_) {}
  }
  if (!browser) throw new Error('No Chromium/Chrome/Edge browser available for Playwright E2E');
  const errors = [];

  try {
    console.log(`[E2E] Studio running at ${studio.url}`);
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console.error: ${m.text()}`);
    });

    // 1. Open Studio Workbench & verify all 6 demo device cards + live G-STD audit badges
    await page.goto(studio.url, { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-device-card]', { timeout: 10000 });
    const cardCount = await page.locator('[data-device-card]').count();
    assert.equal(cardCount, 6, `Expected 6 demo device cards, got ${cardCount}`);

    // Wait for all 6 iframes to complete live G-STD audit
    await page.waitForFunction(() => {
      const pills = Array.from(document.querySelectorAll('[data-device-status]'));
      return pills.length === 6 && pills.every((p) => p.textContent.includes('PASS') || p.textContent.includes('问题'));
    }, { timeout: 15000 });
    console.log('  [PASS] 1. Multi-phone wall renders all 6 live devices with real-time G-STD audit badges');

    // 2. Switch page tab to "stress" -> verify live frames navigate & detect deliberate issues
    await page.locator('[data-page-id="stress"]').click();
    await page.waitForFunction(() => {
      const pills = Array.from(document.querySelectorAll('[data-device-status]'));
      return pills.some((p) => p.textContent.includes('问题'));
    }, { timeout: 15000 });
    const failingBefore = await page.locator('[data-device-status].is-fail').count();
    assert.ok(failingBefore >= 1, `Expected >=1 failing device on stress page, got ${failingBefore}`);
    console.log(`  [PASS] 2. Switching to Stress page detected ${failingBefore} device(s) needing layout adjustment`);

    // 3. Click Auto-Fit All -> verify closed-loop solver creates minimal sparse overrides & reduces/clears failures
    await page.locator('[data-studio="btn-autofit-all"]').click();
    await page.waitForFunction(() => {
      const badge = document.querySelector('[data-studio="override-badge"]');
      return badge && !badge.textContent.startsWith('0 ');
    }, { timeout: 15000 });
    await page.waitForTimeout(600);
    const diffAfterAutoFit = await page.locator('[data-studio="diff-preview"]').textContent();
    assert.ok(diffAfterAutoFit && diffAfterAutoFit.trim().length > 4, 'Auto-Fit must populate sparse diff');
    const failingAfter = await page.locator('[data-device-status].is-fail').count();
    assert.ok(failingAfter < failingBefore || failingAfter === 0, `Auto-Fit should improve failing count (${failingBefore} -> ${failingAfter})`);
    console.log(`  [PASS] 3. 1-click Auto-Fit reduced failing devices (${failingBefore} -> ${failingAfter}) with minimal sparse diff`);

    // 4. Manual macro slider adjustment -> verify live <300ms CSS variable update inside iframe WITHOUT reload
    await page.locator('[data-device-select="fold-land-hd"]').click();
    const frameLocator = page.frameLocator('iframe[data-device-frame="fold-land-hd"]');
    const beforeFont = await frameLocator.locator(':root').evaluate((el) => getComputedStyle(el).getPropertyValue('--lp-font-min').trim());
    await page.locator('[data-macro="textScale"]').evaluate((el) => {
      const cur = parseFloat(el.value) || 1;
      el.value = String(Math.min(1.45, Number((cur + 0.15).toFixed(2))));
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.waitForTimeout(250);
    const afterFont = await frameLocator.locator(':root').evaluate((el) => getComputedStyle(el).getPropertyValue('--lp-font-min').trim());
    assert.ok(parseFloat(afterFont) > parseFloat(beforeFont), `Expected live --lp-font-min increase (${beforeFont} -> ${afterFont})`);
    console.log(`  [PASS] 4. Manual textScale slider updated live iframe --lp-font-min (${beforeFont} -> ${afterFont}) without reload`);

    // 5. Save config to disk -> verify sparse overrides persisted cleanly
    await page.locator('[data-studio="btn-save"]').click();
    await page.waitForTimeout(400);
    const savedOnDisk = JSON.parse(fs.readFileSync(tmpConfigPath, 'utf8'));
    const hasSavedOverrides =
      Object.keys(savedOnDisk.overrides.global || {}).length > 0 ||
      Object.keys(savedOnDisk.overrides.archetypes || {}).length > 0 ||
      Object.keys(savedOnDisk.overrides.pages || {}).length > 0 ||
      Object.keys(savedOnDisk.overrides.devices || {}).length > 0;
    assert.equal(hasSavedOverrides, true, 'Saved adaptlayout.config.json must contain pruned sparse overrides');
    console.log('  [PASS] 5. Save button persisted pruned sparse overrides directly to adaptlayout.config.json');

    // 6. Runtime auto-selection on real viewports (1220x650 vs 412x520) -> best archetype + saved overrides applied automatically
    const targetOrigin = `http://127.0.0.1:${studio.port}`;
    const landCtx = await browser.newContext({ viewport: { width: 1220, height: 650 } });
    const landPage = await landCtx.newPage();
    await landPage.goto(`${targetOrigin}/?__adaptlayout_frame=1&page=home`, { waitUntil: 'networkidle' });
    const landState = await landPage.evaluate(() => ({
      profile: document.documentElement.dataset.layoutProfile,
      fontMin: getComputedStyle(document.documentElement).getPropertyValue('--lp-font-min').trim(),
      engine: document.documentElement.dataset.adaptlayoutEngine,
    }));
    assert.equal(landState.profile, 'desktop-widescreen', `1220x650 expected desktop-widescreen, got ${landState.profile}`);
    assert.ok(parseFloat(landState.fontMin) >= 17.5, `1220x650 expected --lp-font-min >= 17.5px with saved override, got ${landState.fontMin}`);
    await landCtx.close();

    const outerCtx = await browser.newContext({ viewport: { width: 412, height: 520 } });
    const outerPage = await outerCtx.newPage();
    await outerPage.goto(`${targetOrigin}/?__adaptlayout_frame=1&page=home`, { waitUntil: 'networkidle' });
    const outerState = await outerPage.evaluate(() => ({
      profile: document.documentElement.dataset.layoutProfile,
      fontMin: getComputedStyle(document.documentElement).getPropertyValue('--lp-font-min').trim(),
    }));
    assert.equal(outerState.profile, 'wide-short-outer', `412x520 expected wide-short-outer, got ${outerState.profile}`);
    assert.ok(parseFloat(outerState.fontMin) >= 12.5, `412x520 expected --lp-font-min >= 12.5px, got ${outerState.fontMin}`);
    await outerCtx.close();
    console.log(`  [PASS] 6. Runtime auto-selected best profiles (1220x650=${landState.profile}/${landState.fontMin}, 412x520=${outerState.profile}/${outerState.fontMin})`);

    assert.equal(errors.length, 0, `Expected 0 browser errors, got: ${errors.join('; ')}`);
    console.log('\n[PASS] AdaptLayout Studio & Runtime Playwright E2E passed 6/6 checks!');
  } finally {
    await browser.close();
    await studio.close();
    try { fs.unlinkSync(tmpConfigPath); } catch (_) {}
  }
}

run().catch((err) => {
  console.error('[FAIL] AdaptLayout Studio E2E:', err);
  process.exit(1);
});
