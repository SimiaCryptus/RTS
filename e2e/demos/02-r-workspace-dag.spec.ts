import { test, expect } from "@playwright/test";
import {
  demoClick,
  installDemoCursor,
  setupEpisode,
  showIntroSplash,
  showOutroSplash,
  type EpisodeContext,
} from "../fixtures/demoHarness";

const NARRATION = {
  intro:
    "The R Workspace pairs a Monaco editor with durable analysis files, semantic tag autocomplete, and an interactive Expression Dependency DAG.",
  browseFiles:
    "Browse Git-friendly R scripts and YAML definitions in the left file tree. Selecting any file loads it with its virtual observatory URI.",
  dagView:
    "Click Inspect Expression DAG to visualize how metrics, statistical registers, and downstream analyses connect across the workspace.",
  backToEditor:
    "Switch back to the Monaco editor to refine R pipelines, inspect output tabs for charts, dataframes, and registers, or promote any analysis directly to a Monitor.",
  closing:
    "Everything in the Workspace stays reproducible, versionable, and ready for browser-side webR evaluation.",
} as const;

let ep: EpisodeContext | undefined;
let rawVideoPath: string | undefined;
let passed = false;

test.beforeAll(async () => {
  ep = await setupEpisode({
    slug: "02-r-workspace-dag",
    title: "Episode 2 — R Workspace & Dependency DAG",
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

test("Episode 2: Monaco R workspace, file explorer, and Expression DAG", async ({
  page,
}) => {
  if (!ep) throw new Error("Episode context not initialized");
  const { demo, narrator, appUrl } = ep;
  const paced = narrator.enabled;

  narrator.start();
  await installDemoCursor(page, paced);

  await showIntroSplash(page, narrator, {
    badge: "Episode 2",
    title: "R Workspace & Dependency DAG",
    subtitle:
      "Author statistical R pipelines in Monaco and trace lineage through the Expression Dependency DAG.",
    commands: ["Monaco R", "Dependency DAG", "Promote Monitor"],
  });

  await page.goto(`${appUrl}?view=workspace`);
  await expect(page.locator(".app-shell")).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Inspect Expression DAG/i }),
  ).toBeVisible();
  await page.waitForTimeout(paced ? 800 : 200);

  await narrator.say(page, NARRATION.intro);
  await demo.capture(
    page,
    "workspace-editor",
    "Workspace view with Monaco R editor, file tree, and output deck.",
  );

  await narrator.speakDuring(page, NARRATION.browseFiles, async () => {
    const fileItems = page.locator(".list-item");
    const count = await fileItems.count();
    if (count > 1) {
      await demoClick(page, fileItems.nth(1), paced, 450);
      await page.waitForTimeout(paced ? 500 : 120);
    }
  });
  await demo.capture(
    page,
    "workspace-file-switched",
    "Switched active workspace script in the Monaco editor.",
  );

  await narrator.speakDuring(page, NARRATION.dagView, async () => {
    const dagBtn = page.getByRole("button", {
      name: /Inspect Expression DAG/i,
    });
    await demoClick(page, dagBtn, paced, 450);
    await page.waitForTimeout(paced ? 700 : 150);
  });
  await demo.capture(
    page,
    "workspace-dag",
    "Interactive Expression Dependency DAG showing metric and analysis lineage.",
  );

  await narrator.speakDuring(page, NARRATION.backToEditor, async () => {
    const backBtn = page.getByRole("button", {
      name: /Back to Monaco Editor/i,
    });
    await demoClick(page, backBtn, paced, 450);
    await page.waitForTimeout(paced ? 400 : 100);

    const consoleTab = page.getByRole("button", { name: /^Console$/i });
    await demoClick(page, consoleTab, paced, 350);
    await page.waitForTimeout(paced ? 300 : 80);

    const planTab = page.getByRole("button", { name: /^Plan$/i });
    await demoClick(page, planTab, paced, 350);
  });
  await demo.capture(
    page,
    "workspace-output-tabs",
    "Returned to Monaco editor with output deck tabs ready for webR execution.",
  );

  await narrator.say(page, NARRATION.closing);
  await showOutroSplash(page, narrator);
});
