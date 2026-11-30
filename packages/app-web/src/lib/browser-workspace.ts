import YAML from 'yaml';
import type {
  Dashboard,
  ObservatoryPackageManifest,
  Tag,
  WorkspaceFile,
} from '@observatory/shared';
import type { IWorkspaceFiles } from '@observatory/workspace';

// Bundle durable starter workspace files directly into the static PWA
import starterUsPulse from '../../../../observatory/analysis/us-economic-pulse.R?raw';
import starterGlobalObs from '../../../../observatory/analysis/global-observatory.R?raw';
import starterConfidenceCal from '../../../../observatory/analysis/confidence-calibration.R?raw';
import starterIncidentLab from '../../../../observatory/analysis/incident-lab.R?raw';
import starterInflationRates from '../../../../observatory/analysis/inflation-and-rates.R?raw';
import starterLaborIndustrial from '../../../../observatory/analysis/labor-and-industrial.R?raw';
import starterEnergyOil from '../../../../observatory/analysis/energy-and-oil-spread.R?raw';
import starterEquitiesVol from '../../../../observatory/analysis/equities-and-volatility.R?raw';
import starterCrossAsset from '../../../../observatory/analysis/cross-asset-hedges.R?raw';
import starterGlobalMacro from '../../../../observatory/analysis/global-macro-comparison.R?raw';
import starterClimateEnergy from '../../../../observatory/analysis/climate-and-energy-transition.R?raw';
import starterMediaMarkets from '../../../../observatory/analysis/media-attention-vs-markets.R?raw';
import starterPredictionMarkets from '../../../../observatory/analysis/prediction-markets-overview.R?raw';
import starterMemoryForensics from '../../../../observatory/analysis/memory-leak-forensics.R?raw';
import starterMacroMonitor from '../../../../observatory/monitor/macro-regime-watch.R?raw';
import starterMacroDashboard from '../../../../observatory/dashboards/macro-observatory.yaml?raw';
import starterGlobalDashboard from '../../../../observatory/dashboards/global-signals.yaml?raw';
import starterEquitiesDashboard from '../../../../observatory/dashboards/equities-and-risk.yaml?raw';
import starterEnergyDashboard from '../../../../observatory/dashboards/energy-and-commodities.yaml?raw';
import starterClimateDashboard from '../../../../observatory/dashboards/climate-and-development.yaml?raw';
import starterPredictionDashboard from '../../../../observatory/dashboards/prediction-and-media-signals.yaml?raw';
import starterLaborInflationDashboard from '../../../../observatory/dashboards/labor-and-inflation.yaml?raw';
import starterIncidentLabDashboard from '../../../../observatory/dashboards/incident-lab-forensics.yaml?raw';
import starterWorldTags from '../../../../observatory/tags/world-ontology.yaml?raw';

const DB_NAME = 'observatory-workspace-v1';
const STORE_NAME = 'files';

const LEGACY_DEMO_PATHS = new Set([
  'analysis/checkout-latency.R',
  'analysis/service-health.R',
  'analysis/capacity.R',
  'monitor/capacity-pressure.R',
  'dashboards/platform-overview.yaml',
  'tags/infrastructure.yaml',
]);

const STARTER_FILES: Record<string, string> = {
  'analysis/us-economic-pulse.R': starterUsPulse,
  'analysis/global-observatory.R': starterGlobalObs,
  'analysis/confidence-calibration.R': starterConfidenceCal,
  'analysis/incident-lab.R': starterIncidentLab,
  'analysis/inflation-and-rates.R': starterInflationRates,
  'analysis/labor-and-industrial.R': starterLaborIndustrial,
  'analysis/energy-and-oil-spread.R': starterEnergyOil,
  'analysis/equities-and-volatility.R': starterEquitiesVol,
  'analysis/cross-asset-hedges.R': starterCrossAsset,
  'analysis/global-macro-comparison.R': starterGlobalMacro,
  'analysis/climate-and-energy-transition.R': starterClimateEnergy,
  'analysis/media-attention-vs-markets.R': starterMediaMarkets,
  'analysis/prediction-markets-overview.R': starterPredictionMarkets,
  'analysis/memory-leak-forensics.R': starterMemoryForensics,
  'monitor/macro-regime-watch.R': starterMacroMonitor,
  'dashboards/macro-observatory.yaml': starterMacroDashboard,
  'dashboards/global-signals.yaml': starterGlobalDashboard,
  'dashboards/equities-and-risk.yaml': starterEquitiesDashboard,
  'dashboards/energy-and-commodities.yaml': starterEnergyDashboard,
  'dashboards/climate-and-development.yaml': starterClimateDashboard,
  'dashboards/prediction-and-media-signals.yaml': starterPredictionDashboard,
  'dashboards/labor-and-inflation.yaml': starterLaborInflationDashboard,
  'dashboards/incident-lab-forensics.yaml': starterIncidentLabDashboard,
  'tags/world-ontology.yaml': starterWorldTags,
};

function kindForPath(relPath: string): WorkspaceFile['kind'] {
  const norm = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (norm.startsWith('monitor/')) return 'monitor';
  if (norm.startsWith('dashboards/')) return 'dashboard';
  if (norm.startsWith('tags/')) return 'tags';
  if (norm.startsWith('config/')) return 'config';
  return 'analysis';
}

function openWorkspaceDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (db: IDBDatabase | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(db);
    };
    const timer = setTimeout(() => finish(null), 2000);
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'path' });
        }
      };
      req.onsuccess = () => finish(req.result);
      req.onerror = () => finish(null);
      req.onblocked = () => finish(null);
    } catch {
      finish(null);
    }
  });
}

export interface SerializedOdpkg {
  manifest: ObservatoryPackageManifest;
  files: WorkspaceFile[];
}

/**
 * Browser-native IWorkspaceFiles seeded with starter Observatory files and
 * persisted to IndexedDB. Supports portable `.odpkg` JSON export/import.
 */
export class BrowserWorkspaceFiles implements IWorkspaceFiles {
  private files = new Map<string, WorkspaceFile>();
  private db: IDBDatabase | null = null;
  private hydrated = false;

  constructor() {
    this.seedDefaults();
  }

  private seedDefaults(): void {
    const now = new Date().toISOString();
    for (const [relPath, content] of Object.entries(STARTER_FILES)) {
      if (!this.files.has(relPath)) {
        this.files.set(relPath, {
          path: relPath,
          uri: `observatory:///${relPath}`,
          kind: kindForPath(relPath),
          content,
          updatedAt: now,
        });
      }
    }
  }

  async hydrate(): Promise<void> {
    if (this.hydrated) return;
    this.hydrated = true;
    this.db = await openWorkspaceDb();
    if (!this.db) return;

    const stored = await new Promise<WorkspaceFile[]>((resolve) => {
      try {
        const tx = this.db!.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () => resolve((req.result as WorkspaceFile[]) ?? []);
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });

    for (const f of stored) {
      if (LEGACY_DEMO_PATHS.has(f.path)) {
        this.removeFileFromDb(f.path);
        continue;
      }
      this.files.set(f.path, f);
    }
    this.seedDefaults();
  }

  private persistFile(file: WorkspaceFile): void {
    if (!this.db) return;
    try {
      const tx = this.db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(file);
    } catch {
      // Ignore storage errors
    }
  }

  private removeFileFromDb(relPath: string): void {
    if (!this.db) return;
    try {
      const tx = this.db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(relPath);
    } catch {
      // Ignore storage errors
    }
  }

  listFiles(): WorkspaceFile[] {
    return Array.from(this.files.values()).sort((a, b) => a.path.localeCompare(b.path));
  }

  readFile(relPath: string): WorkspaceFile | null {
    const norm = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
    return this.files.get(norm) ?? null;
  }

  writeFile(relPath: string, content: string): WorkspaceFile {
    const norm = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
    const file: WorkspaceFile = {
      path: norm,
      uri: `observatory:///${norm}`,
      kind: kindForPath(norm),
      content,
      updatedAt: new Date().toISOString(),
    };
    this.files.set(norm, file);
    this.persistFile(file);
    return file;
  }

  deleteFile(relPath: string): boolean {
    const norm = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
    const existed = this.files.delete(norm);
    if (existed) this.removeFileFromDb(norm);
    return existed;
  }

  loadTags(): Tag[] {
    const tags: Tag[] = [];
    for (const f of this.files.values()) {
      if (f.kind !== 'tags' || (!f.path.endsWith('.yaml') && !f.path.endsWith('.yml'))) continue;
      try {
        const parsed = YAML.parse(f.content) as { tags?: Tag[] } | Tag[] | null;
        if (Array.isArray(parsed)) tags.push(...parsed);
        else if (parsed?.tags && Array.isArray(parsed.tags)) tags.push(...parsed.tags);
      } catch {
        // Skip malformed YAML
      }
    }
    return tags;
  }

  loadDashboards(): Dashboard[] {
    const out: Dashboard[] = [];
    for (const f of this.files.values()) {
      if (f.kind !== 'dashboard' || (!f.path.endsWith('.yaml') && !f.path.endsWith('.yml'))) continue;
      try {
        const parsed = YAML.parse(f.content) as Dashboard | null;
        if (parsed && parsed.id) {
          out.push({ ...parsed, sourceFile: f.path });
        }
      } catch {
        // Skip malformed YAML
      }
    }
    return out;
  }

  saveDashboard(dashboard: Dashboard): Dashboard {
    const filename = dashboard.sourceFile || `dashboards/${dashboard.id}.yaml`;
    const yamlStr = YAML.stringify({
      id: dashboard.id,
      title: dashboard.title,
      description: dashboard.description,
      tags: dashboard.tags,
      defaultRange: dashboard.defaultRange,
      panels: dashboard.panels,
    });
    this.writeFile(filename, yamlStr);
    return { ...dashboard, sourceFile: filename };
  }

  exportOdpkg(meta: { id: string; title: string; description?: string; tags?: string[] }): SerializedOdpkg {
    return {
      manifest: {
        schemaVersion: 1,
        id: meta.id,
        title: meta.title,
        description: meta.description,
        tags: meta.tags ?? [],
        signals: ['metrics', 'events'],
        provenance: {
          kind: 'mixed',
          generator: 'observatory-pwa',
          createdAt: new Date().toISOString(),
        },
      },
      files: this.listFiles(),
    };
  }

  importOdpkg(pkg: SerializedOdpkg): number {
    if (!pkg || !Array.isArray(pkg.files)) {
      throw new Error('Invalid .odpkg bundle: missing files array');
    }
    let count = 0;
    for (const f of pkg.files) {
      if (f && typeof f.path === 'string' && typeof f.content === 'string') {
        this.writeFile(f.path, f.content);
        count++;
      }
    }
    return count;
  }
}
