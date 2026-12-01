export interface ThemeSwatches {
  canvas: string;
  surface: string;
  text: string;
  brand: string;
  accent: string;
}

export interface ThemeDescriptor {
  id: string;
  label: string;
  colorScheme: 'light' | 'dark';
  isDefault: boolean;
  attribute: string;
  className: string;
  swatches: ThemeSwatches;
  tokens: Record<string, string>;
}

export declare const project: string;
export declare const defaultTheme: string;
export declare const prefix: string;
export declare const scope: string;
export declare const switchMode: string[];
export declare const css: string;
export declare const themes: ThemeDescriptor[];
export declare const themeIds: string[];

export declare function getTheme(id: string): ThemeDescriptor | null;
export declare function applyTheme(
  id: string | null | undefined,
  root?: HTMLElement | null,
): ThemeDescriptor | null;

declare const manifest: {
  project: string;
  defaultTheme: string;
  prefix: string;
  scope: string;
  switchMode: string[];
  css: string;
  themes: ThemeDescriptor[];
  themeIds: string[];
  getTheme: typeof getTheme;
  applyTheme: typeof applyTheme;
};

export default manifest;
