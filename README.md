# AdaptLayout

[English](#english) · [简体中文](#简体中文)

---

<a id="english"></a>

## English

**AdaptLayout is a visual multi-device layout studio and lightweight runtime that previews your web app across phone, foldable, and desktop screens, solves readability and crowding violations in one click, and saves only minimal sparse overrides.**

Most teams today choose between two broken halves:
- **Multi-device preview browsers** (such as Responsively or Polypane) show broken screens side by side, but they cannot fix layouts or export runtime rules.
- **Static CSS breakpoint systems** force developers to hand-tune dozens of fragile `@media` queries for every new foldable or aspect ratio.

AdaptLayout closes the full loop: **Preview -> Auto-Solve -> Minimal Manual Tweak -> Runtime Best-Fit Matching**.

### Core First Principles

#### 1. G-STD Diagonal Readability Standard (`G-STD-1.0`)

Human legibility depends on angular size relative to the screen diagonal, not arbitrary CSS pixel buckets, and it stays invariant when a device rotates 90 degrees.

```text
dv = clamp(hypot(vw, vh), 660, 1680) / 100
```

AdaptLayout derives baseline CSS custom properties continuously from `dv` (using your configured `cssPrefix`, default `--lp-`):

| CSS Variable | Formula / Role | Default Floor |
| --- | --- | --- |
| `--lp-font-min` | Minimum readable caption/badge text (`1.25 * dv`) | `>= 12.5px` |
| `--lp-font-primary` | Primary body, button, and heading baseline (`1.40 * dv`) | `>= 14px` |
| `--lp-hud-btn-h` | Standard interactive button touch height (`3.6 * dv`) | `>= 40px` / `44px` |
| `--lp-cta-h` | Primary call-to-action height (`4.4 * dv`) | `>= 46px` / `52px` |
| `--lp-avatar-size` | Avatar and visual anchor scale (`4.5 * dv`) | `>= 40px` |
| `--lp-btn-gap` | Spacing between adjacent controls | Scales with density |
| `--lp-density` | Padding and vertical gap multiplier | `1.0` |
| `--lp-main-area-boost` | Primary workspace expansion multiplier | `1.0` |

When vertical space runs tight (such as a `412x520` foldable outer screen or a `1220x650` unfolded landscape viewport), AdaptLayout refuses to shrink text below `G-STD` floors. Instead, **Auto-Fit** applies priority-ordered content triage (`triageCatalog`) to hide non-essential banners first, adjusts density, and preserves primary workspace visibility.

#### 2. Sparse 3-Layer Override Hierarchy

Overrides resolve from broadest to most specific, and empty or default values are automatically pruned on save:

```text
Global  ->  Archetype  ->  Page x Archetype  ->  Nearest Device
```

- **Archetypes** group devices by physical geometry (`compact-portrait`, `standard-portrait`, `wide-short-outer`, `fold-inner-square`, `mobile-landscape`, `desktop-widescreen`).
- One manual slider tweak at the **Archetype** layer fixes an entire family of devices at once instead of editing 20 individual breakpoints.
- At runtime, any unseen screen size matches its archetype and interpolates or selects the nearest saved device override automatically.

### Architecture

```mermaid
flowchart LR
  App["Target Web App (local or demo)"] --> Proxy["Studio Server (reverse proxy + frame injector)"]
  Config["adaptlayout.config.json (sparse overrides)"] <--> Proxy
  Proxy --> Wall["Studio Multi-Device Wall (live iframes)"]
  Wall --> Auditor["G-STD DOM Auditor (auditDom)"]
  Auditor --> Solver["Auto-Fit Solver (triage + macro sliders)"]
  Solver --> Config
  Config --> Runtime["adaptlayout-runtime.js (window.AdaptLayout)"]
  Runtime --> Prod["Production App (best-fit CSS vars + triage)"]
```

### Quick Start

#### 1. Install

```bash
npm install github:yinrong/adaptlayout
```

#### 2. Initialize Config

```bash
npx adaptlayout init
```

This creates `adaptlayout.config.json` in your project root with representative phone, foldable, and desktop devices.

#### 3. Launch Visual Studio Against Your Local App

```bash
npx adaptlayout studio --target http://127.0.0.1:8780
```

Or try the built-in zero-dependency multi-page demo (`home`, `board`, `settings`, `stress`) immediately:

```bash
npm run studio:demo
```

In Studio you can:
1. Switch pages across all 6 device frames simultaneously.
2. Click **Auto-Fit All** to resolve G-STD readability and vertical crowding violations automatically.
3. Drag macro sliders (`textScale`, `btnScale`, `visualScale`, `density`, `mainAreaBoost`) and watch every iframe update live without page reload.
4. Click **Save** to persist only minimal pruned sparse overrides back to `adaptlayout.config.json`.

#### 4. Embed the Runtime in Production

```html
<script src="adaptlayout-runtime.js"></script>
<script>
  window.AdaptLayout.init({
    configUrl: './adaptlayout.config.json'
  });
</script>
```

Your CSS consumes the generated variables with clean fallbacks:

```css
body {
  font-size: var(--lp-font-primary, 15px);
}
button {
  min-height: var(--lp-hud-btn-h, 44px);
}
.btn-primary {
  min-height: var(--lp-cta-h, 52px);
}
```

### CLI Reference

| Command | Description |
| --- | --- |
| `npx adaptlayout init` | Generate a starter `adaptlayout.config.json` with default archetypes and devices. |
| `npx adaptlayout studio --target <url>` | Start the visual multi-device Studio proxying your local dev server. |
| `npx adaptlayout studio --demo` | Start Studio with the built-in `examples/demo-app` (`home`, `board`, `stress`). |
| `npx adaptlayout audit --target <url>` | Run headless G-STD DOM checks across configured pages and devices. |

### Runtime API (`window.AdaptLayout`)

| Symbol | Purpose |
| --- | --- |
| `VERSION` | Package runtime version (`"1.0.0"`). |
| `GSTD_VERSION` | Readability standard identifier (`"G-STD-1.0"`). |
| `computeReadability(vw, vh)` | Return `dv` and all G-STD pixel floors for viewport `(vw, vh)`. |
| `detectArchetype(vw, vh)` | Classify `(vw, vh)` into one of the standard device archetypes. |
| `matchBestLayout(config, ctx)` | Resolve sparse overrides across Global, Archetype, Page, and Nearest Device. |
| `init(options)` | Load config, bind resize listeners, and apply initial CSS variables + triage rules. |
| `apply(options)` | Re-evaluate and apply CSS variables and triage selectors immediately. |
| `auditDom(options)` | Inspect visible DOM elements against G-STD floors and return pass/violation telemetry. |
| `getState()` | Return the active viewport, archetype, resolved variables, and applied overrides. |

### Config Schema (`schemaVersion: 1`)

```json
{
  "schemaVersion": 1,
  "appName": "AdaptLayout Demo",
  "cssPrefix": "--lp-",
  "pages": [
    { "id": "home", "name": "Home", "path": "/?page=home" }
  ],
  "devices": [
    { "id": "xiaomi-fold-outer", "name": "Fold Outer", "width": 412, "height": 520, "dpr": 3, "archetype": "wide-short-outer" }
  ],
  "triageCatalog": [
    { "selector": ".demo-helper-tip", "label": "Helper Tip", "priority": 1 }
  ],
  "overrides": {
    "global": {},
    "archetypes": {},
    "pages": {},
    "devices": {}
  }
}
```

### Testing

Run the end-to-end Playwright suite (verifies Studio device wall, stress-page detection, Auto-Fit resolution, live slider updates under 300ms without reload, sparse config persistence, and standalone runtime archetype matching):

```bash
node tests/studio_e2e.mjs
```

---

<a id="简体中文"></a>

## 简体中文

**AdaptLayout 是一套多端可视化布局工作室与轻量运行时，能够在一个界面中同时预览手机、折叠屏与桌面端页面，一键自动修复字号、触控与拥挤问题，并只保存极简的稀疏覆盖配置。**

现有前端多端适配工具通常只解决了一半问题：
- **只读多设备预览浏览器**（如 Responsively、Polypane）能同时看到多块屏幕上的错位，但不能自动求解，也不能输出给生产环境复用。
- **传统静态 CSS 断点框架**要求开发者为每种新机型手动维护几十套易碎的 `@media` 媒体查询。

AdaptLayout 把整个流程做成闭环：**多端实时预览 -> G-STD 自动求解（Auto-Fit）-> 极少人工微调 -> 运行时最优匹配**。

### 核心第一性原理

#### 1. G-STD 对角线清晰度标准（`G-STD-1.0`）

人眼判断界面“看不看得清”取决于屏幕物理对角线对应的视张角，且手机或折叠屏横竖旋转 90 度时，最低可读标准不能突然缩水。

```text
dv = clamp(hypot(vw, vh), 660, 1680) / 100
```

运行时根据当前视口对角线单位 `dv` 连续推导全部基础 CSS 变量（默认前缀 `--lp-`）：
- **文字下限**：辅助文字 `--lp-font-min` 不低于 `max(12.5px, 1.25 * dv)`，正文与主文字 `--lp-font-primary` 不低于 `max(14px, 1.40 * dv)`。
- **触控热区**：常规按钮 `--lp-hud-btn-h` 不低于 `40px`/`44px` 并随 `dv` 放大，主操作 CTA `--lp-cta-h` 不低于 `46px`/`52px`。
- **空间不足不缩字**：在 `412x520` 宽短外屏或 `1220x650` 横屏折叠屏上，AdaptLayout 严禁把字缩小到蚂蚁字，而是按 `triageCatalog` 优先级先隐藏非核心横幅（P1 -> P2 -> P3），再调整密度 `--lp-density` 与主区放大 `--lp-main-area-boost`。

#### 2. 三层稀疏覆盖体系（改一处，修一类）

配置按从宽到窄逐层合并，保存时自动剪枝默认值，只落盘真实差异：

```text
全局（Global） -> 设备原型（Archetype） -> 页面 × 原型（Page x Archetype） -> 最近邻设备（Device）
```

- 设备按几何特征归为统一原型（`compact-portrait`、`standard-portrait`、`wide-short-outer`、`fold-inner-square`、`mobile-landscape`、`desktop-widescreen`）。
- 在 **设备原型层** 调一次滑块，同类型所有手机自动生效，不再手写几十组断点。
- 运行时遇到未配置过的新分辨率时，会自动匹配原型并应用最接近的已保存覆盖规则。

### 快速开始

1. **安装依赖**
   ```bash
   npm install github:yinrong/adaptlayout
   ```
2. **初始化配置文件**
   ```bash
   npx adaptlayout init
   ```
3. **启动可视化布局工作室**
   ```bash
   # 接入你本地正在运行的前端服务
   npx adaptlayout studio --target http://127.0.0.1:8780

   # 或直接运行内置多页演示应用（含 home / board / stress 压测页）
   npm run studio:demo
   ```
4. **生产环境接入运行时**
   ```html
   <script src="adaptlayout-runtime.js"></script>
   <script>
     window.AdaptLayout.init({ configUrl: './adaptlayout.config.json' });
   </script>
   ```

### 工作流示例

1. 打开 Studio，顶部切换页面（例如切到 `Stress` 压力页），6 台代表机型（iPhone SE、iPhone 15、宽短折叠外屏 `412x520`、折叠方屏 `760x800`、折叠横屏 `1220x650`、桌面 `1280x800`）实时返回 G-STD 体检角标。
2. 点击 **一键自动适配（Auto-Fit All）**，引擎自动结合优先级内容取舍与缩放宏滑块消除问题，右侧实时预览极简 JSON Diff。
3. 手动微调 `textScale`、`btnScale`、`visualScale`、`density`、`mainAreaBoost` 滑块，所有设备 iframe 在 300ms 内无刷新即时联动。
4. 点击 **保存（Save）**，稀疏覆盖写回 `adaptlayout.config.json`，生产环境运行时加载即可生效。

### 端到端验证

运行内置 Playwright 端到端测试（完整验证多机墙渲染、压力页检出、Auto-Fit 自动修复、无刷新滑块生效、配置落盘与独立运行时原型匹配）：

```bash
node tests/studio_e2e.mjs
```
