/* AdaptLayout v1.0.1 | MIT License | https://github.com/yinrong/adaptlayout */
/**
 * AdaptLayout · Global Diagonal Readability Standard (G-STD-1.0)
 *
 * Rotation-invariant visual legibility floor driven by effective viewport
 * diagonal: dv = clamp(hypot(vw, vh), diagMin, diagMax) / 100.
 */

const VERSION = '1.0.1';
const GSTD_VERSION = 'G-STD-1.0';

const PROFILES = [
  'wide-short-outer',
  'mobile-landscape',
  'compact-portrait',
  'standard-portrait',
  'fold-inner-square',
  'desktop-widescreen'
];

const DEFAULT_DEVICES = [
  { id: 'fold-narrow', name: '折叠窄外屏', width: 360, height: 700, group: 'portrait' },
  { id: 'iphone-se', name: 'iPhone SE', width: 375, height: 667, group: 'portrait' },
  { id: 'iphone-15', name: 'iPhone 15', width: 390, height: 844, group: 'portrait' },
  { id: 'android-flagship', name: '安卓旗舰', width: 412, height: 915, group: 'portrait' },
  { id: 'xiaomi-fold-outer', name: '小米折叠宽短外屏', width: 412, height: 520, group: 'foldable' },
  { id: 'fold-inner-sq', name: '折叠内屏方屏', width: 760, height: 800, group: 'foldable' },
  { id: 'fold-inner-tall', name: '折叠内屏竖屏', width: 980, height: 1380, group: 'foldable' },
  { id: 'phone-landscape', name: '手机横屏', width: 844, height: 390, group: 'landscape' },
  { id: 'fold-land-compact', name: '折叠横屏紧凑', width: 1024, height: 540, group: 'foldable' },
  { id: 'fold-land-hd', name: '折叠横屏高清', width: 1220, height: 650, group: 'foldable' },
  { id: 'desktop-1280', name: '桌面宽屏', width: 1280, height: 800, group: 'desktop' }
];

