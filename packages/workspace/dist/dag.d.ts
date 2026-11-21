import type { DependencyGraph, WorkspaceFile } from '@observatory/shared';
/**
 * Extracts named top-level R expressions (`name <- ...`) across all workspace `.R` files
 * and compiles a topological Dependency DAG (Section 18).
 */
export declare function buildDependencyGraph(files: WorkspaceFile[]): DependencyGraph;
//# sourceMappingURL=dag.d.ts.map