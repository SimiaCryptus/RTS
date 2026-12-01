export declare const WEBR_VERSION = "0.4.4";
export interface WebRAssetsOptions {
    webrDir?: string | undefined;
    allowNetwork?: boolean | undefined;
    quiet?: boolean | undefined;
}
export declare function getDefaultWebRCacheDir(): string;
/**
 * Resolves a local directory containing webR's runtime assets (`webr-worker.js`,
 * `R.js`, `R.wasm`, `vfs/`). Checks explicit flag/env, local `node_modules/webr/dist`,
 * persistent user cache, and finally auto-bootstraps from npm if network is allowed.
 */
export declare function resolveWebRAssetsDir(options?: WebRAssetsOptions): Promise<string>;
//# sourceMappingURL=webr-assets.d.ts.map