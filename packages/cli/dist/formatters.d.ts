import type { DashboardRunResult } from './dashboard.js';
import type { RScriptEvalResult } from './r-engine.js';
export type OutputFormat = 'text' | 'json' | 'markdown' | 'html';
export interface FormatOptions {
    verbose?: boolean | undefined;
    includeSeries?: boolean | undefined;
}
export declare function formatRScriptResult(result: RScriptEvalResult, format: OutputFormat, opts?: FormatOptions): string;
export declare function formatDashboardResults(results: DashboardRunResult[], format: OutputFormat, opts?: FormatOptions): string;
//# sourceMappingURL=formatters.d.ts.map