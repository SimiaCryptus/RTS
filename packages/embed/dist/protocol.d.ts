import type { EmbedTheme } from './engine.js';
import { type EmbedRunMode } from './mount.js';
export interface RtsEmbedRenderMessage {
    type: 'rts-render';
    code: string;
    title?: string | undefined;
    mode?: EmbedRunMode | undefined;
    theme?: EmbedTheme | undefined;
    showCode?: boolean | undefined;
    editable?: boolean | undefined;
    start?: string | undefined;
    end?: string | undefined;
    allowNetwork?: boolean | undefined;
    webrBaseUrl?: string | undefined;
}
export interface RtsEmbedQueryConfig {
    code?: string | undefined;
    title?: string | undefined;
    mode?: EmbedRunMode | undefined;
    theme?: EmbedTheme | undefined;
    showCode?: boolean | undefined;
    editable?: boolean | undefined;
    start?: string | undefined;
    allowNetwork?: boolean | undefined;
}
/**
 * Parses URL query parameters for standalone `/embed.html?code=...` embeds.
 */
export declare function parseEmbedQueryParams(search: string): RtsEmbedQueryConfig;
/**
 * Connects a standalone iframe page to a parent host via `postMessage`:
 *
 * - frame -> parent: `{ type: 'rts-ready' }`
 * - parent -> frame: `{ type: 'rts-render', code, title, mode, theme, ... }`
 * - frame -> parent: `{ type: 'rts-size', height }`
 * - frame -> parent: `{ type: 'rts-result', durationMs, plotCount, hasError, error }`
 */
export declare function serveEmbedFrame(root: HTMLElement): () => void;
//# sourceMappingURL=protocol.d.ts.map