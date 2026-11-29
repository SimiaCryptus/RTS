import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CURATED_CATALOG_DATASETS,
  generateDeterministicFallbackSeries,
  SourceRegistry,
} from '@observatory/sources';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const publicDir = path.join(repoRoot, 'packages', 'app-web', 'public');
const catalogOut = path.join(publicDir, 'catalog', 'observatory-catalog.json');
const snapshotsDir = path.join(publicDir, 'snapshots');

const refreshLive = process.argv.includes('--refresh-snapshots');

async function main(): Promise<void> {
  fs.mkdirSync(path.dirname(catalogOut), { recursive: true });
  fs.mkdirSync(snapshotsDir, { recursive: true });

  const manifest = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    worlds: [
      {
        id: 'us-economic-pulse',
        title: 'US Economic Pulse',
        subtitle: 'Inflation, labor, Fed funds, WTI crude, and live recession markets',
      },
      {
        id: 'global-country-observatory',
        title: 'Global Country Observatory',
        subtitle: 'World Bank, OWID, and GDELT attention & tone across countries',
      },
      {
        id: 'confidence-observatory',
        title: 'Confidence Observatory',
        subtitle: 'Polymarket & Kalshi probabilities, spreads, calibration, and disagreement',
      },
      {
        id: 'incident-lab',
        title: 'Operational Incident Lab (Offline)',
        subtitle: "Checkout autoscaling, coordinated omission, Simpson's paradox & deploy leaks",
      },
    ],
    datasets: CURATED_CATALOG_DATASETS,
  };

  fs.writeFileSync(catalogOut, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  console.log(`Wrote compiled catalog (${CURATED_CATALOG_DATASETS.length} datasets) -> ${catalogOut}`);

  const registry = new SourceRegistry({ datasets: CURATED_CATALOG_DATASETS });
  for (const ds of CURATED_CATALOG_DATASETS) {
    if (!ds.snapshotUrl) continue;
    const snapFile = path.join(publicDir, ds.snapshotUrl.replace(/^\/+/, ''));
    if (fs.existsSync(snapFile) && !refreshLive) continue;

    let points = generateDeterministicFallbackSeries(ds, 60);
    if (refreshLive) {
      try {
        const frame = await registry.queryDataset({ selector: ds.id, datasetId: ds.id });
        if (frame && frame.series[0]?.samples.length) {
          points = frame.series[0].samples.slice(-240);
          console.log(`  Refreshed live snapshot: ${ds.id} (${points.length} pts)`);
        }
      } catch (err) {
        console.warn(`  Live refresh failed for ${ds.id}, using fallback:`, err instanceof Error ? err.message : err);
      }
    }

    fs.mkdirSync(path.dirname(snapFile), { recursive: true });
    fs.writeFileSync(
      snapFile,
      JSON.stringify(
        {
          id: ds.id,
          provider: ds.provider,
          updatedAt: new Date().toISOString(),
          points: points.map((p) => ({ t: p.timestamp, v: p.value })),
        },
        null,
        2,
      ) + '\n',
      'utf8',
    );
  }
}

void main();
