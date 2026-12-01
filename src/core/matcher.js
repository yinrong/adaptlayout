import {
  VERSION,
  GSTD_VERSION,
  PROFILES,
  DEFAULT_DEVICES,
  computeReadability,
  detectArchetype,
  enforceGstdFloor,
  computeAutoTokens
} from './readability.js';

export const DEFAULT_MACROS = Object.freeze({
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

export function deviceKey(vw, vh) {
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
export function pruneSparseOverrides(overrides) {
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
export function countManualOverrides(overrides) {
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
export function createDefaultConfig(partial = {}) {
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
export function findNearestDeviceOverride(vw, vh, devicesMap, maxDist = 0.14) {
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
export function matchBestLayout(vw, vh, config = {}, pageId = '') {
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
export function setScopeOverride(config, scope, patch) {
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
export function generateStaticCss(config = {}) {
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
