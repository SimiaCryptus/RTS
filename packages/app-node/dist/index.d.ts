import http from 'node:http';
import type { AppConfig } from '@observatory/shared';
import { HybridGrafanaSource } from '@observatory/gcx-adapter';
import { ObservatoryStore, TagGraph, WorkspaceFiles } from '@observatory/workspace/node';
import { MonitorEngine } from '@observatory/monitor-runtime';
export interface ServerContext {
    config: AppConfig;
    store: ObservatoryStore;
    workspace: WorkspaceFiles;
    grafana: HybridGrafanaSource;
    monitorEngine: MonitorEngine;
    getTagGraph: () => TagGraph;
}
export declare function createServerContext(): Promise<ServerContext>;
export declare function createHttpServer(ctx: ServerContext): http.Server;
//# sourceMappingURL=index.d.ts.map