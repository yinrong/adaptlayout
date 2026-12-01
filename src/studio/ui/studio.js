(function () {
  'use strict';

  var DEFAULT_MACROS = {
    textScale: 1,
    btnScale: 1,
    visualScale: 1,
    density: 1,
    mainAreaBoost: 0,
  };

  var state = {
    config: null,
    configPath: '',
    targetUrl: '',
    activePageId: 'home',
    customPath: '',
    groupFilter: 'all',
    zoom: 0.52,
    scope: 'archetype',
    selectedDeviceId: '',
    inspectMode: false,
    inspected: null,
    audits: {},
    expandedIssues: {},
    rotated: {},
    undoStack: [],
    redoStack: [],
    toastTimer: 0,
  };

  function $(sel, root) {
    return (root || document).querySelector(sel);
  }
  function $$(sel, root) {
    return Array.from((root || document).querySelectorAll(sel));
  }
  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }
  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function detectArchetype(vw, vh) {
    var ratio = vw / Math.max(1, vh);
    if (vw > vh && vh <= 500) return 'mobile-landscape';
    if (vw <= 540 && vh <= 620 && ratio >= 0.6) return 'wide-short-outer';
    if (vw <= 540 && (vw <= 385 || vh <= 720)) return 'compact-portrait';
    if (vw <= 540) return 'standard-portrait';
    if (vh > 500 && (vw <= 960 || ratio <= 1.15)) return 'fold-inner-square';
    return 'desktop-widescreen';
  }

  function getDeviceSize(dev) {
    if (state.rotated[dev.id]) {
      return { width: dev.height, height: dev.width };
    }
    return { width: dev.width, height: dev.height };
  }

  function deviceKey(w, h) {
    return Math.round(w) + 'x' + Math.round(h);
  }

  function showToast(msg, isError) {
    var el = $('[data-studio="toast"]');
    if (!el) return;
    el.textContent = msg;
    el.classList.toggle('is-error', Boolean(isError));
    el.hidden = false;
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () {
      el.hidden = true;
    }, 2800);
  }

  function ensureOverridesShape(ov) {
    var base = ov && typeof ov === 'object' ? ov : {};
    return {
      global: base.global && typeof base.global === 'object' ? base.global : {},
      archetypes: base.archetypes && typeof base.archetypes === 'object' ? base.archetypes : {},
      pages: base.pages && typeof base.pages === 'object' ? base.pages : {},
      devices: base.devices && typeof base.devices === 'object' ? base.devices : {},
    };
  }

  function pruneLayer(layer) {
    if (!layer || typeof layer !== 'object') return null;
    var out = {};
    if (layer.macros && typeof layer.macros === 'object') {
      var m = {};
      Object.keys(DEFAULT_MACROS).forEach(function (k) {
        var v = Number(layer.macros[k]);
        if (Number.isFinite(v) && Math.abs(v - DEFAULT_MACROS[k]) > 1e-4) {
          m[k] = Number(v.toFixed(3));
        }
      });
      if (Object.keys(m).length) out.macros = m;
    }
    if (layer.tokens && typeof layer.tokens === 'object') {
      var t = {};
      Object.keys(layer.tokens).forEach(function (k) {
        if (layer.tokens[k] !== undefined && layer.tokens[k] !== null && layer.tokens[k] !== '') {
          t[k] = layer.tokens[k];
        }
      });
      if (Object.keys(t).length) out.tokens = t;
    }
    if (Array.isArray(layer.hide)) {
      var hide = Array.from(new Set(layer.hide.filter(Boolean)));
      if (hide.length) out.hide = hide;
    }
    if (Array.isArray(layer.show)) {
      var show = Array.from(new Set(layer.show.filter(Boolean)));
      if (show.length) out.show = show;
    }
    return Object.keys(out).length ? out : null;
  }

  function pruneOverrides(ov) {
    var s = ensureOverridesShape(ov);
    var out = { global: {}, archetypes: {}, pages: {}, devices: {} };
    var g = pruneLayer(s.global);
    if (g) out.global = g;
    Object.keys(s.archetypes).forEach(function (k) {
      var p = pruneLayer(s.archetypes[k]);
      if (p) out.archetypes[k] = p;
    });
    Object.keys(s.devices).forEach(function (k) {
      var p = pruneLayer(s.devices[k]);
      if (p) out.devices[k] = p;
    });
    Object.keys(s.pages).forEach(function (pid) {
      var raw = s.pages[pid];
      if (!raw || typeof raw !== 'object') return;
      var pLayer = pruneLayer(raw) || {};
      var archs = {};
      if (raw.archetypes && typeof raw.archetypes === 'object') {
        Object.keys(raw.archetypes).forEach(function (ak) {
          var ap = pruneLayer(raw.archetypes[ak]);
          if (ap) archs[ak] = ap;
        });
      }
      if (Object.keys(archs).length) pLayer.archetypes = archs;
      if (Object.keys(pLayer).length) out.pages[pid] = pLayer;
    });
    return out;
  }

  function countLayerOverrides(layer) {
    if (!layer || typeof layer !== 'object') return 0;
    var n = 0;
    if (layer.macros) n += Object.keys(layer.macros).length;
    if (layer.tokens) n += Object.keys(layer.tokens).length;
    if (Array.isArray(layer.hide)) n += layer.hide.length;
    if (Array.isArray(layer.show)) n += layer.show.length;
    return n;
  }

  function countOverrides(ov) {
    var p = pruneOverrides(ov);
    var n = countLayerOverrides(p.global);
    Object.keys(p.archetypes).forEach(function (k) { n += countLayerOverrides(p.archetypes[k]); });
    Object.keys(p.devices).forEach(function (k) { n += countLayerOverrides(p.devices[k]); });
    Object.keys(p.pages).forEach(function (pid) {
      n += countLayerOverrides(p.pages[pid]);
      var archs = p.pages[pid].archetypes || {};
      Object.keys(archs).forEach(function (ak) { n += countLayerOverrides(archs[ak]); });
    });
    return n;
  }

  function getSelectedDevice() {
    var devs = (state.config && state.config.devices) || [];
    for (var i = 0; i < devs.length; i++) {
      if (devs[i].id === state.selectedDeviceId) return devs[i];
    }
    return devs[0] || null;
  }

  function getSelectedContext() {
    var dev = getSelectedDevice();
    var size = dev ? getDeviceSize(dev) : { width: 390, height: 844 };
    var arch = detectArchetype(size.width, size.height);
    var dKey = deviceKey(size.width, size.height);
    return {
      device: dev,
      width: size.width,
      height: size.height,
      archetype: arch,
      deviceKey: dKey,
      pageId: state.activePageId || 'home',
    };
  }

  function getScopeLayer(ov, scope, ctx, create) {
    var s = ensureOverridesShape(ov);
    if (scope === 'global') return s.global;
    if (scope === 'archetype') {
      if (!s.archetypes[ctx.archetype] && create) s.archetypes[ctx.archetype] = {};
      return s.archetypes[ctx.archetype] || {};
    }
    if (scope === 'page-archetype') {
      if (!s.pages[ctx.pageId] && create) s.pages[ctx.pageId] = {};
      var pg = s.pages[ctx.pageId];
      if (!pg) return {};
      if (!pg.archetypes && create) pg.archetypes = {};
      if (pg.archetypes && !pg.archetypes[ctx.archetype] && create) pg.archetypes[ctx.archetype] = {};
      return (pg.archetypes && pg.archetypes[ctx.archetype]) || {};
    }
    if (scope === 'device') {
      if (!s.devices[ctx.deviceKey] && create) s.devices[ctx.deviceKey] = {};
      return s.devices[ctx.deviceKey] || {};
    }
    return {};
  }

  function pushUndo() {
    if (!state.config) return;
    state.undoStack.push(clone(state.config.overrides));
    if (state.undoStack.length > 50) state.undoStack.shift();
    state.redoStack = [];
    updateHistoryButtons();
  }

  function updateHistoryButtons() {
    var u = $('[data-studio="btn-undo"]');
    var r = $('[data-studio="btn-redo"]');
    if (u) u.disabled = state.undoStack.length === 0;
    if (r) r.disabled = state.redoStack.length === 0;
  }

  function buildFrameUrl(pagePath) {
    var raw = pagePath || '/';
    try {
      var u = new URL(raw, window.location.origin);
      u.searchParams.set('__adaptlayout_frame', '1');
      return u.pathname + u.search + u.hash;
    } catch (_) {
      var sep = raw.indexOf('?') >= 0 ? '&' : '?';
      return raw + sep + '__adaptlayout_frame=1';
    }
  }

  function getActivePagePath() {
    if (state.customPath) return state.customPath;
    var pages = (state.config && state.config.pages) || [];
    for (var i = 0; i < pages.length; i++) {
      if (pages[i].id === state.activePageId) return pages[i].path || '/';
    }
    return (pages[0] && pages[0].path) || '/';
  }

  function isDeviceInScope(dev) {
    var ctx = getSelectedContext();
    var size = getDeviceSize(dev);
    var arch = detectArchetype(size.width, size.height);
    if (state.scope === 'global') return true;
    if (state.scope === 'archetype' || state.scope === 'page-archetype') {
      return arch === ctx.archetype;
    }
    return dev.id === (ctx.device && ctx.device.id);
  }

  function broadcastConfigToFrames(onlyDeviceId) {
    if (!state.config) return;
    var frames = $$('iframe[data-device-frame]');
    frames.forEach(function (iframe) {
      var did = iframe.getAttribute('data-device-frame');
      if (onlyDeviceId && did !== onlyDeviceId) return;
      try {
        if (iframe.contentWindow) {
          iframe.contentWindow.postMessage({
            type: 'ADAPTLAYOUT_APPLY_CONFIG',
            deviceId: did,
            pageId: state.activePageId,
            config: state.config,
          }, window.location.origin);
        }
      } catch (_) {}
    });
  }

  function broadcastInspectMode() {
    var frames = $$('iframe[data-device-frame]');
    frames.forEach(function (iframe) {
      var did = iframe.getAttribute('data-device-frame');
      try {
        if (iframe.contentWindow) {
          iframe.contentWindow.postMessage({
            type: 'ADAPTLAYOUT_INSPECT_MODE',
            deviceId: did,
            enabled: state.inspectMode,
          }, window.location.origin);
        }
      } catch (_) {}
    });
    var btn = $('[data-studio="btn-inspect"]');
    if (btn) {
      btn.classList.toggle('is-active', state.inspectMode);
      btn.setAttribute('aria-pressed', String(state.inspectMode));
    }
    var st = $('[data-studio="inspect-state"]');
    if (st) st.textContent = state.inspectMode ? '已开启 · 点击画面控件' : '未开启';
  }

  function requestAuditAll() {
    $$('iframe[data-device-frame]').forEach(function (iframe) {
      var did = iframe.getAttribute('data-device-frame');
      try {
        if (iframe.contentWindow) {
          iframe.contentWindow.postMessage({
            type: 'ADAPTLAYOUT_REQUEST_AUDIT',
            deviceId: did,
            pageId: state.activePageId,
          }, window.location.origin);
        }
      } catch (_) {}
    });
  }

  function renderPageTabs() {
    var wrap = $('[data-studio="page-tabs"]');
    if (!wrap || !state.config) return;
    var pages = state.config.pages || [];
    wrap.innerHTML = pages.map(function (p) {
      var active = !state.customPath && p.id === state.activePageId;
      return '<button type="button" class="page-tab' + (active ? ' is-active' : '') +
        '" data-page-id="' + escapeHtml(p.id) + '">' + escapeHtml(p.label || p.name || p.id) + '</button>';
    }).join('');
    $$('.page-tab', wrap).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var pid = btn.getAttribute('data-page-id');
        state.activePageId = pid;
        state.customPath = '';
        var pi = $('[data-studio="custom-path"]');
        if (pi) pi.value = getActivePagePath();
        state.audits = {};
        renderPageTabs();
        renderDeviceWall();
        renderEditorPanel();
      });
    });
    var pathInput = $('[data-studio="custom-path"]');
    if (pathInput && !pathInput.value) pathInput.value = getActivePagePath();
  }

  function renderSummary() {
    var devs = (state.config && state.config.devices) || [];
    var pass = 0;
    var fail = 0;
    devs.forEach(function (d) {
      var a = state.audits[d.id];
      if (!a) return;
      if (a.ok) pass += 1;
      else fail += 1;
    });
    var elPass = $('[data-studio="summary-pass"]');
    var elFail = $('[data-studio="summary-fail"]');
    if (elPass) elPass.textContent = 'PASS ' + pass;
    if (elFail) elFail.textContent = '待修 ' + fail;
  }

  function updateCardStatus(devId) {
    var card = $('[data-device-card="' + devId + '"]');
    if (!card) return;
    var pill = $('[data-device-status]', card);
    var issuesBox = $('.device-issues', card);
    var audit = state.audits[devId];
    if (!pill) return;
    if (!audit) {
      pill.textContent = '检测中...';
      pill.className = 'status-pill';
      if (issuesBox) issuesBox.hidden = true;
      return;
    }
    if (audit.ok) {
      pill.textContent = '✓ PASS';
      pill.className = 'status-pill is-pass';
      if (issuesBox) issuesBox.hidden = true;
    } else {
      var count = audit.issueCount || (audit.issues ? audit.issues.length : 1);
      pill.textContent = '✕ ' + count + ' 项问题';
      pill.className = 'status-pill is-fail';
      if (issuesBox) {
        var items = (audit.issues || []).slice(0, 12).map(function (it) {
          return '<li><code>' + escapeHtml(it.code || 'ISSUE') + '</code> ' + escapeHtml(it.detail || '') + '</li>';
        }).join('');
        issuesBox.innerHTML = '<ul>' + items + '</ul>';
        issuesBox.hidden = !state.expandedIssues[devId];
      }
    }
    renderSummary();
  }

  function renderDeviceWall() {
    var wall = $('[data-studio="device-wall"]');
    if (!wall || !state.config) return;
    var devs = state.config.devices || [];
    var filtered = devs.filter(function (d) {
      if (state.groupFilter === 'all') return true;
      if (state.groupFilter === 'failing') {
        var a = state.audits[d.id];
        return a && !a.ok;
      }
      return d.group === state.groupFilter;
    });
    if (!filtered.length) {
      wall.innerHTML = '<div class="device-wall-empty">当前筛选下没有匹配的设备卡片</div>';
      return;
    }
    var frameSrc = buildFrameUrl(getActivePagePath());
    wall.innerHTML = '';
    filtered.forEach(function (dev) {
      var sz = getDeviceSize(dev);
      var arch = detectArchetype(sz.width, sz.height);
      var scaledW = Math.round(sz.width * state.zoom);
      var scaledH = Math.round(sz.height * state.zoom);
      var card = document.createElement('section');
      card.className = 'device-card' +
        (dev.id === state.selectedDeviceId ? ' is-selected' : '') +
        (isDeviceInScope(dev) ? ' is-in-scope' : '');
      card.setAttribute('data-device-card', dev.id);

      card.innerHTML =
        '<div class="device-card-head">' +
          '<button type="button" class="device-title-btn" data-device-select="' + escapeHtml(dev.id) + '">' +
            '<span class="device-name-row">' +
              '<span class="device-name">' + escapeHtml(dev.name || dev.id) + '</span>' +
              '<span class="device-dim">' + sz.width + '×' + sz.height + '</span>' +
            '</span>' +
            '<span class="device-arch-pill" data-device-archetype="' + escapeHtml(arch) + '">' + escapeHtml(arch) + '</span>' +
          '</button>' +
          '<div class="device-actions">' +
            '<button type="button" class="status-pill" data-device-status="pending">检测中...</button>' +
            '<button type="button" class="card-icon-btn" data-device-autofit="' + escapeHtml(dev.id) + '" title="自动调整此机型">✨</button>' +
            '<button type="button" class="card-icon-btn" data-device-rotate="' + escapeHtml(dev.id) + '" title="旋转 90°">⟳</button>' +
          '</div>' +
        '</div>' +
        '<div class="device-issues" hidden></div>' +
        '<div class="device-bezel">' +
          '<div class="device-viewport" style="width:' + scaledW + 'px;height:' + scaledH + 'px;">' +
            '<iframe class="device-frame" data-device-frame="' + escapeHtml(dev.id) + '" ' +
              'src="' + escapeHtml(frameSrc) + '" ' +
              'style="width:' + sz.width + 'px;height:' + sz.height + 'px;transform:scale(' + state.zoom + ');" ' +
              'title="' + escapeHtml(dev.name || dev.id) + '"></iframe>' +
          '</div>' +
        '</div>';

      var selectBtn = $('[data-device-select]', card);
      if (selectBtn) {
        selectBtn.addEventListener('click', function () {
          state.selectedDeviceId = dev.id;
          syncCardHighlights();
          renderEditorPanel();
        });
      }
      var statusBtn = $('[data-device-status]', card);
      if (statusBtn) {
        statusBtn.addEventListener('click', function () {
          state.expandedIssues[dev.id] = !state.expandedIssues[dev.id];
          updateCardStatus(dev.id);
        });
      }
      var rotBtn = $('[data-device-rotate]', card);
      if (rotBtn) {
        rotBtn.addEventListener('click', function () {
          state.rotated[dev.id] = !state.rotated[dev.id];
          delete state.audits[dev.id];
          renderDeviceWall();
          renderEditorPanel();
        });
      }
      var fitBtn = $('[data-device-autofit]', card);
      if (fitBtn) {
        fitBtn.addEventListener('click', function () {
          state.selectedDeviceId = dev.id;
          syncCardHighlights();
          renderEditorPanel();
          triggerAutoFit([dev.id]);
        });
      }
      var iframe = $('iframe', card);
      iframe.addEventListener('load', function () {
        broadcastConfigToFrames(dev.id);
        if (state.inspectMode) {
          try {
            iframe.contentWindow.postMessage({
              type: 'ADAPTLAYOUT_INSPECT_MODE',
              deviceId: dev.id,
              enabled: true,
            }, window.location.origin);
          } catch (_) {}
        }
      });
      wall.appendChild(card);
      updateCardStatus(dev.id);
    });
  }

  function syncCardHighlights() {
    var devs = (state.config && state.config.devices) || [];
    devs.forEach(function (dev) {
      var card = $('[data-device-card="' + dev.id + '"]');
      if (!card) return;
      card.classList.toggle('is-selected', dev.id === state.selectedDeviceId);
      card.classList.toggle('is-in-scope', isDeviceInScope(dev));
    });
  }

  function updateZoomLive() {
    var devs = (state.config && state.config.devices) || [];
    var zv = $('[data-studio="zoom-value"]');
    if (zv) zv.textContent = Math.round(state.zoom * 100) + '%';
    devs.forEach(function (dev) {
      var card = $('[data-device-card="' + dev.id + '"]');
      if (!card) return;
      var sz = getDeviceSize(dev);
      var vp = $('.device-viewport', card);
      var iframe = $('iframe', card);
      if (vp) {
        vp.style.width = Math.round(sz.width * state.zoom) + 'px';
        vp.style.height = Math.round(sz.height * state.zoom) + 'px';
      }
      if (iframe) {
        iframe.style.transform = 'scale(' + state.zoom + ')';
      }
    });
  }

  function renderEditorPanel() {
    if (!state.config) return;
    var ctx = getSelectedContext();
    var devs = state.config.devices || [];
    var affectedCount = devs.filter(isDeviceInScope).length;

    var impactEl = $('[data-studio="scope-impact"]');
    if (impactEl) impactEl.textContent = '生效范围：影响 ' + affectedCount + ' 台设备';
    var devEl = $('[data-studio="ctx-device"]');
    if (devEl) devEl.textContent = ctx.device ? (ctx.device.name + ' (' + ctx.width + '×' + ctx.height + ')') : '未选择设备';
    var archEl = $('[data-studio="ctx-arch"]');
    if (archEl) archEl.textContent = ctx.archetype;
    var pageEl = $('[data-studio="ctx-page"]');
    if (pageEl) pageEl.textContent = ctx.pageId;

    $$('[data-studio="scope-tabs"] .scope-tab').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.getAttribute('data-scope') === state.scope);
    });

    var layer = getScopeLayer(state.config.overrides, state.scope, ctx, false);
    var macros = Object.assign({}, DEFAULT_MACROS, (layer && layer.macros) || {});
    Object.keys(DEFAULT_MACROS).forEach(function (k) {
      var input = $('[data-macro="' + k + '"]');
      var valEl = $('[data-macro-value="' + k + '"]');
      var v = Number(macros[k]);
      if (input) input.value = String(v);
      if (valEl) {
        valEl.textContent = k === 'mainAreaBoost' ? String(Math.round(v)) : v.toFixed(2);
        valEl.classList.toggle('is-modified', Math.abs(v - DEFAULT_MACROS[k]) > 1e-4);
      }
    });

    // Triage list
    var triageEl = $('[data-studio="triage-list"]');
    if (triageEl) {
      var catalog = state.config.triageCatalog || [];
      var hiddenList = (layer && Array.isArray(layer.hide)) ? layer.hide : [];
      if (!catalog.length) {
        triageEl.innerHTML = '<p class="triage-empty">当前配置未声明可取舍元素 (triageCatalog)</p>';
      } else {
        triageEl.innerHTML = catalog.map(function (item) {
          var isHidden = hiddenList.indexOf(item.id) >= 0;
          return '<label class="triage-item">' +
            '<input type="checkbox" data-triage-id="' + escapeHtml(item.id) + '"' + (isHidden ? ' checked' : '') + '>' +
            '<span class="triage-text">' +
              '<span class="triage-label">P' + escapeHtml(item.priority || 1) + ' · ' + escapeHtml(item.label || item.id) + '</span>' +
              '<span class="triage-sel">' + escapeHtml(item.selector || '') + '</span>' +
            '</span>' +
          '</label>';
        }).join('');
        $$('input[data-triage-id]', triageEl).forEach(function (cb) {
          cb.addEventListener('change', function () {
            var tid = cb.getAttribute('data-triage-id');
            pushUndo();
            var target = getScopeLayer(state.config.overrides, state.scope, ctx, true);
            var h = Array.isArray(target.hide) ? target.hide.slice() : [];
            var sh = Array.isArray(target.show) ? target.show.slice() : [];
            if (cb.checked) {
              if (h.indexOf(tid) < 0) h.push(tid);
              sh = sh.filter(function (x) { return x !== tid; });
            } else {
              h = h.filter(function (x) { return x !== tid; });
              if (state.scope !== 'global' && sh.indexOf(tid) < 0) sh.push(tid);
            }
            target.hide = h;
            target.show = sh;
            state.config.overrides = pruneOverrides(state.config.overrides);
            onConfigMutated();
          });
        });
      }
    }

    renderInspectorCard();
    renderDiffAndBadge();
  }

  function renderInspectorCard() {
    var box = $('[data-studio="inspector-card"]');
    if (!box) return;
    if (!state.inspected) {
      box.innerHTML = '<p class="inspector-empty">点击顶部「🎯 点选元素」，然后在任意设备画面中点击控件即可单点放大字号、增大热区或按范围隐藏。</p>';
      return;
    }
    var el = state.inspected;
    var hideKey = el.matchedTriageId || ('selector:' + el.selector);
    box.innerHTML =
      '<div class="inspector-sel">' + escapeHtml(el.selector || el.tag) + '</div>' +
      '<div class="inspector-metrics">' +
        '<span class="inspector-chip">字号 ' + Number(el.fontSize || 0).toFixed(1) + 'px (红线 ' + Number(el.gstdMinFont || 12.5).toFixed(1) + ')</span>' +
        '<span class="inspector-chip">尺寸 ' + Math.round(el.width || 0) + '×' + Math.round(el.height || 0) + '</span>' +
      '</div>' +
      '<div class="inspector-actions">' +
        '<button type="button" class="btn btn-xs btn-secondary" data-inspect-act="font">+5% 字号</button>' +
        '<button type="button" class="btn btn-xs btn-secondary" data-inspect-act="btn">+8% 热区</button>' +
        '<button type="button" class="btn btn-xs btn-danger-ghost" data-inspect-act="hide">本范围隐藏</button>' +
      '</div>';

    $$('[data-inspect-act]', box).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var act = btn.getAttribute('data-inspect-act');
        var ctx = getSelectedContext();
        pushUndo();
        var layer = getScopeLayer(state.config.overrides, state.scope, ctx, true);
        layer.macros = layer.macros || {};
        if (act === 'font') {
          var curF = Number(layer.macros.textScale || 1);
          layer.macros.textScale = Math.min(1.45, Number((curF + 0.05).toFixed(2)));
        } else if (act === 'btn') {
          var curB = Number(layer.macros.btnScale || 1);
          layer.macros.btnScale = Math.min(1.40, Number((curB + 0.08).toFixed(2)));
        } else if (act === 'hide') {
          layer.hide = Array.isArray(layer.hide) ? layer.hide : [];
          if (layer.hide.indexOf(hideKey) < 0) layer.hide.push(hideKey);
        }
        state.config.overrides = pruneOverrides(state.config.overrides);
        onConfigMutated();
      });
    });
  }

  function renderDiffAndBadge() {
    var pruned = pruneOverrides(state.config && state.config.overrides);
    var count = countOverrides(pruned);
    var badge = $('[data-studio="override-badge"]');
    if (badge) {
      badge.textContent = count + ' 项覆盖';
      badge.classList.toggle('has-overrides', count > 0);
    }
    var diffEl = $('[data-studio="diff-preview"]');
    if (diffEl) {
      var compact = {};
      if (Object.keys(pruned.global).length) compact.global = pruned.global;
      if (Object.keys(pruned.archetypes).length) compact.archetypes = pruned.archetypes;
      if (Object.keys(pruned.pages).length) compact.pages = pruned.pages;
      if (Object.keys(pruned.devices).length) compact.devices = pruned.devices;
      diffEl.textContent = JSON.stringify(compact, null, 2);
    }
  }

  function onConfigMutated() {
    renderEditorPanel();
    broadcastConfigToFrames();
  }

  function mergeOverrides(targetOv, incomingOv) {
    var a = ensureOverridesShape(clone(targetOv));
    var b = ensureOverridesShape(incomingOv);
    function mergeLayer(dst, src) {
      if (!src || typeof src !== 'object') return dst;
      dst = dst || {};
      if (src.macros) dst.macros = Object.assign({}, dst.macros || {}, src.macros);
      if (src.tokens) dst.tokens = Object.assign({}, dst.tokens || {}, src.tokens);
      if (Array.isArray(src.hide) && src.hide.length) {
        dst.hide = Array.from(new Set((dst.hide || []).concat(src.hide)));
      }
      if (Array.isArray(src.show) && src.show.length) {
        dst.show = Array.from(new Set((dst.show || []).concat(src.show)));
      }
      return dst;
    }
    a.global = mergeLayer(a.global, b.global);
    Object.keys(b.archetypes).forEach(function (k) { a.archetypes[k] = mergeLayer(a.archetypes[k], b.archetypes[k]); });
    Object.keys(b.devices).forEach(function (k) { a.devices[k] = mergeLayer(a.devices[k], b.devices[k]); });
    Object.keys(b.pages).forEach(function (pid) {
      a.pages[pid] = mergeLayer(a.pages[pid] || {}, b.pages[pid]);
      if (b.pages[pid] && b.pages[pid].archetypes) {
        a.pages[pid].archetypes = a.pages[pid].archetypes || {};
        Object.keys(b.pages[pid].archetypes).forEach(function (ak) {
          a.pages[pid].archetypes[ak] = mergeLayer(a.pages[pid].archetypes[ak], b.pages[pid].archetypes[ak]);
        });
      }
    });
    return pruneOverrides(a);
  }

  function triggerAutoFit(deviceIds) {
    var ids = deviceIds && deviceIds.length
      ? deviceIds
      : ((state.config && state.config.devices) || [])
          .filter(function (d) {
            var a = state.audits[d.id];
            return !a || !a.ok;
          })
          .map(function (d) { return d.id; });
    if (!ids.length) {
      ids = ((state.config && state.config.devices) || []).map(function (d) { return d.id; });
    }
    pushUndo();
    var sent = 0;
    ids.forEach(function (did) {
      var iframe = $('iframe[data-device-frame="' + did + '"]');
      if (!iframe || !iframe.contentWindow) return;
      sent += 1;
      iframe.contentWindow.postMessage({
        type: 'ADAPTLAYOUT_AUTO_FIT',
        deviceId: did,
        pageId: state.activePageId,
        scope: state.scope === 'global' ? 'archetype' : state.scope,
        maxSteps: 6,
      }, window.location.origin);
    });
    showToast('✨ 正在自动求解 ' + sent + ' 台设备布局...');
  }

  async function saveConfig() {
    if (!state.config) return;
    state.config.overrides = pruneOverrides(state.config.overrides);
    try {
      var res = await fetch('/__adaptlayout__/api/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(state.config),
      });
      var data = await res.json();
      if (!res.ok || !data.ok) {
        showToast('保存失败: ' + (data.error || res.status), true);
        return;
      }
      state.config = data.config;
      renderEditorPanel();
      showToast('✓ 已保存稀疏覆盖至配置 (' + data.manualOverrideCount + ' 项)');
    } catch (err) {
      showToast('保存异常: ' + err.message, true);
    }
  }

  async function openExportModal() {
    var modal = $('[data-studio="export-modal"]');
    var code = $('[data-studio="export-code"]');
    if (!modal || !code) return;
    code.textContent = '正在生成静态 CSS...';
    modal.hidden = false;
    try {
      await saveConfig();
      var res = await fetch('/__adaptlayout__/api/export/css');
      code.textContent = await res.text();
    } catch (err) {
      code.textContent = '/* 导出失败: ' + err.message + ' */';
    }
  }

  function bindEvents() {
    function resolveDeviceIdFromEvent(ev, msg) {
      if (msg && msg.deviceId) return msg.deviceId;
      var frames = $$('iframe[data-device-frame]');
      for (var i = 0; i < frames.length; i++) {
        if (frames[i].contentWindow === ev.source) {
          return frames[i].getAttribute('data-device-frame');
        }
      }
      return '';
    }

    window.addEventListener('message', function (ev) {
      var msg = ev.data;
      if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;
      var devId = resolveDeviceIdFromEvent(ev, msg);

      if (msg.type === 'ADAPTLAYOUT_READY') {
        broadcastConfigToFrames(devId || undefined);
        return;
      }

      if (msg.type === 'ADAPTLAYOUT_AUDIT_RESULT' || msg.type === 'ADAPTLAYOUT_STATE_UPDATED') {
        if (devId && msg.audit) {
          state.audits[devId] = msg.audit;
          updateCardStatus(devId);
        }
        return;
      }

      if (msg.type === 'ADAPTLAYOUT_AUTOFIT_RESULT' || msg.type === 'ADAPTLAYOUT_AUTO_FIT_RESULT') {
        var nextCfg = msg.config || msg.nextConfig;
        if (nextCfg && nextCfg.overrides) {
          state.config.overrides = mergeOverrides(state.config.overrides, nextCfg.overrides);
        }
        if (devId && msg.audit) {
          state.audits[devId] = msg.audit;
          updateCardStatus(devId);
        }
        renderEditorPanel();
        broadcastConfigToFrames();
        var acts = Array.isArray(msg.actionsTaken) ? msg.actionsTaken : [];
        if (acts.length) {
          showToast('✨ 自动修复完成：' + acts.slice(0, 2).join('；'));
        }
        return;
      }

      if (msg.type === 'ADAPTLAYOUT_ELEMENT_PICKED') {
        if (devId) state.selectedDeviceId = devId;
        state.inspected = msg.element || msg;
        syncCardHighlights();
        renderEditorPanel();
        showToast('🎯 已选中 ' + ((state.inspected && state.inspected.selector) || '元素'));
      }
    });

    var pathForm = $('[data-studio="path-form"]');
    if (pathForm) {
      pathForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var val = ($('[data-studio="custom-path"]').value || '').trim();
        if (!val) return;
        state.customPath = val;
        state.audits = {};
        renderPageTabs();
        renderDeviceWall();
      });
    }

    var filterEl = $('[data-studio="group-filter"]');
    if (filterEl) {
      filterEl.addEventListener('change', function () {
        state.groupFilter = filterEl.value || 'all';
        renderDeviceWall();
      });
    }

    var zoomEl = $('[data-studio="zoom-slider"]');
    if (zoomEl) {
      zoomEl.addEventListener('input', function () {
        state.zoom = Number(zoomEl.value) || 0.52;
        updateZoomLive();
      });
    }

    $$('[data-studio="scope-tabs"] .scope-tab').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.scope = btn.getAttribute('data-scope') || 'archetype';
        syncCardHighlights();
        renderEditorPanel();
      });
    });

    Object.keys(DEFAULT_MACROS).forEach(function (k) {
      var input = $('[data-macro="' + k + '"]');
      if (!input) return;
      input.addEventListener('pointerdown', pushUndo);
      input.addEventListener('input', function () {
        var ctx = getSelectedContext();
        var layer = getScopeLayer(state.config.overrides, state.scope, ctx, true);
        layer.macros = layer.macros || {};
        layer.macros[k] = Number(input.value);
        state.config.overrides = pruneOverrides(state.config.overrides);
        onConfigMutated();
      });
    });

    var btnAutoAll = $('[data-studio="btn-autofit-all"]');
    if (btnAutoAll) btnAutoAll.addEventListener('click', function () { triggerAutoFit([]); });

    var btnInspect = $('[data-studio="btn-inspect"]');
    if (btnInspect) {
      btnInspect.addEventListener('click', function () {
        state.inspectMode = !state.inspectMode;
        broadcastInspectMode();
      });
    }

    var btnUndo = $('[data-studio="btn-undo"]');
    if (btnUndo) {
      btnUndo.addEventListener('click', function () {
        if (!state.undoStack.length) return;
        state.redoStack.push(clone(state.config.overrides));
        state.config.overrides = state.undoStack.pop();
        updateHistoryButtons();
        onConfigMutated();
      });
    }

    var btnRedo = $('[data-studio="btn-redo"]');
    if (btnRedo) {
      btnRedo.addEventListener('click', function () {
        if (!state.redoStack.length) return;
        state.undoStack.push(clone(state.config.overrides));
        state.config.overrides = state.redoStack.pop();
        updateHistoryButtons();
        onConfigMutated();
      });
    }

    var btnSave = $('[data-studio="btn-save"]');
    if (btnSave) btnSave.addEventListener('click', saveConfig);

    var btnExport = $('[data-studio="btn-export"]');
    if (btnExport) btnExport.addEventListener('click', openExportModal);

    var btnExportClose = $('[data-studio="export-close"]');
    if (btnExportClose) {
      btnExportClose.addEventListener('click', function () {
        $('[data-studio="export-modal"]').hidden = true;
      });
    }

    var btnExportCopy = $('[data-studio="export-copy"]');
    if (btnExportCopy) {
      btnExportCopy.addEventListener('click', function () {
        var txt = ($('[data-studio="export-code"]') || {}).textContent || '';
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(txt).then(function () {
            showToast('✓ CSS 已复制到剪贴板');
          }).catch(function () {});
        }
      });
    }

    var btnReset = $('[data-studio="btn-reset"]');
    if (btnReset) {
      btnReset.addEventListener('click', function () {
        pushUndo();
        state.config.overrides = { global: {}, archetypes: {}, pages: {}, devices: {} };
        onConfigMutated();
        showToast('已重置全部覆盖，恢复 G-STD 自动解');
      });
    }

    var btnClearScope = $('[data-studio="btn-clear-scope"]');
    if (btnClearScope) {
      btnClearScope.addEventListener('click', function () {
        var ctx = getSelectedContext();
        pushUndo();
        var s = ensureOverridesShape(state.config.overrides);
        if (state.scope === 'global') s.global = {};
        else if (state.scope === 'archetype') delete s.archetypes[ctx.archetype];
        else if (state.scope === 'page-archetype' && s.pages[ctx.pageId] && s.pages[ctx.pageId].archetypes) {
          delete s.pages[ctx.pageId].archetypes[ctx.archetype];
        } else if (state.scope === 'device') delete s.devices[ctx.deviceKey];
        state.config.overrides = pruneOverrides(s);
        onConfigMutated();
        showToast('已重置当前层覆盖');
      });
    }

    var btnReaudit = $('[data-studio="btn-reaudit"]');
    if (btnReaudit) btnReaudit.addEventListener('click', requestAuditAll);

    window.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveConfig();
      }
    });
  }

  async function boot() {
    bindEvents();
    try {
      var res = await fetch('/__adaptlayout__/api/config');
      var data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Failed to load config');
      state.config = data.config;
      state.config.overrides = pruneOverrides(state.config.overrides);
      state.configPath = data.configPath || '';
      state.targetUrl = data.targetUrl || '';
      state.activePageId = (state.config.pages && state.config.pages[0] && state.config.pages[0].id) || 'home';
      state.selectedDeviceId = (state.config.devices && state.config.devices[0] && state.config.devices[0].id) || '';

      var meta = $('[data-studio="app-meta"]');
      if (meta) meta.textContent = (state.config.appName || 'App') + ' · G-STD';

      renderPageTabs();
      renderDeviceWall();
      renderEditorPanel();
      updateHistoryButtons();
    } catch (err) {
      showToast('初始化失败: ' + err.message, true);
    }
  }

  boot();
})();
