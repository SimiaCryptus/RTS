import { existsSync } from "node:fs";
import path from "node:path";
import {
  createDemoHarness,
  demoClick,
  demoSelect,
  demoType,
  installDemoCursor,
  startStaticServer,
  type EpisodeContext,
} from "@cognotik/e2e-demo-kit";

export {
  demoClick,
  demoSelect,
  demoType,
  installDemoCursor,
  type EpisodeContext,
};

const REPO_ROOT = path.resolve(import.meta.dirname, "..", "..");
const DIST_DIR = path.join(REPO_ROOT, "packages", "app-web", "dist");
const TOKENS_CSS_PATH = path.join(
  REPO_ROOT,
  "packages",
  "app-web",
  "src",
  "tokens.css",
);

export const harness = createDemoHarness({
  projectName: "Observatory",
  brandLabel: "Observatory · Statistical Runtime",
  repoRoot: REPO_ROOT,
  repoUrl: "https://rts.cognotik.com/",
  installCmd: "npm install && npm run dev",
  tokensCssPath: TOKENS_CSS_PATH,
  startServer: async () => {
    const indexHtml = path.join(DIST_DIR, "index.html");
    if (!existsSync(indexHtml)) {
      throw new Error(
        `Built Observatory web bundle not found at ${indexHtml}. Run "npm run build:web" in tools/RTS first.`,
      );
    }
    return startStaticServer({
      rootDir: DIST_DIR,
      mimeTypes: {
        ".webmanifest": "application/manifest+json; charset=utf-8",
        ".txt": "text/plain; charset=utf-8",
      },
      headers: {
        "Cross-Origin-Opener-Policy": "same-origin",
        "Cross-Origin-Embedder-Policy": "credentialless",
      },
    });
  },
});

export const {
  DEMO_ROOT,
  SERIES_DIR,
  setupEpisode,
  defineEpisode,
  showIntroSplash,
  showOutroSplash,
  buildSeriesIndex,
} = harness;
