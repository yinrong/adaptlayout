import * as coreApi from '../core/index.js';

const TRANSIENT_CLASSES = new Set([
  'active', 'open', 'closed', 'hover', 'focus', 'selected', 'checked', 'disabled',
  'hidden', 'visible', 'show', 'showing', 'entering', 'leaving', 'is-active', 'is-open'
]);

const SKIP_TEXT_TAGS = new Set([
  'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'PATH', 'HEAD', 'META', 'LINK', 'TITLE'
]);

export function createBrowserRuntime(core = coreApi) {
  let currentConfig = core.createDefaultConfig();
  let currentPageId = '';
  let activeState = null;
  let explicitConfigSet = false;
  let listenersAttached = false;
  let rafId = 0;

  let inspectorActive = false;
  let inspectorCallback = null;
  let inspectorOverlay = null;
  let inspectorTip = null;
  let boundInspectMove = null;
  let boundInspectClick = null;
  let boundInspectKey = null;

  function readViewport() {
    if (typeof window === 'undefined') return { vw: 390, vh: 844 };
    const vv = window.visualViewport;
    const docEl = typeof document !== 'undefined' ? document.documentElement : null;
    const vw = Math.round((vv && vv.width) || window.innerWidth || (docEl && docEl.clientWidth) || 390);
    const vh = Math.round((vv && vv.height) || window.innerHeight || (docEl && docEl.clientHeight) || 844);
    return { vw: Math.max(280, vw), vh: Math.max(300, vh) };
  }

  function loadEmbeddedConfig() {
    if (typeof window !== 'undefined' && window.__ADAPTLAYOUT_CONFIG__ && typeof window.__ADAPTLAYOUT_CONFIG__ === 'object') {
      return window.__ADAPTLAYOUT_CONFIG__;
    }
    if (typeof document !== 'undefined') {
      const el = document.getElementById('adaptlayout-config');
      if (el && el.textContent) {
        try {
          const parsed = JSON.parse(el.textContent);
          if (parsed && typeof parsed === 'object') return parsed;
        } catch (_) {
          // ignore malformed inline config JSON
        }
      }
    }
    return null;
  }

  function detectPageId(cfg) {
    if (typeof document !== 'undefined') {
      const rootPage = document.documentElement?.dataset?.adaptPage || document.body?.dataset?.adaptPage;
      if (rootPage) return String(rootPage).trim();
    }
    if (cfg && Array.isArray(cfg.pages) && typeof window !== 'undefined') {
      const path = (window.location && window.location.pathname) || '';
      const hash = (window.location && window.location.hash) || '';
      for (const p of cfg.pages) {
        if (!p || !p.id) continue;
        if (p.matchSelector && typeof document !== 'undefined') {
          try {
            if (document.querySelector(p.matchSelector)) return String(p.id);
          } catch (_) { /* ignore */ }
        }
        if (p.hash && hash && hash.includes(p.hash)) return String(p.id);
        if (p.path && path && path.endsWith(p.path)) return String(p.id);
      }
    }
    return '';
  }

  function sanitizeCssSelector(sel) {
    if (typeof sel !== 'string') return '';
    const trimmed = sel.trim();
    if (!trimmed || trimmed.length > 160) return '';
    if (/[{};@\r\n\0<>]/.test(trimmed)) return '';
    if (/url\s*\(|expression\s*\(|@import|behavior\s*:/i.test(trimmed)) return '';
    return trimmed;
  }

  function isStudioFrame() {
    if (typeof window === 'undefined') return false;
    return window.__ADAPTLAYOUT_STUDIO_FRAME__ === true && Boolean(window.parent && window.parent !== window);
  }

  function getSameOrigin() {
    if (typeof window === 'undefined' || !window.location) return '';
    const origin = window.location.origin;
    return origin && origin !== 'null' ? origin : '';
  }

  function ensureTriageStyle(hiddenSelectors) {
    if (typeof document === 'undefined') return;
    let styleEl = document.getElementById('adaptlayout-triage-style');
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'adaptlayout-triage-style';
      const parent = document.head || document.documentElement;
      if (parent) parent.appendChild(styleEl);
    }
    const safeSelectors = Array.isArray(hiddenSelectors)
      ? hiddenSelectors.map(sanitizeCssSelector).filter(Boolean)
      : [];
    const cssText = safeSelectors.length > 0
      ? safeSelectors.map((sel) => `${sel} { display: none !important; }`).join('\n')
      : '';
    if (styleEl.textContent !== cssText) {
      styleEl.textContent = cssText;
    }
  }

  function apply(customVw, customVh) {
    const vp = (typeof customVw === 'number' && typeof customVh === 'number')
      ? { vw: Math.max(280, Math.round(customVw)), vh: Math.max(300, Math.round(customVh)) }
      : readViewport();
    const resolved = core.matchBestLayout(vp.vw, vp.vh, currentConfig, currentPageId);
    const state = {
      ...resolved,
      vw: vp.vw,
      vh: vp.vh,
      pageId: currentPageId
    };

    if (typeof document !== 'undefined' && document.documentElement) {
      const root = document.documentElement;
      const dataAttr = currentConfig.rootDataAttr || 'layoutProfile';
      if (root.dataset) {
        root.dataset[dataAttr] = resolved.profile;
        root.dataset.adaptlayoutEngine = core.VERSION;
        if (currentPageId) root.dataset.adaptPage = currentPageId;
      }
      if (root.style && typeof root.style.setProperty === 'function') {
        for (const [prop, val] of Object.entries(resolved.cssVars)) {
          root.style.setProperty(prop, String(val));
        }
      }
      ensureTriageStyle(resolved.hiddenSelectors);
    }

    activeState = state;
    return state;
  }

  function getState() {
    return activeState || apply();
  }

  function getConfig() {
    return JSON.parse(JSON.stringify(currentConfig));
  }

  function setConfig(nextConfig) {
    explicitConfigSet = true;
    currentConfig = core.createDefaultConfig(nextConfig || {});
    return apply();
  }

  function setPage(pageId) {
    currentPageId = typeof pageId === 'string' ? pageId.trim() : '';
    return apply();
  }

  function scheduleApply() {
    if (rafId) return;
    if (typeof requestAnimationFrame === 'function') {
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        apply();
      });
    } else {
      rafId = setTimeout(() => {
        rafId = 0;
        apply();
      }, 16);
    }
  }

  function isInspectorNode(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.id === 'adaptlayout-inspector-overlay' || el.id === 'adaptlayout-inspector-tip') return true;
    return Boolean(el.closest && el.closest('[data-adapt-ignore="1"]'));
  }

  function describeSelector(el) {
    if (!el || el.nodeType !== 1) return 'unknown';
    if (el.id) return `#${el.id}`;
    const tag = (el.tagName || 'div').toLowerCase();
    const classes = Array.from(el.classList || [])
      .filter((c) => c && !TRANSIENT_CLASSES.has(c) && !/^js-/.test(c))
      .slice(0, 2);
    const selfPart = classes.length > 0 ? `${tag}.${classes.join('.')}` : tag;
    const parent = el.parentElement;
    if (parent && parent.id) return `#${parent.id} > ${selfPart}`;
    if (classes.length === 0 && parent && parent.tagName && parent.tagName !== 'BODY' && parent.tagName !== 'HTML') {
      const pTag = parent.tagName.toLowerCase();
      const pCls = Array.from(parent.classList || []).find((c) => c && !TRANSIENT_CLASSES.has(c));
      return `${pCls ? `${pTag}.${pCls}` : pTag} > ${selfPart}`;
    }
    return selfPart;
  }

  function findMatchedTriageId(el) {
    if (!el || !Array.isArray(currentConfig.triageCatalog)) return null;
    for (const item of currentConfig.triageCatalog) {
      if (!item || !item.id || !item.selector) continue;
      try {
        if ((el.matches && el.matches(item.selector)) || (el.closest && el.closest(item.selector))) {
          return item.id;
        }
      } catch (_) {
        // ignore invalid selector in catalog
      }
    }
    return null;
  }

  function getVisibleBox(el, vw, vh) {
    if (!el || el.nodeType !== 1 || isInspectorNode(el)) return null;
    if (typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') return null;
    const cs = window.getComputedStyle(el);
    if (!cs || cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0.02) {
      return null;
    }
    if (typeof el.getBoundingClientRect !== 'function') return null;
    const rect = el.getBoundingClientRect();
    if (!rect || rect.width < 1 || rect.height < 1) return null;
    if (rect.bottom <= 0 || rect.right <= 0 || rect.top >= vh || rect.left >= vw) return null;
    return { rect, style: cs };
  }

  function hasDirectText(el) {
    if (!el || !el.childNodes) return false;
    for (let i = 0; i < el.childNodes.length; i += 1) {
      const n = el.childNodes[i];
      if (n && n.nodeType === 3 && n.textContent && n.textContent.trim().length > 0) {
        return true;
      }
    }
    return false;
  }

  function isClippedByAncestor(el, rect) {
    let cur = el.parentElement;
    while (cur && cur.nodeType === 1 && cur.tagName !== 'HTML') {
      const cs = window.getComputedStyle(cur);
      const ovX = cs.overflowX || cs.overflow;
      const ovY = cs.overflowY || cs.overflow;
      const clipsX = ovX === 'hidden' || ovX === 'clip';
      const clipsY = ovY === 'hidden' || ovY === 'clip';
      if (clipsX || clipsY) {
        const pr = cur.getBoundingClientRect();
        if (clipsX && (rect.left < pr.left - 2 || rect.right > pr.right + 2)) return true;
        if (clipsY && (rect.top < pr.top - 2 || rect.bottom > pr.bottom + 2)) return true;
      }
      cur = cur.parentElement;
    }
    return false;
  }

  function auditDom(options = {}) {
    const state = getState();
    const { vw, vh, profile, pageId, gstd } = state;
    const issues = [];
    const metrics = {
      overflowX: 0,
      overflowY: 0,
      minTextPx: null,
      minBtnH: null,
      clippedCount: 0,
      overlapCount: 0,
      mainAreaWidthRatio: null,
      mainAreaHeightRatio: null
    };

    if (typeof document === 'undefined' || !document.documentElement) {
      return { ok: true, issueCount: 0, vw, vh, profile, pageId, gstd, issues, metrics };
    }

    const docEl = document.documentElement;
    const body = document.body;

    // 1. Horizontal & fixed-viewport vertical overflow
    const overflowX = Math.max(0, Math.round((docEl.scrollWidth || 0) - vw));
    metrics.overflowX = overflowX;
    if (overflowX > 2) {
      issues.push({
        code: 'OVERFLOW_X',
        severity: 'error',
        actual: overflowX,
        expected: 0,
        selector: 'html',
        detail: `Horizontal overflow ${overflowX}px`
      });
    }

    let overflowY = 0;
    if (body && typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
      const bodyOvY = window.getComputedStyle(body).overflowY;
      const isFixedApp = bodyOvY === 'hidden' || docEl.hasAttribute('data-adapt-fixed-viewport') || body.hasAttribute('data-adapt-fixed-viewport');
      if (isFixedApp) {
        overflowY = Math.max(0, Math.round((docEl.scrollHeight || 0) - vh));
      } else {
        const fixedShells = document.querySelectorAll('[data-adapt-fixed-viewport], .table-shell, .app-shell');
        for (const shell of fixedShells) {
          const cs = window.getComputedStyle(shell);
          if (cs.overflowY === 'hidden' || cs.overflow === 'hidden') {
            const diff = Math.round((shell.scrollHeight || 0) - (shell.clientHeight || 0));
            if (diff > overflowY) overflowY = diff;
          }
        }
      }
    }
    metrics.overflowY = Math.max(0, overflowY);
    if (metrics.overflowY > 4) {
      issues.push({
        code: 'OVERFLOW_Y',
        severity: 'error',
        actual: metrics.overflowY,
        expected: 0,
        selector: 'body',
        detail: `Fixed-viewport vertical overflow ${metrics.overflowY}px`
      });
    }

    // 2. Visible direct-text legibility
    let minTextSeen = Infinity;
    const textOffenders = [];
    const primaryOffenders = [];
    const allEls = body ? body.querySelectorAll('*') : [];
    for (let i = 0; i < allEls.length; i += 1) {
      const el = allEls[i];
      if (!el || SKIP_TEXT_TAGS.has(el.tagName)) continue;
      if (!hasDirectText(el)) continue;
      const box = getVisibleBox(el, vw, vh);
      if (!box) continue;
      if (box.rect.width <= 2 || box.rect.height <= 2) continue;
      const fs = parseFloat(box.style.fontSize);
      if (!Number.isFinite(fs) || fs <= 0) continue;
      if (fs < minTextSeen) minTextSeen = fs;
      if (fs + 0.25 < gstd.minTextPx) {
        textOffenders.push({
          code: 'TEXT_TOO_SMALL',
          severity: 'error',
          actual: Number(fs.toFixed(1)),
          expected: gstd.minTextPx,
          selector: describeSelector(el),
          detail: `Font ${fs.toFixed(1)}px < G-STD ${gstd.minTextPx}px`
        });
      } else if (
        el.matches &&
        el.matches('h1, h2, h3, button, .btn, [data-adapt-primary-text]') &&
        fs + 0.25 < gstd.minPrimaryTextPx
      ) {
        primaryOffenders.push({
          code: 'PRIMARY_TEXT_TOO_SMALL',
          severity: 'error',
          actual: Number(fs.toFixed(1)),
          expected: gstd.minPrimaryTextPx,
          selector: describeSelector(el),
          detail: `Primary text ${fs.toFixed(1)}px < G-STD ${gstd.minPrimaryTextPx}px`
        });
      }
    }
    if (minTextSeen < Infinity) metrics.minTextPx = Number(minTextSeen.toFixed(1));
    textOffenders.sort((a, b) => a.actual - b.actual);
    for (const item of textOffenders.slice(0, 6)) issues.push(item);
    primaryOffenders.sort((a, b) => a.actual - b.actual);
    for (const item of primaryOffenders.slice(0, 4)) issues.push(item);

    // 3. Visible interactive buttons & CTAs
    let minBtnSeen = Infinity;
    const btnOffenders = [];
    const buttons = document.querySelectorAll('button, [role="button"], .btn, [data-adapt-cta]');
    for (const btn of buttons) {
      const box = getVisibleBox(btn, vw, vh);
      if (!box) continue;
      const bh = box.rect.height;
      if (bh < minBtnSeen) minBtnSeen = bh;
      const isCta = Boolean(btn.matches && btn.matches('[data-adapt-cta], .btn-primary, .cta-btn'));
      if (isCta && bh + 0.5 < gstd.minCtaH) {
        btnOffenders.push({
          code: 'CTA_TOO_SMALL',
          severity: 'error',
          actual: Math.round(bh),
          expected: gstd.minCtaH,
          selector: describeSelector(btn),
          detail: `CTA height ${Math.round(bh)}px < G-STD ${gstd.minCtaH}px`
        });
      } else if (!isCta && bh + 0.5 < gstd.minBtnH) {
        btnOffenders.push({
          code: 'BTN_TOO_SMALL',
          severity: 'error',
          actual: Math.round(bh),
          expected: gstd.minBtnH,
          selector: describeSelector(btn),
          detail: `Button height ${Math.round(bh)}px < G-STD ${gstd.minBtnH}px`
        });
      }
    }
    if (minBtnSeen < Infinity) metrics.minBtnH = Math.round(minBtnSeen);
    btnOffenders.sort((a, b) => a.actual - b.actual);
    for (const item of btnOffenders.slice(0, 6)) issues.push(item);

    // 4. Visual elements (avatars, melds, discards, treasures) + clipping
    const checkVisualGroup = (selector, minW, minH, label, checkClip) => {
      const nodes = document.querySelectorAll(selector);
      let recordedSizeIssue = false;
      for (const node of nodes) {
        const box = getVisibleBox(node, vw, vh);
        if (!box) continue;
        if (!recordedSizeIssue && (box.rect.width + 0.5 < minW || box.rect.height + 0.5 < minH)) {
          recordedSizeIssue = true;
          const actual = Math.round(Math.min(box.rect.width, box.rect.height));
          const expected = Math.min(minW, minH);
          issues.push({
            code: 'VISUAL_TOO_SMALL',
            severity: 'error',
            actual,
            expected,
            selector: describeSelector(node),
            detail: `${label} ${Math.round(box.rect.width)}x${Math.round(box.rect.height)} < ${minW}x${minH}`
          });
        }
        if (checkClip && isClippedByAncestor(node, box.rect)) {
          metrics.clippedCount += 1;
          if (metrics.clippedCount <= 4) {
            issues.push({
              code: 'ELEMENT_CLIPPED',
              severity: 'error',
              actual: metrics.clippedCount,
              expected: 0,
              selector: describeSelector(node),
              detail: `${label} clipped by overflow container`
            });
          }
        }
      }
    };

    checkVisualGroup('.avatar-img-wrap, [data-adapt-avatar]', gstd.minAvatarPx, gstd.minAvatarPx, 'Avatar', false);
    checkVisualGroup('.meld-group .mj-tile', gstd.minMeldW, gstd.minMeldH, 'Meld tile', false);
    checkVisualGroup('.discard-river .mj-tile', gstd.minDiscardW, gstd.minDiscardH, 'Discard tile', true);
    checkVisualGroup('.treasure-pill .mj-tile', gstd.minTreasureW, gstd.minTreasureH, 'Treasure tile', false);
    const clipTargets = document.querySelectorAll('[data-adapt-check-clip]');
    for (const node of clipTargets) {
      const box = getVisibleBox(node, vw, vh);
      if (box && isClippedByAncestor(node, box.rect)) {
        metrics.clippedCount += 1;
        if (metrics.clippedCount <= 6) {
          issues.push({
            code: 'ELEMENT_CLIPPED',
            severity: 'error',
            actual: metrics.clippedCount,
            expected: 0,
            selector: describeSelector(node),
            detail: `Element ${describeSelector(node)} clipped by overflow container`
          });
        }
      }
    }

    // 5. Main area width & height ratio
    const mainEl = document.querySelector('.table-felt-surface, [data-adapt-main]');
    if (mainEl) {
      const box = getVisibleBox(mainEl, vw, vh);
      if (box) {
        const wRatio = Number((box.rect.width / vw).toFixed(3));
        const hRatio = Number((box.rect.height / vh).toFixed(3));
        metrics.mainAreaWidthRatio = wRatio;
        metrics.mainAreaHeightRatio = hRatio;
        if (gstd.minFeltWidthRatio > 0 && wRatio + 0.01 < gstd.minFeltWidthRatio) {
          issues.push({
            code: 'MAIN_AREA_TOO_SMALL',
            severity: 'error',
            actual: wRatio,
            expected: gstd.minFeltWidthRatio,
            selector: describeSelector(mainEl),
            detail: `Main area width ${(wRatio * 100).toFixed(1)}% < ${(gstd.minFeltWidthRatio * 100).toFixed(0)}%`
          });
        }
        if (gstd.minFeltHeightRatio > 0 && hRatio + 0.01 < gstd.minFeltHeightRatio) {
          issues.push({
            code: 'MAIN_AREA_TOO_SMALL',
            severity: 'error',
            actual: hRatio,
            expected: gstd.minFeltHeightRatio,
            selector: describeSelector(mainEl),
            detail: `Main area height ${(hRatio * 100).toFixed(1)}% < ${(gstd.minFeltHeightRatio * 100).toFixed(0)}%`
          });
        }
      }
    }

    // 6. Floating overlay overlap check
    const floaters = document.querySelectorAll('.action-bar, .story-coach-tip, [data-adapt-float]');
    const protectedTargets = document.querySelectorAll('.discard-river, [data-adapt-no-overlap]');
    for (const fl of floaters) {
      const fBox = getVisibleBox(fl, vw, vh);
      if (!fBox) continue;
      for (const tgt of protectedTargets) {
        if (fl === tgt || (fl.contains && fl.contains(tgt)) || (tgt.contains && tgt.contains(fl))) continue;
        const tBox = getVisibleBox(tgt, vw, vh);
        if (!tBox) continue;
        const ix = Math.min(fBox.rect.right, tBox.rect.right) - Math.max(fBox.rect.left, tBox.rect.left);
        const iy = Math.min(fBox.rect.bottom, tBox.rect.bottom) - Math.max(fBox.rect.top, tBox.rect.top);
        if (ix > 4 && iy > 4) {
          metrics.overlapCount += 1;
          if (metrics.overlapCount <= 4) {
            issues.push({
              code: 'ELEMENT_OVERLAP',
              severity: 'error',
              actual: Math.round(ix * iy),
              expected: 0,
              selector: describeSelector(fl),
              detail: `${describeSelector(fl)} overlaps ${describeSelector(tgt)}`
            });
          }
        }
      }
    }

    return {
      ok: issues.length === 0,
      issueCount: issues.length,
      vw,
      vh,
      profile,
      pageId,
      gstd,
      issues,
      metrics
    };
  }

  function runAutoFit(options = {}) {
    const maxSteps = Math.max(1, Math.min(10, Number(options.maxSteps) || 5));
    const scopeType = options.scopeType;
    const steps = [];
    for (let step = 1; step <= maxSteps; step += 1) {
      const audit = auditDom();
      if (audit.ok) break;
      const patchRes = core.computeAutoFitPatch(audit, currentConfig, { scopeType });
      if (!patchRes.changed) break;
      setConfig(patchRes.nextConfig);
      if (typeof document !== 'undefined' && document.documentElement) {
        void document.documentElement.offsetHeight;
      }
      steps.push({
        step,
        scope: patchRes.scope,
        issueCountBefore: audit.issueCount,
        actionsTaken: patchRes.actionsTaken
      });
    }
    const finalAudit = auditDom();
    return {
      ok: finalAudit.ok,
      steps,
      config: getConfig(),
      audit: finalAudit,
      state: getState()
    };
  }

  function ensureInspectorEls() {
    if (typeof document === 'undefined' || !document.body) return;
    if (!inspectorOverlay) {
      inspectorOverlay = document.createElement('div');
      inspectorOverlay.id = 'adaptlayout-inspector-overlay';
      inspectorOverlay.setAttribute('data-adapt-ignore', '1');
      inspectorOverlay.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483646;border:2px solid #38bdf8;background:rgba(56,189,248,0.18);border-radius:4px;display:none;box-sizing:border-box;';
      document.body.appendChild(inspectorOverlay);
    }
    if (!inspectorTip) {
      inspectorTip = document.createElement('div');
      inspectorTip.id = 'adaptlayout-inspector-tip';
      inspectorTip.setAttribute('data-adapt-ignore', '1');
      inspectorTip.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483647;background:#0f172a;color:#f8fafc;font:12px/1.35 system-ui,sans-serif;padding:4px 8px;border-radius:6px;border:1px solid #38bdf8;white-space:nowrap;display:none;box-shadow:0 4px 12px rgba(0,0,0,0.35);';
      document.body.appendChild(inspectorTip);
    }
  }

  function updateInspectorHover(target) {
    if (!inspectorOverlay || !inspectorTip || !target || target.nodeType !== 1 || isInspectorNode(target)) {
      return;
    }
    const r = target.getBoundingClientRect();
    const cs = window.getComputedStyle(target);
    const fs = parseFloat(cs.fontSize) || 0;
    const sel = describeSelector(target);
    const triageId = findMatchedTriageId(target);

    inspectorOverlay.style.display = 'block';
    inspectorOverlay.style.left = `${Math.round(r.left)}px`;
    inspectorOverlay.style.top = `${Math.round(r.top)}px`;
    inspectorOverlay.style.width = `${Math.max(1, Math.round(r.width))}px`;
    inspectorOverlay.style.height = `${Math.max(1, Math.round(r.height))}px`;

    inspectorTip.style.display = 'block';
    inspectorTip.textContent = `${sel} · ${Math.round(r.width)}×${Math.round(r.height)}px · ${fs.toFixed(1)}px${triageId ? ` [${triageId}]` : ''}`;
    const tipTop = r.top > 34 ? r.top - 30 : Math.min((window.innerHeight || 600) - 30, r.bottom + 6);
    const tipLeft = Math.max(6, Math.min((window.innerWidth || 800) - 240, r.left));
    inspectorTip.style.top = `${Math.round(tipTop)}px`;
    inspectorTip.style.left = `${Math.round(tipLeft)}px`;
  }

  function disableInspector() {
    inspectorActive = false;
    inspectorCallback = null;
    if (typeof document !== 'undefined') {
      if (boundInspectMove) document.removeEventListener('mousemove', boundInspectMove, true);
      if (boundInspectClick) document.removeEventListener('click', boundInspectClick, true);
      if (boundInspectKey) document.removeEventListener('keydown', boundInspectKey, true);
    }
    boundInspectMove = null;
    boundInspectClick = null;
    boundInspectKey = null;
    if (inspectorOverlay) inspectorOverlay.style.display = 'none';
    if (inspectorTip) inspectorTip.style.display = 'none';
  }

  function enableInspector(onPick) {
    if (typeof document === 'undefined') return;
    disableInspector();
    inspectorActive = true;
    inspectorCallback = typeof onPick === 'function' ? onPick : null;
    ensureInspectorEls();

    boundInspectMove = (e) => {
      if (!inspectorActive) return;
      updateInspectorHover(e.target);
    };
    boundInspectClick = (e) => {
      if (!inspectorActive) return;
      const target = e.target;
      if (!target || target.nodeType !== 1 || isInspectorNode(target)) return;
      e.preventDefault();
      e.stopPropagation();
      if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
      const r = target.getBoundingClientRect();
      const cs = window.getComputedStyle(target);
      const st = getState();
      const payload = {
        selector: describeSelector(target),
        matchedTriageId: findMatchedTriageId(target),
        tag: (target.tagName || '').toLowerCase(),
        tagName: (target.tagName || '').toLowerCase(),
        width: Math.round(r.width),
        height: Math.round(r.height),
        rect: {
          x: Math.round(r.left),
          y: Math.round(r.top),
          width: Math.round(r.width),
          height: Math.round(r.height)
        },
        fontSize: Number((parseFloat(cs.fontSize) || 0).toFixed(1)),
        gstdMinFont: st && st.gstd ? st.gstd.minTextPx : 12.5,
        gstdMinBtnH: st && st.gstd ? st.gstd.minBtnH : 44,
        text: (target.textContent || '').trim().slice(0, 60),
        textPreview: (target.textContent || '').trim().slice(0, 60)
      };
      if (inspectorCallback) {
        try { inspectorCallback(payload); } catch (_) { /* ignore */ }
      }
      if (isStudioFrame()) {
        postTo(window.parent, { type: 'ADAPTLAYOUT_ELEMENT_PICKED', element: payload, ...payload });
      }
    };
    boundInspectKey = (e) => {
      if (e.key === 'Escape') {
        disableInspector();
        if (isStudioFrame()) {
          postTo(window.parent, { type: 'ADAPTLAYOUT_INSPECT_STATE', enabled: false });
        }
      }
    };

    document.addEventListener('mousemove', boundInspectMove, true);
    document.addEventListener('click', boundInspectClick, true);
    document.addEventListener('keydown', boundInspectKey, true);
  }

  function postTo(target, msg) {
    try {
      const origin = getSameOrigin();
      if (!origin || !isStudioFrame()) return;
      if (target && typeof target.postMessage === 'function') {
        target.postMessage(msg, origin);
      }
    } catch (_) {
      // ignore cross-origin postMessage errors
    }
  }

  function onStudioMessage(event) {
    if (!isStudioFrame()) return;
    const expectedOrigin = getSameOrigin();
    if (!expectedOrigin || event.origin !== expectedOrigin) return;
    if (event.source !== window.parent) return;
    const msg = event && event.data;
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;
    if (!msg.type.startsWith('ADAPTLAYOUT_')) return;
    const replyTarget = window.parent;

    if (msg.type === 'ADAPTLAYOUT_APPLY_CONFIG') {
      if (msg.config) {
        explicitConfigSet = true;
        currentConfig = core.createDefaultConfig(msg.config);
      }
      if (typeof msg.pageId === 'string') {
        currentPageId = msg.pageId.trim();
      }
      const state = apply(msg.vw, msg.vh);
      const audit = msg.withAudit === false ? null : auditDom();
      postTo(replyTarget, {
        type: 'ADAPTLAYOUT_AUDIT_RESULT',
        deviceId: msg.deviceId,
        requestId: msg.requestId,
        state,
        audit,
        config: getConfig()
      });
      return;
    }

    if (msg.type === 'ADAPTLAYOUT_REQUEST_AUDIT') {
      if (typeof msg.pageId === 'string') {
        currentPageId = msg.pageId.trim();
      }
      const audit = auditDom(msg.options);
      postTo(replyTarget, {
        type: 'ADAPTLAYOUT_AUDIT_RESULT',
        deviceId: msg.deviceId,
        requestId: msg.requestId,
        audit,
        state: getState()
      });
      return;
    }

    if (msg.type === 'ADAPTLAYOUT_AUTO_FIT') {
      if (msg.config) {
        explicitConfigSet = true;
        currentConfig = core.createDefaultConfig(msg.config);
      }
      if (typeof msg.pageId === 'string') {
        currentPageId = msg.pageId.trim();
      }
      const res = runAutoFit({ maxSteps: msg.maxSteps ?? 5, scopeType: msg.scopeType || msg.scope });
      const flatActions = [];
      for (const s of res.steps || []) {
        if (Array.isArray(s.actionsTaken)) flatActions.push(...s.actionsTaken);
      }
      postTo(replyTarget, {
        type: 'ADAPTLAYOUT_AUTOFIT_RESULT',
        deviceId: msg.deviceId,
        requestId: msg.requestId,
        ok: res.ok,
        steps: res.steps,
        actionsTaken: flatActions,
        config: res.config,
        audit: res.audit,
        state: res.state
      });
      return;
    }

    if (msg.type === 'ADAPTLAYOUT_INSPECT_MODE') {
      if (msg.enabled) enableInspector();
      else disableInspector();
      postTo(replyTarget, {
        type: 'ADAPTLAYOUT_INSPECT_STATE',
        requestId: msg.requestId,
        enabled: inspectorActive
      });
    }
  }

  function emitReady() {
    if (isStudioFrame()) {
      postTo(window.parent, {
        type: 'ADAPTLAYOUT_READY',
        version: core.VERSION,
        state: getState(),
        config: getConfig()
      });
    }
  }

  function attachListeners() {
    if (listenersAttached || typeof window === 'undefined') return;
    listenersAttached = true;
    window.addEventListener('resize', scheduleApply, { passive: true });
    window.addEventListener('orientationchange', scheduleApply, { passive: true });
    if (window.visualViewport && typeof window.visualViewport.addEventListener === 'function') {
      window.visualViewport.addEventListener('resize', scheduleApply, { passive: true });
    }
    if (isStudioFrame()) {
      window.addEventListener('message', onStudioMessage);
    }
    if (typeof document !== 'undefined' && document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => {
        if (!explicitConfigSet) {
          const lateCfg = loadEmbeddedConfig();
          if (lateCfg) currentConfig = core.createDefaultConfig(lateCfg);
        }
        if (!currentPageId) {
          currentPageId = detectPageId(currentConfig);
        }
        apply();
        emitReady();
      }, { once: true });
    }
  }

  function init(configOrOptions) {
    let rawCfg = null;
    let optPageId = '';
    if (configOrOptions && typeof configOrOptions === 'object') {
      if ('config' in configOrOptions || 'pageId' in configOrOptions) {
        rawCfg = configOrOptions.config || null;
        if (typeof configOrOptions.pageId === 'string') optPageId = configOrOptions.pageId.trim();
      } else {
        rawCfg = configOrOptions;
      }
    }
    if (rawCfg) {
      explicitConfigSet = true;
      currentConfig = core.createDefaultConfig(rawCfg);
    } else if (!explicitConfigSet) {
      const embedded = loadEmbeddedConfig();
      if (embedded) currentConfig = core.createDefaultConfig(embedded);
    }
    currentPageId = optPageId || currentPageId || detectPageId(currentConfig);
    attachListeners();
    const state = apply();
    emitReady();
    return state;
  }

  function destroy() {
    disableInspector();
    if (listenersAttached && typeof window !== 'undefined') {
      window.removeEventListener('resize', scheduleApply);
      window.removeEventListener('orientationchange', scheduleApply);
      if (window.visualViewport && typeof window.visualViewport.removeEventListener === 'function') {
        window.visualViewport.removeEventListener('resize', scheduleApply);
      }
      window.removeEventListener('message', onStudioMessage);
      listenersAttached = false;
    }
  }

  return {
    ...core,
    init,
    apply,
    setConfig,
    getConfig,
    setPage,
    getState,
    auditDom,
    runAutoFit,
    enableInspector,
    disableInspector,
    destroy
  };
}
