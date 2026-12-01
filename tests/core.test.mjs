import assert from 'node:assert/strict';
import {
  VERSION,
  GSTD_VERSION,
  PROFILES,
  DEFAULT_DEVICES,
  computeReadability,
  detectArchetype,
  computeAutoTokens,
  createDefaultConfig,
  findNearestDeviceOverride,
  matchBestLayout,
  pruneSparseOverrides,
  countManualOverrides,
  setScopeOverride,
  generateStaticCss,
  computeAutoFitPatch,
} from '../src/core/index.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  [PASS] ${String(passed).padStart(2, '0')}. ${name}`);
}

console.log('=== AdaptLayout Core Solver, Matcher & Auto-Fit Unit Tests ===');

test('exports version, G-STD version, 6 archetypes, and 11 default devices', () => {
  assert.equal(VERSION, '1.0.0');
  assert.equal(GSTD_VERSION, 'G-STD-1.0');
  assert.equal(PROFILES.length, 6);
  assert.equal(DEFAULT_DEVICES.length, 11);
});

test('G-STD diagonal unit dv is strictly rotation-invariant (980x1380 vs 1380x980)', () => {
  const p = computeReadability(980, 1380);
  const l = computeReadability(1380, 980);
  assert.equal(p.dv, l.dv);
  assert.equal(p.minTextPx, l.minTextPx);
  assert.equal(p.minPrimaryTextPx, l.minPrimaryTextPx);
  assert.equal(p.minAvatarPx, l.minAvatarPx);
  assert.equal(p.minMeldW, l.minMeldW);
  assert.equal(p.minMeldH, l.minMeldH);
});

test('G-STD never downgrades large landscape foldable (1220x650) or desktop (1280x800)', () => {
  const fl = computeReadability(1220, 650);
  assert.equal(fl.minTextPx, 17.5);
  assert.equal(fl.minPrimaryTextPx, 19.5);
  assert.equal(fl.minBtnH, 50);
  assert.equal(fl.minCtaH, 61);
  assert.equal(fl.minFeltWidthRatio, 0.6);
  assert.equal(fl.minFeltHeightRatio, 0.34);

  const dsk = computeReadability(1280, 800);
  assert.ok(dsk.minTextPx >= 19);
  assert.ok(dsk.minPrimaryTextPx >= 21);
});

test('detectArchetype classifies all 6 screen families accurately', () => {
  assert.equal(detectArchetype(360, 700), 'compact-portrait');
  assert.equal(detectArchetype(375, 667), 'compact-portrait');
  assert.equal(detectArchetype(390, 844), 'standard-portrait');
  assert.equal(detectArchetype(412, 915), 'standard-portrait');
  assert.equal(detectArchetype(412, 520), 'wide-short-outer');
  assert.equal(detectArchetype(760, 800), 'fold-inner-square');
  assert.equal(detectArchetype(980, 1380), 'fold-inner-square');
  assert.equal(detectArchetype(844, 390), 'mobile-landscape');
  assert.equal(detectArchetype(1024, 540), 'desktop-widescreen');
  assert.equal(detectArchetype(1220, 650), 'desktop-widescreen');
  assert.equal(detectArchetype(1280, 800), 'desktop-widescreen');
});

test('computeAutoTokens satisfies G-STD floor across every default device', () => {
  for (const dev of DEFAULT_DEVICES) {
    const profile = detectArchetype(dev.width, dev.height);
    const g = computeReadability(dev.width, dev.height);
    const tok = computeAutoTokens(profile, dev.width, dev.height);
    assert.ok(tok.fontMin >= g.minTextPx, `${dev.id} fontMin`);
    assert.ok(tok.fontPrimary >= g.minPrimaryTextPx, `${dev.id} fontPrimary`);
    assert.ok(tok.hudBtnH >= g.minBtnH, `${dev.id} hudBtnH`);
    assert.ok(tok.ctaH >= g.minCtaH, `${dev.id} ctaH`);
    assert.ok(tok.avatarSize >= g.minAvatarPx, `${dev.id} avatarSize`);
    assert.ok(tok.meldH >= g.minMeldH, `${dev.id} meldH`);
    assert.ok(tok.discardH >= g.minDiscardH, `${dev.id} discardH`);
    assert.ok(tok.treasureH >= g.minTreasureH, `${dev.id} treasureH`);
  }
});

