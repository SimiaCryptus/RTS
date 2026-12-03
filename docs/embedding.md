# Embedding Observatory (RTS)

`@observatory/embed` provides a lightweight, framework-agnostic way to embed live R & Observatory components into documents, blogs, Markdown2, and web apps without bundling React, Monaco, or a backend server.

## 1. Custom Element (`<observatory-r>`)

```ts
import { defineObservatoryRElement } from '@observatory/embed';

defineObservatoryRElement();
```

```html
<observatory-r title="Normal Distribution" theme="light" mode="auto">
  set.seed(42) x <- rnorm(400, mean = 10, sd = 2) hist(x, col = "#0f6b5f", border = "white", main =
  "Sampled Normal") summary(x)
</observatory-r>
```

Attributes:

- `title` — header label.
- `mode` — `auto` (default, runs on mount) or `manual` (waits for the reader to press **Run**).
- `theme` — `light` or `dark` (defaults to `prefers-color-scheme`).
- `show-code` — `true` / `false` (defaults to `false` in `auto` mode, `true` in `manual` mode).
- `editable` — `true` (default) or `false`.
- `window` — default Observatory `time_window` (e.g. `now-5y`, `now-6h`).
- `allow-network` — `true` to allow public data adapters; defaults to `false` (offline demo & synthetic worlds only).
- `webr-base-url` — optional custom base URL for self-hosted WebR WASM/worker assets.

Events:

- `rts-result` — `detail` is `REmbedEvalResult` (`stdout`, `stderr`, `plots`, `dataframe`, `worldFrames`, `baselines`, `detections`, `durationMs`, `error`).
- `rts-status` — `detail` is `{ status }`.

## 2. Mount API (`mountREmbed`)

```ts
import { mountREmbed } from '@observatory/embed';

const widget = mountREmbed(document.getElementById('slot')!, {
  title: 'Checkout Latency',
  code: `
latency <- metrics("http_request_duration_seconds") |> collect()
summary(latency$value)
`,
  theme: 'dark',
  mode: 'auto',
});
```

## 3. Standalone Iframe (`/embed.html`)

`@observatory/app-web` builds a standalone `/embed.html` entry point supporting both URL query parameters and `postMessage`:

- Query params: `/embed.html?code=summary(1:10)&title=Quick%20Summary&theme=light&mode=auto`
- `postMessage` protocol:
  - Frame → Parent: `{ type: 'rts-ready' }`
  - Parent → Frame: `{ type: 'rts-render', code, title, mode, theme, showCode, editable, start, allowNetwork }`
  - Frame → Parent: `{ type: 'rts-size', height }`
  - Frame → Parent: `{ type: 'rts-result', durationMs, plotCount, hasError, error }`

## 4. Opaque-Origin Sandboxes & CSP

`@observatory/embed` runs safely inside `<iframe sandbox="allow-scripts">` (opaque `"null"` origin, no `allow-same-origin`):

- Automatically uses `ChannelType.PostMessage` when `crossOriginIsolated` is `false`.
- Requires zero `localStorage`, `sessionStorage`, or `IndexedDB`.
- Minimum CSP when loading WebR from `https://webr.r-wasm.org`:

```
default-src 'none';
script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval' blob: https://webr.r-wasm.org;
worker-src 'self' blob:;
style-src 'self' 'unsafe-inline';
font-src 'self' data:;
img-src data: blob:;
connect-src 'self' ws: blob: https://webr.r-wasm.org https://repo.r-wasm.org
```
