import { detectArchetype } from './readability.js';
import {
  DEFAULT_MACROS,
  deviceKey,
  matchBestLayout,
  setScopeOverride
} from './matcher.js';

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
export function computeAutoFitPatch(audit, config = {}, options = {}) {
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
