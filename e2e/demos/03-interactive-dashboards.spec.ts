import { test, expect } from "@playwright/test";
import {
  demoClick,
  demoSelect,
  installDemoCursor,
  setupEpisode,
  showIntroSplash,
  showOutroSplash,
  type EpisodeContext,
} from "../fixtures/demoHarness";

const NARRATION = {
  intro:
    "Observatory Dashboards render multi-panel statistical views directly from versioned workspace expressions, with baselines and anomaly markers built in.",
  switchDashboard:
    "Use the dashboard selector to switch across curated domains. Each panel loads progressively with its compiled query expression.",
  syncHover:
    "Moving across any chart synchronizes the crosshair cursor across every sibling panel, making cross-metric correlation easy to spot.",
  openSource:
    "Every dashboard panel links back to its authoritative R script. Click the source file button on a panel to jump straight into the Workspace editor.",
  closing:
    "Dashboards stay thin, transparent, and directly tied to reproducible R code.",
} as const;

let ep: EpisodeContext | undefined;
let rawVideoPath: string | undefined;
let passed = false;

test.beforeAll(async () => {
  ep = await setupEpisode({
    slug: "03-interactive-dashboards",
    title: "Episode 3 — Interactive Dashboards",
    narrationLines: Object.values(NARRATION),
  });
});

test.beforeEach(({}, testInfo) => {
  ep?.demo.startSection(testInfo.title);
});

test.afterEach(async ({ page }, testInfo) => {
  const video = page.video();
  if (video) {
    rawVideoPath = await video.path();
  }
  passed = testInfo.status === "passed";
  ep?.demo.endSection(passed ? "passed" : "failed", testInfo.duration);
});

test.afterAll(async () => {
  await ep?.stopAll(passed, rawVideoPath);
});

test("Episode 3: Multi-panel dashboards, synchronized hover, and source jump", async ({
  page,
}) => {
  if (!ep) throw new Error("Episode context not initialized");
  const { demo, narrator, appUrl } = ep;
  const paced = narrator.enabled;

  narrator.start();
  await installDemoCursor(page, paced);

  await showIntroSplash(page, narrator, {
    badge: "Episode 3",
    title: "Interactive Dashboards",
    subtitle:
      "Multi-panel statistical dashboards with synchronized hover, interval brushing, and source R linkage.",
    commands: ["Dashboards", "Sync Hover", "Source R"],
  });

  await page.goto(`${appUrl}?view=dashboards`);
  await expect(page.locator(".app-shell")).toBeVisible();
  await expect(page.locator("main.main-content select").first()).toBeVisible();
  await page.waitForTimeout(paced ? 900 : 250);

  await narrator.say(page, NARRATION.intro);
  await demo.capture(
    page,
    "dashboards-overview",
    "Initial Observatory dashboard displaying multi-panel time series cards.",
  );

  await narrator.speakDuring(page, NARRATION.switchDashboard, async () => {
    const dashSelect = page.locator("main.main-content select").first();
    const options = await dashSelect.locator("option").all();
    if (options.length > 1) {
      const secondVal = await options[1].getAttribute("value");
      if (secondVal) {
        await demoSelect(page, dashSelect, secondVal, paced, 450);
        await page.waitForTimeout(paced ? 800 : 200);
      }
    }
  });
  await demo.capture(
    page,
    "dashboards-switched",
    "Switched to a second curated dashboard with progressive panel rendering.",
  );

  await narrator.speakDuring(page, NARRATION.syncHover, async () => {
    const chartSvg = page.locator("main.main-content .card svg").first();
    if (await chartSvg.isVisible().catch(() => false)) {
      const box = await chartSvg.boundingBox();
      if (box) {
        await page.mouse.move(box.x + box.width * 0.35, box.y + box.height * 0.5, {
          steps: paced ? 18 : 2,
        });
        await page.waitForTimeout(paced ? 350 : 60);
        await page.mouse.move(box.x + box.width * 0.65, box.y + box.height * 0.5, {
          steps: paced ? 20 : 2,
        });
        await page.waitForTimeout(paced ? 350 : 60);
      }
    }
  });
  await demo.capture(
    page,
    "dashboards-sync-hover",
    "Synchronized cross-chart hover inspecting aligned timestamps across panels.",
  );

  await narrator.speakDuring(page, NARRATION.openSource, async () => {
    const sourceBtn = page
      .locator("main.main-content .card-header button")
      .first();
    if (await sourceBtn.isVisible().catch(() => false)) {
      await demoClick(page, sourceBtn, paced, 450);
      await page.waitForTimeout(paced ? 600 : 150);
    }
  });
  await demo.capture(
    page,
    "dashboards-to-workspace",
    "Opened the dashboard panel's backing R script directly in Workspace.",
  );

  await narrator.say(page, NARRATION.closing);
  await showOutroSplash(page, narrator);
});
