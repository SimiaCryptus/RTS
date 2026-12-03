import { test, expect } from "@playwright/test";
import {
  demoClick,
  demoType,
  installDemoCursor,
  setupEpisode,
  showIntroSplash,
  showOutroSplash,
  type EpisodeContext,
} from "../fixtures/demoHarness";

const NARRATION = {
  intro:
    "Observatory Monitors separate statistical detection from alert notification, tracking precision, activation rate, and evaluation latency in a local self-register.",
  runMonitor:
    "Click Run Now to evaluate the selected monitor on demand against live or cached telemetry, updating its baseline chart and detection events.",
  calibrate:
    "Label individual detections as True Positive or False Positive right in the table to calibrate precision over time.",
  createMonitor:
    "Click New Monitor to define a new statistical detector with custom sigma or quantile thresholds and automatic R code generation.",
  inbox:
    "Finally, open the Local Alert Inbox to review notifications emitted when severity and debounce policies are satisfied.",
  closing:
    "Calibrated monitors keep alert fatigue low while preserving full statistical provenance.",
} as const;

let ep: EpisodeContext | undefined;
let rawVideoPath: string | undefined;
let passed = false;

test.beforeAll(async () => {
  ep = await setupEpisode({
    slug: "04-monitors-and-alerts",
    title: "Episode 4 — Monitors, Calibration & Alert Inbox",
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

test("Episode 4: Run monitors, annotate detections, create a monitor, and inspect inbox", async ({
  page,
}) => {
  if (!ep) throw new Error("Episode context not initialized");
  const { demo, narrator, appUrl } = ep;
  const paced = narrator.enabled;

  narrator.start();
  await installDemoCursor(page, paced);

  await showIntroSplash(page, narrator, {
    badge: "Episode 4",
    title: "Monitors & Alert Calibration",
    subtitle:
      "Evaluate statistical monitors, label True/False Positives, and manage the Local Alert Inbox.",
    commands: ["Run Now", "TP / FP Calibration", "Alert Inbox"],
  });

  await page.goto(`${appUrl}?view=monitors`);
  await expect(page.locator(".app-shell")).toBeVisible();
  await expect(
    page.getByRole("button", { name: /New Monitor/i }),
  ).toBeVisible();
  await page.waitForTimeout(paced ? 700 : 200);

  await narrator.say(page, NARRATION.intro);
  await demo.capture(
    page,
    "monitors-overview",
    "Monitors workbench showing calibration summary, live chart, and detection table.",
  );

  await narrator.speakDuring(page, NARRATION.runMonitor, async () => {
    const runBtn = page.getByRole("button", { name: /Run Now/i });
    if (await runBtn.isVisible().catch(() => false)) {
      await demoClick(page, runBtn, paced, 450);
      await page.waitForTimeout(paced ? 700 : 150);
    }
  });
  await demo.capture(
    page,
    "monitors-after-run",
    "Monitor evaluated on demand with updated run statistics.",
  );

  await narrator.speakDuring(page, NARRATION.calibrate, async () => {
    const tpBtn = page.getByRole("button", { name: /^TP$/i }).first();
    if (await tpBtn.isVisible().catch(() => false)) {
      await demoClick(page, tpBtn, paced, 450);
      await page.waitForTimeout(paced ? 450 : 100);
    }
  });
  await demo.capture(
    page,
    "monitors-calibrated",
    "Detection annotated as True Positive to update monitor precision.",
  );

  await narrator.speakDuring(page, NARRATION.createMonitor, async () => {
    const newBtn = page.getByRole("button", { name: /New Monitor/i });
    await demoClick(page, newBtn, paced, 450);
    await page.waitForTimeout(paced ? 350 : 100);

    const nameInput = page.locator("input[type='text']").first();
    if (await nameInput.isVisible().catch(() => false)) {
      await demoType(
        page,
        nameInput,
        "CPI Baseline Drift Watch",
        paced,
        350,
      );
    }

    const createSubmit = page
      .getByRole("button", { name: /Create & Run Monitor/i })
      .last();
    await demoClick(page, createSubmit, paced, 450);
    await expect(page.locator(".modal-backdrop")).toBeHidden({ timeout: 10000 });
    await page.waitForTimeout(paced ? 600 : 150);
  });
  await demo.capture(
    page,
    "monitors-created",
    "Newly created statistical monitor added to the workspace list.",
  );

  await narrator.speakDuring(page, NARRATION.inbox, async () => {
    const inboxTab = page.getByRole("button", { name: /Local Alert Inbox/i });
    await demoClick(page, inboxTab, paced, 450);
    await page.waitForTimeout(paced ? 500 : 120);
  });
  await demo.capture(
    page,
    "monitors-alert-inbox",
    "Local Alert Inbox showing notifications gated by severity and debounce policy.",
  );

  await narrator.say(page, NARRATION.closing);
  await showOutroSplash(page, narrator);
});
