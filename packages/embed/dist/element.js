import { mountREmbed } from './mount.js';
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
const BaseHTMLElement = typeof HTMLElement !== 'undefined' ? HTMLElement : class {
};
export class ObservatoryRElement extends BaseHTMLElement {
    static observedAttributes = ['title', 'mode', 'theme', 'window', 'show-code', 'editable', 'allow-network'];
    mounted = null;
    explicitSource;
    shadow;
    constructor() {
        super();
        this.shadow = this.attachShadow({ mode: 'open' });
    }
    get source() {
        return this.mounted?.getCode() ?? this.explicitSource ?? this.textContent?.trim() ?? '';
    }
    set source(value) {
        this.explicitSource = value;
        if (this.mounted) {
            this.mounted.setCode(value, this.getAttribute('mode') !== 'manual');
        }
    }
    get result() {
        return this.mounted?.getResult() ?? null;
    }
    run() {
        if (!this.mounted) {
            this.mountNow();
        }
        return this.mounted.run();
    }
    connectedCallback() {
        if (!this.mounted) {
            this.mountNow();
        }
    }
    disconnectedCallback() {
        this.mounted?.destroy();
        this.mounted = null;
    }
    attributeChangedCallback(name, _oldVal, newVal) {
        if (!this.mounted)
            return;
        if (name === 'theme') {
            this.mounted.setTheme(newVal === 'dark' ? 'dark' : 'light');
        }
    }
    mountNow() {
        const code = this.explicitSource ?? this.textContent?.trim() ?? '';
        const rawMode = this.getAttribute('mode');
        const mode = rawMode === 'manual' ? 'manual' : 'auto';
        const rawTheme = this.getAttribute('theme');
        const theme = rawTheme === 'dark'
            ? 'dark'
            : rawTheme === 'light'
                ? 'light'
                : typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches
                    ? 'dark'
                    : 'light';
        const showCodeAttr = this.getAttribute('show-code');
        const showCode = showCodeAttr === null ? undefined : showCodeAttr !== 'false' && showCodeAttr !== '0' && showCodeAttr !== 'hide';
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
export function defineObservatoryRElement(tagName = 'observatory-r') {
    if (typeof customElements !== 'undefined' && !customElements.get(tagName)) {
        customElements.define(tagName, ObservatoryRElement);
    }
}
//# sourceMappingURL=element.js.map