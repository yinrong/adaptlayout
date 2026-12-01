/**
 * AdaptLayout · Global Diagonal Readability Standard (G-STD-1.0)
 *
 * Rotation-invariant visual legibility floor driven by effective viewport
 * diagonal: dv = clamp(hypot(vw, vh), diagMin, diagMax) / 100.
 */

export const VERSION = '1.0.0';
export const GSTD_VERSION = 'G-STD-1.0';

export const PROFILES = [
  'wide-short-outer',
  'mobile-landscape',
  'compact-portrait',
  'standard-portrait',
  'fold-inner-square',
  'desktop-widescreen'
];

export const DEFAULT_DEVICES = [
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
export function computeReadability(vw, vh, stdOptions = {}) {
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
export function detectArchetype(vw, vh) {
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
export function enforceGstdFloor(tokens, g) {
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
export function computeAutoTokens(profile, vw, vh, stdOptions = {}) {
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
