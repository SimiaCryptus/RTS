import type { Dashboard, Tag, WorkspaceFile } from '@observatory/shared';
/**
 * Finds the Observatory workspace directory without mutating the filesystem.
 * Checks explicit `--workspace`, `OBSERVATORY_WORKSPACE_DIR`, `./observatory`,
 * cwd itself, and walks up parent directories looking for `observatory/`.
 */
export declare function resolveWorkspaceDir(explicitDir?: string): string | null;
export declare class ReadOnlyWorkspace {
    readonly rootDir: string | null;
    constructor(rootDir: string | null);
    listFiles(kindFilter?: WorkspaceFile['kind'] | 'all'): WorkspaceFile[];
    loadTags(): Tag[];
    loadDashboards(): Dashboard[];
    loadDashboardByIdOrPath(target: string): Dashboard;
    resolveScriptPath(target: string): string;
}
//# sourceMappingURL=workspace.d.ts.map