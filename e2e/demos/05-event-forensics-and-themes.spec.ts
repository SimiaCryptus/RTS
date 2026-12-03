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
    "In the Events view, Observatory performs Event-Relative Statistical Forensics, aligning metric trajectories around tagged anchor events.",
  alignEvents:
    "Switch the event anchor tag and click Recompute to align before-and-after trajectories and inspect the normalized event stream below.",
  settingsCatalog:
    "Open Settings to configure expandable Metric Sets, inspect Provenance and Audit trails, or export portable workspace snapshots.",
  themes:
    "Observatory ships with thirteen ThemeCAD OKLCH color themes. Switch live between Synthwave, Nordic, Light, and Dark palettes at any time.",
  closing:
    "That completes our tour of Observatory. Launch locally with npm run dev or explore the static browser runtime directly.",
} as const;

let ep: EpisodeContext | undefined;
let rawVideoPath: string | undefined;
let passed = false;

test.beforeAll(async () => {
  ep = await setupEpisode({
    slug: "05-event-forensics-and-themes",
    title: "Episode 5 — Event Forensics, Settings & Themes",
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

test("Episode 5: Event-relative forensics, Settings catalog, and ThemeCAD themes", async ({
  page,
}) => {
  if (!ep) throw new Error("Episode context not initialized");
  const { demo, narrator, appUrl } = ep;
  const paced = narrator.enabled;

  narrator.start();
  await installDemoCursor(page, paced);

  await showIntroSplash(page, narrator, {
    badge: "Episode 5",
    title: "Event Forensics & Settings",
    subtitle:
      "Align metrics around anchor events, manage metric sets, and switch ThemeCAD OKLCH themes live.",
    commands: ["Event Forensics", "Metric Catalog", "ThemeCAD"],
  });

  await page.goto(`${appUrl}?view=events`);
  await expect(page.locator(".app-shell")).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Recompute/i }),
  ).toBeVisible();
  await page.waitForTimeout(paced ? 700 : 200);

  await narrator.say(page, NARRATION.intro);
  await demo.capture(
    page,
    "events-forensics",
    "Event-Relative Statistical Forensics workbench and normalized event stream.",
  );

  await narrator.speakDuring(page, NARRATION.alignEvents, async () => {
    const tagSelect = page.locator("main.main-content select").nth(1);
    if (await tagSelect.isVisible().catch(() => false)) {
      await demoSelect(page, tagSelect, "#inflation", paced, 450);
    }
    const recomputeBtn = page.getByRole("button", { name: /Recompute/i });
    await demoClick(page, recomputeBtn, paced, 450);
    await page.waitForTimeout(paced ? 600 : 150);
  });
  await demo.capture(
    page,
    "events-recomputed",
    "Recomputed event-relative alignment anchored on #inflation.",
  );

  await narrator.speakDuring(page, NARRATION.settingsCatalog, async () => {
    const settingsNav = page.locator("nav.sidebar button", {
      hasText: "Settings",
    });
    await demoClick(page, settingsNav, paced, 450);
    await page.waitForTimeout(paced ? 600 : 150);
    await demo.capture(
      page,
      "settings-catalog",
      "Settings Catalog & Metric Sets configuration panel.",
    );

    const provTab = page.getByRole("button", { name: /Provenance & Audit/i });
    if (await provTab.isVisible().catch(() => false)) {
      await demoClick(page, provTab, paced, 400);
      await page.waitForTimeout(paced ? 450 : 100);
    }
  });

  await narrator.speakDuring(page, NARRATION.themes, async () => {
    const appearanceTab = page.getByRole("button", { name: /Appearance/i });
    if (await appearanceTab.isVisible().catch(() => false)) {
      await demoClick(page, appearanceTab, paced, 400);
      await page.waitForTimeout(paced ? 400 : 100);
    }

    const themeSelect = page.getByLabel("Theme");
    await demoSelect(page, themeSelect, "synthwave", paced, 400);
    await page.waitForTimeout(paced ? 500 : 100);
    await demo.capture(
      page,
      "theme-synthwave",
      "Observatory Appearance panel rendered in the Synthwave ThemeCAD palette.",
    );

    await demoSelect(page, themeSelect, "nordic", paced, 400);
    await page.waitForTimeout(paced ? 450 : 100);

    await demoSelect(page, themeSelect, "dark", paced, 400);
    await page.waitForTimeout(paced ? 350 : 80);
  });
  await demo.capture(
    page,
    "theme-dark-restored",
    "Restored default Dark ThemeCAD palette.",
  );

  await narrator.say(page, NARRATION.closing);
  await showOutroSplash(page, narrator);
});
