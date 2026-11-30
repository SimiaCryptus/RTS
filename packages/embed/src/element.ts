import type { EmbedTheme, REmbedEvalResult } from './engine.js';
import { mountREmbed, type EmbedRunMode, type MountedREmbed } from './mount.js';

/**
 * `<observatory-r>` Custom Element for embedding live R & Observatory components
 * anywhere in HTML, Markdown2, docs, or web apps.
 *
 * Example:
 * ```html
 * <observatory-r title="Normal Distribution" theme="dark">
 * x <- rnorm(500)
 * hist(x, col = "#57c0ac", main = "Standard Normal")
 * summary(x)
 * </observatory-r>
 * ```
 */
const BaseHTMLElement: typeof HTMLElement =
  typeof HTMLElement !== 'undefined' ? HTMLElement : (class {} as unknown as typeof HTMLElement);

export class ObservatoryRElement extends BaseHTMLElement {
  static observedAttributes = ['title', 'mode', 'theme', 'window', 'show-code', 'editable', 'allow-network'];

  private mounted: MountedREmbed | null = null;
  private explicitSource: string | undefined;
  private shadow: ShadowRoot;

  constructor() {
    super();
    this.shadow = this.attachShadow({ mode: 'open' });
  }

  get source(): string {
    return this.mounted?.getCode() ?? this.explicitSource ?? this.textContent?.trim() ?? '';
  }

  set source(value: string) {
    this.explicitSource = value;
    if (this.mounted) {
      this.mounted.setCode(value, this.getAttribute('mode') !== 'manual');
    }
  }

  get result(): REmbedEvalResult | null {
    return this.mounted?.getResult() ?? null;
  }

  run(): Promise<REmbedEvalResult> {
    if (!this.mounted) {
      this.mountNow();
    }
    return this.mounted!.run();
  }

  connectedCallback(): void {
    if (!this.mounted) {
      this.mountNow();
    }
  }

  disconnectedCallback(): void {
    this.mounted?.destroy();
    this.mounted = null;
  }

  attributeChangedCallback(name: string, _oldVal: string | null, newVal: string | null): void {
    if (!this.mounted) return;
    if (name === 'theme') {
      this.mounted.setTheme(newVal === 'dark' ? 'dark' : 'light');
    }
  }

  private mountNow(): void {
    const code = this.explicitSource ?? this.textContent?.trim() ?? '';
    const rawMode = this.getAttribute('mode');
    const mode: EmbedRunMode = rawMode === 'manual' ? 'manual' : 'auto';
    const rawTheme = this.getAttribute('theme');
    const theme: EmbedTheme =
      rawTheme === 'dark'
        ? 'dark'
        : rawTheme === 'light'
          ? 'light'
          : typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches
            ? 'dark'
            : 'light';
    const showCodeAttr = this.getAttribute('show-code');
    const showCode =
      showCodeAttr === null ? undefined : showCodeAttr !== 'false' && showCodeAttr !== '0' && showCodeAttr !== 'hide';
    const editableAttr = this.getAttribute('editable');
    const editable = editableAttr === null ? true : editableAttr !== 'false' && editableAttr !== '0';
    const allowNetworkAttr = this.getAttribute('allow-network');
    const allowNetwork = allowNetworkAttr === null ? true : allowNetworkAttr !== 'false' && allowNetworkAttr !== '0';
    const webrBaseUrl = this.getAttribute('webr-base-url') ?? undefined;
    const start = this.getAttribute('window') ?? undefined;
    const title = this.getAttribute('title') ?? undefined;

    this.mounted = mountREmbed(this.shadow, {
      code,
      title,
      mode,
      theme,
      showCode,
      editable,
      allowNetwork,
      webrBaseUrl,
      start,
      onResult: (result) => {
        this.dispatchEvent(new CustomEvent('rts-result', { detail: result, bubbles: true, composed: true }));
      },
      onStatus: (status) => {
        this.dispatchEvent(new CustomEvent('rts-status', { detail: { status }, bubbles: true, composed: true }));
      },
    });
  }
}

export function defineObservatoryRElement(tagName = 'observatory-r'): void {
  if (typeof customElements !== 'undefined' && !customElements.get(tagName)) {
    customElements.define(tagName, ObservatoryRElement);
  }
}
