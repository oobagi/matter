import { cp, mkdir, mkdtemp, readFile, rm, symlink } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { _electron as electron, type ElectronApplication, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * Launches the built app against a copy of the sample project and checks the
 * whole path: window, host process, frame server, and frames on the canvas.
 * Run `pnpm test:e2e` from the repo root. It builds first.
 */
const desktopDir = path.resolve(import.meta.dirname, "..");
const repoRoot = path.resolve(desktopDir, "../..");
const sampleApp = path.join(repoRoot, "examples/sample-app");
const screenshotDir = path.join(repoRoot, "test-results");

let workDir: string;
let projectDir: string;
let app: ElectronApplication;
let page: Page;

beforeAll(async () => {
  workDir = await mkdtemp(path.join(os.tmpdir(), "matter-e2e-"));
  projectDir = path.join(workDir, "sample-app");
  await cp(sampleApp, projectDir, {
    recursive: true,
    filter: (source) => !source.includes(`${path.sep}node_modules`),
  });
  await symlink(path.join(sampleApp, "node_modules"), path.join(projectDir, "node_modules"), "dir");
  await mkdir(screenshotDir, { recursive: true });

  app = await electron.launch({
    cwd: desktopDir,
    args: ["."],
    env: {
      ...(process.env as Record<string, string>),
      MATTER_OPEN_PROJECT: projectDir,
      MATTER_USER_DATA_DIR: path.join(workDir, "user-data"),
    },
  });
  page = await app.firstWindow();
});

afterAll(async () => {
  await app?.close();
  await rm(workDir, { recursive: true, force: true });
});

describe("desktop app", () => {
  it("opens a project and shows its frames on the canvas", async () => {
    await page.getByTestId("canvas").waitFor();
    await expect.poll(() => page.locator(".frame").count()).toBe(8);
    expect(await page.getByRole("navigation", { name: "Frames" }).getByRole("button").count()).toBe(8);
  });

  it("renders real project code inside the frames", async () => {
    const signIn = page.frameLocator('iframe[title="Sign in / Desktop"]');
    await signIn.getByRole("heading", { name: "Welcome back" }).waitFor();
    const button = page.frameLocator('iframe[title="Button / Primary"]');
    await button.getByRole("button", { name: "Save changes" }).waitFor();

    // Tailwind from the project's own CSS reached the frame.
    const background = await button
      .getByRole("button", { name: "Save changes" })
      .evaluate((element) => getComputedStyle(element).backgroundColor);
    expect(background).not.toBe("rgba(0, 0, 0, 0)");

  });

  it("paints every frame", async () => {
    for (const title of await page.locator("iframe").evaluateAll((frames) => frames.map((frame) => frame.getAttribute("title") ?? ""))) {
      await page.frameLocator(`iframe[title="${title}"]`).locator("#root > *").first().waitFor();
    }
    // Give the compositor a moment so the screenshot shows what a person sees.
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(screenshotDir, "canvas.png") });
  });

  it("keeps the editor's privileged API away from frames", async () => {
    const frame = page.frames().find((item) => item.url().includes("/__matter/frame"));
    expect(frame).toBeDefined();
    expect(await frame?.evaluate(() => "matter" in window)).toBe(false);
    expect(await page.evaluate(() => "matter" in window)).toBe(true);
    expect(await page.evaluate(() => "require" in window || "process" in window)).toBe(false);
  });

  it("selects a frame from the sidebar and zooms with the menu", async () => {
    await page.getByRole("navigation", { name: "Frames" }).getByRole("button", { name: /All done/ }).click();
    await expect.poll(() => page.locator('.frame[data-selected="true"]').count()).toBe(1);

    const zoom = page.getByRole("button", { name: "Zoom" });
    const before = await zoom.textContent();
    await zoom.click();
    await page.getByRole("menuitem", { name: /Zoom to 100%/ }).click();
    await expect.poll(() => zoom.textContent()).toBe("100%");
    expect(before).not.toBe("100%");

    await zoom.click();
    await page.getByRole("menuitem", { name: /Zoom to fit/ }).click();
    await expect.poll(() => zoom.textContent()).toBe(before);
  });

  it("moves a frame by dragging and saves the layout to the project", async () => {
    const frame = page.locator('.frame[data-frame-id="button#Primary"]');
    const box = await frame.boundingBox();
    if (!box) throw new Error("Frame is not on screen.");
    const startX = box.x + box.width / 2;
    const startY = box.y + box.height / 2;

    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX - 30, startY - 40, { steps: 5 });
    await page.mouse.up();

    const canvasFile = path.join(projectDir, "matter/canvas.json");
    const readSaved = async () => {
      const text = await readFile(canvasFile, "utf8").catch(() => "");
      return text ? (JSON.parse(text) as { frames: Record<string, { x: number; y: number }> }) : undefined;
    };
    await expect.poll(async () => (await readSaved())?.frames["button#Primary"]?.x ?? 0).toBeLessThan(0);

    const saved = await readSaved();
    expect(Object.keys(saved?.frames ?? {})).toHaveLength(8);
    expect(saved?.frames["button#Primary"]?.y).toBeLessThan(0);

    // A click that does not move the frame must not rewrite the file.
    const before = await readFile(canvasFile, "utf8");
    const moved = await frame.boundingBox();
    if (!moved) throw new Error("Frame is not on screen.");
    await page.mouse.click(moved.x + moved.width / 2, moved.y + moved.height / 2);
    await page.waitForTimeout(300);
    expect(await readFile(canvasFile, "utf8")).toBe(before);

    await page.screenshot({ path: path.join(screenshotDir, "canvas-after-move.png") });
  });
});
