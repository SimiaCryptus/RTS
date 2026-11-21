import type { Dashboard, Tag, WorkspaceFile } from '@observatory/shared';
export declare class WorkspaceFiles {
    readonly rootDir: string;
    constructor(rootDir: string);
    private resolveSafe;
    private kindForPath;
    listFiles(): WorkspaceFile[];
    readFile(relPath: string): WorkspaceFile | null;
    writeFile(relPath: string, content: string): WorkspaceFile;
    deleteFile(relPath: string): boolean;
    loadTags(): Tag[];
    loadDashboards(): Dashboard[];
    saveDashboard(dashboard: Dashboard): Dashboard;
}
//# sourceMappingURL=files.d.ts.map