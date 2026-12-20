# Embedding Observatory (RTS)

`@observatory/embed` provides a lightweight, framework-agnostic way to embed live R & Observatory components into documents, blogs, Markdown2, and web apps without bundling React, Monaco, or a backend server.

See also the standalone runnable demo at [`examples/embed.html`](../examples/embed.html).

---

## 1. Custom Element (`<observatory-r>`)

Register the custom element once (idempotent — safe to call multiple times):

```ts
import { defineObservatoryRElement } from '@observatory/embed';

defineObservatoryRElement();
```

Then author live R blocks directly in HTML:

```html
<observatory-r title="Normal Distribution" theme="light" mode="auto">
  set.seed(42) x <- rnorm(400, mean = 10, sd = 2) hist(x, col = "#0f6b5f", border = "white", main =
  "Sampled Normal") summary(x)
</observatory-r>
```

### Attributes & Options

| Attribute (`<observatory-r>`) | JS Option (`mountREmbed`) | Type                 | Default                                     | Effect                                                                                  |
| :---------------------------- | :------------------------ | :------------------- | :------------------------------------------ | :-------------------------------------------------------------------------------------- |
| `title`                       | `title`                   | `string`             | `undefined`                                 | Header label rendered above the widget                                                  |
| `mode`                        | `mode`                    | `'auto' \| 'manual'` | `'auto'`                                    | `'auto'` runs on mount; `'manual'` waits for the reader to press **Run**                |
| `theme`                       | `theme`                   | `'light' \| 'dark'`  | `prefers-color-scheme`                      | Controls widget color scheme and R plot canvas colors; dynamic updates supported        |
| `show-code`                   | `showCode`                | `boolean`            | `false` (`auto`), `true` (`manual`)         | Whether the R source editor/viewer is expanded initially                                |
| `editable`                    | `editable`                | `boolean`            | `true`                                      | Allows readers to edit and re-run the R snippet in place                                |
| `window`                      | `start`                   | `string`             | `'now-6h'`                                  | Default Observatory `time_window` (e.g. `now-5y`, `now-6h`)                             |
| `allow-network`               | `allowNetwork`            | `boolean`            | `true` (element) / `false` (iframe default) | Enables public data adapters; set `false` for strict offline synthetic/demo worlds only |
| `webr-base-url`               | `webrBaseUrl`             | `string`             | WebR CDN                                    | Custom base URL for self-hosted WebR WASM/worker assets                                 |

### Custom Events & Lifecycle

- `rts-result` (`bubbles: true, composed: true`) — `event.detail` is `REmbedEvalResult` (`stdout`, `stderr`, `plots`, `dataframe`, `worldFrames`, `baselines`, `detections`, `durationMs`, `error`).
- `rts-status` (`bubbles: true, composed: true`) — `event.detail` is `{ status }` (`'idle' | 'loading' | 'ready' | 'error'`).
- Shadow DOM encapsulates all widget styles so host CSS does not leak in and Observatory styles do not leak out.
- Removing `<observatory-r>` from the DOM triggers `disconnectedCallback()`, cleaning up observers and listeners automatically.

---

## 2. Programmatic ES Module API (`mountREmbed`)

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
  allowNetwork: false,
  onResult: (res) => console.info('Evaluated in', res.durationMs, 'ms'),
});

// Imperative handle methods:
widget.setTheme('light');
widget.setCode('summary(1:20)', true);
await widget.run();
widget.destroy();
```

Multiple `mountREmbed()` instances on the same page maintain isolated DOM, code state, and callbacks while safely sharing the underlying WebR engine.

---

## 3. Standalone Iframe (`/embed.html`)

`@observatory/app-web` builds a chromeless `/embed.html` entry point supporting both URL query parameters and a typed `postMessage` handshake:

### Query Parameters

```html
<iframe
  src="https://rts.cognotik.com/embed.html?code=summary(1:10)&title=Quick%20Summary&theme=dark&mode=auto"
  sandbox="allow-scripts"
  style="width: 100%; border: 0;"
></iframe>
```

Supported query parameters: `code`, `title`, `mode` (`auto | manual`), `theme` (`light | dark`), `showCode` (`true | false`), `editable` (`true | false`), `window` (or `start`), `allowNetwork` (`true`).

### `postMessage` Protocol

| Direction      | Message Shape                                                                                                          | Description                                                       |
| :------------- | :--------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------- |
| Frame → Parent | `{ type: 'rts-ready' }`                                                                                                | Sent once `/embed.html` is listening for render commands          |
| Parent → Frame | `{ type: 'rts-render', code, title?, mode?, theme?, showCode?, editable?, start?, end?, allowNetwork?, webrBaseUrl? }` | Mounts or re-renders the embedded R widget                        |
| Frame → Parent | `{ type: 'rts-size', height }`                                                                                         | Emitted via `ResizeObserver` so the host can auto-size the iframe |
| Frame → Parent | `{ type: 'rts-result', durationMs, plotCount, hasError, error? }`                                                      | Emitted after each R evaluation completes                         |

---

## 4. Security, Opaque-Origin Sandboxes & CSP

`@observatory/embed` runs safely inside `<iframe sandbox="allow-scripts">` (opaque `"null"` origin, no `allow-same-origin`):

- Automatically uses `ChannelType.PostMessage` when `crossOriginIsolated` is `false`.
- Requires zero `localStorage`, `sessionStorage`, or `IndexedDB`.
- Set `allowNetwork: false` on untrusted pages to restrict execution strictly to offline synthetic worlds and pure R computations.
- Minimum CSP when loading WebR from `https://webr.r-wasm.org`:

```text
default-src 'none';
script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval' blob: https://webr.r-wasm.org;
worker-src 'self' blob:;
style-src 'self' 'unsafe-inline';
font-src 'self' data:;
img-src data: blob:;
connect-src 'self' ws: blob: https://webr.r-wasm.org https://repo.r-wasm.org;
```
