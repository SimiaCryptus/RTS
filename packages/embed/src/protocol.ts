import type { EmbedTheme, REmbedEvalResult } from './engine.js';
import { mountREmbed, type EmbedRunMode, type MountedREmbed } from './mount.js';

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
export function parseEmbedQueryParams(search: string): RtsEmbedQueryConfig {
  const params = new URLSearchParams(search);
  const code = params.get('code') ?? undefined;
  const title = params.get('title') ?? undefined;
  const rawMode = params.get('mode');
  const mode: EmbedRunMode | undefined = rawMode === 'manual' ? 'manual' : rawMode === 'auto' ? 'auto' : undefined;
  const rawTheme = params.get('theme');
  const theme: EmbedTheme | undefined = rawTheme === 'dark' ? 'dark' : rawTheme === 'light' ? 'light' : undefined;
  const rawShow = params.get('showCode') ?? params.get('codeView');
  const showCode = rawShow === null ? undefined : rawShow === 'true' || rawShow === '1' || rawShow === 'show';
  const rawEdit = params.get('editable');
  const editable = rawEdit === null ? undefined : rawEdit !== 'false' && rawEdit !== '0';
  const start = params.get('window') ?? params.get('start') ?? undefined;
  const allowNetwork = params.get('allowNetwork') === 'true' ? true : undefined;

  return { code, title, mode, theme, showCode, editable, start, allowNetwork };
}

/**
 * Connects a standalone iframe page to a parent host via `postMessage`:
 *
 * - frame -> parent: `{ type: 'rts-ready' }`
 * - parent -> frame: `{ type: 'rts-render', code, title, mode, theme, ... }`
 * - frame -> parent: `{ type: 'rts-size', height }`
 * - frame -> parent: `{ type: 'rts-result', durationMs, plotCount, hasError, error }`
 */
export function serveEmbedFrame(root: HTMLElement): () => void {
  let mounted: MountedREmbed | null = null;
  let ro: ResizeObserver | null = null;

  const post = (msg: Record<string, unknown>): void => {
    if (typeof window !== 'undefined' && window.parent && window.parent !== window) {
      window.parent.postMessage(msg, '*');
    }
  };

  const reportSize = (): void => {
    const height = Math.ceil(root.getBoundingClientRect().height);
    post({ type: 'rts-size', height });
  };

  const mountFromConfig = (cfg: Omit<RtsEmbedRenderMessage, 'type'>): void => {
    mounted?.destroy();
    ro?.disconnect();
    root.replaceChildren();

    const theme: EmbedTheme = cfg.theme ?? 'light';
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;

    mounted = mountREmbed(root, {
      code: cfg.code,
      title: cfg.title,
      mode: cfg.mode,
      theme,
      showCode: cfg.showCode,
      editable: cfg.editable,
      start: cfg.start,
      end: cfg.end,
      allowNetwork: cfg.allowNetwork,
      webrBaseUrl: cfg.webrBaseUrl,
      onResult: (res: REmbedEvalResult) => {
        post({
          type: 'rts-result',
          durationMs: res.durationMs,
          plotCount: res.plots.length,
          hasError: Boolean(res.error),
          error: res.error,
        });
        reportSize();
      },
    });

    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(reportSize);
      ro.observe(root);
    }
    reportSize();
  };

  // Support direct query-param embeds (?code=...) without waiting for postMessage
  if (typeof window !== 'undefined' && window.location.search) {
    const q = parseEmbedQueryParams(window.location.search);
    if (q.code !== undefined) {
      mountFromConfig({
        code: q.code,
        title: q.title,
        mode: q.mode,
        theme: q.theme,
        showCode: q.showCode,
        editable: q.editable,
        start: q.start,
        allowNetwork: q.allowNetwork,
      });
    }
  }

  const onMessage = (e: MessageEvent): void => {
    if (typeof window !== 'undefined' && e.source !== window.parent) return;
    const data: unknown = e.data;
    if (typeof data !== 'object' || data === null) return;
    const msg = data as Record<string, unknown>;
    if (msg.type === 'rts-render' && typeof msg.code === 'string') {
      mountFromConfig({
        code: msg.code,
        title: typeof msg.title === 'string' ? msg.title : undefined,
        mode: msg.mode === 'manual' ? 'manual' : msg.mode === 'auto' ? 'auto' : undefined,
        theme: msg.theme === 'dark' ? 'dark' : msg.theme === 'light' ? 'light' : undefined,
        showCode: typeof msg.showCode === 'boolean' ? msg.showCode : undefined,
        editable: typeof msg.editable === 'boolean' ? msg.editable : undefined,
        start: typeof msg.start === 'string' ? msg.start : undefined,
        end: typeof msg.end === 'string' ? msg.end : undefined,
        allowNetwork: typeof msg.allowNetwork === 'boolean' ? msg.allowNetwork : undefined,
        webrBaseUrl: typeof msg.webrBaseUrl === 'string' ? msg.webrBaseUrl : undefined,
      });
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('message', onMessage);
    post({ type: 'rts-ready' });
  }

  return () => {
    if (typeof window !== 'undefined') window.removeEventListener('message', onMessage);
    ro?.disconnect();
    mounted?.destroy();
  };
}
