import type { Dashboard, Tag, WorkspaceFile } from '@observatory/shared';
import type { IWorkspaceFiles } from './interfaces.js';
export declare class WorkspaceFiles implements IWorkspaceFiles {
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
export declare const NodeWorkspaceFiles: typeof WorkspaceFiles;
//# sourceMappingURL=files.d.ts.map