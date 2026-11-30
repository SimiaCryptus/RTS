import type { REmbedEvalResult } from './engine.js';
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
declare const BaseHTMLElement: typeof HTMLElement;
export declare class ObservatoryRElement extends BaseHTMLElement {
    static observedAttributes: string[];
    private mounted;
    private explicitSource;
    private shadow;
    constructor();
    get source(): string;
    set source(value: string);
    get result(): REmbedEvalResult | null;
    run(): Promise<REmbedEvalResult>;
    connectedCallback(): void;
    disconnectedCallback(): void;
    attributeChangedCallback(name: string, _oldVal: string | null, newVal: string | null): void;
    private mountNow;
}
export declare function defineObservatoryRElement(tagName?: string): void;
export {};
//# sourceMappingURL=element.d.ts.map