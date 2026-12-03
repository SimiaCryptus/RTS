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
    "Welcome to Observatory, a local-first statistical observability runtime powered by webR, Monaco, and a pushdown query planner.",
  overlays:
    "In the Explore view, every metric renders with automatic baseline bands and anomaly markers. Toggle the Events overlay to align observations with discrete system or macro events.",
  switchMetric:
    "Select another series from the catalog or filter by semantic ontology tags to inspect multi-series telemetry immediately.",
  timeWindow:
    "Changing the global time window updates both the live chart and the R time_window variable automatically.",
  tabs:
    "Switch to the WorldFrame tab to inspect the materialized dataframe with preserved semantic tags, then view the compiled Query Plan and Provenance.",
  closing:
    "Every interactive exploration can be opened directly in the R Workspace or promoted to a calibrated Monitor in one click.",
} as const;

let ep: EpisodeContext | undefined;
let rawVideoPath: string | undefined;
let passed = false;

test.beforeAll(async () => {
  ep = await setupEpisode({
    slug: "01-explore-timeseries",
    title: "Episode 1 — Explore & Statistical Overlays",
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

test("Episode 1: Explore metrics, overlays, WorldFrame, and Query Plan", async ({
  page,
}) => {
  if (!ep) throw new Error("Episode context not initialized");
  const { demo, narrator, appUrl } = ep;
  const paced = narrator.enabled;

  narrator.start();
  await installDemoCursor(page, paced);

  await showIntroSplash(page, narrator, {
    badge: "Episode 1",
    title: "Explore & Statistical Overlays",
    subtitle:
      "Inspect live time series with baseline bands, anomaly detection, WorldFrames, and compiled query plans.",
    commands: ["Explore", "WorldFrame", "Query Plan"],
  });

  await page.goto(`${appUrl}?view=explore&metric=us_cpi_all_items`);
  await expect(page.locator(".app-shell")).toBeVisible();
  await expect(page.locator(".pane-header").first()).toBeVisible();
  await page.waitForTimeout(paced ? 600 : 150);

  await narrator.say(page, NARRATION.intro);
  await demo.capture(
    page,
    "explore-overview",
    "Explore view loaded with US CPI time series, baseline band, and R Expression Console.",
  );

  await narrator.speakDuring(page, NARRATION.overlays, async () => {
    const eventsCheckbox = page.getByLabel("Events");
    await demoClick(page, eventsCheckbox, paced, 450);
    await page.waitForTimeout(paced ? 500 : 100);
  });
  await demo.capture(
    page,
    "explore-overlays",
    "Events overlay enabled alongside baseline and anomaly markers.",
  );

  await narrator.speakDuring(page, NARRATION.switchMetric, async () => {
    const oilBtn = page
      .locator("button, .list-item")
      .filter({ hasText: /WTI Crude|wti_crude_oil_price|Unemployment/i })
      .first();
    if (await oilBtn.isVisible().catch(() => false)) {
      await demoClick(page, oilBtn, paced, 450);
      await page.waitForTimeout(paced ? 600 : 150);
    } else {
      const tagChip = page.locator(".tag-chip").first();
      if (await tagChip.isVisible().catch(() => false)) {
        await demoClick(page, tagChip, paced, 450);
        await page.waitForTimeout(paced ? 600 : 150);
      }
    }
  });
  await demo.capture(
    page,
    "explore-switched-metric",
    "Switched metric selection updating the chart and generated R snippet.",
  );

  await narrator.speakDuring(page, NARRATION.timeWindow, async () => {
    const windowSelect = page.locator("header.topbar select").first();
    await demoSelect(page, windowSelect, "now-1y", paced, 450);
    await page.waitForTimeout(paced ? 500 : 150);
  });

  await narrator.speakDuring(page, NARRATION.tabs, async () => {
    const dfTab = page.getByRole("button", { name: /WorldFrame/i });
    await demoClick(page, dfTab, paced, 450);
    await page.waitForTimeout(paced ? 700 : 100);
    await demo.capture(
      page,
      "explore-worldframe",
      "Materialized WorldFrame dataframe grid with preserved semantic tags.",
    );

    const planTab = page.getByRole("button", { name: /Query Plan/i });
    await demoClick(page, planTab, paced, 450);
    await page.waitForTimeout(paced ? 500 : 100);
  });
  await demo.capture(
    page,
    "explore-query-plan",
    "Compiled pushdown Query Plan & Provenance inspector.",
  );

  await narrator.say(page, NARRATION.closing);
  await showOutroSplash(page, narrator);
});
