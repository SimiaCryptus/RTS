export { BUNDLED_R_PACKAGE } from './r-package.js';
export {
  DEFAULT_PROXY_BASE_URL,
  createEmbedRuntime,
  rewriteProxyUrl,
  type EmbedPlanResult,
  type EmbedRuntime,
  type EmbedRuntimeOptions,
} from './runtime.js';
export {
  ObservatoryEmbedEngine,
  createWebREngine,
  getSharedWebREngine,
  type EmbedEngineOptions,
  type EmbedEvalOptions,
  type EmbedTheme,
  type EmbedWebRStatus,
  type REmbedEvalResult,
} from './engine.js';
export { renderDataFrameTable, renderWorldFrameChart } from './charts.js';
export {
  EMBED_STYLES,
  mountREmbed,
  type EmbedRunMode,
  type MountREmbedOptions,
  type MountedREmbed,
} from './mount.js';
export { ObservatoryRElement, defineObservatoryRElement } from './element.js';
export {
  parseEmbedQueryParams,
  serveEmbedFrame,
  type RtsEmbedQueryConfig,
  type RtsEmbedRenderMessage,
} from './protocol.js';