function clampNum(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function roundHalfPx(val) {
  return Math.round(val * 2) / 2;
}

/**
 * Compute all G-STD-1.0 readability floors (in CSS pixels / ratios) for (vw, vh).
 */
function computeReadability(vw, vh, stdOptions = {}) {
  const opts = stdOptions || {};
  const w = Math.max(280, Math.round(Number(vw) || 390));
  const h = Math.max(300, Math.round(Number(vh) || 844));
  const diag = Math.hypot(w, h);
  const diagMin = Number.isFinite(Number(opts.diagMin)) ? Number(opts.diagMin) : 660;
  const diagMax = Number.isFinite(Number(opts.diagMax)) ? Number(opts.diagMax) : 1680;
  const effDiag = clampNum(diag, diagMin, Math.max(diagMin, diagMax));
  const dv = effDiag / 100;
  const ratio = w / Math.max(1, h);

  const isUltraShortPhone = h <= 430 && w > h;
  const isWideLandscape = w >= 960 && w > h && h > 430;
  const isFoldOrTablet = h > 500 && w > 540 && (w <= 960 || ratio <= 1.15);

  const minTextPx = Math.max(12.5, roundHalfPx(dv * 1.25));
  const minPrimaryTextPx = Math.max(14, roundHalfPx(dv * 1.40));
  const minBtnH = Math.max(isUltraShortPhone ? 40 : 44, Math.round(dv * 3.6));
  const minCtaH = Math.max(isUltraShortPhone ? 46 : 52, Math.round(dv * 4.4));
  const minAvatarPx = Math.max(40, Math.round(dv * 4.5));
  const minMeldW = Math.max(22, Math.round(dv * 2.45));
  const minMeldH = Math.max(30, Math.round(dv * 3.30));
  const minDiscardW = Math.max(24, Math.round(dv * 2.75));
  const minDiscardH = Math.max(31, Math.round(dv * 3.65));
  const minTreasureW = Math.max(26, Math.round(dv * 2.85));
  const minTreasureH = Math.max(35, Math.round(dv * 3.85));

  let minHandW;
  let minHandH;
  if (w <= 540) {
    minHandW = w <= 385 ? 45 : 48;
    minHandH = h <= 560 ? 57 : (w <= 385 ? 61 : 68);
  } else if (isUltraShortPhone) {
    minHandW = 46;
    minHandH = 56;
  } else {
    const maxSingleRowW = Math.floor((w - 64) / 14);
    minHandW = Math.min(maxSingleRowW, Math.max(46, Math.round(dv * 4.6)));
    minHandH = Math.min(Math.floor(h * 0.165), Math.max(64, Math.round(minHandW * 1.32)));
  }

  const minFeltWidthRatio = isWideLandscape ? 0.60 : (isFoldOrTablet ? 0.57 : 0);
  const minFeltHeightRatio = isWideLandscape ? 0.34 : 0;

  return {
    version: GSTD_VERSION,
    vw: w,
    vh: h,
    diag: Number(diag.toFixed(1)),
    effDiag: Number(effDiag.toFixed(1)),
    dv: Number(dv.toFixed(3)),
    isUltraShortPhone,
    isWideLandscape,
    isFoldOrTablet,
    minTextPx,
    minPrimaryTextPx,
    minBtnH,
    minCtaH,
    minAvatarPx,
    minMeldW,
    minMeldH,
    minDiscardW,
    minDiscardH,
    minTreasureW,
    minTreasureH,
    minHandW,
    minHandH,
    minFeltWidthRatio,
    minFeltHeightRatio
  };
}

/**
 * Classify (vw, vh) into one of the 6 physical screen archetypes.
 */
function detectArchetype(vw, vh) {
  const w = Math.max(280, Math.round(Number(vw) || 390));
  const h = Math.max(300, Math.round(Number(vh) || 844));
  const ratio = w / Math.max(1, h);
  if (w > h && h <= 500) return 'mobile-landscape';
  if (w <= 540 && h <= 620 && ratio >= 0.6) return 'wide-short-outer';
  if (w <= 540 && (w <= 385 || h <= 720)) return 'compact-portrait';
  if (w <= 540) return 'standard-portrait';
  if (h > 500 && (w <= 960 || ratio <= 1.15)) return 'fold-inner-square';
  return 'desktop-widescreen';
}

/**
 * Clamp resolved layout tokens against the G-STD readability floor.
 */
function enforceGstdFloor(tokens, g) {
  const t = { ...tokens };
  t.gstd = g;
  t.dv = g.dv;
  t.fontMin = Math.max(t.fontMin || 0, g.minTextPx);
  t.fontSm = Math.max(t.fontSm || 0, g.minTextPx);
  t.fontBase = Math.max(t.fontBase || 0, g.minPrimaryTextPx);
  t.fontPrimary = Math.max(t.fontPrimary || 0, g.minPrimaryTextPx);
  t.btnMinH = Math.max(t.btnMinH || 0, g.minBtnH);
  t.btnH = Math.max(t.btnH || 0, g.minBtnH);
  t.hudBtnH = Math.max(t.hudBtnH || 44, g.minBtnH);
  t.ctaH = Math.max(t.ctaH || 52, g.minCtaH);
  t.ctaFont = Math.max(t.ctaFont || 16, Math.round(g.minPrimaryTextPx * 1.12));
  t.avatarSize = Math.max(t.avatarSize || 40, g.minAvatarPx);
  t.meldW = Math.max(t.meldW || 24, g.minMeldW);
  t.meldH = Math.max(t.meldH || 33, g.minMeldH);
  t.discardW = Math.max(t.discardW || 24, g.minDiscardW);
  t.discardH = Math.max(t.discardH || 31, g.minDiscardH);
  t.treasureW = Math.max(t.treasureW || 26, g.minTreasureW);
  t.treasureH = Math.max(t.treasureH || 35, g.minTreasureH);
  t.handW = Math.max(t.handW || 46, g.minHandW);
  t.handH = Math.max(t.handH || 58, g.minHandH);
  return t;
}

/**
 * Compute optimal zero-overflow layout tokens for a given archetype and viewport.
 */
function computeAutoTokens(profile, vw, vh, stdOptions = {}) {
  const w = Math.max(280, Math.round(Number(vw) || 390));
  const h = Math.max(300, Math.round(Number(vh) || 844));
  const prof = PROFILES.includes(profile) ? profile : detectArchetype(w, h);
  const g = computeReadability(w, h, stdOptions);
  const shouldEnforce = !stdOptions || stdOptions.enforceFloor !== false;

  const t = {
    profile: prof,
    vw: w,
    vh: h,
    btnH: g.minBtnH,
    btnMinH: g.minBtnH
  };

  if (prof === 'wide-short-outer') {
    const gapW = w <= 395 ? 3 : 4;
    const handW = Math.max(g.minHandW, clampNum(Math.floor((w - 12 - gapW * 6) / 7), 48, 56));
    const handH = Math.max(g.minHandH, clampNum(Math.floor(h * 0.118), 58, 64));
    t.uiScale = 1.0;
    t.fontMin = g.minTextPx;
    t.fontSm = g.minTextPx;
    t.fontBase = g.minPrimaryTextPx;
    t.fontPrimary = g.minPrimaryTextPx;
    t.hudBtnH = g.minBtnH;
    t.handW = handW;
    t.handH = handH;
    t.handGap = gapW;
    t.discardW = Math.max(g.minDiscardW, clampNum(Math.floor(w * 0.064), 25, 28));
    t.discardH = Math.max(g.minDiscardH, Math.round(t.discardW * 1.32));
    t.meldW = g.minMeldW;
    t.meldH = g.minMeldH;
    t.treasureW = Math.max(g.minTreasureW, 26);
    t.treasureH = Math.max(g.minTreasureH, 35);
    t.avatarSize = Math.max(g.minAvatarPx, 42);
    t.oppRowH = 74;
    t.metaH = 52;
    t.propDockH = 52;
    t.handRackH = handH * 2 + 12;
    t.feltSafeBottom = 12;
    t.swapTileW = clampNum(Math.floor((w - 68) / 6), 40, 48);
    t.swapTileH = Math.round(t.swapTileW * 1.3);
    t.winTileW = 30;
    t.winTileH = 41;
    t.acadTileW = 26;
    t.acadTileH = 35;
    t.acadQuizW = 38;
    t.acadQuizH = 50;
    t.ctaH = Math.max(g.minCtaH, 52);
    t.ctaFont = 16;
    t.btnGap = 12;
    t.focalTitle = 17;
    return shouldEnforce ? enforceGstdFloor(t, g) : { ...t, gstd: g, dv: g.dv };
  }

  if (prof === 'compact-portrait') {
    const gapC = w <= 368 ? 3 : 4;
    const handWC = Math.max(g.minHandW, clampNum(Math.floor((w - 12 - gapC * 6) / 7), 46, 52));
    const handHC = Math.max(g.minHandH, clampNum(Math.round(handWC * 1.36), 62, 70));
    t.uiScale = 1.0;
    t.fontMin = g.minTextPx;
    t.fontSm = g.minTextPx;
    t.fontBase = g.minPrimaryTextPx;
    t.fontPrimary = g.minPrimaryTextPx;
    t.hudBtnH = g.minBtnH;
    t.handW = handWC;
    t.handH = handHC;
    t.handGap = gapC;
    t.discardW = Math.max(g.minDiscardW, clampNum(Math.floor(w * 0.074), 27, 30));
    t.discardH = Math.max(g.minDiscardH, Math.round(t.discardW * 1.34));
    t.meldW = g.minMeldW;
    t.meldH = g.minMeldH;
    t.treasureW = Math.max(g.minTreasureW, 27);
    t.treasureH = Math.max(g.minTreasureH, 36);
    t.avatarSize = Math.max(g.minAvatarPx, 44);
    t.oppRowH = 92;
    t.metaH = 58;
    t.propDockH = 58;
    t.handRackH = handHC * 2 + 16;
    t.feltSafeBottom = 12;
    t.swapTileW = clampNum(Math.floor((w - 78) / 4), 42, 48);
    t.swapTileH = clampNum(Math.round(t.swapTileW * 1.12), 46, 52);
    t.winTileW = 32;
    t.winTileH = 44;
    t.acadTileW = 30;
    t.acadTileH = 40;
    t.acadQuizW = 44;
    t.acadQuizH = 60;
    t.ctaH = Math.max(g.minCtaH, 58);
    t.ctaFont = 18;
    t.btnGap = 14;
    t.focalTitle = 18;
    return shouldEnforce ? enforceGstdFloor(t, g) : { ...t, gstd: g, dv: g.dv };
  }

  if (prof === 'standard-portrait') {
    const gapS = 4;
    const handWS = Math.max(g.minHandW, clampNum(Math.floor((w - 14 - gapS * 6) / 7), 50, 58));
    const handHS = Math.max(g.minHandH, clampNum(Math.round(handWS * 1.4), 70, 80));
    t.uiScale = 1.0;
    t.fontMin = g.minTextPx;
    t.fontSm = g.minTextPx;
    t.fontBase = g.minPrimaryTextPx;
    t.fontPrimary = g.minPrimaryTextPx;
    t.hudBtnH = g.minBtnH;
    t.handW = handWS;
    t.handH = handHS;
    t.handGap = gapS;
    t.discardW = Math.max(g.minDiscardW, clampNum(Math.floor(w * 0.08), 31, 35));
    t.discardH = Math.max(g.minDiscardH, Math.round(t.discardW * 1.34));
    t.meldW = g.minMeldW;
    t.meldH = g.minMeldH;
    t.treasureW = Math.max(g.minTreasureW, 30);
    t.treasureH = Math.max(g.minTreasureH, 40);
    t.avatarSize = Math.max(g.minAvatarPx, 46);
    t.oppRowH = 100;
    t.metaH = 62;
    t.propDockH = 62;
    t.handRackH = handHS * 2 + 18;
    t.feltSafeBottom = 12;
    t.swapTileW = clampNum(Math.floor((w - 76) / 4), 48, 56);
    t.swapTileH = clampNum(Math.round(t.swapTileW * 1.16), 54, 62);
    t.winTileW = 35;
    t.winTileH = 48;
    t.acadTileW = 34;
    t.acadTileH = 46;
    t.acadQuizW = 52;
    t.acadQuizH = 70;
    t.ctaH = Math.max(g.minCtaH, 62);
    t.ctaFont = 19;
    t.btnGap = 16;
    t.focalTitle = 20;
    return shouldEnforce ? enforceGstdFloor(t, g) : { ...t, gstd: g, dv: g.dv };
  }

  if (prof === 'fold-inner-square') {
    const isTallFold = h >= 940;
    const gapI = w >= 1040 ? 4 : 3;
    const maxHandRowI = Math.floor((w - 24 - gapI * 13) / 14);
    const handWI = Math.max(g.minHandW, Math.min(maxHandRowI, Math.max(g.minHandW, Math.round(w * 0.066))));
    const handHI = Math.max(g.minHandH, Math.round(handWI * 1.4));
    t.uiScale = Number(clampNum(g.dv / 11.0, 1.0, 1.55).toFixed(2));
    t.fontMin = g.minTextPx;
    t.fontSm = g.minTextPx;
    t.fontBase = g.minPrimaryTextPx;
    t.fontPrimary = g.minPrimaryTextPx;
    t.hudBtnH = g.minBtnH;
    t.ctaH = g.minCtaH;
    t.ctaFont = Math.max(Math.round(g.minPrimaryTextPx * 1.12), g.minPrimaryTextPx + 2);
    t.avatarSize = g.minAvatarPx;
    t.meldW = g.minMeldW + 1;
    t.meldH = g.minMeldH + 2;
    t.discardW = g.minDiscardW + 2;
    t.discardH = g.minDiscardH + 2;
    t.treasureW = g.minTreasureW + 1;
    t.treasureH = Math.max(g.minTreasureH, Math.min(68, g.minTreasureH + 2));
    t.handW = handWI;
    t.handH = handHI;
    t.handGap = gapI;
    t.oppRowH = t.avatarSize + 10;
    t.metaH = Math.max(t.avatarSize + 12, t.meldH + 14);
    t.propDockH = Math.max(t.hudBtnH + 10, Math.round(g.dv * 4.4));
    t.handRackH = t.handH + (isTallFold ? 18 : 14);
    t.feltSafeBottom = 10;
    t.swapTileW = clampNum(Math.floor((w - 180) / 6), Math.max(46, g.minDiscardW + 6), 80);
    t.swapTileH = Math.round(t.swapTileW * 1.34);
    t.winTileW = Math.max(38, Math.round(g.dv * 3.2));
    t.winTileH = Math.round(t.winTileW * 1.35);
    t.acadTileW = Math.max(38, Math.round(g.dv * 3.1));
    t.acadTileH = Math.round(t.acadTileW * 1.35);
    t.acadQuizW = Math.max(54, Math.round(g.dv * 4.4));
    t.acadQuizH = Math.round(t.acadQuizW * 1.34);
    t.btnGap = Math.max(14, Math.round(g.dv * 1.25));
    t.focalTitle = Math.max(21, Math.round(g.minPrimaryTextPx * 1.35));
    return shouldEnforce ? enforceGstdFloor(t, g) : { ...t, gstd: g, dv: g.dv };
  }

  if (prof === 'mobile-landscape') {
    const gapL = 3;
    const handWL = Math.max(g.minHandW, clampNum(Math.floor((w - 24 - gapL * 13) / 14), 46, 56));
    const handHL = Math.max(g.minHandH, clampNum(Math.floor(h * 0.15), 56, 64));
    t.uiScale = 1.0;
    t.fontMin = g.minTextPx;
    t.fontSm = g.minTextPx;
    t.fontBase = g.minPrimaryTextPx;
    t.fontPrimary = g.minPrimaryTextPx;
    t.hudBtnH = g.minBtnH;
    t.handW = handWL;
    t.handH = handHL;
    t.handGap = gapL;
    t.discardW = Math.max(g.minDiscardW, clampNum(Math.floor(h * 0.064), 24, 28));
    t.discardH = Math.max(g.minDiscardH, clampNum(Math.round(t.discardW * 1.26), 30, 35));
    t.meldW = g.minMeldW;
    t.meldH = g.minMeldH;
    t.treasureW = Math.max(g.minTreasureW, 27);
    t.treasureH = Math.max(g.minTreasureH, 36);
    t.avatarSize = Math.max(g.minAvatarPx, 40);
    t.oppRowH = Math.max(50, t.avatarSize + 8);
    t.metaH = Math.max(48, t.avatarSize + 6);
    t.propDockH = t.metaH;
    t.handRackH = handHL + 8;
    t.feltSafeBottom = 6;
    t.swapTileW = clampNum(Math.floor((w - 280) / 6), 40, 48);
    t.swapTileH = clampNum(Math.round(t.swapTileW * 1.24), 48, 56);
    t.winTileW = 30;
    t.winTileH = 40;
    t.acadTileW = 26;
    t.acadTileH = 35;
    t.acadQuizW = 44;
    t.acadQuizH = 58;
    t.ctaH = Math.max(g.minCtaH, 48);
    t.ctaFont = 16;
    t.btnGap = 12;
    t.focalTitle = 17;
    return shouldEnforce ? enforceGstdFloor(t, g) : { ...t, gstd: g, dv: g.dv };
  }

  // desktop-widescreen
  const isShortWide = h <= 680;
  const gapD = w >= 1200 ? 5 : 4;
  const maxHandSingleRow = Math.floor((w - 44 - gapD * 13) / 14);
  const handWD = Math.max(g.minHandW, Math.min(maxHandSingleRow, Math.max(g.minHandW + 4, Math.round(g.dv * 5.2))));
  const handHCap = isShortWide ? Math.floor(h * 0.148) : Math.floor(h * 0.16);
  const handHD = Math.max(g.minHandH, Math.min(handHCap, Math.max(g.minHandH + 2, Math.round(handWD * 1.38))));
  t.uiScale = Number(clampNum(g.dv / 11.0, 1.0, 1.55).toFixed(2));
  t.fontMin = g.minTextPx;
  t.fontSm = g.minTextPx;
  t.fontBase = g.minPrimaryTextPx;
  t.fontPrimary = g.minPrimaryTextPx;
  t.hudBtnH = isShortWide ? (g.minBtnH + 1) : (g.minBtnH + 2);
  t.ctaH = g.minCtaH + 2;
  t.ctaFont = Math.max(Math.round(g.minPrimaryTextPx * 1.12), g.minPrimaryTextPx + 2);
  t.avatarSize = isShortWide ? (g.minAvatarPx + 1) : (g.minAvatarPx + 2);
  t.meldW = g.minMeldW + 2;
  t.meldH = g.minMeldH + 3;
  t.discardW = g.minDiscardW + 2;
  t.discardH = isShortWide ? (g.minDiscardH + 2) : (g.minDiscardH + 3);
  t.treasureW = g.minTreasureW + 2;
  t.treasureH = Math.max(g.minTreasureH, Math.min(68, isShortWide ? (g.minTreasureH + 1) : (g.minTreasureH + 2)));
  t.handW = handWD;
  t.handH = handHD;
  t.handGap = gapD;
  t.oppRowH = t.avatarSize + (isShortWide ? 6 : 10);
  t.metaH = Math.max(t.avatarSize + (isShortWide ? 6 : 10), t.hudBtnH + (isShortWide ? 6 : 8));
  t.propDockH = t.metaH;
  t.handRackH = t.handH + (isShortWide ? 6 : 10);
  t.feltSafeBottom = 6;
  t.swapTileW = clampNum(Math.floor((w - 380) / 6), Math.max(46, g.minDiscardW + 8), 72);
  t.swapTileH = Math.max(48, Math.min(Math.floor(h * 0.115), Math.round(t.swapTileW * 1.3)));
  t.winTileW = Math.max(38, Math.round(g.dv * 3.1));
  t.winTileH = Math.round(t.winTileW * 1.35);
  t.acadTileW = Math.max(34, Math.round(g.dv * 2.8));
  t.acadTileH = Math.round(t.acadTileW * 1.35);
  t.acadQuizW = Math.max(50, Math.round(g.dv * 4.2));
  t.acadQuizH = Math.round(t.acadQuizW * 1.34);
  t.btnGap = Math.max(12, Math.round(g.dv * 1.15));
  t.focalTitle = Math.max(20, Math.round(g.minPrimaryTextPx * 1.32));
  return shouldEnforce ? enforceGstdFloor(t, g) : { ...t, gstd: g, dv: g.dv };
}

const DEFAULT_MACROS = Object.freeze({
  textScale: 1,
  btnScale: 1,
  visualScale: 1,
  density: 1,
  mainAreaBoost: 0
});

const MACRO_KEYS = ['textScale', 'btnScale', 'visualScale', 'density', 'mainAreaBoost'];

const CANONICAL_PROFILE_VIEWPORTS = {
  'wide-short-outer': [412, 520],
  'mobile-landscape': [844, 390],
  'compact-portrait': [375, 667],
  'standard-portrait': [390, 844],
  'fold-inner-square': [760, 800],
  'desktop-widescreen': [1280, 800]
};

function clampM(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function roundHalfM(val) {
  return Math.round(val * 2) / 2;
}

function cloneJson(val) {
  if (val === undefined) return undefined;
  return JSON.parse(JSON.stringify(val));
}

function toKebabAttr(camel) {
  return String(camel || 'layoutProfile')
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase();
}

function deviceKey(vw, vh) {
  return `${Math.round(Number(vw) || 0)}x${Math.round(Number(vh) || 0)}`;
}

function parseDeviceKey(key) {
  const m = String(key || '').trim().match(/^(\d+)\s*[xX×]\s*(\d+)$/);
  if (!m) return null;
  const dw = Number(m[1]);
  const dh = Number(m[2]);
  if (!Number.isFinite(dw) || !Number.isFinite(dh) || dw <= 0 || dh <= 0) return null;
  return { dw, dh };
}

function uniqueStringList(arr) {
  if (!Array.isArray(arr)) return [];
  const seen = new Set();
  const out = [];
  for (const raw of arr) {
    if (typeof raw !== 'string') continue;
    const s = raw.trim();
    if (!s || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
  }
  return out;
}

function pruneLayer(layer, allowNested = false) {
  if (!layer || typeof layer !== 'object') return null;
  const out = {};

  if (layer.macros && typeof layer.macros === 'object') {
    const macros = {};
    for (const key of MACRO_KEYS) {
      if (layer.macros[key] === undefined || layer.macros[key] === null) continue;
      const num = Number(layer.macros[key]);
      if (!Number.isFinite(num)) continue;
      const rounded = Number(num.toFixed(4));
      if (Math.abs(rounded - DEFAULT_MACROS[key]) > 1e-6) {
        macros[key] = rounded;
      }
    }
    if (Object.keys(macros).length > 0) out.macros = macros;
  }

  if (layer.tokens && typeof layer.tokens === 'object') {
    const tokens = {};
    for (const [k, v] of Object.entries(layer.tokens)) {
      if (v === undefined || v === null || v === '') continue;
      if (typeof v === 'number' && !Number.isFinite(v)) continue;
      tokens[k] = v;
    }
    if (Object.keys(tokens).length > 0) out.tokens = tokens;
  }

  const showList = uniqueStringList(layer.show);
  const showSet = new Set(showList);
  const hideList = uniqueStringList(layer.hide).filter((id) => !showSet.has(id));
  if (hideList.length > 0) out.hide = hideList;
  if (showList.length > 0) out.show = showList;

  if (allowNested && layer.archetypes && typeof layer.archetypes === 'object') {
    const archetypes = {};
    for (const [prof, sub] of Object.entries(layer.archetypes)) {
      const cleaned = pruneLayer(sub, false);
      if (cleaned) archetypes[prof] = cleaned;
    }
    if (Object.keys(archetypes).length > 0) out.archetypes = archetypes;
  }

  if (allowNested && layer.devices && typeof layer.devices === 'object') {
    const devices = {};
    for (const [dk, sub] of Object.entries(layer.devices)) {
      const cleaned = pruneLayer(sub, false);
      if (cleaned) devices[dk] = cleaned;
    }
    if (Object.keys(devices).length > 0) out.devices = devices;
  }

  return Object.keys(out).length > 0 ? out : null;
}

function hasDirectLayerContent(layer) {
  if (!layer || typeof layer !== 'object') return false;
  if (layer.macros && Object.keys(layer.macros).length > 0) return true;
  if (layer.tokens && Object.keys(layer.tokens).length > 0) return true;
  if (Array.isArray(layer.hide) && layer.hide.length > 0) return true;
  if (Array.isArray(layer.show) && layer.show.length > 0) return true;
  return false;
}

/**
 * Remove default macro values (1/0), empty arrays/tokens, and empty scopes.
 */
function pruneSparseOverrides(overrides) {
  if (!overrides || typeof overrides !== 'object') return {};
  const out = {};

  const globalLayer = pruneLayer(overrides.global, false);
  if (globalLayer) out.global = globalLayer;

  if (overrides.archetypes && typeof overrides.archetypes === 'object') {
    const archetypes = {};
    for (const [prof, layer] of Object.entries(overrides.archetypes)) {
      const cleaned = pruneLayer(layer, false);
      if (cleaned) archetypes[prof] = cleaned;
    }
    if (Object.keys(archetypes).length > 0) out.archetypes = archetypes;
  }

  if (overrides.pages && typeof overrides.pages === 'object') {
    const pages = {};
    for (const [pageId, layer] of Object.entries(overrides.pages)) {
      const cleaned = pruneLayer(layer, true);
      if (cleaned) pages[pageId] = cleaned;
    }
    if (Object.keys(pages).length > 0) out.pages = pages;
  }

  if (overrides.devices && typeof overrides.devices === 'object') {
    const devices = {};
    for (const [dk, layer] of Object.entries(overrides.devices)) {
      const cleaned = pruneLayer(layer, false);
      if (cleaned) devices[dk] = cleaned;
    }
    if (Object.keys(devices).length > 0) out.devices = devices;
  }

  return out;
}

function countLayerEntries(layer) {
  if (!layer || typeof layer !== 'object') return 0;
  let total = 0;
  if (layer.macros) total += Object.keys(layer.macros).length;
  if (layer.tokens) total += Object.keys(layer.tokens).length;
  if (Array.isArray(layer.hide)) total += layer.hide.length;
  if (Array.isArray(layer.show)) total += layer.show.length;
  if (layer.archetypes) {
    for (const sub of Object.values(layer.archetypes)) total += countLayerEntries(sub);
  }
  if (layer.devices) {
    for (const sub of Object.values(layer.devices)) total += countLayerEntries(sub);
  }
  return total;
}

/**
 * Count non-default manual override entries across all sparse layers.
 */
function countManualOverrides(overrides) {
  const pruned = pruneSparseOverrides(overrides);
  let total = 0;
  if (pruned.global) total += countLayerEntries(pruned.global);
  if (pruned.archetypes) {
    for (const layer of Object.values(pruned.archetypes)) total += countLayerEntries(layer);
  }
  if (pruned.pages) {
    for (const layer of Object.values(pruned.pages)) total += countLayerEntries(layer);
  }
  if (pruned.devices) {
    for (const layer of Object.values(pruned.devices)) total += countLayerEntries(layer);
  }
  return total;
}

/**
 * Construct a normalized AdaptLayout configuration with defaults.
 */
function createDefaultConfig(partial = {}) {
  const src = partial && typeof partial === 'object' ? partial : {};
  return {
    ...src,
    schemaVersion: src.schemaVersion || '1.0',
    name: src.name || 'AdaptLayout Project',
    cssPrefix: src.cssPrefix || '--lp-',
    rootDataAttr: src.rootDataAttr || 'layoutProfile',
    standard: {
      version: GSTD_VERSION,
      diagMin: 660,
      diagMax: 1680,
      enforceFloor: true,
      ...(src.standard && typeof src.standard === 'object' ? src.standard : {})
    },
    devices: Array.isArray(src.devices) && src.devices.length > 0
      ? src.devices.map((d) => ({ ...d }))
      : DEFAULT_DEVICES.map((d) => ({ ...d })),
    pages: Array.isArray(src.pages) ? src.pages.map((p) => ({ ...p })) : [],
    triageCatalog: Array.isArray(src.triageCatalog)
      ? src.triageCatalog.map((item) => ({ ...item }))
      : [],
    overrides: pruneSparseOverrides(src.overrides || {})
  };
}

/**
 * Find the closest same-orientation device override within maxDist.
 */
function findNearestDeviceOverride(vw, vh, devicesMap, maxDist = 0.14) {
  if (!devicesMap || typeof devicesMap !== 'object') return null;
  const w = Math.max(1, Math.round(Number(vw) || 390));
  const h = Math.max(1, Math.round(Number(vh) || 844));
  const isLandscape = w >= h;
  const ratio = w / h;
  const diag = Math.hypot(w, h);
  const limit = Number.isFinite(Number(maxDist)) ? Number(maxDist) : 0.14;

  let best = null;
  for (const [key, override] of Object.entries(devicesMap)) {
    if (!override || typeof override !== 'object') continue;
    const parsed = parseDeviceKey(key);
    if (!parsed) continue;
    const { dw, dh } = parsed;
    if ((dw >= dh) !== isLandscape) continue;

    const dRatio = dw / dh;
    const dDiag = Math.hypot(dw, dh);
    const dist = Math.abs(Math.log(ratio / dRatio)) * 2.2 + Math.abs(diag - dDiag) / Math.max(diag, dDiag);
    if (dist <= limit) {
      if (!best || dist < best.distance - 1e-9 || (Math.abs(dist - best.distance) <= 1e-9 && key < best.key)) {
        best = {
          key,
          distance: Number(dist.toFixed(6)),
          override
        };
      }
    }
  }
  return best;
}

function buildTriageMap(triageCatalog) {
  const map = new Map();
  if (Array.isArray(triageCatalog)) {
    for (const item of triageCatalog) {
      if (item && typeof item.id === 'string' && item.id.trim() && item.selector) {
        map.set(item.id.trim(), item.selector);
      }
    }
  } else if (triageCatalog && typeof triageCatalog === 'object') {
    for (const [id, val] of Object.entries(triageCatalog)) {
      const sel = typeof val === 'string' ? val : val?.selector;
      if (sel) map.set(id, sel);
    }
  }
  return map;
}

function resolveSelectorsFromHidden(hiddenIds, triageMap) {
  const selectors = [];
  const seen = new Set();
  const pushSelector = (raw) => {
    if (typeof raw !== 'string') return;
    const trimmed = raw.trim();
    if (!trimmed || seen.has(trimmed)) return;
    seen.add(trimmed);
    selectors.push(trimmed);
  };

  for (const entry of hiddenIds) {
    if (entry.startsWith('selector:')) {
      pushSelector(entry.slice('selector:'.length));
    } else if (triageMap.has(entry)) {
      const mapped = triageMap.get(entry);
      if (Array.isArray(mapped)) {
        for (const s of mapped) pushSelector(s);
      } else {
        pushSelector(mapped);
      }
    } else if (/^[.#[\]]|\s*>\s*/.test(entry)) {
      pushSelector(entry);
    }
  }
  return selectors;
}

function buildCssVars(prefix, w, h, gstd, resolved, effectiveMacros, explicitTokens) {
  const p = typeof prefix === 'string' && prefix.startsWith('--') ? prefix : '--lp-';
  const vars = {
    [`${p}vw`]: `${w}px`,
    [`${p}vh`]: `${h}px`,
    [`${p}dv`]: String(gstd.dv),
    [`${p}ui-scale`]: String(resolved.uiScale || 1),
    [`${p}font-min`]: `${resolved.fontMin}px`,
    [`${p}font-sm`]: `${resolved.fontSm}px`,
    [`${p}font-base`]: `${resolved.fontBase}px`,
    [`${p}font-primary`]: `${resolved.fontPrimary}px`,
    [`${p}btn-h`]: `${resolved.btnH}px`,
    [`${p}btn-min-h`]: `${resolved.btnMinH}px`,
    [`${p}hud-btn-h`]: `${resolved.hudBtnH}px`,
    [`${p}cta-h`]: `${resolved.ctaH}px`,
    [`${p}cta-font`]: `${resolved.ctaFont}px`,
    [`${p}avatar-size`]: `${resolved.avatarSize}px`,
    [`${p}meld-w`]: `${resolved.meldW}px`,
    [`${p}meld-h`]: `${resolved.meldH}px`,
    [`${p}discard-w`]: `${resolved.discardW}px`,
    [`${p}discard-h`]: `${resolved.discardH}px`,
    [`${p}treasure-w`]: `${resolved.treasureW}px`,
    [`${p}treasure-h`]: `${resolved.treasureH}px`,
    [`${p}hand-w`]: `${resolved.handW}px`,
    [`${p}hand-h`]: `${resolved.handH}px`,
    [`${p}hand-gap`]: `${resolved.handGap}px`,
    [`${p}opp-row-h`]: `${resolved.oppRowH}px`,
    [`${p}meta-h`]: `${resolved.metaH}px`,
    [`${p}prop-dock-h`]: `${resolved.propDockH}px`,
    [`${p}hand-rack-h`]: `${resolved.handRackH}px`,
    [`${p}felt-safe-bottom`]: `${resolved.feltSafeBottom ?? 6}px`,
    [`${p}swap-tile-w`]: `${resolved.swapTileW}px`,
    [`${p}swap-tile-h`]: `${resolved.swapTileH}px`,
    [`${p}win-tile-w`]: `${resolved.winTileW}px`,
    [`${p}win-tile-h`]: `${resolved.winTileH}px`,
    [`${p}acad-tile-w`]: `${resolved.acadTileW}px`,
    [`${p}acad-tile-h`]: `${resolved.acadTileH}px`,
    [`${p}acad-quiz-w`]: `${resolved.acadQuizW}px`,
    [`${p}acad-quiz-h`]: `${resolved.acadQuizH}px`,
    [`${p}btn-gap`]: `${resolved.btnGap}px`,
    [`${p}focal-title`]: `${resolved.focalTitle}px`,
    [`${p}density`]: String(effectiveMacros.density),
    [`${p}main-area-boost`]: `${effectiveMacros.mainAreaBoost}%`
  };

  if (explicitTokens && typeof explicitTokens === 'object') {
    for (const [k, v] of Object.entries(explicitTokens)) {
      if (k.startsWith('--') && v !== undefined && v !== null && v !== '') {
        vars[k] = String(v);
      }
    }
  }
  return vars;
}

/**
 * Resolve the best-fit layout for (vw, vh, config, pageId) by composing sparse
 * override layers in strict specificity order and enforcing G-STD floors.
 */
function matchBestLayout(vw, vh, config = {}, pageId = '') {
  const cfg = config && typeof config === 'object' ? config : {};
  const stdOpts = cfg.standard && typeof cfg.standard === 'object' ? cfg.standard : {};
  const enforceFloor = stdOpts.enforceFloor !== false;
  const w = Math.max(280, Math.round(Number(vw) || 390));
  const h = Math.max(300, Math.round(Number(vh) || 844));
  const pid = typeof pageId === 'string' ? pageId.trim() : '';

  const profile = detectArchetype(w, h);
  const gstd = computeReadability(w, h, stdOpts);
  const autoTokens = computeAutoTokens(profile, w, h, stdOpts);

  const overrides = cfg.overrides && typeof cfg.overrides === 'object' ? cfg.overrides : {};
  const layers = [];

  if (hasDirectLayerContent(overrides.global)) {
    layers.push({ name: 'global', data: overrides.global });
  }
  if (overrides.archetypes && hasDirectLayerContent(overrides.archetypes[profile])) {
    layers.push({ name: `archetype:${profile}`, data: overrides.archetypes[profile] });
  }
  if (pid && overrides.pages && overrides.pages[pid]) {
    const pageLayer = overrides.pages[pid];
    if (hasDirectLayerContent(pageLayer)) {
      layers.push({ name: `page:${pid}`, data: pageLayer });
    }
    if (pageLayer.archetypes && hasDirectLayerContent(pageLayer.archetypes[profile])) {
      layers.push({
        name: `page:${pid}:archetype:${profile}`,
        data: pageLayer.archetypes[profile]
      });
    }
  }

  let matchedDeviceKey = null;
  let matchDistance = null;
  const maxDist = cfg.maxDeviceMatchDist ?? 0.14;
  const nearest = findNearestDeviceOverride(w, h, overrides.devices, maxDist);
  if (nearest && hasDirectLayerContent(nearest.override)) {
    matchedDeviceKey = nearest.key;
    matchDistance = nearest.distance;
    layers.push({ name: `device:${nearest.key}`, data: nearest.override });
  }
  if (pid && overrides.pages?.[pid]?.devices) {
    const pageNearest = findNearestDeviceOverride(w, h, overrides.pages[pid].devices, maxDist);
    if (pageNearest && hasDirectLayerContent(pageNearest.override)) {
      matchedDeviceKey = pageNearest.key;
      matchDistance = pageNearest.distance;
      layers.push({ name: `page:${pid}:device:${pageNearest.key}`, data: pageNearest.override });
    }
  }

  const effectiveMacros = { ...DEFAULT_MACROS };
  const mergedTokens = {};
  const hiddenSet = new Set();
  const appliedLayers = [];

  for (const { name, data } of layers) {
    appliedLayers.push(name);
    if (data.macros && typeof data.macros === 'object') {
      const m = data.macros;
      if (Number.isFinite(Number(m.textScale)) && Number(m.textScale) > 0) {
        effectiveMacros.textScale *= Number(m.textScale);
      }
      if (Number.isFinite(Number(m.btnScale)) && Number(m.btnScale) > 0) {
        effectiveMacros.btnScale *= Number(m.btnScale);
      }
      if (Number.isFinite(Number(m.visualScale)) && Number(m.visualScale) > 0) {
        effectiveMacros.visualScale *= Number(m.visualScale);
      }
      if (Number.isFinite(Number(m.density)) && Number(m.density) > 0) {
        effectiveMacros.density *= Number(m.density);
      }
      if (Number.isFinite(Number(m.mainAreaBoost))) {
        effectiveMacros.mainAreaBoost += Number(m.mainAreaBoost);
      }
    }
    if (data.tokens && typeof data.tokens === 'object') {
      for (const [k, v] of Object.entries(data.tokens)) {
        if (v !== undefined && v !== null && v !== '') {
          mergedTokens[k] = v;
        }
      }
    }
    if (Array.isArray(data.hide)) {
      for (const id of data.hide) {
        if (typeof id === 'string' && id.trim()) hiddenSet.add(id.trim());
      }
    }
    if (Array.isArray(data.show)) {
      for (const id of data.show) {
        if (typeof id === 'string' && id.trim()) hiddenSet.delete(id.trim());
      }
    }
  }

  effectiveMacros.textScale = Number(clampM(effectiveMacros.textScale, 0.7, 2.0).toFixed(4));
  effectiveMacros.btnScale = Number(clampM(effectiveMacros.btnScale, 0.7, 2.0).toFixed(4));
  effectiveMacros.visualScale = Number(clampM(effectiveMacros.visualScale, 0.7, 2.0).toFixed(4));
  effectiveMacros.density = Number(clampM(effectiveMacros.density, 0.5, 1.8).toFixed(4));
  effectiveMacros.mainAreaBoost = Number(clampM(effectiveMacros.mainAreaBoost, -20, 30).toFixed(2));

  let resolvedTokens = { ...autoTokens };

  if (Math.abs(effectiveMacros.textScale - 1) > 1e-6) {
    const s = effectiveMacros.textScale;
    resolvedTokens.fontMin = roundHalfM(autoTokens.fontMin * s);
    resolvedTokens.fontSm = roundHalfM(autoTokens.fontSm * s);
    resolvedTokens.fontBase = roundHalfM(autoTokens.fontBase * s);
    resolvedTokens.fontPrimary = roundHalfM(autoTokens.fontPrimary * s);
    resolvedTokens.focalTitle = Math.round(autoTokens.focalTitle * s);
    resolvedTokens.ctaFont = Math.round(autoTokens.ctaFont * s);
  }

  if (Math.abs(effectiveMacros.btnScale - 1) > 1e-6) {
    const s = effectiveMacros.btnScale;
    resolvedTokens.btnH = Math.round((autoTokens.btnH || gstd.minBtnH) * s);
    resolvedTokens.hudBtnH = Math.round(autoTokens.hudBtnH * s);
    resolvedTokens.ctaH = Math.round(autoTokens.ctaH * s);
  }

  if (Math.abs(effectiveMacros.visualScale - 1) > 1e-6) {
    const s = effectiveMacros.visualScale;
    resolvedTokens.avatarSize = Math.round(autoTokens.avatarSize * s);
    resolvedTokens.meldW = Math.round(autoTokens.meldW * s);
    resolvedTokens.meldH = Math.round(autoTokens.meldH * s);
    resolvedTokens.discardW = Math.round(autoTokens.discardW * s);
    resolvedTokens.discardH = Math.round(autoTokens.discardH * s);
    resolvedTokens.treasureW = Math.round(autoTokens.treasureW * s);
    resolvedTokens.treasureH = Math.round(autoTokens.treasureH * s);
    resolvedTokens.handW = Math.round(autoTokens.handW * s);
    resolvedTokens.handH = Math.round(autoTokens.handH * s);
    resolvedTokens.swapTileW = Math.round(autoTokens.swapTileW * s);
    resolvedTokens.swapTileH = Math.round(autoTokens.swapTileH * s);
    resolvedTokens.winTileW = Math.round(autoTokens.winTileW * s);
    resolvedTokens.winTileH = Math.round(autoTokens.winTileH * s);
    const handDelta = resolvedTokens.handH - autoTokens.handH;
    if (handDelta !== 0) {
      const isDoubleRow = profile === 'wide-short-outer' || profile === 'compact-portrait' || profile === 'standard-portrait';
      resolvedTokens.handRackH = Math.max(
        resolvedTokens.handH + 6,
        autoTokens.handRackH + (isDoubleRow ? handDelta * 2 : handDelta)
      );
    }
  }

  if (Math.abs(effectiveMacros.density - 1) > 1e-6) {
    const d = effectiveMacros.density;
    resolvedTokens.handGap = Math.max(1, Math.round(autoTokens.handGap * d));
    resolvedTokens.btnGap = Math.max(4, Math.round(autoTokens.btnGap * d));
  }

  for (const [k, v] of Object.entries(mergedTokens)) {
    if (k.startsWith('--')) continue;
    const asNum = Number(v);
    resolvedTokens[k] = Number.isFinite(asNum) && typeof v !== 'boolean' ? asNum : v;
  }

  if (enforceFloor) {
    resolvedTokens = enforceGstdFloor(resolvedTokens, gstd);
  } else {
    resolvedTokens.gstd = gstd;
    resolvedTokens.dv = gstd.dv;
  }

  const hiddenIds = Array.from(hiddenSet);
  const triageMap = buildTriageMap(cfg.triageCatalog);
  const hiddenSelectors = resolveSelectorsFromHidden(hiddenIds, triageMap);
  const cssVars = buildCssVars(
    cfg.cssPrefix || '--lp-',
    w,
    h,
    gstd,
    resolvedTokens,
    effectiveMacros,
    mergedTokens
  );

  return {
    profile,
    matchedDeviceKey,
    matchDistance,
    gstd,
    autoTokens,
    resolvedTokens,
    effectiveMacros,
    hiddenIds,
    hiddenSelectors,
    appliedLayers,
    cssVars
  };
}

function mergePatchIntoLayer(existing, patch) {
  if (patch === null || patch?.reset === true) return null;
  const base = existing && typeof existing === 'object' ? cloneJson(existing) : {};

  if (patch.macros && typeof patch.macros === 'object') {
    base.macros = { ...(base.macros || {}) };
    for (const [k, v] of Object.entries(patch.macros)) {
      if (v === null || v === undefined) {
        delete base.macros[k];
      } else {
        base.macros[k] = Number(v);
      }
    }
  }

  if (patch.tokens && typeof patch.tokens === 'object') {
    base.tokens = { ...(base.tokens || {}) };
    for (const [k, v] of Object.entries(patch.tokens)) {
      if (v === null || v === undefined || v === '') {
        delete base.tokens[k];
      } else {
        base.tokens[k] = v;
      }
    }
  }

  const hideSet = new Set(Array.isArray(patch.hide) ? uniqueStringList(patch.hide) : uniqueStringList(base.hide));
  const showSet = new Set(Array.isArray(patch.show) ? uniqueStringList(patch.show) : uniqueStringList(base.show));

  if (Array.isArray(patch.hide)) {
    for (const id of hideSet) showSet.delete(id);
  }
  if (Array.isArray(patch.show)) {
    for (const id of showSet) hideSet.delete(id);
  }
  if (Array.isArray(patch.addHide)) {
    for (const id of uniqueStringList(patch.addHide)) {
      hideSet.add(id);
      showSet.delete(id);
    }
  }
  if (Array.isArray(patch.removeHide)) {
    for (const id of uniqueStringList(patch.removeHide)) hideSet.delete(id);
  }
  if (Array.isArray(patch.addShow)) {
    for (const id of uniqueStringList(patch.addShow)) {
      showSet.add(id);
      hideSet.delete(id);
    }
  }
  if (Array.isArray(patch.removeShow)) {
    for (const id of uniqueStringList(patch.removeShow)) showSet.delete(id);
  }

  base.hide = Array.from(hideSet);
  base.show = Array.from(showSet);
  return base;
}

/**
 * Immutably apply a sparse patch to a scope and return a pruned config clone.
 */
function setScopeOverride(config, scope, patch) {
  const src = config && typeof config === 'object' ? config : createDefaultConfig();
  const next = {
    ...src,
    overrides: cloneJson(src.overrides || {})
  };

  const sc = typeof scope === 'string' ? { type: scope } : (scope || { type: 'global' });
  const type = sc.type || 'global';

  if (type === 'global') {
    const merged = mergePatchIntoLayer(next.overrides.global, patch);
    if (merged) next.overrides.global = merged;
    else delete next.overrides.global;
  } else if (type === 'archetype') {
    const prof = sc.profile || sc.archetype;
    if (prof) {
      next.overrides.archetypes = next.overrides.archetypes || {};
      const merged = mergePatchIntoLayer(next.overrides.archetypes[prof], patch);
      if (merged) next.overrides.archetypes[prof] = merged;
      else delete next.overrides.archetypes[prof];
    }
  } else if (type === 'page') {
    const pid = sc.pageId;
    if (pid) {
      next.overrides.pages = next.overrides.pages || {};
      const existing = next.overrides.pages[pid];
      const merged = mergePatchIntoLayer(existing, patch);
      if (merged) {
        if (existing?.archetypes && !merged.archetypes) merged.archetypes = existing.archetypes;
        if (existing?.devices && !merged.devices) merged.devices = existing.devices;
        next.overrides.pages[pid] = merged;
      } else if (existing?.archetypes || existing?.devices) {
        next.overrides.pages[pid] = {
          ...(existing.archetypes ? { archetypes: existing.archetypes } : {}),
          ...(existing.devices ? { devices: existing.devices } : {})
        };
      } else {
        delete next.overrides.pages[pid];
      }
    }
  } else if (type === 'page-archetype') {
    const pid = sc.pageId;
    const prof = sc.profile || sc.archetype;
    if (pid && prof) {
      next.overrides.pages = next.overrides.pages || {};
      next.overrides.pages[pid] = next.overrides.pages[pid] || {};
      next.overrides.pages[pid].archetypes = next.overrides.pages[pid].archetypes || {};
      const merged = mergePatchIntoLayer(next.overrides.pages[pid].archetypes[prof], patch);
      if (merged) next.overrides.pages[pid].archetypes[prof] = merged;
      else delete next.overrides.pages[pid].archetypes[prof];
    }
  } else if (type === 'device') {
    const dk = sc.deviceKey || sc.key || (sc.vw && sc.vh ? deviceKey(sc.vw, sc.vh) : '');
    if (dk) {
      next.overrides.devices = next.overrides.devices || {};
      const merged = mergePatchIntoLayer(next.overrides.devices[dk], patch);
      if (merged) next.overrides.devices[dk] = merged;
      else delete next.overrides.devices[dk];
    }
  }

  next.overrides = pruneSparseOverrides(next.overrides);
  return next;
}

function formatVarsBlock(selector, cssVars) {
  const lines = Object.entries(cssVars).map(([k, v]) => `  ${k}: ${v};`);
  return `${selector} {\n${lines.join('\n')}\n}`;
}

/**
 * Generate a standalone static CSS stylesheet representing the configured
 * archetype tokens, triage display rules, page overrides, and device rules.
 */
function generateStaticCss(config = {}) {
  const cfg = createDefaultConfig(config);
  const attr = `data-${toKebabAttr(cfg.rootDataAttr || 'layoutProfile')}`;
  const blocks = [
    `/* Generated by AdaptLayout v${VERSION} (${GSTD_VERSION}) */`
  ];

  const defaultLayout = matchBestLayout(390, 844, cfg, '');
  blocks.push(formatVarsBlock(':root', defaultLayout.cssVars));

  for (const prof of PROFILES) {
    const [vw, vh] = CANONICAL_PROFILE_VIEWPORTS[prof];
    const resolved = matchBestLayout(vw, vh, cfg, '');
    const sel = `:root[${attr}="${prof}"]`;
    blocks.push(formatVarsBlock(sel, resolved.cssVars));
    if (resolved.hiddenSelectors.length > 0) {
      const rules = resolved.hiddenSelectors
        .map((s) => `:root[${attr}="${prof}"] ${s} { display: none !important; }`)
        .join('\n');
      blocks.push(rules);
    }
  }

  if (cfg.overrides.pages) {
    for (const pageId of Object.keys(cfg.overrides.pages)) {
      for (const prof of PROFILES) {
        const [vw, vh] = CANONICAL_PROFILE_VIEWPORTS[prof];
        const base = matchBestLayout(vw, vh, cfg, '');
        const paged = matchBestLayout(vw, vh, cfg, pageId);
        const diffVars = {};
        for (const [k, v] of Object.entries(paged.cssVars)) {
          if (base.cssVars[k] !== v) diffVars[k] = v;
        }
        const pageSel = `:root[${attr}="${prof}"][data-adapt-page="${pageId}"]`;
        if (Object.keys(diffVars).length > 0) {
          blocks.push(formatVarsBlock(pageSel, diffVars));
        }
        const baseHidden = new Set(base.hiddenSelectors);
        const extraHidden = paged.hiddenSelectors.filter((s) => !baseHidden.has(s));
        if (extraHidden.length > 0) {
          blocks.push(extraHidden.map((s) => `${pageSel} ${s} { display: none !important; }`).join('\n'));
        }
      }
    }
  }

  if (cfg.overrides.devices) {
    for (const dk of Object.keys(cfg.overrides.devices)) {
      const parsed = parseDeviceKey(dk);
      if (!parsed) continue;
      const resolved = matchBestLayout(parsed.dw, parsed.dh, cfg, '');
      const minW = Math.max(200, parsed.dw - 12);
      const maxW = parsed.dw + 12;
      const minH = Math.max(200, parsed.dh - 12);
      const maxH = parsed.dh + 12;
      const inner = [formatVarsBlock('  :root', resolved.cssVars).replace(/\n/g, '\n  ')];
      if (resolved.hiddenSelectors.length > 0) {
        for (const s of resolved.hiddenSelectors) {
          inner.push(`  ${s} { display: none !important; }`);
        }
      }
      blocks.push(
        `@media (min-width: ${minW}px) and (max-width: ${maxW}px) and (min-height: ${minH}px) and (max-height: ${maxH}px) {\n${inner.join('\n')}\n}`
      );
    }
  }

  return `${blocks.join('\n\n')}\n`;
}

const TEXT_ISSUE_CODES = new Set(['TEXT_TOO_SMALL', 'PRIMARY_TEXT_TOO_SMALL']);
const BTN_ISSUE_CODES = new Set(['BTN_TOO_SMALL', 'CTA_TOO_SMALL']);
const VISUAL_ISSUE_CODES = new Set([
  'VISUAL_TOO_SMALL',
  'AVATAR_TOO_SMALL',
  'MELD_TOO_SMALL',
  'DISCARD_TOO_SMALL',
  'TREASURE_TOO_SMALL',
  'TILE_TOO_SMALL'
]);
const SPACE_ISSUE_CODES = new Set([
  'OVERFLOW_X',
  'OVERFLOW_Y',
  'ELEMENT_CLIPPED',
  'ELEMENT_OVERLAP',
  'MAIN_AREA_TOO_SMALL'
]);

function clampA(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function getScopeLayer(config, scope) {
  const ov = config?.overrides || {};
  if (scope.type === 'global') return ov.global || {};
  if (scope.type === 'archetype') return ov.archetypes?.[scope.profile] || {};
  if (scope.type === 'page') return ov.pages?.[scope.pageId] || {};
  if (scope.type === 'page-archetype') return ov.pages?.[scope.pageId]?.archetypes?.[scope.profile] || {};
  if (scope.type === 'device') return ov.devices?.[scope.deviceKey] || {};
  return {};
}

function pickWorstRatioIssue(issues, codeSet, floorActual) {
  let worst = null;
  let worstRatio = 0;
  for (const issue of issues) {
    if (!issue || !codeSet.has(issue.code)) continue;
    const actual = Number(issue.actual);
    const expected = Number(issue.expected);
    const ratio = (Number.isFinite(actual) && Number.isFinite(expected) && expected > 0)
      ? expected / Math.max(floorActual, actual)
      : 1.08;
    if (!worst || ratio > worstRatio) {
      worst = issue;
      worstRatio = ratio;
    }
  }
  return worst ? { issue: worst, ratio: worstRatio } : null;
}

/**
 * Compute one deterministic closed-loop Auto-Fit step from a DOM audit report.
 * Strictly honors G-STD floors: never shrinks readability below floor.
 */
function computeAutoFitPatch(audit, config = {}, options = {}) {
  const cfg = config && typeof config === 'object' ? config : {};
  const vw = Math.max(280, Math.round(Number(audit?.vw) || 390));
  const vh = Math.max(300, Math.round(Number(audit?.vh) || 844));
  const pageId = typeof audit?.pageId === 'string' ? audit.pageId.trim() : '';
  const profile = audit?.profile || detectArchetype(vw, vh);

  const requestedScope = options?.scopeType || (pageId ? 'page-archetype' : 'archetype');
  let scope;
  if (requestedScope === 'global') {
    scope = { type: 'global' };
  } else if (requestedScope === 'device') {
    scope = { type: 'device', deviceKey: deviceKey(vw, vh) };
  } else if (requestedScope === 'page-archetype' && pageId) {
    scope = { type: 'page-archetype', pageId, profile };
  } else {
    scope = { type: 'archetype', profile };
  }

  const issues = Array.isArray(audit?.issues) ? audit.issues : [];
  if (issues.length === 0) {
    return {
      changed: false,
      scope,
      nextConfig: cfg,
      actionsTaken: []
    };
  }

  const current = matchBestLayout(vw, vh, cfg, pageId);
  const localLayer = getScopeLayer(cfg, scope);
  const localMacros = { ...DEFAULT_MACROS, ...(localLayer.macros || {}) };
  const eff = current.effectiveMacros;

  const macroPatch = {};
  const addHide = [];
  const actionsTaken = [];

  // 1. Text readability bump (cap 1.45)
  const textBad = pickWorstRatioIssue(issues, TEXT_ISSUE_CODES, 8);
  if (textBad && eff.textScale < 1.45 - 1e-4) {
    const delta = clampA(textBad.ratio - 1, 0.05, 0.18);
    const targetEff = Number(Math.min(1.45, eff.textScale + delta).toFixed(3));
    const otherFactor = eff.textScale / Math.max(0.1, localMacros.textScale);
    const nextLocal = Number(clampA(targetEff / Math.max(0.1, otherFactor), 0.7, 1.45).toFixed(3));
    if (nextLocal > localMacros.textScale + 1e-4) {
      macroPatch.textScale = nextLocal;
      actionsTaken.push({
        type: 'macro',
        key: 'textScale',
        from: eff.textScale,
        to: targetEff,
        reason: textBad.issue.code
      });
    }
  }

  // 2. Button / CTA tap-target bump (cap 1.40)
  const btnBad = pickWorstRatioIssue(issues, BTN_ISSUE_CODES, 16);
  if (btnBad && eff.btnScale < 1.40 - 1e-4) {
    const delta = clampA(btnBad.ratio - 1, 0.06, 0.20);
    const targetEff = Number(Math.min(1.40, eff.btnScale + delta).toFixed(3));
    const otherFactor = eff.btnScale / Math.max(0.1, localMacros.btnScale);
    const nextLocal = Number(clampA(targetEff / Math.max(0.1, otherFactor), 0.7, 1.40).toFixed(3));
    if (nextLocal > localMacros.btnScale + 1e-4) {
      macroPatch.btnScale = nextLocal;
      actionsTaken.push({
        type: 'macro',
        key: 'btnScale',
        from: eff.btnScale,
        to: targetEff,
        reason: btnBad.issue.code
      });
    }
  }

  // 3. Visual element bump (avatar/meld/discard/treasure/tile, cap 1.40)
  const visualBad = pickWorstRatioIssue(issues, VISUAL_ISSUE_CODES, 16);
  if (visualBad && eff.visualScale < 1.40 - 1e-4) {
    const delta = clampA(visualBad.ratio - 1, 0.05, 0.18);
    const targetEff = Number(Math.min(1.40, eff.visualScale + delta).toFixed(3));
    const otherFactor = eff.visualScale / Math.max(0.1, localMacros.visualScale);
    const nextLocal = Number(clampA(targetEff / Math.max(0.1, otherFactor), 0.7, 1.40).toFixed(3));
    if (nextLocal > localMacros.visualScale + 1e-4) {
      macroPatch.visualScale = nextLocal;
      actionsTaken.push({
        type: 'macro',
        key: 'visualScale',
        from: eff.visualScale,
        to: targetEff,
        reason: visualBad.issue.code
      });
    }
  }

  // 4. Space relief: content triage FIRST, density & mainAreaBoost SECOND, excess visualScale trim THIRD
  const spaceIssue = issues.find((it) => it && SPACE_ISSUE_CODES.has(it.code));
  if (spaceIssue) {
    // Step 4a: Content Triage — hide lowest priority unhidden item (1 -> 2 -> 3)
    const catalog = Array.isArray(cfg.triageCatalog) ? cfg.triageCatalog : [];
    const alreadyHiddenIds = new Set(current.hiddenIds);
    const alreadyHiddenSels = new Set(current.hiddenSelectors);
    const candidates = catalog
      .map((item, idx) => ({ item, idx, priority: Number(item?.priority) || 2 }))
      .filter(({ item }) => {
        if (!item || typeof item.id !== 'string' || !item.id.trim()) return false;
        if (alreadyHiddenIds.has(item.id.trim())) return false;
        if (item.selector && alreadyHiddenSels.has(String(item.selector).trim())) return false;
        return true;
      })
      .sort((a, b) => (a.priority - b.priority) || (a.idx - b.idx));

    if (candidates.length > 0) {
      const chosen = candidates[0].item;
      addHide.push(chosen.id.trim());
      actionsTaken.push({
        type: 'triage-hide',
        id: chosen.id.trim(),
        label: chosen.label || chosen.id.trim(),
        priority: candidates[0].priority,
        reason: spaceIssue.code
      });
    }

    // Step 4b: Tighten density down by 0.1 (floor 0.65)
    if (eff.density > 0.65 + 1e-4) {
      const targetEff = Number(Math.max(0.65, eff.density - 0.1).toFixed(3));
      const otherFactor = eff.density / Math.max(0.1, localMacros.density);
      const nextLocal = Number(clampA(targetEff / Math.max(0.1, otherFactor), 0.5, 1.8).toFixed(3));
      if (nextLocal < localMacros.density - 1e-4) {
        macroPatch.density = nextLocal;
        actionsTaken.push({
          type: 'macro',
          key: 'density',
          from: eff.density,
          to: targetEff,
          reason: spaceIssue.code
        });
      }
    }

    // Step 4c: Boost mainAreaBoost by +4 (cap 16)
    if (eff.mainAreaBoost < 16 - 1e-4) {
      const targetEff = Number(Math.min(16, eff.mainAreaBoost + 4).toFixed(2));
      const otherOffset = eff.mainAreaBoost - localMacros.mainAreaBoost;
      const nextLocal = Number((targetEff - otherOffset).toFixed(2));
      if (nextLocal > localMacros.mainAreaBoost + 1e-4) {
        macroPatch.mainAreaBoost = nextLocal;
        actionsTaken.push({
          type: 'macro',
          key: 'mainAreaBoost',
          from: eff.mainAreaBoost,
          to: targetEff,
          reason: spaceIssue.code
        });
      }
    }

    // Step 4d: Trim excess visualScale back toward 1.0 (never below 0.95; G-STD floor stays locked)
    if (!visualBad && eff.visualScale > 1.0 + 1e-4) {
      const stepTrim = Math.min(0.08, eff.visualScale - 1.0);
      const targetEff = Number(Math.max(0.95, eff.visualScale - stepTrim).toFixed(3));
      const otherFactor = eff.visualScale / Math.max(0.1, localMacros.visualScale);
      const nextLocal = Number(clampA(targetEff / Math.max(0.1, otherFactor), 0.95, 1.4).toFixed(3));
      if (nextLocal < localMacros.visualScale - 1e-4) {
        macroPatch.visualScale = nextLocal;
        actionsTaken.push({
          type: 'macro',
          key: 'visualScale',
          from: eff.visualScale,
          to: targetEff,
          reason: spaceIssue.code
        });
      }
    }
  }

  if (actionsTaken.length === 0) {
    return {
      changed: false,
      scope,
      nextConfig: cfg,
      actionsTaken: []
    };
  }

  const patch = {};
  if (Object.keys(macroPatch).length > 0) patch.macros = macroPatch;
  if (addHide.length > 0) patch.addHide = addHide;

  const nextConfig = setScopeOverride(cfg, scope, patch);
  const changed = JSON.stringify(nextConfig.overrides || {}) !== JSON.stringify(cfg.overrides || {});

  return {
    changed,
    scope,
    nextConfig,
    actionsTaken: changed ? actionsTaken : []
  };
}

export {
  VERSION,
  GSTD_VERSION,
  PROFILES,
  DEFAULT_DEVICES,
  computeReadability,
  detectArchetype,
  enforceGstdFloor,
  computeAutoTokens,
  DEFAULT_MACROS,
  deviceKey,
  createDefaultConfig,
  findNearestDeviceOverride,
  matchBestLayout,
  pruneSparseOverrides,
  countManualOverrides,
  setScopeOverride,
  generateStaticCss,
  computeAutoFitPatch
};

export default {
  VERSION,
  GSTD_VERSION,
  PROFILES,
  DEFAULT_DEVICES,
  computeReadability,
  detectArchetype,
  enforceGstdFloor,
  computeAutoTokens,
  DEFAULT_MACROS,
  deviceKey,
  createDefaultConfig,
  findNearestDeviceOverride,
  matchBestLayout,
  pruneSparseOverrides,
  countManualOverrides,
  setScopeOverride,
  generateStaticCss,
  computeAutoFitPatch
};