test('hierarchical sparse override cascade merges global -> archetype -> page -> device & locks G-STD floor', () => {
  let cfg = createDefaultConfig({
    triageCatalog: [
      { id: 'tip', label: 'Tip', selector: '.tip', priority: 1 },
      { id: 'promo', label: 'Promo', selector: '.promo', priority: 2 },
    ],
  });
  cfg = setScopeOverride(cfg, { type: 'global' }, { macros: { textScale: 1.05 }, hide: ['tip'] });
  cfg = setScopeOverride(cfg, { type: 'archetype', archetype: 'desktop-widescreen' }, { macros: { textScale: 1.15 }, hide: ['promo'] });
  cfg = setScopeOverride(cfg, { type: 'page-archetype', pageId: 'table', archetype: 'desktop-widescreen' }, { show: ['promo'] });

  const onHome = matchBestLayout(1220, 650, cfg, 'home');
  assert.equal(onHome.profile, 'desktop-widescreen');
  assert.ok(onHome.hiddenSelectors.includes('.tip'));
  assert.ok(onHome.hiddenSelectors.includes('.promo'));
  assert.ok(onHome.resolvedTokens.fontMin > onHome.gstd.minTextPx);

  const onTable = matchBestLayout(1220, 650, cfg, 'table');
  assert.ok(onTable.hiddenSelectors.includes('.tip'));
  assert.ok(!onTable.hiddenSelectors.includes('.promo'), 'page-archetype show should re-enable promo');
});

test('nearest-device override matching is orientation-gated and distance-bounded', () => {
  const map = {
    '1220x650': { macros: { textScale: 1.2 } },
    '390x844': { macros: { btnScale: 1.1 } },
  };
  const near = findNearestDeviceOverride(1200, 640, map);
  assert.ok(near && near.key === '1220x650', '1200x640 should inherit 1220x650');
  const rotated = findNearestDeviceOverride(650, 1220, map);
  assert.equal(rotated, null, 'portrait 650x1220 must never inherit landscape 1220x650');
});

test('pruneSparseOverrides removes default macros & keeps config minimal', () => {
  const pruned = pruneSparseOverrides({
    global: { macros: { textScale: 1, btnScale: 1, visualScale: 1, density: 1, mainAreaBoost: 0 }, hide: [], show: [] },
    archetypes: {
      'desktop-widescreen': { macros: { textScale: 1.12, density: 1 }, hide: ['tip', 'tip'] },
    },
    pages: {},
    devices: {},
  });
  assert.ok(!pruned.global || Object.keys(pruned.global).length === 0);
  assert.deepEqual(pruned.archetypes['desktop-widescreen'], { macros: { textScale: 1.12 }, hide: ['tip'] });
  assert.equal(countManualOverrides(pruned), 2);
});

test('computeAutoFitPatch prioritizes triageCatalog hides on overflow and scales up tiny text', () => {
  const cfg = createDefaultConfig({
    triageCatalog: [
      { id: 'tip', label: 'Tip', selector: '.tip', priority: 1 },
      { id: 'promo', label: 'Promo', selector: '.promo', priority: 2 },
    ],
  });
  const res1 = computeAutoFitPatch({
    vw: 412,
    vh: 520,
    profile: 'wide-short-outer',
    pageId: 'stress',
    issues: [{ code: 'OVERFLOW_Y', actual: 80, expected: 0, selector: 'body' }],
    metrics: { overflowY: 80 },
  }, cfg, { scopeType: 'archetype' });
  assert.equal(res1.changed, true);
  assert.ok(res1.nextConfig.overrides.archetypes['wide-short-outer'].hide.includes('tip'));

  const res2 = computeAutoFitPatch({
    vw: 1220,
    vh: 650,
    profile: 'desktop-widescreen',
    pageId: 'home',
    issues: [{ code: 'TEXT_TOO_SMALL', actual: 15, expected: 17.5, selector: '.note' }],
    metrics: { minTextPx: 15 },
  }, cfg, { scopeType: 'archetype' });
  assert.equal(res2.changed, true);
  assert.ok(res2.nextConfig.overrides.archetypes['desktop-widescreen'].macros.textScale > 1);
});

test('generateStaticCss emits valid CSS custom properties and triage display:none rules', () => {
  let cfg = createDefaultConfig({
    triageCatalog: [{ id: 'tip', label: 'Tip', selector: '.tip', priority: 1 }],
  });
  cfg = setScopeOverride(cfg, { type: 'archetype', archetype: 'wide-short-outer' }, { hide: ['tip'] });
  const css = generateStaticCss(cfg);
  assert.ok(css.includes('--lp-font-min'));
  assert.ok(css.includes('.tip'));
  assert.ok(css.includes('display: none !important'));
});

console.log(`\nAdaptLayout Core Tests Summary: ${passed} passed, 0 failed`);
