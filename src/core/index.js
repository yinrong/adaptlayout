export {
  VERSION,
  GSTD_VERSION,
  PROFILES,
  DEFAULT_DEVICES,
  computeReadability,
  detectArchetype,
  enforceGstdFloor,
  computeAutoTokens
} from './readability.js';

export {
  DEFAULT_MACROS,
  deviceKey,
  createDefaultConfig,
  findNearestDeviceOverride,
  matchBestLayout,
  pruneSparseOverrides,
  countManualOverrides,
  setScopeOverride,
  generateStaticCss
} from './matcher.js';

export {
  computeAutoFitPatch
} from './autofit.js';

import * as readability from './readability.js';
import * as matcher from './matcher.js';
import * as autofit from './autofit.js';

export default {
  ...readability,
  ...matcher,
  ...autofit
};
